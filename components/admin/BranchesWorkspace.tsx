'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Building2,
    Crosshair,
    ExternalLink,
    Loader2,
    MapPin,
    Pencil,
    Plus,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { deleteBranch, saveBranch } from '@/app/(dashboard)/admin/branches/actions';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

export interface BranchRow {
    id: string;
    name: string | null;
    lat: number | null;
    lng: number | null;
    radius_meters: number | null;
    staffCount: number;
    stationCount: number;
}

interface BranchesWorkspaceProps {
    branches: BranchRow[];
    canCreateOrDelete: boolean;
}

function parseCoordinatesInput(raw: string): { lat: number; lng: number } | null {
    const text = raw.trim();
    if (!text) return null;

    // Match Google Maps "@lat,lng", "?q=lat,lng", "ll=lat,lng", or plain "lat, lng".
    const patterns = [
        /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
        /[?&](?:q|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
        /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/,
    ];
    for (const pattern of patterns) {
        const match = text.match(pattern);
        if (!match) continue;
        const lat = Number(match[1]);
        const lng = Number(match[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
        }
    }
    return null;
}

export default function BranchesWorkspace({ branches, canCreateOrDelete }: BranchesWorkspaceProps) {
    const router = useRouter();
    const formDialogRef = useRef<HTMLDialogElement>(null);
    const deleteDialogRef = useRef<HTMLDialogElement>(null);

    const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
    const [editing, setEditing] = useState<BranchRow | null>(null);
    const [name, setName] = useState('');
    const [lat, setLat] = useState('');
    const [lng, setLng] = useState('');
    const [radius, setRadius] = useState('100');
    const [pasteValue, setPasteValue] = useState('');
    const [locating, setLocating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [deleteTarget, setDeleteTarget] = useState<BranchRow | null>(null);
    const [deleting, setDeleting] = useState(false);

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

    const stats = useMemo(() => {
        const withLocation = branches.filter(b => b.lat !== null && b.lng !== null);
        const totalStaff = branches.reduce((sum, b) => sum + b.staffCount, 0);
        const radii = branches.map(b => b.radius_meters).filter((r): r is number => r !== null);
        const avgRadius = radii.length ? Math.round(radii.reduce((sum, r) => sum + r, 0) / radii.length) : 0;
        return {
            total: branches.length,
            located: withLocation.length,
            totalStaff,
            avgRadius,
        };
    }, [branches]);

    const openCreate = () => {
        setEditing(null);
        setName('');
        setLat('');
        setLng('');
        setRadius('100');
        setPasteValue('');
        setFormError('');
        setFormMode('create');
    };

    const openEdit = (branch: BranchRow) => {
        setEditing(branch);
        setName(branch.name ?? '');
        setLat(branch.lat !== null ? String(branch.lat) : '');
        setLng(branch.lng !== null ? String(branch.lng) : '');
        setRadius(branch.radius_meters !== null ? String(branch.radius_meters) : '100');
        setPasteValue('');
        setFormError('');
        setFormMode('edit');
    };

    const handlePasteCoordinates = (value: string) => {
        setPasteValue(value);
        const parsed = parseCoordinatesInput(value);
        if (parsed) {
            setLat(String(parsed.lat));
            setLng(String(parsed.lng));
            setFormError('');
            toast.success('Coordinates extracted from pasted link.');
        }
    };

    const useCurrentLocation = () => {
        if (!navigator.geolocation) {
            setFormError('Location is not supported in this browser.');
            return;
        }
        setLocating(true);
        setFormError('');
        navigator.geolocation.getCurrentPosition(
            position => {
                setLat(position.coords.latitude.toFixed(6));
                setLng(position.coords.longitude.toFixed(6));
                setLocating(false);
                toast.success(`Location captured (±${Math.round(position.coords.accuracy)}m).`);
            },
            err => {
                setLocating(false);
                setFormError(
                    err.code === err.PERMISSION_DENIED
                        ? 'Location permission was denied. Allow location access or paste coordinates manually.'
                        : 'Could not read your current location. Try again or paste from Google Maps.'
                );
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );
    };

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (saving) return;
        setFormError('');

        const trimmedLat = lat.trim();
        const trimmedLng = lng.trim();
        if ((trimmedLat === '') !== (trimmedLng === '')) {
            setFormError('Enter both latitude and longitude, or leave both empty.');
            return;
        }
        const parsedLat = trimmedLat === '' ? null : Number(trimmedLat);
        const parsedLng = trimmedLng === '' ? null : Number(trimmedLng);
        const parsedRadius = Number(radius);

        if ((parsedLat !== null && !Number.isFinite(parsedLat)) || (parsedLng !== null && !Number.isFinite(parsedLng))) {
            setFormError('Enter valid numeric latitude and longitude values.');
            return;
        }
        if (!Number.isInteger(parsedRadius) || parsedRadius < 10 || parsedRadius > 5000) {
            setFormError('Geofence radius must be a whole number between 10 and 5,000 meters.');
            return;
        }

        setSaving(true);
        try {
            const result = await saveBranch({
                ...(editing ? { id: editing.id } : {}),
                name,
                lat: parsedLat,
                lng: parsedLng,
                radiusMeters: parsedRadius,
            });
            if (result.error) {
                setFormError(result.error);
                return;
            }
            toast.success(editing ? `Updated “${name.trim()}”.` : `Added branch “${name.trim()}”.`);
            setFormMode('closed');
            router.refresh();
        } catch {
            setFormError('Could not save branch. Check your connection and try again.');
        } finally {
            setSaving(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        try {
            const result = await deleteBranch(deleteTarget.id);
            if (result.error) {
                toast.error(result.error);
                setDeleteTarget(null);
                return;
            }
            toast.success(`Deleted branch “${deleteTarget.name || 'Branch'}”.`);
            setDeleteTarget(null);
            router.refresh();
        } catch {
            toast.error('Could not delete branch. Try again.');
        } finally {
            setDeleting(false);
        }
    };

    const previewCoords =
        lat.trim() !== '' && lng.trim() !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
            ? `${Number(lat)},${Number(lng)}`
            : null;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Branches & locations"
                description="Add store branches and configure GPS geofence coordinates for attendance verification"
                actions={
                    canCreateOrDelete ? (
                        <button type="button" onClick={openCreate} className="admin-btn-primary">
                            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>Add branch</span>
                        </button>
                    ) : undefined
                }
            />

            {/* KPI Strip */}
            <section aria-label="Branches summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Branches</span>
                        <Building2 size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.total}</p>
                    <p className="admin-kpi-meta">{canCreateOrDelete ? 'All store locations' : 'Your assigned branch'}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Location set</span>
                        <MapPin size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">
                        {stats.located}
                        {stats.total > 0 && (
                            <span className="text-[15px] font-normal text-[var(--store-muted)]"> / {stats.total}</span>
                        )}
                    </p>
                    <p className="admin-kpi-meta">GPS coordinates saved</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Assigned staff</span>
                        <Users size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.totalStaff}</p>
                    <p className="admin-kpi-meta">Across listed branches</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Avg geofence</span>
                        <Crosshair size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.avgRadius > 0 ? `${stats.avgRadius}m` : '—'}</p>
                    <p className="admin-kpi-meta">Allowed clock-in radius</p>
                </div>
            </section>

            {/* Branch List */}
            {branches.length === 0 ? (
                <div className="admin-surface-card px-6 py-14 text-center">
                    <Building2 size={24} className="mx-auto mb-3 text-[var(--store-accent)]" aria-hidden="true" />
                    <p className="text-[14px] font-medium text-[var(--store-ink)]">No branches yet</p>
                    <p className="mt-1 text-[13px] text-[var(--store-muted)]">
                        Add your first store branch and GPS location to assign staff and verify attendance.
                    </p>
                    {canCreateOrDelete && (
                        <button type="button" onClick={openCreate} className="admin-btn-primary mt-4">
                            <Plus size={14} aria-hidden="true" />
                            <span>Add branch</span>
                        </button>
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {branches.map(branch => {
                        const hasLocation = branch.lat !== null && branch.lng !== null;
                        const label = branch.name || 'Unnamed branch';
                        return (
                            <section key={branch.id} className="admin-surface-card">
                                <div className="admin-surface-head">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="text-[16px] font-semibold text-[var(--store-ink)] truncate">{label}</h2>
                                            <span className={`admin-status-chip ${hasLocation ? 'admin-status-positive' : 'admin-status-warning'}`}>
                                                {hasLocation ? 'Location ready' : 'Location missing'}
                                            </span>
                                        </div>
                                        <p className="text-[12.5px] text-[var(--store-muted)] mt-0.5">
                                            {branch.staffCount} staff · {branch.stationCount} station{branch.stationCount === 1 ? '' : 's'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <button type="button" onClick={() => openEdit(branch)} className="admin-btn-secondary">
                                            <Pencil size={14} aria-hidden="true" />
                                            <span>Edit</span>
                                        </button>
                                        {canCreateOrDelete && (
                                            <button
                                                type="button"
                                                onClick={() => setDeleteTarget(branch)}
                                                aria-label={`Delete ${label}`}
                                                title={`Delete ${label}`}
                                                className="admin-icon-button hover:text-[var(--store-negative)]"
                                            >
                                                <Trash2 size={15} aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="p-[18px] space-y-3">
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="rounded-lg bg-[var(--store-canvas)] px-3.5 py-2.5">
                                            <p className="text-[11.5px] text-[var(--store-muted)]">Coordinates</p>
                                            <p className="text-[13px] font-medium text-[var(--store-ink)] mt-0.5">
                                                {hasLocation ? `${branch.lat!.toFixed(5)}, ${branch.lng!.toFixed(5)}` : 'Not set'}
                                            </p>
                                        </div>
                                        <div className="rounded-lg bg-[var(--store-canvas)] px-3.5 py-2.5">
                                            <p className="text-[11.5px] text-[var(--store-muted)]">Geofence radius</p>
                                            <p className="text-[13px] font-medium text-[var(--store-ink)] mt-0.5">
                                                {branch.radius_meters !== null ? `${branch.radius_meters} m` : 'Default (100 m)'}
                                            </p>
                                        </div>
                                    </div>

                                    {hasLocation && (
                                        <a
                                            href={`https://www.google.com/maps?q=${branch.lat},${branch.lng}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--store-accent-ink)] hover:underline"
                                        >
                                            <ExternalLink size={13} aria-hidden="true" />
                                            <span>View on Google Maps</span>
                                        </a>
                                    )}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}

            {/* Add / Edit Branch Dialog */}
            <dialog
                ref={formDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="branch-dialog-title"
                onCancel={() => { if (!saving) setFormMode('closed'); }}
                onClose={() => { if (!saving) setFormMode('closed'); }}
                onClick={event => {
                    if (event.target === event.currentTarget && !saving) setFormMode('closed');
                }}
            >
                <div className="admin-command-card">
                    <div className="admin-surface-head">
                        <div>
                            <h2 id="branch-dialog-title" className="admin-section-title">
                                {formMode === 'edit' ? 'Edit branch' : 'Add new branch'}
                            </h2>
                            <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                Set store name, GPS coordinates, and attendance geofence radius.
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => setFormMode('closed')}
                            aria-label="Close branch form"
                            className="admin-icon-button"
                        >
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>

                    <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto max-h-[calc(100dvh-140px)]">
                        <div>
                            <label htmlFor="branch-name" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                Branch name
                            </label>
                            <input
                                id="branch-name"
                                type="text"
                                required
                                minLength={2}
                                maxLength={120}
                                value={name}
                                disabled={saving}
                                onChange={event => setName(event.target.value)}
                                placeholder="e.g. Wangkhei Main Store"
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            />
                        </div>

                        {/* Easy location helpers */}
                        <div className="rounded-lg border border-[var(--store-border)] bg-[var(--store-canvas)] p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[12px] font-medium text-[var(--store-secondary)]">Quick location fill</span>
                                <button
                                    type="button"
                                    disabled={locating || saving}
                                    onClick={useCurrentLocation}
                                    className="admin-btn-secondary"
                                >
                                    {locating
                                        ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                                        : <Crosshair size={14} aria-hidden="true" />}
                                    <span>{locating ? 'Getting GPS…' : 'Use my location'}</span>
                                </button>
                            </div>
                            <input
                                type="text"
                                value={pasteValue}
                                disabled={saving}
                                onChange={event => handlePasteCoordinates(event.target.value)}
                                placeholder="Paste Google Maps link or “24.8081, 93.9368”"
                                aria-label="Paste Google Maps link or coordinates"
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[12.5px] text-[var(--store-ink)]"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="branch-lat" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Latitude
                                </label>
                                <input
                                    id="branch-lat"
                                    type="number"
                                    step="any"
                                    min="-90"
                                    max="90"
                                    value={lat}
                                    disabled={saving}
                                    onChange={event => setLat(event.target.value)}
                                    placeholder="24.8081"
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                />
                            </div>
                            <div>
                                <label htmlFor="branch-lng" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Longitude
                                </label>
                                <input
                                    id="branch-lng"
                                    type="number"
                                    step="any"
                                    min="-180"
                                    max="180"
                                    value={lng}
                                    disabled={saving}
                                    onChange={event => setLng(event.target.value)}
                                    placeholder="93.9368"
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                />
                            </div>
                        </div>

                        <div>
                            <label htmlFor="branch-radius" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                Geofence radius (meters)
                            </label>
                            <input
                                id="branch-radius"
                                type="number"
                                required
                                min="10"
                                max="5000"
                                step="1"
                                value={radius}
                                disabled={saving}
                                onChange={event => setRadius(event.target.value)}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            />
                            <p className="text-[11.5px] text-[var(--store-muted)] mt-1">
                                Typical indoor store radius is 50–150 meters.
                            </p>
                        </div>

                        {previewCoords && (
                            <a
                                href={`https://www.google.com/maps?q=${previewCoords}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--store-accent-ink)] hover:underline"
                            >
                                <ExternalLink size={13} aria-hidden="true" />
                                <span>Check this pin on Google Maps</span>
                            </a>
                        )}

                        {formError && (
                            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                                {formError}
                            </p>
                        )}

                        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--store-border)]">
                            <button type="button" disabled={saving} onClick={() => setFormMode('closed')} className="admin-btn-secondary">
                                Cancel
                            </button>
                            <button type="submit" disabled={saving} className="admin-btn-primary disabled:opacity-60">
                                {saving && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                                <span>{saving ? 'Saving…' : formMode === 'edit' ? 'Save changes' : 'Add branch'}</span>
                            </button>
                        </div>
                    </form>
                </div>
            </dialog>

            {/* Delete Branch Confirm Dialog */}
            <dialog
                ref={deleteDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="delete-branch-title"
                onCancel={() => { if (!deleting) setDeleteTarget(null); }}
                onClose={() => { if (!deleting) setDeleteTarget(null); }}
                onClick={event => {
                    if (event.target === event.currentTarget && !deleting) setDeleteTarget(null);
                }}
            >
                <div className="admin-command-card p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={20} className="text-[var(--store-negative)] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <h2 id="delete-branch-title" className="admin-section-title">Delete branch?</h2>
                            <p className="text-[13px] text-[var(--store-muted)] mt-1">
                                Remove “{deleteTarget?.name || 'this branch'}”? Branches with assigned staff, stations, or attendance history cannot be deleted.
                            </p>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                        <button type="button" disabled={deleting} onClick={() => setDeleteTarget(null)} className="admin-btn-secondary">
                            Cancel
                        </button>
                        <button type="button" disabled={deleting} onClick={() => void handleConfirmDelete()} className="admin-btn-danger disabled:opacity-60">
                            {deleting && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                            <span>Delete branch</span>
                        </button>
                    </div>
                </div>
            </dialog>
        </div>
    );
}
