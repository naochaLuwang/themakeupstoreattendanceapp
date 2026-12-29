# THE MAKEUP STORE HRM

Staff attendance and store operations for THE MAKEUP STORE. The web app uses Next.js App Router, TypeScript, Tailwind CSS, and Supabase Auth, Postgres, Storage, and Realtime. Android and iOS projects use Capacitor to open the hosted web app.

## What the app includes

- **Employees:** attendance, shifts, leave requests, payslips, notifications, and assigned store operations work.
- **Managers:** leave approvals, shift planning, store operations reviews, audits, and task assignment where their role and store permit it.
- **Admins:** employee and branch setup, payroll, reports, attendance settings, store operations, and annual leave allowances.
- **Store operations:** shelf inspections, damage reports, testers, daily checklists, tasks, audits, incidents, restocking, notifications, and reports. This module does not replace BillBook POS.

## Annual leave allowances

Admins assign **Paid Leave**, **Casual Leave**, and **Medical Leave** under **Scheduling → Leave allowances**. Each employee has a separate allowance for each calendar year, January 1 through December 31. Approved requests count calendar days, including weekends and holidays. A request that crosses New Year uses days from each affected year. Unused days do not carry forward.

Employees choose a leave type when requesting time off and see assigned, approved, pending, and remaining days. Managers can approve requests but cannot edit allowances. Approval is checked in the database against the remaining allowance. Existing untyped requests remain available; approved legacy requests can be classified after allowances are assigned. The module does not change payroll calculations.

Apply [`20261229120000_annual_leave_allowances.sql`](supabase/migrations/20261229120000_annual_leave_allowances.sql) to the intended Supabase project **before deploying the matching web code**. See [annual leave documentation](docs/annual-leave-allowances.md) for schema, permissions, and legacy behavior. Pushing this repository to GitHub does not apply the migration or deploy the website.

## Local setup

Requirements: Node.js 22 or newer, npm, and access to the intended Supabase project.

1. Install dependencies: `npm install`.
2. Create `.env.local` in the project root with the project URL and publishable key:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=your-project-url
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

3. Apply the database migrations needed for the features you intend to run. Review [attendance rollout](docs/smart-attendance/platform-setup.md), [store operations deployment](docs/store-operations.txt), and [annual leave deployment](docs/annual-leave-allowances.md) before changing a hosted database.
4. Start the app with `npm run dev` and open `http://localhost:3000`.

Server workers, push delivery, and privileged maintenance need additional server-only credentials. Keep `SUPABASE_SERVICE_ROLE_KEY` and worker or FCM secrets out of source control and client-side environment variables. See [notification setup](docs/smart-attendance/firebase-setup.md) and [store operations deployment](docs/store-operations.txt) for the features that use them.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
node --test tests/*.test.mjs
PYTHONDONTWRITEBYTECODE=1 python3 tests/annual-leave-allowances-database.py
```

The database test creates a disposable local PostgreSQL cluster with fictional staff and removes it afterward. It requires local PostgreSQL binaries. Other database regression tests are in `tests/`.

## Deployment and mobile apps

Deploy schema changes and matching Next.js code together, then verify with real admin, manager, and employee accounts. Keep hosted database credentials out of Git. The Android and iOS wrappers load the hosted HTTPS app, so a GitHub push or native rebuild alone does not update the web service. See [Android release](docs/android-release.txt), [iOS release](docs/ios-release.txt), and [smart attendance setup](docs/smart-attendance/platform-setup.md).

## Further documentation

- [Store operations](docs/store-operations.txt)
- [Annual leave allowances](docs/annual-leave-allowances.md)
- [Smart attendance implementation](docs/smart-attendance/implementation-report.md)
- [Smart Scan and QR stations](docs/smart-attendance/smart-scan.md)
- [Shift locking](docs/shift-locking.txt)
- [Android experience](docs/android-experience.txt)
