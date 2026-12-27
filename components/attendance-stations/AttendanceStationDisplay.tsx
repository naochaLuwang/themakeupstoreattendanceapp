'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
    AlertTriangle,
    Loader2,
    Maximize2,
    Minimize2,
    RefreshCw,
    ShieldCheck,
    Sun,
    Unplug,
    Wifi,
    WifiOff,
} from 'lucide-react';
import AppBrand from '@/components/AppBrand';
import ThemeToggle from '@/components/ThemeToggle';
import StationQr from './StationQr';
import { stationDeadline, stationSeconds } from '@/lib/attendance/stations/clock';
import type { StationReply, StationSnapshot } from '@/lib/attendance/stations/types';

type Action = 'start' | 'status' | 'heartbeat' | 'issue' | 'forget';

type WakeLockSentinelLike = {
    release: () => Promise<void>;
    addEventListener: (type: 'release', listener: () => void) => void;
};

type NavigatorWithWakeLock = Navigator & {
    wakeLock?: {
        request: (type: 'screen') => Promise<WakeLockSentinelLike>;
    };
};

function formatStoreClock(epochMs: number): { time: string; date: string } {
    const d = new Date(epochMs);
    return {
        time: d.toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
        }),
        date: d.toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            weekday: 'short',
            day: 'numeric',
            month: 'short',
        }),
    };
}

export default function AttendanceStationDisplay({ stationId }: { stationId: string | null }) {
    const [snapshot, setSnapshot] = useState<StationSnapshot | null>(null);
    const [qr, setQr] = useState<{ value: string; deadline: number } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [needsPairing, setNeedsPairing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [online, setOnline] = useState(true);
    const [fullScreen, setFullScreen] = useState(false);
    const [canFullScreen, setCanFullScreen] = useState(false);
    const [awakeActive, setAwakeActive] = useState(false);
    const [now, setNow] = useState(0);
    const [wallClock, setWallClock] = useState<{ time: string; date: string } | null>(null);
    const [confirmUnpair, setConfirmUnpair] = useState(false);

    const active = useRef(false);
    const generation = useRef(0);
    const inFlight = useRef(false);
    const nextPoll = useRef(0);
    const nextIssue = useRef(Infinity);
    const issueId = useRef<string | null>(null);
    const lastSuccess = useRef<number | null>(null);
    const pairDeadline = useRef(0);
    const pairMaxSeconds = useRef(600);
    const controller = useRef<AbortController | null>(null);
    const state = useRef<StationSnapshot | null>(null);
    const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
    const unpairDialogRef = useRef<HTMLDialogElement>(null);

    const run = useCallback(async (action: Action) => {
        if (!stationId || inFlight.current || !navigator.onLine || document.hidden) return;
        inFlight.current = true;
        setBusy(true);
        const epoch = generation.current;
        const requestStarted = performance.now();
        const abort = new AbortController();
        controller.current = abort;
        const timeout = window.setTimeout(() => abort.abort(), 10000);
        if (action === 'issue' && !issueId.current) issueId.current = crypto.randomUUID();
        try {
            const response = await fetch(`/api/attendance/station/${action}`, {
                method: 'POST',
                cache: 'no-store',
                credentials: 'same-origin',
                signal: abort.signal,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ stationId, ...(action === 'issue' ? { requestId: issueId.current } : {}) }),
            });
            const result = (await response.json()) as StationReply<StationSnapshot>;
            if (!active.current || epoch !== generation.current || document.hidden) return;
            const received = performance.now();
            setNow(received);
            if (!result.success) {
                setError(result.error);
                nextPoll.current = received + 5000;
                if (response.status === 401 || response.status === 409) {
                    setQr(null);
                    setNeedsPairing(true);
                    state.current = null;
                    lastSuccess.current = null;
                    nextIssue.current = Infinity;
                    nextPoll.current = Infinity;
                    return;
                }
                if (result.code === 'RATE_LIMITED') {
                    nextIssue.current = received + (result.retryAfter || 5) * 1000;
                } else if (action === 'issue') {
                    issueId.current = null;
                    nextIssue.current = received + 1000;
                }
                return;
            }
            lastSuccess.current = received;
            setOnline(true);
            setError(null);
            setNeedsPairing(false);
            if (action === 'forget') {
                state.current = null;
                setSnapshot(null);
                setQr(null);
                setNeedsPairing(true);
                nextIssue.current = Infinity;
                nextPoll.current = Infinity;
                return;
            }
            const data = result.data;
            state.current = data;
            setSnapshot(data);
            nextPoll.current = received + (data.state === 'pending' ? 3000 : data.station.heartbeat_seconds * 1000);
            if (data.state === 'pending') {
                setQr(null);
                pairDeadline.current = stationDeadline(data.serverNow, data.device.pairing_expires_at, requestStarted, received);
                const totalRemaining = Math.max(60, stationSeconds(pairDeadline.current, received));
                if (totalRemaining > pairMaxSeconds.current || pairMaxSeconds.current === 600) {
                    pairMaxSeconds.current = totalRemaining;
                }
                nextIssue.current = Infinity;
            } else if (data.qrValue && data.expiresAt) {
                const deadline = stationDeadline(data.serverNow, data.expiresAt, requestStarted, received);
                setQr(deadline > received ? { value: data.qrValue, deadline } : null);
                nextIssue.current = deadline - (data.station.validity_seconds - data.station.refresh_seconds) * 1000;
                issueId.current = null;
            } else {
                nextIssue.current = received;
            }
        } catch {
            if (!active.current || epoch !== generation.current) return;
            setQr(null);
            setError('Could not reach the station. Reconnecting…');
            setOnline(false);
            nextPoll.current = performance.now() + 5000;
            nextIssue.current = performance.now() + 5000;
        } finally {
            window.clearTimeout(timeout);
            if (epoch === generation.current) {
                inFlight.current = false;
                if (active.current) setBusy(false);
            }
        }
    }, [stationId]);

    // Screen Wake Lock keeps store tablets awake while displaying the attendance QR.
    const acquireWakeLock = useCallback(async () => {
        const nav = navigator as NavigatorWithWakeLock;
        if (!nav.wakeLock || document.hidden || wakeLockRef.current) return;
        try {
            const sentinel = await nav.wakeLock.request('screen');
            if (!active.current) {
                void sentinel.release().catch(() => {});
                return;
            }
            wakeLockRef.current = sentinel;
            setAwakeActive(true);
            sentinel.addEventListener('release', () => {
                wakeLockRef.current = null;
                if (active.current) setAwakeActive(false);
            });
        } catch {
            setAwakeActive(false);
        }
    }, []);

    useEffect(() => {
        generation.current += 1;
        active.current = true;
        setOnline(navigator.onLine);
        setNow(performance.now());
        setWallClock(formatStoreClock(Date.now()));
        setCanFullScreen(Boolean(document.fullscreenEnabled));
        void run('status');
        void acquireWakeLock();

        const interval = window.setInterval(() => {
            const current = performance.now();
            setNow(current);
            if (!navigator.onLine || document.hidden || inFlight.current) return;
            if (state.current?.state === 'authorized' && current >= nextIssue.current) void run('issue');
            else if (current >= nextPoll.current) void run(state.current?.state === 'authorized' ? 'heartbeat' : 'status');
        }, 500);

        const clockTimer = window.setInterval(() => {
            setWallClock(formatStoreClock(Date.now()));
        }, 15_000);

        const reconnect = () => {
            setOnline(navigator.onLine);
            setQr(null);
            nextPoll.current = 0;
            if (navigator.onLine) void run('status');
        };
        const visibility = () => {
            setNow(performance.now());
            setQr(null);
            if (!document.hidden) {
                setWallClock(formatStoreClock(Date.now()));
                nextPoll.current = 0;
                void run('status');
                void acquireWakeLock();
            }
        };
        const full = () => setFullScreen(Boolean(document.fullscreenElement));

        window.addEventListener('online', reconnect);
        window.addEventListener('offline', reconnect);
        document.addEventListener('visibilitychange', visibility);
        document.addEventListener('fullscreenchange', full);

        return () => {
            active.current = false;
            generation.current += 1;
            controller.current?.abort();
            inFlight.current = false;
            window.clearInterval(interval);
            window.clearInterval(clockTimer);
            window.removeEventListener('online', reconnect);
            window.removeEventListener('offline', reconnect);
            document.removeEventListener('visibilitychange', visibility);
            document.removeEventListener('fullscreenchange', full);
            if (wakeLockRef.current) {
                void wakeLockRef.current.release().catch(() => {});
                wakeLockRef.current = null;
            }
        };
    }, [run, acquireWakeLock]);

    useEffect(() => {
        const dialog = unpairDialogRef.current;
        if (!dialog) return;
        if (confirmUnpair && !dialog.open) dialog.showModal();
        if (!confirmUnpair && dialog.open) dialog.close();
    }, [confirmUnpair]);

    const connected = online && lastSuccess.current !== null && now - lastSuccess.current < (snapshot?.station.offline_seconds || 60) * 1000;
    const seconds = qr ? stationSeconds(qr.deadline, now) : 0;
    const pairSeconds = stationSeconds(pairDeadline.current, now);
    const pairing = snapshot?.state === 'pending' && !needsPairing;
    const showQr = connected && !needsPairing && seconds > 0 && qr;

    return (
        <main className="station-shell store-ui">
            <header className="station-top">
                <AppBrand subtitle="Attendance station" />
                <div className="station-tools">
                    {wallClock && (
                        <div className="station-clock" aria-label={`Store time ${wallClock.time}, ${wallClock.date}`}>
                            <strong>{wallClock.time}</strong>
                            <span>{wallClock.date}</span>
                        </div>
                    )}
                    <ThemeToggle />
                    {canFullScreen && (
                        <button
                            type="button"
                            aria-label={fullScreen ? 'Exit full screen' : 'Enter full screen'}
                            title={fullScreen ? 'Exit full screen' : 'Enter full screen'}
                            onClick={() => {
                                if (document.fullscreenElement) {
                                    void document.exitFullscreen().catch(() => setError('Full screen is unavailable.'));
                                } else {
                                    void document.documentElement.requestFullscreen().catch(() => setError('Full screen is unavailable in this browser.'));
                                }
                            }}
                        >
                            {fullScreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                        </button>
                    )}
                </div>
            </header>

            <div className="station-main">
                <div className="station-copy">
                    <div className="station-status-row">
                        <div className="station-connection" data-connected={connected}>
                            {connected ? <Wifi size={15} aria-hidden="true" /> : <WifiOff size={15} aria-hidden="true" />}
                            <span>{connected ? 'Connected' : online ? 'Connecting…' : 'Offline'}</span>
                        </div>
                        {awakeActive && (
                            <span className="station-awake-pill" title="Screen wake lock is active">
                                <Sun size={13} aria-hidden="true" />
                                <span>Screen awake</span>
                            </span>
                        )}
                    </div>

                    <h1>{snapshot?.station.name || 'Set up this display'}</h1>
                    <p className="station-branch">{snapshot?.branchName || 'A secure attendance display for your branch'}</p>

                    <div className="station-instructions">
                        <ShieldCheck size={20} aria-hidden="true" />
                        <p>
                            {pairing
                                ? 'Open Administration → Attendance stations, choose Authorize display, and enter the code shown on screen.'
                                : snapshot?.scanEnabled
                                    ? 'Open the HRM app on your phone, go to Home → Smart Scan, and point the camera at the current QR code.'
                                    : 'Display setup mode. Employee scanning activates once Smart Scan is enabled for this branch.'}
                        </p>
                    </div>

                    {snapshot?.state === 'authorized' && !needsPairing && (
                        <p className="station-device-label">{snapshot.device.name} · Authorized display</p>
                    )}
                </div>

                <section className="station-code-panel" aria-label={pairing ? 'Display authorization' : 'Attendance QR'}>
                    {!stationId ? (
                        <div className="station-empty">
                            <ShieldCheck size={32} aria-hidden="true" />
                            <h2>Open a station link</h2>
                            <p>Copy or open the display link from Administration → Attendance stations.</p>
                        </div>
                    ) : pairing && pairSeconds > 0 ? (
                        <div className="station-pair">
                            <span className="station-pair-pill">Waiting for admin approval…</span>
                            <strong aria-label={`Pairing code ${snapshot.pairingCode}`}>
                                {snapshot.pairingCode?.slice(0, 4)} {snapshot.pairingCode?.slice(4)}
                            </strong>
                            <p>
                                Expires in {Math.floor(pairSeconds / 60)}:{String(pairSeconds % 60).padStart(2, '0')}
                            </p>
                            <progress
                                max={pairMaxSeconds.current}
                                value={Math.min(pairSeconds, pairMaxSeconds.current)}
                                aria-label="Pairing code validity remaining"
                            />
                        </div>
                    ) : showQr ? (
                        <>
                            <div className="station-qr-frame">
                                <StationQr value={showQr.value} />
                            </div>
                            <div className="station-expiration">
                                <span>Refreshes automatically</span>
                                <strong>{seconds}s</strong>
                            </div>
                            <progress
                                max={snapshot?.station.validity_seconds || 45}
                                value={seconds}
                                aria-label="QR validity remaining"
                            />
                        </>
                    ) : (
                        <div className="station-empty">
                            {busy
                                ? <Loader2 className="motion-safe:animate-spin" size={28} aria-hidden="true" />
                                : <ShieldCheck size={32} aria-hidden="true" />}
                            <h2>
                                {needsPairing || pairing
                                    ? 'Authorization needed'
                                    : snapshot
                                        ? 'Getting a fresh code…'
                                        : 'Pair this display'}
                            </h2>
                            <p>
                                {snapshot?.state === 'authorized' && !needsPairing
                                    ? 'Expired codes stay hidden while the connection recovers.'
                                    : 'An administrator approves each display once. No admin login needs to stay open on this device.'}
                            </p>
                            {(!snapshot || needsPairing || pairing) && (
                                <button
                                    type="button"
                                    className="station-primary"
                                    disabled={busy || !online}
                                    onClick={() => void run('start')}
                                >
                                    Authorize display
                                </button>
                            )}
                        </div>
                    )}
                </section>
            </div>

            {error && (
                <div className="station-error" role="alert">
                    <p>{error}</p>
                    <button
                        type="button"
                        disabled={busy || !online}
                        onClick={() => {
                            nextPoll.current = 0;
                            void run('status');
                        }}
                    >
                        <RefreshCw size={15} aria-hidden="true" />
                        <span>Retry connection</span>
                    </button>
                </div>
            )}

            <footer className="station-footer">
                <p>Codes are short-lived and bound to this branch.</p>
                {(snapshot || needsPairing) && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmUnpair(true)}
                    >
                        <Unplug size={15} aria-hidden="true" />
                        <span>Unpair display</span>
                    </button>
                )}
            </footer>

            <dialog
                ref={unpairDialogRef}
                className="station-dialog"
                aria-labelledby="unpair-dialog-title"
                onCancel={() => setConfirmUnpair(false)}
                onClose={() => setConfirmUnpair(false)}
                onClick={event => {
                    if (event.target === event.currentTarget) setConfirmUnpair(false);
                }}
            >
                <div className="station-dialog-card">
                    <div className="station-dialog-head">
                        <AlertTriangle size={20} className="station-dialog-icon" aria-hidden="true" />
                        <div>
                            <h2 id="unpair-dialog-title">Unpair this display?</h2>
                            <p>An administrator will need to authorize this device again before it can show attendance codes.</p>
                        </div>
                    </div>
                    <div className="station-dialog-actions">
                        <button type="button" onClick={() => setConfirmUnpair(false)}>Cancel</button>
                        <button
                            type="button"
                            className="station-danger"
                            onClick={() => {
                                setConfirmUnpair(false);
                                void run('forget');
                            }}
                        >
                            Unpair display
                        </button>
                    </div>
                </div>
            </dialog>
        </main>
    );
}
