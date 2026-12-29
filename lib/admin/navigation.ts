export type AdminBadgeKey = 'leaves' | 'swaps' | 'overrides' | 'storeOps';

export interface AdminNavCounts {
    leaves: number;
    swaps: number;
    overrides: number;
    storeOps: number;
}

export type AdminNavIconKey =
    | 'overview'
    | 'attendance'
    | 'storeOps'
    | 'planner'
    | 'roster'
    | 'leaves'
    | 'swaps'
    | 'consolidated'
    | 'graphs'
    | 'geotag'
    | 'payroll'
    | 'employees'
    | 'branches'
    | 'stations'
    | 'notifications';

export interface AdminNavItem {
    href: string;
    label: string;
    mobileLabel?: string;
    group: string;
    icon: AdminNavIconKey;
    badgeKey?: AdminBadgeKey;
    adminOnly?: boolean;
    keywords?: string[];
}

export interface AdminNavGroup {
    id: string;
    label: string;
    items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
    {
        id: 'today',
        label: 'Today',
        items: [
            { href: '/admin', label: 'Overview', mobileLabel: 'Home', group: 'Today', icon: 'overview', keywords: ['live', 'presence', 'floor', 'dashboard', 'home'] },
            { href: '/admin/logs', label: 'Attendance', mobileLabel: 'Logs', group: 'Today', icon: 'attendance', keywords: ['clock in', 'timecard', 'history', 'manual', 'logs'] },
            { href: '/admin/store-operations', label: 'Store ops', mobileLabel: 'Store', group: 'Today', icon: 'storeOps', badgeKey: 'storeOps', keywords: ['store operations', 'checklist', 'damage', 'incident', 'tester', 'audit', 'task', 'restock', 'shelf'] },
        ],
    },
    {
        id: 'scheduling',
        label: 'Scheduling',
        items: [
            { href: '/admin/schedule', label: 'Shift planner', mobileLabel: 'Planner', group: 'Scheduling', icon: 'planner', keywords: ['schedule', 'bulk', 'assign'] },
            { href: '/admin/roaster', label: 'Roster', group: 'Scheduling', icon: 'roster', keywords: ['calendar', 'roaster', 'shifts'] },
            { href: '/admin/leaves', label: 'Leaves', group: 'Scheduling', icon: 'leaves', badgeKey: 'leaves', keywords: ['leave requests', 'time off', 'approve', 'holiday'] },
            { href: '/admin/leaves/allowances', label: 'Leave allowances', group: 'Scheduling', icon: 'leaves', adminOnly: true, keywords: ['annual', 'paid', 'casual', 'medical', 'entitlement', 'balance'] },
            { href: '/admin/weekoff-request', label: 'Swaps', group: 'Scheduling', icon: 'swaps', badgeKey: 'swaps', keywords: ['swap requests', 'weekoff', 'shift swap', 'exchange', 'override', 'overrides', 're-entry'] },
        ],
    },
    {
        id: 'reports',
        label: 'Reports & payroll',
        items: [
            { href: '/admin/reports/consolidated', label: 'Consolidated', group: 'Reports & payroll', icon: 'consolidated', keywords: ['report', 'summary', 'export', 'pdf', 'csv'] },
            { href: '/admin/reports/graphs', label: 'Graphs', group: 'Reports & payroll', icon: 'graphs', keywords: ['attendance graphs', 'charts', 'analytics', 'trends'] },
            { href: '/admin/reports/geotag', label: 'Locations', group: 'Reports & payroll', icon: 'geotag', keywords: ['location audit', 'geofence', 'map', 'gps', 'distance'] },
            { href: '/admin/payroll', label: 'Payroll', group: 'Reports & payroll', icon: 'payroll', keywords: ['salary', 'advance', 'payslip', 'wages'] },
        ],
    },
    {
        id: 'setup',
        label: 'Setup',
        items: [
            { href: '/admin/employees', label: 'Employees', group: 'Setup', icon: 'employees', adminOnly: true, keywords: ['staff', 'users', 'roles', 'accounts'] },
            { href: '/admin/branches', label: 'Branches', group: 'Setup', icon: 'branches', adminOnly: true, keywords: ['store', 'branch', 'locations', 'geofence', 'gps', 'radius', 'map'] },
            { href: '/admin/attendance-stations', label: 'QR stations', group: 'Setup', icon: 'stations', keywords: ['attendance stations', 'qr', 'kiosk', 'scanner'] },
            { href: '/admin/attendance-notifications', label: 'Notifications', group: 'Setup', icon: 'notifications', keywords: ['push', 'alerts', 'reminders', 'settings'] },
        ],
    },
];

export const EMPTY_ADMIN_COUNTS: AdminNavCounts = {
    leaves: 0,
    swaps: 0,
    overrides: 0,
    storeOps: 0,
};

export function getVisibleAdminGroups(canManageEmployees: boolean): AdminNavGroup[] {
    return ADMIN_NAV_GROUPS
        .map(group => ({
            ...group,
            items: group.items.filter(item => !item.adminOnly || canManageEmployees),
        }))
        .filter(group => group.items.length > 0);
}

export function getPrimaryMobileLinks(): AdminNavItem[] {
    const all = ADMIN_NAV_GROUPS.flatMap(group => group.items);
    const primaryHrefs = ['/admin', '/admin/logs', '/admin/store-operations', '/admin/schedule'];
    return primaryHrefs
        .map(href => all.find(item => item.href === href))
        .filter((item): item is AdminNavItem => Boolean(item));
}

export function isAdminNavPathActive(pathname: string, href: string): boolean {
    return pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`));
}

export function findActiveAdminNavItem(pathname: string): AdminNavItem | null {
    const all = ADMIN_NAV_GROUPS.flatMap(group => group.items);
    const match = all
        .filter(item => isAdminNavPathActive(pathname, item.href))
        .sort((a, b) => b.href.length - a.href.length)[0];
    return match ?? null;
}

export function getAdminBadgeCount(item: AdminNavItem, counts: AdminNavCounts): number {
    if (!item.badgeKey) return 0;
    // Swaps & requests handles both shift swaps and re-entry override requests.
    if (item.badgeKey === 'swaps') return (counts.swaps || 0) + (counts.overrides || 0);
    return counts[item.badgeKey] || 0;
}
