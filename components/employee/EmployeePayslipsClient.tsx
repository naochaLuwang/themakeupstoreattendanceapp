'use client';

import { CalendarDays, FileDown } from 'lucide-react';
import { formatMonthLabel } from '@/lib/admin/consolidated-report';
import {
    PAYMENT_METHOD_LABELS,
    formatInr,
    recordMonthKey,
    type SharedPayrollRecord,
} from '@/lib/admin/payroll';
import { downloadPayslipPdf } from '@/lib/admin/payslip-pdf';

function typeLabel(type: SharedPayrollRecord['type']): string {
    if (type === 'advance') return 'Advance';
    if (type === 'bonus') return 'Bonus';
    return 'Salary';
}

export default function EmployeePayslipsClient({ history }: { history: SharedPayrollRecord[] }) {
    if (history.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-12 mt-4 text-center">
                <CalendarDays size={32} className="mb-4 text-[var(--store-muted)] opacity-50" aria-hidden />
                <p className="text-sm font-medium text-[var(--store-ink)]">No payslips yet</p>
                <p className="mt-2 text-sm text-[var(--store-muted)]">
                    Your payslips will appear here once payroll is settled.
                </p>
            </div>
        );
    }

    return (
        <div className="employee-payslip-list grid grid-cols-1 gap-4">
            {history.map((rec) => {
                const pKey = recordMonthKey(rec);
                const periodLabel = pKey ? formatMonthLabel(pKey) : 'Pay period';
                return (
                    <div
                        key={rec.id}
                        className="employee-payslip-record flex items-center justify-between gap-4 rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-5"
                    >
                        <div className="min-w-0">
                            <p className="text-base font-medium text-[var(--store-ink)]">{periodLabel}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <span
                                    className="rounded px-2 py-0.5 text-xs font-medium"
                                    style={{
                                        background: 'var(--store-accent-soft)',
                                        color: 'var(--store-accent-ink)',
                                    }}
                                >
                                    {typeLabel(rec.type)}
                                </span>
                                <span className="text-sm font-semibold text-[var(--store-ink)]">
                                    {formatInr(rec.net_pay ?? 0)}
                                </span>
                                {rec.payment_method && (
                                    <span className="text-xs text-[var(--store-muted)]">
                                        · {PAYMENT_METHOD_LABELS[rec.payment_method] ?? rec.payment_method}
                                    </span>
                                )}
                                {rec.reference_id && (
                                    <span className="font-mono text-[11px] text-[var(--store-muted)]">
                                        Ref: {rec.reference_id}
                                    </span>
                                )}
                            </div>
                            {rec.notes && (
                                <p className="mt-1.5 text-xs text-[var(--store-muted)]">{rec.notes}</p>
                            )}
                        </div>
                        <button
                            type="button"
                            aria-label={`Download payslip for ${periodLabel}`}
                            onClick={() => downloadPayslipPdf(rec, history)}
                            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors"
                            style={{
                                background: 'var(--store-accent-soft)',
                                color: 'var(--store-accent-ink)',
                            }}
                        >
                            <FileDown size={18} aria-hidden />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
