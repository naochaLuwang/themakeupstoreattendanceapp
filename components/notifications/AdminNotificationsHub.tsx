'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
    Bell,
    ChevronDown,
    Loader2,
    Pencil,
    RefreshCw,
    Send,
    Settings2,
    Smartphone,
    Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    nativePushConfiguration,
    openNativeNotificationSettings,
    postNotification,
} from '@/lib/notifications/client';
import { enableEmployeePush } from '@/lib/notifications/employee-push';
import {
    getOperationsNotificationPreference,
    getOperationsQueueStatus,
    saveOperationsNotificationPreference,
    sendAdminTestPush,
} from '@/app/actions/store-ops/notifications';
import type {
    AttendanceAlertMode,
    NotificationAdminData,
    NotificationCommand,
    NotificationReply,
    NotificationUserData,
    OperationsNotificationPreference,
    OperationsQueueStatus,
    ProviderState,
    ReminderSettings,
    ReminderTiming,
} from '@/lib/notifications/types';
import { defaultPreferences, defaultReminderTiming } from '@/lib/notifications/types';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import BiometricLockSettingsCard from '@/components/native/BiometricLockSettingsCard';
import NotificationPanel from '@/components/store-ops/notifications/NotificationPanel';
import './notifications.css';

type PrefsReply = NotificationReply<NotificationUserData> & { providers?: ProviderState };

const toTimeInput = (value: number | null) =>
    value === null ? '' : `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

const toMinutes = (value: string) =>
    value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null;

const timingFields: Array<{ key: Exclude<keyof ReminderTiming, 'enabled'>; label: string; min: number; max: number }> = [
    { key: 'upcoming_minutes', label: 'Upcoming shift (min before)', min: 0, max: 120 },
    { key: 'missed_in_minutes', label: 'Clock-in reminder (min after start)', min: 0, max: 120 },
    { key: 'late_minutes', label: 'Late review (min after start)', min: 1, max: 240 },
    { key: 'ending_minutes', label: 'Shift ending (min before)', min: 0, max: 120 },
    { key: 'missed_out_minutes', label: 'Clock-out reminder (min after finish)', min: 0, max: 240 },
    { key: 'unresolved_minutes', label: 'Unresolved shift (min after finish)', min: 1, max: 1440 },
    { key: 'cooldown_minutes', label: 'Wait between reminders (min)', min: 0, max: 120 },
    { key: 'delivery_window_minutes', label: 'Reminder expires after (min)', min: 5, max: 120 },
];

export default function AdminNotificationsHub({
    userId,
    initialAdmin,
    providers,
}: {
    userId: string;
    initialAdmin: NotificationReply<NotificationAdminData>;
    providers: ProviderState;
}) {
    // Personal notification state (unified across both backend preference tables)
    const [userData, setUserData] = useState<NotificationUserData | null>(null);
    const [remPrefs, setRemPrefs] = useState<ReminderPreferencesState>(defaultPreferences);
    const [opsPrefs, setOpsPrefs] = useState<OperationsNotificationPreference>({
        enabled: true,
        push_enabled: false,
        attendance_mode: 'all',
        quiet_start: null,
        quiet_end: null,
    });
    const [quietStart, setQuietStart] = useState<number | null>(null);
    const [quietEnd, setQuietEnd] = useState<number | null>(null);

    // Native device state
    const [native, setNative] = useState(false);
    const [nativeReady, setNativeReady] = useState(false);
    const [osEnabled, setOsEnabled] = useState(true);
    const [liveProviders, setLiveProviders] = useState<ProviderState>(providers);

    // Branch reminder rules state
    const [branchData, setBranchData] = useState<NotificationAdminData | null>(initialAdmin.success ? initialAdmin.data : null);
    const [branchError, setBranchError] = useState<string | null>(initialAdmin.success ? null : initialAdmin.error);
    const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
    const [originalStoreSettings, setOriginalStoreSettings] = useState<ReminderSettings | null>(null);
    const [storeDraft, setStoreDraft] = useState<ReminderTiming>(defaultReminderTiming);

    // Queue diagnostics
    const [queue, setQueue] = useState<OperationsQueueStatus | null>(null);
    const [queueError, setQueueError] = useState<string | null>(null);

    // UI flags
    const [loading, setLoading] = useState(true);
    const [savingPrefs, setSavingPrefs] = useState(false);
    const [savingBranch, setSavingBranch] = useState(false);
    const [deviceBusy, setDeviceBusy] = useState(false);
    const [testing, setTesting] = useState(false);
    const [refreshingQueue, setRefreshingQueue] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const loadVersion = useRef(0);

    const refreshQueue = useCallback(async () => {
        setRefreshingQueue(true);
        try {
            const result = await getOperationsQueueStatus();
            if (!result.success) throw new Error(result.error);
            setQueue(result.data);
            setQueueError(null);
        } catch (cause: unknown) {
            setQueueError(cause instanceof Error ? cause.message : 'Delivery status could not be loaded.');
        } finally {
            setRefreshingQueue(false);
        }
    }, []);

    const loadAll = useCallback(async () => {
        const version = ++loadVersion.current;
        setLoading(true);
        setError(null);
        try {
            const [prefsRes, opsRes] = await Promise.all([
                fetch('/api/notifications', { cache: 'no-store' }).then(r => r.json() as Promise<PrefsReply>),
                getOperationsNotificationPreference(userId),
            ]);
            if (version !== loadVersion.current) return;
            if (!prefsRes.success) throw new Error(prefsRes.error);
            if (prefsRes.data.userId !== userId) throw new Error('Your account changed. Refresh this page.');

            setUserData(prefsRes.data);
            setRemPrefs(prefsRes.data.preferences);
            if (prefsRes.providers) setLiveProviders(prefsRes.providers);

            if (opsRes.success) {
                setOpsPrefs(opsRes.data);
                setQuietStart(opsRes.data.quiet_start ?? prefsRes.data.preferences.quiet_start);
                setQuietEnd(opsRes.data.quiet_end ?? prefsRes.data.preferences.quiet_end);
            } else {
                setQuietStart(prefsRes.data.preferences.quiet_start);
                setQuietEnd(prefsRes.data.preferences.quiet_end);
            }

            const isNative = Capacitor.isNativePlatform();
            setNative(isNative);
            if (isNative) {
                const config = await nativePushConfiguration();
                if (version === loadVersion.current) {
                    setNativeReady(config.configured);
                    setOsEnabled(config.notificationsEnabled);
                }
            }
        } catch (cause: unknown) {
            if (version === loadVersion.current) {
                setError(cause instanceof Error ? cause.message : 'Could not load notification settings.');
            }
        } finally {
            if (version === loadVersion.current) setLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        void loadAll();
        void refreshQueue();
        return () => {
            loadVersion.current += 1;
        };
    }, [loadAll, refreshQueue]);

    const handleSaveAlerts = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (savingPrefs || !userData) return;
        setError(null);
        setNotice(null);

        // Validate single shared quiet-hours pair once.
        if ((quietStart === null) !== (quietEnd === null)) {
            setError('Set both From and Until times for quiet hours, or clear both.');
            return;
        }
        if (quietStart !== null && quietEnd !== null && quietStart === quietEnd) {
            setError('Quiet hours From and Until times must be different.');
            return;
        }

        setSavingPrefs(true);
        try {
            const [opsResult, remResult] = await Promise.all([
                saveOperationsNotificationPreference(opsPrefs.enabled, opsPrefs.push_enabled, userId, {
                    attendance_mode: opsPrefs.attendance_mode,
                    quiet_start: quietStart,
                    quiet_end: quietEnd,
                }),
                postNotification(
                    {
                        action: 'preferences',
                        ...remPrefs,
                        quiet_start: quietStart,
                        quiet_end: quietEnd,
                    },
                    userId
                ),
            ]);

            if (!opsResult.success) throw new Error(opsResult.error);
            if (!remResult.success) throw new Error(remResult.error);

            setUserData(remResult.data);
            setRemPrefs(remResult.data.preferences);
            setOpsPrefs(prev => ({ ...prev, quiet_start: quietStart, quiet_end: quietEnd }));
            const warningText = 'warning' in opsResult && typeof opsResult.warning === 'string' ? opsResult.warning : null;
            if (warningText) {
                setNotice(warningText);
                toast.warning(warningText);
            } else {
                setNotice('Notification settings saved.');
                toast.success('Notification settings saved.');
            }
        } catch (cause: unknown) {
            const msg = cause instanceof Error ? cause.message : 'Could not save notification settings.';
            setError(msg);
            toast.error(msg);
        } finally {
            setSavingPrefs(false);
        }
    };

    const runDeviceCommand = async (command: NotificationCommand, successMessage: string) => {
        if (deviceBusy || !userData) return;
        setDeviceBusy(true);
        setError(null);
        setNotice(null);
        try {
            const result = await postNotification(command, userId);
            if (!result.success) throw new Error(result.error);
            setUserData(result.data);
            setNotice(successMessage);
            toast.success(successMessage);
            void refreshQueue();
        } catch (cause: unknown) {
            setError(cause instanceof Error ? cause.message : 'Could not update device.');
        } finally {
            setDeviceBusy(false);
        }
    };

    const handleEnableDevice = async () => {
        if (deviceBusy || !userData) return;
        setDeviceBusy(true);
        setError(null);
        setNotice(null);
        try {
            const result = await enableEmployeePush(userId);
            const config = await nativePushConfiguration();
            setOsEnabled(config.notificationsEnabled);
            setUserData(result.data);
            if (result.operationsEnabled) {
                setOpsPrefs(prev => ({ ...prev, enabled: true, push_enabled: true }));
                const msg = 'Push alerts turned on for this phone.';
                setNotice(msg);
                toast.success(msg);
            } else {
                setNotice('Phone registered. Turn on “Phone push alerts” above and press Save settings.');
            }
            void refreshQueue();
        } catch (cause: unknown) {
            setError(cause instanceof Error ? cause.message : 'Could not enable push on this phone.');
        } finally {
            setDeviceBusy(false);
        }
    };

    const handleSendTest = async () => {
        if (testing || deviceBusy || !userData) return;
        setTesting(true);
        setError(null);
        setNotice(null);
        try {
            const result = await sendAdminTestPush(userId);
            if (!result.success) throw new Error(result.error);
            const { sent, retry, failed, suppressed } = result.data;
            if (sent > 0) {
                const msg = `Test alert sent to ${sent} device${sent === 1 ? '' : 's'}.`;
                setNotice(msg);
                toast.success(msg);
            } else if (retry > 0) {
                setError('Test alert is queued for retry. Open “Recent alerts & delivery status” below for details.');
            } else if (suppressed > 0 || failed > 0) {
                setError('Test alert could not be delivered. Check if quiet hours are active or if the phone token expired.');
            } else {
                setNotice('Test alert queued.');
            }
            void refreshQueue();
        } catch (cause: unknown) {
            setError(cause instanceof Error ? cause.message : 'Test alert failed.');
        } finally {
            setTesting(false);
        }
    };

    const refreshBranches = async () => {
        try {
            const response = await fetch('/api/admin/attendance-notifications', { cache: 'no-store' });
            const result = (await response.json()) as NotificationReply<NotificationAdminData>;
            if (result.success) {
                setBranchData(result.data);
                setBranchError(null);
            } else {
                setBranchError(result.error);
            }
        } catch {
            setBranchError('Could not refresh branch reminder timing.');
        }
    };

    const saveBranchRules = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (savingBranch || !editingStoreId) return;
        setSavingBranch(true);
        setBranchError(null);
        try {
            const response = await fetch('/api/admin/attendance-notifications', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'save',
                    storeId: editingStoreId,
                    expectedUpdatedAt: originalStoreSettings?.updated_at || null,
                    settings: storeDraft,
                }),
            });
            const result = (await response.json()) as NotificationReply<NotificationAdminData>;
            if (!result.success) {
                setBranchError(result.error);
                return;
            }
            setBranchData(result.data);
            setEditingStoreId(null);
            toast.success('Branch reminder timing saved.');
        } catch {
            setBranchError('Could not confirm the change. Refresh and try again.');
        } finally {
            setSavingBranch(false);
        }
    };

    const fcmDevices = userData?.devices.filter(device => device.provider === 'fcm') ?? [];
    const activeDevices = fcmDevices.filter(device => device.enabled && !device.revoked_at);
    const currentDevice = userData?.devices.find(device => device.id === userData.currentDeviceId);
    const nativeConfigured = native && nativeReady && liveProviders.fcm;
    const enabledBranches = branchData?.stores.filter(s => s.settings?.enabled).length ?? 0;

    return (
        <div className="space-y-6 max-w-3xl">
            <AdminPageHeader
                title="Notifications"
                description="Choose which alerts you receive and manage your phone"
                actions={
                    activeDevices.length > 0 ? (
                        <button
                            type="button"
                            onClick={() => void handleSendTest()}
                            disabled={testing || deviceBusy}
                            className="admin-btn-secondary disabled:opacity-60"
                        >
                            {testing
                                ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                                : <Send size={14} aria-hidden="true" />}
                            <span>{testing ? 'Sending…' : 'Send test push'}</span>
                        </button>
                    ) : undefined
                }
            />

            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700">
                    <span>{error}</span>
                    <button type="button" onClick={() => void loadAll()} className="admin-btn-secondary">
                        Retry
                    </button>
                </div>
            )}

            {notice && (
                <p role="status" className="rounded-lg border border-[var(--store-positive-soft)] bg-[var(--store-positive-soft)] px-4 py-2.5 text-[13px] text-[var(--store-positive)]">
                    {notice}
                </p>
            )}

            {loading && !userData ? (
                <div className="admin-surface-card p-10 flex items-center justify-center gap-2 text-[13px] text-[var(--store-muted)]" role="status">
                    <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" />
                    <span>Loading settings…</span>
                </div>
            ) : (
                <>
                    {/* 1. SINGLE SIMPLE SETTINGS CARD */}
                    <section aria-labelledby="your-alerts-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <div className="flex items-center gap-2.5">
                                <Bell size={17} className="text-[var(--store-accent-ink)]" aria-hidden="true" />
                                <h2 id="your-alerts-heading" className="admin-section-title">Your alerts</h2>
                            </div>
                        </div>

                        <form onSubmit={handleSaveAlerts} className="p-5 space-y-5">
                            <div className="space-y-1 divide-y divide-[var(--store-border)]">
                                {/* Check-in / Check-out mode */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0">
                                    <div>
                                        <label htmlFor="notif-attendance-mode" className="text-[13.5px] font-medium text-[var(--store-ink)]">
                                            Check-in &amp; check-out alerts
                                        </label>
                                        <p className="text-[12px] text-[var(--store-muted)]">
                                            Alert when employees start or end shifts
                                        </p>
                                    </div>
                                    <select
                                        id="notif-attendance-mode"
                                        disabled={savingPrefs}
                                        value={opsPrefs.attendance_mode}
                                        onChange={e =>
                                            setOpsPrefs(prev => ({
                                                ...prev,
                                                attendance_mode: e.target.value as AttendanceAlertMode,
                                            }))
                                        }
                                        className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13px] text-[var(--store-ink)] sm:w-[210px]"
                                    >
                                        <option value="all">Every check-in &amp; out</option>
                                        <option value="exceptions">Late / unusual only</option>
                                        <option value="off">Off</option>
                                    </select>
                                </div>

                                {/* Late & missed shifts */}
                                <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
                                    <div>
                                        <span className="block text-[13.5px] font-medium text-[var(--store-ink)]">
                                            Late &amp; missed shift alerts
                                        </span>
                                        <span className="block text-[12px] text-[var(--store-muted)]">
                                            Scheduled alerts for late arrivals and unclosed shifts
                                        </span>
                                    </div>
                                    <input
                                        type="checkbox"
                                        disabled={savingPrefs}
                                        checked={remPrefs.enabled && remPrefs.manager_alerts}
                                        onChange={e =>
                                            setRemPrefs(prev => ({
                                                ...prev,
                                                enabled: e.target.checked,
                                                manager_alerts: e.target.checked,
                                            }))
                                        }
                                        className="w-5 h-5 accent-[var(--store-accent)] shrink-0"
                                    />
                                </label>

                                {/* Store updates */}
                                <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
                                    <div>
                                        <span className="block text-[13.5px] font-medium text-[var(--store-ink)]">
                                            Store updates &amp; tasks
                                        </span>
                                        <span className="block text-[12px] text-[var(--store-muted)]">
                                            Damage reports, incidents, checklists, and tasks
                                        </span>
                                    </div>
                                    <input
                                        type="checkbox"
                                        disabled={savingPrefs}
                                        checked={opsPrefs.enabled}
                                        onChange={e => setOpsPrefs(prev => ({ ...prev, enabled: e.target.checked }))}
                                        className="w-5 h-5 accent-[var(--store-accent)] shrink-0"
                                    />
                                </label>

                                {/* Phone push toggle */}
                                <label className="flex items-center justify-between gap-4 py-3 last:pb-0 cursor-pointer">
                                    <div>
                                        <span className="block text-[13.5px] font-medium text-[var(--store-ink)]">
                                            Send push to my phone
                                        </span>
                                        <span className="block text-[12px] text-[var(--store-muted)]">
                                            Pop-up alerts when the app is closed
                                        </span>
                                    </div>
                                    <input
                                        type="checkbox"
                                        disabled={savingPrefs || !opsPrefs.enabled}
                                        checked={opsPrefs.push_enabled}
                                        onChange={e => setOpsPrefs(prev => ({ ...prev, push_enabled: e.target.checked }))}
                                        className="w-5 h-5 accent-[var(--store-accent)] shrink-0"
                                    />
                                </label>
                            </div>

                            {/* Single Unified Quiet Hours */}
                            <div className="pt-4 border-t border-[var(--store-border)] space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <p className="text-[13px] font-medium text-[var(--store-ink)]">
                                            Quiet hours <span className="font-normal text-[var(--store-muted)]">(optional · IST)</span>
                                        </p>
                                        <p className="text-[12px] text-[var(--store-muted)]">Pause phone push during these hours. In-app alerts still record.</p>
                                    </div>
                                    {(quietStart !== null || quietEnd !== null) && (
                                        <button
                                            type="button"
                                            disabled={savingPrefs}
                                            onClick={() => {
                                                setQuietStart(null);
                                                setQuietEnd(null);
                                            }}
                                            className="text-[12.5px] font-medium text-[var(--store-accent-ink)] hover:underline"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-3 max-w-sm">
                                    <div>
                                        <label htmlFor="quiet-from" className="block text-[12px] text-[var(--store-secondary)] mb-1">From</label>
                                        <input
                                            id="quiet-from"
                                            type="time"
                                            disabled={savingPrefs}
                                            value={toTimeInput(quietStart)}
                                            onChange={e => setQuietStart(toMinutes(e.target.value))}
                                            className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="quiet-until" className="block text-[12px] text-[var(--store-secondary)] mb-1">Until</label>
                                        <input
                                            id="quiet-until"
                                            type="time"
                                            disabled={savingPrefs}
                                            value={toTimeInput(quietEnd)}
                                            onChange={e => setQuietEnd(toMinutes(e.target.value))}
                                            className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end pt-3 border-t border-[var(--store-border)]">
                                <button type="submit" disabled={savingPrefs} className="admin-btn-primary disabled:opacity-60">
                                    {savingPrefs && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                                    <span>{savingPrefs ? 'Saving…' : 'Save settings'}</span>
                                </button>
                            </div>
                        </form>
                    </section>

                    {/* 2. YOUR PHONE */}
                    <section aria-labelledby="your-phone-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <div className="flex items-center gap-2.5">
                                <Smartphone size={17} className="text-[var(--store-accent-ink)]" aria-hidden="true" />
                                <h2 id="your-phone-heading" className="admin-section-title">Your phone</h2>
                            </div>
                            <span className={`admin-status-chip ${activeDevices.length > 0 ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                {activeDevices.length > 0 ? `${activeDevices.length} connected` : 'No phone connected'}
                            </span>
                        </div>

                        <div className="p-5 space-y-4">
                            {native ? (
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <p className="text-[13px] text-[var(--store-secondary)]">
                                        {!nativeConfigured
                                            ? 'Android push is not configured in this build yet.'
                                            : currentDevice?.enabled
                                                ? 'This phone is set up to receive push alerts.'
                                                : 'Turn on push alerts for this phone.'}
                                    </p>
                                    {nativeConfigured && (
                                        <button
                                            type="button"
                                            disabled={deviceBusy}
                                            className={currentDevice?.enabled ? 'admin-btn-secondary' : 'admin-btn-primary'}
                                            onClick={() => {
                                                if (currentDevice?.enabled) {
                                                    void runDeviceCommand(
                                                        { action: 'revoke', deviceId: currentDevice.id },
                                                        'Push turned off on this phone.'
                                                    );
                                                } else {
                                                    void handleEnableDevice();
                                                }
                                            }}
                                        >
                                            {deviceBusy
                                                ? 'Updating…'
                                                : currentDevice?.enabled
                                                    ? 'Turn off on this phone'
                                                    : 'Enable push on this phone'}
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <p className="text-[13px] text-[var(--store-muted)]">
                                    To receive push alerts on your phone, open the <strong>THE MAKEUP STORE HRM</strong> Android app, come to this page, and tap <strong>Enable push on this phone</strong>.
                                </p>
                            )}

                            {native && nativeReady && !osEnabled && (
                                <button
                                    type="button"
                                    disabled={deviceBusy}
                                    onClick={() => void openNativeNotificationSettings().catch(() => setError('Open Android app settings to allow notifications.'))}
                                    className="admin-btn-secondary"
                                >
                                    Allow notifications in Android settings
                                </button>
                            )}

                            {activeDevices.length > 0 && (
                                <ul className="divide-y divide-[var(--store-border)] border-t border-[var(--store-border)] -mx-5 px-5">
                                    {activeDevices.map(device => (
                                        <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                            <div>
                                                <p className="text-[13.5px] font-medium text-[var(--store-ink)]">
                                                    {device.name}
                                                    {device.id === userData?.currentDeviceId ? ' · This phone' : ''}
                                                </p>
                                                <p className="text-[12px] text-[var(--store-muted)]">
                                                    Last active {new Date(device.last_seen_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={deviceBusy}
                                                onClick={() => void runDeviceCommand({ action: 'revoke', deviceId: device.id }, 'Phone removed.')}
                                                className="admin-btn-secondary text-[var(--store-negative)]"
                                            >
                                                <Trash2 size={14} aria-hidden="true" />
                                                <span>Remove</span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>

                    {/* 3. BRANCH REMINDER TIMING (COLLAPSIBLE) */}
                    <details className="admin-surface-card group">
                        <summary className="admin-surface-head cursor-pointer list-none">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <Settings2 size={17} className="text-[var(--store-accent-ink)] shrink-0" aria-hidden="true" />
                                <div>
                                    <span className="admin-section-title block">Automatic staff reminders</span>
                                    <span className="text-[12px] text-[var(--store-muted)]">
                                        {branchData?.stores.length
                                            ? `${enabledBranches} of ${branchData.stores.length} branch${branchData.stores.length === 1 ? '' : 'es'} enabled`
                                            : 'Configure per-branch reminder timing'}
                                    </span>
                                </div>
                            </div>
                            <ChevronDown size={17} className="text-[var(--store-muted)] transition-transform group-open:rotate-180 shrink-0" aria-hidden="true" />
                        </summary>

                        <div className="p-5 space-y-4">
                            {branchError && (
                                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                                    <span>{branchError}</span>
                                    <button type="button" onClick={() => void refreshBranches()} className="admin-btn-secondary">
                                        Refresh
                                    </button>
                                </div>
                            )}

                            {!branchData?.stores.length ? (
                                <p className="text-[13px] text-[var(--store-muted)]">No branches available yet.</p>
                            ) : (
                                branchData.stores.map(store => {
                                    const isEditing = editingStoreId === store.id;
                                    const enabled = Boolean(store.settings?.enabled);
                                    return (
                                        <div key={store.id} className="rounded-lg border border-[var(--store-border)] overflow-hidden">
                                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[var(--store-canvas)]">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className="text-[13.5px] font-medium text-[var(--store-ink)]">{store.name || 'Branch'}</p>
                                                        <span className={`admin-status-chip ${enabled ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                                            {enabled ? 'Enabled' : 'Paused'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                                        {store.pending} scheduled · {store.sent} sent · {store.blocked} issues
                                                    </p>
                                                </div>
                                                {!isEditing && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setOriginalStoreSettings(store.settings);
                                                            setStoreDraft(store.settings || { ...defaultReminderTiming });
                                                            setEditingStoreId(store.id);
                                                        }}
                                                        className="admin-btn-secondary"
                                                    >
                                                        <Pencil size={14} aria-hidden="true" />
                                                        <span>Edit</span>
                                                    </button>
                                                )}
                                            </div>

                                            {isEditing && (
                                                <form onSubmit={saveBranchRules} className="p-4 space-y-4 border-t border-[var(--store-border)]">
                                                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                                                        <span className="text-[13px] font-medium text-[var(--store-ink)]">Enable automatic reminders for this branch</span>
                                                        <input
                                                            type="checkbox"
                                                            checked={storeDraft.enabled}
                                                            onChange={e => setStoreDraft(prev => ({ ...prev, enabled: e.target.checked }))}
                                                            className="w-5 h-5 accent-[var(--store-accent)]"
                                                        />
                                                    </label>
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        {timingFields.map(field => (
                                                            <div key={field.key}>
                                                                <label
                                                                    htmlFor={`simple-rem-${store.id}-${field.key}`}
                                                                    className="block text-[12px] text-[var(--store-secondary)] mb-1"
                                                                >
                                                                    {field.label}
                                                                </label>
                                                                <input
                                                                    id={`simple-rem-${store.id}-${field.key}`}
                                                                    type="number"
                                                                    required
                                                                    min={field.min}
                                                                    max={field.max}
                                                                    value={storeDraft[field.key]}
                                                                    onChange={e => setStoreDraft(prev => ({ ...prev, [field.key]: Number(e.target.value) }))}
                                                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13px] text-[var(--store-ink)]"
                                                                />
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                                                        <button
                                                            type="button"
                                                            disabled={savingBranch}
                                                            onClick={() => setEditingStoreId(null)}
                                                            className="admin-btn-secondary"
                                                        >
                                                            Cancel
                                                        </button>
                                                        <button type="submit" disabled={savingBranch} className="admin-btn-primary">
                                                            {savingBranch ? 'Saving…' : 'Save timing'}
                                                        </button>
                                                    </div>
                                                </form>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </details>

                    {/* 4. RECENT ALERTS & DELIVERY STATUS (COLLAPSIBLE) */}
                    <details className="admin-surface-card group">
                        <summary className="admin-surface-head cursor-pointer list-none">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <RefreshCw size={16} className="text-[var(--store-accent-ink)] shrink-0" aria-hidden="true" />
                                <div>
                                    <span className="admin-section-title block">Recent alerts &amp; delivery status</span>
                                    <span className="text-[12px] text-[var(--store-muted)]">
                                        {queue
                                            ? `${queue.sent} delivered · ${queue.pending} waiting · ${queue.failed} issues`
                                            : 'Check delivery status and alert history'}
                                    </span>
                                </div>
                            </div>
                            <ChevronDown size={17} className="text-[var(--store-muted)] transition-transform group-open:rotate-180 shrink-0" aria-hidden="true" />
                        </summary>

                        <div className="p-5 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-1.5">
                                    <span className={`admin-status-chip ${liveProviders.fcm ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                        Push service: {liveProviders.fcm ? 'Ready' : 'Not configured'}
                                    </span>
                                    <span className={`admin-status-chip ${liveProviders.worker ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                        Scheduler: {liveProviders.worker ? 'Ready' : 'Not configured'}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    disabled={refreshingQueue}
                                    onClick={() => void refreshQueue()}
                                    className="admin-btn-secondary"
                                >
                                    <RefreshCw size={14} className={refreshingQueue ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" />
                                    <span>Refresh</span>
                                </button>
                            </div>

                            {queueError && (
                                <p role="alert" className="text-[13px] text-[var(--store-negative)]">{queueError}</p>
                            )}
                            {queue?.lastError && (
                                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">
                                    Latest issue: {queue.lastError}
                                </div>
                            )}

                            <NotificationPanel
                                key={userId}
                                userId={userId}
                                embedded
                                settingsHref="/admin/attendance-notifications"
                            />
                        </div>
                    </details>

                    <BiometricLockSettingsCard userId={userId} displayName="Administrator" />
                </>
            )}
        </div>
    );
}

type ReminderPreferencesState = typeof defaultPreferences;
