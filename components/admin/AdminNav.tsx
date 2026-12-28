'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    ChevronDown,
    LogOut,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
    X,
} from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import AppBrand from '@/components/AppBrand';
import AdminNavIcon from '@/components/admin/AdminNavIcon';
import { nativeFeedback } from '@/lib/native/experience';
import { WORKSPACE_LOGO, WORKSPACE_NAME } from '@/lib/branding';
import { createClient } from '@/lib/supabase/client';
import {
    EMPTY_ADMIN_COUNTS,
    getAdminBadgeCount,
    getPrimaryMobileLinks,
    getVisibleAdminGroups,
    isAdminNavPathActive,
    type AdminNavCounts,
} from '@/lib/admin/navigation';

interface AdminNavProps {
    canManageEmployees: boolean;
    role: 'admin' | 'manager';
    userName?: string;
    initialCounts?: AdminNavCounts;
}

const RAIL_STORAGE_KEY = 'hrm:admin-sidebar-collapsed:v1';
const GROUPS_STORAGE_KEY = 'hrm:admin-sidebar-groups:v1';
const DEFAULT_OPEN_GROUPS: Record<string, boolean> = {
    today: true,
    scheduling: true,
    reports: false,
    setup: false,
};

export default function AdminNav({
    canManageEmployees,
    role,
    userName = '',
    initialCounts = EMPTY_ADMIN_COUNTS,
}: AdminNavProps) {
    const pathname = usePathname();
    const supabase = useMemo(() => createClient(), []);
    const [counts, setCounts] = useState<AdminNavCounts>(initialCounts);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(DEFAULT_OPEN_GROUPS);
    const dialogRef = useRef<HTMLDialogElement>(null);

    const groups = useMemo(() => getVisibleAdminGroups(canManageEmployees), [canManageEmployees]);
    const primaryLinks = useMemo(() => getPrimaryMobileLinks(), []);
    const primaryHrefSet = useMemo(() => new Set(primaryLinks.map(link => link.href)), [primaryLinks]);

    const moreGroups = useMemo(
        () =>
            groups
                .map(group => ({
                    ...group,
                    items: group.items.filter(item => !primaryHrefSet.has(item.href)),
                }))
                .filter(group => group.items.length > 0),
        [groups, primaryHrefSet]
    );

    const moreIsActive = moreGroups.some(group => group.items.some(item => isAdminNavPathActive(pathname, item.href)));
    const moreBadgeTotal = counts.leaves + counts.swaps + counts.overrides;

    // Restore persisted sidebar collapse and open-group state after hydration.
    useEffect(() => {
        try {
            if (window.localStorage.getItem(RAIL_STORAGE_KEY) === '1') setCollapsed(true);
            const savedGroups = window.localStorage.getItem(GROUPS_STORAGE_KEY);
            if (savedGroups) {
                const parsed = JSON.parse(savedGroups) as Record<string, boolean>;
                if (parsed && typeof parsed === 'object') {
                    setOpenGroups(prev => ({ ...prev, ...parsed, today: true }));
                }
            }
        } catch {
            // Optional preference.
        }
    }, []);

    // Always ensure the group containing the active route is expanded.
    useEffect(() => {
        const activeGroup = groups.find(group =>
            group.items.some(item => isAdminNavPathActive(pathname, item.href))
        );
        if (!activeGroup || activeGroup.id === 'today') return;
        setOpenGroups(prev => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    }, [pathname, groups]);

    const toggleCollapsed = () => {
        setCollapsed(prev => {
            const next = !prev;
            try { window.localStorage.setItem(RAIL_STORAGE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
            return next;
        });
    };

    const toggleGroup = (groupId: string) => {
        setOpenGroups(prev => {
            const next = { ...prev, [groupId]: !prev[groupId] };
            try { window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
            return next;
        });
    };

    const refreshCounts = useCallback(async () => {
        try {
            const [leavesRes, swapsRes, damageRes, incidentsRes] = await Promise.all([
                supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
                supabase.from('swap_requests').select('id, message').eq('status', 'pending'),
                supabase.from('damage_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
                supabase.from('incidents').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
            ]);
            if (leavesRes.error || swapsRes.error || damageRes.error || incidentsRes.error) return;
            const swapRows = swapsRes.data ?? [];
            const overrides = swapRows.filter(row => row.message?.startsWith('OVERRIDE REQUEST')).length;
            setCounts({
                leaves: leavesRes.count ?? 0,
                swaps: swapRows.length - overrides,
                overrides,
                storeOps: (damageRes.count ?? 0) + (incidentsRes.count ?? 0),
            });
        } catch {
            // Keep existing counts if a background refresh fails.
        }
    }, [supabase]);

    useEffect(() => {
        const channel = supabase
            .channel('admin-nav-counts')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => void refreshCounts())
            .on('postgres_changes', { event: '*', schema: 'public', table: 'swap_requests' }, () => void refreshCounts())
            .on('postgres_changes', { event: '*', schema: 'public', table: 'damage_reports' }, () => void refreshCounts())
            .on('postgres_changes', { event: '*', schema: 'public', table: 'incidents' }, () => void refreshCounts())
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [supabase, refreshCounts]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (isMenuOpen && !dialog.open) dialog.showModal();
        if (!isMenuOpen && dialog.open) dialog.close();
        if (!isMenuOpen) return;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const desktop = window.matchMedia('(min-width: 1024px)');
        const closeOnDesktop = () => { if (desktop.matches) setIsMenuOpen(false); };
        desktop.addEventListener('change', closeOnDesktop);
        return () => {
            document.body.style.overflow = previousOverflow;
            desktop.removeEventListener('change', closeOnDesktop);
        };
    }, [isMenuOpen]);

    const displayName = userName.trim() || (role === 'admin' ? 'Administrator' : 'Manager');
    const initials = displayName
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join('') || 'A';

    return (
        <>
            <aside className={`admin-sidebar${collapsed ? ' admin-sidebar-collapsed' : ''}`}>
                {/* Brand + Collapse Toggle */}
                <div className="admin-sidebar-header">
                    <Link
                        href="/admin"
                        className="admin-sidebar-brand-link"
                        aria-label={`${WORKSPACE_NAME} — admin overview`}
                        title={collapsed ? WORKSPACE_NAME : undefined}
                    >
                        {collapsed ? (
                            <Image
                                src={WORKSPACE_LOGO}
                                alt=""
                                width={34}
                                height={34}
                                className="rounded-lg object-contain shrink-0"
                            />
                        ) : (
                            <AppBrand subtitle="Administration" />
                        )}
                    </Link>

                    <button
                        type="button"
                        onClick={toggleCollapsed}
                        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        aria-expanded={!collapsed}
                        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        className="admin-rail-toggle"
                    >
                        {collapsed
                            ? <PanelLeftOpen size={16} strokeWidth={1.6} aria-hidden="true" />
                            : <PanelLeftClose size={16} strokeWidth={1.6} aria-hidden="true" />}
                    </button>
                </div>

                {/* Grouped Navigation */}
                <nav aria-label="Admin navigation" className="admin-sidebar-links">
                    {groups.map(group => {
                        const isPrimary = group.id === 'today';
                        const isOpen = isPrimary || collapsed || Boolean(openGroups[group.id]);
                        const groupBadgeTotal = group.items.reduce(
                            (sum, item) => sum + getAdminBadgeCount(item, counts),
                            0
                        );

                        return (
                            <div
                                key={group.id}
                                className={`admin-nav-group${!isPrimary ? ' admin-nav-group-spaced' : ''}`}
                            >
                                {!isPrimary && !collapsed && (
                                    <button
                                        type="button"
                                        onClick={() => toggleGroup(group.id)}
                                        aria-expanded={isOpen}
                                        className="admin-nav-group-toggle"
                                    >
                                        <span className="admin-nav-group-title">{group.label}</span>
                                        <span className="flex items-center gap-1.5">
                                            {!isOpen && groupBadgeTotal > 0 && (
                                                <span className="admin-nav-badge admin-nav-badge-alert">
                                                    {groupBadgeTotal > 99 ? '99+' : groupBadgeTotal}
                                                </span>
                                            )}
                                            <ChevronDown
                                                size={14}
                                                strokeWidth={1.7}
                                                aria-hidden="true"
                                                className={`transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                                            />
                                        </span>
                                    </button>
                                )}

                                {!isPrimary && collapsed && (
                                    <div className="admin-nav-divider" aria-hidden="true" />
                                )}

                                {isOpen && (
                                    <div className="grid gap-0.5">
                                        {group.items.map(link => {
                                            const active = isAdminNavPathActive(pathname, link.href);
                                            const count = getAdminBadgeCount(link, counts);
                                            return (
                                                <Link
                                                    key={link.href}
                                                    href={link.href}
                                                    aria-current={active ? 'page' : undefined}
                                                    title={collapsed ? (count > 0 ? `${link.label} (${count})` : link.label) : undefined}
                                                    className={`admin-nav-link ${active ? 'admin-nav-link-active' : ''}`}
                                                >
                                                    <span className="admin-nav-icon-wrap">
                                                        <AdminNavIcon name={link.icon} size={17} />
                                                        {collapsed && count > 0 && (
                                                            <span className="admin-nav-collapsed-dot" aria-hidden="true" />
                                                        )}
                                                    </span>
                                                    {!collapsed && (
                                                        <>
                                                            <span className="admin-nav-link-label">{link.label}</span>
                                                            {count > 0 && (
                                                                <span
                                                                    className="admin-nav-badge admin-nav-badge-alert"
                                                                    aria-label={`${count} pending`}
                                                                >
                                                                    {count > 99 ? '99+' : count}
                                                                </span>
                                                            )}
                                                        </>
                                                    )}
                                                </Link>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>

                {/* Compact Profile Footer */}
                <div className="admin-sidebar-footer">
                    <div className="admin-profile-card">
                        <div className="admin-profile-avatar" aria-hidden="true">{initials}</div>
                        {!collapsed && (
                            <div className="min-w-0 flex-1">
                                <p className="text-[13px] font-medium text-[var(--store-ink)] truncate">{displayName}</p>
                                <p className="text-[11.5px] text-[var(--store-muted)] truncate">
                                    {role === 'admin' ? 'Administrator' : 'Manager'}
                                </p>
                            </div>
                        )}
                        <form action="/signout" method="post" className={collapsed ? 'mt-2' : 'shrink-0'}>
                            <button
                                type="submit"
                                className="admin-signout-btn"
                                aria-label="Sign out"
                                title="Sign out"
                            >
                                <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
                            </button>
                        </form>
                    </div>
                </div>
            </aside>

            {/* Mobile Bottom Bar */}
            <nav aria-label="Mobile admin navigation" className="admin-mobile-nav">
                {primaryLinks.map(link => {
                    const active = isAdminNavPathActive(pathname, link.href);
                    const count = getAdminBadgeCount(link, counts);
                    return (
                        <Link
                            key={link.href}
                            href={link.href}
                            aria-current={active ? 'page' : undefined}
                            data-native-feedback="explicit"
                            onClick={() => nativeFeedback('selection')}
                            className={`admin-mobile-link ${active ? 'admin-mobile-link-active' : ''}`}
                        >
                            <AdminNavIcon name={link.icon} size={20} />
                            <span>{link.mobileLabel || link.label}</span>
                            {count > 0 && <span className="admin-mobile-dot" aria-hidden="true" />}
                        </Link>
                    );
                })}
                <button
                    type="button"
                    data-native-feedback="explicit"
                    onClick={() => {
                        nativeFeedback('selection');
                        setIsMenuOpen(true);
                    }}
                    aria-haspopup="dialog"
                    aria-expanded={isMenuOpen}
                    aria-controls="admin-more-navigation"
                    className={`admin-mobile-link ${moreIsActive ? 'admin-mobile-link-active' : ''}`}
                >
                    <MoreHorizontal size={20} strokeWidth={1.5} aria-hidden="true" />
                    <span>More</span>
                    {moreBadgeTotal > 0 && <span className="admin-mobile-dot" aria-hidden="true" />}
                </button>
            </nav>

            {/* Mobile Grouped More Sheet */}
            <dialog
                ref={dialogRef}
                id="admin-more-navigation"
                aria-labelledby="admin-more-title"
                className="admin-nav-dialog"
                onCancel={() => setIsMenuOpen(false)}
                onClose={() => setIsMenuOpen(false)}
                onKeyDown={event => {
                    if (event.key !== 'Tab') return;
                    const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
                    const first = controls[0];
                    const last = controls[controls.length - 1];
                    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
                }}
                onClick={event => { if (event.target === event.currentTarget) setIsMenuOpen(false); }}
            >
                <div className="admin-nav-sheet">
                    <div className="flex items-center justify-between gap-4 mb-4">
                        <div>
                            <h2 id="admin-more-title" className="text-lg font-medium">All sections</h2>
                            <p className="admin-sheet-description">{WORKSPACE_NAME}</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsMenuOpen(false)}
                            aria-label="Close navigation"
                            className="admin-icon-button"
                        >
                            <X size={20} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                    </div>
                    <nav aria-label="More admin navigation" className="grid gap-4">
                        {moreGroups.map(group => (
                            <div key={group.id} className="admin-nav-group">
                                <p className="admin-nav-label">{group.label}</p>
                                {group.items.map(link => {
                                    const active = isAdminNavPathActive(pathname, link.href);
                                    const count = getAdminBadgeCount(link, counts);
                                    return (
                                        <Link
                                            key={link.href}
                                            href={link.href}
                                            onClick={() => setIsMenuOpen(false)}
                                            aria-current={active ? 'page' : undefined}
                                            className={`admin-nav-link ${active ? 'admin-nav-link-active' : ''}`}
                                        >
                                            <AdminNavIcon name={link.icon} size={18} />
                                            <span className="admin-nav-link-label">{link.label}</span>
                                            {count > 0 && (
                                                <span className="admin-nav-badge admin-nav-badge-alert">{count > 99 ? '99+' : count}</span>
                                            )}
                                        </Link>
                                    );
                                })}
                            </div>
                        ))}
                    </nav>
                    <div className="admin-sheet-footer flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="admin-profile-avatar" aria-hidden="true">{initials}</div>
                            <div className="min-w-0">
                                <p className="text-[13px] font-medium text-[var(--store-ink)] truncate">{displayName}</p>
                                <p className="text-[11.5px] text-[var(--store-muted)]">{role === 'admin' ? 'Administrator' : 'Manager'}</p>
                            </div>
                        </div>
                        <ThemeToggle />
                    </div>
                    <form action="/signout" method="post" className="mt-3">
                        <button type="submit" className="admin-nav-link w-full">
                            <LogOut size={18} strokeWidth={1.5} aria-hidden="true" />
                            <span>Sign out</span>
                        </button>
                    </form>
                </div>
            </dialog>
        </>
    );
}
