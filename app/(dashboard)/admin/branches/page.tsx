import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import BranchesWorkspace, { type BranchRow } from '@/components/admin/BranchesWorkspace';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

export const metadata = { title: 'Branches & locations' };

async function BranchesContent() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    if (access.profile?.role !== 'admin') {
        return (
            <div role="alert" className="admin-surface-card p-6 space-y-2 max-w-xl">
                <h1 className="admin-section-title">Administrator access required</h1>
                <p className="text-[13.5px] text-[var(--store-muted)]">
                    Only administrators can add or edit store branches and geofence locations.
                </p>
            </div>
        );
    }

    let storesQuery = access.client
        .from('stores')
        .select('id, name, lat, lng, radius_meters')
        .order('name');
    if (access.profile.store_id) {
        storesQuery = storesQuery.eq('id', access.profile.store_id);
    }

    const [storesRes, profilesRes, stationsRes] = await Promise.all([
        storesQuery,
        access.client.from('profiles').select('store_id'),
        access.client.from('attendance_stations').select('store_id'),
    ]);

    if (storesRes.error) {
        return (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700">
                Couldn’t load branches. Refresh to try again.
            </p>
        );
    }

    const staffCounts = new Map<string, number>();
    for (const row of profilesRes.data ?? []) {
        if (row.store_id) staffCounts.set(row.store_id, (staffCounts.get(row.store_id) ?? 0) + 1);
    }

    const stationCounts = new Map<string, number>();
    for (const row of stationsRes.data ?? []) {
        if (row.store_id) stationCounts.set(row.store_id, (stationCounts.get(row.store_id) ?? 0) + 1);
    }

    const branches: BranchRow[] = (storesRes.data ?? []).map(store => ({
        ...store,
        staffCount: staffCounts.get(store.id) ?? 0,
        stationCount: stationCounts.get(store.id) ?? 0,
    }));

    return (
        <BranchesWorkspace
            branches={branches}
            canCreateOrDelete={!access.profile.store_id}
        />
    );
}

export default function BranchesPage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <BranchesContent />
        </Suspense>
    );
}
