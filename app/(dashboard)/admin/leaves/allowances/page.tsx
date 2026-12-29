import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import LeaveAllowancesWorkspace from '@/components/admin/LeaveAllowancesWorkspace';

export default async function LeaveAllowancesPage() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    if (access.profile?.role !== 'admin') redirect('/admin/leaves');

    const { data: employees } = await access.client.from('profiles')
        .select('id, full_name, store_id').eq('role', 'employee')
        .order('full_name');
    const visibleEmployees = (employees ?? []).filter(employee =>
        access.profile?.store_id === null || employee.store_id === access.profile?.store_id
    );

    return <LeaveAllowancesWorkspace adminId={access.userId} employees={visibleEmployees}
        initialYear={Number(getAttendanceDate().slice(0, 4))} />;
}
