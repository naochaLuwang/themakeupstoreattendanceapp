'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    AlertTriangle,
    Calendar,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    FileDown,
    RefreshCw,
    RotateCcw,
    Search,
    TrendingUp,
    User,
    Users,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { createClient } from '@/lib/supabase/client';
import { downloadCsv } from '@/lib/store-ops/export';
import {
    MONTH_RE,
    addMonth,
    buildEmployeeMonthReport,
    buildTeamMonthSummary,
    formatDurationMinutes,
    formatMonthLabel,
    parseMonthBounds,
    type ConsolidatedAttendanceRow,
    type ConsolidatedEmployee,
    type ConsolidatedLeaveRow,
    type ConsolidatedShiftRow,
    type ConsolidatedStore,
    type DayStatus,
    type EmployeeMonthReport,
    type TeamSummaryRow,
} from '@/lib/admin/consolidated-report';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

type ViewMode = 'employee' | 'team';
type DayFilter = 'all' | 'worked' | 'late' | 'overtime' | 'absent' | 'leave' | 'off';
type TeamSort = 'name' | 'worked' | 'overtime' | 'late';

interface ConsolidatedReportWorkspaceProps {
    employees: ConsolidatedEmployee[];
    stores: ConsolidatedStore[];
    initialMonth: string;
    todayIst: string;
}

const STATUS_META: Record<DayStatus, { label: string; className: string }> = {
    on_time: { label: 'On time', className: 'admin-status-positive' },
    late: { label: 'Late', className: 'admin-status-warning' },
    active: { label: 'Active', className: 'admin-status-info' },
    absent: { label: 'Absent', className: 'admin-status-negative' },
    leave: { label: 'Leave', className: 'admin-status-accent' },
    off: { label: 'Off', className: 'admin-status-neutral' },
    upcoming: { label: 'Scheduled', className: 'admin-status-neutral' },
};

function employeeLabel(employee: ConsolidatedEmployee): string {
    return employee.full_name?.trim() || employee.username?.trim() || 'Unnamed staff';
}

function safeFilePart(input: string): string {
    return input.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'report';
}

export default function ConsolidatedReportWorkspace({
    employees,
    stores,
    initialMonth,
    todayIst,
}: ConsolidatedReportWorkspaceProps) {
    const supabase = useMemo(() => createClient(), []);
    const searchParams = useSearchParams();

    const initialBranch = searchParams.get('branch') ?? 'all';
    const initialViewParam = searchParams.get('view');
    const initialView: ViewMode = initialViewParam === 'team' ? 'team' : 'employee';
    const initialMonthParam = searchParams.get('month');
    const validInitialMonth = initialMonthParam && MONTH_RE.test(initialMonthParam) ? initialMonthParam : initialMonth;
    const initialEmpParam = searchParams.get('employee');
    const firstValidEmp =
        (initialEmpParam && employees.some((e) => e.id === initialEmpParam) ? initialEmpParam : null) ??
        employees.find((e) => e.role === 'employee')?.id ??
        employees[0]?.id ??
        '';

    const [viewMode, setViewMode] = useState<ViewMode>(initialView);
    const [selectedBranch, setSelectedBranch] = useState<string>(
        initialBranch !== 'all' && stores.some((s) => s.id === initialBranch) ? initialBranch : 'all',
    );
    const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(firstValidEmp);
    const [selectedMonth, setSelectedMonth] = useState<string>(validInitialMonth);
    const [dayFilter, setDayFilter] = useState<DayFilter>('all');
    const [teamSearch, setTeamSearch] = useState<string>('');
    const [teamSort, setTeamSort] = useState<TeamSort>('name');

    const [employeeReport, setEmployeeReport] = useState<EmployeeMonthReport | null>(null);
    const [teamRows, setTeamRows] = useState<TeamSummaryRow[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const requestIdRef = useRef(0);

    const storeNameMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const store of stores) {
            if (store.name) map.set(store.id, store.name);
        }
        return map;
    }, [stores]);

    const branchEmployees = useMemo(() => {
        if (selectedBranch === 'all') return employees;
        return employees.filter((e) => e.store_id === selectedBranch);
    }, [employees, selectedBranch]);

    const activeEmployee = useMemo(
        () => branchEmployees.find((e) => e.id === selectedEmployeeId) ?? branchEmployees[0] ?? null,
        [branchEmployees, selectedEmployeeId],
    );

    // Sync query params cleanly without full page navigation
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams();
        params.set('month', selectedMonth);
        params.set('view', viewMode);
        if (selectedBranch !== 'all') params.set('branch', selectedBranch);
        if (viewMode === 'employee' && activeEmployee) {
            params.set('employee', activeEmployee.id);
        }
        const nextUrl = `${window.location.pathname}?${params.toString()}`;
        window.history.replaceState(null, '', nextUrl);
    }, [selectedMonth, viewMode, selectedBranch, activeEmployee]);

    const loadReport = useCallback(async () => {
        const reqId = ++requestIdRef.current;
        setLoading(true);
        setErrorMessage(null);

        const bounds = parseMonthBounds(selectedMonth);
        const targetIds =
            viewMode === 'employee'
                ? activeEmployee
                    ? [activeEmployee.id]
                    : []
                : branchEmployees.map((e) => e.id);

        if (targetIds.length === 0) {
            setEmployeeReport(null);
            setTeamRows([]);
            setLoading(false);
            return;
        }

        const [shiftsRes, attRes, leavesRes] = await Promise.all([
            supabase
                .from('shifts')
                .select('id, employee_id, start_time, end_time, shift_label')
                .in('employee_id', targetIds)
                .gte('start_time', bounds.shiftStartIso)
                .lt('start_time', bounds.shiftEndIso),
            supabase
                .from('attendance')
                .select('id, employee_id, shift_id, check_in, check_out')
                .in('employee_id', targetIds)
                .gte('check_in', bounds.attendanceStartIso)
                .lt('check_in', bounds.attendanceEndIso),
            supabase
                .from('leave_requests')
                .select('id, employee_id, start_date, end_date, reason')
                .in('employee_id', targetIds)
                .eq('status', 'approved')
                .lte('start_date', bounds.endDate)
                .gte('end_date', bounds.startDate),
        ]);

        if (reqId !== requestIdRef.current) return;

        const firstError = shiftsRes.error ?? attRes.error ?? leavesRes.error;
        if (firstError) {
            setErrorMessage(firstError.message || 'Could not load attendance report data.');
            setLoading(false);
            return;
        }

        const shifts = (shiftsRes.data ?? []) as ConsolidatedShiftRow[];
        const attendance = (attRes.data ?? []) as ConsolidatedAttendanceRow[];
        const leaves = (leavesRes.data ?? []) as ConsolidatedLeaveRow[];

        if (viewMode === 'employee') {
            setEmployeeReport(
                buildEmployeeMonthReport(selectedMonth, shifts, attendance, leaves, todayIst),
            );
            setTeamRows([]);
        } else {
            setTeamRows(
                buildTeamMonthSummary(selectedMonth, branchEmployees, stores, shifts, attendance, leaves, todayIst),
            );
            setEmployeeReport(null);
        }

        setLoading(false);
    }, [activeEmployee, branchEmployees, selectedMonth, stores, supabase, todayIst, viewMode]);

    useEffect(() => {
        void loadReport();
    }, [loadReport]);

    const filteredDailyRows = useMemo(() => {
        if (!employeeReport) return [];
        switch (dayFilter) {
            case 'worked':
                return employeeReport.rows.filter((r) => r.sessionsCount > 0);
            case 'late':
                return employeeReport.rows.filter((r) => Math.round(r.lateInMin) >= 1);
            case 'overtime':
                return employeeReport.rows.filter((r) => Math.round(r.overtimeMin) >= 1);
            case 'absent':
                return employeeReport.rows.filter((r) => r.status === 'absent');
            case 'leave':
                return employeeReport.rows.filter((r) => r.status === 'leave');
            case 'off':
                return employeeReport.rows.filter((r) => r.status === 'off');
            default:
                return employeeReport.rows;
        }
    }, [dayFilter, employeeReport]);

    const dayFilterCounts = useMemo(() => {
        const rows = employeeReport?.rows ?? [];
        return {
            all: rows.length,
            worked: rows.filter((r) => r.sessionsCount > 0).length,
            late: rows.filter((r) => Math.round(r.lateInMin) >= 1).length,
            overtime: rows.filter((r) => Math.round(r.overtimeMin) >= 1).length,
            absent: rows.filter((r) => r.status === 'absent').length,
            leave: rows.filter((r) => r.status === 'leave').length,
            off: rows.filter((r) => r.status === 'off').length,
        };
    }, [employeeReport]);

    const filteredTeamRows = useMemo(() => {
        const needle = teamSearch.trim().toLowerCase();
        const filtered = needle
            ? teamRows.filter((row) => {
                  const name = employeeLabel(row.employee).toLowerCase();
                  const username = (row.employee.username ?? '').toLowerCase();
                  const store = (row.storeName ?? '').toLowerCase();
                  return name.includes(needle) || username.includes(needle) || store.includes(needle);
              })
            : teamRows;

        return [...filtered].sort((a, b) => {
            if (teamSort === 'worked') return b.summary.totalWorkedMin - a.summary.totalWorkedMin;
            if (teamSort === 'overtime') return b.summary.totalOvertimeMin - a.summary.totalOvertimeMin;
            if (teamSort === 'late') return b.summary.totalLateInMin - a.summary.totalLateInMin;
            return employeeLabel(a.employee).localeCompare(employeeLabel(b.employee));
        });
    }, [teamRows, teamSearch, teamSort]);

    const teamTotals = useMemo(() => {
        let totalWorkedMin = 0;
        let totalScheduledMin = 0;
        let totalOvertimeMin = 0;
        let totalEarlyInMin = 0;
        let totalLateInMin = 0;
        let staffWithIssues = 0;
        let totalPresentDays = 0;
        let totalScheduledDays = 0;
        let totalLeaveDays = 0;
        let totalAbsentDays = 0;

        for (const row of teamRows) {
            totalWorkedMin += row.summary.totalWorkedMin;
            totalScheduledMin += row.summary.totalScheduledMin;
            totalOvertimeMin += row.summary.totalOvertimeMin;
            totalEarlyInMin += row.summary.totalEarlyInMin;
            totalLateInMin += row.summary.totalLateInMin;
            totalPresentDays += row.summary.presentDays;
            totalScheduledDays += row.summary.scheduledDays;
            totalLeaveDays += row.summary.leaveDays;
            totalAbsentDays += row.summary.absentDays;
            if (row.summary.absentDays > 0 || row.summary.lateDays > 0) {
                staffWithIssues++;
            }
        }

        return {
            totalWorkedMin,
            totalScheduledMin,
            totalOvertimeMin,
            totalEarlyInMin,
            totalLateInMin,
            staffWithIssues,
            totalPresentDays,
            totalScheduledDays,
            totalLeaveDays,
            totalAbsentDays,
        };
    }, [teamRows]);

    const monthLabel = formatMonthLabel(selectedMonth);
    const isCurrentMonth = selectedMonth === initialMonth;

    const handleExportCsv = () => {
        if (viewMode === 'employee' && activeEmployee && employeeReport) {
            const headers = [
                'Date',
                'Weekday',
                'Status',
                'Shift',
                'Shift Label',
                'Check In (IST)',
                'Check Out (IST)',
                'Early In',
                'Late In',
                'Overtime',
                'Worked',
            ];
            const rows = filteredDailyRows.map((row) => [
                row.date,
                row.weekday,
                STATUS_META[row.status].label,
                row.shiftText,
                row.shiftLabel ?? '',
                row.checkInText,
                row.checkOutText,
                formatDurationMinutes(row.earlyInMin),
                formatDurationMinutes(row.lateInMin),
                formatDurationMinutes(row.overtimeMin),
                row.workedMin > 0 ? formatDurationMinutes(row.workedMin) : row.hasActiveSession ? 'Ongoing' : '—',
            ]);
            downloadCsv(
                `${safeFilePart(employeeLabel(activeEmployee))}_${selectedMonth}_attendance.csv`,
                headers,
                rows,
            );
            return;
        }

        if (viewMode === 'team' && filteredTeamRows.length > 0) {
            const headers = [
                'Employee',
                'Username',
                'Branch',
                'Present Days',
                'Scheduled Days',
                'Leave Days',
                'Absent Days',
                'Late Days',
                'Worked',
                'Early In',
                'Late In',
                'Overtime',
            ];
            const rows = filteredTeamRows.map((row) => [
                employeeLabel(row.employee),
                row.employee.username ?? '',
                row.storeName ?? '',
                row.summary.presentDays,
                row.summary.scheduledDays,
                row.summary.leaveDays,
                row.summary.absentDays,
                row.summary.lateDays,
                formatDurationMinutes(row.summary.totalWorkedMin),
                formatDurationMinutes(row.summary.totalEarlyInMin),
                formatDurationMinutes(row.summary.totalLateInMin),
                formatDurationMinutes(row.summary.totalOvertimeMin),
            ]);
            const branchSuffix = selectedBranch === 'all' ? 'all_staff' : safeFilePart(storeNameMap.get(selectedBranch) ?? 'branch');
            downloadCsv(`${branchSuffix}_${selectedMonth}_summary.csv`, headers, rows);
        }
    };

    const handleExportPdf = () => {
        const doc = new jsPDF({ orientation: viewMode === 'team' ? 'landscape' : 'portrait' });
        const pageW = doc.internal.pageSize.getWidth();
        const accent: [number, number, number] = [112, 72, 88]; // #704858 plum
        const ink: [number, number, number] = [37, 41, 35]; // #252923
        const muted: [number, number, number] = [104, 112, 100]; // #687064

        doc.setFontSize(18);
        doc.setTextColor(...ink);
        doc.text(
            viewMode === 'employee' ? 'Consolidated Attendance Report' : 'Team Attendance Summary',
            14,
            19,
        );

        doc.setFontSize(9.5);
        doc.setTextColor(...muted);
        const branchText = selectedBranch === 'all' ? 'All branches' : storeNameMap.get(selectedBranch) ?? 'Branch';

        if (viewMode === 'employee' && activeEmployee && employeeReport) {
            const name = employeeLabel(activeEmployee);
            doc.text(`${name}   ·   ${monthLabel}   ·   ${branchText} (IST)`, 14, 26);

            doc.setDrawColor(225, 227, 223);
            doc.line(14, 30, pageW - 14, 30);

            const s = employeeReport.summary;
            const metrics = [
                { label: 'Worked', value: formatDurationMinutes(s.totalWorkedMin) },
                { label: 'Present / Sched.', value: `${s.presentDays} / ${s.scheduledDays}` },
                { label: 'Overtime', value: formatDurationMinutes(s.totalOvertimeMin) },
                { label: 'Late In', value: formatDurationMinutes(s.totalLateInMin) },
                { label: 'Early In', value: formatDurationMinutes(s.totalEarlyInMin) },
            ];

            doc.setFillColor(248, 248, 247);
            doc.roundedRect(14, 35, pageW - 28, 16, 2, 2, 'F');
            const gap = (pageW - 36) / metrics.length;
            metrics.forEach((m, idx) => {
                const x = 18 + idx * gap;
                doc.setFontSize(7.5);
                doc.setTextColor(...muted);
                doc.text(m.label, x, 41);
                doc.setFontSize(10);
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(...ink);
                doc.text(m.value, x, 47.5);
                doc.setFont('helvetica', 'normal');
            });

            autoTable(doc, {
                startY: 57,
                styles: { fontSize: 8, textColor: ink, cellPadding: 2.6 },
                headStyles: { fillColor: accent, textColor: [255, 255, 255], fontStyle: 'bold' },
                alternateRowStyles: { fillColor: [248, 248, 247] },
                head: [['Date', 'Status', 'Shift', 'Check In', 'Check Out', 'Early In', 'Late In', 'OT', 'Worked']],
                body: filteredDailyRows.map((row) => [
                    `${row.displayDate} (${row.weekday})`,
                    STATUS_META[row.status].label,
                    row.shiftLabel ? `${row.shiftText} (${row.shiftLabel})` : row.shiftText,
                    row.checkInText,
                    row.checkOutText,
                    formatDurationMinutes(row.earlyInMin),
                    formatDurationMinutes(row.lateInMin),
                    formatDurationMinutes(row.overtimeMin),
                    row.workedMin > 0 ? formatDurationMinutes(row.workedMin) : row.hasActiveSession ? 'Ongoing' : '—',
                ]),
                foot: dayFilter === 'all' ? [
                    [
                        'Monthly totals',
                        `${s.presentDays} present`,
                        `${s.scheduledDays} shifts`,
                        '',
                        '',
                        formatDurationMinutes(s.totalEarlyInMin),
                        formatDurationMinutes(s.totalLateInMin),
                        formatDurationMinutes(s.totalOvertimeMin),
                        formatDurationMinutes(s.totalWorkedMin),
                    ],
                ] : undefined,
                footStyles: { fillColor: [241, 242, 240], textColor: ink, fontStyle: 'bold' },
            });

            doc.save(`${safeFilePart(name)}_${selectedMonth}_Report.pdf`);
            return;
        }

        if (viewMode === 'team' && filteredTeamRows.length > 0) {
            doc.text(`${monthLabel}   ·   ${branchText}   ·   ${filteredTeamRows.length} staff (IST)`, 14, 26);

            autoTable(doc, {
                startY: 33,
                styles: { fontSize: 8.5, textColor: ink, cellPadding: 2.8 },
                headStyles: { fillColor: accent, textColor: [255, 255, 255], fontStyle: 'bold' },
                alternateRowStyles: { fillColor: [248, 248, 247] },
                head: [['Employee', 'Branch', 'Present / Sched.', 'Leave', 'Absent', 'Late Days', 'Early In', 'Late In', 'Overtime', 'Worked']],
                body: filteredTeamRows.map((row) => [
                    employeeLabel(row.employee),
                    row.storeName ?? '—',
                    `${row.summary.presentDays} / ${row.summary.scheduledDays}`,
                    String(row.summary.leaveDays),
                    String(row.summary.absentDays),
                    String(row.summary.lateDays),
                    formatDurationMinutes(row.summary.totalEarlyInMin),
                    formatDurationMinutes(row.summary.totalLateInMin),
                    formatDurationMinutes(row.summary.totalOvertimeMin),
                    formatDurationMinutes(row.summary.totalWorkedMin),
                ]),
                foot: [
                    [
                        'Totals',
                        '',
                        `${teamTotals.totalPresentDays} / ${teamTotals.totalScheduledDays}`,
                        String(teamTotals.totalLeaveDays),
                        String(teamTotals.totalAbsentDays),
                        '',
                        formatDurationMinutes(teamTotals.totalEarlyInMin),
                        formatDurationMinutes(teamTotals.totalLateInMin),
                        formatDurationMinutes(teamTotals.totalOvertimeMin),
                        formatDurationMinutes(teamTotals.totalWorkedMin),
                    ],
                ],
                footStyles: { fillColor: [241, 242, 240], textColor: ink, fontStyle: 'bold' },
            });

            doc.save(`Team_Attendance_${selectedMonth}.pdf`);
        }
    };

    const canExport =
        !loading &&
        !errorMessage &&
        ((viewMode === 'employee' && Boolean(activeEmployee) && filteredDailyRows.length > 0) ||
            (viewMode === 'team' && filteredTeamRows.length > 0));

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Consolidated report"
                description="Monthly attendance, shift variance, leave status, and exportable timesheets in IST."
                meta={
                    <span className="admin-status-chip admin-status-neutral">
                        <Calendar size={13} aria-hidden />
                        {monthLabel}
                    </span>
                }
                actions={
                    <>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={!canExport}
                            className="admin-btn-secondary"
                        >
                            <Download size={15} aria-hidden />
                            Export CSV
                        </button>
                        <button
                            type="button"
                            onClick={handleExportPdf}
                            disabled={!canExport}
                            className="admin-btn-primary"
                        >
                            <FileDown size={15} aria-hidden />
                            Export PDF
                        </button>
                    </>
                }
            />

            {/* Unified Controls Toolbar */}
            <section className="admin-surface-card p-4" aria-label="Report filters">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* View Mode Switcher */}
                        <div
                            className="inline-flex rounded-lg border p-0.5"
                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                            role="group"
                            aria-label="Report view"
                        >
                            <button
                                type="button"
                                className="admin-filter-tab"
                                aria-pressed={viewMode === 'employee'}
                                onClick={() => setViewMode('employee')}
                            >
                                <User size={14} aria-hidden />
                                Employee
                            </button>
                            <button
                                type="button"
                                className="admin-filter-tab"
                                aria-pressed={viewMode === 'team'}
                                onClick={() => setViewMode('team')}
                            >
                                <Users size={14} aria-hidden />
                                All staff
                            </button>
                        </div>

                        {stores.length > 1 && (
                            <label className="sr-only" htmlFor="consolidated-branch">
                                Branch
                            </label>
                        )}
                        {stores.length > 1 && (
                            <select
                                id="consolidated-branch"
                                value={selectedBranch}
                                onChange={(e) => {
                                    const nextBranch = e.target.value;
                                    setSelectedBranch(nextBranch);
                                    const nextList =
                                        nextBranch === 'all'
                                            ? employees
                                            : employees.filter((emp) => emp.store_id === nextBranch);
                                    if (nextList.length > 0 && !nextList.some((emp) => emp.id === selectedEmployeeId)) {
                                        setSelectedEmployeeId(nextList[0].id);
                                    }
                                }}
                                className="rounded-lg border px-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                <option value="all">All branches ({employees.length})</option>
                                {stores.map((store) => (
                                    <option key={store.id} value={store.id}>
                                        {store.name || 'Unnamed branch'}
                                    </option>
                                ))}
                            </select>
                        )}

                        {viewMode === 'employee' && (
                            <>
                                <label className="sr-only" htmlFor="consolidated-employee">
                                    Employee
                                </label>
                                <select
                                    id="consolidated-employee"
                                    value={activeEmployee?.id ?? ''}
                                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                                    disabled={branchEmployees.length === 0}
                                    className="min-w-[190px] rounded-lg border px-3 text-sm"
                                    style={{
                                        borderColor: 'var(--store-border)',
                                        background: 'var(--store-surface)',
                                        color: 'var(--store-ink)',
                                    }}
                                >
                                    {branchEmployees.length === 0 ? (
                                        <option value="">No staff in branch</option>
                                    ) : (
                                        branchEmployees.map((emp) => (
                                            <option key={emp.id} value={emp.id}>
                                                {employeeLabel(emp)}
                                            </option>
                                        ))
                                    )}
                                </select>
                            </>
                        )}
                    </div>

                    {/* Month Stepper */}
                    <div className="flex flex-wrap items-center gap-2">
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

                        {!isCurrentMonth && (
                            <button
                                type="button"
                                onClick={() => setSelectedMonth(initialMonth)}
                                className="admin-btn-secondary"
                            >
                                This month
                            </button>
                        )}
                    </div>
                </div>
            </section>

            {/* Error State */}
            {errorMessage && (
                <div
                    role="alert"
                    className="admin-surface-card flex flex-wrap items-center justify-between gap-3 p-4"
                    style={{
                        borderColor: 'var(--store-negative)',
                        background: 'var(--store-negative-soft)',
                    }}
                >
                    <div className="flex items-center gap-2.5 text-sm" style={{ color: 'var(--store-negative)' }}>
                        <AlertTriangle size={16} aria-hidden />
                        <span>{errorMessage}</span>
                    </div>
                    <button type="button" onClick={() => void loadReport()} className="admin-btn-secondary">
                        <RefreshCw size={14} aria-hidden />
                        Retry
                    </button>
                </div>
            )}

            {/* KPI Strip */}
            {viewMode === 'employee' ? (
                <section
                    className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
                    aria-label="Employee monthly summary"
                >
                    <KpiCard
                        label="Total worked"
                        icon={<Clock size={15} aria-hidden />}
                        value={loading ? '—' : formatDurationMinutes(employeeReport?.summary.totalWorkedMin ?? 0)}
                        meta={
                            loading
                                ? 'Loading...'
                                : `${formatDurationMinutes(employeeReport?.summary.totalScheduledMin ?? 0)} scheduled`
                        }
                    />
                    <KpiCard
                        label="Present days"
                        icon={<Calendar size={15} aria-hidden />}
                        value={
                            loading
                                ? '—'
                                : `${employeeReport?.summary.presentDays ?? 0} / ${employeeReport?.summary.scheduledDays ?? 0}`
                        }
                        meta={
                            loading
                                ? 'Loading...'
                                : `${employeeReport?.summary.absentDays ?? 0} absent · ${employeeReport?.summary.leaveDays ?? 0} leave`
                        }
                    />
                    <KpiCard
                        label="Overtime"
                        icon={<TrendingUp size={15} aria-hidden />}
                        value={loading ? '—' : formatDurationMinutes(employeeReport?.summary.totalOvertimeMin ?? 0)}
                        meta="After shift end"
                        tone={(employeeReport?.summary.totalOvertimeMin ?? 0) >= 60 ? 'accent' : 'default'}
                    />
                    <KpiCard
                        label="Late in"
                        icon={<AlertTriangle size={15} aria-hidden />}
                        value={loading ? '—' : formatDurationMinutes(employeeReport?.summary.totalLateInMin ?? 0)}
                        meta={
                            loading
                                ? 'Loading...'
                                : `${employeeReport?.summary.lateDays ?? 0} late day${employeeReport?.summary.lateDays === 1 ? '' : 's'}`
                        }
                        tone={(employeeReport?.summary.lateDays ?? 0) > 0 ? 'warning' : 'default'}
                    />
                    <KpiCard
                        label="Early in"
                        icon={<Clock size={15} aria-hidden />}
                        value={loading ? '—' : formatDurationMinutes(employeeReport?.summary.totalEarlyInMin ?? 0)}
                        meta="Before shift start"
                        tone={(employeeReport?.summary.totalEarlyInMin ?? 0) >= 30 ? 'positive' : 'default'}
                    />
                </section>
            ) : (
                <section className="admin-kpi-grid" aria-label="Team monthly summary">
                    <KpiCard
                        label="Team worked"
                        icon={<Clock size={15} aria-hidden />}
                        value={loading ? '—' : formatDurationMinutes(teamTotals.totalWorkedMin)}
                        meta={`${formatDurationMinutes(teamTotals.totalScheduledMin)} scheduled`}
                    />
                    <KpiCard
                        label="Total attendance"
                        icon={<Users size={15} aria-hidden />}
                        value={loading ? '—' : `${teamTotals.totalPresentDays} / ${teamTotals.totalScheduledDays}`}
                        meta={`${teamTotals.totalLeaveDays} leave · ${teamTotals.totalAbsentDays} absent`}
                    />
                    <KpiCard
                        label="Total overtime"
                        icon={<TrendingUp size={15} aria-hidden />}
                        value={loading ? '—' : formatDurationMinutes(teamTotals.totalOvertimeMin)}
                        meta="Across visible staff"
                        tone={teamTotals.totalOvertimeMin >= 60 ? 'accent' : 'default'}
                    />
                    <KpiCard
                        label="Needs attention"
                        icon={<AlertTriangle size={15} aria-hidden />}
                        value={loading ? '—' : String(teamTotals.staffWithIssues)}
                        meta="Staff with late or absent days"
                        tone={teamTotals.staffWithIssues > 0 ? 'warning' : 'positive'}
                    />
                </section>
            )}

            {/* Main Data Card */}
            {viewMode === 'employee' ? (
                <section className="admin-surface-card" aria-label="Daily breakdown">
                    <div className="admin-surface-head">
                        <div className="min-w-0">
                            <h2 className="admin-section-title">
                                {activeEmployee ? `${employeeLabel(activeEmployee)} · Daily breakdown` : 'Daily breakdown'}
                            </h2>
                            <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                {activeEmployee?.store_id ? `${storeNameMap.get(activeEmployee.store_id) ?? 'Branch'} · ` : ''}
                                {monthLabel} · All check-in/out times in IST
                            </p>
                        </div>

                        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter days">
                            {(
                                [
                                    ['all', 'All'],
                                    ['worked', 'Worked'],
                                    ['late', 'Late'],
                                    ['overtime', 'OT'],
                                    ['absent', 'Absent'],
                                    ['leave', 'Leave'],
                                    ['off', 'Off'],
                                ] as Array<[DayFilter, string]>
                            ).map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    className="admin-filter-tab"
                                    aria-pressed={dayFilter === key}
                                    onClick={() => setDayFilter(key)}
                                >
                                    {label}
                                    <span className="text-xs opacity-75">{dayFilterCounts[key]}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {loading ? (
                        <TableSkeleton rows={8} />
                    ) : !activeEmployee ? (
                        <EmptyBlock
                            title="No staff found"
                            description="Choose another branch or add employees to generate a consolidated report."
                        />
                    ) : filteredDailyRows.length === 0 ? (
                        <EmptyBlock
                            title="No days match this filter"
                            description="Try switching back to All days to view the full month."
                            action={
                                <button type="button" onClick={() => setDayFilter('all')} className="admin-btn-secondary">
                                    <RotateCcw size={14} aria-hidden />
                                    Reset filter
                                </button>
                            }
                        />
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="admin-ledger-table min-w-[780px]">
                                    <thead>
                                        <tr>
                                            <th>Date</th>
                                            <th>Status</th>
                                            <th>Shift</th>
                                            <th>Check in</th>
                                            <th>Check out</th>
                                            <th className="text-right">Early in</th>
                                            <th className="text-right">Late in</th>
                                            <th className="text-right">Overtime</th>
                                            <th className="text-right">Worked</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredDailyRows.map((row) => {
                                            const meta = STATUS_META[row.status];
                                            const mutedRow = row.status === 'off' || row.status === 'upcoming';
                                            return (
                                                <tr
                                                    key={row.date}
                                                    style={
                                                        row.isToday
                                                            ? { background: 'color-mix(in srgb, var(--store-accent-soft) 50%, var(--store-surface))' }
                                                            : undefined
                                                    }
                                                >
                                                    <td className="whitespace-nowrap">
                                                        <div className="flex items-center gap-2">
                                                            <span
                                                                className="text-sm font-medium"
                                                                style={{ color: mutedRow ? 'var(--store-muted)' : 'var(--store-ink)' }}
                                                            >
                                                                {row.displayDate}
                                                            </span>
                                                            <span className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                                {row.weekday}
                                                            </span>
                                                            {row.isToday && (
                                                                <span className="admin-status-chip admin-status-accent !py-0.5 !text-[11px]">
                                                                    Today
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="whitespace-nowrap">
                                                        <span className={`admin-status-chip ${meta.className}`}>{meta.label}</span>
                                                    </td>
                                                    <td className="whitespace-nowrap text-sm" style={{ color: 'var(--store-secondary)' }}>
                                                        {row.status === 'leave' ? (
                                                            <span>{row.leaveReason ? `Leave · ${row.leaveReason}` : 'Approved leave'}</span>
                                                        ) : (
                                                            <span>
                                                                {row.shiftText}
                                                                {row.shiftLabel && (
                                                                    <span className="ml-1.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                                                        {row.shiftLabel}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="whitespace-nowrap text-sm" style={{ color: 'var(--store-ink)' }}>
                                                        {row.checkInText}
                                                        {row.sessionsCount > 1 && (
                                                            <span
                                                                className="ml-1.5 inline-flex items-center rounded px-1.5 py-0.5 text-[11px]"
                                                                style={{
                                                                    background: 'var(--store-raised)',
                                                                    color: 'var(--store-secondary)',
                                                                }}
                                                                title={`${row.sessionsCount} attendance sessions recorded`}
                                                            >
                                                                {row.sessionsCount}×
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td
                                                        className="whitespace-nowrap text-sm"
                                                        style={{
                                                            color: row.hasActiveSession ? 'var(--store-info)' : 'var(--store-ink)',
                                                            fontWeight: row.hasActiveSession ? 500 : 400,
                                                        }}
                                                    >
                                                        {row.checkOutText}
                                                    </td>
                                                    <td
                                                        className="whitespace-nowrap text-right text-sm"
                                                        style={{
                                                            color: row.earlyInMin >= 1 ? 'var(--store-positive)' : 'var(--store-muted)',
                                                        }}
                                                    >
                                                        {formatDurationMinutes(row.earlyInMin)}
                                                    </td>
                                                    <td
                                                        className="whitespace-nowrap text-right text-sm"
                                                        style={{
                                                            color: row.lateInMin >= 1 ? 'var(--store-warning)' : 'var(--store-muted)',
                                                        }}
                                                    >
                                                        {formatDurationMinutes(row.lateInMin)}
                                                    </td>
                                                    <td
                                                        className="whitespace-nowrap text-right text-sm"
                                                        style={{
                                                            color: row.overtimeMin >= 1 ? 'var(--store-accent-ink)' : 'var(--store-muted)',
                                                        }}
                                                    >
                                                        {formatDurationMinutes(row.overtimeMin)}
                                                    </td>
                                                    <td
                                                        className="whitespace-nowrap text-right text-sm font-medium"
                                                        style={{
                                                            color: row.workedMin > 0 ? 'var(--store-ink)' : 'var(--store-muted)',
                                                        }}
                                                    >
                                                        {row.workedMin > 0
                                                            ? formatDurationMinutes(row.workedMin)
                                                            : row.hasActiveSession
                                                              ? 'Ongoing'
                                                              : '—'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    {employeeReport && dayFilter === 'all' && (
                                        <tfoot>
                                            <tr
                                                style={{
                                                    borderTop: '1px solid var(--store-border)',
                                                    background: 'var(--store-canvas)',
                                                }}
                                            >
                                                <td colSpan={5} className="px-4 py-3 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--store-muted)' }}>
                                                    Monthly totals ({employeeReport.summary.presentDays} present · {employeeReport.summary.scheduledDays} scheduled)
                                                </td>
                                                <td className="px-4 py-3 text-right text-sm font-semibold" style={{ color: 'var(--store-positive)' }}>
                                                    {formatDurationMinutes(employeeReport.summary.totalEarlyInMin)}
                                                </td>
                                                <td className="px-4 py-3 text-right text-sm font-semibold" style={{ color: 'var(--store-warning)' }}>
                                                    {formatDurationMinutes(employeeReport.summary.totalLateInMin)}
                                                </td>
                                                <td className="px-4 py-3 text-right text-sm font-semibold" style={{ color: 'var(--store-accent-ink)' }}>
                                                    {formatDurationMinutes(employeeReport.summary.totalOvertimeMin)}
                                                </td>
                                                <td className="px-4 py-3 text-right text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                    {formatDurationMinutes(employeeReport.summary.totalWorkedMin)}
                                                </td>
                                            </tr>
                                        </tfoot>
                                    )}
                                </table>
                            </div>

                            {/* Mobile Card List */}
                            <div className="divide-y md:hidden" style={{ borderColor: 'var(--store-border)' }}>
                                {filteredDailyRows.map((row) => {
                                    const meta = STATUS_META[row.status];
                                    return (
                                        <article
                                            key={row.date}
                                            className="space-y-2 p-4"
                                            style={
                                                row.isToday
                                                    ? { background: 'color-mix(in srgb, var(--store-accent-soft) 50%, var(--store-surface))' }
                                                    : undefined
                                            }
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                        {row.displayDate}
                                                    </span>
                                                    <span className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                        {row.weekday}
                                                    </span>
                                                </div>
                                                <span className={`admin-status-chip ${meta.className}`}>{meta.label}</span>
                                            </div>
                                            <p className="text-xs" style={{ color: 'var(--store-secondary)' }}>
                                                Shift: {row.status === 'leave' ? row.leaveReason || 'Approved leave' : row.shiftText}
                                            </p>
                                            <div className="grid grid-cols-3 gap-2 text-xs">
                                                <div>
                                                    <span style={{ color: 'var(--store-muted)' }}>In</span>
                                                    <p className="font-medium" style={{ color: 'var(--store-ink)' }}>{row.checkInText}</p>
                                                </div>
                                                <div>
                                                    <span style={{ color: 'var(--store-muted)' }}>Out</span>
                                                    <p className="font-medium" style={{ color: row.hasActiveSession ? 'var(--store-info)' : 'var(--store-ink)' }}>
                                                        {row.checkOutText}
                                                    </p>
                                                </div>
                                                <div className="text-right">
                                                    <span style={{ color: 'var(--store-muted)' }}>Worked</span>
                                                    <p className="font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                        {formatDurationMinutes(row.workedMin)}
                                                    </p>
                                                </div>
                                            </div>
                                            {(row.earlyInMin >= 1 || row.lateInMin >= 1 || row.overtimeMin >= 1) && (
                                                <div className="flex flex-wrap gap-3 text-xs">
                                                    {row.earlyInMin >= 1 && (
                                                        <span style={{ color: 'var(--store-positive)' }}>
                                                            Early {formatDurationMinutes(row.earlyInMin)}
                                                        </span>
                                                    )}
                                                    {row.lateInMin >= 1 && (
                                                        <span style={{ color: 'var(--store-warning)' }}>
                                                            Late {formatDurationMinutes(row.lateInMin)}
                                                        </span>
                                                    )}
                                                    {row.overtimeMin >= 1 && (
                                                        <span style={{ color: 'var(--store-accent-ink)' }}>
                                                            OT {formatDurationMinutes(row.overtimeMin)}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </article>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </section>
            ) : (
                <section className="admin-surface-card" aria-label="All staff summary">
                    <div className="admin-surface-head">
                        <div className="min-w-0">
                            <h2 className="admin-section-title">All staff summary · {monthLabel}</h2>
                            <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                Select any employee to inspect their daily breakdown.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative">
                                <Search
                                    size={14}
                                    aria-hidden
                                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                                    style={{ color: 'var(--store-muted)' }}
                                />
                                <input
                                    type="search"
                                    value={teamSearch}
                                    onChange={(e) => setTeamSearch(e.target.value)}
                                    placeholder="Search staff..."
                                    aria-label="Search staff"
                                    className="rounded-lg border pl-9 pr-3 text-sm"
                                    style={{
                                        borderColor: 'var(--store-border)',
                                        background: 'var(--store-surface)',
                                        color: 'var(--store-ink)',
                                    }}
                                />
                            </div>
                            <select
                                value={teamSort}
                                onChange={(e) => setTeamSort(e.target.value as TeamSort)}
                                aria-label="Sort staff"
                                className="rounded-lg border px-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                <option value="name">Sort: Name</option>
                                <option value="worked">Sort: Hours worked</option>
                                <option value="overtime">Sort: Overtime</option>
                                <option value="late">Sort: Late in</option>
                            </select>
                        </div>
                    </div>

                    {loading ? (
                        <TableSkeleton rows={6} />
                    ) : filteredTeamRows.length === 0 ? (
                        <EmptyBlock
                            title="No matching staff"
                            description="Clear the search filter or select another branch."
                            action={
                                teamSearch ? (
                                    <button type="button" onClick={() => setTeamSearch('')} className="admin-btn-secondary">
                                        <RotateCcw size={14} aria-hidden />
                                        Clear search
                                    </button>
                                ) : undefined
                            }
                        />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="admin-ledger-table min-w-[780px]">
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th>Branch</th>
                                        <th className="text-right">Present</th>
                                        <th className="text-right">Leave</th>
                                        <th className="text-right">Absent</th>
                                        <th className="text-right">Early in</th>
                                        <th className="text-right">Late in</th>
                                        <th className="text-right">Overtime</th>
                                        <th className="text-right">Worked</th>
                                        <th aria-label="Open details" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredTeamRows.map((row) => (
                                        <tr key={row.employee.id}>
                                            <td>
                                                <div className="flex flex-col">
                                                    <span className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                                        {employeeLabel(row.employee)}
                                                    </span>
                                                    {row.employee.username && (
                                                        <span className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                            @{row.employee.username}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="text-sm" style={{ color: 'var(--store-secondary)' }}>
                                                {row.storeName ?? '—'}
                                            </td>
                                            <td className="text-right text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                                {row.summary.presentDays} / {row.summary.scheduledDays}
                                            </td>
                                            <td
                                                className="text-right text-sm"
                                                style={{ color: row.summary.leaveDays > 0 ? 'var(--store-accent-ink)' : 'var(--store-muted)' }}
                                            >
                                                {row.summary.leaveDays}
                                            </td>
                                            <td
                                                className="text-right text-sm"
                                                style={{ color: row.summary.absentDays > 0 ? 'var(--store-negative)' : 'var(--store-muted)' }}
                                            >
                                                {row.summary.absentDays}
                                            </td>
                                            <td
                                                className="text-right text-sm"
                                                style={{ color: row.summary.totalEarlyInMin >= 1 ? 'var(--store-positive)' : 'var(--store-muted)' }}
                                            >
                                                {formatDurationMinutes(row.summary.totalEarlyInMin)}
                                            </td>
                                            <td
                                                className="text-right text-sm"
                                                style={{ color: row.summary.totalLateInMin >= 1 ? 'var(--store-warning)' : 'var(--store-muted)' }}
                                            >
                                                {formatDurationMinutes(row.summary.totalLateInMin)}
                                            </td>
                                            <td
                                                className="text-right text-sm"
                                                style={{ color: row.summary.totalOvertimeMin >= 1 ? 'var(--store-accent-ink)' : 'var(--store-muted)' }}
                                            >
                                                {formatDurationMinutes(row.summary.totalOvertimeMin)}
                                            </td>
                                            <td className="text-right text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                {formatDurationMinutes(row.summary.totalWorkedMin)}
                                            </td>
                                            <td className="text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedEmployeeId(row.employee.id);
                                                        setDayFilter('all');
                                                        setViewMode('employee');
                                                    }}
                                                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--store-raised)]"
                                                    style={{ color: 'var(--store-accent-ink)' }}
                                                >
                                                    Daily
                                                    <ChevronRight size={14} aria-hidden />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}

interface KpiCardProps {
    label: string;
    value: string;
    meta: string;
    icon: React.ReactNode;
    tone?: 'default' | 'positive' | 'warning' | 'accent';
}

function KpiCard({ label, value, meta, icon, tone = 'default' }: KpiCardProps) {
    const valueColor =
        tone === 'positive'
            ? 'var(--store-positive)'
            : tone === 'warning'
              ? 'var(--store-warning)'
              : tone === 'accent'
                ? 'var(--store-accent-ink)'
                : 'var(--store-ink)';

    return (
        <div className="admin-kpi-card">
            <div className="admin-kpi-label">
                <span>{label}</span>
                {icon}
            </div>
            <div className="admin-kpi-value" style={{ color: valueColor }}>
                {value}
            </div>
            <div className="admin-kpi-meta">{meta}</div>
        </div>
    );
}

function TableSkeleton({ rows }: { rows: number }) {
    return (
        <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading report">
            {Array.from({ length: rows }, (_, i) => (
                <div
                    key={i}
                    className="h-9 animate-pulse rounded-lg"
                    style={{ background: 'var(--store-raised)' }}
                />
            ))}
        </div>
    );
}

function EmptyBlock({
    title,
    description,
    action,
}: {
    title: string;
    description: string;
    action?: React.ReactNode;
}) {
    return (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                {title}
            </p>
            <p className="max-w-sm text-xs" style={{ color: 'var(--store-muted)' }}>
                {description}
            </p>
            {action && <div className="mt-2">{action}</div>}
        </div>
    );
}
