import type { LeaveType } from './allowances';

export type LeaveTables = {
    annual_leave_allowances: {
        Row: { id: string; employee_id: string; year: number; leave_type: LeaveType; days: number; created_at: string; updated_at: string; created_by: string };
        Insert: { id?: string; employee_id: string; year: number; leave_type: LeaveType; days: number; created_at?: string; updated_at?: string; created_by: string };
        Update: { id?: string; employee_id?: string; year?: number; leave_type?: LeaveType; days?: number; created_at?: string; updated_at?: string; created_by?: string };
        Relationships: [];
    };
    annual_leave_allowance_history: {
        Row: { id: string; allowance_id: string; employee_id: string; year: number; leave_type: LeaveType; previous_days: number | null; days: number; created_at: string; updated_at: string; created_by: string };
        Insert: { id?: string; allowance_id: string; employee_id: string; year: number; leave_type: LeaveType; previous_days?: number | null; days: number; created_at?: string; updated_at?: string; created_by: string };
        Update: { id?: string; allowance_id?: string; employee_id?: string; year?: number; leave_type?: LeaveType; previous_days?: number | null; days?: number; created_at?: string; updated_at?: string; created_by?: string };
        Relationships: [];
    };
};
