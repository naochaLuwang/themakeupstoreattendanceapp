'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getOperationsNotificationPreference, saveOperationsNotificationPreference } from '@/app/actions/store-ops/notifications';
import type { AttendanceAlertMode, OperationsNotificationPreference } from '@/lib/notifications/types';
import '@/components/notifications/notifications.css';

const time = (minutes: number | null) =>
    minutes === null ? '' : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const toMinutes = (value: string) => (value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null);

type InitialPreference = { enabled: boolean; push_enabled: boolean } & Partial<OperationsNotificationPreference>;

function normalizePreference(input: InitialPreference): OperationsNotificationPreference {
    return {
        enabled: input.enabled,
        push_enabled: input.push_enabled,
        attendance_mode: input.attendance_mode ?? 'all',
        quiet_start: input.quiet_start ?? null,
        quiet_end: input.quiet_end ?? null,
    };
}

export default function OperationsNotificationPreferences({
    userId,
    initial,
    attendanceAlerts = false,
}: {
    userId: string;
    initial?: InitialPreference;
    attendanceAlerts?: boolean;
}) {
    const [value, setValue] = useState<OperationsNotificationPreference | null>(initial ? normalizePreference(initial) : null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const version = useRef(0);
    const mutation = useRef(false);

    const load = useCallback(async () => {
        if (mutation.current) return;
        const current = ++version.current;
        try {
            const result = await getOperationsNotificationPreference(userId);
            if (current !== version.current) return;
            if (!result.success) throw new Error(result.error);
            setValue(result.data);
            setError(null);
        } catch {
            if (current === version.current) setError('Store notification settings could not be loaded. Try refreshing.');
        }
    }, [userId]);

    useEffect(() => {
        if (!initial) void load();
        const refresh = () => void load();
        window.addEventListener('hrm:operations-notification-preferences-updated', refresh);
        return () => {
            version.current += 1;
            window.removeEventListener('hrm:operations-notification-preferences-updated', refresh);
        };
    }, [load, initial]);

    return (
        <section className="notification-card">
            <div className="notification-card-heading">
                <div>
                    <h2>{attendanceAlerts ? 'Attendance and store updates' : 'Tasks and store updates'}</h2>
                    <p>
                        {attendanceAlerts
                            ? 'Get employee check-in, check-out and store alerts with optional quiet hours.'
                            : 'Choose in-app alerts and Android push for assigned tasks, approvals and other store updates.'}
                    </p>
                </div>
            </div>
            {error && (
                <div className="notification-error" role="alert">
                    <p>{error}</p>
                    <button type="button" disabled={pending} onClick={() => void load()}>
                        Refresh settings
                    </button>
                </div>
            )}
            {!value && !error && <p role="status">Loading store notification settings…</p>}
            {value && (
                <form
                    onSubmit={async event => {
                        event.preventDefault();
                        if (mutation.current) return;
                        mutation.current = true;
                        const current = ++version.current;
                        setPending(true);
                        setError(null);
                        setMessage(null);
                        try {
                            const result = await saveOperationsNotificationPreference(
                                value.enabled,
                                value.push_enabled,
                                userId,
                                attendanceAlerts
                                    ? {
                                          attendance_mode: value.attendance_mode,
                                          quiet_start: value.quiet_start,
                                          quiet_end: value.quiet_end,
                                      }
                                    : undefined,
                            );
                            if (current !== version.current) return;
                            if (!result.success) throw new Error(result.error);
                            setMessage('Store notification preferences saved.');
                        } catch (cause: unknown) {
                            if (current === version.current) {
                                setError(cause instanceof Error ? cause.message : 'Store notification preferences could not be saved. Try again.');
                            }
                        } finally {
                            mutation.current = false;
                            if (current === version.current) setPending(false);
                        }
                    }}
                >
                    <fieldset disabled={pending}>
                        <legend className="sr-only">Store notification preferences</legend>
                        <label className="notification-switch">
                            <span>{attendanceAlerts ? 'Receive attendance and store updates' : 'Receive task and store updates'}</span>
                            <input
                                type="checkbox"
                                checked={value.enabled}
                                onChange={event => setValue({ ...value, enabled: event.target.checked })}
                            />
                        </label>
                        <label className="notification-switch">
                            <span>Push updates to my registered Android devices</span>
                            <input
                                type="checkbox"
                                checked={value.push_enabled}
                                disabled={!value.enabled}
                                onChange={event => setValue({ ...value, push_enabled: event.target.checked })}
                            />
                        </label>
                        {attendanceAlerts && (
                            <>
                                <div className="notification-select-field">
                                    <label htmlFor="admin-attendance-mode">
                                        Check-in &amp; check-out alerts
                                        <span>Filter whether every clock-in/out or only exceptions alert you.</span>
                                    </label>
                                    <select
                                        id="admin-attendance-mode"
                                        disabled={!value.enabled}
                                        value={value.attendance_mode}
                                        onChange={event =>
                                            setValue({ ...value, attendance_mode: event.target.value as AttendanceAlertMode })
                                        }
                                    >
                                        <option value="all">All check-ins and check-outs</option>
                                        <option value="exceptions">Exceptions only (late ≥ 5m, early out, unscheduled)</option>
                                        <option value="off">Store operations only (pause check-in/out alerts)</option>
                                    </select>
                                </div>
                                <div className="notification-quiet">
                                    <p>
                                        Push quiet hours <span>India time · in-app log is still recorded</span>
                                    </p>
                                    <div>
                                        <label>
                                            From
                                            <input
                                                type="time"
                                                disabled={!value.enabled || !value.push_enabled}
                                                value={time(value.quiet_start)}
                                                onChange={event => setValue({ ...value, quiet_start: toMinutes(event.target.value) })}
                                            />
                                        </label>
                                        <label>
                                            Until
                                            <input
                                                type="time"
                                                disabled={!value.enabled || !value.push_enabled}
                                                value={time(value.quiet_end)}
                                                onChange={event => setValue({ ...value, quiet_end: toMinutes(event.target.value) })}
                                            />
                                        </label>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={!value.enabled || !value.push_enabled}
                                        onClick={() => setValue({ ...value, quiet_start: null, quiet_end: null })}
                                    >
                                        Clear quiet hours
                                    </button>
                                </div>
                            </>
                        )}
                    </fieldset>
                    <p className="notification-note">
                        Register each phone using Enable push notifications in the Android app and allow Android notification permission.
                    </p>
                    <button type="submit" className="notification-primary" disabled={pending}>
                        {pending ? 'Saving…' : 'Save store notification preferences'}
                    </button>
                </form>
            )}
            {message && (
                <p className="notification-notice" role="status">
                    {message}
                </p>
            )}
        </section>
    );
}
