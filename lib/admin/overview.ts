import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { getAttendanceDate } from '@/lib/attendance/date';
import type { AdminNavCounts } from '@/lib/admin/navigation';

export interface AttentionItem {
    id: string;
    kind: 'leave' | 'swap' | 'override';
    title: string;
    detail: string;
    href: string;
    createdAt: string | null;
}

export interface StoreOpsSnapshot {
    auditScore: number;
    auditCount: number;
    pendingDamage: number;
    openIncidents: number;
    pendingRestocks: number;
    expiringTesters: number;
    checklistsToday: number;
    tasksToday: number;
}

export interface StoreOption {
    id: string;
    name: string | null;
}

export interface AdminOverviewData {
    adminName: string;
    stores: StoreOption[];
    counts: AdminNavCounts;
    attention: AttentionItem[];
    storeOps: StoreOpsSnapshot;
    todayDate: string;
}

export async function getAdminNavCounts(client: SupabaseClient<Database>): Promise<AdminNavCounts> {
    const [leavesRes, swapsRes, damageRes, incidentsRes] = await Promise.all([
        client.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        client.from('swap_requests').select('id, message').eq('status', 'pending'),
        client.from('damage_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        client.from('incidents').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
    ]);

    const pendingSwaps = swapsRes.data ?? [];
    const overrides = pendingSwaps.filter(row => row.message?.startsWith('OVERRIDE REQUEST')).length;
    const swaps = pendingSwaps.length - overrides;

    return {
        leaves: leavesRes.count ?? 0,
        swaps,
        overrides,
        storeOps: (damageRes.count ?? 0) + (incidentsRes.count ?? 0),
    };
}

export function formatAdminDateHeading(date = new Date()): string {
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(date);
}

export function formatAdminGreeting(date = new Date()): string {
    const hourStr = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        hour12: false,
    }).format(date);
    const hour = Number(hourStr);
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
}

function formatShortDate(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
    });
}

export async function getAdminOverviewData(
    client: SupabaseClient<Database>,
    userId: string
): Promise<AdminOverviewData> {
    const today = getAttendanceDate();
    const todayStart = new Date(`${today}T00:00:00+05:30`);
    const tomorrow = new Date(todayStart.getTime() + 86400_000);
    const inSevenDays = getAttendanceDate(new Date(todayStart.getTime() + 7 * 86400_000));

    const [
        profileRes,
        storesRes,
        leavesRes,
        leavesCountRes,
        swapsRes,
        damageRes,
        incidentRes,
        restockRes,
        testerRes,
        checklistRes,
        tasksRes,
        auditsRes,
    ] = await Promise.all([
        client.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
        client.from('stores').select('id, name').order('name'),
        client
            .from('leave_requests')
            .select('id, start_date, end_date, created_at, profiles:employee_id(full_name)')
            .eq('status', 'pending')
            .order('created_at', { ascending: true })
            .limit(4),
        client.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        client
            .from('swap_requests')
            .select('id, message, created_at, profiles:requestor_id(full_name)')
            .eq('status', 'pending')
            .order('created_at', { ascending: true })
            .limit(20),
        client.from('damage_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        client.from('incidents').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
        client.from('restock_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        client.from('testers').select('id', { count: 'exact', head: true }).gte('expiry_date', today).lte('expiry_date', inSevenDays),
        client.from('daily_checklists').select('id, daily_checklist_items(is_completed)').eq('date', today).eq('status', 'completed').is('superseded_at', null),
        client.from('tasks').select('id', { count: 'exact', head: true }).in('status', ['pending', 'in_progress']).gte('due_date', todayStart.toISOString()).lt('due_date', tomorrow.toISOString()),
        client.from('audits').select('final_score, max_score').eq('status', 'completed').order('created_at', { ascending: false }).limit(10),
    ]);

    const swapRows = (swapsRes.data ?? []) as Array<{
        id: string;
        message: string | null;
        created_at: string | null;
        profiles: { full_name: string | null } | null;
    }>;
    const leaveRows = (leavesRes.data ?? []) as Array<{
        id: string;
        start_date: string;
        end_date: string;
        created_at: string | null;
        profiles: { full_name: string | null } | null;
    }>;

    const overrideRows = swapRows.filter(row => row.message?.startsWith('OVERRIDE REQUEST'));
    const regularSwapRows = swapRows.filter(row => !row.message?.startsWith('OVERRIDE REQUEST'));

    const attention: AttentionItem[] = [
        ...overrideRows.slice(0, 2).map(row => ({
            id: `override-${row.id}`,
            kind: 'override' as const,
            title: row.profiles?.full_name || 'Staff member',
            detail: 'Re-entry override requested',
            href: '/admin/weekoff-request',
            createdAt: row.created_at,
        })),
        ...leaveRows.slice(0, 3).map(row => ({
            id: `leave-${row.id}`,
            kind: 'leave' as const,
            title: row.profiles?.full_name || 'Staff member',
            detail: `Leave · ${formatShortDate(row.start_date)} – ${formatShortDate(row.end_date)}`,
            href: '/admin/leaves',
            createdAt: row.created_at,
        })),
        ...regularSwapRows.slice(0, 2).map(row => ({
            id: `swap-${row.id}`,
            kind: 'swap' as const,
            title: row.profiles?.full_name || 'Staff member',
            detail: 'Shift swap awaiting review',
            href: '/admin/weekoff-request',
            createdAt: row.created_at,
        })),
    ].slice(0, 6);

    const scores = (auditsRes.data ?? [])
        .filter(audit => audit.max_score && audit.final_score !== null)
        .map(audit => (100 * audit.final_score!) / audit.max_score!);
    const auditScore = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0;

    const pendingDamage = damageRes.count ?? 0;
    const openIncidents = incidentRes.count ?? 0;
    const pendingRestocks = restockRes.count ?? 0;
    const checklistsToday = ((checklistRes.data ?? []) as Array<{ id: string; daily_checklist_items?: Array<{ is_completed: boolean }> }>).filter(row => {
        const items = row.daily_checklist_items ?? [];
        return items.length > 0 && items.every(i => i.is_completed);
    }).length;

    return {
        adminName: profileRes.data?.full_name?.trim().split(/\s+/)[0] || '',
        stores: storesRes.data ?? [],
        counts: {
            leaves: leavesCountRes.count ?? 0,
            swaps: regularSwapRows.length,
            overrides: overrideRows.length,
            storeOps: pendingDamage + openIncidents,
        },
        attention,
        storeOps: {
            auditScore,
            auditCount: scores.length,
            pendingDamage,
            openIncidents,
            pendingRestocks,
            expiringTesters: testerRes.count ?? 0,
            checklistsToday,
            tasksToday: tasksRes.count ?? 0,
        },
        todayDate: today,
    };
}
