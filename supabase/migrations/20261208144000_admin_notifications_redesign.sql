BEGIN;

-- Admin notification preferences: attendance event filtering & India-time quiet hours.
ALTER TABLE public.store_operation_preferences
 ADD COLUMN IF NOT EXISTS attendance_mode text NOT NULL DEFAULT 'all',
 ADD COLUMN IF NOT EXISTS quiet_start integer,
 ADD COLUMN IF NOT EXISTS quiet_end integer;

ALTER TABLE public.store_operation_preferences
 DROP CONSTRAINT IF EXISTS store_operation_preferences_attendance_mode_check,
 DROP CONSTRAINT IF EXISTS store_operation_preferences_quiet_bounds_check,
 DROP CONSTRAINT IF EXISTS store_operation_preferences_quiet_pair_check;

ALTER TABLE public.store_operation_preferences
 ADD CONSTRAINT store_operation_preferences_attendance_mode_check CHECK (attendance_mode IN ('all', 'exceptions', 'off')),
 ADD CONSTRAINT store_operation_preferences_quiet_bounds_check CHECK (
  (quiet_start IS NULL OR (quiet_start BETWEEN 0 AND 1439))
  AND (quiet_end IS NULL OR (quiet_end BETWEEN 0 AND 1439))
 ),
 ADD CONSTRAINT store_operation_preferences_quiet_pair_check CHECK (
  (quiet_start IS NULL) = (quiet_end IS NULL)
  AND (quiet_start IS NULL OR quiet_start <> quiet_end)
 );

CREATE OR REPLACE FUNCTION store_ops_private.in_quiet_hours(p_quiet_start integer, p_quiet_end integer, p_stamp timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE
  WHEN p_quiet_start IS NULL OR p_quiet_end IS NULL THEN false
  ELSE (
   WITH m AS (
    SELECT (extract(hour FROM (p_stamp AT TIME ZONE 'Asia/Kolkata'))::integer * 60
          + extract(minute FROM (p_stamp AT TIME ZONE 'Asia/Kolkata'))::integer) AS minute
   )
   SELECT CASE
    WHEN p_quiet_start < p_quiet_end THEN m.minute >= p_quiet_start AND m.minute < p_quiet_end
    WHEN p_quiet_start > p_quiet_end THEN m.minute >= p_quiet_start OR m.minute < p_quiet_end
    ELSE false
   END FROM m
  )
 END;
$$;
REVOKE ALL ON FUNCTION store_ops_private.in_quiet_hours(integer, integer, timestamptz) FROM PUBLIC, anon, authenticated;

-- Enrich admin attendance alerts with employee name in title, method/shift context in body,
-- deep-linked employee/date URL, and per-admin attendance_mode filtering.
CREATE OR REPLACE FUNCTION hrm_private.notify_admin_attendance_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 session public.attendance;
 employee public.profiles;
 shift_row public.shifts;
 recipient uuid;
 branch text;
 verb text;
 happened timestamptz;
 raw_method text;
 method_label text;
 context_label text := '';
 late_mins integer;
 worked_mins integer;
 is_exception boolean := false;
 pref_mode text;
 title_text text;
 body_text text;
 link_text text;
BEGIN
 IF NEW.action NOT IN ('clock_in','clock_out') OR NEW.response->>'success' IS DISTINCT FROM 'true'
    OR NEW.response->>'changed' IS DISTINCT FROM 'true' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.response IS NOT NULL THEN RETURN NEW; END IF;
 SELECT * INTO employee FROM public.profiles WHERE id=NEW.employee_id AND role='employee';
 IF employee.id IS NULL OR NEW.created_by IS DISTINCT FROM employee.id THEN RETURN NEW; END IF;
 SELECT * INTO session FROM public.attendance WHERE id=(NEW.response->'data'->>'id')::uuid AND employee_id=employee.id;
 IF session.id IS NULL THEN RETURN NEW; END IF;
 INSERT INTO store_ops_private.alert_keys(key,created_by) VALUES('attendance-operation:'||NEW.id,employee.id) ON CONFLICT(key) DO NOTHING;
 IF NOT FOUND THEN RETURN NEW; END IF;

 SELECT name INTO branch FROM public.stores WHERE id=session.store_id;
 IF session.shift_id IS NOT NULL THEN
  SELECT * INTO shift_row FROM public.shifts WHERE id=session.shift_id;
 END IF;

 verb := CASE NEW.action WHEN 'clock_in' THEN 'checked in' ELSE 'checked out' END;
 happened := CASE NEW.action WHEN 'clock_in' THEN session.check_in ELSE session.check_out END;
 raw_method := CASE NEW.action WHEN 'clock_in' THEN session.attendance_method ELSE coalesce(session.check_out_method, session.attendance_method) END;
 method_label := CASE raw_method
  WHEN 'smart_qr' THEN 'Smart Scan'
  WHEN 'qr' THEN 'QR Station'
  WHEN 'manual' THEN 'Manual'
  ELSE initcap(replace(coalesce(raw_method, 'manual'), '_', ' '))
 END;

 IF NEW.action = 'clock_in' THEN
  IF shift_row.id IS NOT NULL THEN
   late_mins := floor(extract(epoch FROM (session.check_in - hrm_private.attendance_shift_start(shift_row))) / 60)::integer;
   context_label := CASE
    WHEN late_mins >= 60 THEN ' · ' || (late_mins / 60)::text || 'h ' || (late_mins % 60)::text || 'm late'
    WHEN late_mins >= 5 THEN ' · ' || late_mins::text || 'm late'
    WHEN late_mins <= -5 THEN ' · Early'
    ELSE ' · On time'
   END;
   is_exception := (late_mins >= 5);
  ELSE
   is_exception := true;
  END IF;
 ELSE
  IF session.check_in IS NOT NULL AND session.check_out IS NOT NULL THEN
   worked_mins := greatest(0, floor(extract(epoch FROM (session.check_out - session.check_in)) / 60)::integer);
   context_label := ' · Worked ' || CASE
    WHEN worked_mins >= 60 THEN (worked_mins / 60)::text || 'h ' || (worked_mins % 60)::text || 'm'
    ELSE worked_mins::text || 'm'
   END;
  END IF;
  IF shift_row.id IS NOT NULL THEN
   is_exception := (coalesce(session.is_auto_checkout, false) OR session.check_out < hrm_private.attendance_shift_end(shift_row) - interval '5 minutes');
  ELSE
   is_exception := coalesce(session.is_auto_checkout, false);
  END IF;
 END IF;

 title_text := coalesce(nullif(employee.full_name,''),'Employee') || ' ' || verb;
 body_text := coalesce(branch,'Store') || ' · ' || to_char(happened AT TIME ZONE 'Asia/Kolkata','DD Mon YYYY, HH24:MI') || ' IST · ' || method_label || context_label;
 link_text := '/admin/logs?employeeId=' || employee.id || '&date=' || to_char(happened AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD');

 FOR recipient IN SELECT id FROM public.profiles WHERE role='admin' AND (store_id IS NULL OR store_id=session.store_id) LOOP
  SELECT coalesce(attendance_mode, 'all') INTO pref_mode FROM public.store_operation_preferences WHERE user_id=recipient;
  pref_mode := coalesce(pref_mode, 'all');
  IF pref_mode = 'off' THEN CONTINUE; END IF;
  IF pref_mode = 'exceptions' AND NOT is_exception THEN CONTINUE; END IF;
  PERFORM store_ops_private.notify(recipient, session.store_id, title_text, body_text, 'attendance_' || NEW.action, link_text, employee.id);
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION hrm_private.notify_admin_attendance_event() FROM PUBLIC,anon,authenticated,service_role;

-- Suppress push enqueueing during user quiet hours (except explicit test pushes).
CREATE OR REPLACE FUNCTION store_ops_private.enqueue_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.type LIKE 'ops_%' AND EXISTS(
  SELECT 1 FROM public.store_operation_preferences p
  WHERE p.user_id=NEW.user_id AND p.enabled AND p.push_enabled
  AND (NEW.type = 'ops_test_push' OR NOT store_ops_private.in_quiet_hours(p.quiet_start, p.quiet_end, clock_timestamp()))
 ) THEN
  INSERT INTO store_ops_private.push_deliveries(notification_id,device_id,created_by)
   SELECT NEW.id,d.id,NEW.user_id FROM public.attendance_notification_devices d
   WHERE d.user_id=NEW.user_id AND d.provider='fcm' AND d.enabled AND d.revoked_at IS NULL AND d.last_seen_at>now()-interval '30 days';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION store_ops_private.enqueue_push() FROM PUBLIC,anon,authenticated;

-- Re-check quiet hours on authorize and include title/body for test pushes as well.
CREATE OR REPLACE FUNCTION public.store_ops_worker(p_command jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE action text:=p_command->>'action'; stamp timestamptz:=clock_timestamp(); today date:=(stamp AT TIME ZONE 'Asia/Kolkata')::date;
 settings public.store_operations_settings; tester public.testers; payload jsonb; item store_ops_private.push_deliveries; outcome text; created integer:=0;
BEGIN
 IF auth.uid() IS NOT NULL OR current_setting('role',true) NOT IN ('none','service_role') THEN RAISE EXCEPTION 'Worker access required' USING ERRCODE='42501'; END IF;
 IF action='plan' THEN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('store_operations_planner',0)) THEN RETURN jsonb_build_object('busy',true); END IF;
  FOR settings IN SELECT * FROM public.store_operations_settings WHERE enabled LOOP
   IF (stamp AT TIME ZONE 'Asia/Kolkata')::time>=settings.opening_due AND NOT EXISTS(SELECT 1 FROM public.daily_checklists WHERE store_id=settings.store_id AND type='opening' AND date=today AND status='completed' AND superseded_at IS NULL) THEN
    PERFORM store_ops_private.alert_once(settings.store_id,'checklist_pending',settings.store_id||':opening:'||today,'Opening checklist pending','The opening checklist has not been completed.','/admin/store-operations/daily-checklist',settings.created_by);
   END IF;
   IF (stamp AT TIME ZONE 'Asia/Kolkata')::time>=settings.closing_due AND NOT EXISTS(SELECT 1 FROM public.daily_checklists WHERE store_id=settings.store_id AND type='closing' AND date=today AND status='completed' AND superseded_at IS NULL) THEN
    PERFORM store_ops_private.alert_once(settings.store_id,'store_closed_late',settings.store_id||':closing:'||today,'Closing checklist overdue','Confirm the store is closed and complete the closing checklist.','/admin/store-operations/daily-checklist',settings.created_by);
   END IF;
   IF (stamp AT TIME ZONE 'Asia/Kolkata')::time>=settings.opening_due AND NOT EXISTS(SELECT 1 FROM public.shelf_inspections WHERE store_id=settings.store_id AND created_at>=today::timestamp AT TIME ZONE 'Asia/Kolkata') THEN
    PERFORM store_ops_private.alert_once(settings.store_id,'inspection_pending',settings.store_id||':inspection:'||today,'Shelf inspection pending','No shelf inspection has been submitted today.','/admin/store-operations/shelf-inspection',settings.created_by);
   END IF;
   IF NOT EXISTS(SELECT 1 FROM public.audits WHERE store_id=settings.store_id AND status='completed' AND created_at>stamp-make_interval(days=>settings.audit_due_days)) THEN
    PERFORM store_ops_private.alert_once(settings.store_id,'audit_due',settings.store_id||':audit:'||today,'Store audit due','No completed audit was recorded within the configured interval.','/admin/store-operations/audits',settings.created_by);
   END IF;
   FOR tester IN SELECT * FROM public.testers WHERE store_id=settings.store_id AND (expiry_date<=today+settings.tester_notice_days OR needs_replacement) LOOP
    PERFORM store_ops_private.alert_once(settings.store_id,CASE WHEN tester.expiry_date<today THEN 'tester_expired' WHEN tester.needs_replacement THEN 'tester_replacement' ELSE 'tester_expiring' END,
     tester.id||':'||coalesce(tester.expiry_date::text,'replacement')||':'||CASE WHEN tester.expiry_date<today THEN 'expired' WHEN tester.needs_replacement THEN 'replace' ELSE 'upcoming' END,
     CASE WHEN tester.expiry_date<today THEN 'Tester expired' WHEN tester.needs_replacement THEN 'Tester needs replacement' ELSE 'Tester expiring soon' END,
     tester.product_name,'/admin/store-operations/testers/'||tester.id,settings.created_by);
   END LOOP;
  END LOOP;
  SELECT count(*) INTO created FROM public.notification_log WHERE created_at>=stamp AND type LIKE 'ops_%';
  RETURN jsonb_build_object('planned',created);
 ELSIF action='claim' THEN
  UPDATE store_ops_private.push_deliveries d SET state='expired',updated_at=stamp FROM public.notification_log n WHERE n.id=d.notification_id AND d.state IN ('pending','leased') AND (n.created_at<stamp-interval '24 hours' OR d.attempts>=5);
  WITH picked AS(SELECT id FROM store_ops_private.push_deliveries WHERE (state='pending' AND available_at<=stamp) OR (state='leased' AND lease_until<stamp) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 12),
  leased AS(UPDATE store_ops_private.push_deliveries d SET state='leased',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=stamp+interval '2 minutes',updated_at=stamp FROM picked WHERE d.id=picked.id RETURNING d.id,d.lease_token)
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('id',id,'leaseToken',lease_token)),'[]'::jsonb)) INTO payload FROM leased;
  RETURN payload;
 ELSIF action='authorize' THEN
  SELECT jsonb_strip_nulls(jsonb_build_object(
   'allowed',true,
   'provider','fcm',
   'category',CASE WHEN n.type IN ('ops_attendance_clock_in','ops_attendance_clock_out','ops_test_push') THEN 'attendance_event' ELSE 'operations' END,
   'title',CASE WHEN n.type IN ('ops_attendance_clock_in','ops_attendance_clock_out','ops_test_push') THEN n.title ELSE NULL END,
   'body',CASE WHEN n.type IN ('ops_attendance_clock_in','ops_attendance_clock_out','ops_test_push') THEN n.body ELSE NULL END,
   'credential',k.credential,
   'notificationId',n.id,
   'url',n.link,
   'expiresAt',n.created_at+interval '24 hours'
  )) INTO payload
   FROM store_ops_private.push_deliveries d JOIN public.notification_log n ON n.id=d.notification_id
   JOIN public.attendance_notification_devices device ON device.id=d.device_id AND device.user_id=n.user_id AND device.enabled AND device.revoked_at IS NULL
   JOIN hrm_private.attendance_notification_keys k ON k.device_id=device.id
   JOIN public.store_operation_preferences preference ON preference.user_id=n.user_id AND preference.enabled AND preference.push_enabled
   JOIN public.profiles profile ON profile.id=n.user_id AND (profile.role='admin' OR profile.store_id=n.operations_store_id)
   WHERE d.id=(p_command->>'deliveryId')::uuid AND d.state='leased' AND d.lease_token=(p_command->>'leaseToken')::uuid AND d.lease_until>stamp AND n.created_at>stamp-interval '24 hours'
   AND (n.type = 'ops_test_push' OR NOT store_ops_private.in_quiet_hours(preference.quiet_start, preference.quiet_end, stamp))
   AND (n.type NOT IN ('ops_attendance_clock_in','ops_attendance_clock_out') OR (profile.role='admin' AND (profile.store_id IS NULL OR profile.store_id=n.operations_store_id)));
  IF payload IS NULL THEN UPDATE store_ops_private.push_deliveries SET state='suppressed',updated_at=stamp WHERE id=(p_command->>'deliveryId')::uuid AND lease_token=(p_command->>'leaseToken')::uuid; END IF;
  RETURN coalesce(payload,jsonb_build_object('allowed',false));
 ELSIF action='finish' THEN
  SELECT * INTO item FROM store_ops_private.push_deliveries WHERE id=(p_command->>'deliveryId')::uuid AND state='leased' AND lease_token=(p_command->>'leaseToken')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery lease expired'; END IF;
  outcome:=p_command->>'outcome';
  IF outcome NOT IN ('sent','retry','invalid_device','permanent','blocked_configuration') THEN RAISE EXCEPTION 'Invalid delivery outcome'; END IF;
  UPDATE store_ops_private.push_deliveries SET state=CASE WHEN outcome='sent' THEN 'sent' WHEN outcome IN ('retry','blocked_configuration') AND attempts<5 THEN 'pending' ELSE 'failed' END,
   available_at=stamp+make_interval(secs=>CASE WHEN outcome='blocked_configuration' THEN 3600 ELSE greatest(60,least(coalesce((p_command->>'retryAfter')::integer,60),3600)) END),last_error=left(p_command->>'errorCode',80),lease_token=NULL,lease_until=NULL,updated_at=stamp WHERE id=item.id;
  IF outcome='invalid_device' THEN UPDATE public.attendance_notification_devices SET enabled=false,revoked_at=stamp WHERE id=item.device_id; END IF;
  RETURN jsonb_build_object('success',true);
 END IF;
 RAISE EXCEPTION 'Unknown worker action';
END $$;
REVOKE ALL ON FUNCTION public.store_ops_worker(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_ops_worker(jsonb) TO service_role;

-- Admin queue diagnostics and test push helper.
CREATE OR REPLACE FUNCTION public.store_ops_notification_admin(p_command jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor uuid := auth.uid();
 action text := p_command->>'action';
 actor_profile public.profiles;
 pref public.store_operation_preferences;
 active_devices integer := 0;
 notice_id uuid;
 stamp timestamptz := clock_timestamp();
BEGIN
 IF actor IS NULL THEN RETURN jsonb_build_object('success',false,'error','Sign in to continue.'); END IF;
 SELECT * INTO actor_profile FROM public.profiles WHERE id=actor;
 IF actor_profile.role IS DISTINCT FROM 'admin' THEN
  RETURN jsonb_build_object('success',false,'error','Administrator access required.');
 END IF;

 SELECT count(*) INTO active_devices
 FROM public.attendance_notification_devices d
 JOIN hrm_private.attendance_notification_keys k ON k.device_id=d.id
 WHERE d.user_id=actor AND d.provider='fcm' AND d.enabled AND d.revoked_at IS NULL AND d.last_seen_at>stamp-interval '30 days';

 IF action = 'status' THEN
  RETURN jsonb_build_object('success',true,'data',jsonb_build_object(
   'pending', (SELECT count(*) FROM store_ops_private.push_deliveries WHERE state IN ('pending','leased')),
   'sent', (SELECT count(*) FROM store_ops_private.push_deliveries WHERE state='sent'),
   'failed', (SELECT count(*) FROM store_ops_private.push_deliveries WHERE state IN ('failed','expired','suppressed')),
   'lastError', (SELECT last_error FROM store_ops_private.push_deliveries WHERE last_error IS NOT NULL ORDER BY updated_at DESC LIMIT 1),
   'activeDevices', active_devices
  ));
 ELSIF action = 'test_push' THEN
  SELECT * INTO pref FROM public.store_operation_preferences WHERE user_id=actor;
  IF pref.id IS NULL OR NOT pref.enabled OR NOT pref.push_enabled THEN
   RETURN jsonb_build_object('success',false,'error','Enable Attendance and store updates and Android push below before sending a test notification.');
  END IF;
  IF active_devices = 0 THEN
   RETURN jsonb_build_object('success',false,'error','No active Android push device is registered for your account.');
  END IF;
  INSERT INTO public.notification_log(user_id,title,body,type,link,created_by,operations_store_id)
  VALUES(
   actor,
   'Test push notification',
   'Push delivery is active · ' || to_char(stamp AT TIME ZONE 'Asia/Kolkata','DD Mon YYYY, HH24:MI') || ' IST',
   'ops_test_push',
   '/admin/attendance-notifications',
   actor,
   actor_profile.store_id
  )
  RETURNING id INTO notice_id;
  RETURN jsonb_build_object('success',true,'data',jsonb_build_object('notificationId',notice_id));
 END IF;

 RETURN jsonb_build_object('success',false,'error','Unknown administrator action.');
END $$;
REVOKE ALL ON FUNCTION public.store_ops_notification_admin(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_ops_notification_admin(jsonb) TO authenticated;

COMMIT;
