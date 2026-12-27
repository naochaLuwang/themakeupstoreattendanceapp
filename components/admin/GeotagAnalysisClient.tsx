'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    Download,
    ExternalLink,
    Loader2,
    MapPin,
    MapPinOff,
    Navigation,
    RotateCcw,
    Search,
    ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { addScheduleDays } from '@/lib/attendance/schedule';
import { calculateDistance } from '@/lib/geofence';
import { downloadCsv } from '@/lib/store-ops/export';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

export interface GeotagStore {
    id: string;
    name: string | null;
}

export interface GeotagRecord {
    id: string;
    check_in: string;
    check_out: string | null;
    check_in_lat: number | null;
    check_in_lng: number | null;
    is_within_geofence: boolean | null;
    distance_meters: number | null;
    location_accuracy: number | null;
    attendance_method: string;
    entry_point: string | null;
    verification_status: string;
    check_out_distance_meters: number | null;
    check_out_location_accuracy: number | null;
    check_out_method: string | null;
    store_id: string | null;
    profiles: { full_name: string | null; role: string } | null;
    stores: {
        id: string;
        name: string | null;
        lat: number | null;
        lng: number | null;
        radius_meters: number | null;
    } | null;
}

type StatusFilter = 'all' | 'outside' | 'inside' | 'no_gps';
type ZoomLevel = 'street' | 'area' | 'wide';

const ZOOM_DELTA: Record<ZoomLevel, number> = {
    street: 0.0025,
    area: 0.006,
    wide: 0.015,
};

interface GeotagAnalysisClientProps {
    records: GeotagRecord[];
    stores: GeotagStore[];
    selectedDate: string;
    todayIst: string;
    loadError: string | null;
}

function hasValidCoords(lat: number | null, lng: number | null): boolean {
    if (lat === null || lng === null) return false;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    // Ignore 0,0 sentinel coordinates stored on manual entries
    if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
    return true;
}

function formatIstTime(iso: string | null): string {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    }).format(new Date(iso));
}

function formatDisplayDate(isoDate: string): string {
    const parsed = new Date(`${isoDate}T12:00:00+05:30`);
    if (Number.isNaN(parsed.getTime())) return isoDate;
    return parsed.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function formatMeters(meters: number | null): string {
    if (meters === null || !Number.isFinite(meters)) return '—';
    if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
    return `${Math.round(meters)} m`;
}

function formatMethodLabel(method: string | null | undefined, entryPoint: string | null | undefined): string {
    const raw = `${method ?? ''} ${entryPoint ?? ''}`.toLowerCase();
    if (raw.includes('smart') || raw.includes('qr')) return 'QR scan';
    if (raw.includes('admin') || raw.includes('manual')) return 'Manual';
    if (raw.includes('gps') || raw.includes('geo') || raw.includes('location')) return 'GPS';
    if (method && method !== 'standard') return method;
    return 'App';
}

function getEffectiveDistance(record: GeotagRecord): number | null {
    if (record.distance_meters !== null && Number.isFinite(record.distance_meters)) {
        return record.distance_meters;
    }
    if (
        hasValidCoords(record.check_in_lat, record.check_in_lng) &&
        hasValidCoords(record.stores?.lat ?? null, record.stores?.lng ?? null)
    ) {
        return calculateDistance(
            record.check_in_lat!,
            record.check_in_lng!,
            record.stores!.lat!,
            record.stores!.lng!,
        );
    }
    return null;
}

function getRecordStatus(record: GeotagRecord): 'inside' | 'outside' | 'no_gps' {
    if (!hasValidCoords(record.check_in_lat, record.check_in_lng)) return 'no_gps';
    if (record.is_within_geofence === false) return 'outside';
    return 'inside';
}

export default function GeotagAnalysisClient({
    records,
    stores,
    selectedDate,
    todayIst,
    loadError,
}: GeotagAnalysisClientProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const [branchFilter, setBranchFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [zoom, setZoom] = useState<ZoomLevel>('street');
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [manualSelectedId, setManualSelectedId] = useState<string | null>(null);

    const navigateDate = (nextDate: string) => {
        if (!nextDate) return;
        setManualSelectedId(null);
        startTransition(() => {
            router.push(`/admin/reports/geotag?date=${nextDate}`);
        });
    };

    const branchRecords = useMemo(() => {
        if (branchFilter === 'all') return records;
        return records.filter((r) => (r.store_id ?? r.stores?.id) === branchFilter);
    }, [branchFilter, records]);

    const counts = useMemo(() => {
        let inside = 0;
        let outside = 0;
        let noGps = 0;
        for (const r of branchRecords) {
            const st = getRecordStatus(r);
            if (st === 'inside') inside++;
            else if (st === 'outside') outside++;
            else noGps++;
        }
        return {
            total: branchRecords.length,
            withGps: inside + outside,
            inside,
            outside,
            noGps,
        };
    }, [branchRecords]);

    const filteredRecords = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return branchRecords.filter((r) => {
            const st = getRecordStatus(r);
            if (statusFilter === 'outside' && st !== 'outside') return false;
            if (statusFilter === 'inside' && st !== 'inside') return false;
            if (statusFilter === 'no_gps' && st !== 'no_gps') return false;
            if (needle) {
                const name = (r.profiles?.full_name ?? '').toLowerCase();
                const store = (r.stores?.name ?? '').toLowerCase();
                return name.includes(needle) || store.includes(needle);
            }
            return true;
        });
    }, [branchRecords, searchQuery, statusFilter]);

    // Auto-select flagged outside record first, otherwise first mapped record, otherwise first visible record.
    const selectedRecord = useMemo(() => {
        if (manualSelectedId) {
            const match = filteredRecords.find((r) => r.id === manualSelectedId);
            if (match) return match;
        }
        return (
            filteredRecords.find((r) => getRecordStatus(r) === 'outside') ??
            filteredRecords.find((r) => hasValidCoords(r.check_in_lat, r.check_in_lng)) ??
            filteredRecords[0] ??
            null
        );
    }, [filteredRecords, manualSelectedId]);

    const selectedStatus = selectedRecord ? getRecordStatus(selectedRecord) : null;
    const selectedDistance = selectedRecord ? getEffectiveDistance(selectedRecord) : null;
    const selectedHasCoords = selectedRecord
        ? hasValidCoords(selectedRecord.check_in_lat, selectedRecord.check_in_lng)
        : false;
    const selectedStoreHasCoords = selectedRecord
        ? hasValidCoords(selectedRecord.stores?.lat ?? null, selectedRecord.stores?.lng ?? null)
        : false;
    const selectedRadius = selectedRecord?.stores?.radius_meters ?? null;

    const mapSrc = useMemo(() => {
        if (!selectedRecord || !selectedHasCoords) return null;
        const lat = selectedRecord.check_in_lat!;
        const lng = selectedRecord.check_in_lng!;
        const delta = ZOOM_DELTA[zoom];
        return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - delta},${lat - delta},${lng + delta},${lat + delta}&layer=mapnik&marker=${lat},${lng}`;
    }, [selectedHasCoords, selectedRecord, zoom]);

    const handleCopyCoords = async (record: GeotagRecord) => {
        if (!hasValidCoords(record.check_in_lat, record.check_in_lng)) return;
        const text = `${record.check_in_lat!.toFixed(6)}, ${record.check_in_lng!.toFixed(6)}`;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedId(record.id);
            toast.success('Coordinates copied.');
            window.setTimeout(() => setCopiedId((prev) => (prev === record.id ? null : prev)), 2000);
        } catch {
            toast.error('Could not copy coordinates.');
        }
    };

    const handleExportCsv = () => {
        const headers = [
            'Date (IST)',
            'Employee',
            'Branch',
            'Check In (IST)',
            'Check Out (IST)',
            'Method',
            'Geofence Status',
            'Distance (m)',
            'Allowed Radius (m)',
            'GPS Accuracy (m)',
            'Latitude',
            'Longitude',
        ];
        const rows = filteredRecords.map((r) => {
            const st = getRecordStatus(r);
            const dist = getEffectiveDistance(r);
            return [
                selectedDate,
                r.profiles?.full_name ?? 'Unknown',
                r.stores?.name ?? '',
                formatIstTime(r.check_in),
                r.check_out ? formatIstTime(r.check_out) : 'Active',
                formatMethodLabel(r.attendance_method, r.entry_point),
                st === 'inside' ? 'In range' : st === 'outside' ? 'Outside range' : 'No GPS',
                dist !== null ? Math.round(dist) : '',
                r.stores?.radius_meters ?? '',
                r.location_accuracy !== null ? Math.round(r.location_accuracy) : '',
                hasValidCoords(r.check_in_lat, r.check_in_lng) ? r.check_in_lat!.toFixed(6) : '',
                hasValidCoords(r.check_in_lat, r.check_in_lng) ? r.check_in_lng!.toFixed(6) : '',
            ];
        });
        downloadCsv(`location_audit_${selectedDate}.csv`, headers, rows);
    };

    const ratioPct =
        selectedDistance !== null && selectedRadius && selectedRadius > 0
            ? Math.min(100, Math.round((selectedDistance / selectedRadius) * 100))
            : null;
    const isToday = selectedDate === todayIst;
    const hasFilters = statusFilter !== 'all' || searchQuery.trim().length > 0 || branchFilter !== 'all';

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Location audit"
                description="Verify clock-in coordinates, GPS accuracy, and distance from each branch in IST."
                meta={
                    <span className="admin-status-chip admin-status-neutral">
                        <Calendar size={13} aria-hidden />
                        {formatDisplayDate(selectedDate)}
                    </span>
                }
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredRecords.length === 0}
                        className="admin-btn-secondary"
                    >
                        <Download size={15} aria-hidden />
                        Export CSV
                    </button>
                }
            />

            {/* Controls Bar */}
            <section className="admin-surface-card p-4" aria-label="Audit filters">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                        <div
                            className="inline-flex items-center rounded-lg border"
                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                        >
                            <button
                                type="button"
                                onClick={() => navigateDate(addScheduleDays(selectedDate, -1))}
                                disabled={isPending}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-l-lg hover:bg-[var(--store-raised)]"
                                aria-label="Previous day"
                            >
                                <ChevronLeft size={16} />
                            </button>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => navigateDate(e.target.value)}
                                aria-label="Audit date"
                                className="border-x px-3 text-sm font-medium outline-none"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'transparent',
                                    color: 'var(--store-ink)',
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => navigateDate(addScheduleDays(selectedDate, 1))}
                                disabled={isPending}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-r-lg hover:bg-[var(--store-raised)]"
                                aria-label="Next day"
                            >
                                <ChevronRight size={16} />
                            </button>
                        </div>

                        {!isToday && (
                            <button
                                type="button"
                                onClick={() => navigateDate(todayIst)}
                                disabled={isPending}
                                className="admin-btn-secondary"
                            >
                                Today
                            </button>
                        )}

                        {isPending && (
                            <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                <Loader2 size={14} className="animate-spin" aria-hidden />
                                Loading…
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {stores.length > 1 && (
                            <select
                                value={branchFilter}
                                onChange={(e) => {
                                    setBranchFilter(e.target.value);
                                    setManualSelectedId(null);
                                }}
                                aria-label="Filter by branch"
                                className="rounded-lg border px-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                <option value="all">All branches</option>
                                {stores.map((store) => (
                                    <option key={store.id} value={store.id}>
                                        {store.name || 'Unnamed branch'}
                                    </option>
                                ))}
                            </select>
                        )}

                        <div className="relative">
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
                                placeholder="Search staff…"
                                aria-label="Search staff"
                                className="rounded-lg border pl-9 pr-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            />
                        </div>
                    </div>
                </div>
            </section>

            {/* Load Error */}
            {loadError && (
                <div
                    role="alert"
                    className="admin-surface-card flex items-center gap-2.5 p-4 text-sm"
                    style={{
                        borderColor: 'var(--store-negative)',
                        background: 'var(--store-negative-soft)',
                        color: 'var(--store-negative)',
                    }}
                >
                    <AlertTriangle size={16} aria-hidden />
                    <span>{loadError}</span>
                </div>
            )}

            {/* KPI Strip */}
            <section className="admin-kpi-grid" aria-label="Location summary">
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>With GPS</span>
                        <MapPin size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value">{counts.withGps}</div>
                    <div className="admin-kpi-meta">of {counts.total} clock-in{counts.total === 1 ? '' : 's'}</div>
                </div>

                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>In range</span>
                        <ShieldCheck size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: counts.inside > 0 ? 'var(--store-positive)' : 'var(--store-ink)' }}>
                        {counts.inside}
                    </div>
                    <div className="admin-kpi-meta">
                        {counts.withGps > 0 ? `${Math.round((counts.inside / counts.withGps) * 100)}% verified` : 'No GPS fixes'}
                    </div>
                </div>

                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Outside range</span>
                        <AlertTriangle size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: counts.outside > 0 ? 'var(--store-negative)' : 'var(--store-ink)' }}>
                        {counts.outside}
                    </div>
                    <div className="admin-kpi-meta">
                        {counts.outside > 0 ? 'Needs review' : 'All punches in zone'}
                    </div>
                </div>

                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>No coordinates</span>
                        <MapPinOff size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: counts.noGps > 0 ? 'var(--store-warning)' : 'var(--store-ink)' }}>
                        {counts.noGps}
                    </div>
                    <div className="admin-kpi-meta">Manual or missing fix</div>
                </div>
            </section>

            {/* Main Master / Detail View */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                {/* Left Column: Clock-in list */}
                <section className="admin-surface-card lg:col-span-5" aria-label="Clock-in records">
                    <div className="admin-surface-head flex-col items-stretch gap-3">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="admin-section-title">Clock-ins ({filteredRecords.length})</h2>
                            {hasFilters && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setStatusFilter('all');
                                        setBranchFilter('all');
                                        setSearchQuery('');
                                    }}
                                    className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                                    style={{ color: 'var(--store-accent-ink)' }}
                                >
                                    <RotateCcw size={12} aria-hidden />
                                    Reset
                                </button>
                            )}
                        </div>

                        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by geofence status">
                            {(
                                [
                                    ['all', 'All', counts.total],
                                    ['outside', 'Outside', counts.outside],
                                    ['inside', 'In range', counts.inside],
                                    ['no_gps', 'No GPS', counts.noGps],
                                ] as Array<[StatusFilter, string, number]>
                            ).map(([key, label, count]) => (
                                <button
                                    key={key}
                                    type="button"
                                    className="admin-filter-tab"
                                    aria-pressed={statusFilter === key}
                                    onClick={() => setStatusFilter(key)}
                                >
                                    {label}
                                    <span className="text-xs opacity-75">{count}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {filteredRecords.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                            <MapPin size={24} style={{ color: 'var(--store-muted)' }} aria-hidden />
                            <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                No clock-ins match
                            </p>
                            <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                {records.length === 0
                                    ? 'No attendance entries were recorded on this date.'
                                    : 'Try adjusting your branch, status, or search filter.'}
                            </p>
                            {records.length === 0 && (
                                <button
                                    type="button"
                                    onClick={() => navigateDate(addScheduleDays(selectedDate, -1))}
                                    className="admin-btn-secondary mt-2"
                                >
                                    View previous day
                                </button>
                            )}
                        </div>
                    ) : (
                        <ul className="divide-y lg:max-h-[680px] lg:overflow-y-auto" style={{ borderColor: 'var(--store-border)' }}>
                            {filteredRecords.map((rec) => {
                                const st = getRecordStatus(rec);
                                const isSelected = selectedRecord?.id === rec.id;
                                const dist = getEffectiveDistance(rec);
                                const name = rec.profiles?.full_name?.trim() || 'Unknown staff';
                                const radius = rec.stores?.radius_meters ?? null;

                                return (
                                    <li key={rec.id}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setManualSelectedId(rec.id);
                                                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                                    document.getElementById('geotag-inspector')?.scrollIntoView({
                                                        behavior: 'smooth',
                                                        block: 'start',
                                                    });
                                                }
                                            }}
                                            className="w-full px-4 py-3.5 text-left transition-colors"
                                            style={{
                                                background: isSelected ? 'var(--store-accent-soft)' : 'transparent',
                                                borderLeft: isSelected
                                                    ? '3px solid var(--store-accent)'
                                                    : '3px solid transparent',
                                            }}
                                        >
                                            <div className="flex items-start justify-between gap-2.5">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <div className="admin-staff-avatar" aria-hidden>
                                                        {name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p
                                                            className="truncate text-sm font-medium"
                                                            style={{ color: 'var(--store-ink)' }}
                                                        >
                                                            {name}
                                                        </p>
                                                        <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--store-muted)' }}>
                                                            {formatIstTime(rec.check_in)}
                                                            {rec.stores?.name ? ` · ${rec.stores.name}` : ''}
                                                        </p>
                                                    </div>
                                                </div>

                                                <span
                                                    className={`admin-status-chip shrink-0 ${
                                                        st === 'inside'
                                                            ? 'admin-status-positive'
                                                            : st === 'outside'
                                                              ? 'admin-status-negative'
                                                              : 'admin-status-warning'
                                                    }`}
                                                >
                                                    {st === 'inside' ? 'In range' : st === 'outside' ? 'Outside' : 'No GPS'}
                                                </span>
                                            </div>

                                            <div
                                                className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-12 text-xs"
                                                style={{ color: 'var(--store-secondary)' }}
                                            >
                                                <span>{formatMethodLabel(rec.attendance_method, rec.entry_point)}</span>
                                                {dist !== null && (
                                                    <span>
                                                        {formatMeters(dist)}
                                                        {radius ? ` / ${formatMeters(radius)}` : ''}
                                                    </span>
                                                )}
                                                {rec.location_accuracy !== null && (
                                                    <span
                                                        style={{
                                                            color:
                                                                rec.location_accuracy > 100
                                                                    ? 'var(--store-warning)'
                                                                    : 'var(--store-muted)',
                                                        }}
                                                    >
                                                        ±{Math.round(rec.location_accuracy)} m
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                {/* Right Column: Map + Inspector */}
                <section id="geotag-inspector" className="admin-surface-card lg:col-span-7" aria-label="Selected location details">
                    {selectedRecord ? (
                        <>
                            <div className="admin-surface-head">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="admin-section-title truncate">
                                            {selectedRecord.profiles?.full_name || 'Unknown staff'}
                                        </h2>
                                        <span
                                            className={`admin-status-chip ${
                                                selectedStatus === 'inside'
                                                    ? 'admin-status-positive'
                                                    : selectedStatus === 'outside'
                                                      ? 'admin-status-negative'
                                                      : 'admin-status-warning'
                                            }`}
                                        >
                                            {selectedStatus === 'inside'
                                                ? 'Within geofence'
                                                : selectedStatus === 'outside'
                                                  ? 'Outside geofence'
                                                  : 'No GPS coordinates'}
                                        </span>
                                    </div>
                                    <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                        Clock-in {formatIstTime(selectedRecord.check_in)}
                                        {selectedRecord.check_out ? ` · Out ${formatIstTime(selectedRecord.check_out)}` : ' · Active'}
                                        {selectedRecord.stores?.name ? ` · ${selectedRecord.stores.name}` : ''}
                                    </p>
                                </div>

                                {selectedHasCoords && (
                                    <div
                                        className="inline-flex rounded-lg border p-0.5"
                                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                                        role="group"
                                        aria-label="Map zoom"
                                    >
                                        {(['street', 'area', 'wide'] as ZoomLevel[]).map((level) => (
                                            <button
                                                key={level}
                                                type="button"
                                                onClick={() => setZoom(level)}
                                                className="admin-filter-tab capitalize"
                                                aria-pressed={zoom === level}
                                            >
                                                {level}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Map Canvas */}
                            {mapSrc ? (
                                <div className="relative h-[360px] w-full sm:h-[420px]" style={{ background: 'var(--store-canvas)' }}>
                                    <iframe
                                        key={`${selectedRecord.id}-${zoom}`}
                                        width="100%"
                                        height="100%"
                                        loading="lazy"
                                        title={`Clock-in location for ${selectedRecord.profiles?.full_name || 'staff member'}`}
                                        src={mapSrc}
                                        className="h-full w-full border-0"
                                    />
                                </div>
                            ) : (
                                <div
                                    className="flex h-[260px] flex-col items-center justify-center gap-2 px-6 text-center"
                                    style={{ background: 'var(--store-canvas)' }}
                                >
                                    <MapPinOff size={28} style={{ color: 'var(--store-muted)' }} aria-hidden />
                                    <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                        No coordinates recorded for this punch
                                    </p>
                                    <p className="max-w-sm text-xs" style={{ color: 'var(--store-muted)' }}>
                                        This session was recorded via {formatMethodLabel(selectedRecord.attendance_method, selectedRecord.entry_point)} without GPS coordinates.
                                    </p>
                                </div>
                            )}

                            {/* Details Footer */}
                            <div className="space-y-4 border-t p-4 sm:p-5" style={{ borderColor: 'var(--store-border)' }}>
                                <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                                    <div>
                                        <dt className="text-xs" style={{ color: 'var(--store-muted)' }}>Distance from store</dt>
                                        <dd className="mt-1 text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                            {formatMeters(selectedDistance)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs" style={{ color: 'var(--store-muted)' }}>Allowed radius</dt>
                                        <dd className="mt-1 text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                            {formatMeters(selectedRadius)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs" style={{ color: 'var(--store-muted)' }}>GPS accuracy</dt>
                                        <dd
                                            className="mt-1 text-sm font-semibold"
                                            style={{
                                                color:
                                                    selectedRecord.location_accuracy !== null && selectedRecord.location_accuracy > 100
                                                        ? 'var(--store-warning)'
                                                        : 'var(--store-ink)',
                                            }}
                                        >
                                            {selectedRecord.location_accuracy !== null
                                                ? `±${Math.round(selectedRecord.location_accuracy)} m`
                                                : '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs" style={{ color: 'var(--store-muted)' }}>Method</dt>
                                        <dd className="mt-1 text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                            {formatMethodLabel(selectedRecord.attendance_method, selectedRecord.entry_point)}
                                        </dd>
                                    </div>
                                </dl>

                                {/* Distance vs Radius bar */}
                                {ratioPct !== null && selectedRadius && (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--store-muted)' }}>
                                            <span>Geofence usage</span>
                                            <span>
                                                {Math.round((selectedDistance! / selectedRadius) * 100)}% of allowed {formatMeters(selectedRadius)}
                                            </span>
                                        </div>
                                        <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--store-raised)' }}>
                                            <div
                                                className="h-full rounded-full transition-all"
                                                style={{
                                                    width: `${ratioPct}%`,
                                                    background:
                                                        selectedStatus === 'outside'
                                                            ? 'var(--store-negative)'
                                                            : 'var(--store-positive)',
                                                }}
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* Check-out location summary if available */}
                                {(selectedRecord.check_out_distance_meters !== null || selectedRecord.check_out_location_accuracy !== null) && (
                                    <div
                                        className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-xs"
                                        style={{
                                            borderColor: 'var(--store-border)',
                                            background: 'var(--store-canvas)',
                                            color: 'var(--store-secondary)',
                                        }}
                                    >
                                        <span className="font-medium" style={{ color: 'var(--store-ink)' }}>Check-out fix:</span>
                                        {selectedRecord.check_out_method && (
                                            <span>{formatMethodLabel(selectedRecord.check_out_method, null)}</span>
                                        )}
                                        {selectedRecord.check_out_distance_meters !== null && (
                                            <span>{formatMeters(selectedRecord.check_out_distance_meters)} from store</span>
                                        )}
                                        {selectedRecord.check_out_location_accuracy !== null && (
                                            <span>±{Math.round(selectedRecord.check_out_location_accuracy)} m accuracy</span>
                                        )}
                                    </div>
                                )}

                                {/* Actions & Coordinates */}
                                {selectedHasCoords && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => void handleCopyCoords(selectedRecord)}
                                            className="admin-btn-secondary"
                                        >
                                            {copiedId === selectedRecord.id ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                                            <span>
                                                {selectedRecord.check_in_lat!.toFixed(5)}, {selectedRecord.check_in_lng!.toFixed(5)}
                                            </span>
                                        </button>

                                        <div className="flex flex-wrap items-center gap-2">
                                            {selectedStoreHasCoords && (
                                                <a
                                                    href={`https://www.google.com/maps/dir/?api=1&origin=${selectedRecord.stores!.lat},${selectedRecord.stores!.lng}&destination=${selectedRecord.check_in_lat},${selectedRecord.check_in_lng}`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="admin-btn-secondary"
                                                >
                                                    <Navigation size={14} aria-hidden />
                                                    Compare with branch
                                                </a>
                                            )}
                                            <a
                                                href={`https://www.google.com/maps/search/?api=1&query=${selectedRecord.check_in_lat},${selectedRecord.check_in_lng}`}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="admin-btn-primary"
                                            >
                                                <ExternalLink size={14} aria-hidden />
                                                Open in Google Maps
                                            </a>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="flex h-[420px] flex-col items-center justify-center gap-2 px-6 text-center">
                            <MapPin size={28} style={{ color: 'var(--store-muted)' }} aria-hidden />
                            <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                Nothing to inspect
                            </p>
                            <p className="max-w-sm text-xs" style={{ color: 'var(--store-muted)' }}>
                                Pick a day with attendance entries to review clock-in locations on the map.
                            </p>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
