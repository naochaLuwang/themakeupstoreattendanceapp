'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    BarChart3,
    Calendar,
    ChevronLeft,
    ChevronRight,
    Clock,
    Grid3x3,
    PieChart,
    RefreshCw,
    TrendingUp,
} from 'lucide-react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    Line,
    LineChart,
    Pie,
    PieChart as RePieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { getAttendanceDate } from '@/lib/attendance/date';
import {
    MONTH_RE,
    addMonth,
    buildEmployeeMonthReport,
    formatMonthLabel,
    parseMonthBounds,
    type ConsolidatedAttendanceRow,
    type ConsolidatedLeaveRow,
    type ConsolidatedShiftRow,
} from '@/lib/admin/consolidated-report';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

interface EmployeeOption {
    id: string;
    full_name: string | null;
}

interface MonthlyTotalRow {
    name: string;
    hours: number;
}

interface PunctualityRow {
    name: string;
    Early: number;
    'On time': number;
    Late: number;
}

interface DonutSlice {
    name: string;
    value: number;
    color: string;
}

interface HeatmapRow {
    id: string;
    name: string;
    cells: Array<{ day: number; hours: number }>;
}

const CHART_COLORS = [
    '#704858', '#23734f', '#3d6287', '#8b5e17', '#6d5c8c', '#4f7a7d',
    '#9a5c5c', '#5b7a44', '#7a6370', '#48798a', '#8d7355', '#687064',
];

export default function AttendanceGraphs() {
    const supabase = useMemo(() => createClient(), []);
    const currentMonth = useMemo(() => getAttendanceDate().slice(0, 7), []);
    const todayIst = useMemo(() => getAttendanceDate(), []);

    const [selectedMonth, setSelectedMonth] = useState(currentMonth);
    const [loading, setLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const [employees, setEmployees] = useState<EmployeeOption[]>([]);
    const [monthlyTotals, setMonthlyTotals] = useState<MonthlyTotalRow[]>([]);
    const [dailyTrend, setDailyTrend] = useState<Array<Record<string, number | string>>>([]);
    const [punctuality, setPunctuality] = useState<PunctualityRow[]>([]);
    const [donut, setDonut] = useState<DonutSlice[]>([]);
    const [weeklyTrend, setWeeklyTrend] = useState<Array<Record<string, number | string>>>([]);
    const [heatmap, setHeatmap] = useState<HeatmapRow[]>([]);
    const [daysInMonth, setDaysInMonth] = useState<number>(30);

    const fetchAllData = useCallback(async () => {
        setLoading(true);
        setErrorMessage(null);
        const bounds = parseMonthBounds(selectedMonth);
        setDaysInMonth(bounds.daysInMonth);

        const [profilesRes, shiftsRes, attRes, leavesRes] = await Promise.all([
            supabase.from('profiles').select('id, full_name').eq('role', 'employee').order('full_name'),
            supabase
                .from('shifts')
                .select('id, employee_id, start_time, end_time, shift_label')
                .gte('start_time', bounds.shiftStartIso)
                .lt('start_time', bounds.shiftEndIso),
            supabase
                .from('attendance')
                .select('id, employee_id, shift_id, check_in, check_out')
                .gte('check_in', bounds.attendanceStartIso)
                .lt('check_in', bounds.attendanceEndIso),
            supabase
                .from('leave_requests')
                .select('id, employee_id, start_date, end_date, reason')
                .eq('status', 'approved')
                .lte('start_date', bounds.endDate)
                .gte('end_date', bounds.startDate),
        ]);

        const firstErr = profilesRes.error ?? shiftsRes.error ?? attRes.error ?? leavesRes.error;
        if (firstErr) {
            setErrorMessage(firstErr.message || 'Could not load attendance graph data.');
            setLoading(false);
            return;
        }

        const empList: EmployeeOption[] = (profilesRes.data ?? []).map((p) => ({
            id: p.id,
            full_name: p.full_name?.trim() || 'Unnamed staff',
        }));
        const allShifts = (shiftsRes.data ?? []) as ConsolidatedShiftRow[];
        const allAttendance = (attRes.data ?? []) as ConsolidatedAttendanceRow[];
        const allLeaves = (leavesRes.data ?? []) as ConsolidatedLeaveRow[];

        const shiftsByEmp = new Map<string, ConsolidatedShiftRow[]>();
        for (const s of allShifts) {
            if (!s.employee_id) continue;
            const list = shiftsByEmp.get(s.employee_id) ?? [];
            list.push(s);
            shiftsByEmp.set(s.employee_id, list);
        }

        const attByEmp = new Map<string, ConsolidatedAttendanceRow[]>();
        for (const a of allAttendance) {
            const list = attByEmp.get(a.employee_id) ?? [];
            list.push(a);
            attByEmp.set(a.employee_id, list);
        }

        const leavesByEmp = new Map<string, ConsolidatedLeaveRow[]>();
        for (const l of allLeaves) {
            const list = leavesByEmp.get(l.employee_id) ?? [];
            list.push(l);
            leavesByEmp.set(l.employee_id, list);
        }

        let presentTotal = 0;
        let absentTotal = 0;
        let leaveTotal = 0;
        let offTotal = 0;

        const totalsOut: MonthlyTotalRow[] = [];
        const punctOut: PunctualityRow[] = [];
        const heatOut: HeatmapRow[] = [];
        const dailyByEmp: Array<Record<string, number | string>> = Array.from(
            { length: bounds.daysInMonth },
            (_, idx) => ({ day: String(idx + 1) }),
        );
        const weekCount = Math.ceil(bounds.daysInMonth / 7);
        const weeklyByEmp: Array<Record<string, number | string>> = Array.from(
            { length: weekCount },
            (_, idx) => ({ week: `W${idx + 1}` }),
        );

        for (const emp of empList) {
            const report = buildEmployeeMonthReport(
                selectedMonth,
                shiftsByEmp.get(emp.id) ?? [],
                attByEmp.get(emp.id) ?? [],
                leavesByEmp.get(emp.id) ?? [],
                todayIst,
            );
            const name = emp.full_name || 'Staff';
            totalsOut.push({
                name,
                hours: Math.round((report.summary.totalWorkedMin / 60) * 10) / 10,
            });

            let early = 0;
            let onTime = 0;
            let late = 0;
            const cells: Array<{ day: number; hours: number }> = [];

            report.rows.forEach((row, dayIdx) => {
                const hrs = Math.round((row.workedMin / 60) * 100) / 100;
                dailyByEmp[dayIdx][emp.id] = hrs;
                const wkIdx = Math.floor(dayIdx / 7);
                weeklyByEmp[wkIdx][emp.id] = Math.round((Number(weeklyByEmp[wkIdx][emp.id] ?? 0) + hrs) * 100) / 100;
                cells.push({ day: dayIdx + 1, hours: hrs });

                if (row.sessionsCount > 0) {
                    presentTotal++;
                    if (row.earlyInMin >= 5) early++;
                    else if (row.lateInMin >= 1) late++;
                    else onTime++;
                } else if (row.status === 'absent') {
                    absentTotal++;
                } else if (row.status === 'leave') {
                    leaveTotal++;
                } else if (row.status === 'off') {
                    offTotal++;
                }
            });

            punctOut.push({ name, Early: early, 'On time': onTime, Late: late });
            heatOut.push({ id: emp.id, name, cells });
        }

        setEmployees(empList);
        setMonthlyTotals(totalsOut.sort((a, b) => b.hours - a.hours));
        setDailyTrend(dailyByEmp);
        setWeeklyTrend(weeklyByEmp);
        setPunctuality(punctOut);
        setHeatmap(heatOut);
        setDonut(
            [
                { name: 'Present', value: presentTotal, color: 'var(--store-positive)' },
                { name: 'Absent', value: absentTotal, color: 'var(--store-negative)' },
                { name: 'Leave', value: leaveTotal, color: 'var(--store-accent)' },
                { name: 'Off', value: offTotal, color: 'var(--store-border)' },
            ].filter((slice) => slice.value > 0),
        );
        setLoading(false);
    }, [selectedMonth, supabase, todayIst]);

    useEffect(() => {
        void fetchAllData();
    }, [fetchAllData]);

    const maxHours = useMemo(() => {
        let max = 1;
        for (const row of heatmap) {
            for (const cell of row.cells) {
                if (cell.hours > max) max = cell.hours;
            }
        }
        return max;
    }, [heatmap]);

    const totalHoursAll = useMemo(
        () => Math.round(monthlyTotals.reduce((sum, row) => sum + row.hours, 0)),
        [monthlyTotals],
    );
    const totalLateAll = useMemo(
        () => punctuality.reduce((sum, row) => sum + row.Late, 0),
        [punctuality],
    );
    const totalPresentSlice = donut.find((d) => d.name === 'Present')?.value ?? 0;

    const heatIntensityClass = (hours: number) => {
        if (hours <= 0) return 'bg-[var(--store-raised)] text-[var(--store-muted)]';
        const r = Math.min(hours / maxHours, 1);
        if (r < 0.25) return 'bg-indigo-200';
        if (r < 0.5) return 'bg-indigo-400';
        if (r < 0.75) return 'bg-indigo-600';
        return 'bg-indigo-800';
    };

    const monthLabel = formatMonthLabel(selectedMonth);

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Attendance graphs"
                description="Visual hours, punctuality, leave mix, and daily coverage trends (IST)."
                meta={
                    <span className="admin-status-chip admin-status-neutral">
                        <Calendar size={13} aria-hidden />
                        {monthLabel}
                    </span>
                }
                actions={
                    <div
                        className="inline-flex items-center rounded-lg border"
                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                    >
                        <button
                            type="button"
                            onClick={() => setSelectedMonth((m) => addMonth(m, -1))}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-l-lg hover:bg-[var(--store-raised)]"
                            aria-label="Previous month"
                        >
                            <ChevronLeft size={16} />
                        </button>
                        <input
                            type="month"
                            value={selectedMonth}
                            onChange={(e) => {
                                if (MONTH_RE.test(e.target.value)) setSelectedMonth(e.target.value);
                            }}
                            aria-label="Select month"
                            className="border-x px-3 text-sm font-medium outline-none"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'transparent',
                                color: 'var(--store-ink)',
                            }}
                        />
                        <button
                            type="button"
                            onClick={() => setSelectedMonth((m) => addMonth(m, 1))}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-r-lg hover:bg-[var(--store-raised)]"
                            aria-label="Next month"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>
                }
            />

            {errorMessage && (
                <div
                    role="alert"
                    className="admin-surface-card flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                    style={{
                        borderColor: 'var(--store-negative)',
                        background: 'var(--store-negative-soft)',
                        color: 'var(--store-negative)',
                    }}
                >
                    <span className="flex items-center gap-2">
                        <AlertTriangle size={16} aria-hidden />
                        {errorMessage}
                    </span>
                    <button type="button" onClick={() => void fetchAllData()} className="admin-btn-secondary">
                        <RefreshCw size={14} aria-hidden />
                        Retry
                    </button>
                </div>
            )}

            {/* KPI Strip */}
            <section className="admin-kpi-grid" aria-label="Monthly graph summary">
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Total team hours</span><Clock size={15} aria-hidden /></div>
                    <div className="admin-kpi-value">{loading ? '—' : `${totalHoursAll}h`}</div>
                    <div className="admin-kpi-meta">{monthLabel}</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Active employees</span><BarChart3 size={15} aria-hidden /></div>
                    <div className="admin-kpi-value">{loading ? '—' : employees.length}</div>
                    <div className="admin-kpi-meta">Included in charts</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Present days</span><TrendingUp size={15} aria-hidden /></div>
                    <div className="admin-kpi-value" style={{ color: 'var(--store-positive)' }}>{loading ? '—' : totalPresentSlice}</div>
                    <div className="admin-kpi-meta">Completed & active shifts</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Late check-ins</span><AlertTriangle size={15} aria-hidden /></div>
                    <div className="admin-kpi-value" style={{ color: totalLateAll > 0 ? 'var(--store-warning)' : 'var(--store-ink)' }}>
                        {loading ? '—' : totalLateAll}
                    </div>
                    <div className="admin-kpi-meta">vs IST shift schedule</div>
                </div>
            </section>

            {loading ? (
                <div className="space-y-4" aria-busy="true" aria-label="Loading attendance graphs">
                    <div className="h-64 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                    <div className="h-64 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                </div>
            ) : (
                <div className="space-y-5">
                    <GraphCard icon={<BarChart3 size={16} aria-hidden />} title="Total hours by employee" subtitle={`Completed & active hours across ${monthLabel}`}>
                        <ResponsiveContainer width="100%" height={Math.max(220, employees.length * 38)}>
                            <BarChart data={monthlyTotals} layout="vertical" barCategoryGap={6}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                <XAxis type="number" tickFormatter={(v: number) => `${v}h`} />
                                <YAxis type="category" dataKey="name" width={120} />
                                <Tooltip formatter={(value) => [`${Number(value ?? 0).toFixed(1)}h`, 'Total hours']} />
                                <Bar dataKey="hours" radius={[0, 6, 6, 0]}>
                                    {monthlyTotals.map((entry) => (
                                        <Cell key={entry.name} fill="var(--store-accent)" />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </GraphCard>

                    <GraphCard icon={<TrendingUp size={16} aria-hidden />} title="Daily hours trend" subtitle="Hours worked per day for each employee">
                        <ResponsiveContainer width="100%" height={300}>
                            <LineChart data={dailyTrend}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="day" interval={3} />
                                <YAxis tickFormatter={(v: number) => `${v}h`} />
                                <Tooltip />
                                <Legend formatter={(value: string) => employees.find((e) => e.id === value)?.full_name ?? value} />
                                {employees.map((emp, idx) => (
                                    <Line
                                        key={emp.id}
                                        type="monotone"
                                        dataKey={emp.id}
                                        name={emp.full_name ?? emp.id}
                                        stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                                        strokeWidth={2}
                                        dot={false}
                                        activeDot={{ r: 4 }}
                                    />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                    </GraphCard>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <GraphCard icon={<Clock size={16} aria-hidden />} title="Punctuality breakdown" subtitle="Early (≥5m), on time, and late days per employee">
                            <ResponsiveContainer width="100%" height={Math.max(240, employees.length * 36)}>
                                <BarChart data={punctuality} layout="vertical" barCategoryGap={6}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                    <XAxis type="number" />
                                    <YAxis type="category" dataKey="name" width={110} />
                                    <Tooltip />
                                    <Legend />
                                    <Bar dataKey="Early" fill="var(--store-positive)" />
                                    <Bar dataKey="On time" fill="var(--store-accent)" />
                                    <Bar dataKey="Late" fill="var(--store-warning)" radius={[0, 4, 4, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </GraphCard>

                        <GraphCard icon={<PieChart size={16} aria-hidden />} title="Attendance mix" subtitle="Present, absent, leave, and off days combined">
                            <ResponsiveContainer width="100%" height={280}>
                                <RePieChart>
                                    <Pie data={donut} cx="50%" cy="50%" innerRadius={60} outerRadius={96} paddingAngle={3} dataKey="value">
                                        {donut.map((entry) => (
                                            <Cell key={entry.name} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                    <Legend
                                        formatter={(value: string) => {
                                            const total = donut.reduce((sum, d) => sum + d.value, 0);
                                            const entry = donut.find((d) => d.name === value);
                                            const pct = entry && total > 0 ? ((entry.value / total) * 100).toFixed(1) : '0';
                                            return `${value} (${pct}%)`;
                                        }}
                                    />
                                </RePieChart>
                            </ResponsiveContainer>
                        </GraphCard>
                    </div>

                    <GraphCard icon={<TrendingUp size={16} aria-hidden />} title="Weekly hours trend" subtitle="Total hours per week for each employee">
                        <ResponsiveContainer width="100%" height={260}>
                            <LineChart data={weeklyTrend}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="week" />
                                <YAxis tickFormatter={(v: number) => `${v}h`} />
                                <Tooltip />
                                <Legend formatter={(value: string) => employees.find((e) => e.id === value)?.full_name ?? value} />
                                {employees.map((emp, idx) => (
                                    <Line
                                        key={emp.id}
                                        type="monotone"
                                        dataKey={emp.id}
                                        name={emp.full_name ?? emp.id}
                                        stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                                        strokeWidth={2}
                                        dot={{ r: 3 }}
                                    />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                    </GraphCard>

                    <GraphCard icon={<Grid3x3 size={16} aria-hidden />} title="Hours heatmap" subtitle="Darker cells indicate more hours worked that day">
                        <div className="admin-hours-heatmap overflow-x-auto pb-2">
                            <div
                                className="inline-grid gap-1"
                                style={{ gridTemplateColumns: `128px repeat(${daysInMonth}, 34px)` }}
                            >
                                <div />
                                {Array.from({ length: daysInMonth }, (_, i) => (
                                    <div key={i} className="pb-1 text-center text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                        {i + 1}
                                    </div>
                                ))}
                                {heatmap.map((row) => (
                                    <Fragment key={row.id}>
                                        <div className="flex items-center truncate pr-2 text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                                            {row.name}
                                        </div>
                                        {row.cells.map((cell) => (
                                            <div
                                                key={cell.day}
                                                className={`flex aspect-square items-center justify-center rounded text-[10px] font-medium ${heatIntensityClass(cell.hours)}`}
                                                title={`${row.name} — Day ${cell.day}: ${cell.hours.toFixed(1)}h`}
                                            >
                                                {cell.hours > 0 ? cell.hours.toFixed(1) : ''}
                                            </div>
                                        ))}
                                    </Fragment>
                                ))}
                            </div>
                        </div>
                    </GraphCard>
                </div>
            )}
        </div>
    );
}

function GraphCard({
    icon,
    title,
    subtitle,
    children,
}: {
    icon: React.ReactNode;
    title: string;
    subtitle: string;
    children: React.ReactNode;
}) {
    return (
        <section className="admin-surface-card">
            <div className="admin-surface-head">
                <div className="flex items-center gap-3">
                    <span className="admin-staff-avatar" aria-hidden>{icon}</span>
                    <div>
                        <h2 className="admin-section-title">{title}</h2>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>{subtitle}</p>
                    </div>
                </div>
            </div>
            <div className="p-4">{children}</div>
        </section>
    );
}
