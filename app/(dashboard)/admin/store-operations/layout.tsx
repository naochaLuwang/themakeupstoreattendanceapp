import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getStoreOpsNavCounts } from '@/lib/store-ops/dashboard';
import StoreOpsNav from './StoreOpsNav';

export default async function StoreOperationsLayout({ children }: { children: React.ReactNode }) {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    const role = access.profile?.role || 'employee';
    const counts = await getStoreOpsNavCounts(access.client);

    return (
        <div className="space-y-6">
            <StoreOpsNav role={role} counts={counts} />
            {children}
        </div>
    );
}
