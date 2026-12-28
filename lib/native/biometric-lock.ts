'use client';

const STORAGE_KEY = 'hrm:biometric-lock:v1';

interface StoredBiometricLock {
    enabled: boolean;
    credentialId: string;
    label: string;
    enrolledAt: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function randomChallenge(): Uint8Array<ArrayBuffer> {
    const buffer = new ArrayBuffer(32);
    const bytes = new Uint8Array(buffer);
    crypto.getRandomValues(bytes);
    return bytes;
}

export function readBiometricLock(): StoredBiometricLock | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<StoredBiometricLock>;
        if (!parsed?.enabled || typeof parsed.credentialId !== 'string' || !parsed.credentialId) {
            return null;
        }
        return {
            enabled: true,
            credentialId: parsed.credentialId,
            label: typeof parsed.label === 'string' ? parsed.label : 'This device',
            enrolledAt: typeof parsed.enrolledAt === 'string' ? parsed.enrolledAt : '',
        };
    } catch {
        return null;
    }
}

export function clearBiometricLock(): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Ignore storage errors in restricted contexts.
    }
}

export async function isBiometricUnlockSupported(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (!window.isSecureContext) return false;
    if (typeof window.PublicKeyCredential === 'undefined' || !navigator.credentials) return false;
    try {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
        return false;
    }
}

export async function enrollBiometricLock(userId: string, displayName: string): Promise<{ success: true } | { success: false; error: string }> {
    if (!(await isBiometricUnlockSupported())) {
        return { success: false, error: 'Fingerprint / Face ID unlock is not available on this device or browser.' };
    }

    try {
        const userBytes = new TextEncoder().encode(userId);
        const userBuffer = new ArrayBuffer(userBytes.length);
        new Uint8Array(userBuffer).set(userBytes);

        const credential = await navigator.credentials.create({
            publicKey: {
                challenge: randomChallenge(),
                rp: { name: 'THE MAKEUP STORE HRM' },
                user: {
                    id: new Uint8Array(userBuffer),
                    name: displayName || 'staff',
                    displayName: displayName || 'Staff Member',
                },
                pubKeyCredParams: [
                    { type: 'public-key', alg: -7 }, // ES256
                    { type: 'public-key', alg: -257 }, // RS256
                ],
                authenticatorSelection: {
                    authenticatorAttachment: 'platform',
                    userVerification: 'required',
                },
                timeout: 60_000,
                attestation: 'none',
            },
        });

        if (!credential || !(credential instanceof PublicKeyCredential)) {
            return { success: false, error: 'Biometric setup was cancelled.' };
        }

        const record: StoredBiometricLock = {
            enabled: true,
            credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
            label: /iphone|ipad/i.test(navigator.userAgent)
                ? 'Face ID / Touch ID'
                : /android/i.test(navigator.userAgent)
                  ? 'Android biometrics'
                  : 'Device biometrics',
            enrolledAt: new Date().toISOString(),
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
        return { success: true };
    } catch (error) {
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
            return { success: false, error: 'Biometric verification was cancelled.' };
        }
        return { success: false, error: 'Could not enable fingerprint / Face ID unlock on this device.' };
    }
}

export async function verifyBiometricLock(): Promise<{ success: true } | { success: false; error: string }> {
    const stored = readBiometricLock();
    if (!stored) return { success: true };

    try {
        const assertion = await navigator.credentials.get({
            publicKey: {
                challenge: randomChallenge(),
                allowCredentials: [
                    {
                        type: 'public-key',
                        id: base64UrlToBytes(stored.credentialId),
                    },
                ],
                userVerification: 'required',
                timeout: 60_000,
            },
        });
        if (!assertion) {
            return { success: false, error: 'Verification cancelled.' };
        }
        return { success: true };
    } catch (error) {
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
            return { success: false, error: 'Biometric verification was cancelled. Try again or sign out.' };
        }
        return { success: false, error: 'Could not verify biometrics. Try again or sign out.' };
    }
}
