interface RateEntry {
    count: number;
    resetAt: number;
}

const rateMap = new Map<string, RateEntry>();
const MAX_ENTRIES = 10_000;
let lastSweepAt = 0;

function sweepExpired(now: number): void {
    // Avoid scanning the map on every request when traffic is high.
    if (now - lastSweepAt < 30_000 && rateMap.size < MAX_ENTRIES) return;
    lastSweepAt = now;
    for (const [key, entry] of rateMap) {
        if (now > entry.resetAt) {
            rateMap.delete(key);
        }
    }
    // If still above cap after removing expired entries, evict oldest insertions.
    if (rateMap.size >= MAX_ENTRIES) {
        const overflow = rateMap.size - Math.floor(MAX_ENTRIES * 0.8);
        let removed = 0;
        for (const key of rateMap.keys()) {
            rateMap.delete(key);
            removed++;
            if (removed >= overflow) break;
        }
    }
}

/**
 * Bounded per-instance sliding window rate limiter with TTL eviction.
 * For multi-region/high-scale deployments, back this with Redis/Upstash or Postgres.
 */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
    const now = Date.now();
    sweepExpired(now);

    const entry = rateMap.get(key);
    if (!entry || now > entry.resetAt) {
        rateMap.set(key, { count: 1, resetAt: now + windowMs });
        return true;
    }

    if (entry.count >= limit) {
        return false;
    }

    entry.count++;
    return true;
}
