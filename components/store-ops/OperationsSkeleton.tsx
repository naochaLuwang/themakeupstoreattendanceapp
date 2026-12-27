export default function OperationsSkeleton() {
    return (
        <div role="status" aria-label="Loading store operations" className="space-y-4 motion-safe:animate-pulse">
            <div className="h-8 w-48 rounded-lg" style={{ background: 'var(--store-raised)' }} />
            <div className="h-24 rounded-2xl" style={{ background: 'var(--store-raised)' }} />
            <div className="grid grid-cols-2 gap-3">
                <div className="h-24 rounded-2xl" style={{ background: 'var(--store-raised)' }} />
                <div className="h-24 rounded-2xl" style={{ background: 'var(--store-raised)' }} />
            </div>
            <div className="h-44 rounded-2xl" style={{ background: 'var(--store-raised)' }} />
            <span className="sr-only">Loading…</span>
        </div>
    );
}
