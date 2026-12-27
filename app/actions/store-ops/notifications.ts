'use server';
import { operationsContext, operationError } from '@/lib/store-ops/context';
import { attendanceNotificationFilter, type NotificationScope } from '@/lib/notifications/feed';
import type { AttendanceAlertMode, OperationsNotificationPreference, OperationsQueueStatus } from '@/lib/notifications/types';
import type { Json } from '@/lib/supabase/database.types';

const validModes: AttendanceAlertMode[] = ['all', 'exceptions', 'off'];
const defaultOperationsPreference: OperationsNotificationPreference = {
    enabled: true,
    push_enabled: false,
    attendance_mode: 'all',
    quiet_start: null,
    quiet_end: null,
};

function validQuietMinute(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1439;
}

export async function getNotifications(userId: string) {
    try {
        const { supabase, user } = await operationsContext();
        if (userId !== user.id) throw new Error('Notifications belong to another account.');
        const { data, error } = await supabase.from('notification_log').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50);
        if (error) throw new Error('Notifications could not be loaded.');
        return { data: data || [], error: undefined };
    } catch (error) {
        return { ...operationError(error), data: [] };
    }
}

export async function markAsRead(id: string) {
    try {
        const { supabase, user } = await operationsContext();
        const { data, error } = await supabase.from('notification_log').update({ is_read: true }).eq('id', id).eq('user_id', user.id).select('id').single();
        if (error || !data) throw new Error('Notification could not be marked read.');
        return { success: true, error: undefined };
    } catch (error) {
        return operationError(error);
    }
}

export async function markAllAsRead(userId: string, scope: NotificationScope = 'all') {
    try {
        const { supabase, user } = await operationsContext();
        if (userId !== user.id) throw new Error('Notifications belong to another account.');
        if (!['all', 'attendance', 'operations'].includes(scope)) throw new Error('Invalid notification filter.');
        let query = supabase.from('notification_log').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false);
        if (scope === 'attendance') query = query.or(attendanceNotificationFilter);
        if (scope === 'operations') query = query.like('type', 'ops_%');
        const { error } = await query;
        if (error) throw new Error('Notifications could not be marked read.');
        return { success: true, error: undefined };
    } catch (error) {
        return operationError(error);
    }
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
    if (!error) return false;
    if (error.code && ['42703', 'PGRST204'].includes(error.code)) return true;
    const message = (error.message ?? '').toLowerCase();
    return message.includes('column') && (message.includes('does not exist') || message.includes('schema cache'));
}

export async function getOperationsNotificationPreference(userId: string) {
    try {
        const { supabase, user } = await operationsContext();
        if (userId !== user.id) throw new Error('Your account changed. Refresh notification settings.');
        const { data, error } = await supabase
            .from('store_operation_preferences')
            .select('enabled,push_enabled,attendance_mode,quiet_start,quiet_end')
            .eq('user_id', user.id)
            .maybeSingle();

        // Graceful fallback when migration 20261208144000_admin_notifications_redesign.sql is not applied yet.
        if (error && isMissingColumnError(error)) {
            const fallback = await supabase
                .from('store_operation_preferences')
                .select('enabled,push_enabled')
                .eq('user_id', user.id)
                .maybeSingle();
            if (fallback.error) throw new Error(`Store notification preferences could not be loaded (${fallback.error.message}).`);
            return {
                success: true as const,
                data: fallback.data
                    ? { ...defaultOperationsPreference, ...fallback.data }
                    : defaultOperationsPreference,
                error: undefined,
                migrationMissing: true,
            };
        }

        if (error) throw new Error(`Store notification preferences could not be loaded (${error.message}).`);
        return {
            success: true as const,
            data: (data as OperationsNotificationPreference | null) || defaultOperationsPreference,
            error: undefined,
            migrationMissing: false,
        };
    } catch (error) {
        return operationError(error);
    }
}

export async function saveOperationsNotificationPreference(
    enabled: boolean,
    pushEnabled: boolean,
    expectedUserId?: string,
    options?: { attendance_mode?: AttendanceAlertMode; quiet_start?: number | null; quiet_end?: number | null },
) {
    try {
        const { supabase, user } = await operationsContext();
        if (expectedUserId !== undefined && expectedUserId !== user.id) throw new Error('Your account changed. Refresh notification settings.');
        if (typeof enabled !== 'boolean' || typeof pushEnabled !== 'boolean') throw new Error('Invalid notification preferences.');

        const updatePatch: {
            enabled: boolean;
            push_enabled: boolean;
            attendance_mode?: AttendanceAlertMode;
            quiet_start?: number | null;
            quiet_end?: number | null;
        } = { enabled, push_enabled: pushEnabled };

        if (options?.attendance_mode !== undefined) {
            if (!validModes.includes(options.attendance_mode)) throw new Error('Choose a valid attendance alert mode.');
            updatePatch.attendance_mode = options.attendance_mode;
        }
        if (options?.quiet_start !== undefined || options?.quiet_end !== undefined) {
            const start = options.quiet_start ?? null;
            const end = options.quiet_end ?? null;
            if ((start === null) !== (end === null)) throw new Error('Set both quiet-hour start and end times.');
            if (start !== null && end !== null) {
                if (!validQuietMinute(start) || !validQuietMinute(end) || start === end) {
                    throw new Error('Set different quiet-hour start and end times.');
                }
            }
            updatePatch.quiet_start = start;
            updatePatch.quiet_end = end;
        }

        // Check if a row exists first so UPDATE never sends created_by (which triggers guard_child immutability).
        const { data: existing, error: lookupError } = await supabase
            .from('store_operation_preferences')
            .select('id')
            .eq('user_id', user.id)
            .maybeSingle();

        if (lookupError) {
            console.error('[notifications] Failed to look up store_operation_preferences:', lookupError);
            throw new Error(`Notification preferences could not be saved (${lookupError.message}).`);
        }

        const writePatch = async (payload: {
            enabled: boolean;
            push_enabled: boolean;
            attendance_mode?: AttendanceAlertMode;
            quiet_start?: number | null;
            quiet_end?: number | null;
        }) => {
            if (existing?.id) {
                return supabase
                    .from('store_operation_preferences')
                    .update(payload)
                    .eq('user_id', user.id);
            }
            return supabase
                .from('store_operation_preferences')
                .insert({ ...payload, user_id: user.id, created_by: user.id });
        };

        const { error } = await writePatch(updatePatch);
        if (error && isMissingColumnError(error)) {
            const fallback = await writePatch({ enabled, push_enabled: pushEnabled });
            if (fallback.error) {
                console.error('[notifications] Fallback save failed:', fallback.error);
                throw new Error(`Notification preferences could not be saved (${fallback.error.message}).`);
            }
            return {
                success: true as const,
                error: undefined,
                warning: 'Saved basic alert toggles. Apply migration 20261208144000_admin_notifications_redesign.sql in Supabase to save attendance alert mode and quiet hours.',
            };
        }

        if (error) {
            console.error('[notifications] Failed to save store_operation_preferences:', error);
            throw new Error(`Notification preferences could not be saved (${error.message}).`);
        }
        return { success: true as const, error: undefined, warning: undefined };
    } catch (error) {
        return operationError(error);
    }
}

function parseAdminRpc<T>(raw: Json, fallback: string): { success: true; data: T } | { success: false; error: string } {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { success: false, error: fallback };
    const record = raw as Record<string, unknown>;
    if (record.success !== true) return { success: false, error: typeof record.error === 'string' ? record.error : fallback };
    if (!record.data || typeof record.data !== 'object' || Array.isArray(record.data)) return { success: false, error: fallback };
    return { success: true, data: record.data as unknown as T };
}

export async function getOperationsQueueStatus() {
    try {
        const { supabase } = await operationsContext();
        const { data, error } = await supabase.rpc('store_ops_notification_admin', { p_command: { action: 'status' } as Json });
        if (error) throw new Error('Delivery queue diagnostics could not be loaded.');
        const parsed = parseAdminRpc<OperationsQueueStatus>(data, 'Delivery queue diagnostics could not be loaded.');
        if (!parsed.success) throw new Error(parsed.error);
        return { success: true as const, data: parsed.data, error: undefined };
    } catch (error) {
        return operationError(error);
    }
}

export async function sendAdminTestPush(expectedUserId: string) {
    try {
        const { supabase, user } = await operationsContext();
        if (expectedUserId !== user.id) throw new Error('Your account changed. Refresh before sending a test notification.');
        const { data, error } = await supabase.rpc('store_ops_notification_admin', { p_command: { action: 'test_push' } as Json });
        if (error) throw new Error('Test notification could not be queued.');
        const parsed = parseAdminRpc<{ notificationId: string }>(data, 'Test notification could not be queued.');
        if (!parsed.success) throw new Error(parsed.error);
        const { runOperationsWorker } = await import('@/lib/store-ops/worker');
        const counts = await runOperationsWorker({ plan: false });
        return { success: true as const, data: counts, error: undefined };
    } catch (error) {
        return operationError(error);
    }
}
