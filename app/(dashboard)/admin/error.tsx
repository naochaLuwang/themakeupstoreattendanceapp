'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function AdminError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('[admin-error]', error);
    }, [error]);

    return (
        <div
            role="alert"
            className="admin-surface-card mx-auto flex max-w-md flex-col items-center gap-3 p-8 text-center"
        >
            <div
                className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ background: 'var(--store-negative-soft)', color: 'var(--store-negative)' }}
            >
                <AlertTriangle size={22} aria-hidden />
            </div>
            <h1 className="admin-section-title text-base">This page hit an error</h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--store-muted)' }}>
                Something unexpected happened while loading this section. Retry or head back to the overview.
            </p>
            {error.digest && (
                <p className="font-mono text-[11px]" style={{ color: 'var(--store-muted)' }}>
                    Ref: {error.digest}
                </p>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={() => reset()} className="admin-btn-primary">
                    <RefreshCw size={14} aria-hidden />
                    Retry
                </button>
                <Link href="/admin" className="admin-btn-secondary">
                    Overview
                </Link>
            </div>
        </div>
    );
}
