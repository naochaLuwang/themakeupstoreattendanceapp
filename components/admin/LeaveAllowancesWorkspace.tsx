'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { LEAVE_LABELS, LEAVE_TYPES, leaveUsage, type LeaveAllowance, type LeaveDates, type LeaveType } from '@/lib/leave/allowances';
import type { Database } from '@/lib/supabase/database.types';
import AdminPageHeader from './AdminPageHeader';
import AdminPageSkeleton from './AdminPageSkeleton';

interface Employee { id: string; full_name: string | null; store_id: string | null }
interface Props { adminId: string; employees: Employee[]; initialYear: number }

export default function LeaveAllowancesWorkspace({ adminId, employees, initialYear }: Props) {
    const supabase = useMemo(() => createClient(), []);
    const [year, setYear] = useState(initialYear);
    const [search, setSearch] = useState('');
    const [allowances, setAllowances] = useState<LeaveAllowance[]>([]);
    const [requests, setRequests] = useState<Array<LeaveDates & { employee_id: string }>>([]);
    const [history, setHistory] = useState<Database['public']['Tables']['annual_leave_allowance_history']['Row'][]>([]);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState<string | null>(null);

    const reload = useCallback(async (showLoading = true) => {
        if (showLoading) setLoading(true);
        const [allowanceResult, historyResult] = await Promise.all([
            supabase.from('annual_leave_allowances').select('*').eq('year', year),
            supabase.from('annual_leave_allowance_history').select('*').eq('year', year).order('created_at', { ascending: false }).limit(20),
        ]);
        const requestRows: Array<LeaveDates & { employee_id: string }> = [];
        let requestError: string | null = null;
        for (let offset = 0; ; offset += 1000) {
            const result = await supabase.from('leave_requests')
                .select('employee_id, start_date, end_date, leave_type, status')
                .lte('start_date', `${year}-12-31`).gte('end_date', `${year}-01-01`)
                .order('start_date').order('employee_id').order('id').range(offset, offset + 999);
            if (result.error) { requestError = result.error.message; break; }
            requestRows.push(...(result.data ?? []));
            if ((result.data?.length ?? 0) < 1000) break;
        }
        if (allowanceResult.error || requestError || historyResult.error) {
            setError(allowanceResult.error?.message ?? requestError ?? historyResult.error?.message ?? 'Could not load leave allowances.');
        } else {
            setError('');
            setAllowances(allowanceResult.data ?? []);
            setRequests(requestRows);
            setHistory(historyResult.data ?? []);
        }
        setLoading(false);
    }, [supabase, year]);

    useEffect(() => { setDrafts({}); void reload(); }, [reload]);
    useEffect(() => {
        const channel = supabase.channel(`annual-leave-allowances-${year}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'annual_leave_allowances' }, () => { void reload(false); })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => { void reload(false); })
            .subscribe();
        return () => { void supabase.removeChannel(channel); };
    }, [reload, supabase, year]);

    const visible = employees.filter(employee => (employee.full_name ?? '').toLowerCase().includes(search.toLowerCase()));
    const allowanceFor = (employeeId: string, type: LeaveType) => allowances.find(row => row.employee_id === employeeId && row.leave_type === type);
    const keyFor = (employeeId: string, type: LeaveType) => `${employeeId}:${type}`;

    const save = async (employeeId: string, type: LeaveType) => {
        const key = keyFor(employeeId, type);
        const current = allowanceFor(employeeId, type);
        const raw = drafts[key] ?? String(current?.days ?? '');
        const days = Number(raw);
        if (!Number.isInteger(days) || days < 0 || days > 366 || raw.trim() === '') {
            toast.error('Enter a whole number from 0 to 366.');
            return;
        }
        setSaving(key);
        const result = current
            ? await supabase.from('annual_leave_allowances').update({ days }).eq('id', current.id)
            : await supabase.from('annual_leave_allowances').insert({ employee_id: employeeId, year, leave_type: type, days, created_by: adminId });
        setSaving(null);
        if (result.error) { toast.error(result.error.message); return; }
        toast.success(`${LEAVE_LABELS[type]} allowance saved.`);
        setDrafts(previous => { const next = { ...previous }; delete next[key]; return next; });
        await reload(false);
    };

    return <div className="space-y-6">
        <AdminPageHeader title="Annual leave allowances" description="Assign calendar days for January 1–December 31. Unused days do not carry forward."
            actions={<Link href="/admin/leaves" className="admin-btn-secondary">Leave requests</Link>} />
        <div className="flex flex-wrap gap-3 items-end">
            <label className="text-sm text-[var(--store-secondary)]">Year
                <input type="number" min="2000" max="2100" value={year} onChange={event => setYear(Number(event.target.value))}
                    className="mt-1 block w-28 rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] p-2 text-[var(--store-ink)]" />
            </label>
            <label className="text-sm text-[var(--store-secondary)]">Search employees
                <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Employee name"
                    className="mt-1 block w-56 rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] p-2 text-[var(--store-ink)]" />
            </label>
        </div>
        {error && <div role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">{error} <button type="button" className="underline" onClick={() => void reload()}>Retry</button></div>}
        {loading ? <AdminPageSkeleton /> : visible.length === 0 ? <p className="rounded-lg border border-[var(--store-border)] p-8 text-center text-[var(--store-muted)]">No employees found.</p>
            : <div className="space-y-4">{visible.map(employee => <section key={employee.id} className="admin-surface-card p-4" aria-label={`${employee.full_name ?? 'Employee'} leave allowances`}>
                <h2 className="mb-4 font-medium text-[var(--store-ink)]">{employee.full_name ?? 'Employee'}</h2>
                <div className="grid gap-3 md:grid-cols-3">{LEAVE_TYPES.map(type => {
                    const current = allowanceFor(employee.id, type);
                    const key = keyFor(employee.id, type);
                    const usage = leaveUsage(requests.filter(row => row.employee_id === employee.id), year, type);
                    return <div key={type} className="rounded-lg border border-[var(--store-border)] p-3">
                        <label htmlFor={key} className="block text-sm font-medium text-[var(--store-ink)]">{LEAVE_LABELS[type]}</label>
                        <div className="mt-2 flex gap-2"><input id={key} type="number" min="0" max="366" step="1" value={drafts[key] ?? current?.days ?? ''}
                            onChange={event => setDrafts(previous => ({ ...previous, [key]: event.target.value }))} placeholder="Days"
                            className="w-full min-w-0 rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-2 text-[var(--store-ink)]" />
                            <button type="button" disabled={saving === key || (drafts[key] === undefined && Boolean(current))} onClick={() => void save(employee.id, type)}
                                className="admin-btn-primary disabled:opacity-50">{saving === key ? 'Saving…' : 'Save'}</button></div>
                        <p className="mt-2 text-xs text-[var(--store-secondary)]">Approved {usage.approved} · Pending {usage.pending} · Remaining {Math.max(0, (current?.days ?? 0) - usage.approved)}</p>
                    </div>;
                })}</div>
            </section>)}</div>}
        {!loading && history.length > 0 && <section className="admin-surface-card p-4" aria-label="Recent allowance changes">
            <h2 className="mb-3 font-medium text-[var(--store-ink)]">Recent changes</h2>
            <ul className="divide-y divide-[var(--store-border)]">{history.map(change => <li key={change.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm text-[var(--store-secondary)]">
                <span>{employees.find(employee => employee.id === change.employee_id)?.full_name ?? 'Employee'} · {LEAVE_LABELS[change.leave_type]}</span>
                <span>{change.previous_days === null ? 'Assigned' : `${change.previous_days} →`} {change.days} days · {new Date(change.created_at).toLocaleDateString()}</span>
            </li>)}</ul>
        </section>}
    </div>;
}
