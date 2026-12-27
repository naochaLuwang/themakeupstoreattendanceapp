import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import ConsolidatedReportWorkspace from '@/components/admin/ConsolidatedReportWorkspace';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';
import type { ConsolidatedEmployee, ConsolidatedStore } from '@/lib/admin/consolidated-report';

async function ConsolidatedReportContent() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    const [employeesRes, storesRes] = await Promise.all([
        access.client
            .from('profiles')
            .select('id, full_name, username, role, store_id')
            .order('full_name'),
        access.client
            .from('stores')
            .select('id, name')
            .order('name'),
    ]);

    const todayIst = getAttendanceDate();

    return (
        <ConsolidatedReportWorkspace
            employees={(employeesRes.data ?? []) as ConsolidatedEmployee[]}
            stores={(storesRes.data ?? []) as ConsolidatedStore[]}
            initialMonth={todayIst.slice(0, 7)}
            todayIst={todayIst}
        />
    );
}

export default function ConsolidatedOutputReportPage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <ConsolidatedReportContent />
        </Suspense>
    );
}
