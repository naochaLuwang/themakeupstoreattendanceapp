'use client'

import Link from 'next/link'
import { AlertCircle, Clock, MessageSquare, Paperclip, User } from 'lucide-react'
import { getAttendanceDate } from '@/lib/attendance/date'

interface TaskCardProps {
  id: string
  title: string
  description?: string | null
  priority: string
  status: string
  due_date: string | null
  assignee_name: string | null
  assigned_by_name?: string | null
  comment_count?: number
  attachment_count?: number
  category: string | null
  basePath: string
  isEmployeeView?: boolean
}

const IST_TIME_ZONE = 'Asia/Kolkata'

function formatDueBadge(dueDate: string | null, status: string): { label: string; tone: 'overdue' | 'today' | 'normal' } | null {
  if (!dueDate) return null
  const parsed = new Date(dueDate)
  if (!Number.isFinite(parsed.getTime())) return null
  const dueIso = getAttendanceDate(parsed)
  const todayIso = getAttendanceDate()
  const isClosed = status === 'completed' || status === 'cancelled'

  const shortDate = parsed.toLocaleDateString('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: 'numeric',
    month: 'short',
  })

  if (!isClosed && dueIso < todayIso) {
    return { label: `Overdue · ${shortDate}`, tone: 'overdue' }
  }
  if (!isClosed && dueIso === todayIso) {
    return { label: 'Due today', tone: 'today' }
  }
  return { label: shortDate, tone: 'normal' }
}

const priorityTone: Record<string, { color: string; bg: string; label: string }> = {
  urgent: { color: 'var(--store-negative)', bg: 'color-mix(in srgb, var(--store-negative) 12%, transparent)', label: 'Urgent' },
  high: { color: 'var(--store-warning)', bg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)', label: 'High' },
  medium: { color: '#2563eb', bg: 'color-mix(in srgb, #3b82f6 12%, transparent)', label: 'Medium' },
  low: { color: 'var(--store-muted)', bg: 'var(--store-raised)', label: 'Low' },
}

const statusTone: Record<string, { color: string; bg: string; label: string }> = {
  pending: { color: 'var(--store-warning)', bg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)', label: 'Pending' },
  in_progress: { color: 'var(--store-accent-ink)', bg: 'var(--store-accent-soft)', label: 'In progress' },
  completed: { color: 'var(--store-positive)', bg: 'color-mix(in srgb, var(--store-positive) 12%, transparent)', label: 'Completed' },
  cancelled: { color: 'var(--store-muted)', bg: 'var(--store-raised)', label: 'Cancelled' },
}

export default function TaskCard({
  id,
  title,
  description,
  priority,
  status,
  due_date,
  assignee_name,
  assigned_by_name,
  comment_count = 0,
  attachment_count = 0,
  category,
  basePath,
  isEmployeeView = false,
}: TaskCardProps) {
  const ps = priorityTone[priority] || priorityTone.medium
  const ss = statusTone[status] || statusTone.pending
  const due = formatDueBadge(due_date, status)
  const personLabel = isEmployeeView
    ? assigned_by_name ? `From ${assigned_by_name}` : null
    : assignee_name

  return (
    <Link
      href={`${basePath}/${id}`}
      className="block rounded-2xl border p-4 transition-colors hover:opacity-95 active:scale-[0.99]"
      style={{
        borderColor: due?.tone === 'overdue'
          ? 'color-mix(in srgb, var(--store-negative) 40%, var(--store-border))'
          : 'var(--store-border)',
        background: 'var(--store-surface)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ color: ps.color, background: ps.bg }}
          >
            {ps.label}
          </span>
          {category && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium capitalize"
              style={{ color: 'var(--store-muted)', background: 'var(--store-raised)' }}
            >
              {category}
            </span>
          )}
        </div>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
          style={{ color: ss.color, background: ss.bg }}
        >
          {ss.label}
        </span>
      </div>

      <h3
        className={`mt-2 text-sm font-semibold leading-snug ${status === 'completed' ? 'line-through opacity-75' : ''}`}
        style={{ color: 'var(--store-ink)' }}
      >
        {title}
      </h3>

      {description && (
        <p
          className="mt-1 line-clamp-1 text-xs"
          style={{ color: 'var(--store-secondary)' }}
        >
          {description}
        </p>
      )}

      <div
        className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]"
        style={{ borderColor: 'var(--store-border)', color: 'var(--store-muted)' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          {due && (
            <span
              className="inline-flex items-center gap-1 font-medium"
              style={{
                color: due.tone === 'overdue'
                  ? 'var(--store-negative)'
                  : due.tone === 'today'
                    ? 'var(--store-warning)'
                    : 'var(--store-secondary)',
              }}
            >
              {due.tone === 'overdue' ? <AlertCircle size={12} aria-hidden /> : <Clock size={12} aria-hidden />}
              {due.label}
            </span>
          )}
          {personLabel && (
            <span className="inline-flex items-center gap-1 truncate">
              <User size={12} aria-hidden />
              {personLabel}
            </span>
          )}
        </div>

        {(comment_count > 0 || attachment_count > 0) && (
          <div className="flex items-center gap-2.5">
            {comment_count > 0 && (
              <span className="inline-flex items-center gap-1" aria-label={`${comment_count} comments`}>
                <MessageSquare size={12} aria-hidden />
                {comment_count}
              </span>
            )}
            {attachment_count > 0 && (
              <span className="inline-flex items-center gap-1" aria-label={`${attachment_count} attachments`}>
                <Paperclip size={12} aria-hidden />
                {attachment_count}
              </span>
            )}
          </div>
        )}
      </div>
    </Link>
  )
}
