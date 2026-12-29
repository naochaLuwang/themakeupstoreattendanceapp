-- Calendar-year leave allowances. Existing untyped requests remain historical and
-- are not charged to a new allowance until an admin assigns a type on approval.
BEGIN;

ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS leave_type text;
ALTER TABLE public.leave_requests
  DROP CONSTRAINT IF EXISTS leave_requests_leave_type_check;
ALTER TABLE public.leave_requests
  ADD CONSTRAINT leave_requests_leave_type_check
  CHECK (leave_type IN ('paid', 'casual', 'medical'));

CREATE TABLE public.annual_leave_allowances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id),
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  leave_type text NOT NULL CHECK (leave_type IN ('paid', 'casual', 'medical')),
  days integer NOT NULL CHECK (days BETWEEN 0 AND 366),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  UNIQUE (employee_id, year, leave_type)
);

CREATE TABLE public.annual_leave_allowance_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  allowance_id uuid NOT NULL REFERENCES public.annual_leave_allowances(id),
  employee_id uuid NOT NULL REFERENCES public.profiles(id),
  year integer NOT NULL,
  leave_type text NOT NULL,
  previous_days integer,
  days integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles(id)
);

CREATE INDEX annual_leave_allowances_year_idx ON public.annual_leave_allowances(year, employee_id);
CREATE INDEX annual_leave_allowance_history_employee_idx ON public.annual_leave_allowance_history(employee_id, year, created_at DESC);
CREATE INDEX leave_requests_allowance_idx ON public.leave_requests(employee_id, leave_type, status, start_date, end_date);

ALTER TABLE public.annual_leave_allowances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annual_leave_allowance_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY annual_leave_allowances_read ON public.annual_leave_allowances
FOR SELECT TO authenticated USING (
  employee_id = (SELECT auth.uid()) OR EXISTS (
    SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = annual_leave_allowances.employee_id
    WHERE actor.id = (SELECT auth.uid()) AND actor.role = 'admin'
      AND (actor.store_id IS NULL OR actor.store_id = employee.store_id)
  )
);
CREATE POLICY annual_leave_allowances_insert ON public.annual_leave_allowances
FOR INSERT TO authenticated WITH CHECK (
  created_by = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = annual_leave_allowances.employee_id
    WHERE actor.id = (SELECT auth.uid()) AND actor.role = 'admin' AND employee.role = 'employee'
      AND (actor.store_id IS NULL OR actor.store_id = employee.store_id)
  )
);
CREATE POLICY annual_leave_allowances_update ON public.annual_leave_allowances
FOR UPDATE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = annual_leave_allowances.employee_id
    WHERE actor.id = (SELECT auth.uid()) AND actor.role = 'admin'
      AND (actor.store_id IS NULL OR actor.store_id = employee.store_id))
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = annual_leave_allowances.employee_id
    WHERE actor.id = (SELECT auth.uid()) AND actor.role = 'admin' AND employee.role = 'employee'
      AND (actor.store_id IS NULL OR actor.store_id = employee.store_id))
);
CREATE POLICY annual_leave_allowance_history_read ON public.annual_leave_allowance_history
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = annual_leave_allowance_history.employee_id
    WHERE actor.id = (SELECT auth.uid()) AND actor.role = 'admin'
      AND (actor.store_id IS NULL OR actor.store_id = employee.store_id))
);

CREATE FUNCTION public.guard_annual_leave_allowance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE used_days integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = NEW.employee_id
    WHERE actor.id = auth.uid() AND actor.role = 'admin' AND employee.role = 'employee'
      AND (actor.store_id IS NULL OR actor.store_id = employee.store_id)) THEN
    RAISE EXCEPTION 'Administrator access required.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.employee_id, OLD.year, OLD.leave_type, OLD.created_by)
      IS DISTINCT FROM (NEW.employee_id, NEW.year, NEW.leave_type, NEW.created_by) THEN
    RAISE EXCEPTION 'Allowance identity cannot be changed.' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(LEAST(r.end_date, make_date(NEW.year,12,31))
                      - GREATEST(r.start_date, make_date(NEW.year,1,1)) + 1), 0)::integer
  INTO used_days FROM public.leave_requests r
  WHERE r.employee_id = NEW.employee_id AND r.leave_type = NEW.leave_type AND r.status = 'approved'
    AND r.start_date <= make_date(NEW.year,12,31) AND r.end_date >= make_date(NEW.year,1,1);
  IF NEW.days < used_days THEN
    RAISE EXCEPTION 'Allowance cannot be less than % approved calendar days.', used_days USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_annual_leave_allowance BEFORE INSERT OR UPDATE ON public.annual_leave_allowances
FOR EACH ROW EXECUTE FUNCTION public.guard_annual_leave_allowance();

CREATE FUNCTION public.log_annual_leave_allowance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.days IS DISTINCT FROM NEW.days THEN
    INSERT INTO public.annual_leave_allowance_history
      (allowance_id, employee_id, year, leave_type, previous_days, days, created_by)
    VALUES (NEW.id, NEW.employee_id, NEW.year, NEW.leave_type,
      CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.days END, NEW.days, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER log_annual_leave_allowance AFTER INSERT OR UPDATE ON public.annual_leave_allowances
FOR EACH ROW EXECUTE FUNCTION public.log_annual_leave_allowance();

CREATE FUNCTION public.guard_leave_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE y integer; allocation integer; used_days integer; requested_days integer;
BEGIN
  IF NEW.start_date > NEW.end_date THEN
    RAISE EXCEPTION 'Leave end date must follow start date.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved'
      AND (OLD.employee_id, OLD.start_date, OLD.end_date, OLD.leave_type, OLD.status)
      IS DISTINCT FROM (NEW.employee_id, NEW.start_date, NEW.end_date, NEW.leave_type, NEW.status)
      AND NOT (OLD.employee_id = NEW.employee_id AND OLD.start_date = NEW.start_date
        AND OLD.end_date = NEW.end_date AND OLD.status = NEW.status
        AND OLD.leave_type IS NULL AND NEW.leave_type IS NOT NULL) THEN
    RAISE EXCEPTION 'Approved leave cannot be changed.' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved'
    OR (OLD.leave_type IS NULL AND NEW.leave_type IS NOT NULL)) THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles actor JOIN public.profiles employee ON employee.id = NEW.employee_id
      WHERE actor.id = auth.uid() AND (
        (actor.role = 'admin' AND (actor.store_id IS NULL OR actor.store_id = employee.store_id))
        OR (actor.role = 'manager' AND actor.store_id IS NOT NULL AND actor.store_id = employee.store_id))) THEN
      RAISE EXCEPTION 'Manager access required to approve leave.' USING ERRCODE = '42501';
    END IF;
    IF NEW.leave_type IS NULL THEN
      RAISE EXCEPTION 'Choose a leave type before approval.' USING ERRCODE = '23514';
    END IF;
    FOR y IN SELECT generate_series(extract(year FROM NEW.start_date)::integer, extract(year FROM NEW.end_date)::integer) LOOP
      SELECT days INTO allocation FROM public.annual_leave_allowances
        WHERE employee_id = NEW.employee_id AND year = y AND leave_type = NEW.leave_type FOR UPDATE;
      IF allocation IS NULL THEN
        RAISE EXCEPTION 'Assign % leave days for % before approval.', NEW.leave_type, y USING ERRCODE = '23514';
      END IF;
      SELECT COALESCE(sum(LEAST(r.end_date, make_date(y,12,31))
                          - GREATEST(r.start_date, make_date(y,1,1)) + 1), 0)::integer
      INTO used_days FROM public.leave_requests r
      WHERE r.employee_id = NEW.employee_id AND r.leave_type = NEW.leave_type AND r.status = 'approved'
        AND r.id IS DISTINCT FROM NEW.id
        AND r.start_date <= make_date(y,12,31) AND r.end_date >= make_date(y,1,1);
      requested_days := LEAST(NEW.end_date, make_date(y,12,31))
                        - GREATEST(NEW.start_date, make_date(y,1,1)) + 1;
      IF used_days + requested_days > allocation THEN
        RAISE EXCEPTION 'Only % % leave days remain for %.', GREATEST(allocation - used_days, 0), NEW.leave_type, y USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_leave_approval BEFORE INSERT OR UPDATE ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_leave_approval();

GRANT SELECT, INSERT, UPDATE ON public.annual_leave_allowances TO authenticated;
GRANT SELECT ON public.annual_leave_allowance_history TO authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
                    AND schemaname = 'public' AND tablename = 'annual_leave_allowances') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.annual_leave_allowances;
  END IF;
END $$;
COMMIT;
