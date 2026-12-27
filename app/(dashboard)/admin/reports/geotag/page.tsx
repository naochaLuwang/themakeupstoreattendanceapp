import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffAccess } from '@/lib/admin-client';
import { getAttendanceDate } from '@/lib/attendance/date';
import { addScheduleDays } from '@/lib/attendance/schedule';
import GeotagAnalysisClient, {
    type GeotagRecord,
    type GeotagStore,
} from '@/components/admin/GeotagAnalysisClient';
import AdminPageSkeleton from '@/components/admin/AdminPageSkeleton';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function GeotagReportContent({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
    const access = await getStaffAccess();
    if (!access) redirect('/login');

    const { date } = await searchParams;
    const todayIst = getAttendanceDate();
    const targetDate = date && ISO_DATE_RE.test(date) ? date : todayIst;
    const nextDate = addScheduleDays(targetDate, 1);

    // Query exact IST day bounds converted to UTC instants.
    const startIso = new Date(`${targetDate}T00:00:00+05:30`).toISOString();
    const endIso = new Date(`${nextDate}T00:00:00+05:30`).toISOString();

    const [attendanceRes, storesRes] = await Promise.all([
        access.client
            .from('attendance')
            .select(`
                id,
                check_in,
                check_out,
                check_in_lat,
                check_in_lng,
                is_within_geofence,
                distance_meters,
                location_accuracy,
                attendance_method,
                entry_point,
                verification_status,
                check_out_distance_meters,
                check_out_location_accuracy,
                check_out_method,
                store_id,
                profiles (full_name, role),
                stores (id, name, lat, lng, radius_meters)
            `)
            .gte('check_in', startIso)
            .lt('check_in', endIso)
            .order('check_in', { ascending: false }),
        access.client
            .from('stores')
            .select('id, name')
            .order('name'),
    ]);

    return (
        <GeotagAnalysisClient
            records={(attendanceRes.data ?? []) as unknown as GeotagRecord[]}
            stores={(storesRes.data ?? []) as GeotagStore[]}
            selectedDate={targetDate}
            todayIst={todayIst}
            loadError={attendanceRes.error?.message ?? null}
        />
    );
}

export default function GeotagReportPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
    return (
        <Suspense fallback={<AdminPageSkeleton />}>
            <GeotagReportContent searchParams={searchParams} />
        </Suspense>
    );
}
