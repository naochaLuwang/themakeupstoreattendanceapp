'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import { motion, type PanInfo } from 'framer-motion';
import {
    Calendar as CalendarIcon, Loader2, ArrowRight,
    AlertCircle, ArrowUpRight, ArrowDownRight,
    UserCheck, Activity, ChevronLeft, ChevronRight
} from 'lucide-react';

type ActivityLogRow = Database['public']['Tables']['attendance']['Row'] & {
    shifts: { shift_label: string | null; start_time: string; end_time: string | null } | null;
};

export default function ActivityLogView({ userId }: { userId: string }) {
    const supabase = useMemo(() => createClient(), []);
    const [logs, setLogs] = useState<ActivityLogRow[]>([]);
    const [loading, setLoading] = useState(true);
    const now = new Date();
    const [searchDate, setSearchDate] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        let query = supabase
            .from('attendance')
            .select(`*, shifts(shift_label, start_time, end_time)`)
            .eq('employee_id', userId)
            .order('check_in', { ascending: false });

        if (searchDate) {
            query = query.gte('check_in', `${searchDate}T00:00:00Z`)
                .lte('check_in', `${searchDate}T23:59:59Z`);
        }

        const { data, error } = await query;
        if (!error) setLogs((data || []) as unknown as ActivityLogRow[]);
        setLoading(false);
    }, [searchDate, supabase, userId]);

    useEffect(() => { void fetchLogs(); }, [fetchLogs]);

    // --- NAVIGATION LOGIC ---
    const navigateDate = (days: number) => {
        const current = new Date(searchDate);
        current.setDate(current.getDate() + days);
        const year = current.getFullYear();
        const month = String(current.getMonth() + 1).padStart(2, '0');
        const day = String(current.getDate()).padStart(2, '0');
        setSearchDate(`${year}-${month}-${day}`);
    };

    const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
        const swipeThreshold = 50;
        if (info.offset.x > swipeThreshold) {
            navigateDate(-1);
        } else if (info.offset.x < -swipeThreshold) {
            navigateDate(1);
        }
    };

    // --- HELPERS ---
    const getScheduledTime = (attendanceIn: string, shiftScheduled: string | null | undefined) => {
        if (!shiftScheduled) return null;
        const actualLogDate = new Date(attendanceIn);
        const dbShiftDate = new Date(shiftScheduled);
        const combined = new Date(actualLogDate);
        combined.setHours(dbShiftDate.getUTCHours(), dbShiftDate.getUTCMinutes(), 0, 0);
        return combined;
    };

    const formatDuration = (totalMinutes: number) => {
        const absMins = Math.abs(totalMinutes);
        const h = Math.floor(absMins / 60);
        const m = absMins % 60;
        return h > 0 ? `${h}h ${m}m` : `${m}m`;
    };

    const formatTimeDisplay = (dateString: string | null | undefined, useUTC = false) => {
        if (!dateString) return '--:--';
        const d = new Date(dateString);
        return d.toLocaleTimeString('en-US', {
            hour: '2-digit', minute: '2-digit', hour12: true,
            ...(useUTC && { timeZone: 'UTC' })
        });
    };

    const dayStats = useMemo(() => {
        const totals = { lateIn: 0, earlyIn: 0, earlyOut: 0, lateOut: 0, totalWork: 0 };
        logs.forEach(log => {
            const actualIn = new Date(log.check_in);
            const actualOut = log.check_out ? new Date(log.check_out) : null;
            const schedStart = getScheduledTime(log.check_in, log.shifts?.start_time);
            const schedEnd = getScheduledTime(log.check_in, log.shifts?.end_time);

            if (schedStart) {
                const diff = Math.floor((actualIn.getTime() - schedStart.getTime()) / 60000);
                if (diff > 0) totals.lateIn += diff;
                else totals.earlyIn += Math.abs(diff);
            }
            if (schedEnd && actualOut) {
                const diff = Math.floor((actualOut.getTime() - schedEnd.getTime()) / 60000);
                if (diff < 0) totals.earlyOut += Math.abs(diff);
                else totals.lateOut += diff;
            }
            if (actualOut) {
                const workMins = Math.floor((actualOut.getTime() - actualIn.getTime()) / 60000);
                totals.totalWork += workMins;
            }
        });
        return totals;
    }, [logs]);

    return (
        <motion.div
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={handleDragEnd}
            className="employee-screen employee-attendance-screen space-y-6"
        >
            <header className="employee-page-heading mb-8">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <p className="text-sm font-medium text-slate-500 tracking-normal mb-1">Attendance history</p>
                        <h1 className="text-3xl font-medium text-slate-900">My attendance</h1>
                    </div>
                    <div className="relative group">
                        <input
                            aria-label="Attendance date" type="date"
                            value={searchDate}
                            onChange={(e) => setSearchDate(e.target.value)}
                            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer z-10"
                        />
                        <div className="bg-black p-3 rounded-xl text-white transition-colors">
                            <CalendarIcon size={20} />
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3 bg-white p-2 rounded-xl border border-slate-100 shadow-sm">
                    <button aria-label="Previous day" onClick={() => navigateDate(-1)} className="p-2 hover:bg-slate-50 rounded-xl transition-colors">
                        <ChevronLeft size={16} className="text-slate-900" />
                    </button>
                    <div className="flex-1 text-center text-sm font-medium tracking-normal text-slate-900">
                        {new Date(searchDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </div>
                    <button aria-label="Next day" onClick={() => navigateDate(1)} className="p-2 hover:bg-slate-50 rounded-xl transition-colors">
                        <ChevronRight size={16} className="text-slate-900" />
                    </button>
                </div>
            </header>

            {/* DASHBOARD */}
            <>
                <div
                    key={searchDate}
                    className="employee-attendance-overview space-y-3 mb-8"
                >
                    {/* TOTAL WORKING HOURS CARD */}
                    <div className="employee-hours-summary bg-white border border-slate-200 p-6 rounded-xl text-slate-900">
                        <div className="relative z-10">
                            <p className="text-sm font-medium tracking-normal mb-1">Total work hours</p>
                            <h3 className="text-3xl font-medium tracking-normal">
                                {formatDuration(dayStats.totalWork)}
                            </h3>
                        </div>
                    </div>

                    <div className="employee-stat-grid grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <StatCard label="Late arrival" value={formatDuration(dayStats.lateIn)} icon={<AlertCircle size={14} />} color="text-amber-600" bg="bg-amber-50" />
                        <StatCard label="Early arrival" value={formatDuration(dayStats.earlyIn)} icon={<UserCheck size={14} />} color="text-emerald-600" bg="bg-emerald-50" />
                        <StatCard label="Early departure" value={formatDuration(dayStats.earlyOut)} icon={<ArrowDownRight size={14} />} color="text-rose-600" bg="bg-rose-50" />
                        <StatCard label="Overtime" value={formatDuration(dayStats.lateOut)} icon={<ArrowUpRight size={14} />} color="text-blue-600" bg="bg-blue-50" />
                    </div>
                </div>
            </>

            {/* LOGS LIST */}
            <div className="employee-log-list space-y-4">
                {loading ? (
                    <div className="flex justify-center py-20"><Loader2 className="animate-spin" size={30} /></div>
                ) : logs.length > 0 ? (
                    logs.map((log) => {
                        const actualIn = new Date(log.check_in);
                        const actualOut = log.check_out ? new Date(log.check_out) : null;
                        const schedStart = getScheduledTime(log.check_in, log.shifts?.start_time);
                        const schedEnd = getScheduledTime(log.check_in, log.shifts?.end_time);

                        const diffIn = schedStart ? Math.floor((actualIn.getTime() - schedStart.getTime()) / 60000) : 0;
                        const diffOut = (schedEnd && actualOut) ? Math.floor((actualOut.getTime() - schedEnd.getTime()) / 60000) : 0;

                        // Session Work Calculation
                        const sessionMins = actualOut
                            ? Math.floor((actualOut.getTime() - actualIn.getTime()) / 60000)
                            : 0;

                        return (
                            <div
                                key={log.id}
                                className="employee-log-record bg-white border border-slate-100 p-6 rounded-xl shadow-sm"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="employee-record-date w-12 h-14 bg-black rounded-xl flex flex-col items-center justify-center text-white">
                                            <span className="text-xs font-medium">{actualIn.toLocaleDateString('en-US', { month: 'short' })}</span>
                                            <span className="text-sm font-medium mt-1">{actualIn.getDate()}</span>
                                        </div>
                                        <div>
                                            <p className="text-sm font-medium text-slate-900 tracking-normal leading-none">{log.shifts?.shift_label || 'Shift'}</p>
                                            <p className="text-xs font-medium text-slate-500 mt-2">
                                                Sched: {formatTimeDisplay(log.shifts?.start_time, true)} - {formatTimeDisplay(log.shifts?.end_time, true)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex flex-col items-end gap-1">
                                        {diffIn > 0 ? <Badge text={`Late ${formatDuration(diffIn)}`} color="amber" /> : <Badge text={`Early ${formatDuration(diffIn)}`} color="emerald" />}
                                        {actualOut && (diffOut < 0 ? <Badge text={`Early ${formatDuration(diffOut)}`} color="rose" /> : <Badge text={`OT ${formatDuration(diffOut)}`} color="blue" />)}
                                    </div>
                                </div>

                                <div className="flex items-center justify-between bg-slate-50/80 rounded-xl p-4 border border-slate-100 relative">
                                    <div className="space-y-1">
                                        <p className="text-xs font-medium text-slate-500 tracking-normal">In</p>
                                        <p className="text-xs font-medium text-slate-900">{formatTimeDisplay(log.check_in)}</p>
                                    </div>

                                    {/* Duration above Arrow */}
                                    <div className="flex flex-col items-center justify-center">
                                        <span className="text-xs font-medium text-indigo-600 mb-0.5">
                                            {log.check_out ? formatDuration(sessionMins) : 'Active'}
                                        </span>
                                        <ArrowRight size={14} className="text-slate-500" />
                                    </div>

                                    <div className="text-right space-y-1">
                                        <p className="text-xs font-medium text-slate-500 tracking-normal">Out</p>
                                        <p className={`text-xs font-medium ${log.check_out ? 'text-slate-900' : 'text-emerald-500 '}`}>
                                            {log.check_out ? formatTimeDisplay(log.check_out) : 'On Duty'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                ) : (
                    <div className="text-center py-20 bg-white rounded-xl border border-dashed border-slate-200">
                        <Activity size={32} className="mx-auto text-slate-200 mb-2" />
                        <p className="text-sm font-medium text-slate-500 tracking-normal">No attendance records for this day</p>
                    </div>
                )}
            </div>
        </motion.div>
    );
}

function StatCard({ label, value, icon, color, bg }: { label: string; value: string | number; icon: React.ReactNode; color: string; bg: string }) {
    return (
        <div className={`employee-stat ${bg} p-4 rounded-xl border border-black/5 shadow-sm`}>
            <div className={`flex items-center gap-2 ${color} mb-1`}>
                {icon}
                <span className="text-xs font-medium tracking-normal">{label}</span>
            </div>
            <p className="text-lg font-medium text-slate-900">{value}</p>
        </div>
    );
}

function Badge({ text, color }: { text: string, color: 'amber' | 'emerald' | 'rose' | 'blue' }) {
    const colors = {
        amber: 'text-amber-600 bg-amber-50 border-amber-100',
        emerald: 'text-emerald-600 bg-emerald-50 border-emerald-100',
        rose: 'text-rose-600 bg-rose-50 border-rose-100',
        blue: 'text-blue-600 bg-blue-50 border-blue-100'
    };
    return <span className={`text-xs font-medium  px-2 py-0.5 rounded-md border ${colors[color]}`}>{text}</span>;
}
