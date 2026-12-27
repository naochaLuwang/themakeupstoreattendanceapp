import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    ClipboardCheck,
    Moon,
    PackagePlus,
    ScanEye,
    Sun,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getAttendanceDate } from '@/lib/attendance/date';
import { addScheduleDays } from '@/lib/attendance/schedule';
import EmployeeOperationIcon from '@/components/employee/EmployeeOperationIcon';
import {
    employeeOperationsModules,
    employeeOperationsRoot,
    type EmployeeOperationPath,
} from '@/lib/store-ops/employee-navigation';

export const metadata = { title: 'Store operations' };

interface ModuleBadge {
    text: string;
    tone: 'neutral' | 'positive' | 'warning' | 'negative' | 'accent';
}

export default async function EmployeeStoreOperationsPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');

    const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, store_id')
        .eq('id', user.id)
        .single();

    const todayIst = getAttendanceDate();
    const soonDate = addScheduleDays(todayIst, 14);
    const istHour = Number(
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            hour12: false,
        }).format(new Date()),
    );
    const focusType: 'opening' | 'closing' = istHour >= 15 ? 'closing' : 'opening';
    const storeId = profile?.store_id ?? null;

    const storeQuery = storeId ? supabase.from('stores').select('name').eq('id', storeId).maybeSingle() : null;
    let checklistsQuery = supabase
        .from('daily_checklists')
        .select('type, status')
        .eq('date', todayIst)
        .is('superseded_at', null);
    const tasksQuery = supabase
        .from('tasks')
        .select('id', { count: 'exact', head: true })
        .eq('assigned_to', user.id)
        .in('status', ['pending', 'in_progress']);
    let testersQuery = supabase
        .from('testers')
        .select('id', { count: 'exact', head: true })
        .lte('expiry_date', soonDate);
    let incidentsQuery = supabase
        .from('incidents')
        .select('id', { count: 'exact', head: true })
        .in('status', ['open', 'in_progress']);
    let restocksQuery = supabase
        .from('restock_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending');
    const notificationsQuery = supabase
        .from('notification_log')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false)
        .like('type', 'ops_%');

    if (storeId) {
        checklistsQuery = checklistsQuery.eq('store_id', storeId);
        testersQuery = testersQuery.eq('store_id', storeId);
        incidentsQuery = incidentsQuery.eq('store_id', storeId);
        restocksQuery = restocksQuery.eq('store_id', storeId);
    }

    const [
        storeRes,
        checklistsRes,
        tasksRes,
        testersRes,
        incidentsRes,
        restocksRes,
        notificationsRes,
    ] = await Promise.all([
        storeQuery ?? Promise.resolve({ data: null }),
        checklistsQuery,
        tasksQuery,
        testersQuery,
        incidentsQuery,
        restocksQuery,
        notificationsQuery,
    ]);

    const storeName = storeRes.data?.name ?? null;
    const checklists = checklistsRes.data ?? [];
    const openingDone = checklists.some((c) => c.type === 'opening' && c.status === 'completed');
    const closingDone = checklists.some((c) => c.type === 'closing' && c.status === 'completed');
    const focusRow = checklists.find((c) => c.type === focusType);
    const focusStatus: 'completed' | 'in_progress' | 'not_started' =
        focusRow?.status === 'completed'
            ? 'completed'
            : focusRow?.status === 'in_progress'
              ? 'in_progress'
              : 'not_started';

    const openTasks = tasksRes.count ?? 0;
    const expiringTesters = testersRes.count ?? 0;
    const openIncidents = incidentsRes.count ?? 0;
    const pendingRestocks = restocksRes.count ?? 0;
    const unreadAlerts = notificationsRes.count ?? 0;

    const badges: Partial<Record<EmployeeOperationPath, ModuleBadge>> = {};
    if (openTasks > 0) {
        badges.tasks = { text: `${openTasks} open`, tone: 'accent' };
    }
    if (openingDone && closingDone) {
        badges['daily-checklist'] = { text: 'Both done', tone: 'positive' };
    } else if (focusStatus === 'completed') {
        badges['daily-checklist'] = { text: `${focusType === 'opening' ? 'Open' : 'Close'} done`, tone: 'positive' };
    } else if (focusStatus === 'in_progress') {
        badges['daily-checklist'] = { text: 'In progress', tone: 'warning' };
    } else {
        badges['daily-checklist'] = { text: `${focusType === 'opening' ? 'Open' : 'Close'} due`, tone: 'warning' };
    }
    if (expiringTesters > 0) {
        badges.testers = { text: `${expiringTesters} expiring`, tone: 'warning' };
    }
    if (openIncidents > 0) {
        badges.incidents = { text: `${openIncidents} open`, tone: 'negative' };
    }
    if (pendingRestocks > 0) {
        badges.restocking = { text: `${pendingRestocks} pending`, tone: 'neutral' };
    }
    if (unreadAlerts > 0) {
        badges.notifications = { text: `${unreadAlerts} new`, tone: 'accent' };
    }

    const quickActions = [
        {
            href: `${employeeOperationsRoot}/shelf-inspection/new`,
            label: 'Inspect shelf',
            icon: ScanEye,
        },
        {
            href: `${employeeOperationsRoot}/restocking/new`,
            label: 'Restock',
            icon: PackagePlus,
        },
        {
            href: `${employeeOperationsRoot}/damage-reports/new`,
            label: 'Log damage',
            icon: ClipboardCheck,
        },
        {
            href: `${employeeOperationsRoot}/incidents/new`,
            label: 'Report issue',
            icon: AlertTriangle,
        },
    ];

    return (
        <div className="ops-overview">
            <header className="ops-page-heading">
                <div>
                    <h1>Store operations</h1>
                    <p>{storeName ? `${storeName} · Everything for today’s shift` : 'Daily routines, tasks, and quick reports'}</p>
                </div>
            </header>

            {/* Primary Focus Banner: Today's Checklist */}
            <Link
                href={`${employeeOperationsRoot}/daily-checklist`}
                className="ops-hub-focus"
                data-done={focusStatus === 'completed'}
            >
                <div className="ops-hub-focus-icon">
                    {focusStatus === 'completed' ? (
                        <CheckCircle2 size={22} aria-hidden />
                    ) : focusType === 'opening' ? (
                        <Sun size={22} aria-hidden />
                    ) : (
                        <Moon size={22} aria-hidden />
                    )}
                </div>
                <div className="min-w-0 flex-1">
                    <p className="ops-hub-focus-title">
                        {focusType === 'opening' ? 'Opening checklist' : 'Closing checklist'}
                    </p>
                    <p className="ops-hub-focus-meta">
                        {focusStatus === 'completed'
                            ? 'Completed for today'
                            : focusStatus === 'in_progress'
                              ? 'In progress — tap to continue'
                              : 'Not started yet — tap to begin'}
                    </p>
                </div>
                <ArrowRight size={18} className="ops-hub-focus-arrow" aria-hidden />
            </Link>

            {/* 1-Tap Quick Actions */}
            <section aria-label="Quick reports" className="ops-hub-quick-section">
                <p className="ops-hub-section-label">Quick report</p>
                <div className="ops-hub-quick-grid">
                    {quickActions.map((action) => {
                        const Icon = action.icon;
                        return (
                            <Link key={action.href} href={action.href} className="ops-hub-quick-btn">
                                <Icon size={18} strokeWidth={1.6} aria-hidden />
                                <span>{action.label}</span>
                            </Link>
                        );
                    })}
                </div>
            </section>

            {/* All Modules Grid with Live Counts */}
            <section aria-label="Store modules" className="ops-hub-quick-section">
                <p className="ops-hub-section-label">All modules</p>
                <div className="ops-module-cards">
                    {employeeOperationsModules.map((module) => {
                        const badge = badges[module.path];
                        return (
                            <Link
                                key={module.path}
                                href={`${employeeOperationsRoot}/${module.path}`}
                                className="ops-module-card"
                            >
                                <div className="ops-module-card-top">
                                    <span className="ops-module-icon">
                                        <EmployeeOperationIcon name={module.path} size={20} />
                                    </span>
                                    {badge && (
                                        <span className="ops-hub-badge" data-tone={badge.tone}>
                                            {badge.text}
                                        </span>
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <h2>{module.label}</h2>
                                    <p>{module.description}</p>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </section>
        </div>
    );
}
