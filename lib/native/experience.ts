import { Capacitor, registerPlugin } from '@capacitor/core';

export type FeedbackKind = 'selection' | 'impact' | 'success' | 'error';
export interface NativePushConfiguration { configured: boolean; notificationsEnabled: boolean }
interface ExperiencePlugin {
    feedback(options: { kind: FeedbackKind }): Promise<void>;
    pushConfiguration(): Promise<NativePushConfiguration>;
    openNotificationSettings(): Promise<void>;
}
const Experience = registerPlugin<ExperiencePlugin>('AppExperience');

const WEB_VIBRATION_PATTERNS: Record<FeedbackKind, number | number[]> = {
    selection: 8,
    impact: 14,
    success: [10, 36, 14],
    error: [22, 36, 22, 36, 22],
};

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Triggers native haptic feedback on Capacitor APKs and subtle Web Vibration
 * fallback on mobile browsers. Always safe to call on server or older devices.
 */
export function nativeFeedback(kind: FeedbackKind): void {
    if (typeof window === 'undefined') return;
    if (Capacitor.isNativePlatform()) {
        // Feedback must never interrupt saving attendance or forms on older APKs.
        void Experience.feedback({ kind }).catch(() => {});
        return;
    }
    if (prefersReducedMotion()) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
            navigator.vibrate(WEB_VIBRATION_PATTERNS[kind]);
        } catch {
            // Silently ignore browsers that block vibration before user gesture.
        }
    }
}

export function isNativeWorkspace(): boolean {
    return Capacitor.isNativePlatform();
}

export async function nativePushConfiguration(): Promise<NativePushConfiguration> {
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('PushNotifications')) {
        return { configured: false, notificationsEnabled: false };
    }
    try {
        return await Experience.pushConfiguration();
    } catch {
        return { configured: false, notificationsEnabled: false };
    }
}

export async function openNativeNotificationSettings() {
    await Experience.openNotificationSettings();
}

/**
 * Uses the OS share sheet on supported mobile browsers/WebViews, falling back to clipboard copy.
 */
export async function nativeShareOrCopy(payload: {
    title?: string;
    text: string;
    url?: string;
}): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
            await navigator.share(payload);
            nativeFeedback('success');
            return 'shared';
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                return 'cancelled';
            }
        }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            const combined = payload.url ? `${payload.text}\n${payload.url}` : payload.text;
            await navigator.clipboard.writeText(combined);
            nativeFeedback('success');
            return 'copied';
        } catch {
            nativeFeedback('error');
            return 'failed';
        }
    }
    return 'failed';
}

export function dispatchAppRefresh(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('hrm:refresh'));
}
