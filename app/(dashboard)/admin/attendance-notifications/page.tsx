import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { notificationAdmin } from '@/lib/notifications/server';
import { notificationProviders } from '@/lib/notifications/config';
import AdminNotificationsHub from '@/components/notifications/AdminNotificationsHub';

export const metadata = { title: 'Attendance notifications' };

export default async function AttendanceNotificationPage() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    if (access.profile?.role !== 'admin') {
        return (
            <div role="alert" className="admin-surface-card p-6 space-y-2 max-w-xl">
                <h1 className="admin-section-title">Administrator access required</h1>
                <p className="text-[13.5px] text-[var(--store-muted)]">
                    An administrator configures branch reminder timing and delivery diagnostics.
                </p>
            </div>
        );
    }

    return (
        <AdminNotificationsHub
            userId={access.userId}
            initialAdmin={await notificationAdmin({ action: 'list' })}
            providers={notificationProviders()}
        />
    );
}
