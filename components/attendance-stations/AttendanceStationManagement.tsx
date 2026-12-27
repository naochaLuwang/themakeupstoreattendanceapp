'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    Copy,
    ExternalLink,
    Monitor,
    Pencil,
    Plus,
    QrCode,
    RefreshCw,
    ShieldCheck,
    Trash2,
    Unplug,
    Wifi,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    loadAttendanceStations,
    manageAttendanceStation,
    updateBranchSmartScan,
} from '@/app/actions/attendance-stations';
import {
    stationDefaults,
    type AttendanceStation,
    type StationDevice,
    type StationManagementData,
    type StationReply,
    type StationSettings,
} from '@/lib/attendance/stations/types';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

type ConfirmAction =
    | { kind: 'deactivate'; station: AttendanceStation }
    | { kind: 'delete'; station: AttendanceStation }
    | { kind: 'revoke'; station: AttendanceStation; device: StationDevice };

export default function AttendanceStationManagement({ initial }: { initial: StationReply<StationManagementData> }) {
    const [data, setData] = useState(initial.success ? initial.data : null);
    const [error, setError] = useState<string | null>(initial.success ? null : initial.error);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState<AttendanceStation | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [pairStation, setPairStation] = useState<string | null>(null);
    const [code, setCode] = useState('');
    const [deviceName, setDeviceName] = useState('');
    const [draft, setDraft] = useState<StationSettings>({
        ...stationDefaults,
        name: '',
        store_id: initial.success ? initial.data.stores[0]?.id || '' : '',
    });
    const [now, setNow] = useState(() => (initial.success ? Date.parse(initial.data.serverNow) : Date.now()));
    const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

    const offset = useRef(initial.success ? Date.parse(initial.data.serverNow) - Date.now() : 0);
    const mutation = useRef(false);
    const refreshVersion = useRef(0);
    const confirmDialogRef = useRef<HTMLDialogElement>(null);
    const id = useId();

    const refresh = useCallback(async (clearError = false) => {
        const version = ++refreshVersion.current;
        try {
            const result = await loadAttendanceStations();
            if (version !== refreshVersion.current) return;
            if (result.success) {
                offset.current = Date.parse(result.data.serverNow) - Date.now();
                setNow(Date.parse(result.data.serverNow));
                setData(result.data);
                if (clearError) setError(null);
            } else {
                setError(result.error);
            }
        } catch {
            if (version === refreshVersion.current) {
                setError('Station status could not be refreshed. Check your connection.');
            }
        }
    }, []);

    useEffect(() => {
        const timer = window.setInterval(() => {
            setNow(Date.now() + offset.current);
            if (!document.hidden && !mutation.current) void refresh();
        }, 15_000);
        return () => window.clearInterval(timer);
    }, [refresh]);

    useEffect(() => {
        const dialog = confirmDialogRef.current;
        if (!dialog) return;
        if (confirmAction && !dialog.open) dialog.showModal();
        if (!confirmAction && dialog.open) dialog.close();
    }, [confirmAction]);

    const save = async (operation: Parameters<typeof manageAttendanceStation>[0]) => {
        if (mutation.current) return;
        mutation.current = true;
        refreshVersion.current += 1;
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const result = await manageAttendanceStation(operation);
            if (!result.success) {
                const msg =
                    operation.action === 'delete' && /unsupported station action/i.test(result.error)
                        ? 'Deleting stations requires the latest station migration (20261227195700_attendance_station_delete.sql). Apply it in Supabase and try again.'
                        : result.error;
                setError(msg);
                return;
            }
            const msg =
                operation.action === 'pair'
                    ? 'Display authorized. It can run without an administrator signed in.'
                    : operation.action === 'revoke'
                        ? 'Display revoked. Its QR codes are no longer valid.'
                        : operation.action === 'delete'
                            ? 'Station deleted. Its paired displays and QR codes have been removed.'
                            : 'Station saved.';
            setNotice(msg);
            toast.success(msg);
            setShowForm(false);
            setEditing(null);
            setPairStation(null);
            setCode('');
            setDeviceName('');
            await refresh();
        } catch {
            setError('The change could not be confirmed. Refresh station status before retrying.');
        } finally {
            mutation.current = false;
            setBusy(false);
        }
    };

    const edit = (station: AttendanceStation) => {
        setEditing(station);
        setDraft({
            store_id: station.store_id,
            name: station.name,
            refresh_seconds: station.refresh_seconds,
            validity_seconds: station.validity_seconds,
            heartbeat_seconds: station.heartbeat_seconds,
            offline_seconds: station.offline_seconds,
            credential_days: station.credential_days,
        });
        setShowForm(true);
    };

    const setBranchScan = async (store: StationManagementData['stores'][number]) => {
        if (mutation.current) return;
        mutation.current = true;
        refreshVersion.current += 1;
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const result = await updateBranchSmartScan({
                storeId: store.id,
                enabled: !store.smartQrEnabled,
                expectedUpdatedAt: store.policyUpdatedAt ?? null,
            });
            if (!result.success) {
                setError(result.error);
                return;
            }
            const msg = result.data.smart_qr_enabled
                ? 'Smart Scan enabled. Employees can scan an authorized display from Home.'
                : 'Smart Scan disabled. Employees can use manual attendance.';
            setNotice(msg);
            toast.success(msg);
            await refresh();
        } catch {
            setError('The change could not be confirmed. Refresh branch settings before retrying.');
        } finally {
            mutation.current = false;
            setBusy(false);
        }
    };

    const copyDisplayLink = async (stationId: string) => {
        const url = `${window.location.origin}/attendance-station?station=${stationId}`;
        try {
            await navigator.clipboard.writeText(url);
            toast.success('Display link copied.');
        } catch {
            toast.error('Could not copy link. Use Open display instead.');
        }
    };

    const stats = useMemo(() => {
        if (!data) return { activeStations: 0, totalStations: 0, onlineDisplays: 0, authorizedDisplays: 0, awaitingPairing: 0, issuedTotal: 0 };
        const stationMap = new Map(data.stations.map(s => [s.id, s]));
        let onlineDisplays = 0;
        let authorizedDisplays = 0;
        let awaitingPairing = 0;
        for (const device of data.devices) {
            if (device.revoked_at) continue;
            const st = stationMap.get(device.station_id);
            if (!device.approved_at) {
                if (Date.parse(device.pairing_expires_at) > now) awaitingPairing++;
                continue;
            }
            if (Date.parse(device.credential_expires_at) > now) {
                authorizedDisplays++;
                if (st && device.last_seen_at && now - Date.parse(device.last_seen_at) < st.offline_seconds * 1000) {
                    onlineDisplays++;
                }
            }
        }
        return {
            activeStations: data.stations.filter(s => s.active).length,
            totalStations: data.stations.length,
            onlineDisplays,
            authorizedDisplays,
            awaitingPairing,
            issuedTotal: data.stations.reduce((sum, s) => sum + s.issued_count, 0),
        };
    }, [data, now]);

    const stale = Boolean(editing && data?.stations.find(s => s.id === editing.id)?.updated_at !== editing.updated_at);
    const validityGapWarning = draft.validity_seconds <= draft.refresh_seconds;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Attendance stations"
                description="Authorize branch displays, manage Smart Scan, and monitor rotating QR kiosks"
                actions={
                    <>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void refresh(true)}
                            className="admin-btn-secondary"
                        >
                            <RefreshCw size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Refresh</span>
                        </button>
                        <button
                            type="button"
                            disabled={busy || !data?.stores.length}
                            className="admin-btn-primary disabled:opacity-50"
                            onClick={() => {
                                setEditing(null);
                                setDraft({ ...stationDefaults, name: '', store_id: data?.stores[0]?.id || '' });
                                setShowForm(true);
                            }}
                        >
                            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>New station</span>
                        </button>
                    </>
                }
            />

            {/* KPI Summary Strip */}
            <section aria-label="Stations summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Active stations</span>
                        <Monitor size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.activeStations}</p>
                    <p className="admin-kpi-meta">{stats.totalStations} total configured</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Online displays</span>
                        <Wifi size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.onlineDisplays}</p>
                    <p className="admin-kpi-meta">{stats.authorizedDisplays} authorized</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Awaiting pairing</span>
                        <ShieldCheck size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.awaitingPairing}</p>
                    <p className="admin-kpi-meta">{stats.awaitingPairing > 0 ? 'Approve code in person' : 'No pending requests'}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>QR codes issued</span>
                        <QrCode size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.issuedTotal.toLocaleString('en-IN')}</p>
                    <p className="admin-kpi-meta">Across all displays</p>
                </div>
            </section>

            {error && (
                <div role="alert" className="station-admin-error">
                    <p>{error}</p>
                    <button type="button" disabled={busy} onClick={() => void refresh(true)} className="admin-btn-secondary">
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>Refresh</span>
                    </button>
                </div>
            )}

            {notice && (
                <p role="status" className="station-admin-notice">{notice}</p>
            )}

            {/* Create / Edit Station Form */}
            {showForm && (
                <form
                    className="admin-surface-card"
                    onSubmit={event => {
                        event.preventDefault();
                        if (validityGapWarning) return;
                        void save(
                            editing
                                ? { action: 'update', stationId: editing.id, settings: draft, active: editing.active, expectedUpdatedAt: editing.updated_at }
                                : { action: 'create', settings: draft }
                        );
                    }}
                >
                    <div className="admin-surface-head">
                        <h2 className="admin-section-title">{editing ? 'Edit station' : 'New station'}</h2>
                        <button type="button" disabled={busy} onClick={() => setShowForm(false)} className="admin-btn-secondary">
                            Cancel
                        </button>
                    </div>
                    <div className="p-5 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label htmlFor={`${id}-name`} className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Station name
                                </label>
                                <input
                                    id={`${id}-name`}
                                    required
                                    minLength={2}
                                    maxLength={80}
                                    value={draft.name}
                                    onChange={e => setDraft(v => ({ ...v, name: e.target.value }))}
                                    placeholder="e.g. Billing counter"
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                />
                            </div>

                            <div>
                                <label htmlFor={`${id}-branch`} className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Branch
                                </label>
                                <select
                                    id={`${id}-branch`}
                                    required
                                    value={draft.store_id}
                                    onChange={e => setDraft(v => ({ ...v, store_id: e.target.value }))}
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                >
                                    <option value="">Select a branch</option>
                                    {data?.stores.map(store => (
                                        <option value={store.id} key={store.id}>{store.name || 'Unnamed branch'}</option>
                                    ))}
                                </select>
                            </div>

                            {([
                                { key: 'refresh_seconds', label: 'QR refresh (seconds)', min: 15, max: 120 },
                                { key: 'validity_seconds', label: 'QR validity (seconds)', min: 20, max: 180 },
                                { key: 'heartbeat_seconds', label: 'Heartbeat (seconds)', min: 5, max: 60 },
                                { key: 'offline_seconds', label: 'Offline threshold (seconds)', min: 30, max: 600 },
                                { key: 'credential_days', label: 'Display authorization (days)', min: 1, max: 365 },
                            ] as const).map(field => (
                                <div key={field.key}>
                                    <label htmlFor={`${id}-${field.key}`} className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                        {field.label}
                                    </label>
                                    <input
                                        id={`${id}-${field.key}`}
                                        type="number"
                                        min={field.min}
                                        max={field.max}
                                        required
                                        value={draft[field.key]}
                                        onChange={e => setDraft(v => ({ ...v, [field.key]: Number(e.target.value) }))}
                                        className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                    />
                                </div>
                            ))}
                        </div>

                        {validityGapWarning && (
                            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
                                QR validity must be greater than QR refresh so codes never leave a blank gap between refreshes.
                            </p>
                        )}
                        {stale && (
                            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">
                                Station settings changed elsewhere. Cancel and reopen the editor to load the latest values.
                            </p>
                        )}
                        <p className="text-[12px] text-[var(--store-muted)]">
                            Moving a station to another branch revokes every paired display. Shorter validity applies to newly issued codes.
                        </p>
                        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                            <button type="button" disabled={busy} onClick={() => setShowForm(false)} className="admin-btn-secondary">
                                Cancel
                            </button>
                            <button disabled={busy || stale || validityGapWarning} className="admin-btn-primary disabled:opacity-50" type="submit">
                                {busy ? 'Saving…' : 'Save station'}
                            </button>
                        </div>
                    </div>
                </form>
            )}

            {/* Branch Smart Scan Controls */}
            {Boolean(data?.stores.length) && (
                <section className="admin-surface-card" aria-labelledby="branch-smart-scan">
                    <div className="admin-surface-head">
                        <div>
                            <h2 id="branch-smart-scan" className="admin-section-title">Branch Smart Scan</h2>
                            <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                Employees need camera and location access to scan. Manual attendance remains available.
                            </p>
                        </div>
                    </div>
                    <ul className="divide-y divide-[var(--store-border)]">
                        {data?.stores.map(store => (
                            <li key={store.id} className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3.5">
                                <div>
                                    <p className="text-[13.5px] font-medium text-[var(--store-ink)]">{store.name || 'Unnamed branch'}</p>
                                    <div className="mt-1">
                                        <span className={`admin-status-chip ${store.smartQrEnabled ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                            {store.smartQrEnabled ? 'Smart Scan enabled' : 'Smart Scan disabled'}
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className={store.smartQrEnabled ? 'admin-btn-secondary' : 'admin-btn-primary'}
                                    disabled={busy}
                                    aria-label={`${store.smartQrEnabled ? 'Disable' : 'Enable'} Smart Scan for ${store.name || 'this branch'}`}
                                    onClick={() => void setBranchScan(store)}
                                >
                                    {store.smartQrEnabled ? 'Disable Smart Scan' : 'Enable Smart Scan'}
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {/* Stations List */}
            {!data ? null : !data.stores.length ? (
                <div className="admin-surface-card px-6 py-14 text-center">
                    <Monitor size={24} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                    <p className="text-[14px] font-medium text-[var(--store-ink)]">No branches configured</p>
                    <p className="mt-1 text-[13px] text-[var(--store-muted)]">Add your store branches before creating an attendance station.</p>
                </div>
            ) : !data.stations.length ? (
                <div className="admin-surface-card px-6 py-14 text-center">
                    <Monitor size={24} className="mx-auto mb-3 text-[var(--store-accent)]" aria-hidden="true" />
                    <p className="text-[14px] font-medium text-[var(--store-ink)]">No attendance stations yet</p>
                    <p className="mt-1 text-[13px] text-[var(--store-muted)] max-w-md mx-auto">
                        Create a station, open its display link on a store computer or tablet, then approve its pairing code here.
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {data.stations.map(station => {
                        const devices = data.devices.filter(d => d.station_id === station.id);
                        const activeDevices = devices.filter(d => !d.revoked_at);
                        const revokedDevices = devices.filter(d => Boolean(d.revoked_at));
                        const authorized = activeDevices.filter(d => d.approved_at && Date.parse(d.credential_expires_at) > now);
                        const online = authorized.filter(d => d.last_seen_at && now - Date.parse(d.last_seen_at) < station.offline_seconds * 1000);
                        const branchName = data.stores.find(s => s.id === station.store_id)?.name || 'Branch';

                        return (
                            <section key={station.id} className="admin-surface-card" aria-labelledby={`station-${station.id}`}>
                                <div className="admin-surface-head">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 id={`station-${station.id}`} className="text-[16px] font-semibold text-[var(--store-ink)] truncate">
                                                {station.name}
                                            </h2>
                                            <span className={`admin-status-chip ${station.active ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                                                {station.active ? 'Active' : 'Inactive'}
                                            </span>
                                        </div>
                                        <p className="text-[12.5px] text-[var(--store-muted)] mt-0.5">
                                            {branchName} · Refresh {station.refresh_seconds}s / valid {station.validity_seconds}s · {station.issued_count.toLocaleString('en-IN')} codes issued
                                        </p>
                                    </div>
                                    <span className={online.length ? 'admin-live-pill' : 'admin-status-chip admin-status-neutral'}>
                                        {online.length > 0 && <span className="admin-live-dot" aria-hidden="true" />}
                                        {online.length ? `${online.length} online` : 'No displays online'}
                                    </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 px-[18px] py-3 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                                    <a
                                        href={`/attendance-station?station=${station.id}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="admin-btn-secondary"
                                    >
                                        <ExternalLink size={14} aria-hidden="true" />
                                        <span>Open display</span>
                                    </a>
                                    <button
                                        type="button"
                                        onClick={() => void copyDisplayLink(station.id)}
                                        className="admin-btn-secondary"
                                    >
                                        <Copy size={14} aria-hidden="true" />
                                        <span>Copy link</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy || !station.active}
                                        onClick={() => {
                                            setPairStation(station.id);
                                            setCode('');
                                            setDeviceName('');
                                        }}
                                        className="admin-btn-primary disabled:opacity-50"
                                    >
                                        <ShieldCheck size={14} aria-hidden="true" />
                                        <span>Authorize display</span>
                                    </button>
                                    <div className="flex-1" />
                                    <button type="button" disabled={busy} onClick={() => edit(station)} className="admin-btn-secondary">
                                        <Pencil size={14} aria-hidden="true" />
                                        <span>Edit</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                            if (station.active) {
                                                setConfirmAction({ kind: 'deactivate', station });
                                            } else {
                                                const { store_id, name, refresh_seconds, validity_seconds, heartbeat_seconds, offline_seconds, credential_days } = station;
                                                void save({
                                                    action: 'update',
                                                    stationId: station.id,
                                                    active: true,
                                                    expectedUpdatedAt: station.updated_at,
                                                    settings: { store_id, name, refresh_seconds, validity_seconds, heartbeat_seconds, offline_seconds, credential_days },
                                                });
                                            }
                                        }}
                                        className={`admin-btn-secondary ${station.active ? 'text-[var(--store-negative)]' : ''}`}
                                    >
                                        {station.active ? 'Deactivate' : 'Activate'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => setConfirmAction({ kind: 'delete', station })}
                                        aria-label={`Delete ${station.name}`}
                                        title={`Delete ${station.name}`}
                                        className="admin-btn-secondary text-[var(--store-negative)]"
                                    >
                                        <Trash2 size={14} aria-hidden="true" />
                                        <span>Delete</span>
                                    </button>
                                </div>

                                {pairStation === station.id && (
                                    <form
                                        className="m-[18px] p-4 rounded-lg border border-[var(--store-border)] bg-[var(--store-raised)] space-y-3"
                                        onSubmit={e => {
                                            e.preventDefault();
                                            void save({ action: 'pair', stationId: station.id, code, deviceName });
                                        }}
                                    >
                                        <p className="text-[12.5px] text-[var(--store-secondary)]">
                                            Open the display link on the store device, choose <strong>Authorize display</strong>, and verify its code in person before approving.
                                        </p>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label htmlFor={`${id}-${station.id}-code`} className="block text-[12px] font-medium text-[var(--store-secondary)] mb-1">
                                                    Pairing code
                                                </label>
                                                <input
                                                    id={`${id}-${station.id}-code`}
                                                    autoComplete="off"
                                                    autoCapitalize="characters"
                                                    required
                                                    maxLength={9}
                                                    value={code}
                                                    onChange={e => setCode(e.target.value.toUpperCase())}
                                                    placeholder="ABCD EFGH"
                                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)] font-mono"
                                                />
                                            </div>
                                            <div>
                                                <label htmlFor={`${id}-${station.id}-device`} className="block text-[12px] font-medium text-[var(--store-secondary)] mb-1">
                                                    Display name
                                                </label>
                                                <input
                                                    id={`${id}-${station.id}-device`}
                                                    required
                                                    minLength={2}
                                                    maxLength={80}
                                                    value={deviceName}
                                                    onChange={e => setDeviceName(e.target.value)}
                                                    placeholder="e.g. Billing computer"
                                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                                />
                                            </div>
                                        </div>
                                        <div className="flex justify-end gap-2">
                                            <button type="button" disabled={busy} onClick={() => setPairStation(null)} className="admin-btn-secondary">
                                                Cancel
                                            </button>
                                            <button type="submit" disabled={busy} className="admin-btn-primary">
                                                {busy ? 'Authorizing…' : 'Approve pairing'}
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {activeDevices.length > 0 && (
                                    <ul className="divide-y divide-[var(--store-border)]">
                                        {activeDevices.map(device => {
                                            const statusLabel = !device.approved_at
                                                ? Date.parse(device.pairing_expires_at) > now
                                                    ? 'Awaiting authorization'
                                                    : 'Pairing expired'
                                                : Date.parse(device.credential_expires_at) <= now
                                                    ? 'Authorization expired'
                                                    : 'Authorized';
                                            const tone =
                                                statusLabel === 'Authorized'
                                                    ? 'admin-status-positive'
                                                    : statusLabel === 'Awaiting authorization'
                                                        ? 'admin-status-warning'
                                                        : 'admin-status-neutral';
                                            return (
                                                <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3">
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <p className="text-[13.5px] font-medium text-[var(--store-ink)]">{device.name}</p>
                                                            <span className={`admin-status-chip ${tone}`}>{statusLabel}</span>
                                                        </div>
                                                        <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                                            {device.last_seen_at
                                                                ? `Last heartbeat ${new Date(device.last_seen_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}`
                                                                : 'No heartbeat yet'}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => setConfirmAction({ kind: 'revoke', station, device })}
                                                        className="admin-btn-secondary text-[var(--store-negative)]"
                                                    >
                                                        <Unplug size={14} aria-hidden="true" />
                                                        <span>Revoke</span>
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}

                                {revokedDevices.length > 0 && (
                                    <details className="border-t border-[var(--store-border)] px-[18px] py-2.5 text-[12.5px]">
                                        <summary className="cursor-pointer text-[var(--store-muted)] font-medium">
                                            Revoked displays ({revokedDevices.length})
                                        </summary>
                                        <ul className="divide-y divide-[var(--store-border)] mt-2">
                                            {revokedDevices.map(device => (
                                                <li key={device.id} className="py-2 flex flex-wrap justify-between gap-2 text-[var(--store-muted)]">
                                                    <span>{device.name}</span>
                                                    <span>
                                                        {device.last_seen_at
                                                            ? `Last seen ${new Date(device.last_seen_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}`
                                                            : 'Never connected'}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    </details>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}

            {/* Confirmation Dialog */}
            <dialog
                ref={confirmDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="station-confirm-title"
                onCancel={() => setConfirmAction(null)}
                onClose={() => setConfirmAction(null)}
                onClick={event => {
                    if (event.target === event.currentTarget) setConfirmAction(null);
                }}
            >
                <div className="admin-command-card p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={20} className="text-[var(--store-negative)] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <h2 id="station-confirm-title" className="admin-section-title">
                                {confirmAction?.kind === 'deactivate'
                                    ? 'Deactivate station?'
                                    : confirmAction?.kind === 'delete'
                                        ? 'Delete station?'
                                        : 'Revoke display?'}
                            </h2>
                            <p className="text-[13px] text-[var(--store-muted)] mt-1">
                                {confirmAction?.kind === 'deactivate'
                                    ? `Deactivating “${confirmAction.station.name}” revokes every paired display. Each display will need authorization again.`
                                    : confirmAction?.kind === 'delete'
                                        ? `Permanently delete “${confirmAction.station.name}” along with its paired displays and active QR codes? Historical attendance and audit records are preserved.`
                                        : confirmAction?.kind === 'revoke'
                                            ? `Revoking “${confirmAction.device.name}” stops its QR codes immediately.`
                                            : ''}
                            </p>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                        <button type="button" onClick={() => setConfirmAction(null)} className="admin-btn-secondary">
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                                const action = confirmAction;
                                setConfirmAction(null);
                                if (!action) return;
                                if (action.kind === 'deactivate') {
                                    const { store_id, name, refresh_seconds, validity_seconds, heartbeat_seconds, offline_seconds, credential_days } = action.station;
                                    void save({
                                        action: 'update',
                                        stationId: action.station.id,
                                        active: false,
                                        expectedUpdatedAt: action.station.updated_at,
                                        settings: { store_id, name, refresh_seconds, validity_seconds, heartbeat_seconds, offline_seconds, credential_days },
                                    });
                                } else if (action.kind === 'delete') {
                                    void save({
                                        action: 'delete',
                                        stationId: action.station.id,
                                        expectedUpdatedAt: action.station.updated_at,
                                    });
                                } else {
                                    void save({ action: 'revoke', stationId: action.station.id, deviceId: action.device.id });
                                }
                            }}
                            className="admin-btn-danger"
                        >
                            {confirmAction?.kind === 'deactivate'
                                ? 'Deactivate'
                                : confirmAction?.kind === 'delete'
                                    ? 'Delete station'
                                    : 'Revoke'}
                        </button>
                    </div>
                </div>
            </dialog>
        </div>
    );
}
