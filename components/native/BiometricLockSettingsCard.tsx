'use client';

import { useEffect, useState } from 'react';
import { Fingerprint, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
    clearBiometricLock,
    enrollBiometricLock,
    isBiometricUnlockSupported,
    readBiometricLock,
} from '@/lib/native/biometric-lock';
import { nativeFeedback } from '@/lib/native/experience';

interface BiometricLockSettingsCardProps {
    userId: string;
    displayName: string;
}

export default function BiometricLockSettingsCard({
    userId,
    displayName,
}: BiometricLockSettingsCardProps) {
    const [supported, setSupported] = useState<boolean | null>(null);
    const [enabled, setEnabled] = useState(false);
    const [label, setLabel] = useState<string>('This device');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        void isBiometricUnlockSupported().then((ok) => {
            if (!active) return;
            setSupported(ok);
            const current = readBiometricLock();
            setEnabled(Boolean(current));
            if (current?.label) setLabel(current.label);
        });
        return () => {
            active = false;
        };
    }, []);

    const handleToggle = async () => {
        if (busy) return;
        setError(null);

        if (enabled) {
            clearBiometricLock();
            setEnabled(false);
            nativeFeedback('selection');
            toast.success('Biometric app lock disabled on this device.');
            return;
        }

        setBusy(true);
        const result = await enrollBiometricLock(userId, displayName);
        setBusy(false);

        if (!result.success) {
            nativeFeedback('error');
            setError(result.error);
            return;
        }

        const updated = readBiometricLock();
        setEnabled(true);
        if (updated?.label) setLabel(updated.label);
        nativeFeedback('success');
        toast.success('Biometric app lock enabled.');
    };

    return (
        <div
            className="space-y-3 rounded-xl border p-4"
            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                        style={{
                            background: enabled ? 'var(--store-positive-soft)' : 'var(--store-accent-soft)',
                            color: enabled ? 'var(--store-positive)' : 'var(--store-accent-ink)',
                        }}
                    >
                        {enabled ? <ShieldCheck size={18} aria-hidden /> : <Fingerprint size={18} aria-hidden />}
                    </div>
                    <div>
                        <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                            Fingerprint / Face ID lock
                        </p>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                            {supported === false
                                ? 'Not available on this device or browser.'
                                : enabled
                                  ? `Active on ${label}. Asks to verify when returning to the app.`
                                  : 'Optionally lock this app on resume using your phone’s biometrics.'}
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    disabled={supported !== true || busy}
                    onClick={() => void handleToggle()}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-opacity disabled:opacity-45"
                    style={
                        enabled
                            ? {
                                  borderColor: 'var(--store-border)',
                                  background: 'var(--store-canvas)',
                                  color: 'var(--store-secondary)',
                              }
                            : {
                                  borderColor: 'transparent',
                                  background: 'var(--store-accent)',
                                  color: 'var(--store-on-solid)',
                              }
                    }
                >
                    {busy && <Loader2 size={13} className="animate-spin" aria-hidden />}
                    <span>{enabled ? 'Turn off' : 'Enable'}</span>
                </button>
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
        </div>
    );
}
