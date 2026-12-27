-- Payroll enhancements: payment metadata, pay period locks, and salaried/monthly-fixed pay support.
-- Idempotent migration following Supabase Postgres best practices.
BEGIN;

-- 1. Payment metadata & audit columns on public.payroll_records
ALTER TABLE public.payroll_records
  ADD COLUMN IF NOT EXISTS payment_method text
    CHECK (payment_method IS NULL OR payment_method IN ('upi', 'bank', 'cash', 'other')),
  ADD COLUMN IF NOT EXISTS reference_id text
    CHECK (reference_id IS NULL OR char_length(reference_id) <= 120),
  ADD COLUMN IF NOT EXISTS notes text
    CHECK (notes IS NULL OR char_length(notes) <= 500),
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_payroll_records_employee_month
  ON public.payroll_records (employee_id, month_year DESC);

CREATE INDEX IF NOT EXISTS idx_payroll_records_created_by
  ON public.payroll_records (created_by)
  WHERE created_by IS NOT NULL;

-- 2. Pay mode & fixed monthly salary on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pay_type text NOT NULL DEFAULT 'hourly'
    CHECK (pay_type IN ('hourly', 'monthly_fixed')),
  ADD COLUMN IF NOT EXISTS monthly_salary numeric(12, 2)
    CHECK (monthly_salary IS NULL OR monthly_salary >= 0);

-- 3. Payroll period locking table (prevents accidental double-settlements once finalized)
CREATE TABLE IF NOT EXISTS public.payroll_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_key text NOT NULL UNIQUE
    CHECK (period_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'locked')),
  locked_at timestamptz,
  locked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_payroll_periods_locked_by
  ON public.payroll_periods (locked_by)
  WHERE locked_by IS NOT NULL;

ALTER TABLE public.payroll_periods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payroll_periods_select_staff ON public.payroll_periods;
CREATE POLICY payroll_periods_select_staff
  ON public.payroll_periods
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role IN ('admin', 'manager')
    )
  );

DROP POLICY IF EXISTS payroll_periods_manage_admin ON public.payroll_periods;
CREATE POLICY payroll_periods_manage_admin
  ON public.payroll_periods
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
    )
  );

-- 4. Keep updated_at current automatically
CREATE OR REPLACE FUNCTION hrm_private.touch_payroll_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION hrm_private.touch_payroll_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_payroll_records_updated_at ON public.payroll_records;
CREATE TRIGGER trg_payroll_records_updated_at
  BEFORE UPDATE ON public.payroll_records
  FOR EACH ROW
  EXECUTE FUNCTION hrm_private.touch_payroll_updated_at();

DROP TRIGGER IF EXISTS trg_payroll_periods_updated_at ON public.payroll_periods;
CREATE TRIGGER trg_payroll_periods_updated_at
  BEFORE UPDATE ON public.payroll_periods
  FOR EACH ROW
  EXECUTE FUNCTION hrm_private.touch_payroll_updated_at();

-- 5. Enforce period locks at the database level so writes fail even outside the UI
CREATE OR REPLACE FUNCTION hrm_private.guard_locked_payroll_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_month text;
BEGIN
  target_month := left(COALESCE(NEW.month_year::text, OLD.month_year::text, ''), 7);
  IF target_month ~ '^\d{4}-(0[1-9]|1[0-2])$' AND EXISTS (
    SELECT 1 FROM public.payroll_periods pp
    WHERE pp.period_key = target_month AND pp.status = 'locked'
  ) THEN
    RAISE EXCEPTION 'PAYROLL_LOCKED: Pay period % is locked. Unlock it before making changes.', target_month
      USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

REVOKE ALL ON FUNCTION hrm_private.guard_locked_payroll_period() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_locked_payroll_period ON public.payroll_records;
CREATE TRIGGER trg_guard_locked_payroll_period
  BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_records
  FOR EACH ROW
  EXECUTE FUNCTION hrm_private.guard_locked_payroll_period();

NOTIFY pgrst, 'reload schema';
COMMIT;
