'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServiceClient, getStaffAccess } from '@/lib/admin-client';

const branchSchema = z.object({
    id: z.uuid('Invalid branch ID.').optional(),
    name: z.string().trim().min(2, 'Enter a branch name (at least 2 characters).').max(120, 'Branch name is too long.'),
    lat: z.number().finite().min(-90, 'Latitude must be between -90 and 90.').max(90, 'Latitude must be between -90 and 90.').nullable(),
    lng: z.number().finite().min(-180, 'Longitude must be between -180 and 180.').max(180, 'Longitude must be between -180 and 180.').nullable(),
    radiusMeters: z.number().int('Radius must be a whole number.').min(10, 'Radius must be at least 10 meters.').max(5000, 'Radius cannot exceed 5,000 meters.'),
});

function revalidateBranchConsumers() {
    revalidatePath('/admin/branches');
    revalidatePath('/admin/employees');
    revalidatePath('/admin/employees/new');
    revalidatePath('/admin/attendance-stations');
    revalidatePath('/admin/logs');
    revalidatePath('/admin/schedule');
    revalidatePath('/admin/roaster');
    revalidatePath('/admin/leaves');
    revalidatePath('/admin');
}

export async function saveBranch(input: unknown) {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') return { error: 'Administrator access required.' };

    const parsed = branchSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0].message };

    const { id, name, lat, lng, radiusMeters } = parsed.data;
    if ((lat === null) !== (lng === null)) {
        return { error: 'Enter both latitude and longitude, or leave both empty.' };
    }

    if (access.profile.store_id) {
        if (!id) return { error: 'Only a global administrator can add a new branch.' };
        if (id !== access.profile.store_id) return { error: 'You can only edit your assigned branch.' };
    }

    const admin = createServiceClient();
    const payload = { name, lat, lng, radius_meters: radiusMeters };

    if (id) {
        const { data, error } = await admin
            .from('stores')
            .update(payload)
            .eq('id', id)
            .select('id, name, lat, lng, radius_meters')
            .single();
        if (error || !data) return { error: error?.message || 'Could not update branch.' };
        revalidateBranchConsumers();
        return { success: true as const, branch: data };
    }

    const { data, error } = await admin
        .from('stores')
        .insert([payload])
        .select('id, name, lat, lng, radius_meters')
        .single();
    if (error || !data) return { error: error?.message || 'Could not create branch.' };

    revalidateBranchConsumers();
    return { success: true as const, branch: data };
}

export async function deleteBranch(branchId: string) {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') return { error: 'Administrator access required.' };
    if (access.profile.store_id) return { error: 'Only a global administrator can delete branches.' };

    const parsedId = z.uuid('Invalid branch ID.').safeParse(branchId);
    if (!parsedId.success) return { error: parsedId.error.issues[0].message };

    const admin = createServiceClient();
    const [profilesRes, attendanceRes, stationsRes] = await Promise.all([
        admin.from('profiles').select('id', { count: 'exact', head: true }).eq('store_id', parsedId.data),
        admin.from('attendance').select('id', { count: 'exact', head: true }).eq('store_id', parsedId.data),
        admin.from('attendance_stations').select('id', { count: 'exact', head: true }).eq('store_id', parsedId.data),
    ]);

    if ((profilesRes.count ?? 0) > 0) {
        return { error: `Reassign ${profilesRes.count} staff member${profilesRes.count === 1 ? '' : 's'} before deleting this branch.` };
    }
    if ((stationsRes.count ?? 0) > 0) {
        return { error: `Delete ${stationsRes.count} attendance station${stationsRes.count === 1 ? '' : 's'} in this branch first.` };
    }
    if ((attendanceRes.count ?? 0) > 0) {
        return { error: 'This branch has historical attendance records and cannot be deleted.' };
    }

    const { error } = await admin.from('stores').delete().eq('id', parsedId.data);
    if (error) {
        return { error: 'This branch is referenced by existing records and cannot be deleted.' };
    }

    revalidateBranchConsumers();
    return { success: true as const };
}
