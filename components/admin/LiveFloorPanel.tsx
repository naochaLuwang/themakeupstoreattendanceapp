'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertCircle,
    ArrowRight,
    ArrowUpRight,
    CalendarOff,
    CheckCircle2,
    Clock,
    RefreshCw,
    Search,
    UserCheck,
    Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { LEAVE_LABELS, type LeaveType } from '@/lib/leave/allowances';
import type { Database } from '@/lib/supabase/database.types';
import type { AdminNavCounts } from '@/lib/admin/navigation';
import type { AttentionItem, StoreOpsSnapshot, StoreOption } from '@/lib/admin/overview';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

type AttendanceRow = Database['public']['Tables']['attendance']['Row'] & {
    profiles: { full_name: string | null; store_id: string | null } | null;
    shifts: { shift_label: string | null; start_time: string; end_time: string | null } | null;
};

type ShiftRow = {
    id: string;
    employee_id: string | null;
    start_time: string;
    end_time: string | null;
    shift_label: string | null;
    status: string | null;
    profiles: { full_name: string | null; store_id: string | null } | null;
};

type TodayLeaveRow = {
    id: string;
    employee_id: string;
    leave_type: LeaveType | null;
    start_date: string;
    end_date: string;
    profiles: { full_name: string | null; store_id: string | null } | null;
};

type FloorTab = 'on_floor' | 'expected' | 'on_leave' | 'completed' | 'all';
type SortMode = 'status' | 'name' | 'time';

interface UnifiedRow {
    key: string;
    employeeId: string;
    name: string;
    storeId: string | null;
    shiftLabel: string;
    schedStart: string | null;
    schedEnd: string | null;
    checkIn: string | null;
    checkOut: string | null;
    kind: 'on_floor' | 'expected' | 'on_leave' | 'completed';
    leaveTypeLabel: string | null;
    lateMinutes: number;
    earlyMinutes: number;
    overtimeMinutes: number;
    hasShift: boolean;
    missedStart: boolean;
}

interface LiveFloorPanelProps {
    todayDate: string;
    stores: StoreOption[];
    counts: AdminNavCounts;
    attention: AttentionItem[];
    storeOps: StoreOpsSnapshot;
}

function extractLocalTime(timeString: string | null): string | null {
    if (!timeString) return null;
    if (timeString.includes('T')) return timeString.split('T')[1].substring(0, 5);
    if (timeString.includes(' ')) return timeString.split(' ')[1].substring(0, 5);
    return null;
}

function formatTime12H(iso: string | null | undefined): string {
    const time24 = extractLocalTime(iso ?? null);
    if (!time24) return '—';
    const [hours, minutes] = time24.split(':').map(Number);
    const period = hours >= 12 ? 'PM' : 'AM';
    const hours12 = hours % 12 || 12;
    return `${hours12}:${minutes.toString().padStart(2, '0')} ${period}`;
}

function formatActualTime(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

function formatDuration(mins: number): string {
    const abs = Math.abs(mins);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function getScheduledAnchor(referenceIso: string, shiftTime: string | null | undefined): Date | null {
    const literalTime = extractLocalTime(shiftTime ?? null);
    if (!literalTime) return null;
    const base = new Date(referenceIso);
    const [hours, minutes] = literalTime.split(':').map(Number);
    const combined = new Date(base);
    combined.setHours(hours, minutes, 0, 0);
    return combined;
}

function statusPriority(row: UnifiedRow): number {
    if (row.kind === 'on_floor' && row.lateMinutes > 0) return 0;
    if (row.kind === 'on_floor' && row.overtimeMinutes > 0) return 1;
    if (row.kind === 'on_floor' && !row.hasShift) return 2;
    if (row.kind === 'expected' && row.missedStart) return 3;
    if (row.kind === 'on_floor') return 4;
    if (row.kind === 'expected') return 5;
    if (row.kind === 'on_leave') return 6;
    return 7;
}

const attentionTone: Record<AttentionItem['kind'], string> = {
    override: 'admin-status-negative',
    leave: 'admin-status-warning',
    swap: 'admin-status-info',
};

const attentionLabel: Record<AttentionItem['kind'], string> = {
    override: 'Override',
    leave: 'Leave',
    swap: 'Swap',
};

export default function LiveFloorPanel({
    todayDate,
    stores,
    counts,
    attention,
    storeOps,
}: LiveFloorPanelProps) {
    const supabase = useMemo(() => createClient(), []);
    const [openAttendance, setOpenAttendance] = useState<AttendanceRow[]>([]);
    const [todayCompleted, setTodayCompleted] = useState<AttendanceRow[]>([]);
    const [todayShifts, setTodayShifts] = useState<ShiftRow[]>([]);
    const [todayLeaves, setTodayLeaves] = useState<TodayLeaveRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
    const [now, setNow] = useState(() => new Date());

    const [activeTab, setActiveTab] = useState<FloorTab>('on_floor');
    const [search, setSearch] = useState('');
    const [sortBy, setSortBy] = useState<SortMode>('status');
    const [selectedStore, setSelectedStore] = useState('all');

    const storeNames = useMemo(() => {
        const map = new Map<string, string>();
        for (const store of stores) {
            if (store.name) map.set(store.id, store.name);
        }
        return map;
    }, [stores]);

    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60_000);
        return () => clearInterval(timer);
    }, []);

    const fetchFloor = useCallback(async (showSpinner = false) => {
        if (showSpinner) setRefreshing(true);
        const dayStart = new Date(`${todayDate}T00:00:00+05:30`);
        const dayEnd = new Date(dayStart.getTime() + 86400_000);
        const tomorrowDate = new Date(Date.parse(`${todayDate}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);

        const [openRes, completedRes, shiftsRes, leavesRes] = await Promise.all([
            supabase
                .from('attendance')
                .select('*, profiles (full_name, store_id), shifts (shift_label, start_time, end_time)')
                .is('check_out', null)
                .overrideTypes<AttendanceRow[], { merge: false }>(),
            supabase
                .from('attendance')
                .select('*, profiles (full_name, store_id), shifts (shift_label, start_time, end_time)')
                .not('check_out', 'is', null)
                .gte('check_in', dayStart.toISOString())
                .lt('check_in', dayEnd.toISOString())
                .overrideTypes<AttendanceRow[], { merge: false }>(),
            supabase
                .from('shifts')
                .select('id, employee_id, start_time, end_time, shift_label, status, profiles (full_name, store_id)')
                .gte('start_time', `${todayDate}T00:00:00Z`)
                .lt('start_time', `${tomorrowDate}T00:00:00Z`)
                .overrideTypes<ShiftRow[], { merge: false }>(),
            supabase
                .from('leave_requests')
                .select('id, employee_id, leave_type, start_date, end_date, profiles:employee_id (full_name, store_id)')
                .eq('status', 'approved')
                .lte('start_date', todayDate)
                .gte('end_date', todayDate)
                .overrideTypes<TodayLeaveRow[], { merge: false }>(),
        ]);

        if (openRes.error) {
            setError('Attendance couldn’t be loaded. Please try again.');
        } else {
            setError(null);
            setOpenAttendance(openRes.data ?? []);
            setTodayCompleted(completedRes.error ? [] : (completedRes.data ?? []));
            setTodayShifts(shiftsRes.error ? [] : (shiftsRes.data ?? []));
            setTodayLeaves(leavesRes.error ? [] : (leavesRes.data ?? []));
            setLastUpdated(new Date());
        }
        setLoading(false);
        setRefreshing(false);
    }, [supabase, todayDate]);

    useEffect(() => {
        void fetchFloor();
        const channel = supabase
            .channel('admin-overview-live')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => {
                void fetchFloor();
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => {
                void fetchFloor();
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, () => {
                void fetchFloor();
            })
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [fetchFloor, supabase]);

    const allRows = useMemo<UnifiedRow[]>(() => {
        const rows: UnifiedRow[] = [];
        const coveredShiftIds = new Set<string>();
        const coveredEmployeeIds = new Set<string>();
        const shiftByEmployee = new Map<string, ShiftRow>();
        for (const shift of todayShifts) {
            if (shift.employee_id && shift.status !== 'cancelled' && shift.status !== 'off') {
                shiftByEmployee.set(shift.employee_id, shift);
            }
        }
        const onLeaveEmployeeIds = new Set(todayLeaves.map(l => l.employee_id));

        for (const rec of openAttendance) {
            if (rec.shift_id) coveredShiftIds.add(rec.shift_id);
            coveredEmployeeIds.add(rec.employee_id);
            const schedStart = getScheduledAnchor(rec.check_in, rec.shifts?.start_time);
            const schedEnd = getScheduledAnchor(rec.check_in, rec.shifts?.end_time);
            const diffIn = schedStart ? Math.floor((new Date(rec.check_in).getTime() - schedStart.getTime()) / 60_000) : 0;
            const overtimeMinutes = schedEnd && now > schedEnd ? Math.floor((now.getTime() - schedEnd.getTime()) / 60_000) : 0;
            rows.push({
                key: `open-${rec.id}`,
                employeeId: rec.employee_id,
                name: rec.profiles?.full_name || 'Staff member',
                storeId: rec.store_id ?? rec.profiles?.store_id ?? null,
                shiftLabel: rec.shifts?.shift_label || 'Unscheduled shift',
                schedStart: rec.shifts?.start_time ?? null,
                schedEnd: rec.shifts?.end_time ?? null,
                checkIn: rec.check_in,
                checkOut: null,
                kind: 'on_floor',
                leaveTypeLabel: null,
                lateMinutes: diffIn > 0 ? diffIn : 0,
                earlyMinutes: diffIn < 0 ? Math.abs(diffIn) : 0,
                overtimeMinutes,
                hasShift: Boolean(rec.shifts),
                missedStart: false,
            });
        }

        for (const rec of todayCompleted) {
            if (rec.shift_id) coveredShiftIds.add(rec.shift_id);
            coveredEmployeeIds.add(rec.employee_id);
            const schedStart = getScheduledAnchor(rec.check_in, rec.shifts?.start_time);
            const diffIn = schedStart ? Math.floor((new Date(rec.check_in).getTime() - schedStart.getTime()) / 60_000) : 0;
            rows.push({
                key: `done-${rec.id}`,
                employeeId: rec.employee_id,
                name: rec.profiles?.full_name || 'Staff member',
                storeId: rec.store_id ?? rec.profiles?.store_id ?? null,
                shiftLabel: rec.shifts?.shift_label || 'Shift',
                schedStart: rec.shifts?.start_time ?? null,
                schedEnd: rec.shifts?.end_time ?? null,
                checkIn: rec.check_in,
                checkOut: rec.check_out,
                kind: 'completed',
                leaveTypeLabel: null,
                lateMinutes: diffIn > 0 ? diffIn : 0,
                earlyMinutes: diffIn < 0 ? Math.abs(diffIn) : 0,
                overtimeMinutes: 0,
                hasShift: Boolean(rec.shifts),
                missedStart: false,
            });
        }

        for (const leave of todayLeaves) {
            const origShift = shiftByEmployee.get(leave.employee_id);
            rows.push({
                key: `leave-${leave.id}`,
                employeeId: leave.employee_id,
                name: leave.profiles?.full_name || 'Staff member',
                storeId: leave.profiles?.store_id ?? null,
                shiftLabel: origShift?.shift_label || 'Approved leave',
                schedStart: origShift?.start_time ?? null,
                schedEnd: origShift?.end_time ?? null,
                checkIn: null,
                checkOut: null,
                kind: 'on_leave',
                leaveTypeLabel: leave.leave_type ? LEAVE_LABELS[leave.leave_type] : 'Approved leave',
                lateMinutes: 0,
                earlyMinutes: 0,
                overtimeMinutes: 0,
                hasShift: Boolean(origShift),
                missedStart: false,
            });
        }

        for (const shift of todayShifts) {
            if (!shift.employee_id) continue;
            if (shift.status === 'cancelled' || shift.status === 'off') continue;
            if (coveredShiftIds.has(shift.id) || coveredEmployeeIds.has(shift.employee_id)) continue;
            if (onLeaveEmployeeIds.has(shift.employee_id)) continue;
            const schedStartDate = new Date(shift.start_time.slice(0, 19) + '+05:30');
            const missedStart = !Number.isNaN(schedStartDate.getTime()) && now.getTime() > schedStartDate.getTime() + 10 * 60_000;
            rows.push({
                key: `shift-${shift.id}`,
                employeeId: shift.employee_id,
                name: shift.profiles?.full_name || 'Staff member',
                storeId: shift.profiles?.store_id ?? null,
                shiftLabel: shift.shift_label || 'Scheduled shift',
                schedStart: shift.start_time,
                schedEnd: shift.end_time,
                checkIn: null,
                checkOut: null,
                kind: 'expected',
                leaveTypeLabel: null,
                lateMinutes: 0,
                earlyMinutes: 0,
                overtimeMinutes: 0,
                hasShift: true,
                missedStart,
            });
        }

        return rows;
    }, [openAttendance, todayCompleted, todayShifts, todayLeaves, now]);

    const branchScopedRows = useMemo(
        () => (selectedStore === 'all' ? allRows : allRows.filter(row => row.storeId === selectedStore)),
        [allRows, selectedStore]
    );

    const tabCounts = useMemo(() => {
        let onFloor = 0;
        let expected = 0;
        let onLeave = 0;
        let completed = 0;
        let lateCount = 0;
        let overdueExpected = 0;
        for (const row of branchScopedRows) {
            if (row.kind === 'on_floor') {
                onFloor++;
                if (row.lateMinutes > 0) lateCount++;
            } else if (row.kind === 'expected') {
                expected++;
                if (row.missedStart) overdueExpected++;
            } else if (row.kind === 'on_leave') {
                onLeave++;
            } else {
                completed++;
                if (row.lateMinutes > 0) lateCount++;
            }
        }
        return { onFloor, expected, onLeave, completed, all: branchScopedRows.length, lateCount, overdueExpected };
    }, [branchScopedRows]);

    const onDutyByShift = useMemo(() => {
        const leaveSet = new Set(todayLeaves.map(l => l.employee_id));
        const groups = new Map<string, Array<{ id: string; name: string; timeRange: string }>>();
        for (const shift of todayShifts) {
            if (!shift.employee_id || shift.status === 'cancelled' || shift.status === 'off') continue;
            if (leaveSet.has(shift.employee_id)) continue;
            const storeId = shift.profiles?.store_id ?? null;
            if (selectedStore !== 'all' && storeId !== selectedStore) continue;
            const label = shift.shift_label || 'Scheduled';
            const list = groups.get(label) ?? [];
            list.push({
                id: shift.id,
                name: shift.profiles?.full_name || 'Staff member',
                timeRange: `${formatTime12H(shift.start_time)} – ${formatTime12H(shift.end_time)}`,
            });
            groups.set(label, list);
        }
        return Array.from(groups.entries());
    }, [todayShifts, todayLeaves, selectedStore]);

    const onLeaveRoster = useMemo(
        () => branchScopedRows.filter(row => row.kind === 'on_leave'),
        [branchScopedRows]
    );

    const filteredRows = useMemo(() => {
        const needle = search.trim().toLowerCase();
        const result = branchScopedRows.filter(row => {
            if (activeTab !== 'all' && row.kind !== activeTab) return false;
            if (!needle) return true;
            const storeName = row.storeId ? (storeNames.get(row.storeId) ?? '').toLowerCase() : '';
            return row.name.toLowerCase().includes(needle)
                || row.shiftLabel.toLowerCase().includes(needle)
                || storeName.includes(needle);
        });

        return [...result].sort((a, b) => {
            if (sortBy === 'name') return a.name.localeCompare(b.name);
            if (sortBy === 'time') {
                const timeA = a.checkIn ?? a.schedStart ?? '';
                const timeB = b.checkIn ?? b.schedStart ?? '';
                return timeA.localeCompare(timeB);
            }
            const diff = statusPriority(a) - statusPriority(b);
            if (diff !== 0) return diff;
            return a.name.localeCompare(b.name);
        });
    }, [branchScopedRows, activeTab, search, sortBy, storeNames]);

    const totalApprovals = counts.leaves + counts.swaps + counts.overrides;
    const totalStoreOpsOpen = storeOps.pendingDamage + storeOps.openIncidents + storeOps.pendingRestocks;
    const scheduledDenom = tabCounts.onFloor + tabCounts.expected + tabCounts.completed;

    if (loading) return <AdminPageSkeleton />;

    return (
        <div className="space-y-5">
            {error && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700"
                >
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={() => void fetchFloor(true)}
                        className="admin-btn-secondary"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* KPI Summary Strip */}
            <section aria-label="Today’s summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>On floor</span>
                        <Users size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value" aria-live="polite">
                        {tabCounts.onFloor}
                        {scheduledDenom > 0 && (
                            <span className="text-[15px] font-normal text-[var(--store-muted)]"> / {scheduledDenom}</span>
                        )}
                    </p>
                    <p className="admin-kpi-meta">
                        {tabCounts.expected > 0
                            ? `${tabCounts.expected} expected later`
                            : tabCounts.completed > 0
                                ? `${tabCounts.completed} completed today`
                                : 'No remaining shifts scheduled'}
                    </p>
                </div>

                <Link href="/admin/logs" className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Late arrivals</span>
                        <Clock size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{tabCounts.lateCount}</p>
                    <p className="admin-kpi-meta">
                        {tabCounts.overdueExpected > 0
                            ? `${tabCounts.overdueExpected} past shift start`
                            : 'vs today’s shift schedule'}
                    </p>
                </Link>

                <Link
                    href={counts.leaves > 0 ? '/admin/leaves' : '/admin/weekoff-request'}
                    className="admin-kpi-card"
                >
                    <span className="admin-kpi-label">
                        <span>Pending approvals</span>
                        <AlertCircle size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{totalApprovals}</p>
                    <p className="admin-kpi-meta">
                        {totalApprovals === 0
                            ? 'All requests reviewed'
                            : [
                                counts.leaves ? `${counts.leaves} leave` : '',
                                counts.swaps ? `${counts.swaps} swap` : '',
                                counts.overrides ? `${counts.overrides} override` : '',
                            ].filter(Boolean).join(' · ')}
                    </p>
                </Link>

                <Link href="/admin/store-operations" className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Store ops open</span>
                        <ArrowUpRight size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{totalStoreOpsOpen}</p>
                    <p className="admin-kpi-meta">
                        {storeOps.checklistsToday} checklist{storeOps.checklistsToday === 1 ? '' : 's'} done · {storeOps.tasksToday} task{storeOps.tasksToday === 1 ? '' : 's'} due
                    </p>
                </Link>
            </section>

            {/* Main 2/3 + Rail 1/3 */}
            <div className="admin-overview-grid">
                {/* Live Floor & Schedule */}
                <section aria-labelledby="floor-heading" className="admin-surface-card">
                    <div className="admin-surface-head">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <h2 id="floor-heading" className="admin-section-title">Live floor &amp; schedule</h2>
                            <span className="admin-live-pill">
                                <span className="admin-live-dot" aria-hidden="true" />
                                Live
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            {lastUpdated && (
                                <span className="text-[12px] text-[var(--store-muted)] whitespace-nowrap">
                                    Updated {lastUpdated.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={() => void fetchFloor(true)}
                                disabled={refreshing}
                                className="admin-icon-button"
                                aria-label="Refresh floor status"
                                title="Refresh floor status"
                            >
                                <RefreshCw size={15} className={refreshing ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    {/* Tabs & Filters */}
                    <div className="flex flex-col gap-3 px-[18px] py-3 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter staff status">
                            {([
                                { id: 'on_floor', label: 'On floor', count: tabCounts.onFloor },
                                { id: 'expected', label: 'Expected', count: tabCounts.expected },
                                { id: 'on_leave', label: 'On leave', count: tabCounts.onLeave },
                                { id: 'completed', label: 'Completed', count: tabCounts.completed },
                                { id: 'all', label: 'All today', count: tabCounts.all },
                            ] as const).map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    aria-pressed={activeTab === tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className="admin-filter-tab"
                                >
                                    <span>{tab.label}</span>
                                    <span className="text-[var(--store-muted)]">{tab.count}</span>
                                </button>
                            ))}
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
                                    placeholder="Filter by name or shift…"
                                    aria-label="Filter staff by name or shift"
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] pl-9 pr-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                                />
                            </div>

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

                            <select
                                value={sortBy}
                                onChange={event => setSortBy(event.target.value as SortMode)}
                                aria-label="Sort staff list"
                                className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            >
                                <option value="status">Sort: Priority</option>
                                <option value="name">Sort: Name</option>
                                <option value="time">Sort: Time</option>
                            </select>
                        </div>
                    </div>

                    {/* Rows */}
                    {filteredRows.length === 0 ? (
                        <div className="px-6 py-14 text-center">
                            <Users size={22} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                            <p className="text-[14px] font-medium text-[var(--store-ink)]">
                                {search.trim()
                                    ? 'No staff match your filter'
                                    : activeTab === 'on_floor'
                                        ? 'No staff are clocked in right now'
                                        : activeTab === 'expected'
                                            ? 'No pending shifts remaining today'
                                            : activeTab === 'on_leave'
                                                ? 'No staff are on leave today'
                                                : activeTab === 'completed'
                                                    ? 'No completed shifts yet today'
                                                    : 'No attendance or shifts recorded today'}
                            </p>
                            <p className="mt-1.5 text-[13px] text-[var(--store-muted)]">
                                {search.trim()
                                    ? 'Try clearing the search box or switching tabs.'
                                    : activeTab === 'on_floor' && tabCounts.expected > 0
                                        ? `${tabCounts.expected} team member${tabCounts.expected === 1 ? ' is' : 's are'} scheduled today. Switch to Expected to review.`
                                        : 'Updates appear automatically when staff clock in or out.'}
                            </p>
                        </div>
                    ) : (
                        <ul aria-label="Staff attendance rows">
                            {filteredRows.map(row => {
                                const branchName = row.storeId ? storeNames.get(row.storeId) : null;
                                return (
                                    <li key={row.key} className="admin-floor-row">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="admin-staff-avatar" aria-hidden="true">
                                                {row.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">{row.name}</p>
                                                <p className="text-[12px] text-[var(--store-muted)] truncate">
                                                    {[row.shiftLabel, stores.length > 1 ? branchName : null].filter(Boolean).join(' · ')}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="hidden sm:block text-[12.5px] text-[var(--store-secondary)] whitespace-nowrap">
                                            {row.schedStart
                                                ? `${formatTime12H(row.schedStart)} – ${formatTime12H(row.schedEnd)}`
                                                : 'No shift'}
                                        </div>

                                        <div className="hidden sm:block text-[12.5px] text-[var(--store-ink)] whitespace-nowrap">
                                            {row.kind === 'expected' || row.kind === 'on_leave'
                                                ? '—'
                                                : row.kind === 'completed'
                                                    ? `${formatActualTime(row.checkIn)} – ${formatActualTime(row.checkOut)}`
                                                    : `In ${formatActualTime(row.checkIn)}`}
                                        </div>

                                        <div className="flex flex-wrap justify-end gap-1.5">
                                            {row.kind === 'on_floor' && row.lateMinutes > 0 && (
                                                <span className="admin-status-chip admin-status-warning">
                                                    <AlertCircle size={13} aria-hidden="true" />
                                                    Late {formatDuration(row.lateMinutes)}
                                                </span>
                                            )}
                                            {row.kind === 'on_floor' && row.lateMinutes === 0 && row.hasShift && (
                                                <span className="admin-status-chip admin-status-positive">
                                                    <UserCheck size={13} aria-hidden="true" />
                                                    {row.earlyMinutes > 0 ? `Early ${formatDuration(row.earlyMinutes)}` : 'On time'}
                                                </span>
                                            )}
                                            {row.kind === 'on_floor' && !row.hasShift && (
                                                <span className="admin-status-chip admin-status-negative">
                                                    <Clock size={13} aria-hidden="true" />
                                                    Unscheduled
                                                </span>
                                            )}
                                            {row.overtimeMinutes > 0 && (
                                                <span className="admin-status-chip admin-status-info">
                                                    OT {formatDuration(row.overtimeMinutes)}
                                                </span>
                                            )}
                                            {row.kind === 'expected' && (
                                                <span className={`admin-status-chip ${row.missedStart ? 'admin-status-negative' : 'admin-status-neutral'}`}>
                                                    <Clock size={13} aria-hidden="true" />
                                                    {row.missedStart ? `Due ${formatTime12H(row.schedStart)}` : `Starts ${formatTime12H(row.schedStart)}`}
                                                </span>
                                            )}
                                            {row.kind === 'on_leave' && (
                                                <span className="admin-status-chip admin-status-warning">
                                                    <CalendarOff size={13} aria-hidden="true" />
                                                    {row.leaveTypeLabel || 'On leave'}
                                                </span>
                                            )}
                                            {row.kind === 'completed' && (
                                                <span className="admin-status-chip admin-status-neutral">
                                                    <CheckCircle2 size={13} aria-hidden="true" />
                                                    {row.lateMinutes > 0 ? `Done · late ${formatDuration(row.lateMinutes)}` : 'Done'}
                                                </span>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                {/* Action Rail */}
                <aside aria-label="Action rail" className="space-y-4">
                    {/* Today's Duty & Leave Roster */}
                    <section aria-labelledby="today-roster-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="today-roster-heading" className="admin-section-title">Today’s roster</h2>
                            <Link href="/admin/schedule" className="text-[12.5px] font-medium text-[var(--store-accent-ink)] hover:underline">
                                Planner
                            </Link>
                        </div>
                        <div className="divide-y divide-[var(--store-border)]">
                            <div className="px-[18px] py-3.5 space-y-2.5">
                                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--store-muted)]">
                                    On duty today ({onDutyByShift.reduce((sum, [, list]) => sum + list.length, 0)})
                                </p>
                                {onDutyByShift.length === 0 ? (
                                    <p className="text-[12.5px] text-[var(--store-muted)]">No shifts scheduled today.</p>
                                ) : (
                                    <div className="space-y-2.5">
                                        {onDutyByShift.map(([label, staff]) => (
                                            <div key={label} className="space-y-1">
                                                <div className="flex items-center justify-between gap-2 text-[12px]">
                                                    <span className="font-semibold text-[var(--store-ink)]">{label}</span>
                                                    <span className="text-[var(--store-muted)]">{staff[0]?.timeRange}</span>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {staff.map(person => (
                                                        <span
                                                            key={person.id}
                                                            className="rounded-md border border-[var(--store-border)] bg-[var(--store-canvas)] px-2 py-0.5 text-[12px] text-[var(--store-secondary)]"
                                                        >
                                                            {person.name}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div className="px-[18px] py-3.5 space-y-2">
                                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--store-muted)]">
                                    On leave today ({onLeaveRoster.length})
                                </p>
                                {onLeaveRoster.length === 0 ? (
                                    <p className="text-[12.5px] text-[var(--store-muted)]">No one is on approved leave today.</p>
                                ) : (
                                    <ul className="space-y-1.5">
                                        {onLeaveRoster.map(person => (
                                            <li key={person.key} className="flex items-center justify-between gap-2 text-[12.5px]">
                                                <div className="min-w-0">
                                                    <span className="font-medium text-[var(--store-ink)] truncate">{person.name}</span>
                                                    {person.hasShift && (
                                                        <span className="ml-1.5 text-[11.5px] text-[var(--store-muted)]">
                                                            ({person.shiftLabel})
                                                        </span>
                                                    )}
                                                </div>
                                                <span className="admin-status-chip admin-status-warning shrink-0">
                                                    {person.leaveTypeLabel || 'Leave'}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* Needs Your Attention */}
                    <section aria-labelledby="attention-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="attention-heading" className="admin-section-title">Needs your attention</h2>
                            <span className="admin-nav-badge admin-nav-badge-alert">{totalApprovals}</span>
                        </div>
                        {attention.length === 0 ? (
                            <div className="px-[18px] py-8 text-center">
                                <CheckCircle2 size={20} className="mx-auto mb-2 text-[var(--store-positive)]" aria-hidden="true" />
                                <p className="text-[13.5px] font-medium text-[var(--store-ink)]">All caught up</p>
                                <p className="mt-1 text-[12.5px] text-[var(--store-muted)]">No pending leaves, swaps, or overrides.</p>
                            </div>
                        ) : (
                            <ul>
                                {attention.map(item => (
                                    <li key={item.id} className="border-b border-[var(--store-border)] last:border-b-0">
                                        <Link href={item.href} className="admin-rail-row">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <p className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">{item.title}</p>
                                                    <span className={`admin-status-chip ${attentionTone[item.kind]}`}>
                                                        {attentionLabel[item.kind]}
                                                    </span>
                                                </div>
                                                <p className="mt-0.5 text-[12px] text-[var(--store-muted)] truncate">{item.detail}</p>
                                            </div>
                                            <ArrowRight size={15} className="text-[var(--store-muted)] shrink-0" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {/* Store Operations Snapshot */}
                    <section aria-labelledby="ops-snapshot-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="ops-snapshot-heading" className="admin-section-title">Store operations</h2>
                            <Link href="/admin/store-operations" className="text-[12.5px] font-medium text-[var(--store-accent-ink)] hover:underline">
                                Open hub
                            </Link>
                        </div>
                        <ul>
                            {[
                                { label: 'Checklists completed today', value: String(storeOps.checklistsToday), href: '/admin/store-operations/daily-checklist', alert: false },
                                { label: 'Today’s tasks due', value: String(storeOps.tasksToday), href: '/admin/store-operations/tasks', alert: storeOps.tasksToday > 0 },
                                { label: 'Recent audit score', value: storeOps.auditCount > 0 ? `${storeOps.auditScore}%` : '—', href: '/admin/store-operations/audits', alert: false },
                                { label: 'Pending damage reports', value: String(storeOps.pendingDamage), href: '/admin/store-operations/damage-reports', alert: storeOps.pendingDamage > 0 },
                                { label: 'Open incidents', value: String(storeOps.openIncidents), href: '/admin/store-operations/incidents', alert: storeOps.openIncidents > 0 },
                                { label: 'Pending restocks', value: String(storeOps.pendingRestocks), href: '/admin/store-operations/restocking', alert: storeOps.pendingRestocks > 0 },
                                { label: 'Testers expiring (7d)', value: String(storeOps.expiringTesters), href: '/admin/store-operations/testers', alert: storeOps.expiringTesters > 0 },
                            ].map(metric => (
                                <li key={metric.label} className="border-b border-[var(--store-border)] last:border-b-0">
                                    <Link href={metric.href} className="admin-rail-row">
                                        <span className="text-[13px] text-[var(--store-secondary)]">{metric.label}</span>
                                        <span className={`text-[13.5px] font-semibold ${metric.alert ? 'text-[var(--store-accent-ink)]' : 'text-[var(--store-ink)]'}`}>
                                            {metric.value}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                </aside>
            </div>
        </div>
    );
}
