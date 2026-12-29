'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
    AlertCircle,
    ArrowDownLeft,
    ArrowRight,
    ArrowUpRight,
    CalendarDays,
    CheckCircle2,
    Clock,
    Inbox,
    Loader2,
    RefreshCw,
    ShieldCheck,
    X,
    XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { nativeFeedback } from '@/lib/native/experience';
import type { Database } from '@/lib/supabase/database.types';

type RequestRow = Database['public']['Tables']['swap_requests']['Row'] & {
    requestor: { full_name: string | null } | null;
    receiver: { full_name: string | null } | null;
    shift: Database['public']['Tables']['shifts']['Row'] | null;
};

type SnapshotShift = {
    id?: string;
    employee_id?: string | null;
    shift_label?: string | null;
    start_time?: string | null;
    end_time?: string | null;
};

type InboxFilter = 'all' | 'pending' | 'incoming' | 'sent';

type ShiftDiff = {
    fromLabel: string;
    toLabel: string;
    fromTime?: string | null;
    toTime?: string | null;
    caption: string;
};

const IST_TIME_ZONE = 'Asia/Kolkata';

function formatShiftDateIst(startTime: string | null | undefined): string {
    if (!startTime) return 'Date unavailable';
    const parsed = new Date(`${startTime.slice(0, 10)}T00:00:00+05:30`);
    if (!Number.isFinite(parsed.getTime())) return 'Date unavailable';
    return parsed.toLocaleDateString('en-IN', {
        timeZone: IST_TIME_ZONE,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

function formatShiftClock(raw: string | null | undefined): string | null {
    if (!raw || !raw.includes('T')) return null;
    const hhmm = raw.split('T')[1]?.slice(0, 5);
    if (!hhmm || !hhmm.includes(':')) return null;
    const [h, m] = hhmm.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function shiftToneStyle(label: string): { color: string; bg: string } {
    const l = label.toLowerCase();
    if (l.includes('morning')) {
        return {
            color: '#059669',
            bg: 'color-mix(in srgb, #10b981 14%, transparent)',
        };
    }
    if (l.includes('evening')) {
        return {
            color: '#2563eb',
            bg: 'color-mix(in srgb, #3b82f6 14%, transparent)',
        };
    }
    if (l.includes('sale')) {
        return {
            color: '#a21caf',
            bg: 'color-mix(in srgb, #d946ef 14%, transparent)',
        };
    }
    if (l.includes('day off') || l === 'off') {
        return {
            color: 'var(--store-muted)',
            bg: 'var(--store-raised)',
        };
    }
    if (l.includes('day') || l.includes('full')) {
        return {
            color: '#c2410c',
            bg: 'color-mix(in srgb, #f97316 14%, transparent)',
        };
    }
    return {
        color: 'var(--store-ink)',
        bg: 'var(--store-raised)',
    };
}

function parseSnapshot(raw: RequestRow['shift_snapshot']): SnapshotShift[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is SnapshotShift => Boolean(item && typeof item === 'object'));
}

function extractShiftDiff(req: RequestRow, userId: string): ShiftDiff | null {
    const msg = req.message ?? '';
    if (msg.startsWith('OVERRIDE REQUEST')) {
        return {
            fromLabel: 'Checked out',
            toLabel: 'Reopen shift',
            caption: 'Attendance re-entry',
        };
    }

    const isSelf = !req.receiver_id || req.requestor_id === req.receiver_id;
    const isIncoming = !isSelf && req.receiver_id === userId;

    if (!isSelf) {
        const snapshot = parseSnapshot(req.shift_snapshot);
        const reqSnap = snapshot.find(s => s.employee_id === req.requestor_id);
        const recSnap = snapshot.find(s => s.employee_id === req.receiver_id);
        const peerName = isIncoming
            ? req.requestor?.full_name || 'Colleague'
            : req.receiver?.full_name || 'Colleague';

        if (reqSnap || recSnap) {
            const myBefore = isIncoming ? recSnap : reqSnap;
            const myAfter = isIncoming ? reqSnap : recSnap;
            const fromLabel = myBefore?.shift_label || (myBefore ? 'Working' : 'Day off');
            const toLabel = myAfter?.shift_label || (myAfter ? 'Working' : 'Day off');
            return {
                fromLabel,
                toLabel,
                fromTime: formatShiftClock(myBefore?.start_time),
                toTime: formatShiftClock(myAfter?.start_time),
                caption: myBefore && myAfter
                    ? `Swap with ${peerName}`
                    : isIncoming
                        ? `Covering ${peerName}`
                        : `Covered by ${peerName}`,
            };
        }

        // Fallback parsing from message text when snapshot is unavailable (legacy rows).
        const swapMatch = /\((.+?)\s*↔\s*(.+?)\)/.exec(msg);
        if (swapMatch) {
            const first = swapMatch[1].trim();
            const second = swapMatch[2].trim();
            return {
                fromLabel: isIncoming ? second : first,
                toLabel: isIncoming ? first : second,
                caption: `Swap with ${peerName}`,
            };
        }

        const transferMatch = /transfer my (.+?) on \d{4}-\d{2}-\d{2} to/i.exec(msg);
        if (transferMatch) {
            const shiftName = transferMatch[1].trim();
            return {
                fromLabel: isIncoming ? 'Day off' : shiftName,
                toLabel: isIncoming ? shiftName : 'Day off',
                caption: isIncoming ? `Covering ${peerName}` : `Covered by ${peerName}`,
            };
        }

        return {
            fromLabel: isIncoming ? 'Your shift' : req.shift?.shift_label || 'Shift',
            toLabel: isIncoming ? req.shift?.shift_label || 'Shift' : `${peerName}'s shift`,
            caption: `Swap with ${peerName}`,
        };
    }

    const changeMatch = /^Shift Change: Move from (.+?) to (.+?) for (\d{4}-\d{2}-\d{2})$/.exec(msg);
    if (changeMatch) {
        return {
            fromLabel: changeMatch[1].trim(),
            toLabel: changeMatch[2].trim(),
            caption: 'Shift change',
        };
    }

    const dates = msg.match(/\d{4}-\d{2}-\d{2}/g);
    if (dates && dates.length === 2 && dates[0] !== dates[1]) {
        const formatMini = (iso: string) =>
            new Date(`${iso}T00:00:00+05:30`).toLocaleDateString('en-IN', {
                timeZone: IST_TIME_ZONE,
                day: 'numeric',
                month: 'short',
            });
        const isOffToWork = /work on my off day/i.test(msg);
        const isWorkToOff = /day off on/i.test(msg);
        if (isOffToWork) {
            return {
                fromLabel: `Off ${formatMini(dates[0])}`,
                toLabel: `Work ${formatMini(dates[0])}`,
                caption: `Takes ${formatMini(dates[1])} off`,
            };
        }
        if (isWorkToOff) {
            return {
                fromLabel: `Work ${formatMini(dates[0])}`,
                toLabel: `Off ${formatMini(dates[0])}`,
                caption: `Works ${formatMini(dates[1])} instead`,
            };
        }
        return {
            fromLabel: formatMini(dates[0]),
            toLabel: formatMini(dates[1]),
            caption: 'Date swap',
        };
    }

    return null;
}

function StatusChip({ status }: { status: string }) {
    const s = status.toLowerCase();
    const map: Record<string, { label: string; color: string; bg: string; Icon: typeof Clock }> = {
        pending: {
            label: 'Pending',
            color: 'var(--store-warning)',
            bg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)',
            Icon: Clock,
        },
        approved: {
            label: 'Approved',
            color: 'var(--store-positive)',
            bg: 'color-mix(in srgb, var(--store-positive) 12%, transparent)',
            Icon: CheckCircle2,
        },
        declined: {
            label: 'Declined',
            color: 'var(--store-negative)',
            bg: 'color-mix(in srgb, var(--store-negative) 12%, transparent)',
            Icon: XCircle,
        },
        cancelled: {
            label: 'Cancelled',
            color: 'var(--store-muted)',
            bg: 'var(--store-raised)',
            Icon: X,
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

export default function SwapInbox({ userId }: { userId: string }) {
    const supabase = useMemo(() => createClient(), []);
    const [requests, setRequests] = useState<RequestRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [filter, setFilter] = useState<InboxFilter>('all');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [cancellingId, setCancellingId] = useState<string | null>(null);
    const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

    const fetchRequests = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        else setRefreshing(true);

        const { data, error } = await supabase
            .from('swap_requests')
            .select(`
                *,
                requestor:profiles!requestor_id(full_name),
                receiver:profiles!receiver_id(full_name),
                shift:shifts(*)
            `)
            .or(`requestor_id.eq.${userId},receiver_id.eq.${userId}`)
            .order('created_at', { ascending: false });

        setLoadError(Boolean(error));
        if (!error) setRequests((data || []) as unknown as RequestRow[]);
        setLoading(false);
        setRefreshing(false);
    }, [userId, supabase]);

    useEffect(() => {
        void fetchRequests();
        const channel = supabase
            .channel(`swap-inbox-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'swap_requests', filter: `requestor_id=eq.${userId}` }, () => {
                void fetchRequests(true);
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'swap_requests', filter: `receiver_id=eq.${userId}` }, () => {
                void fetchRequests(true);
            })
            .subscribe();
        return () => {
            void supabase.removeChannel(channel);
        };
    }, [fetchRequests, supabase, userId]);

    const handleCancel = async (requestId: string) => {
        if (cancellingId) return;
        setCancellingId(requestId);
        setBanner(null);
        const { data, error } = await supabase
            .from('swap_requests')
            .update({ status: 'cancelled' })
            .eq('id', requestId)
            .eq('status', 'pending')
            .select('id');

        if (error || !data?.length) {
            nativeFeedback('error');
            setBanner({ type: 'error', text: 'Could not cancel. It may have already been reviewed.' });
        } else {
            nativeFeedback('success');
            setBanner({ type: 'success', text: 'Request cancelled.' });
            window.setTimeout(() => setBanner(null), 2800);
        }
        await fetchRequests(true);
        setCancellingId(null);
    };

    const counts = useMemo(() => {
        let pending = 0;
        let incoming = 0;
        let sent = 0;
        for (const req of requests) {
            const isPeer = Boolean(req.receiver_id && req.receiver_id !== req.requestor_id);
            if (req.status === 'pending') pending += 1;
            if (isPeer && req.receiver_id === userId) incoming += 1;
            if (req.requestor_id === userId) sent += 1;
        }
        return { all: requests.length, pending, incoming, sent };
    }, [requests, userId]);

    const filtered = useMemo(() => {
        return requests.filter(req => {
            const isPeer = Boolean(req.receiver_id && req.receiver_id !== req.requestor_id);
            if (filter === 'pending') return req.status === 'pending';
            if (filter === 'incoming') return isPeer && req.receiver_id === userId;
            if (filter === 'sent') return req.requestor_id === userId;
            return true;
        });
    }, [requests, filter, userId]);

    return (
        <div className="employee-screen employee-inbox-screen space-y-3.5">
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

            <header className="flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0">
                    <h1 className="text-2xl font-medium leading-tight tracking-tight" style={{ color: 'var(--store-ink)' }}>
                        Inbox
                    </h1>
                    <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                        Shift changes, swaps & overrides
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void fetchRequests(true)}
                    disabled={refreshing || loading}
                    aria-label="Refresh shift requests"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-50"
                    style={{
                        borderColor: 'var(--store-border)',
                        background: 'var(--store-surface)',
                        color: 'var(--store-secondary)',
                    }}
                >
                    <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                </button>
            </header>

            {/* Filter Pills */}
            <div
                role="group"
                aria-label="Filter shift requests"
                className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                style={{ scrollbarWidth: 'none' }}
            >
                {([
                    ['all', 'All', counts.all],
                    ['pending', 'Pending', counts.pending],
                    ['incoming', 'Incoming', counts.incoming],
                    ['sent', 'Sent', counts.sent],
                ] as const).map(([key, label, count]) => {
                    const active = filter === key;
                    return (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setFilter(key)}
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
                        Couldn’t load shift requests.
                    </span>
                    <button
                        type="button"
                        onClick={() => void fetchRequests()}
                        className="rounded-lg border px-2.5 py-1 font-medium"
                        style={{ borderColor: 'var(--store-border)', color: 'var(--store-ink)' }}
                    >
                        Retry
                    </button>
                </div>
            ) : loading ? (
                <div className="space-y-2.5" aria-busy="true" aria-label="Loading inbox">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="h-24 animate-pulse rounded-2xl" style={{ background: 'var(--store-raised)' }} />
                    ))}
                </div>
            ) : filtered.length === 0 ? (
                <div
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-5 py-10 text-center"
                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                >
                    <Inbox size={22} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                    <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                        {filter === 'all' ? 'No shift requests yet' : `No ${filter} requests`}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                        {filter === 'all'
                            ? 'Your shift changes and colleague swaps appear here.'
                            : 'Switch filters to see other requests.'}
                    </p>
                </div>
            ) : (
                <ul
                    className="divide-y overflow-hidden rounded-2xl border"
                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                >
                    {filtered.map(req => {
                        const isSelf = !req.receiver_id || req.requestor_id === req.receiver_id;
                        const isIncomingPeer = !isSelf && req.receiver_id === userId;
                        const isOverride = Boolean(req.message?.startsWith('OVERRIDE REQUEST'));
                        const canCancel = req.requestor_id === userId && req.status === 'pending';
                        const isApproved = req.status === 'approved';
                        const isExpanded = expandedId === req.id;
                        const submittedLabel = req.created_at
                            ? new Date(req.created_at).toLocaleString('en-IN', {
                                timeZone: IST_TIME_ZONE,
                                day: 'numeric',
                                month: 'short',
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                            })
                            : null;
                        const diff = extractShiftDiff(req, userId);
                        const fromTone = diff ? shiftToneStyle(diff.fromLabel) : null;
                        const toTone = diff ? shiftToneStyle(diff.toLabel) : null;

                        return (
                            <li key={req.id} className="p-3.5 sm:p-4" style={{ borderColor: 'var(--store-border)' }}>
                                <button
                                    type="button"
                                    onClick={() => setExpandedId(isExpanded ? null : req.id)}
                                    aria-expanded={isExpanded}
                                    className="w-full text-left"
                                >
                                    {/* Header Row */}
                                    <div className="flex items-start justify-between gap-2.5">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <span
                                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                                                style={{
                                                    background: isIncomingPeer
                                                        ? 'color-mix(in srgb, var(--store-positive) 14%, transparent)'
                                                        : isSelf
                                                            ? 'var(--store-accent-soft)'
                                                            : 'var(--store-raised)',
                                                    color: isIncomingPeer
                                                        ? 'var(--store-positive)'
                                                        : isSelf
                                                            ? 'var(--store-accent-ink)'
                                                            : 'var(--store-secondary)',
                                                }}
                                                aria-hidden="true"
                                            >
                                                {isSelf ? <ShieldCheck size={15} /> : isIncomingPeer ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium leading-tight" style={{ color: 'var(--store-ink)' }}>
                                                    {isOverride
                                                        ? 'Re-entry override'
                                                        : isSelf
                                                            ? 'Shift change'
                                                            : isIncomingPeer
                                                                ? `From ${req.requestor?.full_name || 'Colleague'}`
                                                                : `With ${req.receiver?.full_name || 'Colleague'}`}
                                                </p>
                                                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                    {formatShiftDateIst(req.shift?.start_time)}
                                                    {isIncomingPeer ? ' · Incoming swap' : !isSelf ? ' · Peer swap' : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <StatusChip status={req.status} />
                                    </div>

                                    {/* Highlighted From → To Shift Change Bar */}
                                    {diff && fromTone && toTone && (
                                        <div
                                            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                                            style={{
                                                borderColor: 'var(--store-border)',
                                                background: 'var(--store-canvas)',
                                            }}
                                        >
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span
                                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold"
                                                    style={{ color: fromTone.color, background: fromTone.bg }}
                                                >
                                                    <span>{diff.fromLabel}</span>
                                                    {diff.fromTime && <span className="font-normal opacity-80">({diff.fromTime})</span>}
                                                </span>
                                                <ArrowRight size={13} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                                                <span
                                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold"
                                                    style={{ color: toTone.color, background: toTone.bg }}
                                                >
                                                    <span>{diff.toLabel}</span>
                                                    {diff.toTime && <span className="font-normal opacity-80">({diff.toTime})</span>}
                                                </span>
                                            </div>
                                            <span className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                {diff.caption}
                                            </span>
                                        </div>
                                    )}

                                    {isExpanded && (
                                        <div
                                            className="mt-2 space-y-1 rounded-xl border px-3 py-2 text-xs"
                                            style={{
                                                borderColor: 'var(--store-border)',
                                                background: 'var(--store-canvas)',
                                                color: 'var(--store-secondary)',
                                            }}
                                        >
                                            {req.message && (
                                                <p style={{ overflowWrap: 'anywhere' }}>{req.message}</p>
                                            )}
                                            {req.note && (
                                                <p style={{ color: 'var(--store-ink)', overflowWrap: 'anywhere' }}>
                                                    <span style={{ color: 'var(--store-muted)' }}>Reason: </span>
                                                    “{req.note}”
                                                </p>
                                            )}
                                            {submittedLabel && (
                                                <p className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                    Submitted {submittedLabel} IST
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </button>

                                {/* Footer Row: preview reason / schedule link / cancel action */}
                                {((!isExpanded && (req.note || (!diff && req.message))) || isApproved || canCancel) && (
                                    <div className="mt-2 flex items-center justify-between gap-2">
                                        <p
                                            className="min-w-0 flex-1 truncate text-xs"
                                            style={{ color: 'var(--store-secondary)' }}
                                        >
                                            {!isExpanded
                                                ? req.note
                                                    ? `Reason: “${req.note}”`
                                                    : !diff && req.message
                                                        ? req.message
                                                        : ''
                                                : ''}
                                        </p>
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            {isApproved && (
                                                <Link
                                                    href="/employee"
                                                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors"
                                                    style={{
                                                        borderColor: 'var(--store-border)',
                                                        background: 'var(--store-canvas)',
                                                        color: 'var(--store-ink)',
                                                    }}
                                                >
                                                    <CalendarDays size={12} aria-hidden="true" />
                                                    <span>View schedule</span>
                                                </Link>
                                            )}
                                            {canCancel && (
                                                <button
                                                    type="button"
                                                    disabled={Boolean(cancellingId)}
                                                    onClick={() => void handleCancel(req.id)}
                                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50"
                                                    style={{
                                                        background: 'color-mix(in srgb, var(--store-negative) 10%, transparent)',
                                                        color: 'var(--store-negative)',
                                                    }}
                                                >
                                                    {cancellingId === req.id ? (
                                                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                                                    ) : (
                                                        <X size={12} aria-hidden="true" />
                                                    )}
                                                    <span>{cancellingId === req.id ? 'Cancelling…' : 'Cancel'}</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
