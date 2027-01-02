'use client'

import { useState, useEffect, useCallback, useId, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getAttendanceDate } from '@/lib/attendance/date'
import { Search, Filter, Plus, X, ClipboardList, MessageSquare, Paperclip } from 'lucide-react'
import { TASK_PRIORITIES, TASK_STATUSES, TASK_CATEGORIES } from '@/lib/store-ops/constants'
import type { TaskWithRelations } from '@/lib/store-ops/types'
import TaskCard from './TaskCard'

interface TaskListProps {
  assignedTo?: string
  initialData: TaskWithRelations[]
  total: number
  page: number
  totalPages: number
  basePath: string
  canCreate: boolean
  employees?: { id: string; full_name: string | null }[]
}

const IST_TIME_ZONE = 'Asia/Kolkata'

const statusStyles: Record<string, { color: string; bg: string }> = {
  pending: { color: 'var(--store-warning)', bg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)' },
  in_progress: { color: 'var(--store-accent-ink)', bg: 'var(--store-accent-soft)' },
  completed: { color: 'var(--store-positive)', bg: 'color-mix(in srgb, var(--store-positive) 12%, transparent)' },
  cancelled: { color: 'var(--store-muted)', bg: 'var(--store-raised)' },
}

const priorityTableStyles: Record<string, { color: string; bg: string }> = {
  urgent: { color: 'var(--store-negative)', bg: 'color-mix(in srgb, var(--store-negative) 12%, transparent)' },
  high: { color: 'var(--store-warning)', bg: 'color-mix(in srgb, var(--store-warning) 14%, transparent)' },
  medium: { color: '#2563eb', bg: 'color-mix(in srgb, #3b82f6 12%, transparent)' },
  low: { color: 'var(--store-muted)', bg: 'var(--store-raised)' },
}

function formatDueTable(dueDate: string | null, status: string): { label: string; color: string } {
  if (!dueDate) return { label: '—', color: 'var(--store-muted)' }
  const parsed = new Date(dueDate)
  if (!Number.isFinite(parsed.getTime())) return { label: '—', color: 'var(--store-muted)' }
  const dueIso = getAttendanceDate(parsed)
  const todayIso = getAttendanceDate()
  const isClosed = status === 'completed' || status === 'cancelled'
  const shortDate = parsed.toLocaleDateString('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: 'numeric',
    month: 'short',
  })
  if (!isClosed && dueIso < todayIso) return { label: `Overdue · ${shortDate}`, color: 'var(--store-negative)' }
  if (!isClosed && dueIso === todayIso) return { label: 'Due today', color: 'var(--store-warning)' }
  return { label: shortDate, color: 'var(--store-secondary)' }
}

export default function TaskList({
  initialData, total, page: initialPage, totalPages: initialTotalPages, basePath, canCreate, employees, assignedTo
}: TaskListProps) {
  const router = useRouter()
  const filterId = useId()
  const supabase = useMemo(() => createClient(), [])
  const isEmployeeView = Boolean(assignedTo)

  const [data, setData] = useState(initialData)
  const [totalCount, setTotalCount] = useState(total)
  const [currentPage, setCurrentPage] = useState(initialPage)
  const [totalPages, setTotalPages] = useState(initialTotalPages)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [sortBy, setSortBy] = useState<'due' | 'newest'>(isEmployeeView ? 'due' : 'newest')
  const [showFilters, setShowFilters] = useState(false)

  const fetchData = useCallback(async (pageNum: number) => {
    setLoading(true)
    let query = supabase
      .from('tasks')
      .select(`
        *,
        assigned_to_profile:profiles!assigned_to(full_name),
        assigned_by_profile:profiles!assigned_by(full_name),
        task_comments(*, profiles:profiles!created_by(full_name)),
        task_attachments(*)
      `, { count: 'exact' })

    if (assignedTo) query = query.eq('assigned_to', assignedTo)
    if (search.trim()) {
      query = query.ilike('title', `%${search.trim()}%`)
    }
    if (statusFilter) query = query.eq('status', statusFilter)
    if (priorityFilter) query = query.eq('priority', priorityFilter)
    if (categoryFilter) query = query.eq('category', categoryFilter)
    if (assigneeFilter) query = query.eq('assigned_to', assigneeFilter)

    const limit = 20
    const offset = (pageNum - 1) * limit
    if (sortBy === 'due') {
      query = query.order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false })
    } else {
      query = query.order('created_at', { ascending: false })
    }
    query = query.range(offset, offset + limit - 1)

    const { data: results, count, error: queryError } = await query
    setLoadError(queryError ? 'Tasks could not be loaded. Refresh to retry.' : null)
    if (results) setData(results as unknown as TaskWithRelations[])
    if (count !== null) {
      setTotalCount(count)
      setTotalPages(Math.ceil(count / limit))
    }
    setLoading(false)
  }, [search, statusFilter, priorityFilter, categoryFilter, assigneeFilter, sortBy, supabase, assignedTo])

  const didMountRef = useRef(false)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      return
    }
    void fetchData(currentPage)
  }, [currentPage, fetchData])

  useEffect(() => {
    const channelName = assignedTo ? `tasks_realtime_${assignedTo}` : 'tasks_realtime_all'
    const taskFilter = assignedTo
      ? { event: '*' as const, schema: 'public', table: 'tasks', filter: `assigned_to=eq.${assignedTo}` }
      : { event: '*' as const, schema: 'public', table: 'tasks' }

    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', taskFilter, () => {
        void fetchData(currentPage)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_comments' }, () => {
        void fetchData(currentPage)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_attachments' }, () => {
        void fetchData(currentPage)
      })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [assignedTo, currentPage, fetchData, supabase])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setCurrentPage(1)
    void fetchData(1)
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('')
    setPriorityFilter('')
    setCategoryFilter('')
    setAssigneeFilter('')
    setCurrentPage(1)
  }

  const hasExtraFilters = Boolean(priorityFilter || categoryFilter || assigneeFilter)
  const hasFilters = Boolean(search || statusFilter || hasExtraFilters)

  return (
    <div className="ops-record-list space-y-4">
      {loadError && (
        <p
          role="alert"
          className="rounded-xl border p-3 text-sm"
          style={{
            borderColor: 'color-mix(in srgb, var(--store-negative) 35%, var(--store-border))',
            background: 'color-mix(in srgb, var(--store-negative) 8%, transparent)',
            color: 'var(--store-negative)',
          }}
        >
          {loadError}
        </p>
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl font-medium tracking-tight" style={{ color: 'var(--store-ink)' }}>
            {isEmployeeView ? 'My tasks' : 'Tasks'}
          </h1>
          <p className="text-xs" style={{ color: 'var(--store-muted)' }}>
            {totalCount} task{totalCount !== 1 ? 's' : ''}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => router.push(`${basePath}/new`)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-medium transition-opacity hover:opacity-90"
            style={{ background: 'var(--store-ink)', color: 'var(--store-surface)' }}
          >
            <Plus size={14} aria-hidden />
            New task
          </button>
        )}
      </div>

      {/* Search & Filter Toggle */}
      <div className="flex items-center gap-2">
        <form onSubmit={handleSearch} className="relative flex-1">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--store-muted)' }}
          />
          <input
            aria-label="Search tasks"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks…"
            className="h-10 w-full rounded-xl border pl-10 pr-3 text-sm outline-none transition-colors"
            style={{
              borderColor: 'var(--store-border)',
              background: 'var(--store-surface)',
              color: 'var(--store-ink)',
            }}
          />
        </form>
        <button
          type="button"
          aria-label="More filters"
          aria-expanded={showFilters}
          aria-controls={filterId}
          onClick={() => setShowFilters(!showFilters)}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors"
          style={
            showFilters || hasExtraFilters
              ? { borderColor: 'var(--store-ink)', background: 'var(--store-ink)', color: 'var(--store-surface)' }
              : { borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-secondary)' }
          }
        >
          <Filter size={16} aria-hidden />
        </button>
      </div>

      {/* 1-Tap Quick Status Pills */}
      <div
        role="group"
        aria-label="Filter by task status"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
        style={{ scrollbarWidth: 'none' }}
      >
        {([
          ['', 'All'],
          ['pending', 'Pending'],
          ['in_progress', 'In progress'],
          ['completed', 'Completed'],
        ] as const).map(([key, label]) => {
          const active = statusFilter === key
          return (
            <button
              key={key || 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => { setStatusFilter(key); setCurrentPage(1) }}
              className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
              style={
                active
                  ? { borderColor: 'var(--store-ink)', background: 'var(--store-ink)', color: 'var(--store-surface)' }
                  : { borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-secondary)' }
              }
            >
              {label}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => { setSortBy(current => current === 'due' ? 'newest' : 'due'); setCurrentPage(1) }}
          className="ml-auto shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors"
          style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-muted)' }}
        >
          Sort: {sortBy === 'due' ? 'Due soon' : 'Newest'}
        </button>
      </div>

      {/* Expanded Filter Panel */}
      {showFilters && (
        <div
          id={filterId}
          role="region"
          aria-label="Task filters"
          className="space-y-3 rounded-2xl border p-4"
          style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--store-secondary)' }}>More filters</h3>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-xs font-medium"
                style={{ color: 'var(--store-muted)' }}
              >
                <X size={12} aria-hidden /> Clear all
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => { setPriorityFilter(e.target.value); setCurrentPage(1) }}
              className="h-10 w-full rounded-xl border px-3 text-xs font-medium outline-none"
              style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }}
            >
              <option value="">All priorities</option>
              {TASK_PRIORITIES.map(p => (
                <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
              ))}
            </select>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1) }}
              className="h-10 w-full rounded-xl border px-3 text-xs font-medium outline-none"
              style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }}
            >
              <option value="">All categories</option>
              {TASK_CATEGORIES.map(c => (
                <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1) }}
              className="h-10 w-full rounded-xl border px-3 text-xs font-medium outline-none"
              style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }}
            >
              <option value="">All statuses</option>
              {TASK_STATUSES.map(s => (
                <option key={s} value={s}>{s.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>
              ))}
            </select>
            {!assignedTo && (
              <select
                aria-label="Filter by assignee"
                value={assigneeFilter}
                onChange={(e) => { setAssigneeFilter(e.target.value); setCurrentPage(1) }}
                className="h-10 w-full rounded-xl border px-3 text-xs font-medium outline-none"
                style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)', color: 'var(--store-ink)' }}
              >
                <option value="">All assignees</option>
                {(employees || []).map(e => (
                  <option key={e.id} value={e.id}>{e.full_name || 'Unknown'}</option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* Desktop Table */}
      <div
        className="hidden overflow-hidden rounded-2xl border md:block"
        style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
      >
        <table className="w-full">
          <thead>
            <tr className="border-b" style={{ borderColor: 'var(--store-border)', background: 'var(--store-canvas)' }}>
              <th className="px-4 py-3 text-left text-xs font-medium" style={{ color: 'var(--store-muted)' }}>Task</th>
              <th className="px-4 py-3 text-left text-xs font-medium" style={{ color: 'var(--store-muted)' }}>Priority</th>
              <th className="px-4 py-3 text-left text-xs font-medium" style={{ color: 'var(--store-muted)' }}>Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium" style={{ color: 'var(--store-muted)' }}>
                {isEmployeeView ? 'Assigned by' : 'Assignee'}
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium" style={{ color: 'var(--store-muted)' }}>Due</th>
              <th className="px-4 py-3 text-right text-xs font-medium" style={{ color: 'var(--store-muted)' }}>Details</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--store-border)' }}>
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={6} className="px-4 py-3">
                    <div className="h-8 animate-pulse rounded-lg" style={{ background: 'var(--store-raised)' }} />
                  </td>
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-14 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <ClipboardList size={24} style={{ color: 'var(--store-muted)' }} aria-hidden />
                    <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>No tasks found</p>
                    {hasFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="mt-1 text-xs font-medium underline"
                        style={{ color: 'var(--store-accent-ink)' }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              data.map(item => {
                const ps = priorityTableStyles[item.priority] || priorityTableStyles.medium
                const ss = statusStyles[item.status] || statusStyles.pending
                const due = formatDueTable(item.due_date, item.status)
                const commentCount = item.task_comments?.length ?? 0
                const attachmentCount = item.task_attachments?.length ?? 0
                return (
                  <tr
                    key={item.id}
                    onClick={() => router.push(`${basePath}/${item.id}`)}
                    className="cursor-pointer transition-colors hover:opacity-90"
                    style={{ borderColor: 'var(--store-border)' }}
                  >
                    <td className="px-4 py-3.5">
                      <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>{item.title}</p>
                      {item.description && (
                        <p className="mt-0.5 max-w-[260px] truncate text-xs" style={{ color: 'var(--store-muted)' }}>
                          {item.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-medium capitalize"
                        style={{ color: ps.color, background: ps.bg }}
                      >
                        {item.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-medium capitalize"
                        style={{ color: ss.color, background: ss.bg }}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs" style={{ color: 'var(--store-secondary)' }}>
                      {isEmployeeView
                        ? item.assigned_by_profile?.full_name || '—'
                        : item.assigned_to_profile?.full_name || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium" style={{ color: due.color }}>
                      {due.label}
                    </td>
                    <td className="px-4 py-3.5 text-right text-xs" style={{ color: 'var(--store-muted)' }}>
                      <div className="inline-flex items-center gap-2.5">
                        {commentCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare size={12} aria-hidden />
                            {commentCount}
                          </span>
                        )}
                        {attachmentCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Paperclip size={12} aria-hidden />
                            {attachmentCount}
                          </span>
                        )}
                        {item.category && <span className="capitalize">{item.category}</span>}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="space-y-2.5 md:hidden">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl" style={{ background: 'var(--store-raised)' }} />
          ))
        ) : data.length === 0 ? (
          <div
            className="flex flex-col items-center gap-1.5 rounded-2xl border py-12 text-center"
            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)' }}
          >
            <ClipboardList size={24} style={{ color: 'var(--store-muted)' }} aria-hidden />
            <p className="text-sm font-medium" style={{ color: 'var(--store-ink)' }}>No tasks found</p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-1 text-xs font-medium underline"
                style={{ color: 'var(--store-accent-ink)' }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          data.map(item => (
            <TaskCard
              key={item.id}
              id={item.id}
              title={item.title}
              description={item.description}
              priority={item.priority}
              status={item.status}
              due_date={item.due_date}
              assignee_name={item.assigned_to_profile?.full_name || null}
              assigned_by_name={item.assigned_by_profile?.full_name || null}
              comment_count={item.task_comments?.length ?? 0}
              attachment_count={item.task_attachments?.length ?? 0}
              category={item.category}
              basePath={basePath}
              isEmployeeView={isEmployeeView}
            />
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="rounded-xl border px-3.5 py-2 text-xs font-medium disabled:opacity-35"
            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
          >
            Prev
          </button>
          <span className="px-2 text-xs" style={{ color: 'var(--store-muted)' }}>
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="rounded-xl border px-3.5 py-2 text-xs font-medium disabled:opacity-35"
            style={{ borderColor: 'var(--store-border)', background: 'var(--store-surface)', color: 'var(--store-ink)' }}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
