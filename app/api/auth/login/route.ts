import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';

const INVALID_CREDENTIALS = 'Invalid username or password';

export async function POST(request: Request) {
    try {
        const formData = await request.formData();
        const rawUsername = formData.get('username');
        const rawPassword = formData.get('password');

        const username = typeof rawUsername === 'string' ? rawUsername.trim().toLowerCase() : '';
        const password = typeof rawPassword === 'string' ? rawPassword : '';

        if (!username || !password) {
            return NextResponse.json({ error: 'Please fill in all fields' }, { status: 400 });
        }

        const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
        // Throttle both by source IP and by target username to limit distributed brute force.
        if (!rateLimit(`login:ip:${ip}`, 10, 60_000) || !rateLimit(`login:user:${username}`, 8, 60_000)) {
            return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
        }

        const supabase = await createClient();

        // 1. Resolve Email from Username (case-insensitive)
        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('email')
            .ilike('username', username)
            .single();

        // Return the exact same status and message for missing user vs wrong password to prevent enumeration.
        if (profileError || !profile?.email) {
            return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
        }

        // 2. Perform Auth
        const { error: authError } = await supabase.auth.signInWithPassword({
            email: profile.email,
            password,
        });

        if (authError) {
            return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
        }

        // 3. Success
        return NextResponse.json({ success: true });
    } catch (error: unknown) {
        console.error('Login API error:', error);
        return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
    }
}
