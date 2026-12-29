# Annual leave allowances

The leave year runs from January 1 through December 31. All approved days count as
calendar days, including weekends and holidays. Unused days do not carry into the
next year. Admins enter a fresh allowance for each employee, year, and type:
paid, casual, and medical. A zero allowance is allowed.

## Schema and deployment

Apply `supabase/migrations/20261229120000_annual_leave_allowances.sql` before
deploying the app. It adds `leave_type` to `leave_requests` and creates
`annual_leave_allowances` plus `annual_leave_allowance_history`. Both new tables
have UUID primary keys, creation/update timestamps, and `created_by`. Row level
security lets employees read their own allowances. Only admins may assign or
change allowances, scoped to their store. Managers may approve requests but
cannot edit allowances.

The migration keeps existing leave requests. Old requests have a null type and
remain visible in history. An admin or manager must choose a type when approving
an old pending request. Already approved untyped requests can be classified from
the Leaves page after the relevant allowances are assigned. Classification is
checked against each affected year's balance. Until classified, these requests
do not reduce any balance. The migration does not automatically assign values or
alter payroll.

Database triggers reject an allowance reduction below already approved days and
reject approval without sufficient days. Approval locks the corresponding
allowance rows, so concurrent approvals cannot overspend the same balance. A
request spanning New Year is charged separately to each calendar year. Approved
requests cannot have their dates, employee, type, or status changed afterward,
apart from one-time classification of an approved legacy request with no type.

## UI

Admins use **Scheduling → Leave allowances** to set days per employee and year.
The page shows approved, pending, and remaining days plus recent changes.
Employees choose a type when requesting time off and see their current-year
balances. The existing **Leaves** page continues to handle manager approval.

The database is the authority for balances. Pending requests are displayed but
do not reduce the remaining approved balance. An approval can fail if another
request was approved first; the database message explains the remaining days.
