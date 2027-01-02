'use client';

import { useState, useEffect, useMemo, useCallback, useRef, type TouchEvent } from 'react';
import {
    Activity,
    AlertCircle,
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Clock,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { getAttendanceDate } from '@/lib/attendance/date';
import DatePicker from '@/components/ui/DatePicker';
import type { Database } from '@/lib/supabase/database.types';

type ActivityLogRow = Database['public']['Tables']['attendance']['Row'] & {
    shifts: { shift_label: string | null; start_time: string; end_time: string | null } | null;
};

const IST_TIME_ZONE = 'Asia/Kolkata';

function parseIstDay(iso: string): Date {
    return new Date(`${iso.slice(0, 10)}T00:00:00+05:30`);
}

function addIstDays(iso: string, days: number): string {
    const base = parseIstDay(iso);
    base.setUTCDate(base.getUTCDate() + days);
    return getAttendanceDate(base);
}

function formatDateHeaderIst(iso: string): string {
    const parsed = parseIstDay(iso);
    if (!Number.isFinite(parsed.getTime())) return iso;
    return parsed.toLocaleDateString('en-IN', {
        timeZone: IST_TIME_ZONE,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function formatDuration(totalMinutes: number): string {
    const absMins = Math.abs(Math.round(totalMinutes));
    const h = Math.floor(absMins / 60);
    const m = absMins % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
}

function formatTimeIst(iso: string | null | undefined): string {
    if (!iso) return '--:--';
    const parsed = new Date(iso);
    if (!Number.isFinite(parsed.getTime())) return '--:--';
    return parsed.toLocaleTimeString('en-IN', {
        timeZone: IST_TIME_ZONE,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

/** Existing roster timestamps store IST wall times in their UTC components. */
function formatScheduledWallTime(raw: string | null | undefined): string {
    if (!raw || !raw.includes('T')) return '--:--';
    const hhmm = raw.split('T')[1]?.slice(0, 5);
    if (!hhmm || !hhmm.includes(':')) return '--:--';
    const [h, m] = hhmm.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return '--:--';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function getScheduledIstInstant(dateIso: string, rawShiftTime: string | null | undefined): Date | null {
    if (!rawShiftTime || !rawShiftTime.includes('T')) return null;
    const timePart = rawShiftTime.split('T')[1]?.slice(0, 8);
    if (!timePart) return null;
    const parsed = new Date(`${dateIso.slice(0, 10)}T${timePart}+05:30`);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function shiftToneStyle(label: string | null | undefined): { color: string; bg: string } {
    const l = (label ?? '').toLowerCase();
    if (l.includes('morning')) {
        return { color: '#059669', bg: 'color-mix(in srgb, #10b981 14%, transparent)' };
    }
    if (l.includes('evening')) {
        return { color: '#2563eb', bg: 'color-mix(in srgb, #3b82f6 14%, transparent)' };
    }
    if (l.includes('day') || l.includes('full')) {
        return { color: '#c2410c', bg: 'color-mix(in srgb, #f97316 14%, transparent)' };
    }
    if (l.includes('sale')) {
        return { color: '#a21caf', bg: 'color-mix(in srgb, #d946ef 14%, transparent)' };
    }
    return { color: 'var(--store-secondary)', bg: 'var(--store-raised)' };
}

export default function ActivityLogView({ userId }: { userId: string }) {
    const supabase = useMemo(() => createClient(), []);
    const todayIst = getAttendanceDate();
    const [searchDate, setSearchDate] = useState(() => getAttendanceDate());
    const [logs, setLogs] = useState<ActivityLogRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        setLoadError(false);
        const startIst = `${searchDate}T00:00:00+05:30`;
        const nextDay = addIstDays(searchDate, 1);
        const endIst = `${nextDay}T00:00:00+05:30`;

        const { data, error } = await supabase
            .from('attendance')
            .select('*, shifts(shift_label, start_time, end_time)')
            .eq('employee_id', userId)
            .gte('check_in', startIst)
            .lt('check_in', endIst)
            .order('check_in', { ascending: false });

        if (error) {
            setLoadError(true);
            setLogs([]);
        } else {
            setLogs((data || []) as unknown as ActivityLogRow[]);
        }
        setLoading(false);
    }, [searchDate, supabase, userId]);

    useEffect(() => {
        void fetchLogs();
    }, [fetchLogs]);

    const touchStartRef = useRef<{ x: number; y: number } | null>(null);

    const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
        const touch = event.touches[0];
        if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    };

    const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        const touch = event.changedTouches[0];
        if (!start || !touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        // Ignore vertical scrolling gestures.
        if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        if (dx > 0) setSearchDate(current => addIstDays(current, -1));
        else setSearchDate(current => addIstDays(current, 1));
    };

    const dayStats = useMemo(() => {
        const totals = { lateIn: 0, earlyIn: 0, earlyOut: 0, lateOut: 0, totalWork: 0, active: false };
        for (const log of logs) {
            const actualIn = new Date(log.check_in);
            const actualOut = log.check_out ? new Date(log.check_out) : null;
            if (!actualOut) totals.active = true;
            const logDateIst = getAttendanceDate(actualIn);
            const schedStart = getScheduledIstInstant(logDateIst, log.shifts?.start_time);
            let schedEnd = getScheduledIstInstant(logDateIst, log.shifts?.end_time);
            if (schedStart && schedEnd && schedEnd.getTime() <= schedStart.getTime()) {
                schedEnd = new Date(schedEnd.getTime() + 86_400_000);
            }

            if (schedStart) {
                const diff = Math.floor((actualIn.getTime() - schedStart.getTime()) / 60_000);
                if (diff > 0) totals.lateIn += diff;
                else totals.earlyIn += Math.abs(diff);
            }
            if (schedEnd && actualOut) {
                const diff = Math.floor((actualOut.getTime() - schedEnd.getTime()) / 60_000);
                if (diff < 0) totals.earlyOut += Math.abs(diff);
                else totals.lateOut += diff;
            }
            if (actualOut) {
                totals.totalWork += Math.max(0, Math.floor((actualOut.getTime() - actualIn.getTime()) / 60_000));
            }
        }
        return totals;
    }, [logs]);

    const isToday = searchDate === todayIst;

    return (
        <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="employee-screen employee-logs-screen space-y-3.5"
        >
            {/* Compact Header */}
            <header className="flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0">
                    <h1 className="text-2xl font-medium leading-tight tracking-tight" style={{ color: 'var(--store-ink)' }}>
                        Logs
                    </h1>
                    <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                        Attendance history · IST
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    {!isToday && (
                        <button
                            type="button"
                            onClick={() => setSearchDate(todayIst)}
                            className="h-9 rounded-xl border px-3 text-xs font-medium transition-colors"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'var(--store-surface)',
                                color: 'var(--store-ink)',
                            }}
                        >
                            Today
                        </button>
                    )}
                    <DatePicker
                        id="attendance-logs-date"
                        variant="icon"
                        label="Jump to date"
                        ariaLabel="Attendance date (IST)"
                        value={searchDate}
                        onChange={next => { if (next) setSearchDate(next); }}
                    />
                </div>
            </header>

            {/* Compact Date Stepper */}
            <div
                className="flex items-center justify-between rounded-2xl border p-1"
                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
            >
                <button
                    type="button"
                    aria-label="Previous day"
                    onClick={() => setSearchDate(current => addIstDays(current, -1))}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors"
                    style={{ color: 'var(--store-ink)' }}
                >
                    <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <span className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                    {isToday ? `Today · ${formatDateHeaderIst(searchDate)}` : formatDateHeaderIst(searchDate)}
                </span>
                <button
                    type="button"
                    aria-label="Next day"
                    onClick={() => setSearchDate(current => addIstDays(current, 1))}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors"
                    style={{ color: 'var(--store-ink)' }}
                >
                    <ChevronRight size={16} aria-hidden="true" />
                </button>
            </div>

            {/* Unified Compact Hours + Variance Card */}
            <section
                aria-label="Daily attendance summary"
                className="overflow-hidden rounded-2xl border"
                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
            >
                <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                        <p className="text-[11px] font-medium" style={{ color: 'var(--store-muted)' }}>
                            Total worked
                        </p>
                        <p
                            className="mt-0.5 text-3xl font-semibold leading-none tracking-tight"
                            style={{ color: 'var(--store-ink)', fontFamily: 'var(--employee-display)' }}
                        >
                            {formatDuration(dayStats.totalWork)}
                        </p>
                    </div>
                    {dayStats.active ? (
                        <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                            style={{
                                background: 'color-mix(in srgb, var(--store-positive) 14%, transparent)',
                                color: 'var(--store-positive)',
                            }}
                        >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                            On duty
                        </span>
                    ) : logs.length > 0 ? (
                        <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                            style={{ background: 'var(--store-raised)', color: 'var(--store-secondary)' }}
                        >
                            <Clock size={11} aria-hidden="true" />
                            {logs.length} {logs.length === 1 ? 'session' : 'sessions'}
                        </span>
                    ) : null}
                </div>

                <div
                    className="grid grid-cols-4 divide-x border-t"
                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                >
                    {([
                        ['Late in', dayStats.lateIn, dayStats.lateIn > 0 ? 'var(--store-warning)' : 'var(--store-ink)'],
                        ['Early in', dayStats.earlyIn, dayStats.earlyIn > 0 ? 'var(--store-positive)' : 'var(--store-ink)'],
                        ['Early out', dayStats.earlyOut, dayStats.earlyOut > 0 ? 'var(--store-negative)' : 'var(--store-ink)'],
                        ['Overtime', dayStats.lateOut, dayStats.lateOut > 0 ? '#2563eb' : 'var(--store-ink)'],
                    ] as const).map(([label, mins, color]) => (
                        <div key={label} className="px-2 py-2.5 text-center" style={{ borderColor: 'var(--store-border)' }}>
                            <p className="text-[10px] font-medium" style={{ color: 'var(--store-muted)' }}>
                                {label}
                            </p>
                            <p className="mt-0.5 text-xs font-semibold" style={{ color }}>
                                {formatDuration(mins)}
                            </p>
                        </div>
                    ))}
                </div>
            </section>

            {/* Sessions List */}
            <section aria-label="Attendance sessions" className="space-y-2.5">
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
                            Could not load attendance logs.
                        </span>
                        <button
                            type="button"
                            onClick={() => void fetchLogs()}
                            className="rounded-lg border px-2.5 py-1 font-medium"
                            style={{ borderColor: 'var(--store-border)', color: 'var(--store-ink)' }}
                        >
                            Retry
                        </button>
                    </div>
                ) : loading ? (
                    <div className="space-y-2.5" aria-busy="true" aria-label="Loading logs">
                        {[1, 2].map(i => (
                            <div key={i} className="h-24 animate-pulse rounded-2xl" style={{ background: 'var(--store-raised)' }} />
                        ))}
                    </div>
                ) : logs.length === 0 ? (
                    <div
                        className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-5 py-10 text-center"
                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                    >
                        <Activity size={20} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                        <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                            No check-ins recorded
                        </p>
                        <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                            Swipe left or right to check another day.
                        </p>
                    </div>
                ) : (
                    logs.map(log => {
                        const actualIn = new Date(log.check_in);
                        const actualOut = log.check_out ? new Date(log.check_out) : null;
                        const logDateIst = getAttendanceDate(actualIn);
                        const schedStart = getScheduledIstInstant(logDateIst, log.shifts?.start_time);
                        let schedEnd = getScheduledIstInstant(logDateIst, log.shifts?.end_time);
                        if (schedStart && schedEnd && schedEnd.getTime() <= schedStart.getTime()) {
                            schedEnd = new Date(schedEnd.getTime() + 86_400_000);
                        }

                        const diffIn = schedStart ? Math.floor((actualIn.getTime() - schedStart.getTime()) / 60_000) : 0;
                        const diffOut = schedEnd && actualOut ? Math.floor((actualOut.getTime() - schedEnd.getTime()) / 60_000) : 0;
                        const sessionMins = actualOut
                            ? Math.max(0, Math.floor((actualOut.getTime() - actualIn.getTime()) / 60_000))
                            : 0;
                        const tone = shiftToneStyle(log.shifts?.shift_label);

                        return (
                            <article
                                key={log.id}
                                className="rounded-2xl border p-3.5 sm:p-4"
                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                        <span
                                            className="rounded-md px-2 py-0.5 text-xs font-semibold"
                                            style={{ color: tone.color, background: tone.bg }}
                                        >
                                            {log.shifts?.shift_label || 'Shift'}
                                        </span>
                                        {log.shifts?.start_time && (
                                            <span className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                {formatScheduledWallTime(log.shifts.start_time)} – {formatScheduledWallTime(log.shifts.end_time)}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                                        {schedStart && diffIn !== 0 && (
                                            <span
                                                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                                                style={{
                                                    color: diffIn > 0 ? 'var(--store-warning)' : 'var(--store-positive)',
                                                    background: diffIn > 0
                                                        ? 'color-mix(in srgb, var(--store-warning) 14%, transparent)'
                                                        : 'color-mix(in srgb, var(--store-positive) 12%, transparent)',
                                                }}
                                            >
                                                {diffIn > 0 ? `Late ${formatDuration(diffIn)}` : `Early ${formatDuration(diffIn)}`}
                                            </span>
                                        )}
                                        {actualOut && schedEnd && diffOut !== 0 && (
                                            <span
                                                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                                                style={{
                                                    color: diffOut < 0 ? 'var(--store-negative)' : '#2563eb',
                                                    background: diffOut < 0
                                                        ? 'color-mix(in srgb, var(--store-negative) 12%, transparent)'
                                                        : 'color-mix(in srgb, #3b82f6 14%, transparent)',
                                                }}
                                            >
                                                {diffOut < 0 ? `Early out ${formatDuration(diffOut)}` : `OT ${formatDuration(diffOut)}`}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div
                                    className="mt-3 flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
                                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                                >
                                    <div>
                                        <p className="text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--store-muted)' }}>
                                            In
                                        </p>
                                        <p className="text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                            {formatTimeIst(log.check_in)}
                                        </p>
                                    </div>

                                    <div className="flex flex-col items-center">
                                        <span
                                            className="text-[11px] font-semibold"
                                            style={{ color: actualOut ? 'var(--store-accent-ink)' : 'var(--store-positive)' }}
                                        >
                                            {actualOut ? formatDuration(sessionMins) : 'Active'}
                                        </span>
                                        <ArrowRight size={13} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                                    </div>

                                    <div className="text-right">
                                        <p className="text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--store-muted)' }}>
                                            Out
                                        </p>
                                        <p
                                            className="text-sm font-semibold"
                                            style={{ color: actualOut ? 'var(--store-ink)' : 'var(--store-positive)' }}
                                        >
                                            {actualOut ? formatTimeIst(log.check_out) : 'On duty'}
                                        </p>
                                    </div>
                                </div>
                            </article>
                        );
                    })
                )}
            </section>
        </div>
    );
}
