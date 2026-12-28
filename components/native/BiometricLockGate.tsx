'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Fingerprint, Loader2, LogOut } from 'lucide-react';
import { readBiometricLock, verifyBiometricLock } from '@/lib/native/biometric-lock';
import { nativeFeedback } from '@/lib/native/experience';
import { isPublicInformationPath } from '@/lib/public-information-routes';
import AppBrand from '@/components/AppBrand';

const BACKGROUND_LOCK_DELAY_MS = 30_000;

/**
 * Optional on-device biometric / passkey lock overlay triggered on app resume
 * when the user explicitly enables it in their security settings.
 */
export default function BiometricLockGate() {
    const pathname = usePathname();
    const [locked, setLocked] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const hiddenAtRef = useRef<number | null>(null);

    const bypass =
        pathname === '/login' ||
        pathname === '/signout' ||
        pathname === '/attendance-station' ||
        isPublicInformationPath(pathname);

    const unlock = useCallback(async () => {
        if (verifying) return;
        setVerifying(true);
        setError(null);
        const result = await verifyBiometricLock();
        setVerifying(false);
        if (result.success) {
            nativeFeedback('success');
            setLocked(false);
        } else {
            nativeFeedback('error');
            setError(result.error);
        }
    }, [verifying]);

    useEffect(() => {
        if (bypass || typeof window === 'undefined') {
            setLocked(false);
            return;
        }

        const lockIfEnabled = () => {
            if (readBiometricLock()) {
                setLocked(true);
                setError(null);
            }
        };

        const onVisibility = () => {
            if (document.hidden) {
                hiddenAtRef.current = Date.now();
                return;
            }
            if (hiddenAtRef.current && Date.now() - hiddenAtRef.current >= BACKGROUND_LOCK_DELAY_MS) {
                lockIfEnabled();
            }
            hiddenAtRef.current = null;
        };

        const onResume = () => {
            lockIfEnabled();
        };

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('hrm:resume', onResume);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('hrm:resume', onResume);
        };
    }, [bypass]);

    if (bypass || !locked) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="biometric-lock-title"
            className="fixed inset-0 z-[400] flex flex-col items-center justify-center p-6 store-ui"
            style={{ background: 'var(--store-canvas)' }}
        >
            <div
                className="w-full max-w-sm space-y-6 rounded-2xl border p-7 text-center shadow-lg"
                style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
            >
                <div className="flex justify-center">
                    <AppBrand subtitle="App locked" />
                </div>

                <div
                    className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl"
                    style={{ background: 'var(--store-accent-soft)', color: 'var(--store-accent-ink)' }}
                >
                    <Fingerprint size={32} aria-hidden />
                </div>

                <div className="space-y-1">
                    <h2 id="biometric-lock-title" className="text-lg font-semibold" style={{ color: 'var(--store-ink)' }}>
                        Unlock to continue
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                        Use your device fingerprint or Face ID to resume.
                    </p>
                </div>

                {error && (
                    <p
                        role="alert"
                        className="rounded-lg border px-3 py-2 text-xs"
                        style={{
                            borderColor: 'var(--store-negative)',
                            background: 'var(--store-negative-soft)',
                            color: 'var(--store-negative)',
                        }}
                    >
                        {error}
                    </p>
                )}

                <div className="space-y-2.5">
                    <button
                        type="button"
                        disabled={verifying}
                        onClick={() => void unlock()}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-opacity disabled:opacity-60"
                        style={{ background: 'var(--store-accent)', color: 'var(--store-on-solid)' }}
                    >
                        {verifying ? <Loader2 size={17} className="animate-spin" aria-hidden /> : <Fingerprint size={17} aria-hidden />}
                        <span>{verifying ? 'Verifying…' : 'Unlock with biometrics'}</span>
                    </button>

                    <form action="/signout" method="post">
                        <button
                            type="submit"
                            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-medium"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'transparent',
                                color: 'var(--store-secondary)',
                            }}
                        >
                            <LogOut size={14} aria-hidden />
                            Sign out instead
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
