import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { submitShiftRequest } from '@/lib/shifts/service';

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => null);
        const { userId, shiftId, message, note, receiverId } = (body ?? {}) as {
            userId?: unknown;
            shiftId?: unknown;
            message?: unknown;
            note?: unknown;
            receiverId?: unknown;
        };

        if (typeof userId !== 'string' || !userId.trim() || typeof shiftId !== 'string' || !shiftId.trim() || typeof message !== 'string' || !message.trim()) {
            return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
        }
        if (note !== undefined && note !== null && typeof note !== 'string') {
            return NextResponse.json({ error: 'Invalid note parameter' }, { status: 400 });
        }
        if (receiverId !== undefined && receiverId !== null && typeof receiverId !== 'string') {
            return NextResponse.json({ error: 'Invalid receiverId parameter' }, { status: 400 });
        }

        const supabase = await createClient();

        // 1. Security Check: Verify Session
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user || user.id !== userId) {
            return NextResponse.json({ error: "Unauthorized: Access denied." }, { status: 401 });
        }

        // 2. Validate and insert swap request
        const data = await submitShiftRequest(supabase, userId, shiftId, message, note ?? null, receiverId ?? null);

        return NextResponse.json({ success: true, data });
    } catch (error: unknown) {
        console.error('Swap request API error:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to process request' }, { status: 409 });
    }
}
