'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function EmployeeError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('[employee-error]', error);
    }, [error]);

    return (
        <div
            role="alert"
            className="mx-auto mt-8 flex max-w-md flex-col items-center gap-3 rounded-2xl border p-8 text-center"
            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
        >
            <div
                className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ background: 'var(--store-negative-soft)', color: 'var(--store-negative)' }}
            >
                <AlertTriangle size={22} aria-hidden />
            </div>
            <h1 className="text-base font-semibold" style={{ color: 'var(--store-ink)' }}>
                Couldn’t load this screen
            </h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--store-muted)' }}>
                Please try again. If you’re offline, wait until your connection returns.
            </p>
            {error.digest && (
                <p className="font-mono text-[11px]" style={{ color: 'var(--store-muted)' }}>
                    Ref: {error.digest}
                </p>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <button
                    type="button"
                    onClick={() => reset()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-medium"
                    style={{ background: 'var(--store-accent)', color: 'var(--store-on-solid)' }}
                >
                    <RefreshCw size={15} aria-hidden />
                    Try again
                </button>
                <Link
                    href="/employee"
                    className="inline-flex min-h-[44px] items-center rounded-xl border px-4 text-sm font-medium"
                    style={{
                        borderColor: 'var(--store-border)',
                        background: 'var(--store-surface)',
                        color: 'var(--store-ink)',
                    }}
                >
                    Home
                </Link>
            </div>
        </div>
    );
}
