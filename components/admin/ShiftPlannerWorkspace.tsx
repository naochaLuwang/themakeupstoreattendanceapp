'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle,
    CalendarRange,
    ChevronLeft,
    ChevronRight,
    Clock,
    Copy,
    Eraser,
    Loader2,
    LockKeyhole,
    Save,
    Trash2,
    User as UserIcon,
    Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { publishShiftScheduleAction } from '@/app/actions/shifts';
import { shiftSnapshot, type ScheduleMutation, type ShiftState } from '@/lib/shifts/rules';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import ShiftPresetLibrary, {
    cleanPresetTime,
    getShiftTone,
    type ShiftPresetRow,
} from '@/components/admin/ShiftPresetLibrary';

interface EmployeeOption {
    id: string;
    full_name: string;
    store_id: string | null;
}

interface StoreOption {
    id: string;
    name: string | null;
}

interface ScheduleDay {
    day: number | null;
    weekday: number;
    start: string;
    end: string;
    active: boolean;
    label: string;
    id?: string;
    locked?: boolean;
}

interface LeaveRange {
    start_date: string;
    end_date: string;
}

interface ShiftPlannerWorkspaceProps {
    employees: EmployeeOption[];
    stores: StoreOption[];
    initialPresets: ShiftPresetRow[];
    todayDate: string;
}

type PendingAction =
    | { type: 'employee'; value: string }
    | { type: 'month'; delta: number }
    | { type: 'today' };

const WEEK_DAYS = [
    { short: 'SUN', index: 0 },
    { short: 'MON', index: 1 },
    { short: 'TUE', index: 2 },
    { short: 'WED', index: 3 },
    { short: 'THU', index: 4 },
    { short: 'FRI', index: 5 },
    { short: 'SAT', index: 6 },
];

function extractWallTime(timeString?: string | null, fallback = '10:00'): string {
    if (!timeString) return fallback;
    if (timeString.includes('T')) return timeString.split('T')[1].slice(0, 5);
    if (timeString.includes(' ')) return timeString.split(' ')[1].slice(0, 5);
    return fallback;
}

function pad2(value: number): string {
    return String(value).padStart(2, '0');
}

function buildEmptyMonth(year: number, month: number): ScheduleDay[] {
    const daysCount = new Date(year, month + 1, 0).getDate();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const blanks: ScheduleDay[] = Array.from({ length: firstDayIndex }, (_, idx) => ({
        day: null,
        weekday: idx,
        active: false,
        start: '10:00',
        end: '18:00',
        label: 'OFF',
    }));
    const days: ScheduleDay[] = Array.from({ length: daysCount }, (_, i) => {
        const day = i + 1;
        return {
            day,
            weekday: new Date(year, month, day).getDay(),
            start: '10:00',
            end: '18:00',
            active: false,
            label: 'OFF',
        };
    });
    return [...blanks, ...days];
}

function isDayDirty(day: ScheduleDay, loadedShifts: ShiftState[]): boolean {
    if (!day.day) return false;
    const old = loadedShifts.find(shift => shift.id === day.id);
    if (old && !day.active) return true;
    if (!old && day.active) return true;
    if (old && day.active) {
        return old.start_time.slice(11, 16) !== day.start
            || (old.end_time?.slice(11, 16) ?? '') !== day.end
            || (old.shift_label || 'Shift') !== day.label;
    }
    return false;
}

export default function ShiftPlannerWorkspace({
    employees,
    stores,
    initialPresets,
    todayDate,
}: ShiftPlannerWorkspaceProps) {
    const supabase = useMemo(() => createClient(), []);
    const [todayYear, todayMonth] = useMemo(() => {
        const [y, m] = todayDate.split('-').map(Number);
        return [y, m - 1];
    }, [todayDate]);

    const [presets, setPresets] = useState<ShiftPresetRow[]>(initialPresets);
    const [activePreset, setActivePreset] = useState<ShiftPresetRow | null>(initialPresets[0] ?? null);
    const [selectedStore, setSelectedStore] = useState('all');
    const [selectedEmp, setSelectedEmp] = useState('');
    const [currentMonth, setCurrentMonth] = useState(todayMonth);
    const [currentYear, setCurrentYear] = useState(todayYear);

    const [schedule, setSchedule] = useState<ScheduleDay[]>(() => buildEmptyMonth(todayYear, todayMonth));
    const [loadedShifts, setLoadedShifts] = useState<ShiftState[]>([]);
    const [approvedLeaves, setApprovedLeaves] = useState<LeaveRange[]>([]);
    const [loadedContext, setLoadedContext] = useState('');
    const [loading, setLoading] = useState(false);
    const [copyingPrev, setCopyingPrev] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const loadVersion = useRef(0);

    // In-app dialogs (no browser confirm())
    const clearDialogRef = useRef<HTMLDialogElement>(null);
    const [clearOpen, setClearOpen] = useState(false);
    const switchDialogRef = useRef<HTMLDialogElement>(null);
    const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

    const visibleEmployees = useMemo(
        () => (selectedStore === 'all' ? employees : employees.filter(emp => emp.store_id === selectedStore)),
        [employees, selectedStore]
    );

    const contextKey = `${selectedEmp}:${currentYear}:${currentMonth}`;
    const monthPrefix = `${currentYear}-${pad2(currentMonth + 1)}`;

    const applyShiftToDay = useCallback(
        (day: ScheduleDay): ScheduleDay => {
            if (!day.day || day.locked) return day;
            if (activePreset?.start_time && activePreset.end_time) {
                return {
                    ...day,
                    active: true,
                    start: cleanPresetTime(activePreset.start_time, '10:00'),
                    end: cleanPresetTime(activePreset.end_time, '18:00'),
                    label: activePreset.label || 'Shift',
                };
            }
            return { ...day, active: false, label: 'OFF' };
        },
        [activePreset]
    );

    const loadMonthData = useCallback(async () => {
        const version = ++loadVersion.current;
        setLoadedContext('');
        const baseDays = buildEmptyMonth(currentYear, currentMonth);

        if (!selectedEmp) {
            setLoadedShifts([]);
            setApprovedLeaves([]);
            setSchedule(baseDays);
            return;
        }

        setLoading(true);
        const start = `${monthPrefix}-01T00:00:00Z`;
        const end = new Date(Date.UTC(currentYear, currentMonth + 1, 1)).toISOString();
        const monthLastDay = `${monthPrefix}-${pad2(new Date(currentYear, currentMonth + 1, 0).getDate())}`;

        const [shiftsRes, leavesRes] = await Promise.all([
            supabase
                .from('shifts')
                .select('*')
                .eq('employee_id', selectedEmp)
                .gte('start_time', start)
                .lt('start_time', end),
            supabase
                .from('leave_requests')
                .select('start_date, end_date')
                .eq('employee_id', selectedEmp)
                .eq('status', 'approved')
                .lte('start_date', monthLastDay)
                .gte('end_date', `${monthPrefix}-01`),
        ]);

        if (version !== loadVersion.current) return;
        if (shiftsRes.error) {
            setLoading(false);
            toast.error(`Failed to load shifts: ${shiftsRes.error.message}`);
            return;
        }

        const existingShifts = shiftsRes.data ?? [];
        const hydrated = baseDays.map(day => {
            if (!day.day) return day;
            const datePrefix = `${monthPrefix}-${pad2(day.day)}`;
            const shift = existingShifts.find(row => row.start_time.startsWith(datePrefix));
            if (!shift) return day;
            return {
                ...day,
                id: shift.id,
                locked: Boolean(shift.attendance_started_at),
                active: true,
                start: extractWallTime(shift.start_time, '10:00'),
                end: extractWallTime(shift.end_time, '18:00'),
                label: shift.shift_label || 'Shift',
            };
        });

        setLoadedShifts(existingShifts);
        setApprovedLeaves(leavesRes.error ? [] : (leavesRes.data ?? []));
        setLoadedContext(`${selectedEmp}:${currentYear}:${currentMonth}`);
        setSchedule(hydrated);
        setLoading(false);
    }, [selectedEmp, currentMonth, currentYear, monthPrefix, supabase]);

    useEffect(() => {
        void loadMonthData();
    }, [loadMonthData]);

    useEffect(() => {
        const dialog = clearDialogRef.current;
        if (!dialog) return;
        if (clearOpen && !dialog.open) dialog.showModal();
        if (!clearOpen && dialog.open) dialog.close();
    }, [clearOpen]);

    useEffect(() => {
        const dialog = switchDialogRef.current;
        if (!dialog) return;
        if (pendingAction && !dialog.open) dialog.showModal();
        if (!pendingAction && dialog.open) dialog.close();
    }, [pendingAction]);

    const leaveDateSet = useMemo(() => {
        const set = new Set<string>();
        const daysCount = new Date(currentYear, currentMonth + 1, 0).getDate();
        for (let d = 1; d <= daysCount; d++) {
            const iso = `${monthPrefix}-${pad2(d)}`;
            if (approvedLeaves.some(leave => iso >= leave.start_date.slice(0, 10) && iso <= leave.end_date.slice(0, 10))) {
                set.add(iso);
            }
        }
        return set;
    }, [approvedLeaves, currentYear, currentMonth, monthPrefix]);

    const stats = useMemo(() => {
        const realDays = schedule.filter(d => d.day !== null);
        const activeShifts = realDays.filter(d => d.active);
        const lockedCount = realDays.filter(d => d.locked).length;
        const dirtyCount = loadedContext === contextKey
            ? realDays.filter(d => isDayDirty(d, loadedShifts)).length
            : 0;
        const totalHours = activeShifts.reduce((acc, curr) => {
            const [sH, sM] = curr.start.split(':').map(Number);
            const [eH, eM] = curr.end.split(':').map(Number);
            const diff = (eH + eM / 60) - (sH + sM / 60);
            return acc + (diff > 0 ? diff : diff + 24);
        }, 0);
        const daysOff = Math.max(0, realDays.length - activeShifts.length);

        return {
            hours: totalHours.toFixed(1),
            count: activeShifts.length,
            daysOff,
            avg: activeShifts.length > 0 ? (totalHours / activeShifts.length).toFixed(1) : '0.0',
            lockedCount,
            dirtyCount,
        };
    }, [schedule, loadedShifts, loadedContext, contextKey]);

    const applyActionImmediately = (action: PendingAction) => {
        if (action.type === 'employee') {
            setSelectedEmp(action.value);
        } else if (action.type === 'month') {
            const next = new Date(currentYear, currentMonth + action.delta, 1);
            setCurrentMonth(next.getMonth());
            setCurrentYear(next.getFullYear());
        } else {
            setCurrentMonth(todayMonth);
            setCurrentYear(todayYear);
        }
    };

    const requestNavigation = (action: PendingAction) => {
        if (stats.dirtyCount > 0) {
            setPendingAction(action);
            return;
        }
        applyActionImmediately(action);
    };

    const paintDay = (dayNum: number | null) => {
        if (dayNum === null || !selectedEmp || loading || isSaving) return;
        setSchedule(prev => prev.map(day => (day.day === dayNum ? applyShiftToDay(day) : day)));
    };

    const paintWeekday = (weekdayIndex: number) => {
        if (!selectedEmp || loading || isSaving) return;
        setSchedule(prev => prev.map(day => (day.day !== null && day.weekday === weekdayIndex ? applyShiftToDay(day) : day)));
    };

    const fillWeekdays = () => {
        if (!selectedEmp || loading || isSaving) return;
        if (!activePreset) {
            toast.error('Select a shift preset before filling weekdays.');
            return;
        }
        setSchedule(prev => prev.map(day => {
            if (!day.day || day.locked || day.weekday === 0 || day.weekday === 6) return day;
            return applyShiftToDay(day);
        }));
    };

    const fillAllOpenDays = () => {
        if (!selectedEmp || loading || isSaving) return;
        if (!activePreset) {
            toast.error('Select a shift preset first.');
            return;
        }
        setSchedule(prev => prev.map(day => (day.day && !day.locked && !day.active ? applyShiftToDay(day) : day)));
    };

    const copyPreviousMonth = async () => {
        if (!selectedEmp || loading || isSaving) return;
        setCopyingPrev(true);
        const prevDate = new Date(Date.UTC(currentYear, currentMonth - 1, 1));
        const prevStart = prevDate.toISOString();
        const prevEnd = new Date(Date.UTC(currentYear, currentMonth, 1)).toISOString();

        const { data, error } = await supabase
            .from('shifts')
            .select('*')
            .eq('employee_id', selectedEmp)
            .gte('start_time', prevStart)
            .lt('start_time', prevEnd);
        setCopyingPrev(false);

        if (error) {
            toast.error('Could not load the previous month’s schedule.');
            return;
        }
        if (!data?.length) {
            toast.error('No shifts found in the previous month to copy.');
            return;
        }

        const byDay = new Map<number, ShiftState>();
        for (const shift of data) {
            const dayNumber = Number(shift.start_time.slice(8, 10));
            if (dayNumber >= 1 && dayNumber <= 31) byDay.set(dayNumber, shift);
        }

        let applied = 0;
        setSchedule(prev => prev.map(day => {
            if (!day.day || day.locked) return day;
            const prevShift = byDay.get(day.day);
            if (!prevShift) return day;
            applied++;
            return {
                ...day,
                active: true,
                start: extractWallTime(prevShift.start_time, '10:00'),
                end: extractWallTime(prevShift.end_time, '18:00'),
                label: prevShift.shift_label || 'Shift',
            };
        }));
        toast.success(`Copied ${applied} shift${applied === 1 ? '' : 's'} into unlocked days.`);
    };

    const discardChanges = () => {
        void loadMonthData();
        toast.success('Unsaved changes discarded.');
    };

    const confirmClearAll = () => {
        setSchedule(prev => prev.map(day => (day.day && !day.locked ? { ...day, active: false, label: 'OFF' } : day)));
        setClearOpen(false);
        toast.success('Cleared unlocked days. Publish to apply changes.');
    };

    const handleSave = async () => {
        if (!selectedEmp || isSaving || loadedContext !== contextKey) return;
        setIsSaving(true);
        try {
            const changes: ScheduleMutation[] = [];
            for (const day of schedule) {
                if (!day.day) continue;
                const old = loadedShifts.find(shift => shift.id === day.id);
                if (old && !day.active) {
                    changes.push({ id: old.id, deleted: true });
                } else if (
                    day.active
                    && (!old
                        || old.start_time.slice(11, 16) !== day.start
                        || old.end_time?.slice(11, 16) !== day.end
                        || (old.shift_label || 'Shift') !== day.label)
                ) {
                    const date = `${monthPrefix}-${pad2(day.day)}`;
                    const start = new Date(`${date}T${day.start}:00Z`);
                    const end = new Date(`${date}T${day.end}:00Z`);
                    if (end <= start) end.setUTCDate(end.getUTCDate() + 1);
                    changes.push({
                        id: old?.id || crypto.randomUUID(),
                        employee_id: selectedEmp,
                        start_time: start.toISOString(),
                        end_time: end.toISOString(),
                        shift_label: day.label,
                        status: old?.status || 'scheduled',
                    });
                }
            }
            if (!changes.length) {
                toast.success('No schedule changes to publish.');
                return;
            }
            const result = await publishShiftScheduleAction(changes, loadedShifts.map(shiftSnapshot));
            if (!result.success) throw new Error(result.error);
            toast.success('Schedule published. Worked shifts remain locked.');
            await loadMonthData();
        } catch (error: unknown) {
            toast.error(error instanceof Error ? error.message : 'Could not publish the schedule.');
        } finally {
            setIsSaving(false);
        }
    };

    const monthTitle = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(
        new Date(currentYear, currentMonth, 1)
    );
    const canPublish = Boolean(selectedEmp) && !loading && !isSaving && loadedContext === contextKey && stats.dirtyCount > 0;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Shift planner"
                description="Plan monthly rosters, fill patterns quickly, and manage reusable shift presets"
                actions={
                    <>
                        <Link href="/admin/roaster" className="admin-btn-secondary">
                            <CalendarRange size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Roster calendar</span>
                        </Link>
                        <button
                            type="button"
                            onClick={() => void handleSave()}
                            disabled={!canPublish}
                            className="admin-btn-primary disabled:opacity-50"
                        >
                            {isSaving
                                ? <Loader2 size={15} className="motion-safe:animate-spin" aria-hidden="true" />
                                : <Save size={15} strokeWidth={1.7} aria-hidden="true" />}
                            <span>
                                {isSaving
                                    ? 'Publishing…'
                                    : stats.dirtyCount > 0
                                        ? `Publish (${stats.dirtyCount})`
                                        : 'Publish schedule'}
                            </span>
                        </button>
                    </>
                }
            />

            {/* KPI Strip */}
            <section aria-label="Schedule summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Planned shifts</span>
                        <Zap size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{selectedEmp ? stats.count : '—'}</p>
                    <p className="admin-kpi-meta">{selectedEmp ? `${stats.daysOff} days off` : 'Choose a staff member'}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Monthly hours</span>
                        <Clock size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{selectedEmp ? `${stats.hours}h` : '—'}</p>
                    <p className="admin-kpi-meta">{monthTitle}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Avg shift</span>
                        <CalendarRange size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{selectedEmp ? `${stats.avg}h` : '—'}</p>
                    <p className="admin-kpi-meta">per scheduled day</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Locked / Unsaved</span>
                        <LockKeyhole size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">
                        {selectedEmp ? `${stats.lockedCount} / ${stats.dirtyCount}` : '—'}
                    </p>
                    <p className="admin-kpi-meta">
                        {stats.dirtyCount > 0 ? 'Publish to save changes' : 'All changes saved'}
                    </p>
                </div>
            </section>

            {/* Main 2/3 Planner + 1/3 Library (calendar first on mobile) */}
            <div className="admin-overview-grid">
                <section aria-label="Monthly roster planner" className="admin-surface-card min-w-0">
                    {/* Controls Toolbar */}
                    <div className="space-y-3 px-[18px] py-4 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => requestNavigation({ type: 'month', delta: -1 })}
                                    disabled={isSaving}
                                    aria-label="Previous month"
                                    className="admin-icon-button border border-[var(--store-border)] bg-[var(--store-surface)]"
                                >
                                    <ChevronLeft size={16} aria-hidden="true" />
                                </button>
                                <h2 className="text-[16px] font-semibold text-[var(--store-ink)] min-w-[140px] text-center">
                                    {monthTitle}
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => requestNavigation({ type: 'month', delta: 1 })}
                                    disabled={isSaving}
                                    aria-label="Next month"
                                    className="admin-icon-button border border-[var(--store-border)] bg-[var(--store-surface)]"
                                >
                                    <ChevronRight size={16} aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => requestNavigation({ type: 'today' })}
                                    disabled={isSaving || (currentMonth === todayMonth && currentYear === todayYear)}
                                    className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)] disabled:opacity-50"
                                >
                                    Today
                                </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                                {stores.length > 1 && (
                                    <select
                                        value={selectedStore}
                                        onChange={event => {
                                            const nextStore = event.target.value;
                                            setSelectedStore(nextStore);
                                            if (
                                                nextStore !== 'all'
                                                && selectedEmp
                                                && employees.find(e => e.id === selectedEmp)?.store_id !== nextStore
                                            ) {
                                                requestNavigation({ type: 'employee', value: '' });
                                            }
                                        }}
                                        aria-label="Filter employees by branch"
                                        className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                                    >
                                        <option value="all">All branches</option>
                                        {stores.map(store => (
                                            <option key={store.id} value={store.id}>{store.name || 'Store'}</option>
                                        ))}
                                    </select>
                                )}

                                <div className="relative flex-1 sm:flex-initial min-w-[180px]">
                                    <UserIcon
                                        size={14}
                                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--store-muted)]"
                                        aria-hidden="true"
                                    />
                                    <select
                                        value={selectedEmp}
                                        disabled={isSaving}
                                        onChange={event => requestNavigation({ type: 'employee', value: event.target.value })}
                                        aria-label="Staff member to schedule"
                                        className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] pl-9 pr-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                                    >
                                        <option value="">Select staff member…</option>
                                        {visibleEmployees.map(emp => (
                                            <option key={emp.id} value={emp.id}>{emp.full_name}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>

                        {/* Brush Bar & Bulk Tools */}
                        <div className={`flex flex-wrap items-center justify-between gap-2 ${!selectedEmp || loading ? 'opacity-60' : ''}`}>
                            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Active shift brush">
                                {presets.map(preset => {
                                    const selected = activePreset?.id === preset.id;
                                    const tone = getShiftTone(preset.label || 'Shift');
                                    return (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            disabled={!selectedEmp || loading}
                                            aria-pressed={selected}
                                            onClick={() => setActivePreset(preset)}
                                            className={`admin-filter-tab border ${
                                                selected
                                                    ? 'border-[var(--store-accent)] bg-[var(--store-accent-soft)] text-[var(--store-accent-ink)]'
                                                    : 'border-[var(--store-border)] bg-[var(--store-surface)] text-[var(--store-secondary)]'
                                            }`}
                                        >
                                            <span className={`admin-tone-dot admin-tone-dot-${tone}`} aria-hidden="true" />
                                            <span>{preset.label || 'Shift'}</span>
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    disabled={!selectedEmp || loading}
                                    aria-pressed={!activePreset}
                                    onClick={() => setActivePreset(null)}
                                    className={`admin-filter-tab border ${
                                        !activePreset
                                            ? 'border-[var(--store-negative)] bg-[var(--store-negative-soft)] text-[var(--store-negative)]'
                                            : 'border-[var(--store-border)] bg-[var(--store-surface)] text-[var(--store-secondary)]'
                                    }`}
                                >
                                    <Eraser size={13} aria-hidden="true" />
                                    <span>Eraser</span>
                                </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={!selectedEmp || loading || isSaving || !activePreset}
                                    onClick={fillWeekdays}
                                    className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)] disabled:opacity-50"
                                >
                                    Fill Mon–Fri
                                </button>
                                <button
                                    type="button"
                                    disabled={!selectedEmp || loading || isSaving || !activePreset}
                                    onClick={fillAllOpenDays}
                                    className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)] disabled:opacity-50"
                                >
                                    Fill empty
                                </button>
                                <button
                                    type="button"
                                    disabled={!selectedEmp || loading || isSaving || copyingPrev}
                                    onClick={() => void copyPreviousMonth()}
                                    className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)] disabled:opacity-50"
                                >
                                    <Copy size={13} aria-hidden="true" />
                                    <span>{copyingPrev ? 'Copying…' : 'Copy prev month'}</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={!selectedEmp || loading || isSaving}
                                    onClick={() => setClearOpen(true)}
                                    className="admin-filter-tab border border-[var(--store-border)] bg-[var(--store-surface)] text-[var(--store-negative)] disabled:opacity-50"
                                >
                                    <Trash2 size={13} aria-hidden="true" />
                                    <span>Clear</span>
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Calendar Grid */}
                    <div className="p-4 overflow-x-auto">
                        {!selectedEmp ? (
                            <div className="py-16 px-4 text-center">
                                <CalendarRange size={24} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                                <p className="text-[14px] font-medium text-[var(--store-ink)]">Select a staff member to plan</p>
                                <p className="mt-1 text-[13px] text-[var(--store-muted)]">
                                    Pick someone above, choose a shift preset, and click days or weekday headers to fill the month.
                                </p>
                            </div>
                        ) : loading ? (
                            <div className="py-16 flex flex-col items-center justify-center gap-3">
                                <Loader2 size={22} className="motion-safe:animate-spin text-[var(--store-muted)]" aria-hidden="true" />
                                <p className="text-[13px] text-[var(--store-muted)]">Loading shifts for {monthTitle}…</p>
                            </div>
                        ) : (
                            <div className="min-w-[560px] space-y-1.5">
                                {/* Clickable Weekday Column Headers */}
                                <div className="grid grid-cols-7 gap-1.5">
                                    {WEEK_DAYS.map(wd => (
                                        <button
                                            key={wd.short}
                                            type="button"
                                            onClick={() => paintWeekday(wd.index)}
                                            disabled={isSaving}
                                            title={
                                                activePreset
                                                    ? `Apply “${activePreset.label || 'Shift'}” to every ${wd.short}`
                                                    : `Mark every ${wd.short} OFF`
                                            }
                                            className="rounded-md py-1.5 text-center text-[11.5px] font-medium text-[var(--store-muted)] hover:bg-[var(--store-raised)] hover:text-[var(--store-ink)] transition-colors"
                                        >
                                            {wd.short}
                                        </button>
                                    ))}
                                </div>

                                <div className="admin-schedule-grid">
                                    {schedule.map((day, index) => {
                                        if (day.day === null) {
                                            return <div key={`blank-${index}`} aria-hidden="true" />;
                                        }
                                        const iso = `${monthPrefix}-${pad2(day.day)}`;
                                        const isToday = iso === todayDate;
                                        const onLeave = leaveDateSet.has(iso);
                                        const dirty = isDayDirty(day, loadedShifts);
                                        const tone = getShiftTone(day.label);
                                        const statusLabel = day.locked
                                            ? `${day.day}: ${day.label} (${day.start}–${day.end}), worked and locked`
                                            : day.active
                                                ? `${day.day}: ${day.label} (${day.start}–${day.end})${onLeave ? ', on approved leave' : ''}`
                                                : `${day.day}: OFF${onLeave ? ', approved leave' : ''}`;

                                        return (
                                            <button
                                                key={iso}
                                                type="button"
                                                disabled={day.locked || isSaving}
                                                aria-label={statusLabel}
                                                title={day.locked ? 'Attendance started; shift is locked.' : onLeave ? 'Approved leave on this date.' : undefined}
                                                onClick={() => paintDay(day.day)}
                                                className={[
                                                    'admin-schedule-cell',
                                                    day.active ? `admin-schedule-cell-${tone}` : '',
                                                    isToday ? 'admin-schedule-today' : '',
                                                    day.locked ? 'opacity-80 cursor-not-allowed' : '',
                                                ].filter(Boolean).join(' ')}
                                            >
                                                <div className="flex items-center justify-between w-full gap-1">
                                                    <span className="text-[12px] font-semibold leading-none">{day.day}</span>
                                                    <span className="flex items-center gap-1">
                                                        {dirty && <span className="admin-schedule-dirty-dot" title="Unsaved change" aria-hidden="true" />}
                                                        {day.locked && <LockKeyhole size={11} aria-hidden="true" />}
                                                    </span>
                                                </div>

                                                {onLeave && (
                                                    <span className="admin-schedule-leave-tag">Leave</span>
                                                )}

                                                {day.active ? (
                                                    <div className="w-full text-left mt-auto space-y-0.5">
                                                        <p className="text-[11.5px] font-semibold leading-tight truncate">{day.label}</p>
                                                        <p className="text-[11px] opacity-80 leading-none">{day.start}–{day.end}</p>
                                                    </div>
                                                ) : (
                                                    <span className="text-[11px] text-[var(--store-muted)] mt-auto">OFF</span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Footer / Save Bar */}
                    <div className="px-[18px] py-3.5 border-t border-[var(--store-border)] bg-[var(--store-canvas)] flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[12.5px] text-[var(--store-muted)]">
                            {stats.dirtyCount > 0
                                ? `${stats.dirtyCount} unsaved change${stats.dirtyCount === 1 ? '' : 's'} · Worked shifts remain locked.`
                                : 'Tip: click a weekday header (MON–SUN) to fill that entire column. Worked shifts are locked.'}
                        </p>
                        {selectedEmp && stats.dirtyCount > 0 && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={discardChanges}
                                    className="admin-btn-secondary"
                                >
                                    Discard
                                </button>
                                <button
                                    type="button"
                                    disabled={!canPublish}
                                    onClick={() => void handleSave()}
                                    className="admin-btn-primary"
                                >
                                    {isSaving && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                                    <span>Publish ({stats.dirtyCount})</span>
                                </button>
                            </div>
                        )}
                    </div>
                </section>

                {/* Shared Shift Library */}
                <ShiftPresetLibrary
                    presets={presets}
                    activePresetId={activePreset?.id ?? null}
                    onSelectPreset={setActivePreset}
                    onPresetsChange={setPresets}
                    disabled={isSaving}
                />
            </div>

            {/* Clear Unlocked Days Confirmation Dialog */}
            <dialog
                ref={clearDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="clear-schedule-title"
                onCancel={() => setClearOpen(false)}
                onClose={() => setClearOpen(false)}
                onClick={event => {
                    if (event.target === event.currentTarget) setClearOpen(false);
                }}
            >
                <div className="admin-command-card p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={20} className="text-[var(--store-negative)] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <h2 id="clear-schedule-title" className="admin-section-title">Clear unlocked shifts?</h2>
                            <p className="text-[13px] text-[var(--store-muted)] mt-1">
                                Every unworked day in {monthTitle} will be marked OFF in this draft. Worked shifts stay locked, and nothing changes in the database until you publish.
                            </p>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                        <button type="button" onClick={() => setClearOpen(false)} className="admin-btn-secondary">Cancel</button>
                        <button type="button" onClick={confirmClearAll} className="admin-btn-danger">Clear unlocked</button>
                    </div>
                </div>
            </dialog>

            {/* Unsaved Changes Navigation Guard Dialog */}
            <dialog
                ref={switchDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="unsaved-schedule-title"
                onCancel={() => setPendingAction(null)}
                onClose={() => setPendingAction(null)}
                onClick={event => {
                    if (event.target === event.currentTarget) setPendingAction(null);
                }}
            >
                <div className="admin-command-card p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={20} className="text-[var(--store-warning)] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <h2 id="unsaved-schedule-title" className="admin-section-title">Discard unsaved changes?</h2>
                            <p className="text-[13px] text-[var(--store-muted)] mt-1">
                                You have {stats.dirtyCount} unpublished shift change{stats.dirtyCount === 1 ? '' : 's'} for {monthTitle}. Continuing will discard them.
                            </p>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--store-border)]">
                        <button type="button" onClick={() => setPendingAction(null)} className="admin-btn-secondary">Stay &amp; keep editing</button>
                        <button
                            type="button"
                            onClick={() => {
                                const action = pendingAction;
                                setPendingAction(null);
                                if (action) applyActionImmediately(action);
                            }}
                            className="admin-btn-danger"
                        >
                            Discard &amp; continue
                        </button>
                    </div>
                </div>
            </dialog>
        </div>
    );
}
