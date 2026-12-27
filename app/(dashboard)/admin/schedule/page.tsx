import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import ShiftPlannerWorkspace from '@/components/admin/ShiftPlannerWorkspace';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

async function ScheduleContent() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    const [employeesRes, storesRes, presetsRes] = await Promise.all([
        access.client
            .from('profiles')
            .select('id, full_name, store_id')
            .eq('role', 'employee')
            .order('full_name'),
        access.client
            .from('stores')
            .select('id, name')
            .order('name'),
        access.client
            .from('shift_presets')
            .select('*')
            .order('created_at', { ascending: true }),
    ]);

    const employees = (employeesRes.data ?? []).map(emp => ({
        id: emp.id,
        full_name: emp.full_name || 'Staff member',
        store_id: emp.store_id,
    }));

    return (
        <ShiftPlannerWorkspace
            employees={employees}
            stores={storesRes.data ?? []}
            initialPresets={presetsRes.data ?? []}
            todayDate={getAttendanceDate()}
        />
    );
}

export default function AdminSchedulePage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <ScheduleContent />
        </Suspense>
    );
}
