'use client';

import { useEffect, useState } from 'react';
import { Bell, Loader2, Pencil, RefreshCw, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
    NotificationAdminData,
    NotificationReply,
    ProviderState,
    ReminderSettings,
    ReminderTiming,
} from '@/lib/notifications/types';
import { defaultReminderTiming } from '@/lib/notifications/types';
import './notifications.css';

const timingGroups: Array<{
    title: string;
    fields: Array<{ key: Exclude<keyof ReminderTiming, 'enabled'>; label: string; min: number; max: number }>;
}> = [
    {
        title: 'Shift start & clock-in',
        fields: [
            { key: 'upcoming_minutes', label: 'Upcoming shift (min before)', min: 0, max: 120 },
            { key: 'missed_in_minutes', label: 'Clock-in reminder (min after start)', min: 0, max: 120 },
            { key: 'late_minutes', label: 'Manager review (min after start)', min: 1, max: 240 },
        ],
    },
    {
        title: 'Shift end & clock-out',
        fields: [
            { key: 'ending_minutes', label: 'Shift finish (min before)', min: 0, max: 120 },
            { key: 'missed_out_minutes', label: 'Clock-out reminder (min after finish)', min: 0, max: 240 },
            { key: 'unresolved_minutes', label: 'Unresolved review (min after finish)', min: 1, max: 1440 },
        ],
    },
    {
        title: 'Throttling & expiry',
        fields: [
            { key: 'cooldown_minutes', label: 'Cooldown between reminders (min)', min: 0, max: 120 },
            { key: 'delivery_window_minutes', label: 'Delivery validity window (min)', min: 5, max: 120 },
        ],
    },
];

export default function AttendanceReminderManagement({
    initial,
    providers,
}: {
    initial: NotificationReply<NotificationAdminData>;
    providers: ProviderState;
}) {
    const [data, setData] = useState(initial.success ? initial.data : null);
    const [error, setError] = useState(initial.success ? null : initial.error);
    const [selected, setSelected] = useState<string | null>(null);
    const [original, setOriginal] = useState<ReminderSettings | null>(null);
    const [draft, setDraft] = useState<ReminderTiming>(defaultReminderTiming);
    const [busy, setBusy] = useState(false);

    const refresh = async () => {
        try {
            const response = await fetch('/api/admin/attendance-notifications', { cache: 'no-store' });
            const result = (await response.json()) as NotificationReply<NotificationAdminData>;
            if (result.success) {
                setData(result.data);
                setError(null);
            } else {
                setError(result.error);
            }
        } catch {
            setError('Could not refresh branch reminder status.');
        }
    };

    useEffect(() => {
        const timer = setInterval(() => {
            if (!document.hidden && !selected && !busy) void refresh();
        }, 30_000);
        return () => clearInterval(timer);
    }, [selected, busy]);

    const save = async () => {
        if (busy || !selected) return;
        setBusy(true);
        setError(null);
        try {
            const response = await fetch('/api/admin/attendance-notifications', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'save',
                    storeId: selected,
                    expectedUpdatedAt: original?.updated_at || null,
                    settings: draft,
                }),
            });
            const result = (await response.json()) as NotificationReply<NotificationAdminData>;
            if (!result.success) {
                setError(result.error);
                return;
            }
            setData(result.data);
            setSelected(null);
            toast.success('Branch reminder settings saved.');
        } catch {
            setError('The change could not be confirmed. Refresh branch settings before retrying.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="admin-surface-card p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] text-[var(--store-secondary)] max-w-2xl">
                    The scheduled worker generates reminders independently of the app. Push delivery also depends on device permission and connectivity.
                </p>
                <div className="flex flex-wrap gap-1.5">
                    <span className={`admin-status-chip ${providers.fcm ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                        Android FCM: {providers.fcm ? 'Configured' : 'Not configured'}
                    </span>
                    <span className={`admin-status-chip ${providers.worker ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                        Worker: {providers.worker ? 'Configured' : 'Not configured'}
                    </span>
                </div>
            </div>

            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700">
                    <p>{error}</p>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                            setSelected(null);
                            void refresh();
                        }}
                        className="admin-btn-secondary"
                    >
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>{selected ? 'Discard & refresh' : 'Refresh'}</span>
                    </button>
                </div>
            )}

            {!data?.stores.length && (
                <section className="admin-surface-card px-6 py-12 text-center">
                    <Bell size={22} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                    <p className="text-[14px] font-medium text-[var(--store-ink)]">No branch reminder settings available</p>
                    <p className="text-[13px] text-[var(--store-muted)] mt-1">Configure a branch first to customize reminder timing.</p>
                </section>
            )}

            {data?.stores.map(store => {
                const isEditing = selected === store.id;
                const enabled = Boolean(store.settings?.enabled);
                return (
                    <section key={store.id} className="admin-surface-card">
                        <div className="admin-surface-head">
                            <div className="flex items-start gap-3 min-w-0">
                                <Settings2 size={18} className="text-[var(--store-accent-ink)] shrink-0 mt-0.5" aria-hidden="true" />
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="text-[15.5px] font-semibold text-[var(--store-ink)] truncate">
                                            {store.name || 'Branch'}
                                        </h2>
                                        <span className={`admin-status-chip ${enabled ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                            {enabled ? 'Enabled' : 'Paused'}
                                        </span>
                                    </div>
                                    <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                        Last planning run:{' '}
                                        {store.settings?.last_planned_at
                                            ? new Date(store.settings.last_planned_at).toLocaleString('en-IN', {
                                                timeZone: 'Asia/Kolkata',
                                                dateStyle: 'medium',
                                                timeStyle: 'short',
                                            })
                                            : 'not recorded yet'}
                                    </p>
                                </div>
                            </div>
                            {!isEditing && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        setOriginal(store.settings);
                                        setDraft(store.settings || { ...defaultReminderTiming });
                                        setSelected(store.id);
                                    }}
                                    className="admin-btn-secondary"
                                >
                                    <Pencil size={14} aria-hidden="true" />
                                    <span>Edit timing</span>
                                </button>
                            )}
                        </div>

                        <div className="grid grid-cols-3 divide-x divide-[var(--store-border)] border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                            <div className="px-4 py-3">
                                <p className="text-[11.5px] text-[var(--store-muted)]">Scheduled</p>
                                <p className="text-[20px] font-semibold text-[var(--store-ink)] mt-0.5">{store.pending}</p>
                            </div>
                            <div className="px-4 py-3">
                                <p className="text-[11.5px] text-[var(--store-muted)]">Accepted</p>
                                <p className="text-[20px] font-semibold text-[var(--store-ink)] mt-0.5">{store.sent}</p>
                            </div>
                            <div className="px-4 py-3">
                                <p className="text-[11.5px] text-[var(--store-muted)]">Issues</p>
                                <p className={`text-[20px] font-semibold mt-0.5 ${store.blocked > 0 ? 'text-[var(--store-negative)]' : 'text-[var(--store-ink)]'}`}>
                                    {store.blocked}
                                </p>
                            </div>
                        </div>

                        {isEditing && (
                            <form
                                className="p-5 space-y-5"
                                onSubmit={event => {
                                    event.preventDefault();
                                    void save();
                                }}
                            >
                                <label className="flex items-center justify-between gap-4 rounded-lg border border-[var(--store-border)] bg-[var(--store-canvas)] px-4 py-3 cursor-pointer">
                                    <div>
                                        <span className="block text-[13.5px] font-medium text-[var(--store-ink)]">
                                            Enable scheduled reminders for this branch
                                        </span>
                                        <span className="block text-[12px] text-[var(--store-muted)] mt-0.5">
                                            Reminder timing only. Attendance and payroll rules stay unchanged.
                                        </span>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={draft.enabled}
                                        onChange={e => setDraft(v => ({ ...v, enabled: e.target.checked }))}
                                        className="w-5 h-5 accent-[var(--store-accent)] shrink-0"
                                    />
                                </label>

                                <div className="space-y-5">
                                    {timingGroups.map(group => (
                                        <fieldset key={group.title} className="space-y-2.5">
                                            <legend className="text-[12.5px] font-semibold text-[var(--store-ink)]">{group.title}</legend>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                {group.fields.map(field => (
                                                    <div key={field.key}>
                                                        <label
                                                            htmlFor={`rem-${store.id}-${field.key}`}
                                                            className="block text-[12px] text-[var(--store-secondary)] mb-1"
                                                        >
                                                            {field.label}
                                                        </label>
                                                        <input
                                                            id={`rem-${store.id}-${field.key}`}
                                                            type="number"
                                                            required
                                                            min={field.min}
                                                            max={field.max}
                                                            value={draft[field.key]}
                                                            onChange={e => setDraft(v => ({ ...v, [field.key]: Number(e.target.value) }))}
                                                            className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </fieldset>
                                    ))}
                                </div>

                                <div className="flex justify-end gap-2 pt-3 border-t border-[var(--store-border)]">
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => setSelected(null)}
                                        className="admin-btn-secondary"
                                    >
                                        Cancel
                                    </button>
                                    <button type="submit" disabled={busy} className="admin-btn-primary disabled:opacity-60">
                                        {busy && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                                        <span>{busy ? 'Saving…' : 'Save branch settings'}</span>
                                    </button>
                                </div>
                            </form>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
