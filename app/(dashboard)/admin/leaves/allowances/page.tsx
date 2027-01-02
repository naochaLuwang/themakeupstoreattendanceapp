import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import LeaveAllowancesWorkspace from '@/components/admin/LeaveAllowancesWorkspace';

export default async function LeaveAllowancesPage() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    if (access.profile?.role !== 'admin') redirect('/admin/leaves');

    const initialEmployees = await access.client.from('profiles')
        .select('id, full_name, store_id, is_active').eq('role', 'employee')
        .order('full_name');
    let employees: Array<{ id: string; full_name: string | null; store_id: string | null; is_active?: boolean | null }> =
        (initialEmployees.data ?? []) as unknown as Array<{ id: string; full_name: string | null; store_id: string | null; is_active?: boolean | null }>;
    if (initialEmployees.error) {
        const fallback = await access.client.from('profiles')
            .select('id, full_name, store_id').eq('role', 'employee')
            .order('full_name');
        employees = fallback.data ?? [];
    }
    const visibleEmployees = employees.filter(employee =>
        employee.is_active !== false &&
        (access.profile?.store_id === null || employee.store_id === access.profile?.store_id)
    );

    return <LeaveAllowancesWorkspace adminId={access.userId} employees={visibleEmployees}
        initialYear={Number(getAttendanceDate().slice(0, 4))} />;
}
