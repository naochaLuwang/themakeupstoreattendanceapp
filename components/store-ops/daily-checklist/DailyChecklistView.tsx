'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    ArrowRight,
    Camera,
    Check,
    CheckCircle2,
    ClipboardCheck,
    Loader2,
    Moon,
    Play,
    RefreshCw,
    RotateCcw,
    Sun,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { runOperation } from '@/lib/store-ops/client-action';
import {
    completeChecklistItem,
    completeDailyChecklist,
    getTemplates,
    getTodayChecklist,
    reopenDailyChecklist,
    startDailyChecklist,
    uploadChecklistPhoto,
} from '@/app/actions/store-ops/daily-checklist';
import { getAttendanceDate } from '@/lib/attendance/date';
import ImageUpload from '@/components/store-ops/ImageUpload';
import StorePicker from '@/components/store-ops/StorePicker';

type ChecklistType = 'opening' | 'closing';

interface Template {
    id: string;
    name: string;
    type: ChecklistType;
    store_id: string | null;
    requires_photo?: boolean;
}

interface ChecklistItem {
    id: string;
    label: string;
    is_completed: boolean;
    completed_by: string | null;
    completed_at: string | null;
    photo_url: string | null;
    sort_order: number;
    profiles?: { full_name: string | null } | null;
}

interface Checklist {
    id: string;
    template_id: string;
    type: ChecklistType;
    date: string;
    status: string;
    completed_by: string | null;
    completed_at: string | null;
    photo_url: string | null;
    notes: string | null;
    checklist_templates?: { name: string | null; requires_photo: boolean | null } | null;
    daily_checklist_items: ChecklistItem[];
}

interface DailyChecklistViewProps {
    initialType: ChecklistType;
    defaultStoreId?: string;
    canChooseStore?: boolean;
}

function formatIstTime(iso: string | null): string {
    if (!iso) return '';
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    }).format(new Date(iso));
}

export default function DailyChecklistView({
    initialType,
    defaultStoreId = '',
    canChooseStore = false,
}: DailyChecklistViewProps) {
    const supabase = useMemo(() => createClient(), []);
    const [type, setType] = useState<ChecklistType>(initialType);
    const [storeId, setStoreId] = useState<string>(defaultStoreId);

    const [checklist, setChecklist] = useState<Checklist | null>(null);
    const [templates, setTemplates] = useState<Template[]>([]);
    const [otherDone, setOtherDone] = useState<boolean>(false);

    const [loading, setLoading] = useState<boolean>(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [startingId, setStartingId] = useState<string | null>(null);
    const [togglingIds, setTogglingIds] = useState<Set<string>>(new Set());
    const [completing, setCompleting] = useState<boolean>(false);
    const [reopening, setReopening] = useState<boolean>(false);
    const [showRestartOptions, setShowRestartOptions] = useState<boolean>(false);
    const [itemFilter, setItemFilter] = useState<'all' | 'remaining'>('all');
    const [confirmUncheckId, setConfirmUncheckId] = useState<string | null>(null);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);

    const [notes, setNotes] = useState<string>('');
    const [photos, setPhotos] = useState<string[]>([]);

    useEffect(() => {
        void supabase.auth.getUser().then(({ data }) => {
            if (data.user) setCurrentUserId(data.user.id);
        });
    }, [supabase]);

    const activeChecklistId = checklist?.id ?? null;
    const reqCounterRef = useRef(0);

    const loadState = useCallback(
        async (options?: { silent?: boolean }) => {
            const reqId = ++reqCounterRef.current;
            if (!options?.silent) setLoading(true);
            const otherType: ChecklistType = type === 'opening' ? 'closing' : 'opening';
            const scopedStore = storeId || undefined;

            try {
                const [todayData, otherData, allTemplates] = await Promise.all([
                    getTodayChecklist(type, scopedStore),
                    getTodayChecklist(otherType, scopedStore).catch(() => null),
                    getTemplates().catch(() => [] as Template[]),
                ]);

                if (reqId !== reqCounterRef.current) return;

                const parsedChecklist = todayData && !('error' in todayData) ? (todayData as unknown as Checklist) : null;
                setChecklist(parsedChecklist);
                setOtherDone(Boolean(otherData && 'status' in otherData && otherData.status === 'completed'));
                setTemplates(
                    (allTemplates as Template[]).filter(
                        (t) => t.type === type && (!scopedStore || !t.store_id || t.store_id === scopedStore),
                    ),
                );
                setLoadError(null);
            } catch {
                if (reqId !== reqCounterRef.current) return;
                setLoadError('Could not load today’s checklist. Check your connection and try again.');
            } finally {
                if (reqId === reqCounterRef.current && !options?.silent) {
                    setLoading(false);
                }
            }
        },
        [storeId, type],
    );

    useEffect(() => {
        setShowRestartOptions(false);
        setPhotos([]);
        setNotes('');
        void loadState();
    }, [loadState]);

    // Silent background refresh when another teammate ticks an item.
    useEffect(() => {
        if (!activeChecklistId) return;
        const channel = supabase
            .channel(`checklist_${activeChecklistId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'daily_checklist_items',
                    filter: `daily_checklist_id=eq.${activeChecklistId}`,
                },
                () => {
                    void loadState({ silent: true });
                },
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [activeChecklistId, loadState, supabase]);

    const handleStart = async (templateId: string) => {
        setStartingId(templateId);
        const result = await runOperation(() => startDailyChecklist(templateId, type));
        setStartingId(null);
        if (result.error) {
            toast.error(result.error);
            return;
        }
        setShowRestartOptions(false);
        setPhotos([]);
        setNotes('');
        await loadState();
    };

    const handleToggleItem = async (item: ChecklistItem, confirmed = false) => {
        if (togglingIds.has(item.id)) return;
        // Warn before accidentally unchecking a teammate's completed item.
        if (
            !confirmed &&
            item.is_completed &&
            item.completed_by &&
            currentUserId &&
            item.completed_by !== currentUserId
        ) {
            setConfirmUncheckId(item.id);
            return;
        }
        setConfirmUncheckId(null);
        const nextCompleted = !item.is_completed;
        const prevCompleted = item.is_completed;
        const prevAt = item.completed_at;
        const prevProfiles = item.profiles;

        // Instant optimistic update for smooth mobile feel.
        setTogglingIds((prev) => new Set(prev).add(item.id));
        setChecklist((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                daily_checklist_items: prev.daily_checklist_items.map((row) =>
                    row.id === item.id
                        ? {
                              ...row,
                              is_completed: nextCompleted,
                              completed_at: nextCompleted ? new Date().toISOString() : null,
                          }
                        : row,
                ),
            };
        });

        const result = await runOperation(() => completeChecklistItem(item.id));

        setTogglingIds((prev) => {
            const next = new Set(prev);
            next.delete(item.id);
            return next;
        });

        if (result.error) {
            // Roll back on failure.
            setChecklist((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    daily_checklist_items: prev.daily_checklist_items.map((row) =>
                        row.id === item.id
                            ? {
                                  ...row,
                                  is_completed: prevCompleted,
                                  completed_at: prevAt,
                                  profiles: prevProfiles,
                              }
                            : row,
                    ),
                };
            });
            toast.error(result.error);
            return;
        }

        // Sync confirmed server state silently.
        void loadState({ silent: true });
    };

    const handleComplete = async () => {
        if (!checklist) return;
        setCompleting(true);
        const result = await runOperation(() =>
            completeDailyChecklist(checklist.id, photos[0], notes.trim() || undefined),
        );
        setCompleting(false);
        if (result.error) {
            toast.error(result.error);
            return;
        }
        toast.success(
            allDone
                ? `${type === 'opening' ? 'Opening' : 'Closing'} checklist done!`
                : `Submitted ${doneCount} of ${totalCount} steps.`,
        );
        await loadState();
    };

    const handleReopen = async () => {
        if (!checklist || reopening) return;
        setReopening(true);
        const result = await runOperation(() => reopenDailyChecklist(checklist.id));
        setReopening(false);
        if (result.error) {
            toast.error(result.error);
            return;
        }
        toast.success('Checklist reopened for today.');
        await loadState();
    };

    const sortedItems = useMemo(
        () => [...(checklist?.daily_checklist_items ?? [])].sort((a, b) => a.sort_order - b.sort_order),
        [checklist?.daily_checklist_items],
    );
    const totalCount = sortedItems.length;
    const doneCount = sortedItems.filter((i) => i.is_completed).length;
    const remainingCount = totalCount - doneCount;
    const allDone = totalCount > 0 && remainingCount === 0;
    const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
    const requiresPhoto = Boolean(checklist?.checklist_templates?.requires_photo);
    const hasSavedPhoto = Boolean(photos.length > 0 || checklist?.photo_url);
    // Require photo proof only on final completion (all items checked).
    const photoMissing = requiresPhoto && allDone && !hasSavedPhoto;
    const canFinish = doneCount > 0 && !photoMissing && !completing;
    const canReopenToday = Boolean(checklist && checklist.status === 'completed' && checklist.date === getAttendanceDate());
    const contributors = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of sortedItems) {
            if (!item.is_completed) continue;
            const name = item.profiles?.full_name?.trim().split(/\s+/)[0] || 'Staff';
            counts.set(name, (counts.get(name) ?? 0) + 1);
        }
        return Array.from(counts.entries());
    }, [sortedItems]);
    const visibleItems = useMemo(
        () => (itemFilter === 'remaining' ? sortedItems.filter((i) => !i.is_completed) : sortedItems),
        [itemFilter, sortedItems],
    );
    const otherType: ChecklistType = type === 'opening' ? 'closing' : 'opening';
    const typeTitle = type === 'opening' ? 'Opening' : 'Closing';

    return (
        <div className="ops-checklist space-y-4 pb-6">
            {canChooseStore && (
                <div className="rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-3.5">
                    <StorePicker value={storeId} onChange={setStoreId} />
                </div>
            )}

            {/* Opening / Closing Switcher */}
            <div
                role="group"
                aria-label="Checklist type"
                className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-1"
            >
                {(['opening', 'closing'] as const).map((tab) => {
                    const active = type === tab;
                    const isDoneDot = (active && checklist?.status === 'completed') || (!active && otherDone);
                    return (
                        <button
                            key={tab}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setType(tab)}
                            className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors"
                            style={{
                                background: active ? 'var(--store-accent-soft)' : 'transparent',
                                color: active ? 'var(--store-accent-ink)' : 'var(--store-muted)',
                            }}
                        >
                            {tab === 'opening' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
                            <span>{tab === 'opening' ? 'Opening' : 'Closing'}</span>
                            {isDoneDot && (
                                <CheckCircle2
                                    size={14}
                                    aria-label="Completed today"
                                    style={{ color: 'var(--store-positive)' }}
                                />
                            )}
                        </button>
                    );
                })}
            </div>

            {loadError && (
                <div
                    role="alert"
                    className="flex items-center justify-between gap-3 rounded-xl border p-4 text-sm"
                    style={{
                        borderColor: 'var(--store-negative)',
                        background: 'var(--store-negative-soft)',
                        color: 'var(--store-negative)',
                    }}
                >
                    <span className="flex items-center gap-2">
                        <AlertCircle size={16} aria-hidden />
                        {loadError}
                    </span>
                    <button
                        type="button"
                        onClick={() => void loadState()}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border px-3 text-xs font-medium"
                        style={{
                            borderColor: 'var(--store-negative)',
                            background: 'var(--store-surface)',
                            color: 'var(--store-ink)',
                        }}
                    >
                        <RefreshCw size={13} aria-hidden />
                        Retry
                    </button>
                </div>
            )}

            {loading ? (
                <div className="space-y-3" aria-busy="true" aria-label="Loading checklist">
                    <div className="h-20 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                    <div className="h-14 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                    <div className="h-14 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                    <div className="h-14 animate-pulse rounded-xl" style={{ background: 'var(--store-raised)' }} />
                </div>
            ) : checklist?.status === 'completed' && !showRestartOptions ? (
                /* Completed State */
                <section className="space-y-4">
                    <div
                        className="rounded-2xl border p-6 text-center"
                        style={{
                            borderColor: allDone
                                ? 'color-mix(in srgb, var(--store-positive) 35%, var(--store-border))'
                                : 'color-mix(in srgb, var(--store-warning) 35%, var(--store-border))',
                            background: allDone ? 'var(--store-positive-soft)' : 'var(--store-warning-soft)',
                        }}
                    >
                        <div
                            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
                            style={{
                                background: allDone ? 'var(--store-positive)' : 'var(--store-warning)',
                                color: 'var(--store-on-solid)',
                            }}
                        >
                            <Check size={24} strokeWidth={2.2} aria-hidden />
                        </div>
                        <h2
                            className="text-lg font-semibold"
                            style={{ color: allDone ? 'var(--store-positive)' : 'var(--store-warning)' }}
                        >
                            {allDone ? `${typeTitle} checklist done` : `${typeTitle} progress submitted`}
                        </h2>
                        <p className="mt-1 text-sm" style={{ color: 'var(--store-secondary)' }}>
                            {doneCount} of {totalCount} steps finished
                            {checklist.completed_at ? ` at ${formatIstTime(checklist.completed_at)}` : ''}
                        </p>
                        {!allDone && (
                            <p className="mt-1 text-xs" style={{ color: 'var(--store-muted)' }}>
                                {remainingCount} remaining — reopen below to continue today.
                            </p>
                        )}
                        {contributors.length > 0 && (
                            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                                {contributors.map(([name, count]) => (
                                    <span
                                        key={name}
                                        className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                        style={{ background: 'var(--store-surface)', color: 'var(--store-secondary)' }}
                                    >
                                        {name} ({count})
                                    </span>
                                ))}
                            </div>
                        )}
                        {checklist.notes && (
                            <p
                                className="mx-auto mt-3 max-w-sm rounded-lg px-3 py-2 text-xs"
                                style={{ background: 'var(--store-surface)', color: 'var(--store-secondary)' }}
                            >
                                “{checklist.notes}”
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                        {canReopenToday && (
                            <button
                                type="button"
                                disabled={reopening}
                                onClick={() => void handleReopen()}
                                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium disabled:opacity-60"
                                style={{
                                    borderColor: 'var(--store-border)',
                                    background: 'var(--store-surface)',
                                    color: 'var(--store-ink)',
                                }}
                            >
                                {reopening ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <RotateCcw size={15} aria-hidden />}
                                <span>{reopening ? 'Reopening…' : 'Reopen checklist'}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setType(otherType)}
                            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium"
                            style={{ background: 'var(--store-accent)', color: 'var(--store-on-solid)' }}
                        >
                            <span>Open {otherType} checklist</span>
                            <ArrowRight size={16} aria-hidden />
                        </button>
                    </div>
                </section>
            ) : !checklist || checklist.status !== 'in_progress' || showRestartOptions ? (
                /* Start State (Super simple: 1 big button when there is 1 template!) */
                <section className="space-y-3">
                    {templates.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-[var(--store-border)] bg-[var(--store-surface)] px-6 py-12 text-center">
                            <ClipboardCheck size={30} className="mx-auto mb-3 text-[var(--store-muted)] opacity-60" aria-hidden />
                            <p className="text-sm font-medium text-[var(--store-ink)]">
                                No {type} checklist ready yet
                            </p>
                            <p className="mt-1 text-xs text-[var(--store-muted)]">
                                Ask your manager to add an {type} template for your store.
                            </p>
                        </div>
                    ) : templates.length === 1 ? (
                        <div className="rounded-2xl border border-[var(--store-border)] bg-[var(--store-surface)] p-6 text-center space-y-4">
                            <div
                                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                                style={{ background: 'var(--store-accent-soft)', color: 'var(--store-accent-ink)' }}
                            >
                                {type === 'opening' ? <Sun size={22} aria-hidden /> : <Moon size={22} aria-hidden />}
                            </div>
                            <div>
                                <h2 className="text-base font-semibold text-[var(--store-ink)]">
                                    {templates[0].name}
                                </h2>
                                <p className="mt-1 text-xs text-[var(--store-muted)]">
                                    {templates[0].requires_photo
                                        ? 'Photo proof required at the end.'
                                        : 'Tap each task as you complete it.'}
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={startingId === templates[0].id}
                                onClick={() => void handleStart(templates[0].id)}
                                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-opacity disabled:opacity-60"
                                style={{ background: 'var(--store-accent)', color: 'var(--store-on-solid)' }}
                            >
                                {startingId === templates[0].id ? (
                                    <Loader2 size={18} className="animate-spin" aria-hidden />
                                ) : (
                                    <Play size={16} aria-hidden />
                                )}
                                <span>{startingId === templates[0].id ? 'Starting…' : `Start ${type} checklist`}</span>
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            <p className="px-1 text-xs font-medium text-[var(--store-muted)]">
                                Choose today’s {type} checklist
                            </p>
                            {templates.map((tpl) => {
                                const starting = startingId === tpl.id;
                                return (
                                    <button
                                        key={tpl.id}
                                        type="button"
                                        disabled={Boolean(startingId)}
                                        onClick={() => void handleStart(tpl.id)}
                                        className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] px-4 py-3 text-left transition-colors hover:bg-[var(--store-raised)] disabled:opacity-60"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium text-[var(--store-ink)]">
                                                {tpl.name}
                                            </p>
                                            {tpl.requires_photo && (
                                                <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--store-muted)]">
                                                    <Camera size={12} aria-hidden />
                                                    Photo required
                                                </p>
                                            )}
                                        </div>
                                        {starting ? (
                                            <Loader2 size={18} className="shrink-0 animate-spin text-[var(--store-accent-ink)]" aria-hidden />
                                        ) : (
                                            <Play size={16} className="shrink-0 text-[var(--store-accent-ink)]" aria-hidden />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {showRestartOptions && checklist?.status === 'completed' && (
                        <button
                            type="button"
                            onClick={() => setShowRestartOptions(false)}
                            className="w-full py-2 text-center text-xs font-medium text-[var(--store-muted)] hover:underline"
                        >
                            Cancel
                        </button>
                    )}
                </section>
            ) : (
                /* Active In-Progress Checklist */
                <div className="space-y-4">
                    {/* Compact Progress Bar + Contributors + Filter */}
                    <section className="space-y-2.5 rounded-xl border border-[var(--store-border)] bg-[var(--store-surface)] p-4">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[var(--store-ink)]">
                                {allDone ? 'All steps done!' : `${doneCount} of ${totalCount} done`}
                            </p>
                            <span
                                className="text-xs font-medium"
                                style={{ color: allDone ? 'var(--store-positive)' : 'var(--store-muted)' }}
                            >
                                {allDone ? 'Ready to finish' : `${remainingCount} left`}
                            </span>
                        </div>
                        <div
                            className="h-2 w-full overflow-hidden rounded-full"
                            style={{ background: 'var(--store-raised)' }}
                            role="progressbar"
                            aria-valuenow={progressPct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`${typeTitle} checklist progress`}
                        >
                            <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                    width: `${progressPct}%`,
                                    background: allDone ? 'var(--store-positive)' : 'var(--store-accent)',
                                }}
                            />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {contributors.map(([name, count]) => (
                                    <span
                                        key={name}
                                        className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                        style={{ background: 'var(--store-raised)', color: 'var(--store-secondary)' }}
                                    >
                                        {name} ({count})
                                    </span>
                                ))}
                            </div>
                            <div className="inline-flex rounded-lg border border-[var(--store-border)] p-0.5 text-[11px] font-medium">
                                <button
                                    type="button"
                                    aria-pressed={itemFilter === 'all'}
                                    onClick={() => setItemFilter('all')}
                                    className="rounded-md px-2.5 py-1 transition-colors"
                                    style={itemFilter === 'all' ? { background: 'var(--store-ink)', color: 'var(--store-surface)' } : { color: 'var(--store-muted)' }}
                                >
                                    All
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={itemFilter === 'remaining'}
                                    onClick={() => setItemFilter('remaining')}
                                    className="rounded-md px-2.5 py-1 transition-colors"
                                    style={itemFilter === 'remaining' ? { background: 'var(--store-ink)', color: 'var(--store-surface)' } : { color: 'var(--store-muted)' }}
                                >
                                    Remaining ({remainingCount})
                                </button>
                            </div>
                        </div>
                    </section>

                    {/* Big Thumb-Friendly Task List */}
                    <ul className="space-y-2" aria-label={`${typeTitle} checklist tasks`}>
                        {visibleItems.map((item) => {
                            const busy = togglingIds.has(item.id);
                            const doneBy = item.profiles?.full_name?.trim();
                            const confirmingUncheck = confirmUncheckId === item.id;
                            return (
                                <li key={item.id} className="space-y-1.5">
                                    <button
                                        type="button"
                                        onClick={() => void handleToggleItem(item)}
                                        aria-pressed={item.is_completed}
                                        className="flex min-h-[58px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition-colors active:scale-[0.99]"
                                        style={{
                                            borderColor: item.is_completed
                                                ? 'color-mix(in srgb, var(--store-positive) 40%, var(--store-border))'
                                                : 'var(--store-border)',
                                            background: item.is_completed
                                                ? 'var(--store-positive-soft)'
                                                : 'var(--store-surface)',
                                        }}
                                    >
                                        <span
                                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                                            style={{
                                                borderColor: item.is_completed
                                                    ? 'var(--store-positive)'
                                                    : 'var(--store-muted)',
                                                background: item.is_completed ? 'var(--store-positive)' : 'transparent',
                                                color: 'var(--store-on-solid)',
                                            }}
                                            aria-hidden
                                        >
                                            {busy ? (
                                                <Loader2 size={12} className="animate-spin" />
                                            ) : item.is_completed ? (
                                                <Check size={14} strokeWidth={2.5} />
                                            ) : null}
                                        </span>

                                        <div className="min-w-0 flex-1">
                                            <p
                                                className={`text-[15px] leading-snug ${item.is_completed ? 'line-through' : 'font-medium'}`}
                                                style={{
                                                    color: item.is_completed
                                                        ? 'var(--store-positive)'
                                                        : 'var(--store-ink)',
                                                }}
                                            >
                                                {item.label}
                                            </p>
                                            {item.is_completed && item.completed_at && (
                                                <p className="mt-0.5 text-xs" style={{ color: 'var(--store-secondary)' }}>
                                                    {doneBy ? `${doneBy} · ` : ''}
                                                    {formatIstTime(item.completed_at)}
                                                </p>
                                            )}
                                        </div>
                                    </button>
                                    {confirmingUncheck && (
                                        <div
                                            className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
                                            style={{
                                                borderColor: 'color-mix(in srgb, var(--store-warning) 35%, var(--store-border))',
                                                background: 'var(--store-warning-soft)',
                                                color: 'var(--store-warning)',
                                            }}
                                        >
                                            <span>Uncheck {doneBy || 'teammate'}’s step?</span>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => void handleToggleItem(item, true)}
                                                    className="rounded-lg px-2.5 py-1 font-semibold"
                                                    style={{ background: 'var(--store-warning)', color: 'var(--store-on-solid)' }}
                                                >
                                                    Uncheck
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmUncheckId(null)}
                                                    className="rounded-lg px-2 py-1 font-medium"
                                                    style={{ color: 'var(--store-ink)' }}
                                                >
                                                    Keep
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                        {itemFilter === 'remaining' && visibleItems.length === 0 && (
                            <li className="rounded-xl border border-dashed border-[var(--store-border)] py-6 text-center text-xs text-[var(--store-muted)]">
                                All steps are checked!
                            </li>
                        )}
                    </ul>

                    {/* Finish Step (always visible at bottom — clear photo + notes + CTA) */}
                    <section className="space-y-4 rounded-2xl border border-[var(--store-border)] bg-[var(--store-surface)] p-4">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-sm font-medium text-[var(--store-ink)]">
                                    <Camera size={15} aria-hidden />
                                    Photo proof
                                </span>
                                <span
                                    className="rounded-md px-2 py-0.5 text-xs font-medium"
                                    style={{
                                        background: requiresPhoto && allDone
                                            ? 'var(--store-warning-soft)'
                                            : 'var(--store-raised)',
                                        color: requiresPhoto && allDone
                                            ? 'var(--store-warning)'
                                            : 'var(--store-muted)',
                                    }}
                                >
                                    {requiresPhoto ? (allDone ? 'Required' : 'On final finish') : 'Optional'}
                                </span>
                            </div>
                            {checklist?.photo_url && photos.length === 0 && (
                                <div className="flex items-center gap-3 rounded-xl border border-[var(--store-border)] bg-[var(--store-canvas)] p-2.5 text-xs">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={checklist.photo_url}
                                        alt="Previously uploaded checklist photo"
                                        className="h-12 w-12 rounded-lg object-cover"
                                    />
                                    <p className="text-[var(--store-secondary)]">
                                        Saved photo kept from earlier. Upload a new one only to replace it.
                                    </p>
                                </div>
                            )}
                            <ImageUpload
                                images={photos}
                                onChange={setPhotos}
                                maxImages={1}
                                uploadAction={uploadChecklistPhoto}
                            />
                        </div>

                        <div>
                            <label htmlFor="checklist-notes" className="mb-1 block text-xs font-medium text-[var(--store-secondary)]">
                                Notes (optional)
                            </label>
                            <textarea
                                id="checklist-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Any issue to flag for your manager?"
                                rows={2}
                                className="w-full resize-none rounded-xl border border-[var(--store-border)] bg-[var(--store-canvas)] px-3.5 py-2.5 text-sm text-[var(--store-ink)] outline-none focus:border-[var(--store-accent)]"
                            />
                        </div>

                        <button
                            type="button"
                            disabled={!canFinish}
                            onClick={() => void handleComplete()}
                            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-opacity disabled:opacity-50"
                            style={{
                                background: canFinish
                                    ? allDone ? 'var(--store-positive)' : 'var(--store-accent)'
                                    : 'var(--store-raised)',
                                color: canFinish ? 'var(--store-on-solid)' : 'var(--store-muted)',
                            }}
                        >
                            {completing ? (
                                <Loader2 size={18} className="animate-spin" aria-hidden />
                            ) : (
                                <Check size={18} aria-hidden />
                            )}
                            <span>
                                {completing
                                    ? 'Saving…'
                                    : doneCount === 0
                                      ? 'Check at least 1 step to submit'
                                      : photoMissing
                                        ? 'Add photo proof to submit'
                                        : allDone
                                          ? `Finish ${type} checklist`
                                          : `Submit progress (${doneCount}/${totalCount})`}
                            </span>
                        </button>
                        {doneCount > 0 && !allDone && (
                            <p className="text-center text-xs text-[var(--store-muted)]">
                                Teammates can reopen today’s checklist to finish the remaining {remainingCount} step{remainingCount === 1 ? '' : 's'}.
                            </p>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
