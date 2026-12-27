import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import DailyChecklistView from '@/components/store-ops/daily-checklist/DailyChecklistView';

export default async function EmployeeDailyChecklistPage() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');

    const { data: profile } = await supabase
        .from('profiles')
        .select('role, store_id')
        .eq('id', user.id)
        .single();

    let storeName: string | null = null;
    if (profile?.store_id) {
        const { data: store } = await supabase
            .from('stores')
            .select('name')
            .eq('id', profile.store_id)
            .maybeSingle();
        storeName = store?.name ?? null;
    }

    // Smart IST default: Opening before 3:00 PM IST, Closing from 3:00 PM IST onward.
    const istHour = Number(
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            hour12: false,
        }).format(new Date()),
    );
    const initialType: 'opening' | 'closing' = istHour >= 15 ? 'closing' : 'opening';

    return (
        <div className="space-y-4">
            <header className="ops-page-heading">
                <h1 className="text-2xl font-medium tracking-normal text-[var(--store-ink)]">
                    Daily checklist
                </h1>
                <p className="mt-1 text-sm text-[var(--store-muted)]">
                    {storeName
                        ? `${storeName} · Tap each step as you finish it`
                        : 'Tap each step as you finish opening or closing'}
                </p>
            </header>

            <DailyChecklistView
                initialType={initialType}
                defaultStoreId={profile?.store_id ?? ''}
                canChooseStore={!profile?.store_id}
            />
        </div>
    );
}
