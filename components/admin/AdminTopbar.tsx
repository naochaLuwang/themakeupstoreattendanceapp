'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronRight, Search, X } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import NotificationPanel from '@/components/store-ops/notifications/NotificationPanel';
import AdminNavIcon from '@/components/admin/AdminNavIcon';
import { ADMIN_OPEN_SEARCH_EVENT } from '@/components/admin/AdminMobileSearchButton';
import { nativeFeedback } from '@/lib/native/experience';
import {
    findActiveAdminNavItem,
    getAdminBadgeCount,
    getVisibleAdminGroups,
    type AdminNavCounts,
} from '@/lib/admin/navigation';

interface AdminTopbarProps {
    userId: string;
    settingsHref: string;
    canManageEmployees: boolean;
    dateLabel: string;
    counts: AdminNavCounts;
}

export default function AdminTopbar({
    userId,
    settingsHref,
    canManageEmployees,
    dateLabel,
    counts,
}: AdminTopbarProps) {
    const pathname = usePathname();
    const router = useRouter();
    const activeItem = findActiveAdminNavItem(pathname);
    const groups = useMemo(() => getVisibleAdminGroups(canManageEmployees), [canManageEmployees]);

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const dialogRef = useRef<HTMLDialogElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const filteredGroups = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return groups;
        return groups
            .map(group => ({
                ...group,
                items: group.items.filter(item =>
                    item.label.toLowerCase().includes(needle)
                    || group.label.toLowerCase().includes(needle)
                    || (item.keywords?.some(keyword => keyword.includes(needle)) ?? false)
                ),
            }))
            .filter(group => group.items.length > 0);
    }, [groups, query]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                nativeFeedback('selection');
                setOpen(current => !current);
            }
        };
        const onMobileSearch = () => setOpen(true);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener(ADMIN_OPEN_SEARCH_EVENT, onMobileSearch);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener(ADMIN_OPEN_SEARCH_EVENT, onMobileSearch);
        };
    }, []);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open) {
            if (!dialog.open) dialog.showModal();
            inputRef.current?.focus();
        } else if (dialog.open) {
            dialog.close();
            setQuery('');
        }
    }, [open]);

    const handleSelect = (href: string) => {
        setOpen(false);
        router.push(href);
    };

    return (
        <>
            <header className="admin-topbar-desktop">
                <div className="flex items-center gap-2 min-w-0">
                    {activeItem ? (
                        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] min-w-0">
                            <span className="text-[var(--store-muted)] truncate">{activeItem.group}</span>
                            <ChevronRight size={14} className="text-[var(--store-muted)] shrink-0" aria-hidden="true" />
                            <span className="font-medium text-[var(--store-ink)] truncate">{activeItem.label}</span>
                        </nav>
                    ) : (
                        <span className="text-[13px] font-medium text-[var(--store-ink)]">Administration</span>
                    )}
                    <span className="text-[var(--store-border)] mx-1" aria-hidden="true">·</span>
                    <span className="text-[12.5px] text-[var(--store-muted)] whitespace-nowrap">{dateLabel}</span>
                </div>

                <div className="admin-header-actions">
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="admin-search-trigger"
                        aria-label="Quick jump to a page"
                        aria-haspopup="dialog"
                    >
                        <Search size={15} strokeWidth={1.6} aria-hidden="true" />
                        <span>Jump to…</span>
                        <kbd className="admin-search-kbd">⌘K</kbd>
                    </button>
                    <NotificationPanel userId={userId} settingsHref={settingsHref} />
                    <ThemeToggle />
                </div>
            </header>

            <dialog
                ref={dialogRef}
                className="admin-command-dialog"
                aria-label="Quick navigation"
                onCancel={() => setOpen(false)}
                onClose={() => setOpen(false)}
                onClick={event => {
                    if (event.target === event.currentTarget) setOpen(false);
                }}
            >
                <div className="admin-command-card">
                    <div className="admin-command-input-row">
                        <Search size={16} className="text-[var(--store-muted)] shrink-0" aria-hidden="true" />
                        <input
                            ref={inputRef}
                            type="search"
                            value={query}
                            onChange={event => setQuery(event.target.value)}
                            placeholder="Search pages, reports, settings…"
                            className="admin-command-input"
                            aria-label="Search admin pages"
                            onKeyDown={event => {
                                if (event.key === 'Enter') {
                                    const first = filteredGroups[0]?.items[0];
                                    if (first) {
                                        event.preventDefault();
                                        handleSelect(first.href);
                                    }
                                }
                            }}
                        />
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="admin-icon-button"
                            aria-label="Close quick navigation"
                        >
                            <X size={16} aria-hidden="true" />
                        </button>
                    </div>
                    <div className="admin-command-list">
                        {filteredGroups.length === 0 ? (
                            <p className="px-3 py-8 text-center text-[13px] text-[var(--store-muted)]">
                                No pages match “{query}”.
                            </p>
                        ) : (
                            filteredGroups.map(group => (
                                <div key={group.id} className="admin-nav-group">
                                    <p className="admin-nav-label">{group.label}</p>
                                    {group.items.map(item => {
                                        const count = getAdminBadgeCount(item, counts);
                                        return (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                                onClick={() => setOpen(false)}
                                                className="admin-nav-link"
                                            >
                                                <AdminNavIcon name={item.icon} size={17} />
                                                <span className="admin-nav-link-label">{item.label}</span>
                                                {count > 0 && (
                                                    <span className="admin-nav-badge admin-nav-badge-alert">{count > 99 ? '99+' : count}</span>
                                                )}
                                            </Link>
                                        );
                                    })}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </dialog>
        </>
    );
}
