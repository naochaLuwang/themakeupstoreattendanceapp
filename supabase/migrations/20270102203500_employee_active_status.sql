-- Add soft-deactivation support to public.profiles so former staff can be
-- blocked from signing in without losing attendance, shift, or payroll history.
BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;

CREATE INDEX IF NOT EXISTS profiles_active_store_idx
  ON public.profiles(store_id, is_active);

COMMIT;
