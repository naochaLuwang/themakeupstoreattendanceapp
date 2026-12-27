'use client';

import { useMemo, useState } from 'react';
import { Eraser, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';

export type ShiftPresetRow = Database['public']['Tables']['shift_presets']['Row'];

export function cleanPresetTime(value: string | null | undefined, fallback = '10:00'): string {
    if (!value) return fallback;
    if (value.includes('T')) return value.split('T')[1].slice(0, 5);
    if (value.includes(' ')) return value.split(' ')[1].slice(0, 5);
    return value.slice(0, 5);
}

export function formatPresetHours(start: string | null, end: string | null): string {
    const [sH, sM] = cleanPresetTime(start, '10:00').split(':').map(Number);
    const [eH, eM] = cleanPresetTime(end, '18:00').split(':').map(Number);
    if (Number.isNaN(sH) || Number.isNaN(eH)) return '';
    const diff = (eH + eM / 60) - (sH + sM / 60);
    const hours = diff > 0 ? diff : diff + 24;
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

export function getShiftTone(label: string): 'accent' | 'positive' | 'warning' | 'info' {
    const l = label.toLowerCase();
    if (l.includes('morning') || l.includes('open')) return 'warning';
    if (l.includes('day') || l.includes('full')) return 'positive';
    if (l.includes('sales') || l.includes('evening') || l.includes('close') || l.includes('closing')) return 'accent';
    return 'info';
}

interface ShiftPresetLibraryProps {
    presets: ShiftPresetRow[];
    activePresetId: string | null;
    onSelectPreset: (preset: ShiftPresetRow | null) => void;
    onPresetsChange: (presets: ShiftPresetRow[]) => void;
    disabled?: boolean;
}

export default function ShiftPresetLibrary({
    presets,
    activePresetId,
    onSelectPreset,
    onPresetsChange,
    disabled = false,
}: ShiftPresetLibraryProps) {
    const supabase = useMemo(() => createClient(), []);
    const [label, setLabel] = useState('');
    const [start, setStart] = useState('10:00');
    const [end, setEnd] = useState('18:00');
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const handleAdd = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const trimmed = label.trim();
        if (!trimmed) {
            toast.error('Enter a preset label.');
            return;
        }
        setSaving(true);
        const { data, error } = await supabase
            .from('shift_presets')
            .insert([{ label: trimmed, start_time: start, end_time: end }])
            .select('*')
            .single();
        setSaving(false);

        if (error || !data) {
            toast.error(error?.message || 'Could not add shift preset.');
            return;
        }
        const next = [...presets, data];
        onPresetsChange(next);
        onSelectPreset(data);
        setLabel('');
        toast.success(`Added “${trimmed}” to shift library.`);
    };

    const handleDelete = async (preset: ShiftPresetRow) => {
        setDeletingId(preset.id);
        const { error } = await supabase.from('shift_presets').delete().eq('id', preset.id);
        setDeletingId(null);

        if (error) {
            toast.error(error.message || 'Could not remove shift preset.');
            return;
        }
        onPresetsChange(presets.filter(item => item.id !== preset.id));
        if (activePresetId === preset.id) onSelectPreset(null);
        toast.success(`Removed “${preset.label || 'Preset'}”.`);
    };

    return (
        <aside aria-labelledby="shift-library-heading" className="admin-surface-card xl:sticky xl:top-[76px]">
            <div className="admin-surface-head">
                <div>
                    <h2 id="shift-library-heading" className="admin-section-title">Shift library</h2>
                    <p className="text-[12px] text-[var(--store-muted)] mt-0.5">Select a preset to paint on the calendar</p>
                </div>
            </div>

            <div className="p-4 space-y-5">
                {/* Active preset list */}
                <div className="space-y-1.5">
                    {presets.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[var(--store-border)] px-3 py-5 text-center text-[13px] text-[var(--store-muted)]">
                            No presets yet. Add your first shift block below.
                        </p>
                    ) : (
                        presets.map(preset => {
                            const selected = activePresetId === preset.id;
                            const name = preset.label || 'Shift';
                            const tone = getShiftTone(name);
                            const duration = formatPresetHours(preset.start_time, preset.end_time);
                            return (
                                <div
                                    key={preset.id}
                                    className={`flex items-center gap-2 rounded-lg border p-2 transition-colors ${
                                        selected
                                            ? 'border-[var(--store-accent)] bg-[var(--store-accent-soft)]'
                                            : 'border-[var(--store-border)] bg-[var(--store-surface)] hover:border-[var(--store-muted)]'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        disabled={disabled}
                                        onClick={() => onSelectPreset(preset)}
                                        aria-pressed={selected}
                                        className="flex flex-1 min-w-0 items-center justify-between gap-2 text-left px-1 py-0.5 disabled:opacity-60"
                                    >
                                        <span className="min-w-0">
                                            <span className="flex items-center gap-2">
                                                <span className={`admin-tone-dot admin-tone-dot-${tone}`} aria-hidden="true" />
                                                <span className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">{name}</span>
                                            </span>
                                            <span className="block text-[12px] text-[var(--store-muted)] mt-0.5">
                                                {cleanPresetTime(preset.start_time)} – {cleanPresetTime(preset.end_time)}
                                            </span>
                                        </span>
                                        {duration && (
                                            <span className="text-[12px] font-medium text-[var(--store-secondary)] shrink-0">
                                                {duration}
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={disabled || deletingId === preset.id}
                                        onClick={() => void handleDelete(preset)}
                                        aria-label={`Delete ${name} preset`}
                                        title={`Delete ${name}`}
                                        className="admin-icon-button w-9 h-9 hover:text-[var(--store-negative)] shrink-0"
                                    >
                                        {deletingId === preset.id
                                            ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
                                            : <Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />}
                                    </button>
                                </div>
                            );
                        })
                    )}

                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onSelectPreset(null)}
                        aria-pressed={activePresetId === null}
                        className={`w-full flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] font-medium transition-colors ${
                            activePresetId === null
                                ? 'border-[var(--store-negative)] bg-[var(--store-negative-soft)] text-[var(--store-negative)]'
                                : 'border-[var(--store-border)] bg-[var(--store-surface)] text-[var(--store-secondary)] hover:bg-[var(--store-raised)]'
                        }`}
                    >
                        <Eraser size={15} strokeWidth={1.6} aria-hidden="true" />
                        <span>Eraser (mark OFF)</span>
                    </button>
                </div>

                {/* Add Preset Form */}
                <form onSubmit={handleAdd} className="pt-4 border-t border-[var(--store-border)] space-y-3">
                    <p className="text-[12.5px] font-semibold text-[var(--store-ink)]">Add shift preset</p>
                    <div>
                        <label htmlFor="preset-label" className="block text-[12px] font-medium text-[var(--store-secondary)] mb-1">
                            Label
                        </label>
                        <input
                            id="preset-label"
                            type="text"
                            value={label}
                            onChange={event => setLabel(event.target.value)}
                            placeholder="e.g. Morning Shift"
                            maxLength={60}
                            disabled={saving}
                            className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13px] text-[var(--store-ink)]"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label htmlFor="preset-start" className="block text-[12px] font-medium text-[var(--store-secondary)] mb-1">
                                Start
                            </label>
                            <input
                                id="preset-start"
                                type="time"
                                value={start}
                                onChange={event => setStart(event.target.value)}
                                disabled={saving}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-2.5 py-2 text-[13px] text-[var(--store-ink)]"
                            />
                        </div>
                        <div>
                            <label htmlFor="preset-end" className="block text-[12px] font-medium text-[var(--store-secondary)] mb-1">
                                End
                            </label>
                            <input
                                id="preset-end"
                                type="time"
                                value={end}
                                onChange={event => setEnd(event.target.value)}
                                disabled={saving}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-2.5 py-2 text-[13px] text-[var(--store-ink)]"
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={saving || !label.trim()}
                        className="admin-btn-primary w-full disabled:opacity-50"
                    >
                        {saving ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                        <span>{saving ? 'Saving…' : 'Add preset'}</span>
                    </button>
                </form>
            </div>
        </aside>
    );
}
