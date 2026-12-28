// app/(dashboard)/admin/layout.tsx
import { getStaffAccess } from '@/lib/admin-client';
import { formatAdminDateHeading, getAdminNavCounts } from '@/lib/admin/overview';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import AdminNav from '@/components/admin/AdminNav';
import AdminTopbar from '@/components/admin/AdminTopbar';
import AdminMobileSearchButton from '@/components/admin/AdminMobileSearchButton';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';
import AppBrand from '@/components/AppBrand';
import ThemeToggle from '@/components/ThemeToggle';
import NotificationFeedProvider from '@/components/notifications/NotificationFeedProvider';
import NotificationPanel from '@/components/store-ops/notifications/NotificationPanel';
import '@/components/workspace.css';
import './admin.css';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    const role = access.profile?.role;
    if (role !== 'admin' && role !== 'manager') redirect('/employee');

    const settingsHref = role === 'admin' ? '/admin/attendance-notifications' : '/admin/store-operations/notifications';
    const [counts, profileNameRes] = await Promise.all([
        getAdminNavCounts(access.client),
        access.client.from('profiles').select('full_name').eq('id', access.userId).maybeSingle(),
    ]);
    const dateLabel = formatAdminDateHeading();

    return (
        <NotificationFeedProvider key={access.userId} userId={access.userId}>
            <div className="admin-shell store-ui">
                <a href="#admin-content" className="admin-skip-link">Skip to content</a>
                <AdminNav
                    canManageEmployees={role === 'admin'}
                    role={role}
                    userName={profileNameRes.data?.full_name ?? ''}
                    initialCounts={counts}
                />

                <div className="admin-main">
                    <div className="admin-brand-mobile">
                        <AppBrand subtitle="Administration" />
                        <div className="admin-header-actions">
                            <AdminMobileSearchButton />
                            <NotificationPanel userId={access.userId} settingsHref={settingsHref} />
                            <ThemeToggle />
                        </div>
                    </div>

                    <AdminTopbar
                        userId={access.userId}
                        settingsHref={settingsHref}
                        canManageEmployees={role === 'admin'}
                        dateLabel={dateLabel}
                        counts={counts}
                    />

                    <div id="admin-content" tabIndex={-1} className="admin-content">
                        <div className="admin-content-inner">
                            <Suspense fallback={<AdminPageSkeleton />}>
                                {children}
                            </Suspense>
                        </div>
                    </div>
                </div>
            </div>
        </NotificationFeedProvider>
    );
}
