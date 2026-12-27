import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import AttendanceLedger from '@/components/admin/AttendanceLedger';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

async function AttendanceLogsContent() {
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
            .select('id, label, start_time, end_time')
            .order('start_time'),
    ]);

    return (
        <AttendanceLedger
            employees={employeesRes.data ?? []}
            stores={storesRes.data ?? []}
            shiftPresets={presetsRes.data ?? []}
            initialDate={getAttendanceDate()}
        />
    );
}

export default function AttendanceLogPage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <AttendanceLogsContent />
        </Suspense>
    );
}
