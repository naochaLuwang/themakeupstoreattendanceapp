import { MONTH_RE, formatMonthLabel } from '@/lib/admin/consolidated-report';

export type PaymentMethod = 'upi' | 'bank' | 'cash' | 'other';
export type PayType = 'hourly' | 'monthly_fixed';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
    upi: 'UPI',
    bank: 'Bank transfer',
    cash: 'Cash',
    other: 'Other',
};

export const PAY_TYPE_LABELS: Record<PayType, string> = {
    hourly: 'Hourly',
    monthly_fixed: 'Monthly fixed',
};

export interface SharedPayrollRecord {
    id: string;
    employee_id: string;
    month_year: string | null;
    base_hours: number | null;
    gross_pay: number | null;
    overtime_pay: number | null;
    bonus_pay: number | null;
    deductions: number | null;
    net_pay: number | null;
    type: 'salary' | 'advance' | 'bonus' | null;
    status: string | null;
    created_at: string | null;
    payment_method?: PaymentMethod | null;
    reference_id?: string | null;
    notes?: string | null;
    created_by?: string | null;
    updated_at?: string | null;
    profiles?: { full_name: string | null; email?: string | null } | null;
}

export function recordMonthKey(rec: Pick<SharedPayrollRecord, 'month_year' | 'created_at'>): string {
    if (rec.month_year && MONTH_RE.test(rec.month_year.slice(0, 7))) {
        return rec.month_year.slice(0, 7);
    }
    if (rec.created_at && MONTH_RE.test(rec.created_at.slice(0, 7))) {
        return rec.created_at.slice(0, 7);
    }
    return '';
}

export function formatInr(amount: number): string {
    return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatHoursDecimal(minutes: number): number {
    return Math.round((minutes / 60) * 100) / 100;
}

/**
 * Computes default gross pay for an employee in a period.
 * - Hourly: decimal worked hours × hourly_rate
 * - Monthly fixed: full monthly_salary prorated for absent days (when shifts are scheduled)
 */
export function computeEmployeeBaseGross(input: {
    payType: PayType;
    hourlyRate: number;
    monthlySalary: number | null;
    workedMinutes: number;
    scheduledDays: number;
    absentDays: number;
}): { defaultGross: number; effectiveHourlyRate: number; prorateNote: string | null } {
    const workedHours = formatHoursDecimal(input.workedMinutes);

    if (input.payType === 'monthly_fixed' && input.monthlySalary !== null && input.monthlySalary > 0) {
        const effectiveHourlyRate = Math.round((input.monthlySalary / 240) * 100) / 100;
        if (input.scheduledDays > 0 && input.absentDays > 0) {
            const payableDays = Math.max(0, input.scheduledDays - input.absentDays);
            const prorated = Math.round((input.monthlySalary * payableDays) / input.scheduledDays);
            return {
                defaultGross: prorated,
                effectiveHourlyRate,
                prorateNote: `Fixed ${formatInr(input.monthlySalary)} · ${input.absentDays} absent of ${input.scheduledDays} shifts`,
            };
        }
        return {
            defaultGross: Math.round(input.monthlySalary),
            effectiveHourlyRate,
            prorateNote: `Fixed monthly ${formatInr(input.monthlySalary)}`,
        };
    }

    return {
        defaultGross: Math.round(workedHours * input.hourlyRate),
        effectiveHourlyRate: input.hourlyRate,
        prorateNote: null,
    };
}

/**
 * Calculates excess advance carry-forward from months strictly before `selectedMonth`.
 * For each earlier month where a salary or advance exists:
 * - excess = (advances + salary paid) - max(salary gross_pay)
 * Negative excess means staff were underpaid / paid on time (0 carry-forward);
 * positive excess carries forward as already-drawn advance in subsequent months.
 */
export function computeAdvanceCarryForward(
    history: readonly SharedPayrollRecord[],
    employeeId: string,
    selectedMonth: string,
): number {
    const byMonth = new Map<string, { paid: number; gross: number; hasSalary: boolean }>();

    for (const rec of history) {
        if (rec.employee_id !== employeeId) continue;
        const pKey = recordMonthKey(rec);
        if (!pKey || pKey >= selectedMonth) continue;
        if (rec.type === 'bonus') continue;

        const bucket = byMonth.get(pKey) ?? { paid: 0, gross: 0, hasSalary: false };
        bucket.paid += Number(rec.net_pay ?? 0);
        if (rec.type === 'salary') {
            bucket.hasSalary = true;
            bucket.gross = Math.max(bucket.gross, Number(rec.gross_pay ?? 0));
        }
        byMonth.set(pKey, bucket);
    }

    let carry = 0;
    for (const [, bucket] of [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        if (bucket.hasSalary) {
            const excess = bucket.paid - bucket.gross;
            carry = Math.max(0, carry + excess);
        } else {
            // Standalone advance(s) in a prior month with no salary settlement yet
            carry += bucket.paid;
        }
    }

    return Math.round(carry);
}

/** True when Supabase/PostgREST reports a missing column or table (migration not applied yet). */
export function isMissingSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
    if (!error) return false;
    if (error.code && ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error.code)) {
        return true;
    }
    const msg = (error.message ?? '').toLowerCase();
    return msg.includes('does not exist') || msg.includes('schema cache');
}

export function buildPayslipShareText(rec: SharedPayrollRecord): string {
    const name = rec.profiles?.full_name?.trim() || 'Team member';
    const pKey = recordMonthKey(rec);
    const period = pKey ? formatMonthLabel(pKey) : 'current period';
    const kind = rec.type === 'advance' ? 'Advance' : rec.type === 'bonus' ? 'Bonus' : 'Salary settlement';
    const lines = [
        `THE MAKEUP STORE — ${kind}`,
        `Employee: ${name}`,
        `Pay period: ${period}`,
        `Net paid: ${formatInr(rec.net_pay ?? 0)}`,
    ];
    if (rec.payment_method) {
        lines.push(`Mode: ${PAYMENT_METHOD_LABELS[rec.payment_method] ?? rec.payment_method}`);
    }
    if (rec.reference_id) {
        lines.push(`Ref: ${rec.reference_id}`);
    }
    if (rec.notes) {
        lines.push(`Note: ${rec.notes}`);
    }
    lines.push('View & download your PDF payslip in the staff app under Profile → Payslips.');
    return lines.join('\n');
}
