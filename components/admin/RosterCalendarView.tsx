'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Download,
    Loader2,
    Search,
    UserCheck,
    UserX,
    Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { downloadCsv } from '@/lib/store-ops/export';
import { getShiftTone } from '@/components/admin/ShiftPresetLibrary';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

interface EmployeeOption {
    id: string;
    full_name: string;
    store_id: string | null;
}

interface StoreOption {
    id: string;
    name: string | null;
}

interface ShiftRow {
    id: string;
    employee_id: string | null;
    start_time: string;
    end_time: string | null;
    shift_label: string | null;
}

interface LeaveRow {
    employee_id: string;
    start_date: string;
    end_date: string;
}

interface CellStatus {
    type: 'SHIFT' | 'LEAVE' | 'OFF';
    code: string;
    fullLabel: string;
    hours: number;
    timeRange: string;
    tone: 'accent' | 'positive' | 'warning' | 'info' | 'negative' | 'neutral';
}

interface RosterCalendarViewProps {
    employees: EmployeeOption[];
    stores: StoreOption[];
    todayDate: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n: number): string {
    return String(n).padStart(2, '0');
}

function extractTime(iso: string | null | undefined): string | null {
    if (!iso) return null;
    if (iso.includes('T')) return iso.split('T')[1].slice(0, 5);
    if (iso.includes(' ')) return iso.split(' ')[1].slice(0, 5);
    return null;
}

function shiftHours(startIso: string, endIso: string | null): number {
    const s = extractTime(startIso);
    const e = extractTime(endIso);
    if (!s || !e) return 0;
    const [sH, sM] = s.split(':').map(Number);
    const [eH, eM] = e.split(':').map(Number);
    const diff = (eH + eM / 60) - (sH + sM / 60);
    return diff > 0 ? diff : diff + 24;
}

function shiftCode(label: string | null): string {
    const raw = (label || 'Shift').trim();
    const lower = raw.toLowerCase();
    if (lower.includes('sales')) return 'SS';
    if (lower.includes('morning') || lower.includes('open')) return 'M';
    if (lower.includes('evening') || lower.includes('close') || lower.includes('closing')) return 'E';
    if (lower.includes('day') || lower.includes('full')) return 'D';
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase();
}

function formatLongDate(isoDate: string): string {
    const d = new Date(`${isoDate}T12:00:00+05:30`);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

export default function RosterCalendarView({
    employees,
    stores,
    todayDate,
}: RosterCalendarViewProps) {
    const supabase = useMemo(() => createClient(), []);
    const [todayYear, todayMonth] = useMemo(() => {
        const [y, m] = todayDate.split('-').map(Number);
        return [y, m - 1];
    }, [todayDate]);

    const [viewYear, setViewYear] = useState(todayYear);
    const [viewMonth, setViewMonth] = useState(todayMonth);
    const [selectedDate, setSelectedDate] = useState(todayDate);
    const [selectedStore, setSelectedStore] = useState('all');
    const [search, setSearch] = useState('');

    const [shifts, setShifts] = useState<ShiftRow[]>([]);
    const [leaves, setLeaves] = useState<LeaveRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}`;
    const daysCount = useMemo(() => new Date(viewYear, viewMonth + 1, 0).getDate(), [viewYear, viewMonth]);
    const daysInMonth = useMemo(() => Array.from({ length: daysCount }, (_, i) => i + 1), [daysCount]);
    const monthTitle = useMemo(
        () => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(new Date(viewYear, viewMonth, 1)),
        [viewYear, viewMonth]
    );

    const fetchRoster = useCallback(async () => {
        setLoading(true);
        const start = `${monthPrefix}-01T00:00:00Z`;
        const endExclusive = new Date(Date.UTC(viewYear, viewMonth + 1, 1)).toISOString();
        const firstDate = `${monthPrefix}-01`;
        const lastDate = `${monthPrefix}-${pad2(daysCount)}`;

        const [shiftRes, leaveRes] = await Promise.all([
            supabase
                .from('shifts')
                .select('id, employee_id, start_time, end_time, shift_label')
                .gte('start_time', start)
                .lt('start_time', endExclusive),
            // Correct date-range overlap so multi-month leaves are included.
            supabase
                .from('leave_requests')
                .select('employee_id, start_date, end_date')
                .eq('status', 'approved')
                .lte('start_date', lastDate)
                .gte('end_date', firstDate),
        ]);

        if (shiftRes.error || leaveRes.error) {
            setError('Roster data couldn’t be loaded. Please try again.');
        } else {
            setError(null);
            setShifts(shiftRes.data ?? []);
            setLeaves(leaveRes.data ?? []);
        }
        setLoading(false);
    }, [supabase, monthPrefix, viewYear, viewMonth, daysCount]);

    useEffect(() => {
        void fetchRoster();
    }, [fetchRoster]);

    const visibleEmployees = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return employees.filter(emp => {
            if (selectedStore !== 'all' && emp.store_id !== selectedStore) return false;
            if (needle && !emp.full_name.toLowerCase().includes(needle)) return false;
            return true;
        });
    }, [employees, selectedStore, search]);

    const getCellStatus = useCallback(
        (empId: string, dateStr: string): CellStatus => {
            const onLeave = leaves.some(
                l => l.employee_id === empId && dateStr >= l.start_date.slice(0, 10) && dateStr <= l.end_date.slice(0, 10)
            );
            if (onLeave) {
                return {
                    type: 'LEAVE',
                    code: 'LV',
                    fullLabel: 'Approved leave',
                    hours: 0,
                    timeRange: '',
                    tone: 'negative',
                };
            }

            const shift = shifts.find(s => s.employee_id === empId && s.start_time.slice(0, 10) === dateStr);
            if (shift) {
                const label = shift.shift_label || 'Shift';
                const startT = extractTime(shift.start_time) ?? '';
                const endT = extractTime(shift.end_time) ?? '';
                return {
                    type: 'SHIFT',
                    code: shiftCode(shift.shift_label),
                    fullLabel: label,
                    hours: shiftHours(shift.start_time, shift.end_time),
                    timeRange: startT && endT ? `${startT}–${endT}` : '',
                    tone: getShiftTone(label),
                };
            }

            return {
                type: 'OFF',
                code: '—',
                fullLabel: 'Day off',
                hours: 0,
                timeRange: '',
                tone: 'neutral',
            };
        },
        [leaves, shifts]
    );

    const changeMonth = (delta: number) => {
        const next = new Date(viewYear, viewMonth + delta, 1);
        setViewYear(next.getFullYear());
        setViewMonth(next.getMonth());
        const nextPrefix = `${next.getFullYear()}-${pad2(next.getMonth() + 1)}`;
        if (todayDate.startsWith(nextPrefix)) {
            setSelectedDate(todayDate);
        } else {
            setSelectedDate(`${nextPrefix}-01`);
        }
    };

    const handleDateInput = (value: string) => {
        if (!ISO_DATE_RE.test(value)) return;
        setSelectedDate(value);
        const [y, m] = value.split('-').map(Number);
        if (y !== viewYear || m - 1 !== viewMonth) {
            setViewYear(y);
            setViewMonth(m - 1);
        }
    };

    const daySummary = useMemo(() => {
        const working: Array<{ id: string; name: string; label: string; timeRange: string; tone: CellStatus['tone'] }> = [];
        const onLeave: Array<{ id: string; name: string }> = [];
        const dayOff: Array<{ id: string; name: string }> = [];
        for (const emp of visibleEmployees) {
            const status = getCellStatus(emp.id, selectedDate);
            if (status.type === 'SHIFT') {
                working.push({ id: emp.id, name: emp.full_name, label: status.fullLabel, timeRange: status.timeRange, tone: status.tone });
            } else if (status.type === 'LEAVE') {
                onLeave.push({ id: emp.id, name: emp.full_name });
            } else {
                dayOff.push({ id: emp.id, name: emp.full_name });
            }
        }
        return { working, onLeave, dayOff };
    }, [visibleEmployees, selectedDate, getCellStatus]);

    const coverageByDay = useMemo(() => {
        return daysInMonth.map(day => {
            const dateStr = `${monthPrefix}-${pad2(day)}`;
            let count = 0;
            for (const emp of visibleEmployees) {
                if (getCellStatus(emp.id, dateStr).type === 'SHIFT') count++;
            }
            return count;
        });
    }, [daysInMonth, monthPrefix, visibleEmployees, getCellStatus]);

    const employeeRowStats = useMemo(() => {
        const map = new Map<string, { shifts: number; leaves: number; hours: number }>();
        for (const emp of visibleEmployees) {
            let sCount = 0;
            let lCount = 0;
            let hrs = 0;
            for (const day of daysInMonth) {
                const status = getCellStatus(emp.id, `${monthPrefix}-${pad2(day)}`);
                if (status.type === 'SHIFT') {
                    sCount++;
                    hrs += status.hours;
                } else if (status.type === 'LEAVE') {
                    lCount++;
                }
            }
            map.set(emp.id, { shifts: sCount, leaves: lCount, hours: hrs });
        }
        return map;
    }, [visibleEmployees, daysInMonth, monthPrefix, getCellStatus]);

    const handleExportCsv = () => {
        const headers = ['Employee', ...daysInMonth.map(d => `${monthPrefix}-${pad2(d)}`), 'Total Shifts', 'Approved Leave', 'Total Hours'];
        const rows = visibleEmployees.map(emp => {
            const stats = employeeRowStats.get(emp.id) ?? { shifts: 0, leaves: 0, hours: 0 };
            return [
                emp.full_name,
                ...daysInMonth.map(day => {
                    const st = getCellStatus(emp.id, `${monthPrefix}-${pad2(day)}`);
                    return st.type === 'OFF' ? 'OFF' : st.type === 'LEAVE' ? 'LV' : st.fullLabel;
                }),
                stats.shifts,
                stats.leaves,
                Number(stats.hours.toFixed(1)),
            ];
        });
        downloadCsv(`roster-${monthPrefix}.csv`, headers, rows);
    };

    const selectedInCurrentMonth = selectedDate.startsWith(monthPrefix);

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Roster calendar"
                description={`${monthTitle} · Monthly team coverage, shifts, and approved leave`}
                actions={
                    <>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={visibleEmployees.length === 0 || loading}
                            className="admin-btn-secondary disabled:opacity-50"
                        >
                            <Download size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Export CSV</span>
                        </button>
                        <Link href="/admin/schedule" className="admin-btn-primary">
                            <CalendarDays size={15} strokeWidth={1.7} aria-hidden="true" />
                            <span>Edit in Shift planner</span>
                        </Link>
                    </>
                }
            />

            {error && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700"
                >
                    <span>{error}</span>
                    <button type="button" onClick={() => void fetchRoster()} className="admin-btn-secondary">
                        Retry
                    </button>
                </div>
            )}

            {/* Day Coverage KPI Strip */}
            <section aria-label="Selected day coverage" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Total staff</span>
                        <Users size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{visibleEmployees.length}</p>
                    <p className="admin-kpi-meta">{selectedStore === 'all' ? 'All branches' : 'Selected branch'}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Working · {formatLongDate(selectedDate)}</span>
                        <UserCheck size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{selectedInCurrentMonth ? daySummary.working.length : '—'}</p>
                    <p className="admin-kpi-meta">Scheduled on shift</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Approved leave</span>
                        <UserX size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{selectedInCurrentMonth ? daySummary.onLeave.length : '—'}</p>
                    <p className="admin-kpi-meta">On {formatLongDate(selectedDate)}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Day off</span>
                        <CalendarDays size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{selectedInCurrentMonth ? daySummary.dayOff.length : '—'}</p>
                    <p className="admin-kpi-meta">Click any date column to inspect</p>
                </div>
            </section>

            {/* Daily Coverage Inspector */}
            <section aria-label="Daily coverage lookup" className="admin-surface-card">
                <div className="admin-surface-head">
                    <div>
                        <h2 className="admin-section-title">Coverage on {formatLongDate(selectedDate)}</h2>
                        <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                            Pick any date or click a day column in the monthly grid below
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={event => handleDateInput(event.target.value)}
                            aria-label="Inspect coverage date"
                            className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                        />
                        <button
                            type="button"
                            onClick={() => handleDateInput(todayDate)}
                            disabled={selectedDate === todayDate}
                            className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)] disabled:opacity-50"
                        >
                            Today
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--store-border)]">
                    <div className="p-4 space-y-2.5">
                        <p className="text-[12px] font-medium text-[var(--store-secondary)]">
                            Working ({daySummary.working.length})
                        </p>
                        {daySummary.working.length === 0 ? (
                            <p className="text-[13px] text-[var(--store-muted)]">No shifts scheduled on this date.</p>
                        ) : (
                            <div className="flex flex-wrap gap-1.5">
                                {daySummary.working.map(emp => (
                                    <span
                                        key={emp.id}
                                        className={`admin-status-chip admin-status-${emp.tone}`}
                                        title={emp.timeRange || emp.label}
                                    >
                                        <span>{emp.name}</span>
                                        <span className="opacity-75">· {emp.label}</span>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="p-4 space-y-2.5">
                        <p className="text-[12px] font-medium text-[var(--store-secondary)]">
                            Leave &amp; off ({daySummary.onLeave.length + daySummary.dayOff.length})
                        </p>
                        {daySummary.onLeave.length === 0 && daySummary.dayOff.length === 0 ? (
                            <p className="text-[13px] text-[var(--store-muted)]">Everyone is scheduled.</p>
                        ) : (
                            <div className="flex flex-wrap gap-1.5">
                                {daySummary.onLeave.map(emp => (
                                    <span key={emp.id} className="admin-status-chip admin-status-negative">
                                        {emp.name} · Leave
                                    </span>
                                ))}
                                {daySummary.dayOff.map(emp => (
                                    <span key={emp.id} className="admin-status-chip admin-status-neutral">
                                        {emp.name} · Off
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* Monthly Roster Matrix */}
            <section aria-label="Monthly roster matrix" className="admin-surface-card">
                <div className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-4 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => changeMonth(-1)}
                            aria-label="Previous month"
                            className="admin-icon-button border border-[var(--store-border)] bg-[var(--store-surface)]"
                        >
                            <ChevronLeft size={16} aria-hidden="true" />
                        </button>
                        <h2 className="text-[15px] font-semibold text-[var(--store-ink)] min-w-[140px] text-center">
                            {monthTitle}
                        </h2>
                        <button
                            type="button"
                            onClick={() => changeMonth(1)}
                            aria-label="Next month"
                            className="admin-icon-button border border-[var(--store-border)] bg-[var(--store-surface)]"
                        >
                            <ChevronRight size={16} aria-hidden="true" />
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-[170px]">
                            <Search
                                size={14}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--store-muted)]"
                                aria-hidden="true"
                            />
                            <input
                                type="search"
                                value={search}
                                onChange={event => setSearch(event.target.value)}
                                placeholder="Search staff…"
                                aria-label="Search staff in roster"
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] pl-9 pr-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            />
                        </div>

                        {stores.length > 1 && (
                            <select
                                value={selectedStore}
                                onChange={event => setSelectedStore(event.target.value)}
                                aria-label="Filter roster by branch"
                                className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            >
                                <option value="all">All branches</option>
                                {stores.map(store => (
                                    <option key={store.id} value={store.id}>{store.name || 'Store'}</option>
                                ))}
                            </select>
                        )}
                    </div>
                </div>

                {/* Compact Legend */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-[18px] py-2.5 border-b border-[var(--store-border)] text-[11.5px] text-[var(--store-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="admin-tone-dot admin-tone-dot-warning" aria-hidden="true" />
                        M = Morning
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="admin-tone-dot admin-tone-dot-positive" aria-hidden="true" />
                        D = Day / Full
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="admin-tone-dot admin-tone-dot-accent" aria-hidden="true" />
                        E / SS = Evening / Sales
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[var(--store-negative)]" aria-hidden="true" />
                        LV = Leave
                    </span>
                    <span>— = Off</span>
                </div>

                {loading ? (
                    <div className="py-16 flex flex-col items-center justify-center gap-3">
                        <Loader2 size={22} className="motion-safe:animate-spin text-[var(--store-muted)]" aria-hidden="true" />
                        <p className="text-[13px] text-[var(--store-muted)]">Loading roster for {monthTitle}…</p>
                    </div>
                ) : visibleEmployees.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                        <Users size={22} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                        <p className="text-[14px] font-medium text-[var(--store-ink)]">No staff match your filter</p>
                        <p className="mt-1 text-[13px] text-[var(--store-muted)]">Try clearing the search box or choosing another branch.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="admin-roster-table">
                            <thead>
                                <tr>
                                    <th className="admin-roster-sticky-col">Staff</th>
                                    {daysInMonth.map(day => {
                                        const dateStr = `${monthPrefix}-${pad2(day)}`;
                                        const isToday = dateStr === todayDate;
                                        const isSelected = dateStr === selectedDate;
                                        const weekday = new Date(viewYear, viewMonth, day).toLocaleDateString('en-IN', { weekday: 'narrow' });
                                        return (
                                            <th
                                                key={day}
                                                className={`text-center ${isSelected ? 'admin-roster-col-selected' : ''} ${isToday ? 'admin-roster-col-today' : ''}`}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedDate(dateStr)}
                                                    aria-label={`Inspect coverage for ${formatLongDate(dateStr)}`}
                                                    aria-pressed={isSelected}
                                                    className="admin-roster-day-btn"
                                                >
                                                    <span className="text-[10.5px] font-normal text-[var(--store-muted)]">{weekday}</span>
                                                    <span className="text-[12px] font-semibold">{day}</span>
                                                </button>
                                            </th>
                                        );
                                    })}
                                    <th className="text-right min-w-[78px]">Summary</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleEmployees.map(emp => {
                                    const stats = employeeRowStats.get(emp.id) ?? { shifts: 0, leaves: 0, hours: 0 };
                                    return (
                                        <tr key={emp.id}>
                                            <td className="admin-roster-sticky-col">
                                                <Link
                                                    href={`/admin/schedule`}
                                                    className="text-[13px] font-medium text-[var(--store-ink)] hover:underline whitespace-nowrap"
                                                >
                                                    {emp.full_name}
                                                </Link>
                                            </td>
                                            {daysInMonth.map(day => {
                                                const dateStr = `${monthPrefix}-${pad2(day)}`;
                                                const status = getCellStatus(emp.id, dateStr);
                                                const isSelected = dateStr === selectedDate;
                                                return (
                                                    <td
                                                        key={day}
                                                        className={`p-1 text-center ${isSelected ? 'admin-roster-col-selected' : ''}`}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedDate(dateStr)}
                                                            title={`${emp.full_name} · ${formatLongDate(dateStr)}: ${status.fullLabel}${status.timeRange ? ` (${status.timeRange})` : ''}`}
                                                            aria-label={`${emp.full_name}, ${formatLongDate(dateStr)}: ${status.fullLabel}`}
                                                            className={`admin-roster-cell admin-roster-cell-${status.tone}`}
                                                        >
                                                            {status.code}
                                                        </button>
                                                    </td>
                                                );
                                            })}
                                            <td className="text-right whitespace-nowrap px-3">
                                                <p className="text-[12.5px] font-semibold text-[var(--store-ink)]">{stats.shifts}d</p>
                                                <p className="text-[11px] text-[var(--store-muted)]">
                                                    {Math.round(stats.hours)}h{stats.leaves ? ` · ${stats.leaves}L` : ''}
                                                </p>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <th scope="row" className="admin-roster-sticky-col text-left text-[12px] font-medium text-[var(--store-muted)]">
                                        On shift
                                    </th>
                                    {coverageByDay.map((count, idx) => {
                                        const dateStr = `${monthPrefix}-${pad2(idx + 1)}`;
                                        const isSelected = dateStr === selectedDate;
                                        return (
                                            <td
                                                key={idx}
                                                className={`text-center text-[11.5px] font-semibold py-2 ${
                                                    count === 0 ? 'text-[var(--store-negative)]' : 'text-[var(--store-secondary)]'
                                                } ${isSelected ? 'admin-roster-col-selected' : ''}`}
                                            >
                                                {count}
                                            </td>
                                        );
                                    })}
                                    <td />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
