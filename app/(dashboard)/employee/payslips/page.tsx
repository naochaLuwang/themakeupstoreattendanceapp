import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isMissingSchemaError, type SharedPayrollRecord } from '@/lib/admin/payroll';
import EmployeePayslipsClient from '@/components/employee/EmployeePayslipsClient';

export default async function EmployeePayslipsPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');

    let historyRes = await supabase
        .from('payroll_records')
        .select('id, employee_id, month_year, base_hours, gross_pay, overtime_pay, bonus_pay, deductions, net_pay, type, status, payment_method, reference_id, notes, created_at, profiles!employee_id(full_name, email)')
        .eq('employee_id', user.id)
        .order('created_at', { ascending: false });

    if (historyRes.error && isMissingSchemaError(historyRes.error)) {
        historyRes = await supabase
            .from('payroll_records')
            .select('id, employee_id, month_year, base_hours, gross_pay, overtime_pay, bonus_pay, deductions, net_pay, type, status, created_at, profiles!employee_id(full_name, email)')
            .eq('employee_id', user.id)
            .order('created_at', { ascending: false }) as unknown as typeof historyRes;
    }

    return (
        <div className="employee-screen employee-payslips-screen space-y-6">
            <header className="employee-page-heading">
                <h1 className="text-3xl font-medium text-slate-900">Payslips</h1>
                <p className="text-sm text-slate-500 mt-2">View your pay history and download payslips</p>
            </header>
            <EmployeePayslipsClient history={(historyRes.data ?? []) as unknown as SharedPayrollRecord[]} />
        </div>
    );
}
