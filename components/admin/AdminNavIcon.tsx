import {
    BarChart3,
    Bell,
    Building2,
    CalendarDays,
    CalendarRange,
    ClipboardCheck,
    CreditCard,
    FileSpreadsheet,
    LayoutDashboard,
    MapPin,
    Palmtree,
    QrCode,
    RefreshCcw,
    Store,
    Users,
} from 'lucide-react';
import type { AdminNavIconKey } from '@/lib/admin/navigation';

const iconMap = {
    overview: LayoutDashboard,
    attendance: ClipboardCheck,
    storeOps: Store,
    planner: CalendarDays,
    roster: CalendarRange,
    leaves: Palmtree,
    swaps: RefreshCcw,
    consolidated: FileSpreadsheet,
    graphs: BarChart3,
    geotag: MapPin,
    payroll: CreditCard,
    employees: Users,
    branches: Building2,
    stations: QrCode,
    notifications: Bell,
} as const;

export default function AdminNavIcon({ name, size = 18 }: { name: AdminNavIconKey; size?: number }) {
    const Icon = iconMap[name];
    return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />;
}
