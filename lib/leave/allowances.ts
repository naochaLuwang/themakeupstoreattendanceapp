export const LEAVE_TYPES = ['paid', 'casual', 'medical'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_LABELS: Record<LeaveType, string> = {
    paid: 'Paid leave',
    casual: 'Casual leave',
    medical: 'Medical leave',
};

export interface LeaveAllowance {
    id: string;
    employee_id: string;
    year: number;
    leave_type: LeaveType;
    days: number;
    created_at: string;
    updated_at: string;
    created_by: string;
}

export interface LeaveDates {
    start_date: string;
    end_date: string;
    leave_type: LeaveType | null;
    status: 'pending' | 'approved' | 'declined';
}

export interface RosterIndex {
    workingDates: Set<string>;
    publishedMonths: Set<string>;
}

export interface LeaveBreakdown {
    calendarDays: number;
    leaveDays: number;
    weekOffDates: string[];
    hasUnpublishedMonth: boolean;
}

function utcDay(value: string): number {
    return Date.parse(`${value.slice(0, 10)}T00:00:00Z`) / 86_400_000;
}

function isoFromUtcDay(dayNumber: number): string {
    return new Date(dayNumber * 86_400_000).toISOString().slice(0, 10);
}

export function buildRosterIndex(shiftStartTimes: readonly string[]): RosterIndex {
    const workingDates = new Set<string>();
    const publishedMonths = new Set<string>();
    for (const raw of shiftStartTimes) {
        if (!raw || raw.length < 10) continue;
        const date = raw.slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        workingDates.add(date);
        publishedMonths.add(date.slice(0, 7));
    }
    return { workingDates, publishedMonths };
}

/**
 * Counts leave days between start and end, excluding any date inside a published
 * roster month where the employee has no scheduled shift (week off).
 * Unpublished months fall back to counting calendar days so future leave isn't zeroed out.
 */
export function computeLeaveBreakdown(
    start: string,
    end: string,
    roster?: RosterIndex | null,
    year?: number,
): LeaveBreakdown {
    const rawFrom = utcDay(start);
    const rawThrough = utcDay(end);
    if (!Number.isFinite(rawFrom) || !Number.isFinite(rawThrough) || rawThrough < rawFrom) {
        return { calendarDays: 0, leaveDays: 0, weekOffDates: [], hasUnpublishedMonth: false };
    }
    const from = year !== undefined ? Math.max(rawFrom, utcDay(`${year}-01-01`)) : rawFrom;
    const through = year !== undefined ? Math.min(rawThrough, utcDay(`${year}-12-31`)) : rawThrough;
    if (through < from) {
        return { calendarDays: 0, leaveDays: 0, weekOffDates: [], hasUnpublishedMonth: false };
    }

    const calendarDays = through - from + 1;
    if (!roster) {
        return { calendarDays, leaveDays: calendarDays, weekOffDates: [], hasUnpublishedMonth: false };
    }

    const weekOffDates: string[] = [];
    let hasUnpublishedMonth = false;
    for (let day = from; day <= through; day += 1) {
        const iso = isoFromUtcDay(day);
        const month = iso.slice(0, 7);
        if (!roster.publishedMonths.has(month)) {
            hasUnpublishedMonth = true;
        } else if (!roster.workingDates.has(iso)) {
            weekOffDates.push(iso);
        }
    }

    return {
        calendarDays,
        leaveDays: Math.max(0, calendarDays - weekOffDates.length),
        weekOffDates,
        hasUnpublishedMonth,
    };
}

export function daysInYear(start: string, end: string, year: number): number {
    const from = Math.max(utcDay(start), utcDay(`${year}-01-01`));
    const through = Math.min(utcDay(end), utcDay(`${year}-12-31`));
    return Number.isFinite(from) && Number.isFinite(through) ? Math.max(0, through - from + 1) : 0;
}

export function leaveUsage(
    rows: LeaveDates[],
    year: number,
    type: LeaveType,
    roster?: RosterIndex | null,
): { approved: number; pending: number } {
    return rows.reduce((total, row) => {
        if (row.leave_type !== type) return total;
        const days = roster
            ? computeLeaveBreakdown(row.start_date, row.end_date, roster, year).leaveDays
            : daysInYear(row.start_date, row.end_date, year);
        if (row.status === 'approved') total.approved += days;
        if (row.status === 'pending') total.pending += days;
        return total;
    }, { approved: 0, pending: 0 });
}
