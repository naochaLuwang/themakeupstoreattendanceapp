// app/(dashboard)/admin/page.tsx
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, ClipboardCheck, Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { formatAdminDateHeading, formatAdminGreeting, getAdminOverviewData } from '@/lib/admin/overview';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';
import LiveFloorPanel from '@/components/admin/LiveFloorPanel';

async function AdminOverviewContent() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    const overview = await getAdminOverviewData(access.client, access.userId);
    const greeting = formatAdminGreeting();
    const dateLabel = formatAdminDateHeading();
    const title = overview.adminName ? `${greeting}, ${overview.adminName}` : greeting;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title={title}
                description={`${dateLabel} · Live floor status, approvals, and store operations`}
                actions={
                    <>
                        <Link href="/admin/logs" className="admin-btn-secondary">
                            <ClipboardCheck size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Attendance logs</span>
                        </Link>
                        <Link href="/admin/schedule" className="admin-btn-secondary">
                            <CalendarDays size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Shift planner</span>
                        </Link>
                        <Link href="/admin/store-operations/tasks/new" className="admin-btn-primary">
                            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>New task</span>
                        </Link>
                    </>
                }
            />

            <LiveFloorPanel
                todayDate={overview.todayDate}
                stores={overview.stores}
                counts={overview.counts}
                attention={overview.attention}
                storeOps={overview.storeOps}
            />
        </div>
    );
}

export default function AdminLivePage() {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <AdminOverviewContent />
        </Suspense>
    );
}
