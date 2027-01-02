'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import WorkspaceDialog from '@/components/WorkspaceDialog';
import EmployeeAttendanceCard from './EmployeeAttendanceCard';
import EmployeeStoreOpsNav from './EmployeeStoreOpsNav';
import { addScheduleDays, calendarDay, calendarRange, scheduleDateLabel, shiftCoversInstant, weekDates } from '@/lib/attendance/schedule';
import type { AttendanceRecord, AttendanceStatus, CalendarDay, SwapRequest } from '@/lib/attendance/schedule';
import { calculateDistance } from '@/lib/geofence';
import { getClockInLocation } from '@/lib/attendance/location';
import { getAttendanceDate } from '@/lib/attendance/date';
import { SHIFT_LOCK_MESSAGE } from '@/lib/shifts/rules';
import { nativeFeedback } from '@/lib/native/experience';
import type { AttendanceResult } from '@/lib/attendance/engine';
import type { Database } from '@/lib/supabase/database.types';
import {
    ChevronLeft, ChevronRight, ChevronDown, CheckCircle2, X,
    AlertCircle, LockKeyhole,
    RefreshCcw, XCircle, Users, Loader2, ArrowLeftRight, ArrowRight
} from 'lucide-react';

type Store = Database['public']['Tables']['stores']['Row'];
type ShiftPreset = Database['public']['Tables']['shift_presets']['Row'];
type ColleagueOption = {
    id: string;
    full_name: string | null;
    shift_label: string | null;
    has_shift: boolean;
    locked: boolean;
};
export default function EmployeeShiftView({ userId, firstName = 'there' }: { userId: string; firstName?: string }) {
    const [supabase] = useState(() => createClient());
    const [todayStr, setTodayStr] = useState(() => getAttendanceDate());
    const [viewDate, setViewDate] = useState(() => new Date(`${getAttendanceDate()}T12:00:00Z`));
    const [schedule, setSchedule] = useState<CalendarDay[]>([]);
    const [selectedDate, setSelectedDate] = useState(() => getAttendanceDate());
    const [monthExpanded, setMonthExpanded] = useState(false);
    const [calendarLoading, setCalendarLoading] = useState(true);
    const [calendarError, setCalendarError] = useState<string | null>(null);
    const [todaySchedule, setTodaySchedule] = useState<CalendarDay | null>(null);
    const [nextShift, setNextShift] = useState<CalendarDay | null>(null);
    const [todayLoading, setTodayLoading] = useState(true);
    const [todayError, setTodayError] = useState<string | null>(null);
    const [pendingRequests, setPendingRequests] = useState<SwapRequest[]>([]);
    const [requestsReady, setRequestsReady] = useState(false);
    const [requestsError, setRequestsError] = useState<string | null>(null);
    const [reEntryBusy, setReEntryBusy] = useState(false);
    const reEntryRef = useRef(false);
    const calendarVersionRef = useRef(0);
    const todayVersionRef = useRef(0);
    const [storeInfo, setStoreInfo] = useState<Store | null>(null);
    const [toast, setToast] = useState<{ msg: string; type: 'error' | 'success' } | null>(null);

    // Interchange & Request States
    const [isInterchangeModalOpen, setIsInterchangeModalOpen] = useState(false);
    const [sourceDay, setSourceDay] = useState<CalendarDay | null>(null);
    const [targetDay, setTargetDay] = useState<CalendarDay | null>(null);
    const [dateSwapFilter, setDateSwapFilter] = useState<'all' | 'off' | 'work'>('all');
    const [swapWindowDays, setSwapWindowDays] = useState<CalendarDay[]>([]);
    const [swapWindowLoading, setSwapWindowLoading] = useState(false);
    const [swapWindowError, setSwapWindowError] = useState<string | null>(null);
    const [shiftPresets, setShiftPresets] = useState<ShiftPreset[]>([]);
    const [selectedNewShift, setSelectedNewShift] = useState<ShiftPreset | null>(null);
    const [cancellingRequestId, setCancellingRequestId] = useState<string | null>(null);
    const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
    const [interchangeMode, setInterchangeMode] = useState<'shift_type' | 'swap_date' | 'peer'>('shift_type');
    const [interchangeNote, setInterchangeNote] = useState('');
    const [sendingRequest, setSendingRequest] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);
    const [colleagues, setColleagues] = useState<ColleagueOption[]>([]);
    const [colleaguesLoading, setColleaguesLoading] = useState(false);
    const [colleaguesError, setColleaguesError] = useState<string | null>(null);
    const [selectedColleague, setSelectedColleague] = useState<ColleagueOption | null>(null);

    const [locationPolicy, setLocationPolicy] = useState<{ maxAccuracyMeters: number; maxLocationAgeSeconds: number } | undefined>();
    const [smartQrEnabled, setSmartQrEnabled] = useState(false);
    const [attendanceRecord, setAttendanceRecord] = useState<AttendanceRecord | null>(null);
    const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatus>('checking');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [attendanceMessage, setAttendanceMessage] = useState('');
    const [attendanceError, setAttendanceError] = useState<string | null>(null);
    const attendanceOperationRef = useRef(false);
    const attendanceVersionRef = useRef(0);
    const attendanceAbortRef = useRef<AbortController | null>(null);

    const currentMonth = viewDate.getUTCMonth();
    const currentYear = viewDate.getUTCFullYear();
    const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    const showToast = (msg: string, type: 'error' | 'success' = 'error') => {
        setToast({ msg, type });
        nativeFeedback(type);
        setTimeout(() => setToast(current => current?.msg === msg ? null : current), type === 'error' ? 8000 : 3000);
    };

    const reportAttendanceError = (message: string) => {
        setAttendanceError(message);
        nativeFeedback('error');
    };

    const fetchEverything = useCallback(async () => {
        const version = ++calendarVersionRef.current;
        const range = calendarRange(currentYear, currentMonth);
        setCalendarLoading(true);
        setCalendarError(null);
        try {
            const [shiftsRes, leavesRes, presetsRes, requestsRes] = await Promise.all([
                supabase.from('shifts').select('*').eq('employee_id', userId).gte('start_time', `${range.start}T00:00:00Z`).lt('start_time', `${range.end}T00:00:00Z`),
                supabase.from('leave_requests').select('*').eq('employee_id', userId).eq('status', 'approved').lte('start_date', addScheduleDays(range.end, -1)).gte('end_date', range.start),
                supabase.from('shift_presets').select('*'),
                supabase.from('swap_requests').select('*').eq('requestor_id', userId).eq('status', 'pending').order('created_at', { ascending: false }),
            ]);
            if (version !== calendarVersionRef.current) return;
            setRequestsReady(!requestsRes.error);
            setRequestsError(requestsRes.error ? 'Could not check your pending requests. Refresh attendance before requesting re-entry.' : null);
            if (!requestsRes.error) setPendingRequests(requestsRes.data || []);
            if (shiftsRes.error || leavesRes.error || presetsRes.error || requestsRes.error) {
                setCalendarError('Schedule could not be loaded. Check your connection and retry.');
                return;
            }
            setShiftPresets(presetsRes.data || []);
            setSchedule(range.dates.map(date => calendarDay(date, shiftsRes.data || [], leavesRes.data || [], requestsRes.data || [])));
        } catch {
            if (version === calendarVersionRef.current) {
                setCalendarError('Schedule could not be loaded. Check your connection and retry.');
                setRequestsReady(false);
                setRequestsError('Could not check your pending requests. Refresh attendance before requesting re-entry.');
            }
        } finally {
            if (version === calendarVersionRef.current) setCalendarLoading(false);
        }
    }, [userId, currentMonth, currentYear, supabase]);

    // This query is deliberately independent of the date shown in the calendar.
    const fetchToday = useCallback(async () => {
        const version = ++todayVersionRef.current;
        const tomorrow = addScheduleDays(todayStr, 1);
        const yesterday = addScheduleDays(todayStr, -1);
        setTodayLoading(true);
        setTodayError(null);
        try {
            const [shiftsRes, leavesRes, upcomingRes] = await Promise.all([
                supabase.from('shifts').select('*').eq('employee_id', userId).gte('start_time', `${yesterday}T00:00:00Z`).lt('start_time', `${tomorrow}T00:00:00Z`),
                supabase.from('leave_requests').select('*').eq('employee_id', userId).eq('status', 'approved').lte('start_date', todayStr).gte('end_date', yesterday),
                supabase.from('shifts').select('*').eq('employee_id', userId).gte('start_time', `${tomorrow}T00:00:00Z`).order('start_time').limit(1),
            ]);
            if (version !== todayVersionRef.current) return;
            const todayShifts = (shiftsRes.data || []).filter(shift => shift.start_time.slice(0, 10) === todayStr);
            const overnight = (shiftsRes.data || []).filter(shift => shift.start_time.slice(0, 10) !== todayStr && shiftCoversInstant(shift));
            const eligible = todayShifts.length ? todayShifts : overnight;
            if (shiftsRes.error || leavesRes.error || eligible.length > 1) throw new Error('Schedule unavailable');
            setTodaySchedule(calendarDay(eligible[0]?.start_time.slice(0, 10) || todayStr, eligible, leavesRes.data || []));
            const upcoming = upcomingRes.data?.[0];
            setNextShift(upcoming ? calendarDay(upcoming.start_time.slice(0, 10), [upcoming], []) : null);
        } catch {
            if (version === todayVersionRef.current) setTodayError('Today’s shift could not be loaded. Check your connection and refresh attendance.');
        } finally {
            if (version === todayVersionRef.current) setTodayLoading(false);
        }
    }, [userId, todayStr, supabase]);

    const init = useCallback(async () => {
        if (attendanceOperationRef.current) return;
        const version = ++attendanceVersionRef.current;
        const expectedDay = todayStr;
        try {
            const [profileRes, stateResponse] = await Promise.all([
                supabase.from('profiles').select('stores(*)').eq('id', userId).single().overrideTypes<{ stores: Store | null }, { merge: false }>(),
                fetch('/api/attendance/state', { cache: 'no-store' }),
            ]);
            const state = await stateResponse.json() as AttendanceResult;
            if (version !== attendanceVersionRef.current || attendanceOperationRef.current || expectedDay !== getAttendanceDate()) return;
            setStoreInfo(profileRes.data?.stores || null);
            if (!stateResponse.ok || !state.success) throw new Error(state.success ? 'Attendance unavailable' : state.error);
            if (state.state === 'attendance_exception' || state.state === 'pending_review') throw new Error('Your attendance needs administrator review. Existing recorded hours have been kept.');
            const record = state.data;
            if (state.state === 'clocked_in' && !record?.check_in) throw new Error('Attendance unavailable');
            setLocationPolicy(state.policy);
            setSmartQrEnabled(Boolean(state.policy?.smartQrEnabled));
            setAttendanceRecord(record);
            setAttendanceStatus(state.state === 'clocked_in' ? 'active' : state.state === 'completed' ? 'completed' : 'idle');
            setAttendanceError(profileRes.error && state.state === 'not_started' ? 'Store details could not be loaded. Refresh attendance before clocking in.' : null);
        } catch (error: unknown) {
            if (version !== attendanceVersionRef.current || attendanceOperationRef.current) return;
            setAttendanceError(error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError) ? error.message : 'Could not load your attendance. Check your connection and retry.');
            setAttendanceStatus('checking');
        }
    }, [userId, supabase, todayStr]);

    useEffect(() => {
        const updateDate = () => setTodayStr(getAttendanceDate());
        const interval = window.setInterval(updateDate, 60000);
        window.addEventListener('focus', updateDate);
        document.addEventListener('visibilitychange', updateDate);
        return () => {
            window.clearInterval(interval);
            window.removeEventListener('focus', updateDate);
            document.removeEventListener('visibilitychange', updateDate);
        };
    }, []);
    useEffect(() => { void fetchToday(); return () => { todayVersionRef.current += 1; }; }, [fetchToday]);
    useEffect(() => { void fetchEverything(); return () => { calendarVersionRef.current += 1; }; }, [fetchEverything]);
    useEffect(() => {
        const refresh = () => { setTodayStr(getAttendanceDate()); void init(); void fetchEverything(); void fetchToday(); };
        const reconnect = (event: Event) => {
            if ((event as CustomEvent<{ connected: boolean }>).detail?.connected) refresh();
        };
        window.addEventListener('hrm:resume', refresh);
        window.addEventListener('hrm:attendance-updated', refresh);
        window.addEventListener('hrm:connection', reconnect);
        return () => {
            window.removeEventListener('hrm:resume', refresh);
            window.removeEventListener('hrm:attendance-updated', refresh);
            window.removeEventListener('hrm:connection', reconnect);
        };
    }, [init, fetchEverything, fetchToday]);
    useEffect(() => {
        void init();
        return () => {
            attendanceVersionRef.current += 1;
        };
    }, [init]);

    useEffect(() => () => attendanceAbortRef.current?.abort(), []);

    // REAL-TIME LISTENER
    useEffect(() => {
        const channel = supabase.channel(`roster_sync_${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts', filter: `employee_id=eq.${userId}` }, () => { void fetchEverything(); void fetchToday(); })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance', filter: `employee_id=eq.${userId}` }, () => { void init(); })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'swap_requests', filter: `requestor_id=eq.${userId}` }, async (payload) => {
                await Promise.all([fetchEverything(), fetchToday()]);
                if (payload.eventType === 'UPDATE' && payload.new.status === 'approved' && payload.new.message?.includes('OVERRIDE REQUEST')) {
                    init();
                }
            })
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [userId, supabase, fetchEverything, fetchToday, init]);

    const handleClockIn = async () => {
        if (attendanceOperationRef.current || attendanceStatus !== 'idle') return;
        setAttendanceError(null);

        if (todayLoading || todayError || !todaySchedule || !todaySchedule.active || todaySchedule.isLeave) {
            reportAttendanceError('No scheduled shift found for today.');
            return;
        }
        if (storeInfo?.lat == null || storeInfo?.lng == null) {
            reportAttendanceError('Store location is missing. Ask your manager to update it.');
            return;
        }

        if (!navigator.onLine) {
            reportAttendanceError('You are offline. Connect to the internet, then swipe again.');
            return;
        }
        attendanceOperationRef.current = true;
        attendanceVersionRef.current += 1;
        const controller = new AbortController();
        attendanceAbortRef.current = controller;
        setIsSubmitting(true);
        setAttendanceMessage('Finding your location…');

        try {
            const pos = await getClockInLocation(
                { lat: storeInfo.lat, lng: storeInfo.lng, radius_meters: storeInfo.radius_meters },
                () => setAttendanceMessage('Refining your location…'),
                controller.signal,
                locationPolicy,
            );

            const dist = calculateDistance(pos.coords.latitude, pos.coords.longitude, storeInfo.lat, storeInfo.lng);
            const radius = storeInfo.radius_meters || 100;
            if (dist > radius) {
                reportAttendanceError(`You are ${Math.round(dist)}m from the store. Move within ${radius}m, then swipe again.`);
                return;
            }

            setAttendanceMessage('Saving clock-in…');
            const response = await fetch('/api/attendance/clock-in', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                    userId,
                    storeId: storeInfo.id,
                    shiftId: todaySchedule.id || null,
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    accuracy: pos.coords.accuracy,
                    capturedAt: new Date(pos.timestamp).toISOString(),
                    operationId: crypto.randomUUID()
                })
            });

            const result = await response.json();

            if (response.ok && result.success) {
                if (typeof result.data?.check_in !== 'string') throw new Error('Could not confirm your clock-in. Refresh your attendance before retrying.');
                setAttendanceRecord(result.data);
                setAttendanceStatus('active');
                showToast("Clocked in", "success");
            } else {
                reportAttendanceError(result.error || 'Clock-in failed. Please swipe again.');
            }
        } catch (error: unknown) {
            if (controller.signal.aborted) return;
            reportAttendanceError(error instanceof Error && !(error instanceof TypeError)
                ? error.message : 'Could not confirm clock-in. Check your connection and refresh attendance before retrying.');
        } finally {
            attendanceOperationRef.current = false;
            setIsSubmitting(false);
            setAttendanceMessage('');
        }
    };

    const handleClockOut = async () => {
        if (attendanceOperationRef.current || attendanceStatus !== 'active') return;
        setAttendanceError(null);
        if (!navigator.onLine) {
            reportAttendanceError('You are offline. Connect to the internet, then swipe again.');
            return;
        }
        attendanceOperationRef.current = true;
        attendanceVersionRef.current += 1;
        const controller = new AbortController();
        attendanceAbortRef.current = controller;
        setIsSubmitting(true);
        setAttendanceMessage('Saving clock-out…');
        let saved = false;
        try {
            const response = await fetch('/api/attendance/clock-out', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({ userId, attendanceId: attendanceRecord?.id, expectedVersion: attendanceRecord?.version, operationId: crypto.randomUUID() })
            });

            const result = await response.json();

            if (response.ok && result.success) {
                saved = true;
                setAttendanceStatus('completed');
                showToast("Clocked out", "success");
                void fetchEverything();
            } else {
                reportAttendanceError(result.error || 'Clock-out failed. Please swipe again.');
            }
        } catch {
            if (controller.signal.aborted) return;
            reportAttendanceError('Could not confirm clock-out. Check your connection and refresh attendance before retrying.');
        } finally {
            attendanceOperationRef.current = false;
            setIsSubmitting(false);
            setAttendanceMessage('');
            if (saved) void init();
        }
    };

    const reEntryPending = pendingRequests.some(request => request.message?.startsWith('OVERRIDE REQUEST') &&
        Boolean(attendanceRecord && (request.shift_id === attendanceRecord.shift_id || request.message.includes(getAttendanceDate(new Date(attendanceRecord.check_in))))));
    const attendanceShiftId = attendanceRecord?.shift_id || (attendanceRecord && todaySchedule?.fullDate === getAttendanceDate(new Date(attendanceRecord.check_in)) ? todaySchedule.id : null);

    const handleRequestReEntry = async () => {
        if (reEntryRef.current || reEntryPending || !requestsReady || attendanceStatus !== 'completed' || !attendanceRecord || !attendanceShiftId) return;
        reEntryRef.current = true;
        setReEntryBusy(true);
        try {
            const { data, error } = await supabase.from('swap_requests').insert([{
                requestor_id: userId, receiver_id: userId, shift_id: attendanceShiftId,
                message: `OVERRIDE REQUEST: Accidental check-out on ${getAttendanceDate(new Date(attendanceRecord.check_in))}`, status: 'pending',
            }]).select('*').single();
            if (error) throw error;
            if (data) setPendingRequests(current => [data, ...current]);
            showToast('Re-entry request sent', 'success');
            await fetchEverything();
        } catch {
            showToast('Could not send your re-entry request. Please try again.');
        } finally {
            reEntryRef.current = false;
            setReEntryBusy(false);
        }
    };

    const loadColleagues = useCallback(async (date: string) => {
        setColleaguesLoading(true);
        setColleaguesError(null);
        try {
            const response = await fetch(`/api/requests/swap/colleagues?date=${encodeURIComponent(date)}`, { cache: 'no-store' });
            const result = await response.json().catch(() => null) as { colleagues?: ColleagueOption[]; error?: string } | null;
            if (!response.ok || !result?.colleagues) {
                throw new Error(result?.error || 'Could not load colleagues.');
            }
            setColleagues(result.colleagues);
        } catch (error: unknown) {
            setColleagues([]);
            setColleaguesError(error instanceof Error ? error.message : 'Could not load colleagues.');
        } finally {
            setColleaguesLoading(false);
        }
    }, []);

    const loadSwapWindow = useCallback(async () => {
        setSwapWindowLoading(true);
        setSwapWindowError(null);
        const start = todayStr;
        const daysCount = 45;
        const end = addScheduleDays(todayStr, daysCount);
        const dates = Array.from({ length: daysCount }, (_, idx) => addScheduleDays(start, idx));
        try {
            const [shiftsRes, leavesRes, requestsRes] = await Promise.all([
                supabase.from('shifts').select('*').eq('employee_id', userId).gte('start_time', `${start}T00:00:00Z`).lt('start_time', `${end}T00:00:00Z`),
                supabase.from('leave_requests').select('*').eq('employee_id', userId).eq('status', 'approved').lte('start_date', addScheduleDays(end, -1)).gte('end_date', start),
                supabase.from('swap_requests').select('*').eq('requestor_id', userId).eq('status', 'pending'),
            ]);
            if (shiftsRes.error || leavesRes.error || requestsRes.error) {
                setSwapWindowError('Could not load upcoming dates. Check your connection and retry.');
            } else {
                setSwapWindowDays(dates.map(date => calendarDay(date, shiftsRes.data || [], leavesRes.data || [], requestsRes.data || [])));
            }
        } catch {
            setSwapWindowError('Could not load upcoming dates. Check your connection and retry.');
        } finally {
            setSwapWindowLoading(false);
        }
    }, [supabase, todayStr, userId]);

    useEffect(() => {
        if (isInterchangeModalOpen && interchangeMode === 'peer' && sourceDay?.fullDate) {
            void loadColleagues(sourceDay.fullDate);
        }
        if (isInterchangeModalOpen && interchangeMode === 'swap_date') {
            void loadSwapWindow();
        }
    }, [isInterchangeModalOpen, interchangeMode, sourceDay?.fullDate, loadColleagues, loadSwapWindow]);

    const handleInterchangeRequest = async () => {
        if (sendingRequest) return;
        setModalError(null);
        const fail = (message: string) => {
            setModalError(message);
            nativeFeedback('error');
        };
        if (isDayLocked(sourceDay) || (interchangeMode === 'swap_date' && isDayLocked(targetDay))) {
            fail(SHIFT_LOCK_MESSAGE);
            return;
        }
        let message = "";
        let shiftIdToUpdate: string | null = null;
        let receiverId: string | undefined;

        if (interchangeMode === 'shift_type' && sourceDay?.active && selectedNewShift) {
            message = `Shift Change: Move from ${sourceDay.label} to ${selectedNewShift.label} for ${sourceDay.fullDate}`;
            shiftIdToUpdate = sourceDay.id || null;
        } else if (interchangeMode === 'swap_date' && sourceDay && targetDay) {
            if (sourceDay.active && !targetDay.active) {
                message = `Request day off on ${sourceDay.fullDate} (working day) and instead work on my off day ${targetDay.fullDate}.`;
                shiftIdToUpdate = sourceDay.id || null;
            } else if (!sourceDay.active && targetDay.active) {
                message = `Request to work on my off day ${sourceDay.fullDate} and take ${targetDay.fullDate} off instead.`;
                shiftIdToUpdate = targetDay.id || null;
            } else if (sourceDay.active && targetDay.active) {
                message = `Swap my shift on ${sourceDay.fullDate} with shift on ${targetDay.fullDate}.`;
                shiftIdToUpdate = sourceDay.id || null;
            } else {
                fail("Invalid swap: both days are off.");
                return;
            }
        } else if (interchangeMode === 'peer' && sourceDay?.active && selectedColleague) {
            if (selectedColleague.locked) {
                fail(SHIFT_LOCK_MESSAGE);
                return;
            }
            const colleagueName = selectedColleague.full_name || 'colleague';
            message = selectedColleague.has_shift
                ? `Peer swap with ${colleagueName} on ${sourceDay.fullDate} (${sourceDay.label || 'Shift'} ↔ ${selectedColleague.shift_label || 'Shift'}).`
                : `Peer swap: transfer my ${sourceDay.label || 'shift'} on ${sourceDay.fullDate} to ${colleagueName}.`;
            shiftIdToUpdate = sourceDay.id || null;
            receiverId = selectedColleague.id;
        } else {
            fail("Please complete the selection.");
            return;
        }

        if (!shiftIdToUpdate) {
            fail("No shift found to link this request.");
            return;
        }

        setSendingRequest(true);
        try {
            const response = await fetch('/api/requests/swap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId,
                    shiftId: shiftIdToUpdate,
                    message,
                    note: interchangeNote.trim() || null,
                    receiverId,
                })
            });

            const result = await response.json().catch(() => null);

            if (response.ok && result?.success) {
                showToast("Request sent for review", "success");
                setIsInterchangeModalOpen(false);
                setTargetDay(null);
                setSelectedNewShift(null);
                setSelectedColleague(null);
                setInterchangeNote('');
                setModalError(null);
                fetchEverything();
            } else {
                fail(result?.error || "Could not submit your request. Please try again.");
            }
        } catch {
            fail("Network error. Check your connection and try again.");
        } finally {
            setSendingRequest(false);
        }
    };

    const handleCancelRequest = async (requestId: string) => {
        if (cancellingRequestId) return;
        setCancellingRequestId(requestId);
        const { data, error } = await supabase.from('swap_requests').update({ status: 'cancelled' }).eq('id', requestId).eq('status', 'pending').select('id');
        if (!error && data?.length) {
            showToast("Request cancelled", "success");
            fetchEverything();
        } else {
            showToast("Failed to cancel.");
        }
        setCancellingRequestId(null);
    };

    const getTheme = (d: CalendarDay) => {
        if (!d.day) return { bg: 'bg-transparent', text: 'text-transparent' };
        if (d.isLeave) return { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Leave', dot: 'bg-amber-400' };
        if (!d.active) return { bg: 'bg-rose-50/50', text: 'text-rose-400', label: 'Off', dot: 'bg-rose-400' };
        const label = d.label?.toLowerCase() || '';
        if (label.includes('sale')) return { bg: 'bg-fuchsia-50', text: 'text-fuchsia-700', label: d.label, dot: 'bg-fuchsia-400' };
        if (label.includes('day')) return { bg: 'bg-orange-50', text: 'text-orange-700', label: d.label, dot: 'bg-orange-400' };
        if (label.includes('morning')) return { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Morning', dot: 'bg-emerald-500' };
        if (label.includes('evening')) return { bg: 'bg-blue-50', text: 'text-blue-700', label: 'Evening', dot: 'bg-blue-500' };
        return { bg: 'bg-slate-50', text: 'text-slate-700', label: d.label || 'Regular', dot: 'bg-slate-400' };
    };

    const getScheduleKind = (d: CalendarDay | null | undefined): { kind: 'morning' | 'evening' | 'day' | 'sale' | 'work' | 'off' | 'leave'; code: string; name: string } => {
        if (!d) return { kind: 'off', code: '', name: 'Loading' };
        if (d.isLeave) return { kind: 'leave', code: 'LV', name: 'Leave' };
        if (!d.active) return { kind: 'off', code: 'OFF', name: 'Off' };
        const label = (d.label || '').toLowerCase();
        if (label.includes('morning')) return { kind: 'morning', code: 'AM', name: 'Morning' };
        if (label.includes('evening')) return { kind: 'evening', code: 'PM', name: 'Evening' };
        if (label.includes('sale')) return { kind: 'sale', code: 'SL', name: d.label || 'Sale' };
        if (label.includes('day') || label.includes('full')) return { kind: 'day', code: 'DAY', name: d.label || 'Day' };
        return { kind: 'work', code: 'WRK', name: d.label || 'Working' };
    };

    const activeDayData = schedule.find(day => day.fullDate === selectedDate);
    const visibleDates = monthExpanded ? schedule.map(day => day.fullDate) : weekDates(selectedDate);
    const visibleSummary = visibleDates.reduce(
        (acc, date) => {
            const day = schedule.find(value => value.fullDate === date);
            if (!day) return acc;
            const info = getScheduleKind(day);
            acc[info.kind] = (acc[info.kind] || 0) + 1;
            if (day.request) acc.pending += 1;
            return acc;
        },
        { morning: 0, evening: 0, day: 0, sale: 0, work: 0, off: 0, leave: 0, pending: 0 }
    );
    const summaryParts = [
        visibleSummary.morning > 0 ? `${visibleSummary.morning} Morning` : null,
        visibleSummary.evening > 0 ? `${visibleSummary.evening} Evening` : null,
        visibleSummary.day > 0 ? `${visibleSummary.day} Day` : null,
        visibleSummary.sale > 0 ? `${visibleSummary.sale} Sale` : null,
        visibleSummary.work > 0 ? `${visibleSummary.work} Work` : null,
        visibleSummary.off > 0 ? `${visibleSummary.off} Off` : null,
        visibleSummary.leave > 0 ? `${visibleSummary.leave} Leave` : null,
    ].filter(Boolean) as string[];
    const activeDayKind = getScheduleKind(activeDayData);
    const isDayLocked = (day: CalendarDay | null | undefined) => Boolean(day && (
        day.locked || schedule.find(current => current.fullDate === day.fullDate)?.locked ||
        ((attendanceStatus === 'active' || attendanceStatus === 'completed') && attendanceRecord &&
            (day.id === attendanceRecord.shift_id || day.fullDate === getAttendanceDate(new Date(attendanceRecord.check_in))))
    ));
    const selectDate = (date: string) => {
        setSelectedDate(date);
        setViewDate(new Date(`${date}T12:00:00Z`));
    };
    const navigateSchedule = (direction: number) => {
        if (!monthExpanded) return selectDate(addScheduleDays(selectedDate, direction * 7));
        selectDate(new Date(Date.UTC(currentYear, currentMonth + direction, 1, 12)).toISOString().slice(0, 10));
    };
    const retryAttendance = () => {
        if (attendanceOperationRef.current) return;
        void init();
        void fetchToday();
        if (requestsError) void fetchEverything();
    };

    return (
        <div className="employee-home">
            {toast && <div role="status" aria-live="polite" className={`employee-toast flex items-center gap-3 ${toast.type === 'error' ? 'text-rose-600' : 'text-emerald-600'}`}>
                {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                <span>{toast.msg}</span>
            </div>}
            <header className="employee-home-greeting">
                <h1>Hello, {firstName}</h1>
                <p>{scheduleDateLabel(todayStr)}</p>
            </header>
            <div className="employee-home-grid">
                <div className="employee-home-primary">
                    <EmployeeAttendanceCard today={todayStr} day={todaySchedule} nextShift={nextShift}
                        smartQrEnabled={smartQrEnabled}
                        scheduleLoading={todayLoading} scheduleError={todayError} status={attendanceStatus} record={attendanceRecord}
                        storeName={storeInfo?.name || null} busy={isSubmitting} busyLabel={attendanceMessage} error={attendanceError || (attendanceStatus === 'completed' ? requestsError : null)}
                        reEntryPending={reEntryPending} reEntryBusy={reEntryBusy} reEntryLoading={!requestsReady && !requestsError}
                        reEntryUnavailable={requestsError ? 'Re-entry is unavailable until pending requests can be checked.' : !attendanceShiftId && !todayLoading ? 'Ask your manager to review this attendance record if you need to clock in again.' : null}
                        onClockIn={handleClockIn} onClockOut={handleClockOut} onReEntry={handleRequestReEntry} onRetry={retryAttendance} />
                    <EmployeeStoreOpsNav variant="home" />
                </div>
                <section className="employee-home-schedule" aria-labelledby="employee-schedule-title" aria-busy={calendarLoading}>
                    <div className="employee-schedule-heading">
                        <h2 id="employee-schedule-title">My schedule</h2>
                        <button type="button" className="employee-schedule-toggle" onClick={() => setMonthExpanded(value => !value)} aria-expanded={monthExpanded} aria-controls="employee-schedule-dates">
                            {monthExpanded ? 'Show week' : 'Full month'}<ChevronDown size={15} className={monthExpanded ? 'employee-chevron-open' : ''} aria-hidden="true" />
                        </button>
                    </div>
                    <div className="employee-schedule-navigation">
                        <button type="button" aria-label={`Previous ${monthExpanded ? 'month' : 'week'}`} onClick={() => navigateSchedule(-1)} className="employee-icon-button"><ChevronLeft size={18} /></button>
                        <p>{scheduleDateLabel(selectedDate, { month: 'long', year: 'numeric' })}</p>
                        <button type="button" aria-label={`Next ${monthExpanded ? 'month' : 'week'}`} onClick={() => navigateSchedule(1)} className="employee-icon-button"><ChevronRight size={18} /></button>
                    </div>
                    {calendarError ? <div role="alert" className="employee-schedule-error"><p>{calendarError}</p><button type="button" onClick={() => void fetchEverything()}>Retry schedule</button></div> : (
                        <div id="employee-schedule-dates" className={`employee-home-dates ${monthExpanded ? 'is-month' : 'is-week'}`}>
                            {monthExpanded && weekDays.map(day => <span className="employee-weekday" key={day}>{day.slice(0, 2)}</span>)}
                            {visibleDates.map((date, index) => {
                                const day = schedule.find(value => value.fullDate === date);
                                const unavailable = calendarLoading || !day;
                                const info = getScheduleKind(day);
                                return <button type="button" key={date} disabled={unavailable} onClick={() => selectDate(date)}
                                    className={`employee-home-date ${unavailable ? 'is-loading' : `is-${info.kind}`} ${new Date(`${date}T12:00Z`).getUTCMonth() !== currentMonth ? 'is-adjacent' : ''}`}
                                    aria-label={`${scheduleDateLabel(date)}, ${unavailable ? 'Loading' : day?.isLeave ? 'Leave' : day?.active ? day.label || 'Working day' : 'Day off'}${day?.request ? ', change requested' : ''}`}
                                    aria-pressed={date === selectedDate} aria-current={date === todayStr ? 'date' : undefined}>
                                    {!unavailable && day?.request && <span className="employee-date-pending" aria-hidden="true" />}
                                    {!monthExpanded && <span className="employee-date-weekday">{weekDays[index].slice(0, 3)}</span>}
                                    <span>{Number(date.slice(8, 10))}</span>
                                    {!monthExpanded ? (
                                        <span className={`employee-date-code is-${unavailable ? 'loading' : info.kind}`} aria-hidden="true">
                                            {unavailable ? '·' : info.code}
                                        </span>
                                    ) : (
                                        <i aria-hidden="true" />
                                    )}
                                </button>;
                            })}
                        </div>
                    )}
                    <div className="employee-home-legend" aria-label="Schedule legend">
                        <span><i className="is-morning" />Morning</span>
                        <span><i className="is-evening" />Evening</span>
                        {visibleSummary.day > 0 && <span><i className="is-day" />Day</span>}
                        {visibleSummary.sale > 0 && <span><i className="is-sale" />Sale</span>}
                        <span><i className="is-off" />Off</span>
                        <span><i className="is-leave" />Leave</span>
                        {visibleSummary.pending > 0 && <span><i className="is-pending" />Pending</span>}
                    </div>
                    {!calendarError && !calendarLoading && summaryParts.length > 0 && (
                        <p className="employee-schedule-summary">
                            {monthExpanded ? 'This month:' : 'This week:'} {summaryParts.join(' · ')}
                        </p>
                    )}
                    {!calendarError && !calendarLoading && activeDayData && <div className="employee-selected-shift">
                        <div className="employee-selected-heading"><h3>{scheduleDateLabel(selectedDate)}</h3>{selectedDate !== todayStr && <button type="button" onClick={() => selectDate(todayStr)}>Today</button>}</div>
                        <div className="employee-selected-meta">
                            <span className={`employee-shift-badge is-${activeDayKind.kind}`}>
                                {activeDayData.isLeave ? 'Approved leave' : activeDayData.active ? activeDayData.label || 'Working day' : 'Day off'}
                            </span>
                            {activeDayData.active && !activeDayData.isLeave && (
                                <span className="employee-selected-time">{activeDayData.start?.time} {activeDayData.start?.period} – {activeDayData.end?.time} {activeDayData.end?.period}</span>
                            )}
                        </div>
                        {activeDayData.request ? (
                            <div className="employee-pending-request">
                                <p>Change requested · awaiting approval</p>
                                <p>{activeDayData.request.message}</p>
                                {confirmCancelId === activeDayData.request.id ? (
                                    <div className="mt-2 flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={cancellingRequestId === activeDayData.request.id}
                                            onClick={() => {
                                                if (activeDayData.request) void handleCancelRequest(activeDayData.request.id);
                                                setConfirmCancelId(null);
                                            }}
                                            className="rounded-lg px-2.5 py-1 text-xs font-medium"
                                            style={{
                                                background: 'color-mix(in srgb, var(--store-negative) 14%, transparent)',
                                                color: 'var(--store-negative)',
                                            }}
                                        >
                                            <XCircle size={14} aria-hidden="true" />
                                            {cancellingRequestId === activeDayData.request.id ? 'Cancelling…' : 'Confirm cancel'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmCancelId(null)}
                                            className="rounded-lg px-2 py-1 text-xs font-medium"
                                            style={{ color: 'var(--store-muted)' }}
                                        >
                                            Keep
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        disabled={Boolean(cancellingRequestId)}
                                        onClick={() => setConfirmCancelId(activeDayData.request!.id)}
                                    >
                                        <XCircle size={15} aria-hidden="true" />
                                        Cancel request
                                    </button>
                                )}
                            </div>
                        )
                        : isDayLocked(activeDayData) ? <p className="employee-shift-locked"><LockKeyhole size={13} aria-hidden="true" />Attendance started · shift changes locked</p>
                        : activeDayData.fullDate >= todayStr && !activeDayData.isLeave && (
                            <button
                                type="button"
                                className="employee-request-change"
                                onClick={() => {
                                    setSourceDay(activeDayData);
                                    setTargetDay(null);
                                    setDateSwapFilter('all');
                                    setSelectedNewShift(null);
                                    setSelectedColleague(null);
                                    setInterchangeNote('');
                                    setModalError(null);
                                    setInterchangeMode(activeDayData.active ? 'shift_type' : 'swap_date');
                                    setIsInterchangeModalOpen(true);
                                }}
                            >
                                <span className="employee-request-change-main">
                                    <span className="employee-request-change-icon" aria-hidden="true">
                                        {activeDayData.active ? <RefreshCcw size={15} /> : <ArrowLeftRight size={15} />}
                                    </span>
                                    <span className="employee-request-change-text">
                                        <span>{activeDayData.active ? 'Request a change' : 'Swap this day off'}</span>
                                        <small>
                                            {activeDayData.active
                                                ? 'Shift, date swap, or colleague'
                                                : 'Work this day & move off to another date'}
                                        </small>
                                    </span>
                                </span>
                                <ChevronRight size={16} className="employee-request-change-chevron" aria-hidden="true" />
                            </button>
                        )}
                    </div>}
                </section>
            </div>

            <>
                {sourceDay && (
                    <WorkspaceDialog open={isInterchangeModalOpen} onClose={() => { setIsInterchangeModalOpen(false); setModalError(null); }} labelledBy="shift-change-title">
                            <div className="space-y-4">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <h3 id="shift-change-title" className="text-xl font-medium" style={{ color: 'var(--store-ink)' }}>
                                            {sourceDay.active ? 'Request a change' : 'Swap this day off'}
                                        </h3>
                                        <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                            Manager / admin approval required
                                        </p>
                                    </div>
                                    <button type="button" onClick={() => { setIsInterchangeModalOpen(false); setModalError(null); }} aria-label="Close shift change" className="employee-icon-button">
                                        <X size={20} />
                                    </button>
                                </div>

                                <div
                                    className="rounded-xl border px-3.5 py-3"
                                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                                >
                                    <p className="mb-1 text-[11px] font-medium" style={{ color: 'var(--store-muted)' }}>Current</p>
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>{scheduleDateLabel(sourceDay.fullDate)}</p>
                                            <p className="text-xs" style={{ color: 'var(--store-secondary)' }}>
                                                {getTheme(sourceDay).label}
                                                {sourceDay.active && sourceDay.start ? ` · ${sourceDay.start.time} ${sourceDay.start.period}` : ''}
                                            </p>
                                        </div>
                                        <span className={`employee-date-code is-${getScheduleKind(sourceDay).kind}`}>
                                            {getScheduleKind(sourceDay).code}
                                        </span>
                                    </div>
                                </div>

                                {sourceDay.active && (
                                    <div
                                        className="flex gap-1 rounded-xl border p-1"
                                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                                    >
                                        {([
                                            { id: 'shift_type' as const, label: 'Shift', Icon: RefreshCcw },
                                            { id: 'swap_date' as const, label: 'Date', Icon: ArrowLeftRight },
                                            { id: 'peer' as const, label: 'Colleague', Icon: Users },
                                        ]).map(({ id, label, Icon }) => {
                                            const active = interchangeMode === id;
                                            return (
                                                <button
                                                    key={id}
                                                    type="button"
                                                    onClick={() => {
                                                        setInterchangeMode(id);
                                                        setModalError(null);
                                                        if (id !== 'swap_date') setTargetDay(null);
                                                        if (id !== 'shift_type') setSelectedNewShift(null);
                                                        if (id !== 'peer') setSelectedColleague(null);
                                                    }}
                                                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-medium transition-colors"
                                                    style={
                                                        active
                                                            ? { background: 'var(--store-ink)', color: 'var(--store-surface)' }
                                                            : { color: 'var(--store-secondary)' }
                                                    }
                                                >
                                                    <Icon size={12} aria-hidden="true" />
                                                    <span>{label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {interchangeMode === 'shift_type' && sourceDay.active && (
                                    <div className="space-y-3">
                                        <p className="text-center text-xs font-medium" style={{ color: 'var(--store-muted)' }}>
                                            Select new shift type
                                        </p>
                                        <div className="flex flex-wrap justify-center gap-2">
                                            {shiftPresets.filter(p => p.label !== sourceDay.label).map(preset => {
                                                const active = selectedNewShift?.id === preset.id;
                                                return (
                                                    <button
                                                        key={preset.id}
                                                        type="button"
                                                        onClick={() => { setSelectedNewShift(preset); setModalError(null); }}
                                                        className="rounded-xl border px-4 py-3 text-xs font-medium transition-colors"
                                                        style={
                                                            active
                                                                ? { borderColor: 'var(--store-ink)', background: 'var(--store-ink)', color: 'var(--store-surface)' }
                                                                : { borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }
                                                        }
                                                    >
                                                        {preset.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {selectedNewShift && (
                                            <div
                                                className="rounded-xl border px-3.5 py-2.5 text-xs"
                                                style={{
                                                    borderColor: 'color-mix(in srgb, var(--store-accent) 30%, var(--store-border))',
                                                    background: 'var(--store-accent-soft)',
                                                    color: 'var(--store-accent-ink)',
                                                }}
                                            >
                                                Change to <strong>{selectedNewShift.label}</strong> on {scheduleDateLabel(sourceDay.fullDate)}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {interchangeMode === 'swap_date' && (() => {
                                    const pool = swapWindowDays.length > 0 ? swapWindowDays : schedule;
                                    const eligibleDates = pool.filter(d => {
                                        if (!d.day || d.fullDate < todayStr || isDayLocked(d)) return false;
                                        if (d.fullDate === sourceDay.fullDate || d.isLeave || d.request) return false;
                                        if (!sourceDay.active) return d.active;
                                        if (dateSwapFilter === 'off') return !d.active;
                                        if (dateSwapFilter === 'work') return d.active;
                                        return true;
                                    });
                                    const sourceKind = getScheduleKind(sourceDay);
                                    const targetKind = getScheduleKind(targetDay);

                                    return (
                                        <div className="space-y-3">
                                            {sourceDay.active ? (
                                                <div className="flex items-center justify-center gap-1.5">
                                                    {([
                                                        ['all', 'All'],
                                                        ['off', 'Off days'],
                                                        ['work', 'Working days'],
                                                    ] as const).map(([key, label]) => {
                                                        const active = dateSwapFilter === key;
                                                        return (
                                                            <button
                                                                key={key}
                                                                type="button"
                                                                aria-pressed={active}
                                                                onClick={() => setDateSwapFilter(key)}
                                                                className="rounded-full border px-3 py-1 text-[11px] font-medium transition-colors"
                                                                style={
                                                                    active
                                                                        ? { borderColor: 'var(--store-ink)', background: 'var(--store-ink)', color: 'var(--store-surface)' }
                                                                        : { borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-secondary)' }
                                                                }
                                                            >
                                                                {label}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-center text-xs font-medium" style={{ color: 'var(--store-muted)' }}>
                                                    Choose which working day to take off instead
                                                </p>
                                            )}

                                            {swapWindowError && (
                                                <div
                                                    role="alert"
                                                    className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                                                    style={{
                                                        borderColor: 'color-mix(in srgb, var(--store-negative) 35%, var(--store-border))',
                                                        background: 'color-mix(in srgb, var(--store-negative) 8%, transparent)',
                                                        color: 'var(--store-negative)',
                                                    }}
                                                >
                                                    <span>{swapWindowError}</span>
                                                    <button type="button" onClick={() => void loadSwapWindow()} className="shrink-0 font-medium underline">
                                                        Retry
                                                    </button>
                                                </div>
                                            )}

                                            {swapWindowLoading && swapWindowDays.length === 0 ? (
                                                <div className="flex items-center justify-center gap-2 py-6 text-xs" style={{ color: 'var(--store-muted)' }}>
                                                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                                                    Loading upcoming dates…
                                                </div>
                                            ) : eligibleDates.length === 0 ? (
                                                <p
                                                    className="rounded-xl border p-4 text-center text-xs"
                                                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-muted)' }}
                                                >
                                                    No eligible dates in the next 45 days.
                                                </p>
                                            ) : (
                                                <div className="max-h-48 space-y-1.5 overflow-y-auto p-0.5">
                                                    {eligibleDates.map(d => {
                                                        const info = getScheduleKind(d);
                                                        const selected = targetDay?.fullDate === d.fullDate;
                                                        return (
                                                            <button
                                                                key={d.fullDate}
                                                                type="button"
                                                                onClick={() => { setTargetDay(d); setSelectedNewShift(null); setModalError(null); }}
                                                                className="flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors"
                                                                style={
                                                                    selected
                                                                        ? { borderColor: 'var(--store-ink)', background: 'var(--store-ink)', color: 'var(--store-surface)' }
                                                                        : { borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }
                                                                }
                                                            >
                                                                <span className="text-sm font-medium">{scheduleDateLabel(d.fullDate)}</span>
                                                                <span className="inline-flex items-center gap-1.5 text-xs">
                                                                    {d.active && d.start && (
                                                                        <span style={{ opacity: selected ? 0.8 : 0.7 }}>{d.start.time} {d.start.period}</span>
                                                                    )}
                                                                    <span className={`employee-date-code is-${info.kind}`}>
                                                                        {info.code}
                                                                    </span>
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            <p className="text-center text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                                Past, leave, pending, and locked dates are hidden.
                                            </p>

                                            {targetDay && (
                                                <div
                                                    className="space-y-2 rounded-xl border p-3"
                                                    style={{
                                                        borderColor: 'color-mix(in srgb, var(--store-positive) 30%, var(--store-border))',
                                                        background: 'color-mix(in srgb, var(--store-positive) 8%, transparent)',
                                                    }}
                                                >
                                                    <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--store-positive)' }}>
                                                        After approval
                                                    </p>
                                                    <div className="space-y-1.5 text-xs">
                                                        <div
                                                            className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
                                                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                                                        >
                                                            <span className="font-medium" style={{ color: 'var(--store-ink)' }}>{scheduleDateLabel(sourceDay.fullDate)}</span>
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <span className={`employee-date-code is-${sourceKind.kind}`}>{sourceKind.code}</span>
                                                                <ArrowRight size={12} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                                                                <span className={`employee-date-code is-${targetKind.kind}`}>{targetKind.code}</span>
                                                            </span>
                                                        </div>
                                                        <div
                                                            className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
                                                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                                                        >
                                                            <span className="font-medium" style={{ color: 'var(--store-ink)' }}>{scheduleDateLabel(targetDay.fullDate)}</span>
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <span className={`employee-date-code is-${targetKind.kind}`}>{targetKind.code}</span>
                                                                <ArrowRight size={12} style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                                                                <span className={`employee-date-code is-${sourceKind.kind}`}>{sourceKind.code}</span>
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {interchangeMode === 'peer' && sourceDay.active && (
                                    <div className="space-y-3">
                                        <p className="text-center text-xs font-medium" style={{ color: 'var(--store-muted)' }}>
                                            Select a same-store colleague for {scheduleDateLabel(sourceDay.fullDate)}
                                        </p>
                                        {colleaguesLoading ? (
                                            <div className="flex items-center justify-center gap-2 py-6 text-xs" style={{ color: 'var(--store-muted)' }}>
                                                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                                                Loading colleagues…
                                            </div>
                                        ) : colleaguesError ? (
                                            <div
                                                role="alert"
                                                className="flex items-center justify-between gap-2 rounded-xl border p-3 text-xs"
                                                style={{
                                                    borderColor: 'color-mix(in srgb, var(--store-negative) 35%, var(--store-border))',
                                                    background: 'color-mix(in srgb, var(--store-negative) 8%, transparent)',
                                                    color: 'var(--store-negative)',
                                                }}
                                            >
                                                <span>{colleaguesError}</span>
                                                <button type="button" onClick={() => void loadColleagues(sourceDay.fullDate)} className="shrink-0 font-medium underline">Retry</button>
                                            </div>
                                        ) : colleagues.length === 0 ? (
                                            <p
                                                className="rounded-xl border p-4 text-center text-xs"
                                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-muted)' }}
                                            >
                                                No other colleagues are assigned to your store.
                                            </p>
                                        ) : (
                                            <div className="max-h-44 space-y-1.5 overflow-y-auto p-0.5">
                                                {colleagues.map(colleague => {
                                                    const selected = selectedColleague?.id === colleague.id;
                                                    return (
                                                        <button
                                                            key={colleague.id}
                                                            type="button"
                                                            disabled={colleague.locked}
                                                            onClick={() => { setSelectedColleague(colleague); setModalError(null); }}
                                                            className="flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:opacity-50"
                                                            style={
                                                                selected
                                                                    ? { borderColor: 'var(--store-ink)', background: 'var(--store-ink)', color: 'var(--store-surface)' }
                                                                    : { borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }
                                                            }
                                                        >
                                                            <span className="truncate text-sm font-medium">{colleague.full_name || 'Colleague'}</span>
                                                            <span
                                                                className="shrink-0 text-xs"
                                                                style={{
                                                                    color: selected
                                                                        ? 'inherit'
                                                                        : colleague.locked
                                                                            ? 'var(--store-warning)'
                                                                            : 'var(--store-muted)',
                                                                    opacity: selected ? 0.8 : 1,
                                                                }}
                                                            >
                                                                {colleague.locked ? 'Locked' : colleague.has_shift ? colleague.shift_label || 'Working' : 'Day off'}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        {selectedColleague && (
                                            <div
                                                className="rounded-xl border px-3.5 py-2.5 text-xs"
                                                style={{
                                                    borderColor: 'color-mix(in srgb, var(--store-positive) 30%, var(--store-border))',
                                                    background: 'color-mix(in srgb, var(--store-positive) 8%, transparent)',
                                                    color: 'var(--store-ink)',
                                                }}
                                            >
                                                {selectedColleague.has_shift
                                                    ? <>Swap your <strong>{sourceDay.label || 'shift'}</strong> with <strong>{selectedColleague.full_name || 'colleague'}&apos;s {selectedColleague.shift_label || 'shift'}</strong> on {scheduleDateLabel(sourceDay.fullDate)}.</>
                                                    : <>Transfer your <strong>{sourceDay.label || 'shift'}</strong> on {scheduleDateLabel(sourceDay.fullDate)} to <strong>{selectedColleague.full_name || 'colleague'}</strong> (currently off).</>}
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <label htmlFor="shift-change-reason" className="text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                                        Reason for change (optional)
                                    </label>
                                    <textarea
                                        id="shift-change-reason"
                                        value={interchangeNote}
                                        onChange={e => setInterchangeNote(e.target.value)}
                                        placeholder="E.g., Doctor appointment, family event…"
                                        className="h-20 w-full resize-none rounded-xl border p-3 text-xs font-medium outline-none transition-colors"
                                        style={{
                                            borderColor: 'var(--store-border)',
                                            background: 'var(--store-canvas)',
                                            color: 'var(--store-ink)',
                                        }}
                                    />
                                </div>

                                {(modalError || isDayLocked(sourceDay) || (interchangeMode === 'swap_date' && isDayLocked(targetDay))) && (
                                    <div
                                        role="alert"
                                        className="flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium"
                                        style={{
                                            borderColor: 'color-mix(in srgb, var(--store-negative) 35%, var(--store-border))',
                                            background: 'color-mix(in srgb, var(--store-negative) 10%, transparent)',
                                            color: 'var(--store-negative)',
                                        }}
                                    >
                                        <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                                        <span>{modalError || SHIFT_LOCK_MESSAGE}</span>
                                    </div>
                                )}

                                <button
                                    type="button"
                                    disabled={
                                        sendingRequest ||
                                        isDayLocked(sourceDay) ||
                                        (interchangeMode === 'shift_type' && !selectedNewShift) ||
                                        (interchangeMode === 'swap_date' && (!targetDay || isDayLocked(targetDay))) ||
                                        (interchangeMode === 'peer' && (!selectedColleague || selectedColleague.locked))
                                    }
                                    onClick={() => void handleInterchangeRequest()}
                                    className="w-full rounded-xl py-3.5 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-40"
                                    style={{ background: 'var(--store-ink)', color: 'var(--store-surface)' }}
                                >
                                    {sendingRequest ? 'Sending request…' : 'Send request'}
                                </button>
                            </div>
                    </WorkspaceDialog>
                )}
            </>
        </div>
    );
}
