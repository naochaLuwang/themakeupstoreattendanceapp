import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import {
    MONTH_RE,
    buildEmployeeMonthReport,
    parseMonthBounds,
    type ConsolidatedAttendanceRow,
    type ConsolidatedLeaveRow,
    type ConsolidatedShiftRow,
} from '@/lib/admin/consolidated-report';
import { isMissingSchemaError, type PayType, type SharedPayrollRecord } from '@/lib/admin/payroll';
import PayrollWorkspace, {
    type PayrollEmployeeRow,
    type PayrollStoreOption,
} from '@/components/admin/PayrollWorkspace';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

interface BasicProfileRow {
    id: string;
    full_name: string | null;
    email: string;
    username: string | null;
    hourly_rate: number | null;
    store_id: string | null;
    role: 'admin' | 'manager' | 'employee';
    pay_type?: PayType | null;
    monthly_salary?: number | null;
}

async function PayrollContent({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    if (access.profile?.role !== 'admin') {
        return (
            <div className="admin-surface-card flex flex-col items-center justify-center gap-3 p-12 text-center">
                <ShieldAlert size={28} style={{ color: 'var(--store-warning)' }} aria-hidden />
                <h1 className="admin-section-title text-base">Administrator access required</h1>
                <p className="max-w-sm text-sm" style={{ color: 'var(--store-muted)' }}>
                    Payroll settlements and salary records can only be managed by an administrator.
                </p>
                <Link href="/admin" className="admin-btn-secondary mt-2">
                    Back to overview
                </Link>
            </div>
        );
    }

    const { month } = await searchParams;
    const todayIst = getAttendanceDate();
    const currentMonth = todayIst.slice(0, 7);
    const selectedMonth = month && MONTH_RE.test(month) ? month : currentMonth;
    const bounds = parseMonthBounds(selectedMonth);

    let enhancementsReady = true;

    const [storesRes, attendanceRes, shiftsRes, leavesRes, periodRes] = await Promise.all([
        access.client.from('stores').select('id, name').order('name'),
        access.client
            .from('attendance')
            .select('id, employee_id, shift_id, check_in, check_out')
            .gte('check_in', bounds.attendanceStartIso)
            .lt('check_in', bounds.attendanceEndIso),
        access.client
            .from('shifts')
            .select('id, employee_id, start_time, end_time, shift_label')
            .gte('start_time', bounds.shiftStartIso)
            .lt('start_time', bounds.shiftEndIso),
        access.client
            .from('leave_requests')
            .select('id, employee_id, start_date, end_date, reason')
            .eq('status', 'approved')
            .lte('start_date', bounds.endDate)
            .gte('end_date', bounds.startDate),
        access.client
            .from('payroll_periods')
            .select('status, locked_at, notes')
            .eq('period_key', selectedMonth)
            .maybeSingle(),
    ]);

    if (periodRes.error && isMissingSchemaError(periodRes.error)) {
        enhancementsReady = false;
    }

    // Query enhanced columns first, fall back cleanly if migration isn't applied yet.
    let profilesRes = await access.client
        .from('profiles')
        .select('id, full_name, email, username, hourly_rate, pay_type, monthly_salary, store_id, role')
        .eq('role', 'employee')
        .order('full_name');

    if (profilesRes.error && isMissingSchemaError(profilesRes.error)) {
        enhancementsReady = false;
        profilesRes = await access.client
            .from('profiles')
            .select('id, full_name, email, username, hourly_rate, store_id, role')
            .eq('role', 'employee')
            .order('full_name') as unknown as typeof profilesRes;
    }

    let historyRes = await access.client
        .from('payroll_records')
        .select('id, employee_id, month_year, base_hours, gross_pay, overtime_pay, bonus_pay, deductions, net_pay, type, status, payment_method, reference_id, notes, created_by, updated_at, created_at, profiles!employee_id(full_name, email)')
        .order('created_at', { ascending: false });

    if (historyRes.error && isMissingSchemaError(historyRes.error)) {
        enhancementsReady = false;
        historyRes = await access.client
            .from('payroll_records')
            .select('id, employee_id, month_year, base_hours, gross_pay, overtime_pay, bonus_pay, deductions, net_pay, type, status, created_at, profiles!employee_id(full_name, email)')
            .order('created_at', { ascending: false }) as unknown as typeof historyRes;
    }

    const profiles = (profilesRes.data ?? []) as unknown as BasicProfileRow[];
    const stores = (storesRes.data ?? []) as PayrollStoreOption[];
    const allAttendance = (attendanceRes.data ?? []) as ConsolidatedAttendanceRow[];
    const allShifts = (shiftsRes.data ?? []) as ConsolidatedShiftRow[];
    const allLeaves = (leavesRes.data ?? []) as ConsolidatedLeaveRow[];
    const history = (historyRes.data ?? []) as unknown as SharedPayrollRecord[];

    const loadError =
        profilesRes.error?.message ??
        attendanceRes.error?.message ??
        shiftsRes.error?.message ??
        leavesRes.error?.message ??
        historyRes.error?.message ??
        null;

    const attByEmp = new Map<string, ConsolidatedAttendanceRow[]>();
    for (const row of allAttendance) {
        const list = attByEmp.get(row.employee_id) ?? [];
        list.push(row);
        attByEmp.set(row.employee_id, list);
    }

    const shiftsByEmp = new Map<string, ConsolidatedShiftRow[]>();
    for (const row of allShifts) {
        if (!row.employee_id) continue;
        const list = shiftsByEmp.get(row.employee_id) ?? [];
        list.push(row);
        shiftsByEmp.set(row.employee_id, list);
    }

    const leavesByEmp = new Map<string, ConsolidatedLeaveRow[]>();
    for (const row of allLeaves) {
        const list = leavesByEmp.get(row.employee_id) ?? [];
        list.push(row);
        leavesByEmp.set(row.employee_id, list);
    }

    const storeNames = new Map<string, string>();
    for (const store of stores) {
        if (store.name) storeNames.set(store.id, store.name);
    }

    const employees: PayrollEmployeeRow[] = profiles.map((profile) => {
        const completedAttendance = (attByEmp.get(profile.id) ?? []).filter((a) => Boolean(a.check_out));
        const report = buildEmployeeMonthReport(
            selectedMonth,
            shiftsByEmp.get(profile.id) ?? [],
            completedAttendance,
            leavesByEmp.get(profile.id) ?? [],
            todayIst,
        );

        const activeSessionsCount = (attByEmp.get(profile.id) ?? []).filter((a) => !a.check_out).length;

        return {
            employeeId: profile.id,
            fullName: profile.full_name?.trim() || profile.username?.trim() || 'Unnamed employee',
            email: profile.email ?? null,
            storeId: profile.store_id ?? null,
            storeName: profile.store_id ? storeNames.get(profile.store_id) ?? null : null,
            payType: profile.pay_type === 'monthly_fixed' ? 'monthly_fixed' : 'hourly',
            hourlyRate: Number(profile.hourly_rate ?? 0),
            monthlySalary: profile.monthly_salary !== null && profile.monthly_salary !== undefined
                ? Number(profile.monthly_salary)
                : null,
            workedMinutes: report.summary.totalWorkedMin,
            overtimeMinutes: report.summary.totalOvertimeMin,
            presentDays: report.summary.presentDays,
            scheduledDays: report.summary.scheduledDays,
            absentDays: report.summary.absentDays,
            leaveDays: report.summary.leaveDays,
            activeSessionsCount,
        };
    });

    const periodLocked = !periodRes.error && periodRes.data?.status === 'locked';
    const periodLockedAt = !periodRes.error ? periodRes.data?.locked_at ?? null : null;

    return (
        <PayrollWorkspace
            employees={employees}
            stores={stores}
            history={history}
            selectedMonth={selectedMonth}
            currentMonth={currentMonth}
            periodLocked={periodLocked}
            periodLockedAt={periodLockedAt}
            canLockPeriod={!access.profile.store_id}
            enhancementsReady={enhancementsReady}
            loadError={loadError}
        />
    );
}

export default function PayrollPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <PayrollContent searchParams={searchParams} />
        </Suspense>
    );
}
