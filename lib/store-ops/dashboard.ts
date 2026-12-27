import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { getAttendanceDate } from '@/lib/attendance/date';

export interface StoreOpsNavCounts {
    inspections: number;
    damage: number;
    incidents: number;
    tasks: number;
    restocks: number;
    testers: number;
}

export interface StoreOpsReviewItem {
    id: string;
    kind: 'damage' | 'incident' | 'inspection' | 'restock';
    title: string;
    detail: string;
    badge: string;
    tone: 'negative' | 'warning' | 'info' | 'neutral';
    href: string;
    createdAt: string;
}

export interface StoreOpsActivityItem {
    id: string;
    label: string;
    href: string | null;
    createdAt: string;
}

export interface StoreOpsDashboardData {
    todayDate: string;
    counts: StoreOpsNavCounts;
    expiredTesters: number;
    expiringSoonTesters: number;
    openingDone: boolean;
    closingDone: boolean;
    auditScore: number;
    auditCount: number;
    reviewItems: StoreOpsReviewItem[];
    activity: StoreOpsActivityItem[];
    photos: Array<{ id: string; url: string; inspection_id: string }>;
}

function humanize(value: string): string {
    const cleaned = value.replaceAll('_', ' ').trim();
    return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : value;
}

function recordTypeMeta(recordType: string, recordId: string): { label: string; href: string | null } {
    switch (recordType) {
        case 'shelf_inspection':
        case 'shelf_inspections':
            return { label: 'Shelf inspection', href: `/admin/store-operations/shelf-inspection/${recordId}` };
        case 'damage_report':
        case 'damage_reports':
            return { label: 'Damage report', href: `/admin/store-operations/damage-reports/${recordId}` };
        case 'incident':
        case 'incidents':
            return { label: 'Incident', href: `/admin/store-operations/incidents/${recordId}` };
        case 'restock_request':
        case 'restock_requests':
            return { label: 'Restock request', href: `/admin/store-operations/restocking/${recordId}` };
        case 'task':
        case 'tasks':
            return { label: 'Task', href: `/admin/store-operations/tasks/${recordId}` };
        case 'audit':
        case 'audits':
            return { label: 'Store audit', href: `/admin/store-operations/audits/${recordId}` };
        case 'tester':
        case 'testers':
            return { label: 'Tester', href: `/admin/store-operations/testers/${recordId}` };
        case 'daily_checklist':
        case 'daily_checklists':
            return { label: 'Daily checklist', href: '/admin/store-operations/daily-checklist' };
        default:
            return { label: humanize(recordType), href: null };
    }
}

export async function getStoreOpsNavCounts(supabase: SupabaseClient<Database>): Promise<StoreOpsNavCounts> {
    const today = getAttendanceDate();
    const todayStart = new Date(`${today}T00:00:00+05:30`);
    const tomorrow = new Date(todayStart.getTime() + 86400_000);
    const inSevenDays = getAttendanceDate(new Date(todayStart.getTime() + 7 * 86400_000));

    const [inspRes, damageRes, incidentRes, taskRes, restockRes, testerRes] = await Promise.all([
        supabase.from('shelf_inspections').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
        supabase.from('damage_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('incidents').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
        supabase
            .from('tasks')
            .select('id', { count: 'exact', head: true })
            .in('status', ['pending', 'in_progress'])
            .gte('due_date', todayStart.toISOString())
            .lt('due_date', tomorrow.toISOString()),
        supabase.from('restock_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('testers').select('id', { count: 'exact', head: true }).lte('expiry_date', inSevenDays),
    ]);

    return {
        inspections: inspRes.count ?? 0,
        damage: damageRes.count ?? 0,
        incidents: incidentRes.count ?? 0,
        tasks: taskRes.count ?? 0,
        restocks: restockRes.count ?? 0,
        testers: testerRes.count ?? 0,
    };
}

export async function getStoreOpsDashboardData(supabase: SupabaseClient<Database>): Promise<StoreOpsDashboardData> {
    const today = getAttendanceDate();
    const todayStart = new Date(`${today}T00:00:00+05:30`);
    const tomorrow = new Date(todayStart.getTime() + 86400_000);
    const inSevenDays = getAttendanceDate(new Date(todayStart.getTime() + 7 * 86400_000));

    const [
        inspCountRes,
        damageCountRes,
        incidentCountRes,
        taskCountRes,
        restockCountRes,
        expiredCountRes,
        expiringSoonCountRes,
        checklistsRes,
        auditsRes,
        damageListRes,
        incidentListRes,
        inspListRes,
        restockListRes,
        activityRes,
        photosRes,
    ] = await Promise.all([
        supabase.from('shelf_inspections').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
        supabase.from('damage_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('incidents').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
        supabase
            .from('tasks')
            .select('id', { count: 'exact', head: true })
            .in('status', ['pending', 'in_progress'])
            .gte('due_date', todayStart.toISOString())
            .lt('due_date', tomorrow.toISOString()),
        supabase.from('restock_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('testers').select('id', { count: 'exact', head: true }).lt('expiry_date', today),
        supabase.from('testers').select('id', { count: 'exact', head: true }).gte('expiry_date', today).lte('expiry_date', inSevenDays),
        supabase.from('daily_checklists').select('type, status').eq('date', today).is('superseded_at', null),
        supabase.from('audits').select('final_score, max_score').eq('status', 'completed').order('created_at', { ascending: false }).limit(10),
        supabase
            .from('damage_reports')
            .select('id, product_name, quantity, damage_type, created_at')
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(4),
        supabase
            .from('incidents')
            .select('id, title, incident_type, priority, status, created_at')
            .in('status', ['open', 'in_progress'])
            .order('created_at', { ascending: false })
            .limit(4),
        supabase
            .from('shelf_inspections')
            .select('id, status, created_at, store_sections(name)')
            .is('reviewed_at', null)
            .order('created_at', { ascending: false })
            .limit(4),
        supabase
            .from('restock_requests')
            .select('id, notes, created_at')
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(3),
        supabase
            .from('store_operation_events')
            .select('id, record_type, record_id, action, created_at')
            .order('created_at', { ascending: false })
            .limit(10),
        supabase
            .from('inspection_images')
            .select('id, url, inspection_id')
            .order('created_at', { ascending: false })
            .limit(8),
    ]);

    const coreResults = [
        inspCountRes,
        damageCountRes,
        incidentCountRes,
        taskCountRes,
        restockCountRes,
        expiredCountRes,
        expiringSoonCountRes,
        checklistsRes,
        auditsRes,
        activityRes,
        photosRes,
    ];
    if (coreResults.some(result => result.error)) {
        throw new Error('Store dashboard could not be loaded. Please retry.');
    }

    const checklists = checklistsRes.data ?? [];
    const openingDone = checklists.some(item => item.type === 'opening' && item.status === 'completed');
    const closingDone = checklists.some(item => item.type === 'closing' && item.status === 'completed');

    const scores = (auditsRes.data ?? [])
        .filter(audit => audit.max_score && audit.final_score !== null)
        .map(audit => (100 * audit.final_score!) / audit.max_score!);
    const auditScore = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0;

    const inspRows = (inspListRes.data ?? []) as Array<{
        id: string;
        status: string;
        created_at: string;
        store_sections: { name: string | null } | null;
    }>;

    const reviewItems: StoreOpsReviewItem[] = [
        ...(incidentListRes.data ?? []).map(item => ({
            id: `inc-${item.id}`,
            kind: 'incident' as const,
            title: item.title,
            detail: `Incident · ${humanize(item.incident_type)}`,
            badge: humanize(item.priority || item.status),
            tone: (item.priority === 'critical' || item.priority === 'high' ? 'negative' : 'warning') as StoreOpsReviewItem['tone'],
            href: `/admin/store-operations/incidents/${item.id}`,
            createdAt: item.created_at,
        })),
        ...(damageListRes.data ?? []).map(item => ({
            id: `dmg-${item.id}`,
            kind: 'damage' as const,
            title: item.product_name,
            detail: `Damage · ${humanize(item.damage_type)} · Qty ${item.quantity}`,
            badge: 'Pending',
            tone: 'warning' as const,
            href: `/admin/store-operations/damage-reports/${item.id}`,
            createdAt: item.created_at,
        })),
        ...inspRows.map(item => ({
            id: `insp-${item.id}`,
            kind: 'inspection' as const,
            title: item.store_sections?.name || 'Shelf inspection',
            detail: `Shelf inspection · ${humanize(item.status)}`,
            badge: 'Review',
            tone: (item.status === 'good' ? 'neutral' : 'info') as StoreOpsReviewItem['tone'],
            href: `/admin/store-operations/shelf-inspection/${item.id}`,
            createdAt: item.created_at,
        })),
        ...(restockListRes.data ?? []).map(item => ({
            id: `rst-${item.id}`,
            kind: 'restock' as const,
            title: 'Restock request',
            detail: item.notes?.trim() || 'Awaiting manager approval',
            badge: 'Pending',
            tone: 'info' as const,
            href: `/admin/store-operations/restocking/${item.id}`,
            createdAt: item.created_at,
        })),
    ]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 8);

    const activity: StoreOpsActivityItem[] = (activityRes.data ?? []).map(item => {
        const meta = recordTypeMeta(item.record_type, item.record_id);
        return {
            id: item.id,
            label: `${meta.label} · ${humanize(item.action)}`,
            href: meta.href,
            createdAt: item.created_at,
        };
    });

    const expiredTesters = expiredCountRes.count ?? 0;
    const expiringSoonTesters = expiringSoonCountRes.count ?? 0;

    return {
        todayDate: today,
        counts: {
            inspections: inspCountRes.count ?? 0,
            damage: damageCountRes.count ?? 0,
            incidents: incidentCountRes.count ?? 0,
            tasks: taskCountRes.count ?? 0,
            restocks: restockCountRes.count ?? 0,
            testers: expiredTesters + expiringSoonTesters,
        },
        expiredTesters,
        expiringSoonTesters,
        openingDone,
        closingDone,
        auditScore,
        auditCount: scores.length,
        reviewItems,
        activity,
        photos: photosRes.data ?? [],
    };
}
