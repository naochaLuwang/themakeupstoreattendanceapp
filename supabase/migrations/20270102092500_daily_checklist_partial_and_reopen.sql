-- Allow collaborative partial submission (at least 1 item checked), require
-- template photos only on final completion (all items checked), allow same-day
-- reopening (IST), and record a submit/reopen audit trail.
BEGIN;

CREATE TABLE IF NOT EXISTS public.daily_checklist_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_checklist_id uuid NOT NULL REFERENCES public.daily_checklists(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('submitted', 'reopened')),
  completed_count integer NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  total_count integer NOT NULL DEFAULT 0 CHECK (total_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS daily_checklist_events_checklist_idx
  ON public.daily_checklist_events(daily_checklist_id, created_at DESC);

ALTER TABLE public.daily_checklist_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_checklist_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.daily_checklist_events TO authenticated;

DROP POLICY IF EXISTS checklist_events_read ON public.daily_checklist_events;
CREATE POLICY checklist_events_read ON public.daily_checklist_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_checklists c
      WHERE c.id = daily_checklist_events.daily_checklist_id
        AND store_ops_private.in_store(c.store_id)
    )
  );

CREATE OR REPLACE FUNCTION store_ops_private.validate_checklist()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  checklist public.daily_checklists;
  template_item public.checklist_template_items;
  today_ist date := (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
  total_items integer;
  done_items integer;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) IN ('none', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'daily_checklists' THEN
    IF TG_OP = 'INSERT' AND NOT EXISTS (
      SELECT 1 FROM public.checklist_templates
      WHERE id = NEW.template_id AND type = NEW.type AND store_id = NEW.store_id AND is_active
    ) THEN
      RAISE EXCEPTION 'Choose an active template from this store with the matching type';
    END IF;

    IF TG_OP = 'INSERT' AND (NEW.status <> 'in_progress' OR NEW.date <> today_ist) THEN
      RAISE EXCEPTION 'Invalid checklist start';
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF NEW.template_id IS DISTINCT FROM OLD.template_id
         OR NEW.type IS DISTINCT FROM OLD.type
         OR NEW.date IS DISTINCT FROM OLD.date
         OR NEW.superseded_at IS DISTINCT FROM OLD.superseded_at THEN
        RAISE EXCEPTION 'Checklist identity cannot change';
      END IF;

      -- Allow reopening ONLY on the same IST day.
      IF OLD.status = 'completed' THEN
        IF NEW.status = 'in_progress' AND OLD.date = today_ist AND OLD.superseded_at IS NULL THEN
          NEW.completed_by := NULL;
          NEW.completed_at := NULL;
        ELSE
          RAISE EXCEPTION 'Completed checklists from previous days are retained as history';
        END IF;
      ELSIF NEW.status = 'completed' THEN
        SELECT count(*)::integer, count(*) FILTER (WHERE is_completed)::integer
        INTO total_items, done_items
        FROM public.daily_checklist_items
        WHERE daily_checklist_id = NEW.id;

        IF done_items = 0 THEN
          RAISE EXCEPTION 'Check at least one item before submitting';
        END IF;

        -- Require photo proof only when all items are completed (final submit).
        IF total_items > 0 AND done_items = total_items
           AND EXISTS (
             SELECT 1 FROM public.checklist_templates
             WHERE id = NEW.template_id AND requires_photo
           )
           AND nullif(coalesce(NEW.photo_url, OLD.photo_url), '') IS NULL THEN
          RAISE EXCEPTION 'Upload the required checklist photo';
        END IF;

        NEW.photo_url := coalesce(nullif(NEW.photo_url, ''), OLD.photo_url);
        NEW.completed_by := auth.uid();
        NEW.completed_at := clock_timestamp();
      ELSIF NEW.status <> 'in_progress' AND NOT store_ops_private.manager() THEN
        RAISE EXCEPTION 'Manager permission required';
      END IF;
    END IF;

    IF NEW.photo_url IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.photo_url IS DISTINCT FROM OLD.photo_url) THEN
      IF TG_OP = 'INSERT' THEN
        IF split_part(split_part(NEW.photo_url, 'path=', 2), '/', 2) <> auth.uid()::text THEN
          RAISE EXCEPTION 'Invalid photo owner';
        END IF;
      ELSIF NEW.photo_url NOT LIKE '/api/store-ops/media?path=checklists/%'
         OR split_part(split_part(NEW.photo_url, 'path=', 2), '/', 2) <> auth.uid()::text THEN
        RAISE EXCEPTION 'Invalid photo owner';
      END IF;
    END IF;
  ELSE
    SELECT * INTO checklist FROM public.daily_checklists WHERE id = NEW.daily_checklist_id;
    IF NOT FOUND OR checklist.status <> 'in_progress' THEN
      RAISE EXCEPTION 'Checklist is no longer open';
    END IF;
    IF TG_OP = 'INSERT' THEN
      SELECT * INTO template_item FROM public.checklist_template_items
      WHERE id = NEW.template_item_id AND template_id = checklist.template_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item must come from the checklist template';
      END IF;
      NEW.label := template_item.label;
      NEW.is_required := template_item.is_required;
      NEW.requires_photo := template_item.requires_photo;
      NEW.sort_order := template_item.sort_order;
    ELSE
      IF (NEW.label, NEW.is_required, NEW.requires_photo, NEW.template_item_id, NEW.sort_order)
         IS DISTINCT FROM (OLD.label, OLD.is_required, OLD.requires_photo, OLD.template_item_id, OLD.sort_order) THEN
        RAISE EXCEPTION 'Checklist item definition cannot change';
      END IF;
      NEW.completed_by := CASE WHEN NEW.is_completed THEN auth.uid() ELSE NULL END;
      NEW.completed_at := CASE WHEN NEW.is_completed THEN clock_timestamp() ELSE NULL END;
    END IF;
  END IF;

  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION store_ops_private.validate_checklist() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION store_ops_private.log_checklist_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  total_items integer;
  done_items integer;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  IF (OLD.status = 'in_progress' AND NEW.status = 'completed')
     OR (OLD.status = 'completed' AND NEW.status = 'in_progress') THEN
    SELECT count(*)::integer, count(*) FILTER (WHERE is_completed)::integer
    INTO total_items, done_items
    FROM public.daily_checklist_items
    WHERE daily_checklist_id = NEW.id;

    INSERT INTO public.daily_checklist_events(
      daily_checklist_id, action, completed_count, total_count, created_by
    ) VALUES (
      NEW.id,
      CASE WHEN NEW.status = 'completed' THEN 'submitted' ELSE 'reopened' END,
      done_items,
      total_items,
      coalesce(auth.uid(), NEW.completed_by)
    );
  END IF;

  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION store_ops_private.log_checklist_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ops_log_checklist_event ON public.daily_checklists;
CREATE TRIGGER ops_log_checklist_event
  AFTER UPDATE OF status ON public.daily_checklists
  FOR EACH ROW EXECUTE FUNCTION store_ops_private.log_checklist_event();

COMMIT;
