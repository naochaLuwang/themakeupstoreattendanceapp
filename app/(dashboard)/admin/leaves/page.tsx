import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import LeaveRequestsWorkspace from '@/components/admin/LeaveRequestsWorkspace';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

async function AdminLeavesContent() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    const [employeesRes, storesRes] = await Promise.all([
        access.client
            .from('profiles')
            .select('id, full_name, store_id')
            .eq('role', 'employee')
            .order('full_name'),
        access.client
            .from('stores')
            .select('id, name')
            .order('name'),
    ]);

    const employees = (employeesRes.data ?? []).map(emp => ({
        id: emp.id,
        full_name: emp.full_name || 'Staff member',
        store_id: emp.store_id,
    }));

    return (
        <LeaveRequestsWorkspace
            adminId={access.userId}
            employees={employees}
            stores={storesRes.data ?? []}
            todayDate={getAttendanceDate()}
            canManageAllowances={access.profile?.role === 'admin'}
        />
    );
}

export default function AdminLeavesPage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <AdminLeavesContent />
        </Suspense>
    );
}
