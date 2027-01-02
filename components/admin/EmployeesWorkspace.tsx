'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    AlertCircle,
    Download,
    Eye,
    EyeOff,
    Loader2,
    Pencil,
    Plus,
    Search,
    ShieldCheck,
    Store,
    Trash2,
    UserCheck,
    UserX,
    Users,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { downloadCsv } from '@/lib/store-ops/export';
import { deleteEmployee, setEmployeeActive, updateEmployee } from '@/app/(dashboard)/admin/employees/actions';
import AdminPageHeader from '@/components/admin/AdminPageHeader';

export type StaffRole = 'admin' | 'manager' | 'employee';

export interface EmployeeDirectoryRow {
    id: string;
    full_name: string | null;
    username: string | null;
    email: string;
    role: StaffRole;
    store_id: string | null;
    hourly_rate: number | null;
    pay_type?: 'hourly' | 'monthly_fixed' | null;
    monthly_salary?: number | null;
    is_active?: boolean | null;
    deactivated_at?: string | null;
}

interface StoreOption {
    id: string;
    name: string | null;
}

interface EmployeesWorkspaceProps {
    employees: EmployeeDirectoryRow[];
    stores: StoreOption[];
    currentUserId: string;
    scopedStoreId: string | null;
}

type RoleFilter = 'active' | 'all' | 'inactive' | StaffRole;

const roleLabel: Record<StaffRole, string> = {
    admin: 'Admin',
    manager: 'Manager',
    employee: 'Employee',
};

const roleTone: Record<StaffRole, string> = {
    admin: 'admin-status-accent',
    manager: 'admin-status-info',
    employee: 'admin-status-neutral',
};

function formatPayRate(person: Pick<EmployeeDirectoryRow, 'hourly_rate' | 'pay_type' | 'monthly_salary'>): string {
    if (person.pay_type === 'monthly_fixed' && person.monthly_salary !== null && person.monthly_salary !== undefined) {
        return `₹${Number(person.monthly_salary).toLocaleString('en-IN', { maximumFractionDigits: 0 })}/mo`;
    }
    if (person.hourly_rate === null || person.hourly_rate === undefined) return '—';
    return `₹${Number(person.hourly_rate).toLocaleString('en-IN', { maximumFractionDigits: 2 })}/hr`;
}

export default function EmployeesWorkspace({
    employees,
    stores,
    currentUserId,
    scopedStoreId,
}: EmployeesWorkspaceProps) {
    const router = useRouter();
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState<RoleFilter>('active');
    const [storeFilter, setStoreFilter] = useState('all');

    // Edit modal state
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [editing, setEditing] = useState<EmployeeDirectoryRow | null>(null);
    const [fullName, setFullName] = useState('');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [storeId, setStoreId] = useState('');
    const [hourlyRate, setHourlyRate] = useState('');
    const [payType, setPayType] = useState<'hourly' | 'monthly_fixed'>('hourly');
    const [monthlySalary, setMonthlySalary] = useState('');
    const [role, setRole] = useState<StaffRole>('employee');
    const [newPassword, setNewPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [saving, setSaving] = useState(false);
    const [actionBusy, setActionBusy] = useState<'toggle' | 'delete' | null>(null);
    const [confirmAction, setConfirmAction] = useState<'deactivate' | 'delete' | null>(null);
    const [formError, setFormError] = useState('');

    const storeNames = useMemo(() => {
        const map = new Map<string, string>();
        for (const store of stores) {
            if (store.name) map.set(store.id, store.name);
        }
        return map;
    }, [stores]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (editing && !dialog.open) dialog.showModal();
        if (!editing && dialog.open) dialog.close();
    }, [editing]);

    const stats = useMemo(() => {
        let empCount = 0;
        let leadership = 0;
        let incomplete = 0;
        let inactiveCount = 0;
        for (const person of employees) {
            if (person.is_active === false) inactiveCount++;
            if (person.role === 'employee') empCount++;
            else leadership++;
            if (!person.store_id || person.hourly_rate === null) incomplete++;
        }
        return { total: employees.length, empCount, leadership, incomplete, inactiveCount };
    }, [employees]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return employees.filter(person => {
            if (roleFilter === 'active') {
                if (person.is_active === false) return false;
            } else if (roleFilter === 'inactive') {
                if (person.is_active !== false) return false;
            } else if (roleFilter !== 'all' && person.role !== roleFilter) {
                return false;
            }
            if (storeFilter !== 'all' && person.store_id !== storeFilter) return false;
            if (needle) {
                const name = (person.full_name ?? '').toLowerCase();
                const user = (person.username ?? '').toLowerCase();
                const mail = (person.email ?? '').toLowerCase();
                if (!name.includes(needle) && !user.includes(needle) && !mail.includes(needle)) return false;
            }
            return true;
        });
    }, [employees, search, roleFilter, storeFilter]);

    const openEdit = (person: EmployeeDirectoryRow) => {
        setEditing(person);
        setFullName(person.full_name ?? '');
        setUsername(person.username ?? '');
        setEmail(person.email ?? '');
        setStoreId(person.store_id ?? '');
        setHourlyRate(person.hourly_rate === null ? '' : String(person.hourly_rate));
        setPayType(person.pay_type === 'monthly_fixed' ? 'monthly_fixed' : 'hourly');
        setMonthlySalary(person.monthly_salary === null || person.monthly_salary === undefined ? '' : String(person.monthly_salary));
        setRole(person.role);
        setNewPassword('');
        setShowPassword(false);
        setConfirmAction(null);
        setActionBusy(null);
        setFormError('');
    };

    const closeEdit = () => {
        if (saving || actionBusy) return;
        setEditing(null);
        setConfirmAction(null);
        setFormError('');
    };

    const handleToggleActive = async (nextActive: boolean) => {
        if (!editing || saving || actionBusy) return;
        setFormError('');
        setActionBusy('toggle');
        try {
            const result = await setEmployeeActive({ id: editing.id, active: nextActive });
            if (result.error) {
                setFormError(result.error);
                return;
            }
            if (nextActive) {
                toast.success(`Reactivated ${editing.full_name || 'employee'}.`);
            } else if (result.warnings?.length) {
                toast.warning(`${editing.full_name || 'Employee'} marked inactive & push revoked. Review: ${result.warnings.join(', ')}.`);
            } else {
                toast.success(`${editing.full_name || 'Employee'} marked inactive & push revoked.`);
            }
            setEditing(null);
            setConfirmAction(null);
            router.refresh();
        } catch {
            setFormError('Could not update employee status. Please try again.');
        } finally {
            setActionBusy(null);
        }
    };

    const handleDeleteEmployee = async () => {
        if (!editing || saving || actionBusy) return;
        setFormError('');
        setActionBusy('delete');
        try {
            const result = await deleteEmployee({ id: editing.id });
            if (result.error) {
                setFormError(result.error);
                setConfirmAction(null);
                return;
            }
            toast.success(`Deleted ${editing.full_name || 'employee'}.`);
            setEditing(null);
            setConfirmAction(null);
            router.refresh();
        } catch {
            setFormError('Could not delete employee account. Please try again.');
        } finally {
            setActionBusy(null);
        }
    };

    const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!editing || saving) return;
        setFormError('');

        const trimmedRate = hourlyRate.trim();
        let parsedRate: number | null = null;
        if (trimmedRate !== '') {
            const num = Number(trimmedRate);
            if (!Number.isFinite(num) || num < 0) {
                setFormError('Enter a valid non-negative hourly rate.');
                return;
            }
            parsedRate = num;
        }

        const trimmedSalary = monthlySalary.trim();
        let parsedSalary: number | null = null;
        if (payType === 'monthly_fixed' && trimmedSalary !== '') {
            const num = Number(trimmedSalary);
            if (!Number.isFinite(num) || num < 0) {
                setFormError('Enter a valid non-negative monthly salary.');
                return;
            }
            parsedSalary = num;
        }

        setSaving(true);
        try {
            const result = await updateEmployee({
                id: editing.id,
                fullName,
                email,
                username,
                storeId: storeId || null,
                hourlyRate: parsedRate,
                payType,
                monthlySalary: parsedSalary,
                expectedRole: editing.role,
                role,
                newPassword,
            });
            if (result.error) {
                setFormError(result.error);
                return;
            }
            toast.success(`Updated ${fullName.trim() || 'employee'}.`);
            setEditing(null);
            router.refresh();
        } catch {
            setFormError('Couldn’t confirm the update. Refresh and check the directory.');
        } finally {
            setSaving(false);
        }
    };

    const handleExportCsv = () => {
        const headers = ['Full Name', 'Username', 'Email', 'Role', 'Branch', 'Hourly Rate'];
        const rows = filtered.map(person => [
            person.full_name ?? '',
            person.username ?? '',
            person.email,
            roleLabel[person.role],
            person.store_id ? (storeNames.get(person.store_id) ?? '') : '',
            person.hourly_rate ?? '',
        ]);
        downloadCsv('employees.csv', headers, rows);
    };

    const isOwnAccount = editing?.id === currentUserId;

    return (
        <div className="space-y-6">
            <AdminPageHeader
                title="Employees"
                description="Manage staff accounts, roles, assigned branches, pay rates, and login credentials"
                actions={
                    <>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={filtered.length === 0}
                            className="admin-btn-secondary disabled:opacity-50"
                        >
                            <Download size={15} strokeWidth={1.6} aria-hidden="true" />
                            <span>Export CSV</span>
                        </button>
                        <Link href="/admin/employees/new" className="admin-btn-primary">
                            <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>Add employee</span>
                        </Link>
                    </>
                }
            />

            {/* KPI Strip */}
            <section aria-label="Directory summary" className="admin-kpi-grid">
                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Total accounts</span>
                        <Users size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.total}</p>
                    <p className="admin-kpi-meta">{scopedStoreId ? 'Your branch' : 'All branches'}</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Employees</span>
                        <Store size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.empCount}</p>
                    <p className="admin-kpi-meta">Frontline store staff</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Admins &amp; managers</span>
                        <ShieldCheck size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.leadership}</p>
                    <p className="admin-kpi-meta">Elevated access</p>
                </div>

                <div className="admin-kpi-card">
                    <span className="admin-kpi-label">
                        <span>Needs setup</span>
                        <AlertCircle size={15} aria-hidden="true" />
                    </span>
                    <p className="admin-kpi-value">{stats.incomplete}</p>
                    <p className="admin-kpi-meta">Missing branch or rate</p>
                </div>
            </section>

            {/* Directory Card */}
            <section aria-label="Employee directory" className="admin-surface-card">
                <div className="space-y-3 px-[18px] py-4 border-b border-[var(--store-border)] bg-[var(--store-canvas)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by role">
                            {([
                                { id: 'active', label: 'Active', count: employees.length - stats.inactiveCount },
                                { id: 'all', label: 'All', count: employees.length },
                                { id: 'employee', label: 'Employees', count: employees.filter(e => e.role === 'employee').length },
                                { id: 'manager', label: 'Managers', count: employees.filter(e => e.role === 'manager').length },
                                { id: 'admin', label: 'Admins', count: employees.filter(e => e.role === 'admin').length },
                                ...(stats.inactiveCount > 0 ? [{ id: 'inactive' as const, label: 'Inactive', count: stats.inactiveCount }] : []),
                            ] as const).map(chip => (
                                <button
                                    key={chip.id}
                                    type="button"
                                    aria-pressed={roleFilter === chip.id}
                                    onClick={() => setRoleFilter(chip.id)}
                                    className="admin-filter-tab"
                                >
                                    <span>{chip.label}</span>
                                    <span className="text-[var(--store-muted)]">{chip.count}</span>
                                </button>
                            ))}
                        </div>
                        <span className="text-[12px] text-[var(--store-muted)]">
                            Showing {filtered.length} of {employees.length}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[200px]">
                            <Search
                                size={14}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--store-muted)]"
                                aria-hidden="true"
                            />
                            <input
                                type="search"
                                value={search}
                                onChange={event => setSearch(event.target.value)}
                                placeholder="Search name, username, or email…"
                                aria-label="Search employee directory"
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] pl-9 pr-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            />
                        </div>

                        {stores.length > 1 && (
                            <select
                                value={storeFilter}
                                onChange={event => setStoreFilter(event.target.value)}
                                aria-label="Filter by branch"
                                className="rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-1.5 text-[13px] text-[var(--store-ink)]"
                            >
                                <option value="all">All branches</option>
                                {stores.map(store => (
                                    <option key={store.id} value={store.id}>{store.name || 'Store'}</option>
                                ))}
                            </select>
                        )}
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                        <Users size={22} className="mx-auto mb-3 text-[var(--store-muted)]" aria-hidden="true" />
                        <p className="text-[14px] font-medium text-[var(--store-ink)]">No employees match your filter</p>
                        <p className="mt-1 text-[13px] text-[var(--store-muted)]">Try clearing your search or choosing another role.</p>
                    </div>
                ) : (
                    <>
                        {/* Desktop Table */}
                        <div className="hidden lg:block overflow-x-auto">
                            <table className="admin-ledger-table">
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th>Email</th>
                                        <th>Role</th>
                                        <th>Branch</th>
                                        <th>Hourly rate</th>
                                        <th className="text-right">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.map(person => {
                                        const name = person.full_name || person.username || person.email || 'Staff member';
                                        const branchName = person.store_id ? (storeNames.get(person.store_id) ?? 'Assigned store') : 'Unassigned';
                                        return (
                                            <tr key={person.id}>
                                                <td>
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className="admin-staff-avatar" aria-hidden="true">
                                                            {name.charAt(0).toUpperCase()}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="text-[13.5px] font-medium text-[var(--store-ink)] truncate">
                                                                {name}
                                                                {person.id === currentUserId && (
                                                                    <span className="ml-1.5 text-[11.5px] font-normal text-[var(--store-muted)]">(you)</span>
                                                                )}
                                                            </p>
                                                            <p className="text-[12px] text-[var(--store-muted)] truncate">
                                                                {person.username ? `@${person.username}` : 'No username'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="text-[13px] text-[var(--store-secondary)]">{person.email}</td>
                                                <td>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className={`admin-status-chip ${roleTone[person.role]}`}>
                                                            {roleLabel[person.role]}
                                                        </span>
                                                        {person.is_active === false && (
                                                            <span className="admin-status-chip admin-status-negative">
                                                                Inactive
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="text-[13px] text-[var(--store-secondary)]">{branchName}</td>
                                                <td className="text-[13px] font-medium text-[var(--store-ink)] whitespace-nowrap">
                                                    {formatPayRate(person)}
                                                </td>
                                                <td className="text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEdit(person)}
                                                        aria-label={`Edit ${name}`}
                                                        className="admin-btn-secondary"
                                                    >
                                                        <Pencil size={14} strokeWidth={1.6} aria-hidden="true" />
                                                        <span>Edit</span>
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card List */}
                        <ul className="lg:hidden divide-y divide-[var(--store-border)]" aria-label="Employee list">
                            {filtered.map(person => {
                                const name = person.full_name || person.username || person.email || 'Staff member';
                                const branchName = person.store_id ? (storeNames.get(person.store_id) ?? 'Assigned store') : 'Unassigned';
                                return (
                                    <li key={person.id} className="p-4 space-y-3">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="admin-staff-avatar" aria-hidden="true">
                                                    {name.charAt(0).toUpperCase()}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-[14px] font-medium text-[var(--store-ink)] truncate">
                                                        {name}
                                                        {person.id === currentUserId && (
                                                            <span className="ml-1.5 text-[11.5px] font-normal text-[var(--store-muted)]">(you)</span>
                                                        )}
                                                    </p>
                                                    <p className="text-[12px] text-[var(--store-muted)] truncate">{person.email}</p>
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end gap-1 shrink-0">
                                                <span className={`admin-status-chip ${roleTone[person.role]}`}>
                                                    {roleLabel[person.role]}
                                                </span>
                                                {person.is_active === false && (
                                                    <span className="admin-status-chip admin-status-negative">
                                                        Inactive
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--store-secondary)]">
                                            <span>
                                                {[person.username ? `@${person.username}` : null, branchName, formatPayRate(person)]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => openEdit(person)}
                                                aria-label={`Edit ${name}`}
                                                className="admin-btn-secondary"
                                            >
                                                <Pencil size={14} aria-hidden="true" />
                                                <span>Edit</span>
                                            </button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                )}
            </section>

            {/* Full Edit Dialog */}
            <dialog
                ref={dialogRef}
                className="admin-modal-dialog"
                aria-labelledby="edit-employee-title"
                onCancel={closeEdit}
                onClose={closeEdit}
                onClick={event => {
                    if (event.target === event.currentTarget) closeEdit();
                }}
            >
                <div className="admin-command-card">
                    <div className="admin-surface-head">
                        <div>
                            <h2 id="edit-employee-title" className="admin-section-title">Edit employee</h2>
                            <p className="text-[12px] text-[var(--store-muted)] mt-0.5">
                                Update profile, branch, pay rate, role, or reset sign-in password.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={closeEdit}
                            disabled={saving}
                            aria-label="Close edit dialog"
                            className="admin-icon-button"
                        >
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>

                    <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto max-h-[calc(100dvh-140px)]">
                        <div>
                            <label htmlFor="edit-emp-name" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                Full name
                            </label>
                            <input
                                id="edit-emp-name"
                                type="text"
                                required
                                maxLength={150}
                                value={fullName}
                                disabled={saving}
                                onChange={event => setFullName(event.target.value)}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="edit-emp-paytype" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Pay mode
                                </label>
                                <select
                                    id="edit-emp-paytype"
                                    value={payType}
                                    disabled={saving}
                                    onChange={event => setPayType(event.target.value as 'hourly' | 'monthly_fixed')}
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                >
                                    <option value="hourly">Hourly rate</option>
                                    <option value="monthly_fixed">Monthly fixed salary</option>
                                </select>
                            </div>

                            {payType === 'monthly_fixed' ? (
                                <div>
                                    <label htmlFor="edit-emp-salary" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                        Monthly salary (₹)
                                    </label>
                                    <input
                                        id="edit-emp-salary"
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="e.g. 18000"
                                        value={monthlySalary}
                                        disabled={saving}
                                        onChange={event => setMonthlySalary(event.target.value)}
                                        className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                    />
                                </div>
                            ) : (
                                <div>
                                    <label htmlFor="edit-emp-rate" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                        Hourly rate (₹)
                                    </label>
                                    <input
                                        id="edit-emp-rate"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        placeholder="e.g. 120"
                                        value={hourlyRate}
                                        disabled={saving}
                                        onChange={event => setHourlyRate(event.target.value)}
                                        className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                                    />
                                </div>
                            )}
                        </div>

                        <div>
                            <label htmlFor="edit-emp-username" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                Username
                            </label>
                            <input
                                id="edit-emp-username"
                                type="text"
                                required
                                maxLength={64}
                                pattern="[a-z0-9._\-]+"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={username}
                                disabled={saving}
                                onChange={event => setUsername(event.target.value.toLowerCase())}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            />
                        </div>

                        <div>
                            <label htmlFor="edit-emp-email" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                Email address
                            </label>
                            <input
                                id="edit-emp-email"
                                type="email"
                                required
                                autoCapitalize="none"
                                value={email}
                                disabled={saving}
                                onChange={event => setEmail(event.target.value)}
                                className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)]"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="edit-emp-store" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Branch
                                </label>
                                <select
                                    id="edit-emp-store"
                                    value={storeId}
                                    disabled={saving || Boolean(scopedStoreId)}
                                    onChange={event => setStoreId(event.target.value)}
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)] disabled:opacity-60"
                                >
                                    {!scopedStoreId && <option value="">Unassigned</option>}
                                    {stores.map(store => (
                                        <option key={store.id} value={store.id}>{store.name || store.id}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor="edit-emp-role" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                    Role
                                </label>
                                <select
                                    id="edit-emp-role"
                                    value={role}
                                    disabled={saving || isOwnAccount}
                                    onChange={event => setRole(event.target.value as StaffRole)}
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] px-3 py-2 text-[13.5px] text-[var(--store-ink)] disabled:opacity-60"
                                >
                                    {editing?.role === 'manager' && <option value="manager">Manager</option>}
                                    <option value="employee">Employee</option>
                                    <option value="admin">Admin</option>
                                </select>
                                {isOwnAccount && (
                                    <p className="text-[11px] text-[var(--store-muted)] mt-1">You cannot change your own role.</p>
                                )}
                            </div>
                        </div>

                        <div className="pt-3 border-t border-[var(--store-border)]">
                            <label htmlFor="edit-emp-password" className="block text-[12.5px] font-medium text-[var(--store-secondary)] mb-1">
                                Reset password <span className="font-normal text-[var(--store-muted)]">(optional)</span>
                            </label>
                            <div className="relative">
                                <input
                                    id="edit-emp-password"
                                    type={showPassword ? 'text' : 'password'}
                                    minLength={8}
                                    autoComplete="new-password"
                                    placeholder="Leave blank to keep current password"
                                    value={newPassword}
                                    disabled={saving}
                                    onChange={event => setNewPassword(event.target.value)}
                                    className="w-full rounded-lg border border-[var(--store-border)] bg-[var(--store-surface)] pl-3 pr-10 py-2 text-[13.5px] text-[var(--store-ink)]"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(visible => !visible)}
                                    aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 admin-icon-button w-8 h-8"
                                >
                                    {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                                </button>
                            </div>
                            <p className="text-[11.5px] text-[var(--store-muted)] mt-1">Minimum 8 characters. Share privately with the staff member.</p>
                        </div>

                        {!isOwnAccount && editing && (
                            <div className="pt-3 border-t border-[var(--store-border)] space-y-2.5">
                                <p className="text-[12.5px] font-medium text-[var(--store-secondary)]">
                                    Account status &amp; access
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    {editing.is_active === false ? (
                                        <button
                                            type="button"
                                            disabled={saving || Boolean(actionBusy)}
                                            onClick={() => void handleToggleActive(true)}
                                            className="admin-btn-secondary"
                                        >
                                            {actionBusy === 'toggle' ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" /> : <UserCheck size={14} aria-hidden="true" />}
                                            <span>Reactivate employee</span>
                                        </button>
                                    ) : confirmAction === 'deactivate' ? (
                                        <div className="flex flex-wrap items-center gap-2 w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
                                            <span className="flex-1">Block login and keep all history?</span>
                                            <button
                                                type="button"
                                                disabled={Boolean(actionBusy)}
                                                onClick={() => void handleToggleActive(false)}
                                                className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
                                            >
                                                {actionBusy === 'toggle' ? 'Updating…' : 'Confirm'}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={Boolean(actionBusy)}
                                                onClick={() => setConfirmAction(null)}
                                                className="rounded-md px-2 py-1 text-xs font-medium text-amber-900"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={saving || Boolean(actionBusy)}
                                            onClick={() => setConfirmAction('deactivate')}
                                            className="admin-btn-secondary text-[var(--store-warning)]"
                                        >
                                            <UserX size={14} aria-hidden="true" />
                                            <span>Make inactive</span>
                                        </button>
                                    )}

                                    {confirmAction === 'delete' ? (
                                        <div className="flex flex-wrap items-center gap-2 w-full rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-800">
                                            <span className="flex-1">Permanently delete this account?</span>
                                            <button
                                                type="button"
                                                disabled={Boolean(actionBusy)}
                                                onClick={() => void handleDeleteEmployee()}
                                                className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
                                            >
                                                {actionBusy === 'delete' ? 'Deleting…' : 'Delete'}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={Boolean(actionBusy)}
                                                onClick={() => setConfirmAction(null)}
                                                className="rounded-md px-2 py-1 text-xs font-medium text-rose-900"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={saving || Boolean(actionBusy)}
                                            onClick={() => setConfirmAction('delete')}
                                            className="admin-btn-secondary text-[var(--store-negative)]"
                                        >
                                            <Trash2 size={14} aria-hidden="true" />
                                            <span>Delete account</span>
                                        </button>
                                    )}
                                </div>
                                <p className="text-[11.5px] text-[var(--store-muted)]">
                                    Make inactive preserves attendance, shifts, and payroll while blocking login. Delete works only for accounts with no historical records.
                                </p>
                            </div>
                        )}

                        {formError && (
                            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                                {formError}
                            </p>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--store-border)]">
                            <button type="button" onClick={closeEdit} disabled={saving} className="admin-btn-secondary">
                                Cancel
                            </button>
                            <button type="submit" disabled={saving} className="admin-btn-primary disabled:opacity-60">
                                {saving && <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />}
                                <span>{saving ? 'Saving…' : 'Save changes'}</span>
                            </button>
                        </div>
                    </form>
                </div>
            </dialog>
        </div>
    );
}
