'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
    AlertCircle,
    CalendarDays,
    CheckCircle2,
    Clock,
    HeartPulse,
    Loader2,
    Plus,
    RefreshCw,
    Send,
    Sparkles,
    Sun,
    X,
    XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import WorkspaceDialog from '@/components/WorkspaceDialog';
import DatePicker from '@/components/ui/DatePicker';
import { createLeaveRequestAction } from '@/app/actions/requests';
import {
    LEAVE_LABELS,
    LEAVE_TYPES,
    buildRosterIndex,
    computeLeaveBreakdown,
    leaveUsage,
    type LeaveAllowance,
    type LeaveType,
} from '@/lib/leave/allowances';
import { getAttendanceDate } from '@/lib/attendance/date';
import { nativeFeedback } from '@/lib/native/experience';
import type { Database } from '@/lib/supabase/database.types';

type LeaveRow = Database['public']['Tables']['leave_requests']['Row'];
type StatusFilter = 'all' | 'pending' | 'approved' | 'declined';

const LEAVE_TYPE_META: Record<
    LeaveType,
    {
        short: string;
        Icon: typeof Sun;
        color: string;
        softBg: string;
    }
> = {
    paid: {
        short: 'Paid',
        Icon: Sparkles,
        color: 'var(--store-accent)',
        softBg: 'var(--store-accent-soft)',
    },
    casual: {
        short: 'Casual',
        Icon: Sun,
        color: 'var(--store-warning)',
        softBg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)',
    },
    medical: {
        short: 'Medical',
        Icon: HeartPulse,
        color: 'var(--store-positive)',
        softBg: 'color-mix(in srgb, var(--store-positive) 14%, transparent)',
    },
};

const IST_TIME_ZONE = 'Asia/Kolkata';

function parseIstDay(iso: string): Date {
    return new Date(`${iso.slice(0, 10)}T00:00:00+05:30`);
}

function addIstDays(iso: string, offsetDays: number): string {
    const base = parseIstDay(iso);
    base.setUTCDate(base.getUTCDate() + offsetDays);
    return getAttendanceDate(base);
}

function formatShortDates(dates: string[]): string {
    return dates
        .map(iso => {
            const parsed = parseIstDay(iso);
            if (!Number.isFinite(parsed.getTime())) return iso;
            return parsed.toLocaleDateString('en-IN', {
                timeZone: IST_TIME_ZONE,
                day: 'numeric',
                month: 'short',
            });
        })
        .join(', ');
}

function formatCompactRange(start: string, end: string, currentYear: number): string {
    const s = parseIstDay(start);
    const e = parseIstDay(end);
    if (!Number.isFinite(s.getTime()) || !Number.isFinite(e.getTime())) return start;
    const sYear = Number(start.slice(0, 4));
    const eYear = Number(end.slice(0, 4));
    const showYear = sYear !== currentYear || eYear !== currentYear;

    if (start === end) {
        return s.toLocaleDateString('en-IN', {
            timeZone: IST_TIME_ZONE,
            day: 'numeric',
            month: 'short',
            ...(showYear ? { year: '2-digit' } : {}),
        });
    }

    const sameMonth = start.slice(0, 7) === end.slice(0, 7);
    if (sameMonth) {
        const month = e.toLocaleDateString('en-IN', { timeZone: IST_TIME_ZONE, month: 'short' });
        const yearSuffix = showYear ? ` '${String(eYear).slice(2)}` : '';
        return `${Number(start.slice(8, 10))}–${Number(end.slice(8, 10))} ${month}${yearSuffix}`;
    }

    const sLabel = s.toLocaleDateString('en-IN', { timeZone: IST_TIME_ZONE, day: 'numeric', month: 'short' });
    const eLabel = e.toLocaleDateString('en-IN', {
        timeZone: IST_TIME_ZONE,
        day: 'numeric',
        month: 'short',
        ...(showYear ? { year: '2-digit' } : {}),
    });
    return `${sLabel} – ${eLabel}`;
}

function StatusChip({ status }: { status: string }) {
    const s = status.toLowerCase();
    const map: Record<string, { label: string; color: string; bg: string; Icon: typeof Clock }> = {
        approved: {
            label: 'Approved',
            color: 'var(--store-positive)',
            bg: 'color-mix(in srgb, var(--store-positive) 12%, transparent)',
            Icon: CheckCircle2,
        },
        pending: {
            label: 'Pending',
            color: 'var(--store-warning)',
            bg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)',
            Icon: Clock,
        },
        declined: {
            label: 'Declined',
            color: 'var(--store-negative)',
            bg: 'color-mix(in srgb, var(--store-negative) 12%, transparent)',
            Icon: XCircle,
        },
    };
    const item = map[s] ?? map.pending;
    const StatusIcon = item.Icon;
    return (
        <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ color: item.color, background: item.bg }}
        >
            <StatusIcon size={10} aria-hidden="true" />
            {item.label}
        </span>
    );
}

export default function LeaveRequestView({ userId, year }: { userId: string; year: number }) {
    const supabase = useMemo(() => createClient(), []);
    const [showForm, setShowForm] = useState(false);
    const [history, setHistory] = useState<LeaveRow[]>([]);
    const [allowances, setAllowances] = useState<LeaveAllowance[]>([]);
    const [shiftStartTimes, setShiftStartTimes] = useState<string[]>([]);
    const [initialLoading, setInitialLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [cancellingId, setCancellingId] = useState<string | null>(null);

    // Form State
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [reason, setReason] = useState('');
    const [leaveType, setLeaveType] = useState<LeaveType>('paid');

    const showBanner = useCallback((text: string, type: 'success' | 'error') => {
        setBanner({ text, type });
        nativeFeedback(type);
        window.setTimeout(() => {
            setBanner(current => (current?.text === text ? null : current));
        }, type === 'error' ? 7000 : 3000);
    }, []);

    const fetchLeaveData = useCallback(async (silent = false) => {
        if (!silent) setInitialLoading(true);
        else setRefreshing(true);

        const rows: LeaveRow[] = [];
        for (let offset = 0; ; offset += 1000) {
            const result = await supabase
                .from('leave_requests')
                .select('*')
                .eq('employee_id', userId)
                .order('start_date', { ascending: false })
                .order('id')
                .range(offset, offset + 999);

            if (result.error) {
                setLoadError('Could not load leave requests.');
                setInitialLoading(false);
                setRefreshing(false);
                return;
            }
            rows.push(...(result.data ?? []));
            if ((result.data?.length ?? 0) < 1000) break;
        }

        const [allowanceResult, shiftsResult] = await Promise.all([
            supabase
                .from('annual_leave_allowances')
                .select('*')
                .eq('employee_id', userId)
                .eq('year', year),
            supabase
                .from('shifts')
                .select('start_time')
                .eq('employee_id', userId)
                .gte('start_time', `${year}-01-01T00:00:00Z`)
                .lt('start_time', `${year + 2}-01-01T00:00:00Z`),
        ]);

        if (!allowanceResult.error) {
            setAllowances(allowanceResult.data ?? []);
        }
        if (!shiftsResult.error) {
            setShiftStartTimes((shiftsResult.data ?? []).map(s => s.start_time));
        }

        setLoadError(null);
        setHistory(rows);
        setInitialLoading(false);
        setRefreshing(false);
    }, [supabase, userId, year]);

    useEffect(() => {
        if (!userId) return;
        void fetchLeaveData();
        const channel = supabase
            .channel(`employee-leave-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests', filter: `employee_id=eq.${userId}` }, () => {
                void fetchLeaveData(true);
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'annual_leave_allowances', filter: `employee_id=eq.${userId}` }, () => {
                void fetchLeaveData(true);
            })
            .subscribe();
        return () => {
            void supabase.removeChannel(channel);
        };
    }, [fetchLeaveData, supabase, userId]);

    const rosterIndex = useMemo(() => buildRosterIndex(shiftStartTimes), [shiftStartTimes]);

    const balances = useMemo(() => {
        return LEAVE_TYPES.map(type => {
            const allowance = allowances.find(row => row.leave_type === type);
            const assigned = allowance?.days ?? 0;
            const usage = leaveUsage(history, year, type, rosterIndex);
            const remaining = allowance ? Math.max(0, assigned - usage.approved) : null;
            const usedPct = assigned > 0 ? Math.min(100, (usage.approved / assigned) * 100) : 0;
            const pendingPct = assigned > 0 ? Math.min(100 - usedPct, (usage.pending / assigned) * 100) : 0;
            return { type, allowance, assigned, ...usage, remaining, usedPct, pendingPct };
        });
    }, [allowances, history, year, rosterIndex]);

    const counts = useMemo(() => {
        let pending = 0;
        let approved = 0;
        let declined = 0;
        for (const row of history) {
            if (row.status === 'pending') pending += 1;
            else if (row.status === 'approved') approved += 1;
            else if (row.status === 'declined') declined += 1;
        }
        return { all: history.length, pending, approved, declined };
    }, [history]);

    const totalAssigned = useMemo(() => balances.reduce((sum, item) => sum + item.assigned, 0), [balances]);
    const totalApprovedDays = useMemo(() => balances.reduce((sum, item) => sum + item.approved, 0), [balances]);
    const totalPendingDays = useMemo(() => balances.reduce((sum, item) => sum + item.pending, 0), [balances]);
    const totalRemainingDays = useMemo(
        () => Math.max(0, totalAssigned - totalApprovedDays),
        [totalAssigned, totalApprovedDays],
    );

    const filteredHistory = useMemo(() => {
        if (statusFilter === 'all') return history;
        return history.filter(row => row.status === statusFilter);
    }, [history, statusFilter]);

    const todayIst = getAttendanceDate();
    const tomorrowIst = addIstDays(todayIst, 1);
    const requestBreakdown = useMemo(
        () => computeLeaveBreakdown(startDate, endDate, rosterIndex),
        [startDate, endDate, rosterIndex],
    );
    const requestedDays = requestBreakdown.leaveDays;
    const selectedBalance = balances.find(item => item.type === leaveType);
    const exceedsBalance =
        selectedBalance?.remaining !== null &&
        selectedBalance?.remaining !== undefined &&
        requestedDays > selectedBalance.remaining;

    const applyPreset = (start: string, end: string) => {
        setStartDate(start);
        setEndDate(end);
        setFormError(null);
    };

    const openNewRequest = (preselect?: LeaveType) => {
        if (preselect) setLeaveType(preselect);
        setFormError(null);
        setShowForm(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setFormError(null);

        if (!startDate || !endDate || startDate > endDate) {
            setFormError('Choose valid start and end dates.');
            return;
        }
        if (!reason.trim()) {
            setFormError('Add a short reason.');
            return;
        }

        setSubmitting(true);
        const result = await createLeaveRequestAction(userId, startDate, endDate, reason.trim(), leaveType);

        if (result.success) {
            setShowForm(false);
            setStartDate('');
            setEndDate('');
            setReason('');
            setFormError(null);
            showBanner('Leave request sent.', 'success');
            await fetchLeaveData(true);
        } else {
            setFormError(result.error || 'Could not submit request.');
            nativeFeedback('error');
        }
        setSubmitting(false);
    };

    const handleCancel = async (requestId: string) => {
        if (cancellingId) return;
        setCancellingId(requestId);
        const { data, error } = await supabase
            .from('leave_requests')
            .delete()
            .eq('id', requestId)
            .eq('status', 'pending')
            .select('id');

        if (error || !data?.length) {
            showBanner('Already reviewed or unavailable.', 'error');
        } else {
            showBanner('Request cancelled.', 'success');
        }
        await fetchLeaveData(true);
        setCancellingId(null);
    };

    return (
        <div className="employee-screen employee-leave-screen space-y-3.5">
            {banner && (
                <div
                    role={banner.type === 'error' ? 'alert' : 'status'}
                    aria-live="polite"
                    className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium"
                    style={{
                        background: 'var(--store-surface)',
                        borderColor: banner.type === 'error'
                            ? 'color-mix(in srgb, var(--store-negative) 35%, var(--store-border))'
                            : 'color-mix(in srgb, var(--store-positive) 35%, var(--store-border))',
                        color: banner.type === 'error' ? 'var(--store-negative)' : 'var(--store-positive)',
                    }}
                >
                    {banner.type === 'error' ? <AlertCircle size={14} aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
                    <span>{banner.text}</span>
                </div>
            )}

            {/* Compact Single-Row Header */}
            <header className="flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0">
                    <h1 className="text-2xl font-medium leading-tight tracking-tight" style={{ color: 'var(--store-ink)' }}>
                        Leave
                    </h1>
                    <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                        {year} balances & requests
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => void fetchLeaveData(true)}
                        disabled={refreshing || initialLoading}
                        aria-label="Refresh leave requests"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors disabled:opacity-50"
                        style={{
                            borderColor: 'var(--store-border)',
                            background: 'var(--store-surface)',
                            color: 'var(--store-secondary)',
                        }}
                    >
                        <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-expanded={showForm}
                        onClick={() => openNewRequest()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium transition-opacity hover:opacity-90"
                        style={{ background: 'var(--store-ink)', color: 'var(--store-surface)' }}
                    >
                        <Plus size={14} aria-hidden="true" />
                        <span>Request</span>
                    </button>
                </div>
            </header>

            {loadError ? (
                <div
                    role="alert"
                    className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs"
                    style={{
                        borderColor: 'color-mix(in srgb, var(--store-negative) 30%, var(--store-border))',
                        background: 'var(--store-surface)',
                        color: 'var(--store-negative)',
                    }}
                >
                    <span className="flex items-center gap-2">
                        <AlertCircle size={14} aria-hidden="true" />
                        {loadError}
                    </span>
                    <button
                        type="button"
                        onClick={() => void fetchLeaveData()}
                        className="rounded-lg border px-2.5 py-1 font-medium"
                        style={{ borderColor: 'var(--store-border)', color: 'var(--store-ink)' }}
                    >
                        Retry
                    </button>
                </div>
            ) : initialLoading ? (
                <div className="space-y-3" aria-busy="true" aria-label="Loading leave data">
                    <div className="h-[108px] animate-pulse rounded-2xl" style={{ background: 'var(--store-raised)' }} />
                    <div className="h-8 w-3/4 animate-pulse rounded-lg" style={{ background: 'var(--store-raised)' }} />
                    <div className="h-44 animate-pulse rounded-2xl" style={{ background: 'var(--store-raised)' }} />
                </div>
            ) : (
                <>
                    {/* Unified Compact 3-Column Balance Card (tap a type to request) */}
                    <section
                        aria-label={`${year} leave balances`}
                        className="overflow-hidden rounded-2xl border"
                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                    >
                        <div className="grid grid-cols-3 divide-x" style={{ borderColor: 'var(--store-border)' }}>
                            {balances.map(item => {
                                const meta = LEAVE_TYPE_META[item.type];
                                return (
                                    <button
                                        key={item.type}
                                        type="button"
                                        onClick={() => openNewRequest(item.type)}
                                        aria-label={`Request ${LEAVE_LABELS[item.type]}`}
                                        className="flex flex-col items-start gap-1.5 px-3 py-3 text-left transition-colors hover:opacity-85 active:opacity-75 sm:px-4 sm:py-3.5"
                                        style={{ borderColor: 'var(--store-border)' }}
                                    >
                                        <span className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--store-secondary)' }}>
                                            <span
                                                className="h-1.5 w-1.5 rounded-full"
                                                style={{ background: meta.color }}
                                                aria-hidden="true"
                                            />
                                            {meta.short}
                                        </span>
                                        <div className="flex items-baseline gap-1">
                                            <span
                                                className="text-2xl font-semibold leading-none tracking-tight"
                                                style={{ color: 'var(--store-ink)', fontFamily: 'var(--employee-display)' }}
                                            >
                                                {item.remaining !== null ? item.remaining : '—'}
                                            </span>
                                            <span className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                {item.remaining !== null ? `/${item.assigned}` : ''}
                                            </span>
                                        </div>
                                        <div
                                            className="h-1 w-full overflow-hidden rounded-full"
                                            style={{ background: 'var(--store-raised)' }}
                                            aria-hidden="true"
                                        >
                                            <div className="flex h-full w-full">
                                                <span style={{ width: `${item.usedPct}%`, background: meta.color }} />
                                                <span
                                                    style={{
                                                        width: `${item.pendingPct}%`,
                                                        background: `color-mix(in srgb, ${meta.color} 38%, transparent)`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                        <div
                            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t px-3.5 py-2 text-[11px]"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'var(--store-canvas)',
                                color: 'var(--store-muted)',
                            }}
                        >
                            <span>
                                <strong className="font-medium" style={{ color: 'var(--store-ink)' }}>{totalAssigned}d</strong> allotted
                                {' · '}
                                <strong className="font-medium" style={{ color: 'var(--store-secondary)' }}>{totalApprovedDays}d</strong> used
                                {totalPendingDays > 0 && (
                                    <>
                                        {' · '}
                                        <strong className="font-medium" style={{ color: 'var(--store-warning)' }}>{totalPendingDays}d</strong> pending
                                    </>
                                )}
                            </span>
                            <span className="font-medium" style={{ color: 'var(--store-ink)' }}>
                                {totalAssigned > 0 ? `${totalRemainingDays}d left` : 'Tap a balance'}
                            </span>
                        </div>
                    </section>

                    {/* Compact Scrollable Filter Pills */}
                    <div
                        role="group"
                        aria-label="Filter leave requests"
                        className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                        style={{ scrollbarWidth: 'none' }}
                    >
                        {([
                            ['all', 'All', counts.all],
                            ['pending', 'Pending', counts.pending],
                            ['approved', 'Approved', counts.approved],
                            ['declined', 'Declined', counts.declined],
                        ] as const).map(([key, label, count]) => {
                            const active = statusFilter === key;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setStatusFilter(key)}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
                                    style={
                                        active
                                            ? {
                                                borderColor: 'var(--store-ink)',
                                                background: 'var(--store-ink)',
                                                color: 'var(--store-surface)',
                                            }
                                            : {
                                                borderColor: 'var(--store-border)',
                                                background: 'var(--store-surface)',
                                                color: 'var(--store-secondary)',
                                            }
                                    }
                                >
                                    <span>{label}</span>
                                    <span className="opacity-70">{count}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Grouped Compact Request List */}
                    <section aria-label="Leave request history">
                        {filteredHistory.length === 0 ? (
                            <div
                                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-5 py-9 text-center"
                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                            >
                                <CalendarDays size={20} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                                <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                    {statusFilter === 'all' ? 'No leave requests yet' : `No ${statusFilter} requests`}
                                </p>
                                <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                    {statusFilter === 'all'
                                        ? 'Tap Request above to ask for time off.'
                                        : 'Try another filter to see your requests.'}
                                </p>
                            </div>
                        ) : (
                            <ul
                                className="divide-y overflow-hidden rounded-2xl border"
                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                            >
                                {filteredHistory.map(req => {
                                    const breakdown = computeLeaveBreakdown(req.start_date, req.end_date, rosterIndex);
                                    const days = breakdown.leaveDays;
                                    const weekOffCount = breakdown.weekOffDates.length;
                                    const typeMeta = req.leave_type ? LEAVE_TYPE_META[req.leave_type] : null;
                                    const isPending = req.status === 'pending';
                                    const isCancelling = cancellingId === req.id;
                                    const isExpanded = expandedId === req.id;

                                    return (
                                        <li key={req.id} style={{ borderColor: 'var(--store-border)' }}>
                                            <div className="flex items-start gap-2.5 px-3.5 py-3 sm:px-4">
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedId(isExpanded ? null : req.id)}
                                                    className="min-w-0 flex-1 text-left"
                                                    aria-expanded={isExpanded}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex min-w-0 items-center gap-1.5">
                                                            <span
                                                                className="h-2 w-2 shrink-0 rounded-full"
                                                                style={{ background: typeMeta?.color ?? 'var(--store-muted)' }}
                                                                aria-hidden="true"
                                                            />
                                                            <span className="truncate text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                                                {formatCompactRange(req.start_date, req.end_date, year)}
                                                            </span>
                                                            <span
                                                                className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
                                                                style={{ background: 'var(--store-raised)', color: 'var(--store-secondary)' }}
                                                            >
                                                                {days}d
                                                            </span>
                                                        </div>
                                                        <StatusChip status={req.status} />
                                                    </div>

                                                    <div className="mt-1 flex items-baseline gap-1.5 pl-3.5">
                                                        <span className="shrink-0 text-[11px] font-medium" style={{ color: 'var(--store-muted)' }}>
                                                            {typeMeta?.short ?? 'Leave'}
                                                            {weekOffCount > 0 ? ` · ${weekOffCount} off excl.` : ''}
                                                        </span>
                                                        {req.reason && (
                                                            <>
                                                                <span className="text-[11px]" style={{ color: 'var(--store-muted)' }}>·</span>
                                                                <span
                                                                    className={`text-xs ${isExpanded ? '' : 'truncate'}`}
                                                                    style={{ color: 'var(--store-secondary)', overflowWrap: 'anywhere' }}
                                                                >
                                                                    {req.reason}
                                                                </span>
                                                            </>
                                                        )}
                                                    </div>
                                                    {isExpanded && weekOffCount > 0 && (
                                                        <p className="mt-1 pl-3.5 text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                            Week off excluded: {formatShortDates(breakdown.weekOffDates)}
                                                        </p>
                                                    )}
                                                </button>

                                                {isPending && (
                                                    <button
                                                        type="button"
                                                        disabled={Boolean(cancellingId)}
                                                        onClick={() => void handleCancel(req.id)}
                                                        aria-label={`Cancel leave request for ${req.start_date}`}
                                                        className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-50"
                                                        style={{
                                                            background: 'color-mix(in srgb, var(--store-negative) 10%, transparent)',
                                                            color: 'var(--store-negative)',
                                                        }}
                                                    >
                                                        {isCancelling ? (
                                                            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                                                        ) : (
                                                            <X size={13} aria-hidden="true" />
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                </>
            )}

            <WorkspaceDialog open={showForm} onClose={() => setShowForm(false)} labelledBy="leave-request-title">
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                        <h3 id="leave-request-title" className="text-lg font-medium" style={{ color: 'var(--store-ink)' }}>
                            Request leave
                        </h3>
                        <button
                            type="button"
                            onClick={() => setShowForm(false)}
                            aria-label="Close leave request"
                            className="employee-icon-button"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    {/* Compact 3-up Type Selector */}
                    <div className="grid grid-cols-3 gap-1.5">
                        {LEAVE_TYPES.map(type => {
                            const meta = LEAVE_TYPE_META[type];
                            const TypeIcon = meta.Icon;
                            const active = leaveType === type;
                            const balance = balances.find(b => b.type === type);
                            return (
                                <button
                                    key={type}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setLeaveType(type)}
                                    className="flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 text-center transition-colors"
                                    style={
                                        active
                                            ? {
                                                borderColor: 'var(--store-ink)',
                                                background: 'var(--store-ink)',
                                                color: 'var(--store-surface)',
                                            }
                                            : {
                                                borderColor: 'var(--store-border)',
                                                background: 'var(--store-canvas)',
                                                color: 'var(--store-secondary)',
                                            }
                                    }
                                >
                                    <TypeIcon size={14} aria-hidden="true" />
                                    <span className="text-xs font-medium">{meta.short}</span>
                                    <span className="text-[10px] opacity-75">
                                        {balance?.remaining !== null && balance?.remaining !== undefined
                                            ? `${balance.remaining} left`
                                            : '—'}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Quick IST Date Presets + Side-by-side Date Pickers */}
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {([
                                    { label: 'Today', start: todayIst, end: todayIst },
                                    { label: 'Tomorrow', start: tomorrowIst, end: tomorrowIst },
                                    { label: '2 days', start: startDate || tomorrowIst, end: addIstDays(startDate || tomorrowIst, 1) },
                                    { label: '3 days', start: startDate || tomorrowIst, end: addIstDays(startDate || tomorrowIst, 2) },
                                ] as const).map(preset => {
                                    const active = startDate === preset.start && endDate === preset.end;
                                    return (
                                        <button
                                            key={preset.label}
                                            type="button"
                                            onClick={() => applyPreset(preset.start, preset.end)}
                                            className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
                                            style={
                                                active
                                                    ? {
                                                        borderColor: 'var(--store-ink)',
                                                        background: 'var(--store-ink)',
                                                        color: 'var(--store-surface)',
                                                    }
                                                    : {
                                                        borderColor: 'var(--store-border)',
                                                        background: 'var(--store-canvas)',
                                                        color: 'var(--store-secondary)',
                                                    }
                                            }
                                        >
                                            {preset.label}
                                        </button>
                                    );
                                })}
                            </div>
                            {(startDate || endDate) && (
                                <button
                                    type="button"
                                    onClick={() => applyPreset('', '')}
                                    className="shrink-0 text-[11px] font-medium underline-offset-2 hover:underline"
                                    style={{ color: 'var(--store-muted)' }}
                                >
                                    Clear
                                </button>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                                <label htmlFor="leave-start" className="text-[11px] font-medium" style={{ color: 'var(--store-secondary)' }}>
                                    From (IST)
                                </label>
                                <DatePicker
                                    id="leave-start"
                                    label="Start date"
                                    placeholder="Start date"
                                    value={startDate}
                                    rangeStart={startDate}
                                    rangeEnd={endDate}
                                    clearable
                                    onChange={next => {
                                        setStartDate(next);
                                        if (!next) return;
                                        if (!endDate || endDate < next) setEndDate(next);
                                    }}
                                />
                            </div>
                            <div className="space-y-1">
                                <label htmlFor="leave-end" className="text-[11px] font-medium" style={{ color: 'var(--store-secondary)' }}>
                                    To (IST)
                                </label>
                                <DatePicker
                                    id="leave-end"
                                    label="End date"
                                    placeholder="End date"
                                    value={endDate}
                                    min={startDate || undefined}
                                    rangeStart={startDate}
                                    rangeEnd={endDate}
                                    clearable
                                    onChange={next => setEndDate(next)}
                                />
                            </div>
                        </div>
                    </div>

                    {requestBreakdown.calendarDays > 0 && (
                        <div
                            className="space-y-1 rounded-xl border px-3 py-2 text-[11px]"
                            style={{
                                borderColor: exceedsBalance
                                    ? 'color-mix(in srgb, var(--store-warning) 45%, var(--store-border))'
                                    : 'var(--store-border)',
                                background: exceedsBalance
                                    ? 'color-mix(in srgb, var(--store-warning) 10%, transparent)'
                                    : 'var(--store-canvas)',
                                color: exceedsBalance ? 'var(--store-warning)' : 'var(--store-secondary)',
                            }}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-medium">
                                    {requestedDays} {requestedDays === 1 ? 'leave day' : 'leave days'} · {LEAVE_LABELS[leaveType]}
                                </span>
                                {selectedBalance?.remaining !== null && selectedBalance?.remaining !== undefined && (
                                    <span>
                                        {exceedsBalance
                                            ? `Exceeds ${selectedBalance.remaining} left`
                                            : `${selectedBalance.remaining - requestedDays} left after`}
                                    </span>
                                )}
                            </div>
                            {requestBreakdown.weekOffDates.length > 0 && (
                                <p className="text-[10px]" style={{ color: 'var(--store-muted)' }}>
                                    {requestBreakdown.weekOffDates.length} week off excluded ({formatShortDates(requestBreakdown.weekOffDates)})
                                </p>
                            )}
                            {requestBreakdown.hasUnpublishedMonth && (
                                <p className="text-[10px]" style={{ color: 'var(--store-muted)' }}>
                                    Some dates are in an unpublished roster month and count as calendar days for now.
                                </p>
                            )}
                        </div>
                    )}

                    <div className="space-y-1">
                        <label htmlFor="leave-reason" className="text-[11px] font-medium" style={{ color: 'var(--store-secondary)' }}>
                            Reason
                        </label>
                        <textarea
                            id="leave-reason"
                            required
                            placeholder="E.g., Doctor visit, family event…"
                            value={reason}
                            onChange={e => setReason(e.target.value)}
                            className="h-20 w-full resize-none rounded-xl border px-3 py-2.5 text-xs leading-relaxed outline-none transition-colors"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'var(--store-canvas)',
                                color: 'var(--store-ink)',
                            }}
                        />
                    </div>

                    {formError && (
                        <p role="alert" className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--store-negative)' }}>
                            <AlertCircle size={13} aria-hidden="true" />
                            {formError}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={submitting}
                        className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
                        style={{ background: 'var(--store-ink)', color: 'var(--store-surface)' }}
                    >
                        {submitting ? <Loader2 className="animate-spin" size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                        <span>{submitting ? 'Submitting…' : 'Submit request'}</span>
                    </button>
                </form>
            </WorkspaceDialog>
        </div>
    );
}
