'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Clock, Send, Loader2, X, Plus, Trash2, ArrowRight } from 'lucide-react';
import WorkspaceDialog from '@/components/WorkspaceDialog';
import { createLeaveRequestAction } from '@/app/actions/requests';
import { LEAVE_LABELS, LEAVE_TYPES, leaveUsage, type LeaveAllowance, type LeaveType } from '@/lib/leave/allowances';
import type { Database } from '@/lib/supabase/database.types';

export default function LeaveRequestView({ userId, year }: { userId: string; year: number }) {
    const supabase = useMemo(() => createClient(), []);
    const [showForm, setShowForm] = useState(false);
    const [history, setHistory] = useState<Database['public']['Tables']['leave_requests']['Row'][]>([]);
    const [allowances, setAllowances] = useState<LeaveAllowance[]>([]);
    const [stats, setStats] = useState({ approved: 0, pending: 0 });
    const [loading, setLoading] = useState(false);

    // Form State
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [reason, setReason] = useState('');
    const [leaveType, setLeaveType] = useState<LeaveType>('paid');
    const fetchLeaveData = useCallback(async () => {
        const rows: Database['public']['Tables']['leave_requests']['Row'][] = [];
        for (let offset = 0; ; offset += 1000) {
            const result = await supabase.from('leave_requests').select('*')
                .eq('employee_id', userId).order('start_date', { ascending: false }).order('id')
                .range(offset, offset + 999);
            if (result.error) {
                console.error('Fetch Error:', result.error.message);
                return;
            }
            rows.push(...(result.data ?? []));
            if ((result.data?.length ?? 0) < 1000) break;
        }

        const allowanceResult = await supabase.from('annual_leave_allowances').select('*').eq('employee_id', userId).eq('year', year);
        if (!allowanceResult.error) setAllowances(allowanceResult.data ?? []);
        setHistory(rows);
        const approvedDays = rows.filter(r => r.status === 'approved').length;
        const pendingCount = rows.filter(r => r.status === 'pending').length;
        setStats({ approved: approvedDays, pending: pendingCount });
    }, [supabase, userId, year]);

    useEffect(() => {
        if (!userId) return;
        void fetchLeaveData();
        const channel = supabase.channel(`employee-leave-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests', filter: `employee_id=eq.${userId}` }, () => { void fetchLeaveData(); })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'annual_leave_allowances', filter: `employee_id=eq.${userId}` }, () => { void fetchLeaveData(); })
            .subscribe();
        return () => { void supabase.removeChannel(channel); };
    }, [fetchLeaveData, supabase, userId]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        const result = await createLeaveRequestAction(userId, startDate, endDate, reason, leaveType);

        if (result.success) {
            setShowForm(false);
            setStartDate(''); setEndDate(''); setReason('');
            fetchLeaveData();
        } else {
            alert(result.error || "Submission failed.");
        }
        setLoading(false);
    };

    return (
        <div className="employee-screen employee-leave-screen space-y-6">
            <header className="employee-page-heading flex items-end justify-between">
                <div>
                    <p className="text-sm font-medium text-slate-500 tracking-normal mb-1">Time off</p>
                    <h1 className="text-3xl font-medium text-slate-900">Leave requests</h1>
                </div>
                <button aria-label="New leave request" aria-haspopup="dialog" aria-expanded={showForm} onClick={() => setShowForm(!showForm)} className={`p-3 rounded-xl transition-colors ${showForm ? 'bg-slate-100 text-slate-500' : 'bg-slate-900 text-white '}`}>
                    {showForm ? <X size={20} /> : <Plus size={20} />}
                </button>
            </header>

            <div className="employee-leave-totals grid grid-cols-2 gap-4">
                <div className="bg-white border border-slate-100 p-6 rounded-xl shadow-sm">
                    <p className="text-xs font-medium text-slate-500 tracking-normal mb-1">Approved requests</p>
                    <p className="text-3xl font-medium text-slate-900">{stats.approved}</p>
                </div>
                <div className="bg-white border border-slate-100 p-6 rounded-xl shadow-sm">
                    <p className="text-xs font-medium text-slate-500 tracking-normal mb-1">Pending</p>
                    <p className="text-3xl font-medium text-slate-900">{stats.pending}</p>
                </div>
            </div>

            <section aria-label={`${year} leave balances`} className="grid gap-3 sm:grid-cols-3">
                {LEAVE_TYPES.map(type => {
                    const allowance = allowances.find(row => row.leave_type === type);
                    const usage = leaveUsage(history, year, type);
                    return <div key={type} className="rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-4">
                        <p className="text-sm text-[var(--store-secondary)]">{LEAVE_LABELS[type]}</p>
                        <p className="mt-1 text-xl font-medium text-[var(--store-ink)]">{allowance ? Math.max(0, allowance.days - usage.approved) : '—'} <span className="text-sm font-normal">remaining</span></p>
                        <p className="mt-1 text-xs text-[var(--store-secondary)]">{allowance?.days ?? 0} assigned · {usage.approved} approved · {usage.pending} pending</p>
                    </div>;
                })}
            </section>

            <div className="employee-leave-history space-y-4">
                <div className="flex items-center justify-between px-2">
                    <h3 className="text-sm font-medium text-slate-500 tracking-normal flex items-center gap-2"><Clock size={12} /> Recent requests</h3>
                </div>
                {history.map(req => (
                    <div key={req.id} className="employee-leave-record bg-white border border-slate-100 p-5 rounded-xl flex items-start justify-between">
                        <div>
                            <p className="text-xs font-medium text-slate-900 flex items-center gap-2">{req.start_date} <ArrowRight size={10} className="text-slate-500" /> {req.end_date}</p>
                            <p className="text-sm text-slate-500 font-medium mt-1.5 pr-4 leading-relaxed">&ldquo;{req.reason}&rdquo;</p>
                            <p className="mt-1 text-xs text-slate-500">{req.leave_type ? LEAVE_LABELS[req.leave_type] : 'Legacy request'}</p>
                            <div className="mt-3">
                                <span className={`px-2.5 py-1 rounded-[8px] text-xs font-medium  tracking-normal ${req.status === 'approved' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>{req.status}</span>
                            </div>
                        </div>
                        {req.status === 'pending' && (
                            <button aria-label="Cancel pending leave request" onClick={async () => { await supabase.from('leave_requests').delete().eq('id', req.id); fetchLeaveData(); }} className="p-3 bg-slate-50 rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-500 transition-colors shrink-0">
                                <Trash2 size={16} />
                            </button>
                        )}
                    </div>
                ))}
                {history.length === 0 && <div className="text-center py-10 bg-slate-50 rounded-xl text-sm font-medium text-slate-500">No leave requests yet</div>}
            </div>

            <WorkspaceDialog open={showForm} onClose={() => setShowForm(false)} labelledBy="leave-request-title">
                        <form onSubmit={handleSubmit} className="relative space-y-6">
                            <button type="button" onClick={() => setShowForm(false)} aria-label="Close leave request" className="employee-icon-button absolute top-0 right-0">
                                <X size={16} />
                            </button>
                            <div>
                                <h3 id="leave-request-title" className="text-xl font-medium text-slate-900 pr-12">Request time off</h3>
                                <p className="text-sm font-medium text-slate-500 tracking-normal mt-1">Submit your dates and reason</p>
                            </div>
                            <div className="space-y-4">
                                <div className="space-y-1.5"><label htmlFor="leave-type" className="text-sm text-slate-500">Leave type</label>
                                    <select id="leave-type" value={leaveType} onChange={event => setLeaveType(event.target.value as LeaveType)}
                                        className="w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-4 text-sm text-[var(--store-ink)]">
                                        {LEAVE_TYPES.map(type => <option key={type} value={type}>{LEAVE_LABELS[type]}</option>)}
                                    </select></div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <label htmlFor="leave-start" className="text-sm text-slate-500">Start date</label>
                                        <input id="leave-start" type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full bg-slate-50 border border-slate-100 rounded-xl p-4 text-slate-900 text-xs font-medium outline-none focus:border-indigo-500 focus:bg-indigo-50 transition-colors cursor-pointer" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label htmlFor="leave-end" className="text-sm text-slate-500">End date</label>
                                        <input id="leave-end" type="date" required min={startDate || undefined} value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full bg-slate-50 border border-slate-100 rounded-xl p-4 text-slate-900 text-xs font-medium outline-none focus:border-indigo-500 focus:bg-indigo-50 transition-colors cursor-pointer" />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <label htmlFor="leave-reason" className="text-sm text-slate-500">Reason</label>
                                    <textarea id="leave-reason" required placeholder="Reason for your request" value={reason} onChange={e => setReason(e.target.value)} className="w-full bg-slate-50 border border-slate-100 rounded-xl p-4 text-slate-900 text-xs font-medium h-28 resize-none outline-none focus:border-indigo-500 focus:bg-indigo-50 transition-colors leading-relaxed" />
                                </div>
                            </div>
                            <button disabled={loading} className="w-full bg-slate-900 text-white py-5 rounded-xl text-sm font-medium tracking-normal flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors">
                                {loading ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />} Submit request
                            </button>
                        </form>
            </WorkspaceDialog>
        </div>
    );
}
