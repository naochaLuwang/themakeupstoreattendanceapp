'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { dispatchAppRefresh, nativeFeedback } from '@/lib/native/experience';
import { isPublicInformationPath } from '@/lib/public-information-routes';

const PULL_THRESHOLD = 72;
const PULL_MAX = 108;

function isScrollableAncestor(element: Element | null): boolean {
    let node = element;
    while (node && node !== document.body && node !== document.documentElement) {
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 2 && node.scrollTop > 0) {
            return true;
        }
        node = node.parentElement;
    }
    return false;
}

/**
 * Global native-feel enhancements across web browsers and Capacitor WebViews:
 * - Offline / back-online status banner
 * - Pull-to-refresh gesture at top of page (router.refresh + hrm:refresh event)
 * - Subtle web haptic tap feedback (automatically skipped when Android APK plugin is active)
 * - Virtual keyboard detection attribute (data-keyboard-open) for mobile web/iOS
 */
export default function NativeShellEnhancements() {
    const pathname = usePathname();
    const router = useRouter();

    const [connectionState, setConnectionState] = useState<'online' | 'offline' | 'restored'>('online');
    const [pullDistance, setPullDistance] = useState<number>(0);
    const [refreshing, setRefreshing] = useState<boolean>(false);

    const pullStateRef = useRef<{ active: boolean; startY: number; armed: boolean }>({
        active: false,
        startY: 0,
        armed: false,
    });
    const restoredTimerRef = useRef<number | null>(null);
    const refreshTimerRef = useRef<number | null>(null);

    const disabledForRoute = pathname === '/attendance-station' || isPublicInformationPath(pathname);

    // 1. Offline / restored banner
    useEffect(() => {
        if (typeof window === 'undefined') return;

        const update = (connected: boolean) => {
            if (restoredTimerRef.current) {
                window.clearTimeout(restoredTimerRef.current);
                restoredTimerRef.current = null;
            }
            if (!connected) {
                setConnectionState('offline');
                nativeFeedback('error');
                return;
            }
            setConnectionState((prev) => {
                if (prev === 'offline') {
                    nativeFeedback('success');
                    restoredTimerRef.current = window.setTimeout(() => {
                        setConnectionState('online');
                    }, 2600);
                    return 'restored';
                }
                return 'online';
            });
        };

        if (navigator.onLine === false) {
            update(false);
        }

        const onOffline = () => update(false);
        const onOnline = () => update(true);
        const onNativeConnection = (event: Event) => {
            const detail = (event as CustomEvent<{ connected?: boolean }>).detail;
            if (typeof detail?.connected === 'boolean') {
                update(detail.connected);
            }
        };

        window.addEventListener('offline', onOffline);
        window.addEventListener('online', onOnline);
        window.addEventListener('hrm:connection', onNativeConnection);

        return () => {
            window.removeEventListener('offline', onOffline);
            window.removeEventListener('online', onOnline);
            window.removeEventListener('hrm:connection', onNativeConnection);
            if (restoredTimerRef.current) window.clearTimeout(restoredTimerRef.current);
        };
    }, []);

    // 2. Virtual keyboard detection for mobile web / iOS (Android APK sets data-native-keyboard)
    useEffect(() => {
        if (typeof window === 'undefined' || !window.visualViewport) return;
        const vv = window.visualViewport;
        const root = document.documentElement;

        const onResize = () => {
            const active = document.activeElement;
            const inputFocused = Boolean(active && active.matches('input,textarea,select,[contenteditable="true"]'));
            const shrunk = window.innerHeight - vv.height > 150;
            root.toggleAttribute('data-keyboard-open', inputFocused && shrunk);
        };

        vv.addEventListener('resize', onResize);
        document.addEventListener('focusout', onResize);
        return () => {
            vv.removeEventListener('resize', onResize);
            document.removeEventListener('focusout', onResize);
            root.removeAttribute('data-keyboard-open');
        };
    }, []);

    // 3. Subtle tap haptic feedback for mobile web/iOS browsers (APK already handles native clicks)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onClick = (event: MouseEvent) => {
            if (!event.isTrusted || !(event.target instanceof Element)) return;
            if (document.documentElement.classList.contains('hrm-native')) return;
            const control = event.target.closest('button,a,[role="button"],input[type="checkbox"],input[type="radio"]');
            if (!control) return;
            if (control.closest('[data-native-feedback="explicit"]')) return;
            if (control.matches(':disabled,[aria-disabled="true"]')) return;
            nativeFeedback('selection');
        };
        document.addEventListener('click', onClick, { capture: true, passive: true });
        return () => {
            document.removeEventListener('click', onClick, { capture: true });
        };
    }, []);

    // 4. Pull-to-refresh gesture at top of scrollable viewport
    useEffect(() => {
        if (disabledForRoute || typeof window === 'undefined') return;

        const onTouchStart = (event: TouchEvent) => {
            if (refreshing || event.touches.length !== 1) return;
            if (window.scrollY > 2) return;
            if (document.querySelector('dialog[open]')) return;
            const target = event.target instanceof Element ? event.target : null;
            if (!target) return;
            if (target.closest('input,textarea,select,[contenteditable="true"],.fc,.recharts-wrapper')) return;
            if (isScrollableAncestor(target)) return;
            pullStateRef.current = { active: true, startY: event.touches[0].clientY, armed: false };
        };

        const onTouchMove = (event: TouchEvent) => {
            const state = pullStateRef.current;
            if (!state.active || event.touches.length !== 1) return;
            const delta = event.touches[0].clientY - state.startY;
            if (delta <= 0 || window.scrollY > 2) {
                state.active = false;
                state.armed = false;
                setPullDistance(0);
                return;
            }
            const damped = Math.min(PULL_MAX, delta * 0.52);
            const armed = damped >= PULL_THRESHOLD;
            if (armed && !state.armed) {
                nativeFeedback('selection');
            }
            state.armed = armed;
            setPullDistance(damped);
        };

        const onTouchEnd = () => {
            const state = pullStateRef.current;
            if (!state.active) return;
            const shouldRefresh = state.armed;
            state.active = false;
            state.armed = false;

            if (!shouldRefresh) {
                setPullDistance(0);
                return;
            }

            nativeFeedback('impact');
            setRefreshing(true);
            setPullDistance(52);
            dispatchAppRefresh();
            router.refresh();

            if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
            refreshTimerRef.current = window.setTimeout(() => {
                setRefreshing(false);
                setPullDistance(0);
            }, 900);
        };

        window.addEventListener('touchstart', onTouchStart, { passive: true });
        window.addEventListener('touchmove', onTouchMove, { passive: true });
        window.addEventListener('touchend', onTouchEnd, { passive: true });
        window.addEventListener('touchcancel', onTouchEnd, { passive: true });

        return () => {
            window.removeEventListener('touchstart', onTouchStart);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchEnd);
            if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
        };
    }, [disabledForRoute, refreshing, router]);

    if (disabledForRoute && connectionState === 'online') {
        return null;
    }

    const showPull = !disabledForRoute && (pullDistance > 8 || refreshing);
    const armed = pullDistance >= PULL_THRESHOLD;

    return (
        <>
            {showPull && (
                <div
                    aria-hidden="true"
                    className="native-pull-indicator"
                    style={{
                        transform: `translate(-50%, ${Math.round(pullDistance - 48)}px)`,
                        opacity: refreshing ? 1 : Math.min(1, pullDistance / 48),
                    }}
                >
                    <RefreshCw
                        size={17}
                        className={refreshing ? 'animate-spin' : ''}
                        style={{
                            transform: refreshing ? undefined : `rotate(${Math.round(pullDistance * 2.4)}deg)`,
                            color: armed || refreshing ? 'var(--store-accent, #704858)' : 'var(--store-muted, #687064)',
                        }}
                    />
                </div>
            )}

            {connectionState !== 'online' && (
                <div
                    role="status"
                    aria-live="polite"
                    className="native-connection-banner"
                    data-state={connectionState}
                >
                    {connectionState === 'offline' ? (
                        <>
                            <WifiOff size={15} aria-hidden />
                            <span>You’re offline — changes may not save</span>
                        </>
                    ) : (
                        <>
                            <Wifi size={15} aria-hidden />
                            <span>Back online</span>
                        </>
                    )}
                </div>
            )}
        </>
    );
}
