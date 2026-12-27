'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    AlertTriangle,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    Loader2,
    LogOut,
    MapPinOff,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import {
    createManualAttendanceIst,
    deleteManualAttendance,
    forceAttendanceClockOut,
    updateManualAttendance,
} from '@/app/actions/manual-attendance';
import { getAttendanceDate } from '@/lib/attendance/date';
import { downloadCsv } from '@/lib/store-ops/export';
import type { Database } from '@/lib/supabase/database.types';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface EmployeeOption {
    id: string;
    full_name: string | null;
    store_id: string | null;
}

interface StoreOption {
    id: string;
    name: string | null;
}

interface ShiftPresetOption {
    id: string;
    label: string | null;
    start_time: string | null;
    end_time: string | null;
}

type LogRow = Database['public']['Tables']['attendance']['Row'] & {
    profiles: { full_name: string | null; store_id: string | null } | null;
    shifts: { shift_label: string | null; start_time: string; end_time: string | null } | null;
};

type StatusFilter = 'all' | 'on_time' | 'late' | 'active' | 'early_exit' | 'outside' | 'manual';

interface AttendanceLedgerProps {
    employees: EmployeeOption[];
    stores: StoreOption[];
    shiftPresets: ShiftPresetOption[];
    initialDate: string;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
    const base = new Date(`${isoDate}T12:00:00+05:30`);
    base.setTime(base.getTime() + days * 86400_000);
    return getAttendanceDate(base);
}

function extractWallTime(timeString: string | null | undefined): string | null {
    if (!timeString) return null;
    if (timeString.includes('T')) return timeString.split('T')[1].slice(0, 5);
    if (timeString.includes(' ')) return timeString.split(' ')[1].slice(0, 5);
    if (/^\d{2}:\d{2}/.test(timeString)) return timeString.slice(0, 5);
    return null;
}

function toIstTimeInput(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(new Date(iso));
}

function toIstDateInput(iso: string): string {
    return getAttendanceDate(new Date(iso));
}

function formatIstTime12H(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

function formatWallTime12H(timeString: string | null | undefined): string {
    const hhmm = extractWallTime(timeString);
    if (!hhmm) return '—';
    const [h, m] = hhmm.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatShortIstDate(isoDate: string): string {
    const parsed = new Date(`${isoDate}T12:00:00+05:30`);
    if (Number.isNaN(parsed.getTime())) return isoDate;
    return parsed.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

function formatDurationMinutes(totalMinutes: number): string {
    const abs = Math.max(0, Math.round(totalMinutes));
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function getScheduledAnchor(referenceIso: string, shiftTime: string | null | undefined): Date | null {
    const hhmm = extractWallTime(shiftTime);
    if (!hhmm) return null;
    const istDate = toIstDateInput(referenceIso);
    return new Date(`${istDate}T${hhmm}:00+05:30`);
}

function methodLabel(method: string | null | undefined, entryPoint: string | null | undefined): string | null {
    if (!method && !entryPoint) return null;
    const raw = (method || entryPoint || '').toLowerCase();
    if (raw.includes('smart') || raw.includes('qr')) return 'QR scan';
    if (raw.includes('admin') || raw.includes('manual')) return 'Manual';
    if (raw.includes('gps') || raw.includes('geo') || raw.includes('location')) return 'GPS';
    if (raw === 'standard') return 'App';
    return method || entryPoint || null;
}

function isManualRow(row: LogRow): boolean {
    const entry = (row.entry_point ?? '').toLowerCase();
    const method = (row.attendance_method ?? '').toLowerCase();
    return entry.includes('admin') || method.includes('manual');
}

interface ComputedLog {
    row: LogRow;
    name: string;
    storeName: string | null;
    shiftLabel: string;
    schedStart: Date | null;
    schedEnd: Date | null;
    lateMins: number;
    earlyExitMins: number;
    overtimeMins: number;
    durationMins: number;
    inStatus: 'on_time' | 'late' | 'flexible';
    outStatus: 'active' | 'full' | 'early_exit' | 'overtime' | 'flexible';
    isOutside: boolean;
    isManual: boolean;
    sourceLabel: string | null;
}

function computeLog(row: LogRow, storeNames: Map<string, string>, nowMs: number): ComputedLog {
    const actualIn = new Date(row.check_in);
    const actualOut = row.check_out ? new Date(row.check_out) : null;
    const schedStart = getScheduledAnchor(row.check_in, row.shifts?.start_time);
    let schedEnd = getScheduledAnchor(row.check_in, row.shifts?.end_time);
    if (schedStart && schedEnd && schedEnd.getTime() < schedStart.getTime()) {
        schedEnd = new Date(schedEnd.getTime() + 86400_000);
    }

    const diffIn = schedStart ? Math.floor((actualIn.getTime() - schedStart.getTime()) / 60_000) : 0;
    const lateMins = schedStart && diffIn > 5 ? diffIn : 0;
    const inStatus: ComputedLog['inStatus'] = !schedStart ? 'flexible' : lateMins > 0 ? 'late' : 'on_time';

    let earlyExitMins = 0;
    let overtimeMins = 0;
    let outStatus: ComputedLog['outStatus'] = 'active';
    if (actualOut) {
        if (!schedEnd) {
            outStatus = 'flexible';
        } else {
            const diffOut = Math.floor((actualOut.getTime() - schedEnd.getTime()) / 60_000);
            if (diffOut < -5) {
                earlyExitMins = Math.abs(diffOut);
                outStatus = 'early_exit';
            } else if (diffOut > 15) {
                overtimeMins = diffOut;
                outStatus = 'overtime';
            } else {
                outStatus = 'full';
            }
        }
    }

    const endMs = actualOut ? actualOut.getTime() : nowMs;
    const durationMins = Math.max(0, Math.floor((endMs - actualIn.getTime()) / 60_000));
    const storeId = row.store_id ?? row.profiles?.store_id ?? null;

    return {
        row,
        name: row.profiles?.full_name || 'Staff member',
        storeName: storeId ? (storeNames.get(storeId) ?? null) : null,
        shiftLabel: row.shifts?.shift_label || 'Flexible',
        schedStart,
        schedEnd,
        lateMins,
        earlyExitMins,
        overtimeMins,
        durationMins,
        inStatus,
        outStatus,
        isOutside: row.is_within_geofence === false,
        isManual: isManualRow(row),
        sourceLabel: methodLabel(row.attendance_method, row.entry_point),
    };
}

export default function AttendanceLedger({
    employees,
    stores,
    shiftPresets,
    initialDate,
}: AttendanceLedgerProps) {
    const supabase = useMemo(() => createClient(), []);
    const searchParams = useSearchParams();

    const urlEmployeeId = searchParams.get('employeeId') || '';
    const urlDate = searchParams.get('date') || '';
    const urlEndDate = searchParams.get('endDate') || '';
    const urlStore = searchParams.get('storeId') || 'all';
    const urlStatus = searchParams.get('status') || 'all';

    const validEmployee = employees.some(emp => emp.id === urlEmployeeId) ? urlEmployeeId : '';
    const validStartDate = ISO_DATE_RE.test(urlDate) ? urlDate : initialDate;
    const validEndDate = ISO_DATE_RE.test(urlEndDate) && urlEndDate >= validStartDate ? urlEndDate : '';
    const validStore = urlStore === 'all' || stores.some(store => store.id === urlStore) ? urlStore : 'all';
    const validStatus: StatusFilter = (['all', 'on_time', 'late', 'active', 'early_exit', 'outside', 'manual'] as const)
        .includes(urlStatus as StatusFilter) ? (urlStatus as StatusFilter) : 'all';

    const [selectedEmp, setSelectedEmp] = useState(validEmployee);
    const [selectedStore, setSelectedStore] = useState(validStore);
    const [startDate, setStartDate] = useState(validStartDate);
    const [rangeMode, setRangeMode] = useState(Boolean(validEndDate && validEndDate !== validStartDate));
    const [endDate, setEndDate] = useState(validEndDate || validStartDate);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>(validStatus);

    const [rawLogs, setRawLogs] = useState<LogRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [nowMs, setNowMs] = useState(() => Date.now());

    // Create / Edit modal state
    const formDialogRef = useRef<HTMLDialogElement>(null);
    const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
    const [editingRow, setEditingRow] = useState<LogRow | null>(null);
    const [formEmployee, setFormEmployee] = useState('');
    const [formShift, setFormShift] = useState('');
    const [formDate, setFormDate] = useState(initialDate);
    const [formCheckIn, setFormCheckIn] = useState('');
    const [formCheckOut, setFormCheckOut] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    // Delete & force clock-out confirm dialog state
    const deleteDialogRef = useRef<HTMLDialogElement>(null);
    const [deleteTarget, setDeleteTarget] = useState<ComputedLog | null>(null);
    const forceOutDialogRef = useRef<HTMLDialogElement>(null);
    const [forceOutTarget, setForceOutTarget] = useState<ComputedLog | null>(null);

    const storeNames = useMemo(() => {
        const map = new Map<string, string>();
        for (const store of stores) {
            if (store.name) map.set(store.id, store.name);
        }
        return map;
    }, [stores]);

    const effectiveEndDate = rangeMode && endDate >= startDate ? endDate : startDate;

    // Keep shareable URL synced without triggering full RSC reloads.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams();
        if (startDate !== initialDate) params.set('date', startDate);
        if (rangeMode && effectiveEndDate !== startDate) params.set('endDate', effectiveEndDate);
        if (selectedEmp) params.set('employeeId', selectedEmp);
        if (selectedStore !== 'all') params.set('storeId', selectedStore);
        if (statusFilter !== 'all') params.set('status', statusFilter);
        const query = params.toString();
        const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
        window.history.replaceState(null, '', nextUrl);
    }, [startDate, rangeMode, effectiveEndDate, selectedEmp, selectedStore, statusFilter, initialDate]);

    useEffect(() => {
        const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, []);

    const fetchLogs = useCallback(async (showSpinner = false) => {
        if (showSpinner) setRefreshing(true);
        const rangeStart = new Date(`${startDate}T00:00:00+05:30`);
        const rangeEndExclusive = new Date(`${addDaysToIsoDate(effectiveEndDate, 1)}T00:00:00+05:30`);

        let query = supabase
            .from('attendance')
            .select('*, profiles (full_name, store_id), shifts (shift_label, start_time, end_time)')
            .gte('check_in', rangeStart.toISOString())
            .lt('check_in', rangeEndExclusive.toISOString())
            .order('check_in', { ascending: false })
            .limit(250);

        if (selectedEmp) query = query.eq('employee_id', selectedEmp);

        const { data, error: queryError } = await query.overrideTypes<LogRow[], { merge: false }>();
        if (queryError) {
            setError('Attendance logs couldn’t be loaded. Please try again.');
        } else {
            setError(null);
            setRawLogs(data ?? []);
            setNowMs(Date.now());
        }
        setLoading(false);
        setRefreshing(false);
    }, [supabase, startDate, effectiveEndDate, selectedEmp]);

    useEffect(() => {
        void fetchLogs();
    }, [fetchLogs]);

    // Subscribe to live attendance updates when today falls in the active view.
    useEffect(() => {
        const includesToday = initialDate >= startDate && initialDate <= effectiveEndDate;
        if (!includesToday) return;
        const channel = supabase
            .channel('admin-logs-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => {
                void fetchLogs();
            })
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [supabase, fetchLogs, initialDate, startDate, effectiveEndDate]);

    // Sync native dialogs.
    useEffect(() => {
        const dialog = formDialogRef.current;
        if (!dialog) return;
        if (formMode !== 'closed' && !dialog.open) dialog.showModal();
        if (formMode === 'closed' && dialog.open) dialog.close();
    }, [formMode]);

    useEffect(() => {
        const dialog = deleteDialogRef.current;
        if (!dialog) return;
        if (deleteTarget && !dialog.open) dialog.showModal();
        if (!deleteTarget && dialog.open) dialog.close();
    }, [deleteTarget]);

    useEffect(() => {
        const dialog = forceOutDialogRef.current;
        if (!dialog) return;
        if (forceOutTarget && !dialog.open) dialog.showModal();
        if (!forceOutTarget && dialog.open) dialog.close();
    }, [forceOutTarget]);

    const branchScopedLogs = useMemo(() => {
        const computed = rawLogs.map(row => computeLog(row, storeNames, nowMs));
        if (selectedStore === 'all') return computed;
        return computed.filter(item => (item.row.store_id ?? item.row.profiles?.store_id) === selectedStore);
    }, [rawLogs, storeNames, nowMs, selectedStore]);

    const stats = useMemo(() => {
        let onTime = 0;
        let late = 0;
        let lateTotalMins = 0;
        let active = 0;
        let earlyExit = 0;
        let outside = 0;
        let manual = 0;
        let autoOut = 0;
        let totalWorkedMins = 0;

        for (const item of branchScopedLogs) {
            totalWorkedMins += item.durationMins;
            if (item.inStatus === 'on_time') onTime++;
            if (item.inStatus === 'late') {
                late++;
                lateTotalMins += item.lateMins;
            }
            if (item.outStatus === 'active') active++;
            if (item.outStatus === 'early_exit') earlyExit++;
            if (item.isOutside) outside++;
            if (item.isManual) manual++;
            if (item.row.is_auto_checkout) autoOut++;
        }

        const scheduledCount = onTime + late;
        const onTimePct = scheduledCount > 0 ? Math.round((onTime / scheduledCount) * 100) : null;
        const avgLate = late > 0 ? Math.round(lateTotalMins / late) : 0;

        return {
            total: branchScopedLogs.length,
            totalWorkedMins,
            onTime,
            onTimePct,
            late,
            avgLate,
            active,
            earlyExit,
            outside,
            manual,
            autoOut,
            flags: active + autoOut + outside,
        };
    }, [branchScopedLogs]);

    const filteredLogs = useMemo(() => {
        if (statusFilter === 'all') return branchScopedLogs;
        return branchScopedLogs.filter(item => {
            if (statusFilter === 'on_time') return item.inStatus === 'on_time';
            if (statusFilter === 'late') return item.inStatus === 'late';
            if (statusFilter === 'active') return item.outStatus === 'active';
            if (statusFilter === 'early_exit') return item.outStatus === 'early_exit';
            if (statusFilter === 'outside') return item.isOutside;
            if (statusFilter === 'manual') return item.isManual;
            return true;
        });
    }, [branchScopedLogs, statusFilter]);

    const openCreateModal = () => {
        setEditingRow(null);
        setFormEmployee(selectedEmp);
        setFormShift(shiftPresets[0]?.id ?? '');
        setFormDate(startDate);
        setFormCheckIn('10:00');
        setFormCheckOut('');
        setFormError(null);
        setFormMode('create');
    };

    const openEditModal = (item: ComputedLog) => {
        setEditingRow(item.row);
        setFormEmployee(item.row.employee_id);
        setFormShift(item.row.shift_id ?? '');
        setFormDate(toIstDateInput(item.row.check_in));
        setFormCheckIn(toIstTimeInput(item.row.check_in));
        setFormCheckOut(item.row.check_out ? toIstTimeInput(item.row.check_out) : '');
        setFormError(null);
        setFormMode('edit');
    };

    const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setFormError(null);

        if (!formDate || !formCheckIn) {
            setFormError('Date and check-in time are required.');
            return;
        }
        if (formMode === 'create' && (!formEmployee || !formShift)) {
            setFormError('Choose an employee and a shift.');
            return;
        }

        setSubmitting(true);
        if (formMode === 'create') {
            const result = await createManualAttendanceIst({
                employee_id: formEmployee,
                shift_id: formShift,
                date: formDate,
                check_in_time: formCheckIn,
                check_out_time: formCheckOut || undefined,
            });
            setSubmitting(false);
            if (result.error) {
                setFormError(result.error);
                return;
            }
            toast.success('Attendance record added.');
            setFormMode('closed');
            void fetchLogs();
            return;
        }

        if (editingRow) {
            const checkInIso = `${formDate}T${formCheckIn}:00+05:30`;
            let checkOutIso: string | null = null;
            if (formCheckOut) {
                const outDate = formCheckOut < formCheckIn ? addDaysToIsoDate(formDate, 1) : formDate;
                checkOutIso = `${outDate}T${formCheckOut}:00+05:30`;
            }
            const result = await updateManualAttendance(editingRow.id, {
                check_in: checkInIso,
                check_out: checkOutIso,
                shift_id: formShift || editingRow.shift_id || undefined,
            });
            setSubmitting(false);
            if (result.error) {
                setFormError(result.error);
                return;
            }
            toast.success('Attendance record updated.');
            setFormMode('closed');
            void fetchLogs();
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setSubmitting(true);
        const result = await deleteManualAttendance(deleteTarget.row.id);
        setSubmitting(false);
        if (result.error) {
            toast.error(result.error);
            return;
        }
        toast.success('Attendance record deleted.');
        setDeleteTarget(null);
        void fetchLogs();
    };

    const handleConfirmForceClockOut = async () => {
        if (!forceOutTarget) return;
        setSubmitting(true);
        const result = await forceAttendanceClockOut(forceOutTarget.row.id, forceOutTarget.row.version);
        setSubmitting(false);
        if (!result.success) {
            toast.error(result.error || 'Could not clock out employee.');
            return;
        }
        toast.success(`${forceOutTarget.name} clocked out.`);
        setForceOutTarget(null);
        void fetchLogs();
    };

    const handleExportCsv = () => {
        const headers = [
            'Date (IST)',
            'Employee',
            'Branch',
            'Shift',
            'Scheduled',
            'Check-in (IST)',
            'In Status',
            'Check-out (IST)',
            'Out Status',
            'Duration',
            'Source',
            'Within Geofence',
            'Auto Checkout',
        ];
        const rows = filteredLogs.map(item => [
            toIstDateInput(item.row.check_in),
            item.name,
            item.storeName ?? '',
            item.shiftLabel,
            item.row.shifts ? `${formatWallTime12H(item.row.shifts.start_time)} - ${formatWallTime12H(item.row.shifts.end_time)}` : '',
            formatIstTime12H(item.row.check_in),
            item.inStatus === 'late' ? `Late ${item.lateMins}m` : item.inStatus === 'on_time' ? 'On time' : 'Flexible',
            item.row.check_out ? formatIstTime12H(item.row.check_out) : 'Active',
            item.outStatus === 'early_exit'
                ? `Early exit ${item.earlyExitMins}m`
                : item.outStatus === 'overtime'
                    ? `Overtime ${item.overtimeMins}m`
                    : item.outStatus === 'full'
                        ? 'Full shift'
                        : item.outStatus === 'active'
                            ? 'Active'
                            : 'Flexible',
            formatDurationMinutes(item.durationMins),
            item.sourceLabel ?? '',
            item.row.is_within_geofence === null ? '' : item.row.is_within_geofence ? 'Yes' : 'No',
            item.row.is_auto_checkout ? 'Yes' : 'No',
        ]);
        const suffix = rangeMode && effectiveEndDate !== startDate ? `${startDate}_to_${effectiveEndDate}` : startDate;
        downloadCsv(`attendance-logs-${suffix}.csv`, headers, rows);
    };

    const stepDate = (delta: number) => {
        const next = addDaysToIsoDate(startDate, delta);
        setStartDate(next);
        if (!rangeMode || next > endDate) setEndDate(next);
    };

    const resetFilters = () => {
        setSelectedEmp('');
        setSelectedStore('all');
        setRangeMode(false);
        setStartDate(initialDate);
        setEndDate(initialDate);
        setStatusFilter('all');
    };

    const chips: { id: StatusFilter; label: string; count: number }[] = [
        { id: 'all', label: 'All', count: stats.total },
        { id: 'on_time', label: 'On time', count: stats.onTime },
        { id: 'late', label: 'Late', count: stats.late },
        { id: 'active', label: 'Active', count: stats.active },
        { id: 'early_exit', label: 'Early exit', count: stats.earlyExit },
        { id: 'outside', label: 'Outside GPS', count: stats.outside },
        { id: 'manual', label: 'Manual', count: stats.manual },
    ];

    const dateHeading = rangeMode && effectiveEndDate !== startDate
        ? `${formatShortIstDate(startDate)} – ${formatShortIstDate(effectiveEndDate)}`
        : formatShortIstDate(startDate);

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Attendance logs"
                description={`${dateHeading} · Timecards, punctuality, verification, and manual corrections (IST)`}
                actions={
                    <>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={filteredLogs.length === 0}
                            className="admin-btn-secondary disabled:opacity-50"
                        >
                            <Download size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Export CSV</span>
                        </button>
                        <button
                            type="button"
                            onClick={openCreateModal}
                            className="admin-btn-primary"
                        >
                            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>Manual entry</span>
                        </button>
                    </>
                }
            />

            {/* Daily Summary Strip */}
            <section aria-label="Attendance summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Records</span>
                        <Users size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.total}</p>
                    <p className="admin-kpi-meta">{formatDurationMinutes(stats.totalWorkedMins)} total logged</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>On time</span>
                        <CheckCircle2 size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.onTime}</p>
                    <p className="admin-kpi-meta">
                        {stats.onTimePct !== null ? `${stats.onTimePct}% of scheduled` : 'No scheduled shifts'}
                    </p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Late</span>
                        <Clock size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.late}</p>
                    <p className="admin-kpi-meta">
                        {stats.late > 0 ? `avg +${stats.avgLate}m past start` : 'All check-ins on time'}
                    </p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Open &amp; flags</span>
                        <AlertTriangle size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.flags}</p>
                    <p className="admin-kpi-meta">
                        {[
                            `${stats.active} active`,
                            stats.autoOut ? `${stats.autoOut} auto-out` : '',
                            stats.outside ? `${stats.outside} outside GPS` : '',
                        ].filter(Boolean).join(' · ')}
                    </p>
                </div>
            </section>

            {error && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700"
                >
                    <span>{error}</span>
                    <button type="button" onClick={() => void fetchLogs(true)} className="admin-btn-secondary">
                        Retry
                    </button>
                </div>
            )}

            {/* Main Ledger Card */}
            <section aria-label="Attendance ledger" className="admin-surface-card">
                {/* Filter Toolbar */}
                <div className="space-y-3 px-[18px] py-4 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Date Stepper */}
                        <div className="flex items-center gap-1">
                            {!rangeMode && (
                                <button
                                    type="button"
                                    onClick={() => stepDate(-1)}
                                    className="admin-icon-button border border-[var(--store-border)] bg-[var(--store-surface)]"
                                    aria-label="Previous day"
                                    title="Previous day"
                                >
                                    <ChevronLeft size={16} aria-hidden="true" />
                                </button>
                            )}
                            <input
                                type="date"
                                value={startDate}
                                onChange={event => {
                                    const next = event.target.value;
                                    if (!ISO_DATE_RE.test(next)) return;
                                    setStartDate(next);
                                    if (!rangeMode || next > endDate) setEndDate(next);
                                }}
                                aria-label={rangeMode ? 'Start date' : 'Attendance date'}
                                className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            />
                            {rangeMode && (
                                <>
                                    <span className="text-[12px] text-[var(--store-muted)] px-1">to</span>
                                    <input
                                        type="date"
                                        value={effectiveEndDate}
                                        min={startDate}
                                        onChange={event => {
                                            if (ISO_DATE_RE.test(event.target.value)) setEndDate(event.target.value);
                                        }}
                                        aria-label="End date"
                                        className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                                    />
                                </>
                            )}
                            {!rangeMode && (
                                <button
                                    type="button"
                                    onClick={() => stepDate(1)}
                                    className="admin-icon-button border border-[var(--store-border)] bg-[var(--store-surface)]"
                                    aria-label="Next day"
                                    title="Next day"
                                >
                                    <ChevronRight size={16} aria-hidden="true" />
                                </button>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                setRangeMode(false);
                                setStartDate(initialDate);
                                setEndDate(initialDate);
                            }}
                            className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)]"
                        >
                            Today
                        </button>

                        <button
                            type="button"
                            aria-pressed={rangeMode}
                            onClick={() => {
                                setRangeMode(prev => {
                                    const next = !prev;
                                    if (next && endDate <= startDate) {
                                        setEndDate(addDaysToIsoDate(startDate, 6));
                                    }
                                    return next;
                                });
                            }}
                            className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)]"
                        >
                            Range
                        </button>

                        <div className="flex-1" />

                        <select
                            value={selectedEmp}
                            onChange={event => setSelectedEmp(event.target.value)}
                            aria-label="Filter by employee"
                            className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)] min-w-[160px]"
                        >
                            <option value="">All staff</option>
                            {employees.map(emp => (
                                <option key={emp.id} value={emp.id}>{emp.full_name || 'Staff member'}</option>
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

                        <button
                            type="button"
                            onClick={() => void fetchLogs(true)}
                            disabled={refreshing}
                            className="admin-icon-button"
                            aria-label="Refresh attendance logs"
                            title="Refresh logs"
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

                    {/* Quick Status Chips */}
                    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by status">
                        {chips.map(chip => (
                            <button
                                key={chip.id}
                                type="button"
                                aria-pressed={statusFilter === chip.id}
                                onClick={() => setStatusFilter(chip.id)}
                                className="admin-filter-tab"
                            >
                                <span>{chip.label}</span>
                                <span className="text-[var(--store-muted)]">{chip.count}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Content */}
                {loading ? (
                    <div className="p-6">
                        <AdminPageSkeleton />
                    </div>
                ) : filteredLogs.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                        <Users size={22} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                        <p className="text-[14px] font-medium text-[var(--store-ink)]">
                            {branchScopedLogs.length === 0
                                ? 'No attendance records for this period'
                                : 'No records match this status filter'}
                        </p>
                        <p className="mt-1.5 text-[13px] text-[var(--store-muted)]">
                            {branchScopedLogs.length === 0
                                ? 'Step to another date or add a manual entry.'
                                : 'Select “All” or clear filters to see every record.'}
                        </p>
                        {branchScopedLogs.length === 0 && (
                            <button type="button" onClick={openCreateModal} className="admin-btn-secondary mt-4">
                                <Plus size={14} aria-hidden="true" />
                                <span>Add manual entry</span>
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        {/* Desktop Table */}
                        <div className="hidden lg:block overflow-x-auto">
                            <table className="admin-ledger-table">
                                <thead>
                                    <tr>
                                        <th>Staff &amp; shift</th>
                                        {rangeMode && <th>Date</th>}
                                        <th>Clock in</th>
                                        <th>Clock out</th>
                                        <th>Duration</th>
                                        <th>Verification</th>
                                        <th className="text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredLogs.map(item => (
                                        <tr key={item.row.id}>
                                            <td>
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className="admin-staff-avatar" aria-hidden="true">
                                                        {item.name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">{item.name}</p>
                                                        <p className="text-[12px] text-[var(--store-muted)] truncate">
                                                            {[
                                                                item.shiftLabel,
                                                                item.row.shifts ? `${formatWallTime12H(item.row.shifts.start_time)}–${formatWallTime12H(item.row.shifts.end_time)}` : null,
                                                                stores.length > 1 ? item.storeName : null,
                                                            ].filter(Boolean).join(' · ')}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            {rangeMode && (
                                                <td className="text-[12.5px] text-[var(--store-secondary)] whitespace-nowrap">
                                                    {formatShortIstDate(toIstDateInput(item.row.check_in))}
                                                </td>
                                            )}
                                            <td className="whitespace-nowrap">
                                                <p className="text-[13.5px] font-medium text-[var(--store-ink)]">{formatIstTime12H(item.row.check_in)}</p>
                                                <div className="mt-1">
                                                    {item.inStatus === 'late' ? (
                                                        <span className="admin-status-chip admin-status-warning">Late {item.lateMins}m</span>
                                                    ) : item.inStatus === 'on_time' ? (
                                                        <span className="admin-status-chip admin-status-positive">On time</span>
                                                    ) : (
                                                        <span className="admin-status-chip admin-status-neutral">Flexible</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="whitespace-nowrap">
                                                {item.row.check_out ? (
                                                    <>
                                                        <p className="text-[13.5px] font-medium text-[var(--store-ink)]">{formatIstTime12H(item.row.check_out)}</p>
                                                        <div className="mt-1">
                                                            {item.outStatus === 'early_exit' ? (
                                                                <span className="admin-status-chip admin-status-negative">Early exit {item.earlyExitMins}m</span>
                                                            ) : item.outStatus === 'overtime' ? (
                                                                <span className="admin-status-chip admin-status-info">OT {item.overtimeMins}m</span>
                                                            ) : item.outStatus === 'full' ? (
                                                                <span className="admin-status-chip admin-status-positive">Full shift</span>
                                                            ) : (
                                                                <span className="admin-status-chip admin-status-neutral">Logged</span>
                                                            )}
                                                        </div>
                                                    </>
                                                ) : (
                                                    <span className="admin-live-pill">
                                                        <span className="admin-live-dot" aria-hidden="true" />
                                                        Active
                                                    </span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap">
                                                <p className="text-[13.5px] font-medium text-[var(--store-ink)]">
                                                    {formatDurationMinutes(item.durationMins)}
                                                </p>
                                                {!item.row.check_out && (
                                                    <p className="text-[11.5px] text-[var(--store-muted)]">in progress</p>
                                                )}
                                            </td>
                                            <td>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {item.sourceLabel && (
                                                        <span className="admin-status-chip admin-status-neutral">{item.sourceLabel}</span>
                                                    )}
                                                    {item.isOutside && (
                                                        <span className="admin-status-chip admin-status-negative">
                                                            <MapPinOff size={12} aria-hidden="true" />
                                                            Outside GPS
                                                        </span>
                                                    )}
                                                    {item.row.is_auto_checkout && (
                                                        <span className="admin-status-chip admin-status-warning">Auto-out</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td>
                                                <div className="flex justify-end gap-1">
                                                    {item.outStatus === 'active' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setForceOutTarget(item)}
                                                            className="admin-icon-button hover:text-[var(--store-warning)]"
                                                            aria-label={`Force clock-out for ${item.name}`}
                                                            title="Force clock-out"
                                                        >
                                                            <LogOut size={15} strokeWidth={1.6} aria-hidden="true" />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditModal(item)}
                                                        className="admin-icon-button"
                                                        aria-label={`Edit attendance for ${item.name}`}
                                                        title="Edit record"
                                                    >
                                                        <Pencil size={15} strokeWidth={1.6} aria-hidden="true" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeleteTarget(item)}
                                                        className="admin-icon-button hover:text-[var(--store-negative)]"
                                                        aria-label={`Delete attendance for ${item.name}`}
                                                        title="Delete record"
                                                    >
                                                        <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card List */}
                        <ul className="lg:hidden divide-y divide-[var(--store-border)]" aria-label="Attendance records">
                            {filteredLogs.map(item => (
                                <li key={item.row.id} className="p-4 space-y-3">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="admin-staff-avatar" aria-hidden="true">
                                                {item.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[14px] font-medium text-[var(--store-ink)] truncate">{item.name}</p>
                                                <p className="text-[12px] text-[var(--store-muted)] truncate">
                                                    {[
                                                        rangeMode ? formatShortIstDate(toIstDateInput(item.row.check_in)) : null,
                                                        item.shiftLabel,
                                                        stores.length > 1 ? item.storeName : null,
                                                    ].filter(Boolean).join(' · ')}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {item.outStatus === 'active' && (
                                                <button
                                                    type="button"
                                                    onClick={() => setForceOutTarget(item)}
                                                    className="admin-icon-button hover:text-[var(--store-warning)]"
                                                    aria-label={`Force clock-out for ${item.name}`}
                                                >
                                                    <LogOut size={15} aria-hidden="true" />
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => openEditModal(item)}
                                                className="admin-icon-button"
                                                aria-label={`Edit attendance for ${item.name}`}
                                            >
                                                <Pencil size={15} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleteTarget(item)}
                                                className="admin-icon-button hover:text-[var(--store-negative)]"
                                                aria-label={`Delete attendance for ${item.name}`}
                                            >
                                                <Trash2 size={15} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2 text-[12.5px]">
                                        <div className="rounded-lg bg-[var(--store-canvas)] px-3 py-2">
                                            <p className="text-[11px] text-[var(--store-muted)]">In</p>
                                            <p className="font-medium text-[var(--store-ink)] mt-0.5">{formatIstTime12H(item.row.check_in)}</p>
                                        </div>
                                        <div className="rounded-lg bg-[var(--store-canvas)] px-3 py-2">
                                            <p className="text-[11px] text-[var(--store-muted)]">Out</p>
                                            <p className="font-medium text-[var(--store-ink)] mt-0.5">
                                                {item.row.check_out ? formatIstTime12H(item.row.check_out) : 'Active'}
                                            </p>
                                        </div>
                                        <div className="rounded-lg bg-[var(--store-canvas)] px-3 py-2">
                                            <p className="text-[11px] text-[var(--store-muted)]">Duration</p>
                                            <p className="font-medium text-[var(--store-ink)] mt-0.5">{formatDurationMinutes(item.durationMins)}</p>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                        {item.inStatus === 'late' ? (
                                            <span className="admin-status-chip admin-status-warning">Late {item.lateMins}m</span>
                                        ) : item.inStatus === 'on_time' ? (
                                            <span className="admin-status-chip admin-status-positive">On time</span>
                                        ) : null}
                                        {item.outStatus === 'early_exit' && (
                                            <span className="admin-status-chip admin-status-negative">Early exit {item.earlyExitMins}m</span>
                                        )}
                                        {item.outStatus === 'overtime' && (
                                            <span className="admin-status-chip admin-status-info">OT {item.overtimeMins}m</span>
                                        )}
                                        {item.sourceLabel && (
                                            <span className="admin-status-chip admin-status-neutral">{item.sourceLabel}</span>
                                        )}
                                        {item.isOutside && (
                                            <span className="admin-status-chip admin-status-negative">Outside GPS</span>
                                        )}
                                        {item.row.is_auto_checkout && (
                                            <span className="admin-status-chip admin-status-warning">Auto-out</span>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </section>

            {/* Create / Edit Dialog */}
            <dialog
                ref={formDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="attendance-modal-title"
                onCancel={() => setFormMode('closed')}
                onClose={() => setFormMode('closed')}
                onClick={event => {
                    if (event.target === event.currentTarget) setFormMode('closed');
                }}
            >
                <div className="admin-command-card">
                    <div className="admin-surface-head">
                        <div>
                            <h2 id="attendance-modal-title" className="admin-section-title">
                                {formMode === 'edit' ? 'Edit attendance record' : 'Add manual entry'}
                            </h2>
                            <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                Times are saved in store time (IST, UTC+5:30).
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setFormMode('closed')}
                            className="admin-icon-button"
                            aria-label="Close form"
                        >
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>

                    <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
                        <div>
                            <label htmlFor="ledger-emp" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1.5">
                                Employee
                            </label>
                            <select
                                id="ledger-emp"
                                value={formEmployee}
                                disabled={formMode === 'edit' || submitting}
                                onChange={event => setFormEmployee(event.target.value)}
                                required
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)] disabled:opacity-60"
                            >
                                <option value="">Select staff member</option>
                                {employees.map(emp => (
                                    <option key={emp.id} value={emp.id}>{emp.full_name || 'Staff member'}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="ledger-shift" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1.5">
                                Shift
                            </label>
                            <select
                                id="ledger-shift"
                                value={formShift}
                                disabled={submitting}
                                onChange={event => setFormShift(event.target.value)}
                                required={formMode === 'create'}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            >
                                <option value="">Select shift</option>
                                {shiftPresets.map(preset => (
                                    <option key={preset.id} value={preset.id}>
                                        {preset.label || 'Shift'}
                                        {preset.start_time ? ` (${formatWallTime12H(preset.start_time)}–${formatWallTime12H(preset.end_time)})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="ledger-date" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1.5">
                                Date
                            </label>
                            <input
                                id="ledger-date"
                                type="date"
                                value={formDate}
                                disabled={submitting}
                                onChange={event => setFormDate(event.target.value)}
                                required
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="ledger-in" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1.5">
                                    Check-in (IST)
                                </label>
                                <input
                                    id="ledger-in"
                                    type="time"
                                    value={formCheckIn}
                                    disabled={submitting}
                                    onChange={event => setFormCheckIn(event.target.value)}
                                    required
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                />
                            </div>
                            <div>
                                <label htmlFor="ledger-out" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1.5">
                                    Check-out (optional)
                                </label>
                                <input
                                    id="ledger-out"
                                    type="time"
                                    value={formCheckOut}
                                    disabled={submitting}
                                    onChange={event => setFormCheckOut(event.target.value)}
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                />
                            </div>
                        </div>

                        {formCheckOut && formCheckIn && formCheckOut < formCheckIn && (
                            <p className="text-[12px] text-[var(--store-muted)]">
                                Check-out is earlier than check-in, so it will be saved on the following day ({formatShortIstDate(addDaysToIsoDate(formDate, 1))}).
                            </p>
                        )}

                        {formError && (
                            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                                {formError}
                            </p>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                            <button
                                type="button"
                                onClick={() => setFormMode('closed')}
                                disabled={submitting}
                                className="admin-btn-secondary"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={submitting}
                                className="admin-btn-primary disabled:opacity-60"
                            >
                                {submitting && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                                <span>{formMode === 'edit' ? 'Save changes' : 'Create record'}</span>
                            </button>
                        </div>
                    </form>
                </div>
            </dialog>

            {/* Delete Confirm Dialog */}
            <dialog
                ref={deleteDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="attendance-delete-title"
                onCancel={() => setDeleteTarget(null)}
                onClose={() => setDeleteTarget(null)}
                onClick={event => {
                    if (event.target === event.currentTarget) setDeleteTarget(null);
                }}
            >
                <div className="admin-command-card p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={20} className="text-[var(--store-negative)] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <h2 id="attendance-delete-title" className="admin-section-title">Delete attendance record?</h2>
                            {deleteTarget && (
                                <p className="text-[13px] text-[var(--store-muted)] mt-1">
                                    Remove {deleteTarget.name}’s session ({formatIstTime12H(deleteTarget.row.check_in)}
                                    {deleteTarget.row.check_out ? ` – ${formatIstTime12H(deleteTarget.row.check_out)}` : ' · active'}).
                                    The original record is retained in the audit log.
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                        <button
                            type="button"
                            onClick={() => setDeleteTarget(null)}
                            disabled={submitting}
                            className="admin-btn-secondary"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleConfirmDelete()}
                            disabled={submitting}
                            className="admin-btn-danger disabled:opacity-60"
                        >
                            {submitting && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                            <span>Delete record</span>
                        </button>
                    </div>
                </div>
            </dialog>
            {/* Force Clock-out Confirm Dialog */}
            <dialog
                ref={forceOutDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="attendance-forceout-title"
                onCancel={() => setForceOutTarget(null)}
                onClose={() => setForceOutTarget(null)}
                onClick={event => {
                    if (event.target === event.currentTarget) setForceOutTarget(null);
                }}
            >
                <div className="admin-command-card p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <LogOut size={20} className="text-[var(--store-warning)] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <h2 id="attendance-forceout-title" className="admin-section-title">Force clock-out?</h2>
                            {forceOutTarget && (
                                <p className="text-[13px] text-[var(--store-muted)] mt-1">
                                    Close {forceOutTarget.name}’s active session started at {formatIstTime12H(forceOutTarget.row.check_in)}.
                                    This is recorded in the audit log.
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                        <button
                            type="button"
                            onClick={() => setForceOutTarget(null)}
                            disabled={submitting}
                            className="admin-btn-secondary"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleConfirmForceClockOut()}
                            disabled={submitting}
                            className="admin-btn-primary disabled:opacity-60"
                        >
                            {submitting && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                            <span>Clock out now</span>
                        </button>
                    </div>
                </div>
            </dialog>
        </div>
    );
}
