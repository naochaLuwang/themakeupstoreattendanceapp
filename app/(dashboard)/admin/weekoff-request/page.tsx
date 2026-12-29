'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeftRight,
    ArrowRight,
    Calendar,
    Check,
    Clock,
    Loader2,
    RefreshCcw,
    RotateCcw,
    Search,
    ShieldAlert,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { approveOverrideRequest } from '@/app/actions/attendance-override';
import { reviewShiftRequestAction } from '@/app/actions/shifts';
import { SHIFT_LOCK_MESSAGE } from '@/lib/shifts/rules';
import { nativeFeedback } from '@/lib/native/experience';
import type { Database } from '@/lib/supabase/database.types';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

type RequestRow = Database['public']['Tables']['swap_requests']['Row'] & {
    requestor: { full_name: string | null } | null;
    receiver: { full_name: string | null } | null;
    shifts: Database['public']['Tables']['shifts']['Row'] | null;
};

type RequestTab = 'pending' | 'overrides' | 'history';

function isOverrideRequest(req: RequestRow): boolean {
    return Boolean(req.message?.startsWith('OVERRIDE REQUEST'));
}

function requestKind(req: RequestRow): { label: string; tone: string; Icon: typeof ArrowLeftRight } {
    if (isOverrideRequest(req)) {
        return { label: 'Re-entry override', tone: 'admin-status-negative', Icon: ShieldAlert };
    }
    const isSelf = req.requestor_id === req.receiver_id;
    const msg = req.message ?? '';
    if (!isSelf) {
        return { label: 'Peer swap', tone: 'admin-status-positive', Icon: ArrowLeftRight };
    }
    if (msg.includes('Shift Change')) {
        return { label: 'Shift change', tone: 'admin-status-info', Icon: RefreshCcw };
    }
    if (msg.includes('Week Off Change')) {
        return { label: 'Week-off move', tone: 'admin-status-warning', Icon: Calendar };
    }
    return { label: 'Shift exchange', tone: 'admin-status-accent', Icon: ArrowRight };
}

function statusChipClass(status: string): string {
    const s = status.toLowerCase();
    if (s === 'approved') return 'admin-status-positive';
    if (s === 'declined') return 'admin-status-negative';
    if (s === 'cancelled') return 'admin-status-neutral';
    return 'admin-status-warning';
}

function formatDateTimeIst(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

function formatShiftDate(iso: string): string {
    return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-IN', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

export default function AdminRequestManager() {
    const supabase = useMemo(() => createClient(), []);
    const [requests, setRequests] = useState<RequestRow[]>([]);
    const [activeTab, setActiveTab] = useState<RequestTab>('pending');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [isAdmin, setIsAdmin] = useState(true);

    const fetchRequests = useCallback(
        async (silent = false) => {
            if (!silent) setLoading(true);
            else setRefreshing(true);

            const { data, error } = await supabase
                .from('swap_requests')
                .select('*, requestor:profiles!requestor_id(full_name), receiver:profiles!receiver_id(full_name), shifts(*)')
                .order('created_at', { ascending: false });

            if (error) {
                setLoadError(error.message || 'Could not load shift requests.');
            } else {
                setLoadError(null);
                setRequests((data ?? []) as unknown as RequestRow[]);
            }
            setLoading(false);
            setRefreshing(false);
        },
        [supabase],
    );

    useEffect(() => {
        void (async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;
            const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
            if (profile) setIsAdmin(profile.role === 'admin');
        })();
        void fetchRequests();
        const channel = supabase
            .channel('admin_request_sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'swap_requests' }, () => {
                void fetchRequests(true);
            })
            .subscribe();

        const onRefresh = () => void fetchRequests(true);
        window.addEventListener('hrm:refresh', onRefresh);
        return () => {
            void supabase.removeChannel(channel);
            window.removeEventListener('hrm:refresh', onRefresh);
        };
    }, [fetchRequests, supabase]);

    const handleAction = async (request: RequestRow, action: 'approved' | 'declined') => {
        if (processingId) return;
        setProcessingId(request.id);
        try {
            const result =
                action === 'approved' && isOverrideRequest(request)
                    ? await approveOverrideRequest(request.id)
                    : await reviewShiftRequestAction(request.id, action);

            if (!result.success) {
                throw new Error(result.error || 'Could not review this request.');
            }
            nativeFeedback('success');
            toast.success(
                action === 'approved'
                    ? isOverrideRequest(request)
                        ? 'Re-entry override approved.'
                        : 'Request approved.'
                    : 'Request declined.',
            );
            await fetchRequests(true);
        } catch (error: unknown) {
            nativeFeedback('error');
            toast.error(error instanceof Error ? error.message : 'Could not review this request.');
            await fetchRequests(true);
        } finally {
            setProcessingId(null);
        }
    };

    const counts = useMemo(() => {
        let pending = 0;
        let overrides = 0;
        let approved = 0;
        let declined = 0;
        for (const req of requests) {
            if (req.status === 'pending') {
                pending++;
                if (isOverrideRequest(req)) overrides++;
            } else if (req.status === 'approved') {
                approved++;
            } else if (req.status === 'declined') {
                declined++;
            }
        }
        return { pending, overrides, approved, declined, history: requests.length - pending };
    }, [requests]);

    const filtered = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return requests.filter((req) => {
            if (activeTab === 'pending' && req.status !== 'pending') return false;
            if (activeTab === 'overrides' && (req.status !== 'pending' || !isOverrideRequest(req))) return false;
            if (activeTab === 'history' && req.status === 'pending') return false;
            if (needle) {
                const requestor = (req.requestor?.full_name ?? '').toLowerCase();
                const receiver = (req.receiver?.full_name ?? '').toLowerCase();
                const msg = (req.message ?? '').toLowerCase();
                return requestor.includes(needle) || receiver.includes(needle) || msg.includes(needle);
            }
            return true;
        });
    }, [activeTab, requests, searchQuery]);

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Swaps & overrides"
                description="Review peer shift swaps, week-off moves, shift changes, and re-entry override requests."
                meta={
                    counts.overrides > 0 ? (
                        <span className="admin-status-chip admin-status-negative">
                            <ShieldAlert size={13} aria-hidden />
                            {counts.overrides} override{counts.overrides === 1 ? '' : 's'} pending
                        </span>
                    ) : undefined
                }
                actions={
                    <button
                        type="button"
                        onClick={() => void fetchRequests(true)}
                        disabled={refreshing}
                        className="admin-btn-secondary"
                    >
                        <RefreshCcw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden />
                        Refresh
                    </button>
                }
            />

            {/* KPI Strip */}
            <section className="admin-kpi-grid" aria-label="Request summary">
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Pending review</span>
                        <Clock size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: counts.pending > 0 ? 'var(--store-accent-ink)' : 'var(--store-ink)' }}>
                        {counts.pending}
                    </div>
                    <div className="admin-kpi-meta">All awaiting requests</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Re-entry overrides</span>
                        <ShieldAlert size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: counts.overrides > 0 ? 'var(--store-negative)' : 'var(--store-ink)' }}>
                        {counts.overrides}
                    </div>
                    <div className="admin-kpi-meta">Accidental clock-outs</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Approved</span>
                        <Check size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: 'var(--store-positive)' }}>{counts.approved}</div>
                    <div className="admin-kpi-meta">Total approved</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Declined</span>
                        <X size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value">{counts.declined}</div>
                    <div className="admin-kpi-meta">Total declined</div>
                </div>
            </section>

            {/* Main Workspace Card */}
            <section className="admin-surface-card" aria-label="Request queue">
                <div className="admin-surface-head">
                    <div
                        className="inline-flex flex-wrap rounded-lg border p-0.5"
                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                        role="group"
                        aria-label="Filter requests"
                    >
                        <button type="button" className="admin-filter-tab" aria-pressed={activeTab === 'pending'} onClick={() => setActiveTab('pending')}>
                            Pending <span className="text-xs opacity-75">{counts.pending}</span>
                        </button>
                        <button type="button" className="admin-filter-tab" aria-pressed={activeTab === 'overrides'} onClick={() => setActiveTab('overrides')}>
                            Overrides <span className="text-xs opacity-75">{counts.overrides}</span>
                        </button>
                        <button type="button" className="admin-filter-tab" aria-pressed={activeTab === 'history'} onClick={() => setActiveTab('history')}>
                            History <span className="text-xs opacity-75">{counts.history}</span>
                        </button>
                    </div>

                    <div className="relative w-full sm:w-64">
                        <Search
                            size={14}
                            aria-hidden
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                            style={{ color: 'var(--store-muted)' }}
                        />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search staff or message…"
                            aria-label="Search requests"
                            className="w-full rounded-lg border pl-9 pr-3 text-sm"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'var(--store-surface)',
                                color: 'var(--store-ink)',
                            }}
                        />
                    </div>
                </div>

                {loadError ? (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm" style={{ color: 'var(--store-negative)' }}>
                        <span className="flex items-center gap-2">
                            <AlertTriangle size={16} aria-hidden />
                            {loadError}
                        </span>
                        <button type="button" onClick={() => void fetchRequests()} className="admin-btn-secondary">
                            Retry
                        </button>
                    </div>
                ) : loading ? (
                    <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading requests">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="h-24 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                        ))}
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                        <ArrowLeftRight size={24} style={{ color: 'var(--store-muted)' }} aria-hidden />
                        <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                            {activeTab === 'pending'
                                ? 'All caught up'
                                : activeTab === 'overrides'
                                  ? 'No pending re-entry overrides'
                                  : 'No past requests match'}
                        </p>
                        <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                            {searchQuery
                                ? 'Try clearing your search filter.'
                                : 'New swap and override requests appear here in real time.'}
                        </p>
                        {searchQuery && (
                            <button type="button" onClick={() => setSearchQuery('')} className="admin-btn-secondary mt-2">
                                <RotateCcw size={14} aria-hidden />
                                Clear search
                            </button>
                        )}
                    </div>
                ) : (
                    <ul className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
                        {filtered.map((req) => {
                            const kind = requestKind(req);
                            const KindIcon = kind.Icon;
                            const isOverride = isOverrideRequest(req);
                            const isLocked = Boolean(req.shifts?.attendance_started_at && !isOverride);
                            const overrideRestricted = isOverride && !isAdmin;
                            const busy = processingId === req.id;

                            return (
                                <li key={req.id} className="p-4 sm:p-5">
                                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="flex min-w-0 items-start gap-3.5">
                                            <div className="admin-staff-avatar mt-0.5" aria-hidden>
                                                <KindIcon size={17} />
                                            </div>
                                            <div className="min-w-0 flex-1 space-y-1.5">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                        {req.requestor?.full_name || 'Staff member'}
                                                    </span>
                                                    <span className={`admin-status-chip ${kind.tone}`}>{kind.label}</span>
                                                </div>

                                                {req.message && (
                                                    <p className="text-xs leading-relaxed" style={{ color: 'var(--store-secondary)' }}>
                                                        {req.message}
                                                    </p>
                                                )}

                                                {req.note && (
                                                    <p
                                                        className="rounded-lg border px-3 py-2 text-xs"
                                                        style={{
                                                            borderColor: 'var(--store-border)',
                                                            background: 'var(--store-canvas)',
                                                            color: 'var(--store-secondary)',
                                                        }}
                                                    >
                                                        Note: “{req.note}”
                                                    </p>
                                                )}

                                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--store-muted)' }}>
                                                    {req.shifts && (
                                                        <span className="inline-flex items-center gap-1">
                                                            <Clock size={12} aria-hidden />
                                                            Shift: {formatShiftDate(req.shifts.start_time)}
                                                            {req.shifts.shift_label ? ` (${req.shifts.shift_label})` : ''}
                                                        </span>
                                                    )}
                                                    {req.requestor_id !== req.receiver_id && req.receiver?.full_name && (
                                                        <span className="inline-flex items-center gap-1">
                                                            <ArrowRight size={12} aria-hidden />
                                                            With: {req.receiver.full_name}
                                                        </span>
                                                    )}
                                                    <span>{formatDateTimeIst(req.created_at)}</span>
                                                </div>

                                                {isLocked && req.status === 'pending' && (
                                                    <p className="text-xs" style={{ color: 'var(--store-warning)' }}>
                                                        {SHIFT_LOCK_MESSAGE}
                                                    </p>
                                                )}
                                                {overrideRestricted && req.status === 'pending' && (
                                                    <p className="text-xs" style={{ color: 'var(--store-warning)' }}>
                                                        Administrator approval is required for re-entry overrides.
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 items-center gap-2 sm:pl-4">
                                            {req.status === 'pending' ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={Boolean(processingId)}
                                                        aria-label={`Decline request from ${req.requestor?.full_name || 'staff'}`}
                                                        onClick={() => void handleAction(req, 'declined')}
                                                        className="admin-btn-secondary flex-1 sm:flex-none"
                                                    >
                                                        <X size={15} aria-hidden />
                                                        Decline
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={Boolean(processingId) || isLocked || overrideRestricted}
                                                        title={isLocked ? SHIFT_LOCK_MESSAGE : overrideRestricted ? 'Administrator approval is required for re-entry overrides.' : undefined}
                                                        aria-label={`Approve request from ${req.requestor?.full_name || 'staff'}`}
                                                        onClick={() => void handleAction(req, 'approved')}
                                                        className="admin-btn-primary flex-1 sm:flex-none disabled:opacity-50"
                                                    >
                                                        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Check size={15} aria-hidden />}
                                                        Approve
                                                    </button>
                                                </>
                                            ) : (
                                                <span className={`admin-status-chip capitalize ${statusChipClass(req.status)}`}>
                                                    {req.status}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
}
