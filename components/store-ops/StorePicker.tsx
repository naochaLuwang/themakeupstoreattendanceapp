'use client';

import { useEffect, useId, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

/**
 * Automatically selects the employee's branch and hides itself when only one store is available.
 * Only renders a selector for global admins with access to multiple branches.
 */
export default function StorePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
    const id = useId();
    const [stores, setStores] = useState<{ id: string; name: string | null }[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        void (async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Sign in to choose a store.');
            const { data: profile } = await supabase.from('profiles').select('role,store_id').eq('id', user.id).single();
            let query = supabase.from('stores').select('id,name').order('name');
            if (profile?.role !== 'admin' && profile?.store_id) {
                query = query.eq('id', profile.store_id);
            }
            const { data, error: resultError } = await query;
            if (resultError) throw new Error('Stores could not be loaded.');
            if (active) {
                setStores(data || []);
                setLoading(false);
            }
        })().catch(cause => {
            if (active) {
                setError(cause instanceof Error ? cause.message : 'Store unavailable.');
                setLoading(false);
            }
        });
        return () => { active = false; };
    }, []);

    useEffect(() => {
        if (!value && stores.length === 1) {
            onChange(stores[0].id);
        }
    }, [stores, value, onChange]);

    if (error) {
        return <p role="alert" className="text-xs" style={{ color: 'var(--store-negative)' }}>{error}</p>;
    }

    // Hide dropdown completely when loading or locked to a single branch.
    if (loading || stores.length <= 1) {
        return null;
    }

    return (
        <div>
            <label htmlFor={id} className="mb-1 block text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                Branch
            </label>
            <select
                id={id}
                required
                value={value}
                onChange={event => onChange(event.target.value)}
                className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
                style={{
                    borderColor: 'var(--store-border)',
                    background: 'var(--store-surface)',
                    color: 'var(--store-ink)',
                }}
            >
                <option value="">Choose a branch</option>
                {stores.map(store => (
                    <option key={store.id} value={store.id}>
                        {store.name || 'Branch'}
                    </option>
                ))}
            </select>
        </div>
    );
}
