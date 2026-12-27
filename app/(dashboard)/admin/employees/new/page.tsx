import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import AddEmployeeForm from './AddEmployeeForm';

export default async function NewEmployeePage() {
    const access = await getStaffAccess();
    if (!access) redirect('/login');
    if (access.profile?.role !== 'admin') redirect('/');

    let query = access.client.from('stores').select('id,name').order('name');
    if (access.profile.store_id) query = query.eq('id', access.profile.store_id);
    const { data: stores, error } = await query;

    return (
        <div className="max-w-2xl space-y-6">
            <AdminPageHeader
                title="Add employee"
                description="Create a new staff sign-in account and assign them to a store"
                actions={
                    <Link href="/admin/employees" className="admin-btn-secondary">
                        <ArrowLeft size={15} aria-hidden="true" />
                        <span>Back to directory</span>
                    </Link>
                }
            />
            {error ? (
                <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-700">
                    Couldn’t load stores. Refresh to try again.
                </p>
            ) : stores?.length ? (
                <AddEmployeeForm stores={stores} />
            ) : (
                <p className="text-[13.5px] text-[var(--store-muted)]">
                    A store must be available before you can add an employee.
                </p>
            )}
        </div>
    );
}
