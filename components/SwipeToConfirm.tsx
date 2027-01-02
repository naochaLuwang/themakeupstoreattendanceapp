'use client';

import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import styles from './SwipeToConfirm.module.css';
import { nativeFeedback } from '@/lib/native/experience';

type SwipeToConfirmProps = {
    label: string;
    busyLabel?: string;
    disabled?: boolean;
    busy?: boolean;
    variant?: 'start' | 'end';
    onConfirm: () => Promise<void>;
};

const COMMIT_RATIO = 0.82;

export default function SwipeToConfirm({
    label,
    busyLabel = 'Saving attendance…',
    disabled = false,
    busy = false,
    variant = 'start',
    onConfirm,
}: SwipeToConfirmProps) {
    const helpId = useId();
    const trackRef = useRef<HTMLDivElement>(null);
    const handleRef = useRef<HTMLButtonElement>(null);
    const dragRef = useRef<{
        mode: 'pointer' | 'touch';
        id: number;
        startX: number;
        distance: number;
        max: number;
        armed: boolean;
    } | null>(null);
    const confirmingRef = useRef(false);
    const [offset, setOffset] = useState(0);
    const [dragging, setDragging] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const blocked = disabled || busy || confirming;

    const confirm = useCallback(async () => {
        if (disabled || busy || confirmingRef.current) return;
        confirmingRef.current = true;
        setConfirming(true);
        nativeFeedback('impact');
        try {
            await onConfirm();
        } finally {
            confirmingRef.current = false;
            setConfirming(false);
            setOffset(0);
        }
    }, [busy, disabled, onConfirm]);

    const resetDrag = useCallback(() => {
        dragRef.current = null;
        setDragging(false);
        setOffset(0);
    }, []);

    // Track drags on window so iOS Safari / WKWebView never drops or freezes the handle
    // when the thumb leaves the button bounds or fires synthetic pointercancel events.
    useEffect(() => {
        const updateDistance = (clientX: number) => {
            const drag = dragRef.current;
            if (!drag) return;
            drag.distance = Math.max(0, Math.min(drag.max, clientX - drag.startX));
            const armed = drag.distance >= drag.max * COMMIT_RATIO;
            if (armed && !drag.armed) nativeFeedback('selection');
            drag.armed = armed;
            setOffset(drag.distance);
        };

        const finish = () => {
            const drag = dragRef.current;
            if (!drag) return;
            const complete = drag.distance >= drag.max * COMMIT_RATIO;
            dragRef.current = null;
            setDragging(false);
            if (complete) {
                setOffset(drag.max);
                void confirm();
            } else {
                setOffset(0);
            }
        };

        const onPointerMove = (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.mode !== 'pointer' || event.pointerId !== drag.id) return;
            updateDistance(event.clientX);
        };

        const onPointerUp = (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.mode !== 'pointer' || event.pointerId !== drag.id) return;
            finish();
        };

        const onPointerCancel = (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.mode !== 'pointer' || event.pointerId !== drag.id) return;
            resetDrag();
        };

        const onTouchMove = (event: TouchEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.mode !== 'touch') return;
            const touch = Array.from(event.touches).find(t => t.identifier === drag.id);
            if (!touch) return;
            // Prevent iOS Safari / WKWebView from hijacking the swipe for scrolling or back navigation.
            if (event.cancelable) event.preventDefault();
            updateDistance(touch.clientX);
        };

        const onTouchEnd = (event: TouchEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.mode !== 'touch') return;
            const ended = Array.from(event.changedTouches).some(t => t.identifier === drag.id);
            if (!ended) return;
            finish();
        };

        const onTouchCancel = () => {
            if (dragRef.current?.mode === 'touch') resetDrag();
        };

        const onWindowBlur = () => {
            if (dragRef.current) resetDrag();
        };

        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerCancel);
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        window.addEventListener('touchcancel', onTouchCancel);
        window.addEventListener('blur', onWindowBlur);
        return () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerCancel);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchCancel);
            window.removeEventListener('blur', onWindowBlur);
        };
    }, [confirm, resetDrag]);

    // Reset handle if the component transitions into a busy/disabled state externally.
    useEffect(() => {
        if (blocked && dragRef.current) resetDrag();
    }, [blocked, resetDrag]);

    function computeMaxDistance(): number {
        if (!trackRef.current || !handleRef.current) return 0;
        return Math.max(0, trackRef.current.clientWidth - handleRef.current.offsetWidth - 12);
    }

    function startPointerDrag(event: ReactPointerEvent<HTMLButtonElement>) {
        // On touch pointers, let the dedicated touch handler manage the drag so iOS never double-fires.
        if (event.pointerType === 'touch') return;
        if (blocked || !event.isPrimary || event.button !== 0) return;
        const max = computeMaxDistance();
        if (max <= 0) return;
        dragRef.current = { mode: 'pointer', id: event.pointerId, startX: event.clientX, distance: 0, max, armed: false };
        setDragging(true);
    }

    function startTouchDrag(event: ReactTouchEvent<HTMLButtonElement>) {
        if (blocked || event.touches.length === 0) return;
        const max = computeMaxDistance();
        if (max <= 0) return;
        const touch = event.touches[0];
        dragRef.current = { mode: 'touch', id: touch.identifier, startX: touch.clientX, distance: 0, max, armed: false };
        setDragging(true);
    }

    return (
        <div className={styles.control} data-native-feedback="explicit">
            <div ref={trackRef} className={styles.track} data-variant={variant} data-busy={busy || confirming} aria-busy={busy || confirming}>
                <span className={styles.label} style={{ opacity: offset > 0 ? 0.35 : 1 }} aria-hidden="true">
                    {busy || confirming ? busyLabel : label}
                </span>
                <button
                    ref={handleRef}
                    type="button"
                    className={styles.handle}
                    disabled={blocked}
                    aria-label={label}
                    aria-describedby={helpId}
                    style={{
                        transform: `translate3d(${offset}px, 0, 0)`,
                        transition: dragging ? 'none' : 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                        touchAction: 'none',
                    }}
                    onPointerDown={startPointerDrag}
                    onTouchStart={startTouchDrag}
                    onClick={event => { if (event.detail === 0) void confirm(); }}
                >
                    {busy || confirming ? <Loader2 size={22} className={styles.spinner} aria-hidden="true" /> : <ArrowRight size={24} aria-hidden="true" />}
                </button>
            </div>
            <p id={helpId} className={styles.help}>
                Drag the arrow all the way right and release.
                <span className="sr-only"> With a keyboard or screen reader, activate the arrow to confirm.</span>
            </p>
            <span className="sr-only" role="status">{busy || confirming ? busyLabel : ''}</span>
        </div>
    );
}
