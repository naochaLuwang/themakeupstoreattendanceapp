'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    AlertTriangle,
    CheckSquare,
    ClipboardCheck,
    FileText,
    FileWarning,
    FlaskConical,
    LayoutDashboard,
    ListTodo,
    PackageSearch,
    Settings,
    Store,
} from 'lucide-react';
import type { StoreOpsNavCounts } from '@/lib/store-ops/dashboard';

interface StoreOpsNavProps {
    role: string;
    counts?: Partial<StoreOpsNavCounts>;
}

interface ModuleItem {
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
    countKey?: keyof StoreOpsNavCounts;
}

const modules: ModuleItem[] = [
    { href: '/admin/store-operations', label: 'Overview', icon: LayoutDashboard },
    { href: '/admin/store-operations/daily-checklist', label: 'Daily checklist', icon: CheckSquare },
    { href: '/admin/store-operations/shelf-inspection', label: 'Inspections', icon: ClipboardCheck, countKey: 'inspections' },
    { href: '/admin/store-operations/damage-reports', label: 'Damage', icon: AlertTriangle, countKey: 'damage' },
    { href: '/admin/store-operations/incidents', label: 'Incidents', icon: FileWarning, countKey: 'incidents' },
    { href: '/admin/store-operations/tasks', label: 'Tasks', icon: ListTodo, countKey: 'tasks' },
    { href: '/admin/store-operations/testers', label: 'Testers', icon: FlaskConical, countKey: 'testers' },
    { href: '/admin/store-operations/restocking', label: 'Restocking', icon: PackageSearch, countKey: 'restocks' },
    { href: '/admin/store-operations/audits', label: 'Audits', icon: Store },
    { href: '/admin/store-operations/reports', label: 'Reports', icon: FileText },
    { href: '/admin/store-operations/settings', label: 'Settings', icon: Settings },
];

export default function StoreOpsNav({ role, counts }: StoreOpsNavProps) {
    const pathname = usePathname();

    return (
        <nav aria-label="Store operations" data-role={role} className="admin-ops-nav">
            {modules.map(mod => {
                const isActive =
                    pathname === mod.href
                    || (mod.href !== '/admin/store-operations' && pathname.startsWith(`${mod.href}/`));
                const badge = mod.countKey ? (counts?.[mod.countKey] ?? 0) : 0;
                return (
                    <Link
                        key={mod.href}
                        href={mod.href}
                        aria-current={isActive ? 'page' : undefined}
                        className="admin-ops-link"
                    >
                        <mod.icon size={15} strokeWidth={1.5} aria-hidden="true" />
                        <span>{mod.label}</span>
                        {badge > 0 && (
                            <span className="admin-nav-badge admin-nav-badge-alert" aria-label={`${badge} pending`}>
                                {badge > 99 ? '99+' : badge}
                            </span>
                        )}
                    </Link>
                );
            })}
        </nav>
    );
}
