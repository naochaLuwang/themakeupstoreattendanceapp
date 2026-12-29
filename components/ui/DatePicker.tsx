'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getAttendanceDate } from '@/lib/attendance/date';

const IST_TIME_ZONE = 'Asia/Kolkata';
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

export interface DatePickerProps {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    min?: string;
    max?: string;
    rangeStart?: string;
    rangeEnd?: string;
    clearable?: boolean;
    disabled?: boolean;
    /** Compact icon-only button trigger (e.g. header toolbar). */
    variant?: 'field' | 'icon';
    ariaLabel?: string;
}

function parseIstDate(iso: string): Date {
    return new Date(`${iso.slice(0, 10)}T00:00:00+05:30`);
}

function formatTriggerLabel(iso: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
    const parsed = parseIstDate(iso);
    if (!Number.isFinite(parsed.getTime())) return iso;
    return parsed.toLocaleDateString('en-IN', {
        timeZone: IST_TIME_ZONE,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function formatMonthTitle(year: number, monthIndex: number): string {
    const sample = new Date(Date.UTC(year, monthIndex, 15, 6, 30));
    return sample.toLocaleDateString('en-IN', {
        timeZone: IST_TIME_ZONE,
        month: 'long',
        year: 'numeric',
    });
}

function pad2(n: number): string {
    return String(n).padStart(2, '0');
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
    return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export default function DatePicker({
    id,
    value,
    onChange,
    label,
    placeholder = 'Select date',
    min,
    max,
    rangeStart,
    rangeEnd,
    clearable = false,
    disabled = false,
    variant = 'field',
    ariaLabel,
}: DatePickerProps) {
    const todayIst = getAttendanceDate();
    const [open, setOpen] = useState(false);

    const anchorIso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIst;
    const [viewYear, setViewYear] = useState(() => Number(anchorIso.slice(0, 4)));
    const [viewMonth, setViewMonth] = useState(() => Number(anchorIso.slice(5, 7)) - 1);

    const openPicker = () => {
        if (disabled) return;
        const target = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIst;
        setViewYear(Number(target.slice(0, 4)));
        setViewMonth(Number(target.slice(5, 7)) - 1);
        setOpen(true);
    };

    useEffect(() => {
        if (!open) return;
        const handleKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false);
            }
        };
        window.addEventListener('keydown', handleKey, true);
        return () => window.removeEventListener('keydown', handleKey, true);
    }, [open]);

    const shiftMonth = (delta: number) => {
        const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
        setViewYear(next.getUTCFullYear());
        setViewMonth(next.getUTCMonth());
    };

    const calendarCells = useMemo(() => {
        const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth, 1));
        // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
        const leadingBlanks = (firstDayUtc.getUTCDay() + 6) % 7;
        const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
        const cells: Array<{ iso: string; day: number } | null> = [];
        for (let i = 0; i < leadingBlanks; i += 1) cells.push(null);
        for (let d = 1; d <= daysInMonth; d += 1) {
            cells.push({ iso: toIsoDate(viewYear, viewMonth, d), day: d });
        }
        return cells;
    }, [viewYear, viewMonth]);

    const handleSelect = (iso: string) => {
        onChange(iso);
        setOpen(false);
    };

    const effectiveStart = rangeStart && rangeEnd && rangeStart <= rangeEnd ? rangeStart : null;
    const effectiveEnd = rangeStart && rangeEnd && rangeStart <= rangeEnd ? rangeEnd : null;
    const isTodayDisabled = Boolean((min && todayIst < min) || (max && todayIst > max));
    const displayValue = formatTriggerLabel(value);
    const dialogTitleId = id ? `${id}-calendar-title` : 'custom-date-picker-title';

    return (
        <>
            {variant === 'icon' ? (
                <button
                    id={id}
                    type="button"
                    disabled={disabled}
                    onClick={openPicker}
                    aria-label={ariaLabel || label || 'Pick date (IST)'}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-opacity hover:opacity-90 disabled:opacity-50"
                    style={{ background: 'var(--store-ink)', color: 'var(--store-surface)' }}
                >
                    <CalendarDays size={16} aria-hidden="true" />
                </button>
            ) : (
                <button
                    id={id}
                    type="button"
                    disabled={disabled}
                    onClick={openPicker}
                    aria-label={ariaLabel}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-xs font-medium outline-none transition-colors hover:opacity-95 disabled:opacity-50"
                    style={{
                        borderColor: 'var(--store-border)',
                        background: 'var(--store-canvas)',
                        color: value ? 'var(--store-ink)' : 'var(--store-muted)',
                    }}
                >
                    <span className="flex min-w-0 items-center gap-2">
                        <CalendarDays size={14} className="shrink-0" style={{ color: 'var(--store-muted)' }} aria-hidden="true" />
                        <span className="truncate">{displayValue || placeholder}</span>
                    </span>
                </button>
            )}

            {open && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={dialogTitleId}
                    className="fixed inset-0 z-[250] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
                    onClick={event => {
                        event.stopPropagation();
                        if (event.target === event.currentTarget) setOpen(false);
                    }}
                >
                    <div
                        className="w-full max-w-[360px] space-y-3.5 rounded-t-3xl border p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:pb-5"
                        style={{
                            borderColor: 'var(--store-border)',
                            background: 'var(--store-surface)',
                            color: 'var(--store-ink)',
                        }}
                        onClick={event => event.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <h3 id={dialogTitleId} className="text-base font-semibold" style={{ color: 'var(--store-ink)' }}>
                                    {label || 'Select date'}
                                </h3>
                                <p className="text-[11px]" style={{ color: 'var(--store-muted)' }}>
                                    Indian Standard Time (IST)
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Close calendar"
                                className="employee-icon-button"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Month Navigation */}
                        <div
                            className="flex items-center justify-between rounded-xl border p-1"
                            style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}
                        >
                            <button
                                type="button"
                                onClick={() => shiftMonth(-1)}
                                aria-label="Previous month"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
                                style={{ color: 'var(--store-ink)' }}
                            >
                                <ChevronLeft size={16} aria-hidden="true" />
                            </button>
                            <span className="text-sm font-semibold" style={{ color: 'var(--store-ink)' }}>
                                {formatMonthTitle(viewYear, viewMonth)}
                            </span>
                            <button
                                type="button"
                                onClick={() => shiftMonth(1)}
                                aria-label="Next month"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
                                style={{ color: 'var(--store-ink)' }}
                            >
                                <ChevronRight size={16} aria-hidden="true" />
                            </button>
                        </div>

                        {/* Weekday Row */}
                        <div className="grid grid-cols-7 gap-1 text-center">
                            {WEEKDAYS.map(day => (
                                <span
                                    key={day}
                                    className="py-1 text-[11px] font-medium"
                                    style={{ color: 'var(--store-muted)' }}
                                >
                                    {day}
                                </span>
                            ))}

                            {calendarCells.map((cell, idx) => {
                                if (!cell) return <span key={`blank-${idx}`} aria-hidden="true" />;
                                const isSelected = cell.iso === value;
                                const isToday = cell.iso === todayIst;
                                const isDisabled = Boolean((min && cell.iso < min) || (max && cell.iso > max));
                                const inRange = Boolean(effectiveStart && effectiveEnd && cell.iso >= effectiveStart && cell.iso <= effectiveEnd);
                                const isEndpoint = cell.iso === effectiveStart || cell.iso === effectiveEnd;

                                let bg = 'transparent';
                                let color = 'var(--store-ink)';
                                let border = 'transparent';

                                if (isSelected || isEndpoint) {
                                    bg = 'var(--store-ink)';
                                    color = 'var(--store-surface)';
                                } else if (inRange) {
                                    bg = 'var(--store-accent-soft)';
                                    color = 'var(--store-accent-ink)';
                                } else if (isToday) {
                                    border = 'var(--store-ink)';
                                }

                                return (
                                    <button
                                        key={cell.iso}
                                        type="button"
                                        disabled={isDisabled}
                                        onClick={() => handleSelect(cell.iso)}
                                        aria-label={formatTriggerLabel(cell.iso)}
                                        aria-pressed={isSelected}
                                        aria-current={isToday ? 'date' : undefined}
                                        className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border text-xs font-medium transition-colors disabled:opacity-30"
                                        style={{ background: bg, color, borderColor: border }}
                                    >
                                        {cell.day}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Quick Footer Actions */}
                        <div
                            className="flex items-center justify-between gap-2 border-t pt-3"
                            style={{ borderColor: 'var(--store-border)' }}
                        >
                            <button
                                type="button"
                                disabled={isTodayDisabled}
                                onClick={() => handleSelect(todayIst)}
                                className="rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors disabled:opacity-40"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-canvas)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                Today (IST)
                            </button>
                            {clearable && value && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onChange('');
                                        setOpen(false);
                                    }}
                                    className="rounded-xl px-3 py-2 text-xs font-medium"
                                    style={{ color: 'var(--store-muted)' }}
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
