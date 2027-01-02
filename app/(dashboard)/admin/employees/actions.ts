'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServiceClient, getStaffAccess } from '@/lib/admin-client';

const changeSchema = z.object({
    id: z.uuid(), expected: z.enum(['admin', 'manager', 'employee']), role: z.enum(['admin', 'employee']),
});

export async function changeEmployeeRole(input: unknown) {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') return { error: 'Administrator access required.' };
    const parsed = changeSchema.safeParse(input);
    if (!parsed.success) return { error: 'Choose an employee and a valid role.' };
    const { id, expected, role } = parsed.data;
    const { error } = await access.client.rpc('set_employee_role', { p_employee: id, p_expected: expected, p_role: role });
    if (error) {
        if (['42501', 'P0001', '22023'].includes(error.code)) return { error: error.message };
        return { error: 'Role change unavailable. Check the employee roles migration and try again.' };
    }
    revalidatePath('/admin/employees');
    return { success: true };
}

const updateEmployeeSchema = z.object({
    id: z.uuid('Invalid employee ID.'),
    fullName: z.string().trim().min(1, 'Enter the employee’s full name.').max(150),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
    username: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9._-]{1,64}$/, 'Use up to 64 letters, numbers, dots, underscores, or hyphens for the username.'),
    storeId: z.union([z.uuid('Choose a valid store.'), z.literal(''), z.null()]),
    hourlyRate: z
        .union([z.number().finite().min(0, 'Hourly rate cannot be negative.').max(1_000_000), z.null()]),
    payType: z.enum(['hourly', 'monthly_fixed']).optional(),
    monthlySalary: z
        .union([z.number().finite().min(0, 'Monthly salary cannot be negative.').max(10_000_000), z.null()])
        .optional(),
    expectedRole: z.enum(['admin', 'manager', 'employee']),
    role: z.enum(['admin', 'manager', 'employee']),
    newPassword: z.string().optional(),
});

export async function updateEmployee(input: unknown) {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') return { error: 'Administrator access required.' };

    const parsed = updateEmployeeSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0].message };

    const { id, fullName, email, username, hourlyRate, payType, monthlySalary, expectedRole, role } = parsed.data;
    const normalizedStoreId = parsed.data.storeId ? parsed.data.storeId : null;
    const password = parsed.data.newPassword ?? '';

    if (password && password.length < 8) {
        return { error: 'New password must be at least 8 characters.' };
    }

    const admin = createServiceClient();
    const { data: target, error: targetError } = await admin
        .from('profiles')
        .select('id, email, username, role, store_id')
        .eq('id', id)
        .maybeSingle();

    if (targetError || !target) return { error: 'Employee account not found.' };

    // Branch admins may only edit accounts and assign stores inside their own branch.
    if (access.profile.store_id) {
        if (target.store_id !== access.profile.store_id) {
            return { error: 'You can only edit staff assigned to your store.' };
        }
        if (normalizedStoreId !== access.profile.store_id) {
            return { error: 'Choose your assigned store.' };
        }
    }

    if (normalizedStoreId) {
        const { data: store } = await admin.from('stores').select('id').eq('id', normalizedStoreId).maybeSingle();
        if (!store) return { error: 'The selected store is unavailable.' };
    }

    if (username !== (target.username ?? '').toLowerCase()) {
        const { data: existingUsername, error: lookupError } = await admin
            .from('profiles')
            .select('id')
            .eq('username', username)
            .neq('id', id)
            .limit(1);
        if (lookupError) return { error: 'Couldn’t verify username availability. Try again.' };
        if (existingUsername?.length) return { error: 'That username is already in use.' };
    }

    const emailChanged = email !== target.email.toLowerCase();
    const passwordChanged = password.length > 0;
    const roleChanged = role !== target.role;

    if (roleChanged) {
        if (id === access.userId) return { error: 'You cannot change your own role.' };
        if (role !== 'admin' && role !== 'employee') {
            return { error: 'Choose Admin or Employee for role changes.' };
        }
    }

    // Update Auth credentials first when email or password changes.
    if (emailChanged || passwordChanged) {
        const authUpdates: { email?: string; email_confirm?: boolean; password?: string } = {};
        if (emailChanged) {
            authUpdates.email = email;
            authUpdates.email_confirm = true;
        }
        if (passwordChanged) {
            authUpdates.password = password;
        }
        const { error: authError } = await admin.auth.admin.updateUserById(id, authUpdates);
        if (authError) {
            return { error: authError.message || 'Couldn’t update login credentials.' };
        }
    }

    const profilePatch: Record<string, unknown> = {
        full_name: fullName,
        username,
        email,
        store_id: normalizedStoreId,
        hourly_rate: hourlyRate,
    };
    if (payType !== undefined) {
        profilePatch.pay_type = payType;
        profilePatch.monthly_salary = payType === 'monthly_fixed' ? (monthlySalary ?? null) : null;
    }

    let { error: profileError } = await admin
        .from('profiles')
        .update(profilePatch)
        .eq('id', id);

    const missingCol =
        profileError &&
        ((profileError.code && ['42703', 'PGRST204'].includes(profileError.code)) ||
            (profileError.message ?? '').toLowerCase().includes('does not exist'));

    if (missingCol && payType !== undefined) {
        ({ error: profileError } = await admin
            .from('profiles')
            .update({
                full_name: fullName,
                username,
                email,
                store_id: normalizedStoreId,
                hourly_rate: hourlyRate,
            })
            .eq('id', id));
    }

    if (profileError) {
        // Best-effort rollback of email change so Auth and profiles stay in sync.
        if (emailChanged) {
            await admin.auth.admin.updateUserById(id, { email: target.email, email_confirm: true }).catch(() => {});
        }
        if (profileError.code === '23505') return { error: 'That username or email is already in use.' };
        return { error: 'Couldn’t save employee details. Try again.' };
    }

    if (roleChanged && (role === 'admin' || role === 'employee')) {
        const { error: roleError } = await access.client.rpc('set_employee_role', {
            p_employee: id,
            p_expected: expectedRole,
            p_role: role,
        });
        if (roleError) {
            revalidatePath('/admin/employees');
            return {
                error: ['42501', 'P0001', '22023'].includes(roleError.code)
                    ? `Details saved, but role could not be updated: ${roleError.message}`
                    : 'Details saved, but role change is unavailable. Check the employee roles migration.',
            };
        }
    }

    revalidatePath('/admin/employees');
    revalidatePath('/admin/payroll');
    revalidatePath('/admin/logs');
    return { success: true, emailChanged, passwordChanged, roleChanged };
}

const employeeIdSchema = z.object({
    id: z.uuid('Invalid employee ID.'),
});

const toggleActiveSchema = z.object({
    id: z.uuid('Invalid employee ID.'),
    active: z.boolean(),
});

export async function setEmployeeActive(input: unknown) {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') return { error: 'Administrator access required.' };

    const parsed = toggleActiveSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0].message };

    const { id, active } = parsed.data;
    if (!active && id === access.userId) {
        return { error: 'You cannot deactivate your own account.' };
    }

    const admin = createServiceClient();
    const { data: target, error: targetError } = await admin
        .from('profiles')
        .select('id, store_id, full_name')
        .eq('id', id)
        .maybeSingle();

    if (targetError || !target) return { error: 'Employee account not found.' };
    if (access.profile.store_id && target.store_id !== access.profile.store_id) {
        return { error: 'You can only manage staff assigned to your store.' };
    }

    // Ban / unban in Supabase Auth so inactive staff immediately lose login access.
    const { error: authError } = await admin.auth.admin.updateUserById(id, {
        ban_duration: active ? 'none' : '876000h',
    });
    if (authError) {
        return { error: authError.message || 'Could not update sign-in access.' };
    }

    const nowIso = new Date().toISOString();
    const { error: profileError } = await admin
        .from('profiles')
        .update({
            is_active: active,
            deactivated_at: active ? null : nowIso,
        } as Record<string, unknown>)
        .eq('id', id);

    if (profileError) {
        const missingCol =
            (profileError.code && ['42703', 'PGRST204'].includes(profileError.code)) ||
            (profileError.message ?? '').toLowerCase().includes('does not exist');
        if (missingCol) {
            return {
                error: 'Sign-in access was updated, but apply migration 20270102203500_employee_active_status.sql in Supabase to show the Inactive badge.',
            };
        }
        return { error: 'Could not update employee status. Try again.' };
    }

    // Revoke push notification devices and check for open work when deactivating.
    const warnings: string[] = [];
    if (!active) {
        await admin
            .from('attendance_notification_devices')
            .update({ enabled: false, revoked_at: nowIso })
            .eq('user_id', id)
            .eq('enabled', true);

        const todayIst = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date());

        const [openAtt, futureShifts, pendingLeaves, pendingSwaps, openTasks] = await Promise.all([
            admin.from('attendance').select('id', { count: 'exact', head: true }).eq('employee_id', id).is('check_out', null),
            admin.from('shifts').select('id', { count: 'exact', head: true }).eq('employee_id', id).gte('start_time', `${todayIst}T00:00:00Z`),
            admin.from('leave_requests').select('id', { count: 'exact', head: true }).eq('employee_id', id).eq('status', 'pending'),
            admin.from('swap_requests').select('id', { count: 'exact', head: true }).or(`requestor_id.eq.${id},receiver_id.eq.${id}`).eq('status', 'pending'),
            admin.from('tasks').select('id', { count: 'exact', head: true }).eq('assigned_to', id).in('status', ['pending', 'in_progress']),
        ]);

        if ((openAtt.count ?? 0) > 0) warnings.push('still clocked in');
        if ((futureShifts.count ?? 0) > 0) warnings.push(`${futureShifts.count} upcoming shift${futureShifts.count === 1 ? '' : 's'}`);
        if ((pendingLeaves.count ?? 0) > 0) warnings.push(`${pendingLeaves.count} pending leave${pendingLeaves.count === 1 ? '' : 's'}`);
        if ((pendingSwaps.count ?? 0) > 0) warnings.push(`${pendingSwaps.count} pending swap${pendingSwaps.count === 1 ? '' : 's'}`);
        if ((openTasks.count ?? 0) > 0) warnings.push(`${openTasks.count} open task${openTasks.count === 1 ? '' : 's'}`);
    }

    revalidatePath('/admin/employees');
    revalidatePath('/admin/payroll');
    revalidatePath('/admin/schedule');
    revalidatePath('/admin/roaster');
    revalidatePath('/admin');
    return { success: true, warnings };
}

export async function deleteEmployee(input: unknown) {
    const access = await getStaffAccess();
    if (access?.profile?.role !== 'admin') return { error: 'Administrator access required.' };

    const parsed = employeeIdSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0].message };

    const { id } = parsed.data;
    if (id === access.userId) {
        return { error: 'You cannot delete your own account.' };
    }

    const admin = createServiceClient();
    const { data: target, error: targetError } = await admin
        .from('profiles')
        .select('id, store_id, full_name')
        .eq('id', id)
        .maybeSingle();

    if (targetError || !target) return { error: 'Employee account not found.' };
    if (access.profile.store_id && target.store_id !== access.profile.store_id) {
        return { error: 'You can only delete staff assigned to your store.' };
    }

    // Check historical records so we never corrupt attendance, shifts, or payroll.
    const [attendanceRes, payrollRes, shiftsRes, leavesRes] = await Promise.all([
        admin.from('attendance').select('id', { count: 'exact', head: true }).eq('employee_id', id),
        admin.from('payroll_records').select('id', { count: 'exact', head: true }).eq('employee_id', id),
        admin.from('shifts').select('id', { count: 'exact', head: true }).eq('employee_id', id),
        admin.from('leave_requests').select('id', { count: 'exact', head: true }).eq('employee_id', id),
    ]);

    const historyCount =
        (attendanceRes.count ?? 0) +
        (payrollRes.count ?? 0) +
        (shiftsRes.count ?? 0) +
        (leavesRes.count ?? 0);

    if (historyCount > 0) {
        return {
            error: 'This employee has historical attendance, shift, leave, or payroll records. Make them Inactive instead to block login while keeping all history intact.',
        };
    }

    const { error: deleteProfileError } = await admin.from('profiles').delete().eq('id', id);
    if (deleteProfileError) {
        return { error: 'Could not delete employee profile because other records still reference it. Make them Inactive instead.' };
    }

    const { error: deleteAuthError } = await admin.auth.admin.deleteUser(id);
    if (deleteAuthError) {
        return { error: deleteAuthError.message || 'Profile removed, but Auth account could not be deleted.' };
    }

    revalidatePath('/admin/employees');
    revalidatePath('/admin/payroll');
    revalidatePath('/admin/schedule');
    revalidatePath('/admin/roaster');
    revalidatePath('/admin');
    return { success: true };
}
