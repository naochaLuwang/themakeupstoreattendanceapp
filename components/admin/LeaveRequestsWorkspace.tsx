'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertCircle,
    CalendarDays,
    CalendarOff,
    Check,
    CheckCircle2,
    Clock,
    Download,
    Loader2,
    RefreshCw,
    RotateCcw,
    Search,
    Users,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { downloadCsv } from '@/lib/store-ops/export';
import type { Database } from '@/lib/supabase/database.types';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';
import {
    LEAVE_LABELS,
    LEAVE_TYPES,
    buildRosterIndex,
    computeLeaveBreakdown,
    type LeaveType,
    type RosterIndex,
} from '@/lib/leave/allowances';

interface EmployeeOption {
    id: string;
    full_name: string;
    store_id: string | null;
}

interface StoreOption {
    id: string;
    name: string | null;
}

type LeaveRow = Database['public']['Tables']['leave_requests']['Row'] & {
    profiles: { full_name: string | null; store_id: string | null } | null;
};

type LeaveTab = 'pending' | 'approved' | 'declined' | 'history';

interface LeaveRequestsWorkspaceProps {
    adminId: string;
    employees: EmployeeOption[];
    stores: StoreOption[];
    todayDate: string;
    canManageAllowances: boolean;
}

function formatDateRange(startDate: string, endDate: string): string {
    const fmt = (iso: string) => {
        const d = new Date(`${iso.slice(0, 10)}T12:00:00+05:30`);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });
    };
    const s = startDate.slice(0, 10);
    const e = endDate.slice(0, 10);
    return s === e ? fmt(s) : `${fmt(s)} – ${fmt(e)}`;
}

function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
    const as = aStart.slice(0, 10);
    const ae = aEnd.slice(0, 10);
    const bs = bStart.slice(0, 10);
    const be = bEnd.slice(0, 10);
    return as <= be && bs <= ae;
}

export default function LeaveRequestsWorkspace({
    adminId,
    employees,
    stores,
    todayDate,
    canManageAllowances,
}: LeaveRequestsWorkspaceProps) {
    const supabase = useMemo(() => createClient(), []);
    const [activeTab, setActiveTab] = useState<LeaveTab>('pending');
    const [rows, setRows] = useState<LeaveRow[]>([]);
    const [rosterByEmployee, setRosterByEmployee] = useState<Map<string, RosterIndex>>(() => new Map());
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [page, setPage] = useState(1);
    const [error, setError] = useState<string | null>(null);
    const [actingId, setActingId] = useState<string | null>(null);
    const [legacyTypes, setLegacyTypes] = useState<Record<string, LeaveType>>({});

    const [selectedEmployee, setSelectedEmployee] = useState('');
    const [selectedStore, setSelectedStore] = useState('all');
    const [search, setSearch] = useState('');

    const storeNames = useMemo(() => {
        const map = new Map<string, string>();
        for (const store of stores) {
            if (store.name) map.set(store.id, store.name);
        }
        return map;
    }, [stores]);

    const fetchLeaves = useCallback(async (showSpinner = false) => {
        if (showSpinner) setRefreshing(true);
        const allRows: LeaveRow[] = [];
        let fetchError: string | null = null;
        for (let offset = 0; ; offset += 1000) {
            const result = await supabase.from('leave_requests')
                .select('*, profiles:employee_id (full_name, store_id)')
                .order('start_date', { ascending: false }).order('id')
                .range(offset, offset + 999)
                .overrideTypes<LeaveRow[], { merge: false }>();
            if (result.error) { fetchError = result.error.message; break; }
            allRows.push(...(result.data ?? []));
            if ((result.data?.length ?? 0) < 1000) break;
        }
        if (fetchError) {
            setError('Leave requests couldn’t be loaded. Please try again.');
        } else {
            setError(null);
            setRows(allRows);

            const employeeIds = [...new Set(allRows.map(r => r.employee_id).filter(Boolean))];
            if (employeeIds.length > 0) {
                const startYears = allRows.map(r => r.start_date.slice(0, 4)).sort();
                const endYears = allRows.map(r => r.end_date.slice(0, 4)).sort();
                const minYear = startYears[0] || todayDate.slice(0, 4);
                const maxYear = String(Number(endYears[endYears.length - 1] || todayDate.slice(0, 4)) + 1);
                const shiftsRes = await supabase
                    .from('shifts')
                    .select('employee_id, start_time')
                    .in('employee_id', employeeIds)
                    .gte('start_time', `${minYear}-01-01T00:00:00Z`)
                    .lt('start_time', `${maxYear}-01-01T00:00:00Z`);

                if (!shiftsRes.error && shiftsRes.data) {
                    const grouped = new Map<string, string[]>();
                    for (const shift of shiftsRes.data) {
                        if (!shift.employee_id) continue;
                        const list = grouped.get(shift.employee_id) ?? [];
                        list.push(shift.start_time);
                        grouped.set(shift.employee_id, list);
                    }
                    const nextMap = new Map<string, RosterIndex>();
                    for (const [empId, times] of grouped.entries()) {
                        nextMap.set(empId, buildRosterIndex(times));
                    }
                    setRosterByEmployee(nextMap);
                }
            }
        }
        setLoading(false);
        setRefreshing(false);
    }, [supabase, todayDate]);

    useEffect(() => {
        void fetchLeaves();
        const channel = supabase
            .channel('admin-leaves-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => {
                void fetchLeaves();
            })
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [fetchLeaves, supabase]);

    const scopedRows = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return rows.filter(row => {
            if (selectedEmployee && row.employee_id !== selectedEmployee) return false;
            if (selectedStore !== 'all' && row.profiles?.store_id !== selectedStore) return false;
            if (needle) {
                const name = (row.profiles?.full_name ?? '').toLowerCase();
                const reason = (row.reason ?? '').toLowerCase();
                if (!name.includes(needle) && !reason.includes(needle)) return false;
            }
            return true;
        });
    }, [rows, selectedEmployee, selectedStore, search]);

    const currentMonthPrefix = todayDate.slice(0, 7);

    const getLeaveBreakdown = useCallback((row: LeaveRow) => {
        const roster = rosterByEmployee.get(row.employee_id);
        return computeLeaveBreakdown(row.start_date, row.end_date, roster);
    }, [rosterByEmployee]);

    const stats = useMemo(() => {
        let pending = 0;
        let pendingDays = 0;
        let approved = 0;
        let approvedThisMonth = 0;
        let approvedThisMonthDays = 0;
        let declined = 0;
        let onLeaveToday = 0;

        for (const row of scopedRows) {
            const days = getLeaveBreakdown(row).leaveDays;
            if (row.status === 'pending') {
                pending++;
                pendingDays += days;
            } else if (row.status === 'approved') {
                approved++;
                if (row.start_date.slice(0, 7) === currentMonthPrefix || row.end_date.slice(0, 7) === currentMonthPrefix) {
                    approvedThisMonth++;
                    approvedThisMonthDays += days;
                }
                if (todayDate >= row.start_date.slice(0, 10) && todayDate <= row.end_date.slice(0, 10)) {
                    onLeaveToday++;
                }
            } else if (row.status === 'declined') {
                declined++;
            }
        }

        return {
            pending,
            pendingDays,
            approved,
            approvedThisMonth,
            approvedThisMonthDays,
            declined,
            history: approved + declined,
            onLeaveToday,
        };
    }, [scopedRows, currentMonthPrefix, todayDate, getLeaveBreakdown]);

    const filteredRows = useMemo(() => {
        const subset = scopedRows.filter(row => {
            if (activeTab === 'pending') return row.status === 'pending';
            if (activeTab === 'approved') return row.status === 'approved';
            if (activeTab === 'declined') return row.status === 'declined';
            return row.status !== 'pending';
        });
        return [...subset].sort((a, b) =>
            activeTab === 'pending'
                ? a.start_date.localeCompare(b.start_date)
                : b.start_date.localeCompare(a.start_date)
        );
    }, [scopedRows, activeTab]);
    const pageCount = Math.max(1, Math.ceil(filteredRows.length / 25));
    const visiblePage = Math.min(page, pageCount);
    const pageRows = filteredRows.slice((visiblePage - 1) * 25, visiblePage * 25);

    const overlapCounts = useMemo(() => {
        const activeOrPending = rows.filter(row => row.status === 'approved' || row.status === 'pending');
        const map = new Map<string, number>();
        for (const row of activeOrPending) {
            const count = activeOrPending.filter(other =>
                other.id !== row.id
                && other.employee_id !== row.employee_id
                && (!row.profiles?.store_id || other.profiles?.store_id === row.profiles.store_id)
                && rangesOverlap(row.start_date, row.end_date, other.start_date, other.end_date)
            ).length;
            if (count > 0) map.set(row.id, count);
        }
        return map;
    }, [rows]);

    const handleAction = async (row: LeaveRow, status: 'approved' | 'declined') => {
        const leaveType = row.leave_type ?? legacyTypes[row.id];
        if (status === 'approved' && !leaveType) {
            toast.error('Choose a leave type before approval.');
            return;
        }
        setActingId(row.id);
        // Preserve existing production update attribution (approved_by exists on hosted table).
        const payload = { status, leave_type: leaveType ?? null, approved_by: adminId } as Database['public']['Tables']['leave_requests']['Update'];
        const { error: updateError } = await supabase
            .from('leave_requests')
            .update(payload)
            .eq('id', row.id);
        setActingId(null);

        if (updateError) {
            toast.error(`Could not ${status === 'approved' ? 'approve' : 'decline'} request: ${updateError.message}`);
            return;
        }
        toast.success(
            status === 'approved'
                ? `Approved leave for ${row.profiles?.full_name || 'staff member'}.`
                : `Declined leave for ${row.profiles?.full_name || 'staff member'}.`
        );
        void fetchLeaves();
    };

    const classifyLegacy = async (row: LeaveRow) => {
        const leaveType = legacyTypes[row.id];
        if (!leaveType) { toast.error('Choose a leave type.'); return; }
        setActingId(row.id);
        const { data: updated, error: updateError } = await supabase.from('leave_requests')
            .update({ leave_type: leaveType }).eq('id', row.id).eq('status', 'approved').is('leave_type', null)
            .select('id').maybeSingle();
        setActingId(null);
        if (updateError) { toast.error(updateError.message); return; }
        if (!updated) { toast.error('This request changed. Refresh and try again.'); void fetchLeaves(); return; }
        toast.success('Historical leave classified.');
        void fetchLeaves();
    };

    const handleExportCsv = () => {
        const headers = ['Employee', 'Branch', 'Start Date', 'End Date', 'Leave Days', 'Week Offs Excluded', 'Leave Type', 'Status', 'Reason'];
        const csvRows = filteredRows.map(row => {
            const breakdown = getLeaveBreakdown(row);
            return [
                row.profiles?.full_name || 'Staff member',
                row.profiles?.store_id ? (storeNames.get(row.profiles.store_id) ?? '') : '',
                row.start_date.slice(0, 10),
                row.end_date.slice(0, 10),
                breakdown.leaveDays,
                breakdown.weekOffDates.length,
                row.leave_type ? LEAVE_LABELS[row.leave_type] : 'Legacy untyped',
                row.status,
                row.reason ?? '',
            ];
        });
        downloadCsv(`leave-requests-${activeTab}-${todayDate}.csv`, headers, csvRows);
    };

    const resetFilters = () => {
        setPage(1);
        setSelectedEmployee('');
        setSelectedStore('all');
        setSearch('');
    };

    const tabs: Array<{ id: LeaveTab; label: string; count: number }> = [
        { id: 'pending', label: 'Pending', count: stats.pending },
        { id: 'approved', label: 'Approved', count: stats.approved },
        { id: 'declined', label: 'Declined', count: stats.declined },
        { id: 'history', label: 'All history', count: stats.history },
    ];

    if (loading) return <AdminPageSkeleton />;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Leave requests"
                description="Review pending time off, check overlapping coverage, and browse leave history"
                actions={
                    <>
                        <Link href="/admin/roaster" className="admin-btn-secondary">
                            <CalendarDays size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Roster calendar</span>
                        </Link>
                        {canManageAllowances && <Link href="/admin/leaves/allowances" className="admin-btn-secondary">Annual allowances</Link>}
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={filteredRows.length === 0}
                            className="admin-btn-secondary disabled:opacity-50"
                        >
                            <Download size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Export CSV</span>
                        </button>
                    </>
                }
            />

            {/* KPI Summary Strip */}
            <section aria-label="Leave summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Pending review</span>
                        <Clock size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.pending}</p>
                    <p className="admin-kpi-meta">{stats.pendingDays} day{stats.pendingDays === 1 ? '' : 's'} requested</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>On leave today</span>
                        <CalendarOff size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.onLeaveToday}</p>
                    <p className="admin-kpi-meta">Approved for today</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Approved this month</span>
                        <CheckCircle2 size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.approvedThisMonth}</p>
                    <p className="admin-kpi-meta">{stats.approvedThisMonthDays} day{stats.approvedThisMonthDays === 1 ? '' : 's'} total</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Declined</span>
                        <AlertCircle size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.declined}</p>
                    <p className="admin-kpi-meta">In recent history</p>
                </div>
            </section>

            {error && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700"
                >
                    <span>{error}</span>
                    <button type="button" onClick={() => void fetchLeaves(true)} className="admin-btn-secondary">
                        Retry
                    </button>
                </div>
            )}

            {/* Main Card */}
            <section aria-label="Leave requests list" className="admin-surface-card">
                <div className="space-y-3 px-[18px] py-4 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter leave status">
                            {tabs.map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    aria-pressed={activeTab === tab.id}
                                    onClick={() => { setActiveTab(tab.id); setPage(1); }}
                                    className="admin-filter-tab"
                                >
                                    <span>{tab.label}</span>
                                    <span className="text-[var(--store-muted)]">{tab.count}</span>
                                </button>
                            ))}
                        </div>

                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => void fetchLeaves(true)}
                                disabled={refreshing}
                                className="admin-icon-button"
                                aria-label="Refresh leave requests"
                                title="Refresh"
                            >
                                <RefreshCw size={15} className={refreshing ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={resetFilters}
                                className="admin-icon-button"
                                aria-label="Reset filters"
                                title="Reset filters"
                            >
                                <RotateCcw size={15} aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[180px]">
                            <Search
                                size={14}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--store-muted)]"
                                aria-hidden="true"
                            />
                            <input
                                type="search"
                                value={search}
                                onChange={event => setSearch(event.target.value)}
                                placeholder="Search staff or reason…"
                                aria-label="Search leave requests"
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] pl-9 pr-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            />
                        </div>

                        <select
                            value={selectedEmployee}
                            onChange={event => setSelectedEmployee(event.target.value)}
                            aria-label="Filter by employee"
                            className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)] min-w-[160px]"
                        >
                            <option value="">All staff</option>
                            {employees.map(emp => (
                                <option key={emp.id} value={emp.id}>{emp.full_name}</option>
                            ))}
                        </select>

                        {stores.length > 1 && (
                            <select
                                value={selectedStore}
                                onChange={event => setSelectedStore(event.target.value)}
                                aria-label="Filter by branch"
                                className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            >
                                <option value="all">All branches</option>
                                {stores.map(store => (
                                    <option key={store.id} value={store.id}>{store.name || 'Store'}</option>
                                ))}
                            </select>
                        )}
                    </div>
                </div>

                {filteredRows.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                        <Users size={22} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                        <p className="text-[14px] font-medium text-[var(--store-ink)]">
                            {activeTab === 'pending'
                                ? 'No pending leave requests'
                                : 'No matching leave records'}
                        </p>
                        <p className="mt-1.5 text-[13px] text-[var(--store-muted)]">
                            {activeTab === 'pending'
                                ? 'New employee time-off requests will appear here automatically.'
                                : 'Try clearing filters or switching to another status tab.'}
                        </p>
                    </div>
                ) : (
                    <ul aria-label="Leave request rows" className="divide-y divide-[var(--store-border)]">
                        {pageRows.map(row => {
                            const name = row.profiles?.full_name || 'Staff member';
                            const branchName = row.profiles?.store_id ? storeNames.get(row.profiles.store_id) : null;
                            const breakdown = getLeaveBreakdown(row);
                            const days = breakdown.leaveDays;
                            const weekOffCount = breakdown.weekOffDates.length;
                            const overlaps = overlapCounts.get(row.id) ?? 0;
                            const isBusy = actingId === row.id;

                            return (
                                <li
                                    key={row.id}
                                    className="px-[18px] py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[var(--store-canvas)] transition-colors"
                                >
                                    <div className="flex items-start gap-3 min-w-0 lg:w-[270px] shrink-0">
                                        <div className="admin-staff-avatar" aria-hidden="true">
                                            {name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">{name}</p>
                                            <p className="text-[12.5px] text-[var(--store-secondary)] mt-0.5">
                                                {formatDateRange(row.start_date, row.end_date)}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                <span className="admin-status-chip admin-status-neutral">
                                                    {days} leave day{days === 1 ? '' : 's'}
                                                </span>
                                                {weekOffCount > 0 && (
                                                    <span className="admin-status-chip admin-status-neutral">
                                                        {weekOffCount} week off excl.
                                                    </span>
                                                )}
                                                {row.leave_type && <span className="admin-status-chip admin-status-neutral">{LEAVE_LABELS[row.leave_type]}</span>}
                                                {stores.length > 1 && branchName && (
                                                    <span className="text-[11.5px] text-[var(--store-muted)]">{branchName}</span>
                                                )}
                                                {overlaps > 0 && row.status !== 'declined' && (
                                                    <span className="admin-status-chip admin-status-warning">
                                                        Overlaps {overlaps} other{overlaps === 1 ? '' : 's'}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <p className="text-[13px] text-[var(--store-secondary)] flex-1 min-w-0 break-words">
                                        {row.reason?.trim() || 'No reason provided.'}
                                    </p>

                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        {!row.leave_type && row.status === 'approved' && <>
                                            <select aria-label={`Leave type for ${name}`} value={legacyTypes[row.id] ?? ''}
                                                onChange={event => setLegacyTypes(previous => ({ ...previous, [row.id]: event.target.value as LeaveType }))}
                                                className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] p-2 text-sm">
                                                <option value="">Choose type</option>
                                                {LEAVE_TYPES.map(type => <option key={type} value={type}>{LEAVE_LABELS[type]}</option>)}
                                            </select>
                                            <button type="button" disabled={isBusy || !legacyTypes[row.id]} onClick={() => void classifyLegacy(row)}
                                                className="admin-btn-secondary disabled:opacity-50">Apply type</button>
                                        </>}
                                        {row.status === 'pending' ? (
                                            <>
                                                {!row.leave_type && <select aria-label={`Leave type for ${name}`} value={legacyTypes[row.id] ?? ''}
                                                    onChange={event => setLegacyTypes(previous => ({ ...previous, [row.id]: event.target.value as LeaveType }))}
                                                    className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] p-2 text-sm">
                                                    <option value="">Choose type</option>
                                                    {LEAVE_TYPES.map(type => <option key={type} value={type}>{LEAVE_LABELS[type]}</option>)}
                                                </select>}
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => void handleAction(row, 'declined')}
                                                    className="admin-btn-secondary flex-1 lg:flex-initial text-[var(--store-negative)] disabled:opacity-60"
                                                >
                                                    <X size={14} aria-hidden="true" />
                                                    <span>Decline</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => void handleAction(row, 'approved')}
                                                    className="admin-btn-primary flex-1 lg:flex-initial disabled:opacity-60"
                                                >
                                                    {isBusy
                                                        ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                                                        : <Check size={14} aria-hidden="true" />}
                                                    <span>Approve</span>
                                                </button>
                                            </>
                                        ) : (
                                            <span
                                                className={`admin-status-chip ${
                                                    row.status === 'approved' ? 'admin-status-positive' : 'admin-status-negative'
                                                }`}
                                            >
                                                {row.status === 'approved'
                                                    ? <Check size={12} aria-hidden="true" />
                                                    : <X size={12} aria-hidden="true" />}
                                                <span>{row.status === 'approved' ? 'Approved' : 'Declined'}</span>
                                            </span>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
            {filteredRows.length > 25 && <nav aria-label="Leave request pages" className="flex items-center justify-end gap-3 text-sm text-[var(--store-secondary)]">
                <button type="button" className="admin-btn-secondary" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}>Previous</button>
                <span>Page {visiblePage} of {pageCount}</span>
                <button type="button" className="admin-btn-secondary" disabled={visiblePage === pageCount} onClick={() => setPage(visiblePage + 1)}>Next</button>
            </nav>}
        </div>
    );
}
