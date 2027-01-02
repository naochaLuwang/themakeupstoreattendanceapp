export const IST_TIME_ZONE = 'Asia/Kolkata';

export function formatIstShortDate(iso: string | null | undefined, includeYear = false): string {
    if (!iso) return 'Date unavailable';
    const raw = iso.length === 10 ? `${iso}T00:00:00+05:30` : iso;
    const parsed = new Date(raw);
    if (!Number.isFinite(parsed.getTime())) return 'Date unavailable';
    return parsed.toLocaleDateString('en-IN', {
        timeZone: IST_TIME_ZONE,
        day: 'numeric',
        month: 'short',
        ...(includeYear ? { year: 'numeric' } : {}),
    });
}

export function formatIstTime(iso: string | null | undefined): string {
    if (!iso) return '—';
    const parsed = new Date(iso);
    if (!Number.isFinite(parsed.getTime())) return '—';
    return parsed.toLocaleTimeString('en-IN', {
        timeZone: IST_TIME_ZONE,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

export function getShiftTone(label: string | null | undefined): { color: string; bg: string } {
    const l = (label ?? '').toLowerCase();
    if (l.includes('morning')) {
        return { color: '#059669', bg: 'color-mix(in srgb, #10b981 14%, transparent)' };
    }
    if (l.includes('evening')) {
        return { color: '#2563eb', bg: 'color-mix(in srgb, #3b82f6 14%, transparent)' };
    }
    if (l.includes('sale')) {
        return { color: '#a21caf', bg: 'color-mix(in srgb, #d946ef 14%, transparent)' };
    }
    if (l.includes('day off') || l === 'off') {
        return { color: 'var(--store-muted)', bg: 'var(--store-raised)' };
    }
    if (l.includes('day') || l.includes('full')) {
        return { color: '#c2410c', bg: 'color-mix(in srgb, #f97316 14%, transparent)' };
    }
    return { color: 'var(--store-secondary)', bg: 'var(--store-raised)' };
}
