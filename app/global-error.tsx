'use client';

import { useEffect } from 'react';

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('[global-error]', error);
    }, [error]);

    return (
        <html lang="en">
            <body
                style={{
                    margin: 0,
                    minHeight: '100dvh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px',
                    background: '#f8f8f7',
                    color: '#252923',
                    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                }}
            >
                <div
                    style={{
                        width: '100%',
                        maxWidth: '420px',
                        padding: '28px',
                        borderRadius: '16px',
                        border: '1px solid #e1e3df',
                        background: '#ffffff',
                        textAlign: 'center',
                    }}
                >
                    <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>Something went wrong</h1>
                    <p style={{ marginTop: '8px', fontSize: '13.5px', color: '#687064', lineHeight: 1.5 }}>
                        An unexpected error interrupted this page. Try reloading — your saved data is safe.
                    </p>
                    {error.digest && (
                        <p style={{ marginTop: '8px', fontSize: '11px', color: '#687064', fontFamily: 'monospace' }}>
                            Ref: {error.digest}
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={() => reset()}
                        style={{
                            marginTop: '18px',
                            minHeight: '44px',
                            padding: '0 20px',
                            borderRadius: '10px',
                            border: 'none',
                            background: '#704858',
                            color: '#ffffff',
                            fontSize: '14px',
                            fontWeight: 500,
                            cursor: 'pointer',
                        }}
                    >
                        Try again
                    </button>
                </div>
            </body>
        </html>
    );
}
