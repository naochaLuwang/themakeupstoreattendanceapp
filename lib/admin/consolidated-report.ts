import { getAttendanceDate } from '@/lib/attendance/date';

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface ConsolidatedEmployee {
    id: string;
    full_name: string | null;
    username: string | null;
    role: 'admin' | 'manager' | 'employee';
    store_id: string | null;
}

export interface ConsolidatedStore {
    id: string;
    name: string | null;
}

export interface ConsolidatedShiftRow {
    id: string;
    employee_id: string | null;
    start_time: string;
    end_time: string | null;
    shift_label: string | null;
}

export interface ConsolidatedAttendanceRow {
    id: string;
    employee_id: string;
    shift_id: string | null;
    check_in: string;
    check_out: string | null;
}

export interface ConsolidatedLeaveRow {
    id: string;
    employee_id: string;
    start_date: string;
    end_date: string;
    reason: string | null;
}

export type DayStatus = 'on_time' | 'late' | 'active' | 'absent' | 'leave' | 'off' | 'upcoming';

export interface DailyReportRow {
    date: string;
    displayDate: string;
    weekday: string;
    isWeekend: boolean;
    isToday: boolean;
    isFuture: boolean;
    status: DayStatus;
    shiftText: string;
    shiftLabel: string | null;
    leaveReason: string | null;
    checkInText: string;
    checkOutText: string;
    sessionsCount: number;
    hasActiveSession: boolean;
    scheduledMin: number;
    workedMin: number;
    earlyInMin: number;
    lateInMin: number;
    overtimeMin: number;
}

export interface EmployeeReportSummary {
    daysInMonth: number;
    scheduledDays: number;
    elapsedScheduledDays: number;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    leaveDays: number;
    offDays: number;
    activeNow: boolean;
    totalScheduledMin: number;
    totalWorkedMin: number;
    totalEarlyInMin: number;
    totalLateInMin: number;
    totalOvertimeMin: number;
}

export interface EmployeeMonthReport {
    rows: DailyReportRow[];
    summary: EmployeeReportSummary;
}

export interface TeamSummaryRow {
    employee: ConsolidatedEmployee;
    storeName: string | null;
    summary: EmployeeReportSummary;
}

export interface MonthBounds {
    month: string;
    year: number;
    monthIndex: number;
    daysInMonth: number;
    startDate: string;
    endDate: string;
    shiftStartIso: string;
    shiftEndIso: string;
    attendanceStartIso: string;
    attendanceEndIso: string;
}

/** Returns exact IST-safe query bounds for a YYYY-MM month. */
export function parseMonthBounds(month: string): MonthBounds {
    const safeMonth = MONTH_RE.test(month) ? month : getAttendanceDate().slice(0, 7);
    const [yearStr, monthStr] = safeMonth.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    const startDate = `${safeMonth}-01`;
    const endDate = `${safeMonth}-${String(daysInMonth).padStart(2, '0')}`;

    const nextYear = monthIndex === 11 ? year + 1 : year;
    const nextMonthStr = String((monthIndex + 1) % 12 + 1).padStart(2, '0');
    const nextMonthStart = `${nextYear}-${nextMonthStr}-01`;

    // Attendance check_in stores real UTC instants; convert IST midnight bounds cleanly.
    const attendanceStartIso = new Date(`${startDate}T00:00:00+05:30`).toISOString();
    const attendanceEndIso = new Date(`${nextMonthStart}T00:00:00+05:30`).toISOString();

    return {
        month: safeMonth,
        year,
        monthIndex,
        daysInMonth,
        startDate,
        endDate,
        shiftStartIso: `${startDate}T00:00:00`,
        shiftEndIso: `${nextMonthStart}T00:00:00`,
        attendanceStartIso,
        attendanceEndIso,
    };
}

export function addMonth(month: string, delta: number): string {
    const safe = MONTH_RE.test(month) ? month : getAttendanceDate().slice(0, 7);
    const [y, m] = safe.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1, 12));
    return d.toISOString().slice(0, 7);
}

export function formatMonthLabel(month: string): string {
    const safe = MONTH_RE.test(month) ? month : getAttendanceDate().slice(0, 7);
    const [y, m] = safe.split('-').map(Number);
    return new Intl.DateTimeFormat('en-IN', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, 1, 12)));
}

export function formatDurationMinutes(minutes: number): string {
    if (!Number.isFinite(minutes) || minutes <= 0) return '—';
    const rounded = Math.round(minutes);
    if (rounded === 0) return '—';
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
}

function extractWallTimeHHMM(value: string | null | undefined): string | null {
    if (!value) return null;
    const match = value.match(/T(\d{2}:\d{2})/) ?? value.match(/ (\d{2}:\d{2})/);
    return match ? match[1] : null;
}

function formatWallTime12H(value: string | null | undefined): string {
    const hhmm = extractWallTimeHHMM(value);
    if (!hhmm) return '—';
    const [h, m] = hhmm.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatIstTime12H(iso: string | null | undefined): string {
    if (!iso) return '—';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '—';
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    }).format(new Date(ms));
}

/**
 * Existing roster rows encode IST wall times in UTC timestamp components.
 * Convert them into real epoch milliseconds and handle overnight shifts.
 */
export function shiftIstBounds(
    shift: Pick<ConsolidatedShiftRow, 'start_time' | 'end_time'>,
    dateStr: string,
): { startMs: number; endMs: number | null; durationMin: number } {
    const startHHMM = extractWallTimeHHMM(shift.start_time) ?? '00:00';
    const startMs = Date.parse(`${dateStr}T${startHHMM}:00+05:30`);
    const endHHMM = extractWallTimeHHMM(shift.end_time);
    if (!endHHMM) {
        return { startMs, endMs: null, durationMin: 0 };
    }
    let endMs = Date.parse(`${dateStr}T${endHHMM}:00+05:30`);
    if (endMs <= startMs) {
        endMs += 86_400_000;
    }
    return {
        startMs,
        endMs,
        durationMin: Math.max(0, Math.round((endMs - startMs) / 60_000)),
    };
}

export function buildEmployeeMonthReport(
    month: string,
    shifts: readonly ConsolidatedShiftRow[],
    attendance: readonly ConsolidatedAttendanceRow[],
    leaves: readonly ConsolidatedLeaveRow[],
    todayIst: string = getAttendanceDate(),
    nowMs: number = Date.now(),
): EmployeeMonthReport {
    const bounds = parseMonthBounds(month);

    const shiftsByDate = new Map<string, ConsolidatedShiftRow>();
    for (const shift of shifts) {
        const key = shift.start_time.slice(0, 10);
        if (!shiftsByDate.has(key)) shiftsByDate.set(key, shift);
    }

    const usedAttendanceIds = new Set<string>();
    const attendanceByShiftId = new Map<string, ConsolidatedAttendanceRow[]>();
    const attendanceByIstDate = new Map<string, ConsolidatedAttendanceRow[]>();

    for (const row of attendance) {
        if (!row.check_in) continue;
        if (row.shift_id) {
            const list = attendanceByShiftId.get(row.shift_id) ?? [];
            list.push(row);
            attendanceByShiftId.set(row.shift_id, list);
        }
        const istDate = getAttendanceDate(new Date(row.check_in));
        const dateList = attendanceByIstDate.get(istDate) ?? [];
        dateList.push(row);
        attendanceByIstDate.set(istDate, dateList);
    }

    let scheduledDays = 0;
    let elapsedScheduledDays = 0;
    let presentDays = 0;
    let lateDays = 0;
    let absentDays = 0;
    let leaveDays = 0;
    let offDays = 0;
    let activeNow = false;
    let totalScheduledMin = 0;
    let totalWorkedMin = 0;
    let totalEarlyInMin = 0;
    let totalLateInMin = 0;
    let totalOvertimeMin = 0;

    const rows: DailyReportRow[] = [];

    for (let dayNum = 1; dayNum <= bounds.daysInMonth; dayNum++) {
        const dateStr = `${bounds.month}-${String(dayNum).padStart(2, '0')}`;
        const noonUtc = new Date(`${dateStr}T12:00:00Z`);
        const dayOfWeek = noonUtc.getUTCDay();
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
        const isToday = dateStr === todayIst;
        const isFuture = dateStr > todayIst;

        const displayDate = new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
        }).format(noonUtc);
        const weekday = new Intl.DateTimeFormat('en-IN', {
            weekday: 'short',
            timeZone: 'UTC',
        }).format(noonUtc);

        const shift = shiftsByDate.get(dateStr) ?? null;
        const leave = leaves.find((l) => l.start_date <= dateStr && l.end_date >= dateStr) ?? null;

        const daySessionsRaw: ConsolidatedAttendanceRow[] = [];
        if (shift) {
            for (const row of attendanceByShiftId.get(shift.id) ?? []) {
                if (!usedAttendanceIds.has(row.id)) {
                    daySessionsRaw.push(row);
                    usedAttendanceIds.add(row.id);
                }
            }
        }
        for (const row of attendanceByIstDate.get(dateStr) ?? []) {
            if (!usedAttendanceIds.has(row.id)) {
                daySessionsRaw.push(row);
                usedAttendanceIds.add(row.id);
            }
        }
        daySessionsRaw.sort((a, b) => Date.parse(a.check_in) - Date.parse(b.check_in));

        const shiftBounds = shift ? shiftIstBounds(shift, dateStr) : null;
        const scheduledMin = shiftBounds ? shiftBounds.durationMin : 0;

        if (shift && !leave) {
            scheduledDays++;
            totalScheduledMin += scheduledMin;
            if (!isFuture) elapsedScheduledDays++;
        }

        let workedMin = 0;
        let earlyInMin = 0;
        let lateInMin = 0;
        let overtimeMin = 0;
        let hasActiveSession = false;

        if (daySessionsRaw.length > 0) {
            presentDays++;
            let earliestIn = Number.POSITIVE_INFINITY;
            let latestCompletedOut = Number.NEGATIVE_INFINITY;

            for (const session of daySessionsRaw) {
                const inMs = Date.parse(session.check_in);
                if (!Number.isFinite(inMs)) continue;
                earliestIn = Math.min(earliestIn, inMs);

                if (session.check_out) {
                    const outMs = Date.parse(session.check_out);
                    if (Number.isFinite(outMs) && outMs > inMs) {
                        workedMin += (outMs - inMs) / 60_000;
                        latestCompletedOut = Math.max(latestCompletedOut, outMs);
                    }
                } else {
                    hasActiveSession = true;
                    activeNow = true;
                    if (nowMs > inMs) {
                        workedMin += (nowMs - inMs) / 60_000;
                    }
                }
            }

            if (shiftBounds && Number.isFinite(earliestIn)) {
                if (earliestIn < shiftBounds.startMs) {
                    earlyInMin = (shiftBounds.startMs - earliestIn) / 60_000;
                } else if (earliestIn > shiftBounds.startMs) {
                    lateInMin = (earliestIn - shiftBounds.startMs) / 60_000;
                }

                if (shiftBounds.endMs !== null && Number.isFinite(latestCompletedOut) && latestCompletedOut > shiftBounds.endMs) {
                    overtimeMin = (latestCompletedOut - shiftBounds.endMs) / 60_000;
                }
            }

            totalWorkedMin += workedMin;
            totalEarlyInMin += earlyInMin;
            totalLateInMin += lateInMin;
            totalOvertimeMin += overtimeMin;
        }

        // Ignore sub-minute clock jitter when flagging Late
        const isLate = Math.round(lateInMin) >= 1;
        if (isLate) lateDays++;

        let status: DayStatus;
        if (daySessionsRaw.length > 0) {
            if (hasActiveSession) status = 'active';
            else if (isLate) status = 'late';
            else status = 'on_time';
        } else if (leave) {
            status = 'leave';
            leaveDays++;
        } else if (shift) {
            if (isFuture || isToday) {
                status = 'upcoming';
            } else {
                status = 'absent';
                absentDays++;
            }
        } else {
            status = 'off';
            offDays++;
        }

        const firstSession = daySessionsRaw[0] ?? null;
        const lastSession = daySessionsRaw[daySessionsRaw.length - 1] ?? null;

        rows.push({
            date: dateStr,
            displayDate,
            weekday,
            isWeekend,
            isToday,
            isFuture,
            status,
            shiftText: shift
                ? `${formatWallTime12H(shift.start_time)} – ${formatWallTime12H(shift.end_time)}`
                : 'Off',
            shiftLabel: shift?.shift_label ?? null,
            leaveReason: leave?.reason ?? null,
            checkInText: firstSession ? formatIstTime12H(firstSession.check_in) : '—',
            checkOutText: lastSession
                ? lastSession.check_out
                    ? formatIstTime12H(lastSession.check_out)
                    : 'Active'
                : '—',
            sessionsCount: daySessionsRaw.length,
            hasActiveSession,
            scheduledMin: leave ? 0 : scheduledMin,
            workedMin,
            earlyInMin,
            lateInMin,
            overtimeMin,
        });
    }

    return {
        rows,
        summary: {
            daysInMonth: bounds.daysInMonth,
            scheduledDays,
            elapsedScheduledDays,
            presentDays,
            lateDays,
            absentDays,
            leaveDays,
            offDays,
            activeNow,
            totalScheduledMin,
            totalWorkedMin,
            totalEarlyInMin,
            totalLateInMin,
            totalOvertimeMin,
        },
    };
}

export function buildTeamMonthSummary(
    month: string,
    employees: readonly ConsolidatedEmployee[],
    stores: readonly ConsolidatedStore[],
    shifts: readonly ConsolidatedShiftRow[],
    attendance: readonly ConsolidatedAttendanceRow[],
    leaves: readonly ConsolidatedLeaveRow[],
    todayIst: string = getAttendanceDate(),
    nowMs: number = Date.now(),
): TeamSummaryRow[] {
    const storeNames = new Map<string, string>();
    for (const store of stores) {
        if (store.name) storeNames.set(store.id, store.name);
    }

    const shiftsByEmp = new Map<string, ConsolidatedShiftRow[]>();
    for (const s of shifts) {
        if (!s.employee_id) continue;
        const list = shiftsByEmp.get(s.employee_id) ?? [];
        list.push(s);
        shiftsByEmp.set(s.employee_id, list);
    }

    const attByEmp = new Map<string, ConsolidatedAttendanceRow[]>();
    for (const a of attendance) {
        const list = attByEmp.get(a.employee_id) ?? [];
        list.push(a);
        attByEmp.set(a.employee_id, list);
    }

    const leavesByEmp = new Map<string, ConsolidatedLeaveRow[]>();
    for (const l of leaves) {
        const list = leavesByEmp.get(l.employee_id) ?? [];
        list.push(l);
        leavesByEmp.set(l.employee_id, list);
    }

    return employees.map((employee) => {
        const report = buildEmployeeMonthReport(
            month,
            shiftsByEmp.get(employee.id) ?? [],
            attByEmp.get(employee.id) ?? [],
            leavesByEmp.get(employee.id) ?? [],
            todayIst,
            nowMs,
        );
        return {
            employee,
            storeName: employee.store_id ? storeNames.get(employee.store_id) ?? null : null,
            summary: report.summary,
        };
    });
}
