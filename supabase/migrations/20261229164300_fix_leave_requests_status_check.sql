-- Standardize leave_requests.status check constraint to match application code ('declined').
-- Migrates any existing 'rejected' rows safely before tightening the constraint.
BEGIN;

UPDATE public.leave_requests
SET status = 'declined'
WHERE status = 'rejected';

ALTER TABLE public.leave_requests
  DROP CONSTRAINT IF EXISTS leave_requests_status_check;

ALTER TABLE public.leave_requests
  ADD CONSTRAINT leave_requests_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text]));

COMMIT;
