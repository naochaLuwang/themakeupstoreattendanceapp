import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

type ColleaguePayload = {
    id: string;
    full_name: string | null;
    shift_label: string | null;
    has_shift: boolean;
    locked: boolean;
};

export async function GET(request: Request) {
    try {
        const supabase = await createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { data: me, error: meError } = await supabase
            .from('profiles')
            .select('store_id')
            .eq('id', user.id)
            .single();

        if (meError || !me) {
            return NextResponse.json({ error: 'Could not load your profile.' }, { status: 400 });
        }

        if (!me.store_id) {
            return NextResponse.json({ colleagues: [] satisfies ColleaguePayload[] });
        }

        let profilesQuery = await supabase
            .from('profiles')
            .select('id, full_name, is_active')
            .eq('store_id', me.store_id)
            .neq('id', user.id)
            .order('full_name', { ascending: true });

        if (profilesQuery.error && (profilesQuery.error.code === '42703' || profilesQuery.error.message.includes('does not exist'))) {
            profilesQuery = await supabase
                .from('profiles')
                .select('id, full_name')
                .eq('store_id', me.store_id)
                .neq('id', user.id)
                .order('full_name', { ascending: true }) as unknown as typeof profilesQuery;
        }

        if (profilesQuery.error) {
            return NextResponse.json({ error: 'Could not load colleagues.' }, { status: 500 });
        }

        const profiles = ((profilesQuery.data ?? []) as unknown as Array<{ id: string; full_name: string | null; is_active?: boolean | null }>).filter(
            (p) => p.is_active !== false,
        );

        const url = new URL(request.url);
        const dateParam = url.searchParams.get('date');
        const validDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null;

        const colleagueIds = (profiles ?? []).map(p => p.id);
        const shiftByEmployee = new Map<string, { shift_label: string | null; locked: boolean }>();

        if (validDate && colleagueIds.length > 0) {
            const nextDate = new Date(Date.parse(`${validDate}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
            const { data: shifts, error: shiftsError } = await supabase
                .from('shifts')
                .select('employee_id, shift_label, attendance_started_at')
                .in('employee_id', colleagueIds)
                .gte('start_time', `${validDate}T00:00:00Z`)
                .lt('start_time', `${nextDate}T00:00:00Z`);

            if (!shiftsError && shifts) {
                for (const shift of shifts) {
                    if (!shift.employee_id) continue;
                    const existing = shiftByEmployee.get(shift.employee_id);
                    shiftByEmployee.set(shift.employee_id, {
                        shift_label: shift.shift_label ?? existing?.shift_label ?? null,
                        locked: Boolean(existing?.locked || shift.attendance_started_at),
                    });
                }
            }
        }

        const colleagues: ColleaguePayload[] = (profiles ?? []).map(profile => {
            const info = shiftByEmployee.get(profile.id);
            return {
                id: profile.id,
                full_name: profile.full_name,
                shift_label: info?.shift_label ?? null,
                has_shift: Boolean(info),
                locked: Boolean(info?.locked),
            };
        });

        return NextResponse.json({ colleagues });
    } catch {
        return NextResponse.json({ error: 'Could not load colleagues.' }, { status: 500 });
    }
}
