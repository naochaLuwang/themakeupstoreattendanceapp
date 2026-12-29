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

function utcDay(value: string): number {
    return Date.parse(`${value.slice(0, 10)}T00:00:00Z`) / 86_400_000;
}

export function daysInYear(start: string, end: string, year: number): number {
    const from = Math.max(utcDay(start), utcDay(`${year}-01-01`));
    const through = Math.min(utcDay(end), utcDay(`${year}-12-31`));
    return Number.isFinite(from) && Number.isFinite(through) ? Math.max(0, through - from + 1) : 0;
}

export function leaveUsage(rows: LeaveDates[], year: number, type: LeaveType): { approved: number; pending: number } {
    return rows.reduce((total, row) => {
        if (row.leave_type !== type) return total;
        const days = daysInYear(row.start_date, row.end_date, year);
        if (row.status === 'approved') total.approved += days;
        if (row.status === 'pending') total.pending += days;
        return total;
    }, { approved: 0, pending: 0 });
}
