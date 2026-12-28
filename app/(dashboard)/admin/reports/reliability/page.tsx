'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    Download,
    RefreshCcw,
    RotateCcw,
    Search,
    ShieldAlert,
    TrendingUp,
    Users,
} from 'lucide-react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { downloadCsv } from '@/lib/store-ops/export';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

interface ReliabilityData {
    name: string;
    username: string;
    total_approved_leaves: number;
    swap_frequency: number;
    reliability_score: number;
}

export default function ReliabilityReport() {
    const [data, setData] = useState<ReliabilityData[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [error, setError] = useState<string | null>(null);

    const fetchReport = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/reports/reliability', { cache: 'no-store' });
            const result = (await res.json()) as unknown;
            if (Array.isArray(result)) {
                setData(result as ReliabilityData[]);
            } else {
                const msg =
                    result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
                        ? result.error
                        : 'Failed to load reliability report.';
                setData([]);
                setError(msg);
            }
        } catch {
            setData([]);
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void fetchReport();
    }, [fetchReport]);

    const filteredData = useMemo(() => {
        const needle = searchTerm.trim().toLowerCase();
        const list = needle
            ? data.filter(
                  (emp) =>
                      emp.name?.toLowerCase().includes(needle) ||
                      emp.username?.toLowerCase().includes(needle),
              )
            : data;
        return [...list].sort((a, b) => (a.reliability_score ?? 0) - (b.reliability_score ?? 0));
    }, [data, searchTerm]);

    const avgScore = useMemo(() => {
        if (!filteredData.length) return 0;
        return filteredData.reduce((acc, curr) => acc + (curr.reliability_score || 0), 0) / filteredData.length;
    }, [filteredData]);

    const reviewCount = useMemo(
        () => filteredData.filter((d) => (d.reliability_score || 0) < 75).length,
        [filteredData],
    );

    const totalSwaps = useMemo(
        () => filteredData.reduce((acc, curr) => acc + (curr.swap_frequency || 0), 0),
        [filteredData],
    );

    // Real score distribution from live records (replaces the old hardcoded fake weekly trend!).
    const distribution = useMemo(() => {
        let high = 0;
        let medium = 0;
        let low = 0;
        for (const emp of filteredData) {
            const score = emp.reliability_score ?? 0;
            if (score >= 85) high++;
            else if (score >= 70) medium++;
            else low++;
        }
        return [
            { band: '85–100%', count: high, color: 'var(--store-positive)' },
            { band: '70–84%', count: medium, color: 'var(--store-warning)' },
            { band: 'Under 70%', count: low, color: 'var(--store-negative)' },
        ];
    }, [filteredData]);

    const handleExportCsv = () => {
        downloadCsv(
            'staff_reliability_report.csv',
            ['Employee', 'Username', 'Approved Leaves', 'Swap Requests', 'Reliability Score (%)'],
            filteredData.map((emp) => [
                emp.name,
                emp.username,
                emp.total_approved_leaves,
                emp.swap_frequency,
                Math.round(emp.reliability_score),
            ]),
        );
    };

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Staff reliability"
                description="Live reliability index based on shift swap frequency and approved leaves."
                actions={
                    <>
                        <button
                            type="button"
                            onClick={() => void fetchReport()}
                            disabled={loading}
                            className="admin-btn-secondary"
                        >
                            <RefreshCcw size={15} className={loading ? 'animate-spin' : ''} aria-hidden />
                            Refresh
                        </button>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={filteredData.length === 0}
                            className="admin-btn-primary"
                        >
                            <Download size={15} aria-hidden />
                            Export CSV
                        </button>
                    </>
                }
            />

            {/* KPI Strip */}
            <section className="admin-kpi-grid" aria-label="Reliability summary">
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Avg reliability</span><TrendingUp size={15} aria-hidden /></div>
                    <div className="admin-kpi-value" style={{ color: 'var(--store-positive)' }}>
                        {loading ? '—' : `${avgScore.toFixed(1)}%`}
                    </div>
                    <div className="admin-kpi-meta">Across visible staff</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Needs review</span><ShieldAlert size={15} aria-hidden /></div>
                    <div className="admin-kpi-value" style={{ color: reviewCount > 0 ? 'var(--store-warning)' : 'var(--store-ink)' }}>
                        {loading ? '—' : reviewCount}
                    </div>
                    <div className="admin-kpi-meta">Score under 75%</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Total swap requests</span><Activity size={15} aria-hidden /></div>
                    <div className="admin-kpi-value">{loading ? '—' : totalSwaps}</div>
                    <div className="admin-kpi-meta">All-time recorded</div>
                </div>
                <div className="admin-kpi-card">
                    <div className="admin-kpi-label"><span>Staff tracked</span><Users size={15} aria-hidden /></div>
                    <div className="admin-kpi-value">{loading ? '—' : filteredData.length}</div>
                    <div className="admin-kpi-meta">Active directory</div>
                </div>
            </section>

            {/* Real Distribution Chart */}
            <section className="admin-surface-card" aria-label="Reliability score distribution">
                <div className="admin-surface-head">
                    <div>
                        <h2 className="admin-section-title">Score distribution</h2>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--store-muted)' }}>
                            Count of staff grouped by live reliability band (100% − 5% per swap request)
                        </p>
                    </div>
                </div>
                <div className="h-[220px] p-4">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={distribution}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="band" />
                            <YAxis allowDecimals={false} />
                            <Tooltip formatter={(value) => [value ?? 0, 'Staff']} />
                            <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={64}>
                                {distribution.map((entry) => (
                                    <Cell key={entry.band} fill={entry.color} />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </section>

            {/* Employee Table */}
            <section className="admin-surface-card" aria-label="Employee reliability breakdown">
                <div className="admin-surface-head">
                    <h2 className="admin-section-title">Staff breakdown ({filteredData.length})</h2>
                    <div className="relative w-full sm:w-64">
                        <Search
                            size={14}
                            aria-hidden
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                            style={{ color: 'var(--store-muted)' }}
                        />
                        <input
                            type="search"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Filter by name…"
                            aria-label="Filter employees"
                            className="w-full rounded-lg border pl-9 pr-3 text-sm"
                            style={{
                                borderColor: 'var(--store-border)',
                                background: 'var(--store-surface)',
                                color: 'var(--store-ink)',
                            }}
                        />
                    </div>
                </div>

                {error ? (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm" style={{ color: 'var(--store-negative)' }}>
                        <span className="flex items-center gap-2"><AlertTriangle size={16} aria-hidden />{error}</span>
                        <button type="button" onClick={() => void fetchReport()} className="admin-btn-secondary">Retry</button>
                    </div>
                ) : loading ? (
                    <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading reliability table">
                        {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="h-11 animate-pulse rounded-lg" style={{ background: 'var(--store-raised)' }} />
                        ))}
                    </div>
                ) : filteredData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                        <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>No matching staff</p>
                        {searchTerm && (
                            <button type="button" onClick={() => setSearchTerm('')} className="admin-btn-secondary mt-1">
                                <RotateCcw size={14} aria-hidden />
                                Clear filter
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="admin-ledger-table min-w-[560px]">
                            <thead>
                                <tr>
                                    <th>Employee</th>
                                    <th className="text-right">Approved leaves</th>
                                    <th className="text-right">Swaps</th>
                                    <th className="text-right">Reliability score</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredData.map((emp) => {
                                    const score = Math.round(emp.reliability_score ?? 0);
                                    const tone =
                                        score >= 85
                                            ? 'var(--store-positive)'
                                            : score >= 70
                                              ? 'var(--store-warning)'
                                              : 'var(--store-negative)';
                                    return (
                                        <tr key={`${emp.username}-${emp.name}`}>
                                            <td>
                                                <div className="flex items-center gap-3">
                                                    <div className="admin-staff-avatar" aria-hidden>
                                                        {(emp.name || '?').charAt(0).toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>
                                                            {emp.name || 'Unnamed'}
                                                        </p>
                                                        <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
                                                            @{emp.username || 'unknown'}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="text-right text-sm" style={{ color: 'var(--store-secondary)' }}>
                                                {emp.total_approved_leaves ?? 0}
                                            </td>
                                            <td className="text-right text-sm" style={{ color: 'var(--store-secondary)' }}>
                                                {emp.swap_frequency ?? 0}
                                            </td>
                                            <td className="text-right">
                                                <div className="inline-flex flex-col items-end gap-1">
                                                    <span className="text-sm font-semibold" style={{ color: tone }}>
                                                        {score}%
                                                    </span>
                                                    <div className="h-1.5 w-20 overflow-hidden rounded-full" style={{ background: 'var(--store-raised)' }}>
                                                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, score))}%`, background: tone }} />
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
