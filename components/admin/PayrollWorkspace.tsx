'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Banknote,
    Bell,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Copy,
    Download,
    FileText,
    History,
    Layers,
    Loader2,
    Lock,
    Plus,
    RotateCcw,
    Search,
    Share2,
    Trash2,
    Unlock,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    MONTH_RE,
    addMonth,
    formatMonthLabel,
} from '@/lib/admin/consolidated-report';
import {
    PAYMENT_METHOD_LABELS,
    buildPayslipShareText,
    computeAdvanceCarryForward,
    computeEmployeeBaseGross,
    formatHoursDecimal,
    formatInr,
    recordMonthKey,
    type PayType,
    type PaymentMethod,
    type SharedPayrollRecord,
} from '@/lib/admin/payroll';
import { downloadPayslipPdf } from '@/lib/admin/payslip-pdf';
import { downloadCsv } from '@/lib/store-ops/export';
import {
    bulkSettlePayroll,
    deletePayrollEntry,
    recordPayrollEntry,
    setPayrollPeriodLock,
} from '@/app/(dashboard)/admin/payroll/actions';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

export interface PayrollStoreOption {
    id: string;
    name: string | null;
}

export interface PayrollEmployeeRow {
    employeeId: string;
    fullName: string;
    email: string | null;
    storeId: string | null;
    storeName: string | null;
    payType: PayType;
    hourlyRate: number;
    monthlySalary: number | null;
    workedMinutes: number;
    overtimeMinutes: number;
    presentDays: number;
    scheduledDays: number;
    absentDays: number;
    leaveDays: number;
    activeSessionsCount: number;
}

interface AdjustmentState {
    overrideBase: string;
    overtime: string;
    bonus: string;
    deduct: string;
}

interface SettleConfirmTarget {
    row: PayrollEmployeeRow;
    workedHours: number;
    grossPay: number;
    alreadyPaid: number;
    carryForward: number;
    balanceDue: number;
    overtimePay: number;
    bonusPay: number;
    deductions: number;
    finalNet: number;
}

type PayrollTab = 'settlements' | 'history';
type HistoryScope = 'month' | 'all';
type TypeFilter = 'all' | 'salary' | 'advance' | 'bonus';

interface PayrollWorkspaceProps {
    employees: PayrollEmployeeRow[];
    stores: PayrollStoreOption[];
    history: SharedPayrollRecord[];
    selectedMonth: string;
    currentMonth: string;
    periodLocked: boolean;
    periodLockedAt: string | null;
    canLockPeriod: boolean;
    enhancementsReady: boolean;
    loadError: string | null;
}

function parseAmount(value: string): number {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function typeBadgeClass(type: SharedPayrollRecord['type']): string {
    if (type === 'advance') return 'admin-status-warning';
    if (type === 'bonus') return 'admin-status-accent';
    return 'admin-status-positive';
}

function typeLabel(type: SharedPayrollRecord['type']): string {
    if (type === 'advance') return 'Advance';
    if (type === 'bonus') return 'Bonus';
    return 'Salary';
}

export default function PayrollWorkspace({
    employees,
    stores,
    history,
    selectedMonth,
    currentMonth,
    periodLocked,
    periodLockedAt,
    canLockPeriod,
    enhancementsReady,
    loadError,
}: PayrollWorkspaceProps) {
    const router = useRouter();
    const [isNavigating, startTransition] = useTransition();

    const [activeTab, setActiveTab] = useState<PayrollTab>('settlements');
    const [branchFilter, setBranchFilter] = useState<string>('all');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [otMultiplier, setOtMultiplier] = useState<number>(1.5);
    const [historyScope, setHistoryScope] = useState<HistoryScope>('month');
    const [historyType, setHistoryType] = useState<TypeFilter>('all');

    const [adjustments, setAdjustments] = useState<Record<string, AdjustmentState>>({});
    const [selectedForBulk, setSelectedForBulk] = useState<Set<string>>(new Set());
    const [submitting, setSubmitting] = useState<boolean>(false);

    // Shared payment metadata fields for dialogs
    const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
    const [refId, setRefId] = useState<string>('');
    const [notes, setNotes] = useState<string>('');
    const [notifyStaff, setNotifyStaff] = useState<boolean>(true);

    // Dialog states
    const advanceDialogRef = useRef<HTMLDialogElement>(null);
    const [advanceOpen, setAdvanceOpen] = useState<boolean>(false);
    const [advanceEmpId, setAdvanceEmpId] = useState<string>(employees[0]?.employeeId ?? '');
    const [advanceAmount, setAdvanceAmount] = useState<string>('');
    const [advanceType, setAdvanceType] = useState<'advance' | 'bonus'>('advance');
    const [advanceError, setAdvanceError] = useState<string | null>(null);

    const settleDialogRef = useRef<HTMLDialogElement>(null);
    const [settleTarget, setSettleTarget] = useState<SettleConfirmTarget | null>(null);

    const bulkDialogRef = useRef<HTMLDialogElement>(null);
    const [bulkOpen, setBulkOpen] = useState<boolean>(false);

    const deleteDialogRef = useRef<HTMLDialogElement>(null);
    const [deleteTarget, setDeleteTarget] = useState<SharedPayrollRecord | null>(null);

    useEffect(() => {
        const dialog = advanceDialogRef.current;
        if (!dialog) return;
        if (advanceOpen && !dialog.open) dialog.showModal();
        if (!advanceOpen && dialog.open) dialog.close();
    }, [advanceOpen]);

    useEffect(() => {
        const dialog = settleDialogRef.current;
        if (!dialog) return;
        if (settleTarget && !dialog.open) dialog.showModal();
        if (!settleTarget && dialog.open) dialog.close();
    }, [settleTarget]);

    useEffect(() => {
        const dialog = bulkDialogRef.current;
        if (!dialog) return;
        if (bulkOpen && !dialog.open) dialog.showModal();
        if (!bulkOpen && dialog.open) dialog.close();
    }, [bulkOpen]);

    useEffect(() => {
        const dialog = deleteDialogRef.current;
        if (!dialog) return;
        if (deleteTarget && !dialog.open) dialog.showModal();
        if (!deleteTarget && dialog.open) dialog.close();
    }, [deleteTarget]);

    const resetDialogMeta = () => {
        setPayMethod('upi');
        setRefId('');
        setNotes('');
        setNotifyStaff(true);
    };

    const navigateMonth = (nextMonth: string) => {
        if (!MONTH_RE.test(nextMonth)) return;
        setAdjustments({});
        setSelectedForBulk(new Set());
        startTransition(() => {
            router.push(`/admin/payroll?month=${nextMonth}`);
        });
    };

    const paidByEmployeeThisMonth = useMemo(() => {
        const map = new Map<string, number>();
        for (const rec of history) {
            if (recordMonthKey(rec) !== selectedMonth) continue;
            if (rec.type === 'bonus') continue;
            map.set(rec.employee_id, (map.get(rec.employee_id) ?? 0) + Number(rec.net_pay ?? 0));
        }
        return map;
    }, [history, selectedMonth]);

    const carryForwardByEmployee = useMemo(() => {
        const map = new Map<string, number>();
        for (const emp of employees) {
            const carry = computeAdvanceCarryForward(history, emp.employeeId, selectedMonth);
            if (carry > 0) map.set(emp.employeeId, carry);
        }
        return map;
    }, [employees, history, selectedMonth]);

    const branchEmployees = useMemo(() => {
        if (branchFilter === 'all') return employees;
        return employees.filter((e) => e.storeId === branchFilter);
    }, [branchFilter, employees]);

    const visibleEmployees = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        if (!needle) return branchEmployees;
        return branchEmployees.filter(
            (e) =>
                e.fullName.toLowerCase().includes(needle) ||
                (e.storeName ?? '').toLowerCase().includes(needle) ||
                (e.email ?? '').toLowerCase().includes(needle),
        );
    }, [branchEmployees, searchQuery]);

    const computedRows = useMemo(() => {
        return visibleEmployees.map((row) => {
            const workedHours = formatHoursDecimal(row.workedMinutes);
            const otHours = formatHoursDecimal(row.overtimeMinutes);
            const base = computeEmployeeBaseGross({
                payType: row.payType,
                hourlyRate: row.hourlyRate,
                monthlySalary: row.monthlySalary,
                workedMinutes: row.workedMinutes,
                scheduledDays: row.scheduledDays,
                absentDays: row.absentDays,
            });
            const adj = adjustments[row.employeeId] ?? {
                overrideBase: '',
                overtime: '',
                bonus: '',
                deduct: '',
            };
            const grossPay = adj.overrideBase !== '' ? parseAmount(adj.overrideBase) : base.defaultGross;
            const alreadyPaid = paidByEmployeeThisMonth.get(row.employeeId) ?? 0;
            const carryForward = carryForwardByEmployee.get(row.employeeId) ?? 0;
            const balanceDue = Math.max(0, grossPay - alreadyPaid - carryForward);
            const overtimePay = parseAmount(adj.overtime);
            const bonusPay = parseAmount(adj.bonus);
            const deductions = parseAmount(adj.deduct);
            const finalNet = Math.round(balanceDue + overtimePay + bonusPay - deductions);

            return {
                row,
                workedHours,
                otHours,
                defaultGross: base.defaultGross,
                effectiveHourlyRate: base.effectiveHourlyRate,
                prorateNote: base.prorateNote,
                adj,
                grossPay,
                alreadyPaid,
                carryForward,
                balanceDue,
                overtimePay,
                bonusPay,
                deductions,
                finalNet,
            };
        });
    }, [adjustments, carryForwardByEmployee, paidByEmployeeThisMonth, visibleEmployees]);

    const kpis = useMemo(() => {
        let totalGross = 0;
        let totalPaid = 0;
        let totalCarry = 0;
        let totalBalanceDue = 0;
        let pendingCount = 0;

        for (const emp of branchEmployees) {
            const base = computeEmployeeBaseGross({
                payType: emp.payType,
                hourlyRate: emp.hourlyRate,
                monthlySalary: emp.monthlySalary,
                workedMinutes: emp.workedMinutes,
                scheduledDays: emp.scheduledDays,
                absentDays: emp.absentDays,
            });
            const adj = adjustments[emp.employeeId];
            const gross = adj && adj.overrideBase !== '' ? parseAmount(adj.overrideBase) : base.defaultGross;
            const paid = paidByEmployeeThisMonth.get(emp.employeeId) ?? 0;
            const carry = carryForwardByEmployee.get(emp.employeeId) ?? 0;
            const due = Math.max(0, gross - paid - carry);
            totalGross += gross;
            totalPaid += paid;
            totalCarry += carry;
            totalBalanceDue += due;
            if (due > 0) pendingCount++;
        }

        return { totalGross, totalPaid, totalCarry, totalBalanceDue, pendingCount };
    }, [adjustments, branchEmployees, carryForwardByEmployee, paidByEmployeeThisMonth]);

    const bulkCandidates = useMemo(
        () => computedRows.filter((item) => item.finalNet > 0 && selectedForBulk.has(item.row.employeeId)),
        [computedRows, selectedForBulk],
    );
    const bulkTotal = useMemo(() => bulkCandidates.reduce((s, item) => s + item.finalNet, 0), [bulkCandidates]);
    const selectableIds = useMemo(
        () => computedRows.filter((item) => item.finalNet > 0).map((item) => item.row.employeeId),
        [computedRows],
    );
    const allSelectableChecked =
        selectableIds.length > 0 && selectableIds.every((id) => selectedForBulk.has(id));

    const employeeStoreMap = useMemo(() => {
        const map = new Map<string, string | null>();
        for (const e of employees) map.set(e.employeeId, e.storeId);
        return map;
    }, [employees]);

    const filteredHistory = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return history.filter((rec) => {
            if (historyScope === 'month' && recordMonthKey(rec) !== selectedMonth) return false;
            if (historyType !== 'all' && (rec.type ?? 'salary') !== historyType) return false;
            if (branchFilter !== 'all' && employeeStoreMap.get(rec.employee_id) !== branchFilter) return false;
            if (needle) {
                const name = (rec.profiles?.full_name ?? '').toLowerCase();
                const email = (rec.profiles?.email ?? '').toLowerCase();
                const ref = (rec.reference_id ?? '').toLowerCase();
                return name.includes(needle) || email.includes(needle) || ref.includes(needle);
            }
            return true;
        });
    }, [branchFilter, employeeStoreMap, history, historyScope, historyType, searchQuery, selectedMonth]);

    const updateAdjustment = (employeeId: string, field: keyof AdjustmentState, value: string) => {
        setAdjustments((prev) => {
            const current = prev[employeeId] ?? { overrideBase: '', overtime: '', bonus: '', deduct: '' };
            return { ...prev, [employeeId]: { ...current, [field]: value } };
        });
    };

    const toggleBulkRow = (employeeId: string) => {
        setSelectedForBulk((prev) => {
            const next = new Set(prev);
            if (next.has(employeeId)) next.delete(employeeId);
            else next.add(employeeId);
            return next;
        });
    };

    const toggleSelectAll = () => {
        if (allSelectableChecked) {
            setSelectedForBulk(new Set());
        } else {
            setSelectedForBulk(new Set(selectableIds));
        }
    };

    const handleToggleLock = async () => {
        setSubmitting(true);
        const result = await setPayrollPeriodLock({ period: selectedMonth, lock: !periodLocked });
        setSubmitting(false);
        if (!result.success) {
            toast.error(result.error || 'Could not update period status.');
            return;
        }
        toast.success(
            periodLocked
                ? `${formatMonthLabel(selectedMonth)} unlocked.`
                : `${formatMonthLabel(selectedMonth)} locked.`,
        );
        router.refresh();
    };

    const handleConfirmSettle = async () => {
        if (!settleTarget) return;
        setSubmitting(true);
        const result = await recordPayrollEntry({
            employeeId: settleTarget.row.employeeId,
            period: selectedMonth,
            baseHours: settleTarget.workedHours,
            grossPay: settleTarget.grossPay,
            overtimePay: settleTarget.overtimePay,
            bonusPay: settleTarget.bonusPay,
            deductions: settleTarget.deductions,
            netPay: settleTarget.finalNet,
            type: 'salary',
            paymentMethod: payMethod,
            referenceId: refId || null,
            notes: notes || null,
            notifyEmployee: notifyStaff,
        });
        setSubmitting(false);

        if (!result.success) {
            toast.error(result.error || 'Could not settle payroll.');
            return;
        }

        const notifText = result.notifiedCount ? ' · Staff notified' : '';
        toast.success(`Settled ${formatInr(settleTarget.finalNet)} for ${settleTarget.row.fullName}${notifText}.`);
        setAdjustments((prev) => {
            const next = { ...prev };
            delete next[settleTarget.row.employeeId];
            return next;
        });
        setSettleTarget(null);
        router.refresh();
    };

    const handleConfirmBulkSettle = async () => {
        if (bulkCandidates.length === 0) return;
        setSubmitting(true);
        const result = await bulkSettlePayroll({
            period: selectedMonth,
            paymentMethod: payMethod,
            referenceId: refId || null,
            notes: notes || null,
            notifyEmployees: notifyStaff,
            entries: bulkCandidates.map((item) => ({
                employeeId: item.row.employeeId,
                baseHours: item.workedHours,
                grossPay: item.grossPay,
                overtimePay: item.overtimePay,
                bonusPay: item.bonusPay,
                deductions: item.deductions,
                netPay: item.finalNet,
            })),
        });
        setSubmitting(false);

        if (!result.success) {
            toast.error(result.error || 'Bulk settlement failed.');
            return;
        }

        toast.success(
            `Settled ${result.settledCount} staff (${formatInr(bulkTotal)})${result.notifiedCount ? ` · ${result.notifiedCount} notified` : ''}.`,
        );
        setSelectedForBulk(new Set());
        setAdjustments({});
        setBulkOpen(false);
        router.refresh();
    };

    const handleSubmitAdvance = async (event: React.FormEvent) => {
        event.preventDefault();
        setAdvanceError(null);
        const amount = parseAmount(advanceAmount);
        if (!advanceEmpId) {
            setAdvanceError('Choose an employee.');
            return;
        }
        if (amount <= 0) {
            setAdvanceError('Enter an amount greater than ₹0.');
            return;
        }

        setSubmitting(true);
        const result = await recordPayrollEntry({
            employeeId: advanceEmpId,
            period: selectedMonth,
            baseHours: 0,
            grossPay: 0,
            overtimePay: 0,
            bonusPay: advanceType === 'bonus' ? amount : 0,
            deductions: 0,
            netPay: amount,
            type: advanceType,
            paymentMethod: payMethod,
            referenceId: refId || null,
            notes: notes || null,
            notifyEmployee: notifyStaff,
        });
        setSubmitting(false);

        if (!result.success) {
            setAdvanceError(result.error || 'Could not save entry.');
            return;
        }

        const empName = employees.find((e) => e.employeeId === advanceEmpId)?.fullName ?? 'employee';
        toast.success(`Recorded ${advanceType} of ${formatInr(amount)} for ${empName}.`);
        setAdvanceAmount('');
        setAdvanceOpen(false);
        router.refresh();
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setSubmitting(true);
        const result = await deletePayrollEntry(deleteTarget.id);
        setSubmitting(false);
        if (!result.success) {
            toast.error(result.error || 'Could not delete record.');
            return;
        }
        toast.success('Payroll record deleted.');
        setDeleteTarget(null);
        router.refresh();
    };

    const handleCopySummary = async (rec: SharedPayrollRecord) => {
        try {
            await navigator.clipboard.writeText(buildPayslipShareText(rec));
            toast.success('Payslip summary copied.');
        } catch {
            toast.error('Could not copy summary.');
        }
    };

    const handleExportCsv = () => {
        if (activeTab === 'settlements') {
            const headers = [
                'Period',
                'Employee',
                'Branch',
                'Pay Type',
                'Present Days',
                'Absent Days',
                'Leave Days',
                'Worked Hours',
                'Gross Pay (INR)',
                'Paid This Month (INR)',
                'Advance Carry-Forward (INR)',
                'Balance Due (INR)',
                'Overtime (INR)',
                'Bonus (INR)',
                'Deductions (INR)',
                'Net Settlement (INR)',
            ];
            const rows = computedRows.map((item) => [
                selectedMonth,
                item.row.fullName,
                item.row.storeName ?? '',
                item.row.payType === 'monthly_fixed' ? 'Monthly fixed' : 'Hourly',
                item.row.presentDays,
                item.row.absentDays,
                item.row.leaveDays,
                item.workedHours.toFixed(2),
                Math.round(item.grossPay),
                Math.round(item.alreadyPaid),
                Math.round(item.carryForward),
                Math.round(item.balanceDue),
                Math.round(item.overtimePay),
                Math.round(item.bonusPay),
                Math.round(item.deductions),
                item.finalNet,
            ]);
            downloadCsv(`payroll_settlements_${selectedMonth}.csv`, headers, rows);
            return;
        }

        const headers = [
            'Date',
            'Pay Period',
            'Employee',
            'Type',
            'Payment Mode',
            'Reference ID',
            'Base Hours',
            'Gross Pay (INR)',
            'Overtime (INR)',
            'Bonus (INR)',
            'Deductions (INR)',
            'Net Pay (INR)',
            'Notes',
        ];
        const rows = filteredHistory.map((rec) => [
            rec.created_at ? new Date(rec.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
            recordMonthKey(rec),
            rec.profiles?.full_name ?? '',
            typeLabel(rec.type),
            rec.payment_method ? PAYMENT_METHOD_LABELS[rec.payment_method] : '',
            rec.reference_id ?? '',
            rec.base_hours ?? 0,
            Math.round(rec.gross_pay ?? 0),
            Math.round(rec.overtime_pay ?? 0),
            Math.round(rec.bonus_pay ?? 0),
            Math.round(rec.deductions ?? 0),
            Math.round(rec.net_pay ?? 0),
            rec.notes ?? '',
        ]);
        downloadCsv(`payroll_history_${historyScope === 'month' ? selectedMonth : 'all'}.csv`, headers, rows);
    };

    const monthLabel = formatMonthLabel(selectedMonth);
    const isCurrentMonth = selectedMonth === currentMonth;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Payroll"
                description="Review hourly and salaried payouts, advance carry-forward, period locks, and payslips (IST)."
                meta={
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="admin-status-chip admin-status-neutral">
                            <Calendar size={13} aria-hidden />
                            {monthLabel}
                        </span>
                        {periodLocked && (
                            <span className="admin-status-chip admin-status-warning">
                                <Lock size={12} aria-hidden />
                                Locked
                            </span>
                        )}
                    </div>
                }
                actions={
                    <>
                        {canLockPeriod && enhancementsReady && (
                            <button
                                type="button"
                                onClick={() => void handleToggleLock()}
                                disabled={submitting}
                                className="admin-btn-secondary"
                            >
                                {periodLocked ? <Unlock size={15} aria-hidden /> : <Lock size={15} aria-hidden />}
                                {periodLocked ? 'Unlock period' : 'Lock period'}
                            </button>
                        )}
                        <button type="button" onClick={handleExportCsv} className="admin-btn-secondary">
                            <Download size={15} aria-hidden />
                            Export CSV
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                resetDialogMeta();
                                setAdvanceEmpId(employees[0]?.employeeId ?? '');
                                setAdvanceAmount('');
                                setAdvanceType('advance');
                                setAdvanceError(null);
                                setAdvanceOpen(true);
                            }}
                            disabled={employees.length === 0 || periodLocked}
                            className="admin-btn-primary disabled:opacity-50"
                        >
                            <Plus size={15} aria-hidden />
                            Record advance / bonus
                        </button>
                    </>
                }
            />

            {/* Migration Notice (only if DB migration not applied yet) */}
            {!enhancementsReady && (
                <div
                    role="status"
                    className="admin-surface-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                    style={{
                        borderColor: 'var(--store-warning)',
                        background: 'var(--store-warning-soft)',
                        color: 'var(--store-warning)',
                    }}
                >
                    <span>
                        Apply <code>supabase/migrations/20261227205500_payroll_enhancements.sql</code> to unlock period locking, payment mode/reference notes, and fixed monthly salaries.
                    </span>
                </div>
            )}

            {/* Locked Banner */}
            {periodLocked && (
                <div
                    role="status"
                    className="admin-surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                    style={{
                        borderColor: 'var(--store-warning)',
                        background: 'var(--store-warning-soft)',
                        color: 'var(--store-warning)',
                    }}
                >
                    <div className="flex items-center gap-2">
                        <Lock size={16} aria-hidden />
                        <span>
                            <strong>{monthLabel}</strong> is locked
                            {periodLockedAt
                                ? ` (since ${new Date(periodLockedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })})`
                                : ''}
                            . Unlock it to settle, add advances, or delete entries.
                        </span>
                    </div>
                </div>
            )}

            {/* Controls Bar */}
            <section className="admin-surface-card p-4" aria-label="Payroll filters">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                        <div
                            className="inline-flex items-center rounded-lg border"
                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
                        >
                            <button
                                type="button"
                                onClick={() => navigateMonth(addMonth(selectedMonth, -1))}
                                disabled={isNavigating}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-l-lg hover:bg-[var(--store-raised)]"
                                aria-label="Previous month"
                            >
                                <ChevronLeft size={16} />
                            </button>
                            <input
                                type="month"
                                value={selectedMonth}
                                onChange={(e) => navigateMonth(e.target.value)}
                                aria-label="Pay month"
                                className="border-x px-3 text-sm font-medium outline-none"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'transparent',
                                    color: 'var(--store-ink)',
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => navigateMonth(addMonth(selectedMonth, 1))}
                                disabled={isNavigating}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-r-lg hover:bg-[var(--store-raised)]"
                                aria-label="Next month"
                            >
                                <ChevronRight size={16} />
                            </button>
                        </div>

                        {!isCurrentMonth && (
                            <button
                                type="button"
                                onClick={() => navigateMonth(currentMonth)}
                                disabled={isNavigating}
                                className="admin-btn-secondary"
                            >
                                This month
                            </button>
                        )}

                        {isNavigating && (
                            <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                <Loader2 size={14} className="animate-spin" aria-hidden />
                                Loading…
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {activeTab === 'settlements' && (
                            <select
                                value={String(otMultiplier)}
                                onChange={(e) => setOtMultiplier(Number(e.target.value))}
                                aria-label="Overtime multiplier"
                                className="rounded-lg border px-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                <option value="1">OT rate: 1.0×</option>
                                <option value="1.5">OT rate: 1.5×</option>
                                <option value="2">OT rate: 2.0×</option>
                            </select>
                        )}

                        {stores.length > 1 && (
                            <select
                                value={branchFilter}
                                onChange={(e) => setBranchFilter(e.target.value)}
                                aria-label="Filter by branch"
                                className="rounded-lg border px-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                <option value="all">All branches</option>
                                {stores.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name || 'Unnamed branch'}
                                    </option>
                                ))}
                            </select>
                        )}

                        <div className="relative">
                            <Search
                                size={14}
                                aria-hidden
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                                style={{ color: 'var(--store-muted)' }}
                            />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search staff or ref…"
                                aria-label="Search staff"
                                className="rounded-lg border pl-9 pr-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            />
                        </div>
                    </div>
                </div>
            </section>

            {/* Error Banner */}
            {loadError && (
                <div
                    role="alert"
                    className="admin-surface-card flex items-center gap-2.5 p-4 text-sm"
                    style={{
                        borderColor: 'var(--store-negative)',
                        background: 'var(--store-negative-soft)',
                        color: 'var(--store-negative)',
                    }}
                >
                    <AlertTriangle size={16} aria-hidden />
                    <span>{loadError}</span>
                </div>
            )}

            {/* KPI Strip */}
            <section className="admin-kpi-grid" aria-label="Payroll summary">
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Estimated gross</span>
                        <Banknote size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value">{formatInr(kpis.totalGross)}</div>
                    <div className="admin-kpi-meta">{monthLabel} · hourly & fixed</div>
                </div>

                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Already paid</span>
                        <CheckCircle2 size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: kpis.totalPaid > 0 ? 'var(--store-positive)' : 'var(--store-ink)' }}>
                        {formatInr(kpis.totalPaid)}
                    </div>
                    <div className="admin-kpi-meta">
                        {kpis.totalCarry > 0 ? `+ ${formatInr(kpis.totalCarry)} carry-forward` : `Recorded in ${selectedMonth}`}
                    </div>
                </div>

                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Balance due</span>
                        <Wallet size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: kpis.totalBalanceDue > 0 ? 'var(--store-accent-ink)' : 'var(--store-ink)' }}>
                        {formatInr(kpis.totalBalanceDue)}
                    </div>
                    <div className="admin-kpi-meta">Before OT, bonus & deductions</div>
                </div>

                <div className="admin-kpi-card">
                    <div className="admin-kpi-label">
                        <span>Unsettled staff</span>
                        <Users size={15} aria-hidden />
                    </div>
                    <div className="admin-kpi-value" style={{ color: kpis.pendingCount > 0 ? 'var(--store-warning)' : 'var(--store-positive)' }}>
                        {kpis.pendingCount}
                    </div>
                    <div className="admin-kpi-meta">of {branchEmployees.length} employees</div>
                </div>
            </section>

            {/* Main Card */}
            <section className="admin-surface-card" aria-label="Payroll workspace">
                <div className="admin-surface-head">
                    <div
                        className="inline-flex rounded-lg border p-0.5"
                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                        role="group"
                        aria-label="Payroll view"
                    >
                        <button
                            type="button"
                            className="admin-filter-tab"
                            aria-pressed={activeTab === 'settlements'}
                            onClick={() => setActiveTab('settlements')}
                        >
                            <Wallet size={14} aria-hidden />
                            Settlements
                            <span className="text-xs opacity-75">{computedRows.length}</span>
                        </button>
                        <button
                            type="button"
                            className="admin-filter-tab"
                            aria-pressed={activeTab === 'history'}
                            onClick={() => setActiveTab('history')}
                        >
                            <History size={14} aria-hidden />
                            History
                            <span className="text-xs opacity-75">{filteredHistory.length}</span>
                        </button>
                    </div>

                    {activeTab === 'settlements' && bulkCandidates.length > 0 && !periodLocked ? (
                        <button
                            type="button"
                            onClick={() => {
                                resetDialogMeta();
                                setBulkOpen(true);
                            }}
                            className="admin-btn-primary"
                        >
                            <Layers size={14} aria-hidden />
                            Settle {bulkCandidates.length} selected ({formatInr(bulkTotal)})
                        </button>
                    ) : activeTab === 'history' ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex gap-1" role="group" aria-label="History range">
                                <button
                                    type="button"
                                    className="admin-filter-tab"
                                    aria-pressed={historyScope === 'month'}
                                    onClick={() => setHistoryScope('month')}
                                >
                                    {monthLabel}
                                </button>
                                <button
                                    type="button"
                                    className="admin-filter-tab"
                                    aria-pressed={historyScope === 'all'}
                                    onClick={() => setHistoryScope('all')}
                                >
                                    All months
                                </button>
                            </div>
                            <select
                                value={historyType}
                                onChange={(e) => setHistoryType(e.target.value as TypeFilter)}
                                aria-label="Filter by payment type"
                                className="rounded-lg border px-3 text-sm"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                <option value="all">All types</option>
                                <option value="salary">Salary</option>
                                <option value="advance">Advance</option>
                                <option value="bonus">Bonus</option>
                            </select>
                        </div>
                    ) : null}
                </div>

                {activeTab === 'settlements' ? (
                    computedRows.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                            <Users size={24} style={{ color: 'var(--store-muted)' }} aria-hidden />
                            <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>No matching employees</p>
                            <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                Clear your search or switch branches to view payroll settlements.
                            </p>
                            {(searchQuery || branchFilter !== 'all') && (
                                <button
                                    type="button"
                                    onClick={() => { setSearchQuery(''); setBranchFilter('all'); }}
                                    className="admin-btn-secondary mt-2"
                                >
                                    <RotateCcw size={14} aria-hidden />
                                    Reset filters
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto lg:block">
                                <table className="admin-ledger-table min-w-[980px]">
                                    <thead>
                                        <tr>
                                            <th className="w-10">
                                                <input
                                                    type="checkbox"
                                                    checked={allSelectableChecked}
                                                    disabled={periodLocked || selectableIds.length === 0}
                                                    onChange={toggleSelectAll}
                                                    aria-label="Select all payable staff"
                                                />
                                            </th>
                                            <th>Employee & pay basis</th>
                                            <th className="text-right">Gross (₹)</th>
                                            <th className="text-right">Overtime (₹)</th>
                                            <th className="text-right">Bonus (₹)</th>
                                            <th className="text-right">Deduct (₹)</th>
                                            <th className="text-right">Net due</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {computedRows.map((item) => {
                                            const {
                                                row,
                                                workedHours,
                                                otHours,
                                                defaultGross,
                                                effectiveHourlyRate,
                                                prorateNote,
                                                adj,
                                                grossPay,
                                                alreadyPaid,
                                                carryForward,
                                                balanceDue,
                                                overtimePay,
                                                bonusPay,
                                                deductions,
                                                finalNet,
                                            } = item;
                                            const settled = balanceDue === 0 && (alreadyPaid > 0 || carryForward > 0) && bonusPay === 0 && overtimePay === 0;
                                            const canSettle = !periodLocked && finalNet > 0;
                                            return (
                                                <tr key={row.employeeId}>
                                                    <td>
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedForBulk.has(row.employeeId)}
                                                            disabled={!canSettle}
                                                            onChange={() => toggleBulkRow(row.employeeId)}
                                                            aria-label={`Select ${row.fullName} for bulk settlement`}
                                                        />
                                                    </td>
                                                    <td>
                                                        <div className="flex items-start gap-3">
                                                            <div className="admin-staff-avatar" aria-hidden>
                                                                {row.fullName.charAt(0).toUpperCase()}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                                                        {row.fullName}
                                                                    </p>
                                                                    {row.payType === 'monthly_fixed' && (
                                                                        <span className="admin-status-chip admin-status-info !py-0.5 !text-[11px]">
                                                                            Fixed
                                                                        </span>
                                                                    )}
                                                                    {settled && (
                                                                        <span className="admin-status-chip admin-status-positive !py-0.5 !text-[11px]">
                                                                            Settled
                                                                        </span>
                                                                    )}
                                                                    {row.payType === 'hourly' && row.hourlyRate <= 0 && (
                                                                        <span className="admin-status-chip admin-status-warning !py-0.5 !text-[11px]">
                                                                            No rate set
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                                                    {prorateNote
                                                                        ? `${prorateNote} (${workedHours.toFixed(1)}h logged)`
                                                                        : `${workedHours.toFixed(1)}h × ₹${row.hourlyRate}/hr = ${formatInr(defaultGross)}`}
                                                                    {row.storeName ? ` · ${row.storeName}` : ''}
                                                                    {row.leaveDays > 0 ? ` · ${row.leaveDays} leave` : ''}
                                                                </p>
                                                                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                                                                    {alreadyPaid > 0 ? (
                                                                        <span style={{ color: 'var(--store-positive)' }}>
                                                                            Paid: {formatInr(alreadyPaid)}
                                                                        </span>
                                                                    ) : (
                                                                        <span style={{ color: 'var(--store-muted)' }}>No payment this month</span>
                                                                    )}
                                                                    {carryForward > 0 && (
                                                                        <span style={{ color: 'var(--store-warning)' }}>
                                                                            · Carry-forward advance: {formatInr(carryForward)}
                                                                        </span>
                                                                    )}
                                                                    {row.activeSessionsCount > 0 && (
                                                                        <span style={{ color: 'var(--store-info)' }}>
                                                                            · {row.activeSessionsCount} active shift (excluded)
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="text-right">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            inputMode="decimal"
                                                            disabled={periodLocked}
                                                            aria-label={`Gross pay for ${row.fullName}`}
                                                            value={adj.overrideBase !== '' ? adj.overrideBase : String(defaultGross)}
                                                            onChange={(e) => updateAdjustment(row.employeeId, 'overrideBase', e.target.value)}
                                                            className="w-24 rounded-lg border px-2.5 text-right text-sm disabled:opacity-50"
                                                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                        />
                                                    </td>
                                                    <td className="text-right">
                                                        <div className="inline-flex flex-col items-end gap-1">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                inputMode="decimal"
                                                                placeholder="0"
                                                                disabled={periodLocked}
                                                                aria-label={`Overtime pay for ${row.fullName}`}
                                                                value={adj.overtime}
                                                                onChange={(e) => updateAdjustment(row.employeeId, 'overtime', e.target.value)}
                                                                className="w-24 rounded-lg border px-2.5 text-right text-sm disabled:opacity-50"
                                                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                            />
                                                            {otHours > 0 && effectiveHourlyRate > 0 && !periodLocked && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        updateAdjustment(
                                                                            row.employeeId,
                                                                            'overtime',
                                                                            String(Math.round(otHours * effectiveHourlyRate * otMultiplier)),
                                                                        )
                                                                    }
                                                                    className="text-[11px] font-medium hover:underline"
                                                                    style={{ color: 'var(--store-accent-ink)' }}
                                                                >
                                                                    Auto OT ({otHours.toFixed(1)}h × {otMultiplier}×)
                                                                </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="text-right">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            inputMode="decimal"
                                                            placeholder="0"
                                                            disabled={periodLocked}
                                                            aria-label={`Bonus for ${row.fullName}`}
                                                            value={adj.bonus}
                                                            onChange={(e) => updateAdjustment(row.employeeId, 'bonus', e.target.value)}
                                                            className="w-24 rounded-lg border px-2.5 text-right text-sm disabled:opacity-50"
                                                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                        />
                                                    </td>
                                                    <td className="text-right">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            inputMode="decimal"
                                                            placeholder="0"
                                                            disabled={periodLocked}
                                                            aria-label={`Deductions for ${row.fullName}`}
                                                            value={adj.deduct}
                                                            onChange={(e) => updateAdjustment(row.employeeId, 'deduct', e.target.value)}
                                                            className="w-24 rounded-lg border px-2.5 text-right text-sm disabled:opacity-50"
                                                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                        />
                                                    </td>
                                                    <td className="text-right">
                                                        <div className="inline-flex flex-col items-end gap-2">
                                                            <span
                                                                className="text-base font-semibold"
                                                                style={{ color: finalNet < 0 ? 'var(--store-negative)' : 'var(--store-ink)' }}
                                                            >
                                                                {formatInr(finalNet)}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                disabled={!canSettle}
                                                                onClick={() => {
                                                                    resetDialogMeta();
                                                                    setSettleTarget({
                                                                        row,
                                                                        workedHours,
                                                                        grossPay,
                                                                        alreadyPaid,
                                                                        carryForward,
                                                                        balanceDue,
                                                                        overtimePay,
                                                                        bonusPay,
                                                                        deductions,
                                                                        finalNet,
                                                                    });
                                                                }}
                                                                className="admin-btn-primary !min-h-[34px] !px-3 !text-xs disabled:opacity-45"
                                                            >
                                                                Settle
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Card List */}
                            <div className="divide-y lg:hidden" style={{ borderColor: 'var(--store-border)' }}>
                                {computedRows.map((item) => {
                                    const {
                                        row,
                                        workedHours,
                                        otHours,
                                        defaultGross,
                                        effectiveHourlyRate,
                                        prorateNote,
                                        adj,
                                        grossPay,
                                        alreadyPaid,
                                        carryForward,
                                        balanceDue,
                                        overtimePay,
                                        bonusPay,
                                        deductions,
                                        finalNet,
                                    } = item;
                                    const canSettle = !periodLocked && finalNet > 0;
                                    return (
                                        <article key={row.employeeId} className="space-y-3 p-4">
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <p className="text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                            {row.fullName}
                                                        </p>
                                                        {row.payType === 'monthly_fixed' && (
                                                            <span className="admin-status-chip admin-status-info !py-0.5 !text-[10px]">
                                                                Fixed
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                        {prorateNote || `${workedHours.toFixed(1)}h × ₹${row.hourlyRate}/hr = ${formatInr(defaultGross)}`}
                                                    </p>
                                                    {(alreadyPaid > 0 || carryForward > 0) && (
                                                        <p className="text-xs" style={{ color: carryForward > 0 ? 'var(--store-warning)' : 'var(--store-positive)' }}>
                                                            {alreadyPaid > 0 ? `Paid: ${formatInr(alreadyPaid)}` : ''}
                                                            {alreadyPaid > 0 && carryForward > 0 ? ' · ' : ''}
                                                            {carryForward > 0 ? `Carry-fwd: ${formatInr(carryForward)}` : ''}
                                                        </p>
                                                    )}
                                                </div>
                                                <span className="text-base font-semibold" style={{ color: finalNet < 0 ? 'var(--store-negative)' : 'var(--store-ink)' }}>
                                                    {formatInr(finalNet)}
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <label className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                    Gross (₹)
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        disabled={periodLocked}
                                                        value={adj.overrideBase !== '' ? adj.overrideBase : String(defaultGross)}
                                                        onChange={(e) => updateAdjustment(row.employeeId, 'overrideBase', e.target.value)}
                                                        className="mt-1 w-full rounded-lg border px-2.5 text-sm disabled:opacity-50"
                                                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                    />
                                                </label>
                                                <label className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                    OT (₹)
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        placeholder="0"
                                                        disabled={periodLocked}
                                                        value={adj.overtime}
                                                        onChange={(e) => updateAdjustment(row.employeeId, 'overtime', e.target.value)}
                                                        className="mt-1 w-full rounded-lg border px-2.5 text-sm disabled:opacity-50"
                                                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                    />
                                                </label>
                                                <label className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                    Bonus (₹)
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        placeholder="0"
                                                        disabled={periodLocked}
                                                        value={adj.bonus}
                                                        onChange={(e) => updateAdjustment(row.employeeId, 'bonus', e.target.value)}
                                                        className="mt-1 w-full rounded-lg border px-2.5 text-sm disabled:opacity-50"
                                                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                    />
                                                </label>
                                                <label className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                    Deduct (₹)
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        placeholder="0"
                                                        disabled={periodLocked}
                                                        value={adj.deduct}
                                                        onChange={(e) => updateAdjustment(row.employeeId, 'deduct', e.target.value)}
                                                        className="mt-1 w-full rounded-lg border px-2.5 text-sm disabled:opacity-50"
                                                        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                                    />
                                                </label>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                {otHours > 0 && effectiveHourlyRate > 0 && !periodLocked ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            updateAdjustment(
                                                                row.employeeId,
                                                                'overtime',
                                                                String(Math.round(otHours * effectiveHourlyRate * otMultiplier)),
                                                            )
                                                        }
                                                        className="text-xs font-medium hover:underline"
                                                        style={{ color: 'var(--store-accent-ink)' }}
                                                    >
                                                        Apply Auto OT ({otHours.toFixed(1)}h)
                                                    </button>
                                                ) : (
                                                    <span />
                                                )}
                                                <button
                                                    type="button"
                                                    disabled={!canSettle}
                                                    onClick={() => {
                                                        resetDialogMeta();
                                                        setSettleTarget({
                                                            row,
                                                            workedHours,
                                                            grossPay,
                                                            alreadyPaid,
                                                            carryForward,
                                                            balanceDue,
                                                            overtimePay,
                                                            bonusPay,
                                                            deductions,
                                                            finalNet,
                                                        });
                                                    }}
                                                    className="admin-btn-primary disabled:opacity-45"
                                                >
                                                    Settle {formatInr(finalNet)}
                                                </button>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        </>
                    )
                ) : filteredHistory.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                        <History size={24} style={{ color: 'var(--store-muted)' }} aria-hidden />
                        <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>No payroll records found</p>
                        <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                            {historyScope === 'month'
                                ? `No salaries, advances, or bonuses recorded for ${monthLabel}.`
                                : 'Try clearing your filters.'}
                        </p>
                        {historyScope === 'month' && history.length > 0 && (
                            <button type="button" onClick={() => setHistoryScope('all')} className="admin-btn-secondary mt-2">
                                View all months
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="admin-ledger-table min-w-[780px]">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Employee</th>
                                    <th>Pay period</th>
                                    <th>Type</th>
                                    <th>Payment</th>
                                    <th className="text-right">Amount</th>
                                    <th className="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredHistory.map((rec) => {
                                    const pKey = recordMonthKey(rec);
                                    const shareUrl = `https://wa.me/?text=${encodeURIComponent(buildPayslipShareText(rec))}`;
                                    return (
                                        <tr key={rec.id}>
                                            <td className="whitespace-nowrap text-sm" style={{ color: 'var(--store-muted)' }}>
                                                {rec.created_at
                                                    ? new Date(rec.created_at).toLocaleDateString('en-IN', {
                                                          timeZone: 'Asia/Kolkata',
                                                          day: 'numeric',
                                                          month: 'short',
                                                          year: 'numeric',
                                                      })
                                                    : '—'}
                                            </td>
                                            <td>
                                                <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                                    {rec.profiles?.full_name || 'Unknown'}
                                                </p>
                                                {rec.notes && (
                                                    <p className="mt-0.5 max-w-[200px] truncate text-xs" style={{ color: 'var(--store-muted)' }} title={rec.notes}>
                                                        {rec.notes}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap text-sm" style={{ color: 'var(--store-secondary)' }}>
                                                {pKey ? formatMonthLabel(pKey) : '—'}
                                            </td>
                                            <td>
                                                <span className={`admin-status-chip ${typeBadgeClass(rec.type)}`}>
                                                    {typeLabel(rec.type)}
                                                </span>
                                            </td>
                                            <td className="text-xs" style={{ color: 'var(--store-secondary)' }}>
                                                {rec.payment_method ? PAYMENT_METHOD_LABELS[rec.payment_method] : '—'}
                                                {rec.reference_id && (
                                                    <p className="mt-0.5 max-w-[140px] truncate font-mono text-[11px]" style={{ color: 'var(--store-muted)' }} title={rec.reference_id}>
                                                        {rec.reference_id}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap text-right text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                                {formatInr(rec.net_pay ?? 0)}
                                            </td>
                                            <td>
                                                <div className="flex justify-end gap-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => downloadPayslipPdf(rec, history)}
                                                        className="admin-icon-button"
                                                        aria-label={`Download payslip for ${rec.profiles?.full_name || 'staff member'}`}
                                                        title="Download PDF payslip"
                                                    >
                                                        <FileText size={15} aria-hidden />
                                                    </button>
                                                    <a
                                                        href={shareUrl}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="admin-icon-button"
                                                        aria-label={`Share payslip summary on WhatsApp for ${rec.profiles?.full_name || 'staff member'}`}
                                                        title="Share via WhatsApp"
                                                    >
                                                        <Share2 size={15} aria-hidden />
                                                    </a>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleCopySummary(rec)}
                                                        className="admin-icon-button"
                                                        aria-label={`Copy payslip summary for ${rec.profiles?.full_name || 'staff member'}`}
                                                        title="Copy summary"
                                                    >
                                                        <Copy size={15} aria-hidden />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={periodLocked && pKey === selectedMonth}
                                                        onClick={() => setDeleteTarget(rec)}
                                                        className="admin-icon-button hover:text-[var(--store-negative)] disabled:opacity-35"
                                                        aria-label={`Delete payroll record for ${rec.profiles?.full_name || 'staff member'}`}
                                                        title="Delete record"
                                                    >
                                                        <Trash2 size={15} aria-hidden />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* Record Advance / Bonus Dialog */}
            <dialog
                ref={advanceDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="advance-dialog-title"
                onCancel={() => setAdvanceOpen(false)}
                onClose={() => setAdvanceOpen(false)}
                onClick={(e) => {
                    if (e.target === e.currentTarget) setAdvanceOpen(false);
                }}
            >
                <div className="admin-surface-card p-5">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h2 id="advance-dialog-title" className="admin-section-title">
                                Record advance or bonus
                            </h2>
                            <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                Saved against pay period {monthLabel}.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setAdvanceOpen(false)}
                            className="admin-icon-button -mr-2 -mt-2"
                            aria-label="Close dialog"
                        >
                            <X size={16} aria-hidden />
                        </button>
                    </div>

                    <form onSubmit={(e) => void handleSubmitAdvance(e)} className="mt-4 space-y-3.5">
                        <div className="flex gap-1" role="group" aria-label="Entry type">
                            <button
                                type="button"
                                className="admin-filter-tab"
                                aria-pressed={advanceType === 'advance'}
                                onClick={() => setAdvanceType('advance')}
                            >
                                Advance
                            </button>
                            <button
                                type="button"
                                className="admin-filter-tab"
                                aria-pressed={advanceType === 'bonus'}
                                onClick={() => setAdvanceType('bonus')}
                            >
                                Standalone bonus
                            </button>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                <label htmlFor="advance-employee" className="mb-1 block text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                                    Employee
                                </label>
                                <select
                                    id="advance-employee"
                                    value={advanceEmpId}
                                    onChange={(e) => setAdvanceEmpId(e.target.value)}
                                    required
                                    className="w-full rounded-lg border px-3 text-sm"
                                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                >
                                    {employees.map((e) => (
                                        <option key={e.employeeId} value={e.employeeId}>
                                            {e.fullName}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="advance-amount" className="mb-1 block text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                                    Amount (₹)
                                </label>
                                <input
                                    id="advance-amount"
                                    type="number"
                                    min={1}
                                    step="1"
                                    inputMode="numeric"
                                    value={advanceAmount}
                                    onChange={(e) => setAdvanceAmount(e.target.value)}
                                    placeholder="e.g. 2000"
                                    required
                                    className="w-full rounded-lg border px-3 text-sm"
                                    style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                                />
                            </div>
                        </div>

                        <PaymentMetaFields
                            payMethod={payMethod}
                            setPayMethod={setPayMethod}
                            refId={refId}
                            setRefId={setRefId}
                            notes={notes}
                            setNotes={setNotes}
                            notifyStaff={notifyStaff}
                            setNotifyStaff={setNotifyStaff}
                            showMetadata={enhancementsReady}
                        />

                        {advanceError && (
                            <p
                                role="alert"
                                className="rounded-lg border px-3 py-2 text-xs"
                                style={{
                                    borderColor: 'var(--store-negative)',
                                    background: 'var(--store-negative-soft)',
                                    color: 'var(--store-negative)',
                                }}
                            >
                                {advanceError}
                            </p>
                        )}

                        <div className="flex justify-end gap-2 border-t pt-3" style={{ borderColor: 'var(--store-border)' }}>
                            <button type="button" onClick={() => setAdvanceOpen(false)} disabled={submitting} className="admin-btn-secondary">
                                Cancel
                            </button>
                            <button type="submit" disabled={submitting} className="admin-btn-primary disabled:opacity-60">
                                {submitting && <Loader2 size={14} className="animate-spin" aria-hidden />}
                                Save {advanceType}
                            </button>
                        </div>
                    </form>
                </div>
            </dialog>

            {/* Settle Single Confirm Dialog */}
            <dialog
                ref={settleDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="settle-dialog-title"
                onCancel={() => setSettleTarget(null)}
                onClose={() => setSettleTarget(null)}
                onClick={(e) => {
                    if (e.target === e.currentTarget) setSettleTarget(null);
                }}
            >
                <div className="admin-surface-card space-y-4 p-5">
                    <div>
                        <h2 id="settle-dialog-title" className="admin-section-title">
                            Confirm salary settlement
                        </h2>
                        {settleTarget && (
                            <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                                {settleTarget.row.fullName} · {monthLabel}
                            </p>
                        )}
                    </div>

                    {settleTarget && (
                        <dl className="space-y-1.5 rounded-lg border p-3 text-sm" style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}>
                            <div className="flex justify-between">
                                <dt style={{ color: 'var(--store-muted)' }}>Gross base</dt>
                                <dd style={{ color: 'var(--store-ink)' }}>{formatInr(settleTarget.grossPay)}</dd>
                            </div>
                            {settleTarget.alreadyPaid > 0 && (
                                <div className="flex justify-between">
                                    <dt style={{ color: 'var(--store-muted)' }}>Less paid this month</dt>
                                    <dd style={{ color: 'var(--store-positive)' }}>− {formatInr(settleTarget.alreadyPaid)}</dd>
                                </div>
                            )}
                            {settleTarget.carryForward > 0 && (
                                <div className="flex justify-between">
                                    <dt style={{ color: 'var(--store-muted)' }}>Less carry-forward advance</dt>
                                    <dd style={{ color: 'var(--store-warning)' }}>− {formatInr(settleTarget.carryForward)}</dd>
                                </div>
                            )}
                            {settleTarget.overtimePay > 0 && (
                                <div className="flex justify-between">
                                    <dt style={{ color: 'var(--store-muted)' }}>Overtime</dt>
                                    <dd style={{ color: 'var(--store-ink)' }}>+ {formatInr(settleTarget.overtimePay)}</dd>
                                </div>
                            )}
                            {settleTarget.bonusPay > 0 && (
                                <div className="flex justify-between">
                                    <dt style={{ color: 'var(--store-muted)' }}>Bonus</dt>
                                    <dd style={{ color: 'var(--store-ink)' }}>+ {formatInr(settleTarget.bonusPay)}</dd>
                                </div>
                            )}
                            {settleTarget.deductions > 0 && (
                                <div className="flex justify-between">
                                    <dt style={{ color: 'var(--store-muted)' }}>Deductions</dt>
                                    <dd style={{ color: 'var(--store-negative)' }}>− {formatInr(settleTarget.deductions)}</dd>
                                </div>
                            )}
                            <div className="flex justify-between border-t pt-2 font-semibold" style={{ borderColor: 'var(--store-border)' }}>
                                <dt style={{ color: 'var(--store-ink)' }}>Net payout</dt>
                                <dd style={{ color: 'var(--store-accent-ink)' }}>{formatInr(settleTarget.finalNet)}</dd>
                            </div>
                        </dl>
                    )}

                    <PaymentMetaFields
                        payMethod={payMethod}
                        setPayMethod={setPayMethod}
                        refId={refId}
                        setRefId={setRefId}
                        notes={notes}
                        setNotes={setNotes}
                        notifyStaff={notifyStaff}
                        setNotifyStaff={setNotifyStaff}
                        showMetadata={enhancementsReady}
                    />

                    <div className="flex justify-end gap-2 border-t pt-3" style={{ borderColor: 'var(--store-border)' }}>
                        <button type="button" onClick={() => setSettleTarget(null)} disabled={submitting} className="admin-btn-secondary">
                            Cancel
                        </button>
                        <button type="button" onClick={() => void handleConfirmSettle()} disabled={submitting} className="admin-btn-primary disabled:opacity-60">
                            {submitting && <Loader2 size={14} className="animate-spin" aria-hidden />}
                            Confirm & record paid
                        </button>
                    </div>
                </div>
            </dialog>

            {/* Bulk Settle Confirm Dialog */}
            <dialog
                ref={bulkDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="bulk-dialog-title"
                onCancel={() => setBulkOpen(false)}
                onClose={() => setBulkOpen(false)}
                onClick={(e) => {
                    if (e.target === e.currentTarget) setBulkOpen(false);
                }}
            >
                <div className="admin-surface-card space-y-4 p-5">
                    <div>
                        <h2 id="bulk-dialog-title" className="admin-section-title">
                            Bulk settle {bulkCandidates.length} employees
                        </h2>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                            Total payout for {monthLabel}: <strong>{formatInr(bulkTotal)}</strong>
                        </p>
                    </div>

                    <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border text-sm" style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}>
                        {bulkCandidates.map((item) => (
                            <li key={item.row.employeeId} className="flex items-center justify-between px-3 py-2">
                                <span className="truncate" style={{ color: 'var(--store-ink)' }}>{item.row.fullName}</span>
                                <span className="font-semibold" style={{ color: 'var(--store-accent-ink)' }}>{formatInr(item.finalNet)}</span>
                            </li>
                        ))}
                    </ul>

                    <PaymentMetaFields
                        payMethod={payMethod}
                        setPayMethod={setPayMethod}
                        refId={refId}
                        setRefId={setRefId}
                        notes={notes}
                        setNotes={setNotes}
                        notifyStaff={notifyStaff}
                        setNotifyStaff={setNotifyStaff}
                        showMetadata={enhancementsReady}
                    />

                    <div className="flex justify-end gap-2 border-t pt-3" style={{ borderColor: 'var(--store-border)' }}>
                        <button type="button" onClick={() => setBulkOpen(false)} disabled={submitting} className="admin-btn-secondary">
                            Cancel
                        </button>
                        <button type="button" onClick={() => void handleConfirmBulkSettle()} disabled={submitting} className="admin-btn-primary disabled:opacity-60">
                            {submitting && <Loader2 size={14} className="animate-spin" aria-hidden />}
                            Settle all ({formatInr(bulkTotal)})
                        </button>
                    </div>
                </div>
            </dialog>

            {/* Delete Confirm Dialog */}
            <dialog
                ref={deleteDialogRef}
                className="admin-modal-dialog"
                aria-labelledby="payroll-delete-title"
                onCancel={() => setDeleteTarget(null)}
                onClose={() => setDeleteTarget(null)}
                onClick={(e) => {
                    if (e.target === e.currentTarget) setDeleteTarget(null);
                }}
            >
                <div className="admin-surface-card space-y-4 p-5">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={20} style={{ color: 'var(--store-negative)' }} className="mt-0.5 shrink-0" aria-hidden />
                        <div>
                            <h2 id="payroll-delete-title" className="admin-section-title">Delete payroll record?</h2>
                            {deleteTarget && (
                                <p className="mt-1 text-xs" style={{ color: 'var(--store-muted)' }}>
                                    Remove {deleteTarget.profiles?.full_name || 'staff member'}’s {typeLabel(deleteTarget.type).toLowerCase()} entry of {formatInr(deleteTarget.net_pay ?? 0)}. This also removes it from their payslips.
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 border-t pt-3" style={{ borderColor: 'var(--store-border)' }}>
                        <button type="button" onClick={() => setDeleteTarget(null)} disabled={submitting} className="admin-btn-secondary">
                            Cancel
                        </button>
                        <button type="button" onClick={() => void handleConfirmDelete()} disabled={submitting} className="admin-btn-danger disabled:opacity-60">
                            {submitting && <Loader2 size={14} className="animate-spin" aria-hidden />}
                            Delete record
                        </button>
                    </div>
                </div>
            </dialog>
        </div>
    );
}

interface PaymentMetaFieldsProps {
    payMethod: PaymentMethod;
    setPayMethod: (v: PaymentMethod) => void;
    refId: string;
    setRefId: (v: string) => void;
    notes: string;
    setNotes: (v: string) => void;
    notifyStaff: boolean;
    setNotifyStaff: (v: boolean) => void;
    showMetadata: boolean;
}

function PaymentMetaFields({
    payMethod,
    setPayMethod,
    refId,
    setRefId,
    notes,
    setNotes,
    notifyStaff,
    setNotifyStaff,
    showMetadata,
}: PaymentMetaFieldsProps) {
    return (
        <div className="space-y-3">
            {showMetadata && (
                <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                                Payment mode
                            </label>
                            <select
                                value={payMethod}
                                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                                className="w-full rounded-lg border px-3 text-sm"
                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                            >
                                <option value="upi">UPI</option>
                                <option value="bank">Bank transfer</option>
                                <option value="cash">Cash</option>
                                <option value="other">Other</option>
                            </select>
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                                Reference / UTR (optional)
                            </label>
                            <input
                                type="text"
                                maxLength={120}
                                value={refId}
                                onChange={(e) => setRefId(e.target.value)}
                                placeholder="e.g. UTR41234…"
                                className="w-full rounded-lg border px-3 text-sm"
                                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                            />
                        </div>
                    </div>
                    <div>
                        <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--store-secondary)' }}>
                            Notes (optional)
                        </label>
                        <input
                            type="text"
                            maxLength={500}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="e.g. Diwali incentive or cash handed at counter"
                            className="w-full rounded-lg border px-3 text-sm"
                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
                        />
                    </div>
                </>
            )}
            <label className="flex cursor-pointer items-center gap-2 text-xs" style={{ color: 'var(--store-secondary)' }}>
                <input
                    type="checkbox"
                    checked={notifyStaff}
                    onChange={(e) => setNotifyStaff(e.target.checked)}
                />
                <Bell size={13} aria-hidden />
                <span>Send push & in-app notification that payslip is ready</span>
            </label>
        </div>
    );
}
