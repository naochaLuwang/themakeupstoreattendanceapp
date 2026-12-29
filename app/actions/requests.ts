// app/actions/requests.ts
'use server'
import { createClient } from '@/lib/supabase/server';
import { submitShiftRequest } from '@/lib/shifts/service';
import { LEAVE_TYPES, type LeaveType } from '@/lib/leave/allowances';

export async function createLeaveRequestAction(userId: string, startDate: string, endDate: string, reason: string, leaveType: LeaveType) {
    const supabase = await createClient();

    // 1. Security Check: Verify Session
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || user.id !== userId) {
        return { error: "Unauthorized: Access denied." };
    }

    if (!LEAVE_TYPES.includes(leaveType) || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
        || startDate > endDate || !reason.trim()) {
        return { error: 'Choose a leave type, valid dates, and a reason.' };
    }

    // 2. Insert leave request
    const { data, error } = await supabase.from('leave_requests').insert([{
        employee_id: userId,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason: reason,
        status: 'pending'
    }]).select().single();

    if (error) return { error: error.message };

    return { success: true, data };
}

export async function createSwapRequestAction(
    userId: string,
    shiftId: string,
    message: string,
    note: string | null,
    receiverId?: string | null,
) {
    const supabase = await createClient();

    // 1. Security Check: Verify Session
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || user.id !== userId) {
        return { error: "Unauthorized: Access denied." };
    }

    // 2. Insert swap request
    let data;
    try {
        data = await submitShiftRequest(supabase, userId, shiftId, message, note, receiverId);
    } catch (error: unknown) {
        return { error: error instanceof Error ? error.message : 'Could not submit the shift request.' };
    }

    return { success: true, data };
}
