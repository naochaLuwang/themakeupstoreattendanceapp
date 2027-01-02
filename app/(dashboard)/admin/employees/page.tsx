import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { isMissingSchemaError } from '@/lib/admin/payroll';
import EmployeesWorkspace, { type EmployeeDirectoryRow } from '@/components/admin/EmployeesWorkspace';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

async function EmployeesContent() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    if (access.profile?.role !== 'admin') redirect('/');

    let profilesQuery = access.client
        .from('profiles')
        .select('id, full_name, username, email, role, store_id, hourly_rate, pay_type, monthly_salary, is_active, deactivated_at')
        .order('full_name')
        .order('id')
        .limit(500);
    if (access.profile.store_id) {
        profilesQuery = profilesQuery.eq('store_id', access.profile.store_id);
    }

    let storesQuery = access.client.from('stores').select('id, name').order('name');
    if (access.profile.store_id) {
        storesQuery = storesQuery.eq('id', access.profile.store_id);
    }

    const [initialProfilesRes, storesRes] = await Promise.all([profilesQuery, storesQuery]);
    let profilesRes = initialProfilesRes;
    if (profilesRes.error && isMissingSchemaError(profilesRes.error)) {
        let fallbackQuery = access.client
            .from('profiles')
            .select('id, full_name, username, email, role, store_id, hourly_rate, pay_type, monthly_salary')
            .order('full_name')
            .order('id')
            .limit(500);
        if (access.profile.store_id) {
            fallbackQuery = fallbackQuery.eq('store_id', access.profile.store_id);
        }
        profilesRes = await fallbackQuery as unknown as typeof initialProfilesRes;
    }
    if (profilesRes.error && isMissingSchemaError(profilesRes.error)) {
        let baseFallbackQuery = access.client
            .from('profiles')
            .select('id, full_name, username, email, role, store_id, hourly_rate')
            .order('full_name')
            .order('id')
            .limit(500);
        if (access.profile.store_id) {
            baseFallbackQuery = baseFallbackQuery.eq('store_id', access.profile.store_id);
        }
        profilesRes = await baseFallbackQuery as unknown as typeof initialProfilesRes;
    }

    if (profilesRes.error || storesRes.error) {
        return (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700">
                Couldn’t load the employee directory. Refresh to try again.
            </p>
        );
    }

    return (
        <EmployeesWorkspace
            employees={(profilesRes.data ?? []) as unknown as EmployeeDirectoryRow[]}
            stores={storesRes.data ?? []}
            currentUserId={access.userId}
            scopedStoreId={access.profile.store_id}
        />
    );
}

export default function EmployeesPage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <EmployeesContent />
        </Suspense>
    );
}
