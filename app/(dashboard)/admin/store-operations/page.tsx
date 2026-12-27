import Link from 'next/link';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    CheckSquare,
    ClipboardCheck,
    ListTodo,
    Plus,
    Store,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getStoreOpsDashboardData, type StoreOpsReviewItem } from '@/lib/store-ops/dashboard';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import StoreImage from '@/components/store-ops/StoreImage';

const toneClass: Record<StoreOpsReviewItem['tone'], string> = {
    negative: 'admin-status-negative',
    warning: 'admin-status-warning',
    info: 'admin-status-info',
    neutral: 'admin-status-neutral',
};

function formatIstShort(iso: string): string {
    return new Date(iso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export default async function StoreOpsDashboard() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const data = await getStoreOpsDashboardData(supabase);
    const actionQueueTotal = data.counts.damage + data.counts.incidents + data.counts.inspections;

    const healthRows = [
        { label: 'Damage reports pending', value: data.counts.damage, href: '/admin/store-operations/damage-reports', alert: data.counts.damage > 0 },
        { label: 'Open incidents', value: data.counts.incidents, href: '/admin/store-operations/incidents', alert: data.counts.incidents > 0 },
        { label: 'Inspections to review', value: data.counts.inspections, href: '/admin/store-operations/shelf-inspection', alert: data.counts.inspections > 0 },
        { label: 'Pending restocks', value: data.counts.restocks, href: '/admin/store-operations/restocking', alert: data.counts.restocks > 0 },
        { label: 'Expired testers', value: data.expiredTesters, href: '/admin/store-operations/testers', alert: data.expiredTesters > 0 },
        { label: 'Expiring within 7 days', value: data.expiringSoonTesters, href: '/admin/store-operations/testers', alert: data.expiringSoonTesters > 0 },
    ];

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Store operations"
                description="Daily checklists, shelf reviews, incidents, testers, and audits"
                actions={
                    <>
                        <Link href="/admin/store-operations/shelf-inspection/new" className="admin-btn-secondary">
                            <ClipboardCheck size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Inspection</span>
                        </Link>
                        <Link href="/admin/store-operations/damage-reports/new" className="admin-btn-secondary">
                            <AlertTriangle size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Report damage</span>
                        </Link>
                        <Link href="/admin/store-operations/audits/new" className="admin-btn-secondary">
                            <Store size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Run audit</span>
                        </Link>
                        <Link href="/admin/store-operations/tasks/new" className="admin-btn-primary">
                            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>New task</span>
                        </Link>
                    </>
                }
            />

            {/* Balanced 4-Card KPI Strip */}
            <section aria-label="Operations summary" className="admin-kpi-grid">
                <Link href="/admin/store-operations/damage-reports" className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Action queue</span>
                        <AlertTriangle size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{actionQueueTotal}</p>
                    <p className="admin-kpi-meta">
                        {actionQueueTotal === 0
                            ? 'Nothing awaiting review'
                            : [
                                data.counts.damage ? `${data.counts.damage} damage` : '',
                                data.counts.incidents ? `${data.counts.incidents} incident` : '',
                                data.counts.inspections ? `${data.counts.inspections} inspection` : '',
                            ].filter(Boolean).join(' · ')}
                    </p>
                </Link>

                <Link href="/admin/store-operations/tasks" className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Today’s tasks</span>
                        <ListTodo size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{data.counts.tasks}</p>
                    <p className="admin-kpi-meta">
                        {data.counts.tasks > 0 ? 'Pending or in progress' : 'All tasks for today complete'}
                    </p>
                </Link>

                <Link href="/admin/store-operations/daily-checklist" className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Daily checklists</span>
                        <CheckSquare size={15} aria-hidden="true" />
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className={`admin-status-chip ${data.openingDone ? 'admin-status-positive' : 'admin-status-warning'}`}>
                            Opening: {data.openingDone ? 'Done' : 'Pending'}
                        </span>
                        <span className={`admin-status-chip ${data.closingDone ? 'admin-status-positive' : 'admin-status-neutral'}`}>
                            Closing: {data.closingDone ? 'Done' : 'Pending'}
                        </span>
                    </div>
                    <p className="admin-kpi-meta">Today’s store checklist status</p>
                </Link>

                <Link href="/admin/store-operations/audits" className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Audit score</span>
                        <Store size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{data.auditCount > 0 ? `${data.auditScore}%` : '—'}</p>
                    <p className="admin-kpi-meta">
                        {data.auditCount > 0
                            ? `Avg of last ${data.auditCount} audit${data.auditCount === 1 ? '' : 's'}`
                            : 'No completed audits yet'}
                    </p>
                </Link>
            </section>

            {/* 2/3 Main + 1/3 Rail */}
            <div className="admin-overview-grid">
                <div className="space-y-5 min-w-0">
                    {/* Needs Review Queue */}
                    <section aria-labelledby="review-queue-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="review-queue-heading" className="admin-section-title">Needs review</h2>
                            <span className="admin-nav-badge admin-nav-badge-alert">{data.reviewItems.length}</span>
                        </div>
                        {data.reviewItems.length === 0 ? (
                            <div className="px-6 py-12 text-center">
                                <CheckCircle2 size={22} className="mx-auto mb-2.5 text-[var(--store-positive)]" aria-hidden="true" />
                                <p className="text-[14px] font-medium text-[var(--store-ink)]">All caught up</p>
                                <p className="mt-1 text-[13px] text-[var(--store-muted)]">
                                    No pending damage reports, open incidents, unreviewed inspections, or restocks.
                                </p>
                            </div>
                        ) : (
                            <ul>
                                {data.reviewItems.map(item => (
                                    <li key={item.id} className="border-b border-[var(--store-border)] last:border-b-0">
                                        <Link href={item.href} className="admin-rail-row">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">{item.title}</p>
                                                    <span className={`admin-status-chip ${toneClass[item.tone]}`}>{item.badge}</span>
                                                </div>
                                                <p className="mt-0.5 text-[12px] text-[var(--store-muted)] truncate">
                                                    {item.detail} · {formatIstShort(item.createdAt)}
                                                </p>
                                            </div>
                                            <ArrowRight size={15} className="text-[var(--store-muted)] shrink-0" aria-hidden="true" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {/* Recent Inspection Photos */}
                    <section aria-labelledby="recent-photos-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="recent-photos-heading" className="admin-section-title">Recent inspection photos</h2>
                            <Link
                                href="/admin/store-operations/shelf-inspection"
                                className="text-[12.5px] font-medium text-[var(--store-accent-ink)] hover:underline"
                            >
                                View all
                            </Link>
                        </div>
                        {data.photos.length === 0 ? (
                            <p className="px-[18px] py-10 text-center text-[13px] text-[var(--store-muted)]">
                                No inspection photos yet.
                            </p>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-[18px]">
                                {data.photos.map(photo => (
                                    <Link
                                        key={photo.id}
                                        href={`/admin/store-operations/shelf-inspection/${photo.inspection_id}`}
                                        aria-label="Open inspection photo"
                                        className="block overflow-hidden rounded-lg border border-[var(--store-border)] hover:border-[var(--store-muted)] transition-colors"
                                    >
                                        <StoreImage
                                            src={photo.url}
                                            alt="Recent shelf inspection"
                                            thumbnail
                                            className="aspect-square w-full object-cover"
                                        />
                                    </Link>
                                ))}
                            </div>
                        )}
                    </section>
                </div>

                {/* Right Rail */}
                <aside aria-label="Module health and activity" className="space-y-4">
                    <section aria-labelledby="module-health-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="module-health-heading" className="admin-section-title">Module health</h2>
                        </div>
                        <ul>
                            {healthRows.map(row => (
                                <li key={row.label} className="border-b border-[var(--store-border)] last:border-b-0">
                                    <Link href={row.href} className="admin-rail-row">
                                        <span className="text-[13px] text-[var(--store-secondary)]">{row.label}</span>
                                        <span className={`text-[13.5px] font-semibold ${row.alert ? 'text-[var(--store-accent-ink)]' : 'text-[var(--store-ink)]'}`}>
                                            {row.value}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section aria-labelledby="recent-activity-heading" className="admin-surface-card">
                        <div className="admin-surface-head">
                            <h2 id="recent-activity-heading" className="admin-section-title">Recent activity</h2>
                        </div>
                        {data.activity.length === 0 ? (
                            <p className="px-[18px] py-8 text-center text-[13px] text-[var(--store-muted)]">
                                No recent operations activity.
                            </p>
                        ) : (
                            <ul>
                                {data.activity.map(item => (
                                    <li key={item.id} className="border-b border-[var(--store-border)] last:border-b-0">
                                        {item.href ? (
                                            <Link href={item.href} className="admin-rail-row">
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-medium text-[var(--store-ink)] truncate">{item.label}</p>
                                                    <time dateTime={item.createdAt} className="text-[12px] text-[var(--store-muted)]">
                                                        {formatIstShort(item.createdAt)}
                                                    </time>
                                                </div>
                                                <ArrowRight size={14} className="text-[var(--store-muted)] shrink-0" aria-hidden="true" />
                                            </Link>
                                        ) : (
                                            <div className="admin-rail-row">
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-medium text-[var(--store-ink)] truncate">{item.label}</p>
                                                    <time dateTime={item.createdAt} className="text-[12px] text-[var(--store-muted)]">
                                                        {formatIstShort(item.createdAt)}
                                                    </time>
                                                </div>
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </aside>
            </div>
        </div>
    );
}
