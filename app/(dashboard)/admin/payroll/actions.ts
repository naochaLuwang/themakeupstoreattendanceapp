'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServiceClient, getStaffAccess } from '@/lib/admin-client';
import { MONTH_RE, formatMonthLabel } from '@/lib/admin/consolidated-report';
import { formatInr, isMissingSchemaError, type PaymentMethod } from '@/lib/admin/payroll';

const paymentMethodSchema = z.enum(['upi', 'bank', 'cash', 'other']).nullable().optional();

const payrollEntrySchema = z.object({
    employeeId: z.uuid('Select a valid employee.'),
    period: z.string().regex(MONTH_RE, 'Select a valid pay month (YYYY-MM).'),
    baseHours: z.number().finite().min(0, 'Hours cannot be negative.').max(744, 'Hours exceed a single month.'),
    grossPay: z.number().finite().min(0, 'Gross pay cannot be negative.'),
    overtimePay: z.number().finite().min(0, 'Overtime cannot be negative.'),
    bonusPay: z.number().finite().min(0, 'Bonus cannot be negative.'),
    deductions: z.number().finite().min(0, 'Deductions cannot be negative.'),
    netPay: z.number().finite().positive('Amount must be greater than ₹0.'),
    type: z.enum(['salary', 'advance', 'bonus']),
    paymentMethod: paymentMethodSchema,
    referenceId: z.string().trim().max(120, 'Reference ID is too long.').nullable().optional(),
    notes: z.string().trim().max(500, 'Notes are too long.').nullable().optional(),
    notifyEmployee: z.boolean().optional(),
});

const bulkSettleSchema = z.object({
    period: z.string().regex(MONTH_RE, 'Select a valid pay month (YYYY-MM).'),
    paymentMethod: paymentMethodSchema,
    referenceId: z.string().trim().max(120).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    notifyEmployees: z.boolean().optional(),
    entries: z
        .array(
            z.object({
                employeeId: z.uuid(),
                baseHours: z.number().finite().min(0).max(744),
                grossPay: z.number().finite().min(0),
                overtimePay: z.number().finite().min(0),
                bonusPay: z.number().finite().min(0),
                deductions: z.number().finite().min(0),
                netPay: z.number().finite().positive(),
            }),
        )
        .min(1, 'Select at least one employee to settle.')
        .max(200, 'Too many entries in a single batch.'),
});

const lockPeriodSchema = z.object({
    period: z.string().regex(MONTH_RE, 'Invalid pay month.'),
    lock: z.boolean(),
    notes: z.string().trim().max(500).nullable().optional(),
});

const deleteIdSchema = z.uuid('Invalid payroll record ID.');

function revalidatePayrollPaths() {
    revalidatePath('/admin/payroll');
    revalidatePath('/employee/payslips');
}

export interface PayrollActionResult {
    success: boolean;
    error?: string;
    settledCount?: number;
    notifiedCount?: number;
    metadataSaved?: boolean;
}

async function isPeriodLocked(
    client: NonNullable<Awaited<ReturnType<typeof getStaffAccess>>>['client'],
    period: string,
): Promise<boolean> {
    const { data, error } = await client
        .from('payroll_periods')
        .select('status')
        .eq('period_key', period)
        .maybeSingle();

    if (error) {
        if (isMissingSchemaError(error)) return false;
        return false;
    }
    return data?.status === 'locked';
}

async function sendPayrollNotification(params: {
    employeeId: string;
    storeId: string | null;
    actorId: string;
    period: string;
    type: 'salary' | 'advance' | 'bonus';
    netPay: number;
}): Promise<boolean> {
    try {
        const service = createServiceClient();
        const label = formatMonthLabel(params.period);
        const kind =
            params.type === 'advance' ? 'Advance recorded' : params.type === 'bonus' ? 'Bonus credited' : 'Payslip available';
        const body =
            params.type === 'salary'
                ? `Your ${label} salary settlement (${formatInr(params.netPay)}) is ready to view.`
                : `A ${params.type} of ${formatInr(params.netPay)} has been recorded for ${label}.`;

        const { error } = await service.from('notification_log').insert({
            user_id: params.employeeId,
            title: kind,
            body,
            type: 'ops_payroll_paid',
            link: '/employee/payslips',
            created_by: params.actorId,
            operations_store_id: params.storeId,
        });
        return !error;
    } catch {
        // Notification delivery should never fail a committed payroll record.
        return false;
    }
}

function buildInsertRow(params: {
    employeeId: string;
    period: string;
    baseHours: number;
    grossPay: number;
    overtimePay: number;
    bonusPay: number;
    deductions: number;
    netPay: number;
    type: 'salary' | 'advance' | 'bonus';
    paymentMethod?: PaymentMethod | null;
    referenceId?: string | null;
    notes?: string | null;
    actorId: string;
    includeMetadata: boolean;
}) {
    const base = {
        employee_id: params.employeeId,
        month_year: `${params.period}-01`,
        base_hours: Math.round(params.baseHours * 100) / 100,
        gross_pay: Math.round(params.grossPay),
        overtime_pay: Math.round(params.overtimePay),
        bonus_pay: Math.round(params.bonusPay),
        deductions: Math.round(params.deductions),
        net_pay: Math.round(params.netPay),
        type: params.type,
        status: 'paid',
    };

    if (!params.includeMetadata) return base;
    return {
        ...base,
        payment_method: params.paymentMethod ?? null,
        reference_id: params.referenceId?.trim() || null,
        notes: params.notes?.trim() || null,
        created_by: params.actorId,
    };
}

export async function recordPayrollEntry(input: unknown): Promise<PayrollActionResult> {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') {
        return { success: false, error: 'Administrator access is required to record payroll.' };
    }

    const parsed = payrollEntrySchema.safeParse(input);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payroll entry.' };
    }

    const {
        employeeId,
        period,
        baseHours,
        grossPay,
        overtimePay,
        bonusPay,
        deductions,
        netPay,
        type,
        paymentMethod,
        referenceId,
        notes,
        notifyEmployee,
    } = parsed.data;

    if (await isPeriodLocked(access.client, period)) {
        return { success: false, error: `Pay period ${formatMonthLabel(period)} is locked. Unlock it to make changes.` };
    }

    const { data: targetProfile, error: profileError } = await access.client
        .from('profiles')
        .select('store_id')
        .eq('id', employeeId)
        .single();

    if (profileError || !targetProfile) {
        return { success: false, error: 'Employee not found.' };
    }

    if (access.profile.store_id && targetProfile.store_id !== access.profile.store_id) {
        return { success: false, error: 'You can only settle payroll for staff in your branch.' };
    }

    let metadataSaved = true;
    let { error } = await access.client.from('payroll_records').insert(
        buildInsertRow({
            employeeId,
            period,
            baseHours,
            grossPay,
            overtimePay,
            bonusPay,
            deductions,
            netPay,
            type,
            paymentMethod,
            referenceId,
            notes,
            actorId: access.userId,
            includeMetadata: true,
        }),
    );

    if (error && isMissingSchemaError(error)) {
        metadataSaved = false;
        ({ error } = await access.client.from('payroll_records').insert(
            buildInsertRow({
                employeeId,
                period,
                baseHours,
                grossPay,
                overtimePay,
                bonusPay,
                deductions,
                netPay,
                type,
                actorId: access.userId,
                includeMetadata: false,
            }),
        ));
    }

    if (error) {
        return { success: false, error: error.message || 'Could not save payroll record.' };
    }

    let notifiedCount = 0;
    if (notifyEmployee !== false) {
        const sent = await sendPayrollNotification({
            employeeId,
            storeId: targetProfile.store_id ?? null,
            actorId: access.userId,
            period,
            type,
            netPay,
        });
        if (sent) notifiedCount = 1;
    }

    revalidatePayrollPaths();
    return { success: true, settledCount: 1, notifiedCount, metadataSaved };
}

export async function bulkSettlePayroll(input: unknown): Promise<PayrollActionResult> {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') {
        return { success: false, error: 'Administrator access is required to run bulk payroll.' };
    }

    const parsed = bulkSettleSchema.safeParse(input);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid bulk settlement request.' };
    }

    const { period, paymentMethod, referenceId, notes, notifyEmployees, entries } = parsed.data;

    if (await isPeriodLocked(access.client, period)) {
        return { success: false, error: `Pay period ${formatMonthLabel(period)} is locked. Unlock it first.` };
    }

    const ids = entries.map((e) => e.employeeId);
    const { data: profiles, error: profileError } = await access.client
        .from('profiles')
        .select('id, store_id')
        .in('id', ids);

    if (profileError || !profiles) {
        return { success: false, error: 'Could not verify selected employees.' };
    }

    const storeByEmp = new Map<string, string | null>();
    for (const p of profiles) {
        if (access.profile.store_id && p.store_id !== access.profile.store_id) {
            return { success: false, error: 'One or more selected employees are outside your branch.' };
        }
        storeByEmp.set(p.id, p.store_id ?? null);
    }

    const rowsWithMeta = entries.map((e) =>
        buildInsertRow({
            ...e,
            period,
            type: 'salary',
            paymentMethod,
            referenceId,
            notes,
            actorId: access.userId,
            includeMetadata: true,
        }),
    );

    let metadataSaved = true;
    let { error } = await access.client.from('payroll_records').insert(rowsWithMeta);
    if (error && isMissingSchemaError(error)) {
        metadataSaved = false;
        const rowsBase = entries.map((e) =>
            buildInsertRow({
                ...e,
                period,
                type: 'salary',
                actorId: access.userId,
                includeMetadata: false,
            }),
        );
        ({ error } = await access.client.from('payroll_records').insert(rowsBase));
    }

    if (error) {
        return { success: false, error: error.message || 'Could not save bulk settlement.' };
    }

    let notifiedCount = 0;
    if (notifyEmployees !== false) {
        const results = await Promise.all(
            entries.map((entry) =>
                sendPayrollNotification({
                    employeeId: entry.employeeId,
                    storeId: storeByEmp.get(entry.employeeId) ?? null,
                    actorId: access.userId,
                    period,
                    type: 'salary',
                    netPay: entry.netPay,
                }),
            ),
        );
        notifiedCount = results.filter(Boolean).length;
    }

    revalidatePayrollPaths();
    return {
        success: true,
        settledCount: entries.length,
        notifiedCount,
        metadataSaved,
    };
}

export async function setPayrollPeriodLock(input: unknown): Promise<PayrollActionResult> {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') {
        return { success: false, error: 'Administrator access is required to lock or unlock pay periods.' };
    }
    if (access.profile.store_id) {
        return { success: false, error: 'Only a global administrator can lock or unlock pay periods.' };
    }

    const parsed = lockPeriodSchema.safeParse(input);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid period lock request.' };
    }

    const { period, lock, notes } = parsed.data;
    const { error } = await access.client.from('payroll_periods').upsert(
        {
            period_key: period,
            status: lock ? 'locked' : 'open',
            locked_at: lock ? new Date().toISOString() : null,
            locked_by: lock ? access.userId : null,
            notes: notes?.trim() || null,
            created_by: access.userId,
        },
        { onConflict: 'period_key' },
    );

    if (error) {
        if (isMissingSchemaError(error)) {
            return {
                success: false,
                error: 'Apply migration 20261227205500_payroll_enhancements.sql in Supabase to enable period locking.',
            };
        }
        return { success: false, error: error.message || 'Could not update pay period status.' };
    }

    revalidatePayrollPaths();
    return { success: true };
}

export async function deletePayrollEntry(recordId: string): Promise<PayrollActionResult> {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') {
        return { success: false, error: 'Administrator access is required to delete payroll records.' };
    }

    const parsed = deleteIdSchema.safeParse(recordId);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid record ID.' };
    }

    const { data: existing, error: fetchError } = await access.client
        .from('payroll_records')
        .select('employee_id, month_year')
        .eq('id', parsed.data)
        .single();

    if (fetchError || !existing) {
        return { success: false, error: 'Payroll record not found.' };
    }

    const pKey = existing.month_year?.slice(0, 7) ?? '';
    if (pKey && MONTH_RE.test(pKey) && (await isPeriodLocked(access.client, pKey))) {
        return { success: false, error: `Pay period ${formatMonthLabel(pKey)} is locked. Unlock it before deleting.` };
    }

    if (access.profile.store_id) {
        const { data: targetProfile } = await access.client
            .from('profiles')
            .select('store_id')
            .eq('id', existing.employee_id)
            .single();
        if (targetProfile?.store_id !== access.profile.store_id) {
            return { success: false, error: 'You can only manage payroll records for your branch.' };
        }
    }

    const { error } = await access.client.from('payroll_records').delete().eq('id', parsed.data);
    if (error) {
        return { success: false, error: error.message || 'Could not delete payroll record.' };
    }

    revalidatePayrollPaths();
    return { success: true };
}

/** Legacy FormData adapter kept so existing forms remain compatible. */
export async function processPayroll(formData: FormData) {
    const now = new Date();
    const fallbackPeriod = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
    }).format(now);

    const result = await recordPayrollEntry({
        employeeId: String(formData.get('employeeId') ?? ''),
        period: String(formData.get('period') || fallbackPeriod),
        baseHours: Number(formData.get('baseHours') ?? 0) || 0,
        grossPay: Number(formData.get('grossPay') ?? 0) || 0,
        overtimePay: Number(formData.get('overtime') ?? 0) || 0,
        bonusPay: Number(formData.get('bonus') ?? 0) || 0,
        deductions: Number(formData.get('deductions') ?? 0) || 0,
        netPay: Number(formData.get('netPay') ?? 0) || 0,
        type: String(formData.get('type') ?? 'salary') as 'salary' | 'advance' | 'bonus',
    });

    if (!result.success) {
        throw new Error(result.error || 'Payroll action failed.');
    }
}
