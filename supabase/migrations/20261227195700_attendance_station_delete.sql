-- Adds atomic, audited station deletion to hrm_private.station_admin.
-- Deletes child tokens, keys, and devices while preserving attendance_audit_events.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('hrm_private.station_admin(jsonb)') IS NULL THEN
  RAISE EXCEPTION 'Apply attendance station migration 007 first';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION hrm_private.station_admin(p_command jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); s public.attendance_stations; d public.attendance_station_devices; settings jsonb; action text:=p_command->>'action'; stamp timestamptz:=clock_timestamp();
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'STATION_FORBIDDEN: administrator access required' USING ERRCODE='42501'; END IF;
 IF pg_column_size(p_command)>8192 THEN RAISE EXCEPTION 'STATION_INVALID: station command is too large' USING ERRCODE='22023'; END IF;
 IF action='list' THEN RETURN jsonb_build_object('success',true,'data',jsonb_build_object(
  'stations',coalesce((SELECT jsonb_agg(to_jsonb(st) ORDER BY st.created_at DESC) FROM public.attendance_stations st),'[]'::jsonb),
  'devices',coalesce((SELECT jsonb_agg(to_jsonb(dev) ORDER BY dev.created_at DESC) FROM public.attendance_station_devices dev),'[]'::jsonb),
  'stores',coalesce((SELECT jsonb_agg(jsonb_build_object('id',st.id,'name',st.name) ORDER BY st.name) FROM public.stores st),'[]'::jsonb),'serverNow',stamp)); END IF;
 IF action='create' THEN
  settings:=p_command->'settings';
  INSERT INTO public.attendance_stations(store_id,name,refresh_seconds,validity_seconds,heartbeat_seconds,offline_seconds,credential_days,created_by)
  VALUES((settings->>'store_id')::uuid,btrim(settings->>'name'),(settings->>'refresh_seconds')::integer,(settings->>'validity_seconds')::integer,(settings->>'heartbeat_seconds')::integer,(settings->>'offline_seconds')::integer,(settings->>'credential_days')::integer,actor) RETURNING * INTO s;
 ELSE
  SELECT * INTO s FROM public.attendance_stations WHERE id=(p_command->>'stationId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'STATION_NOT_FOUND: attendance station not found' USING ERRCODE='22023'; END IF;
  stamp:=clock_timestamp();
  IF action='update' THEN
   IF (p_command->>'expectedUpdatedAt')::timestamptz IS DISTINCT FROM s.updated_at THEN RAISE EXCEPTION 'STATION_STALE: station settings changed; refresh before saving' USING ERRCODE='23514'; END IF;
   settings:=p_command->'settings';
   IF s.store_id IS DISTINCT FROM (settings->>'store_id')::uuid OR NOT coalesce((p_command->>'active')::boolean,false) THEN
    UPDATE public.attendance_station_devices SET revoked_at=coalesce(revoked_at,stamp),revoked_by=coalesce(revoked_by,actor),updated_at=stamp WHERE station_id=s.id AND revoked_at IS NULL;
    UPDATE hrm_private.attendance_station_keys k SET pairing_hash=NULL WHERE device_id IN(SELECT id FROM public.attendance_station_devices WHERE station_id=s.id);
   END IF;
   UPDATE public.attendance_stations SET store_id=(settings->>'store_id')::uuid,name=btrim(settings->>'name'),active=(p_command->>'active')::boolean,
    refresh_seconds=(settings->>'refresh_seconds')::integer,validity_seconds=(settings->>'validity_seconds')::integer,heartbeat_seconds=(settings->>'heartbeat_seconds')::integer,
    offline_seconds=(settings->>'offline_seconds')::integer,credential_days=(settings->>'credential_days')::integer,updated_at=stamp WHERE id=s.id RETURNING * INTO s;
  ELSIF action='pair' THEN
   IF NOT s.active THEN RAISE EXCEPTION 'STATION_INACTIVE: activate this station before pairing' USING ERRCODE='23514'; END IF;
   IF coalesce(p_command->>'code','') !~ '^[0-9A-HJKMNP-TV-Z]{8}$' OR length(btrim(coalesce(p_command->>'deviceName','')) ) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'STATION_INVALID: valid pairing code and display name required' USING ERRCODE='22023'; END IF;
   SELECT dev.* INTO d FROM public.attendance_station_devices dev JOIN hrm_private.attendance_station_keys k ON k.device_id=dev.id
    WHERE dev.station_id=s.id AND k.pairing_hash=encode(sha256(convert_to(p_command->>'code','UTF8')),'hex') FOR UPDATE OF dev;
   IF NOT FOUND OR d.approved_at IS NOT NULL OR d.revoked_at IS NOT NULL OR d.pairing_expires_at<=stamp THEN RAISE EXCEPTION 'STATION_PAIR_EXPIRED: code is invalid, used or expired' USING ERRCODE='23514'; END IF;
   UPDATE public.attendance_station_devices SET approved_at=stamp,approved_by=actor,name=btrim(p_command->>'deviceName'),credential_expires_at=stamp+make_interval(days=>s.credential_days),updated_at=stamp WHERE id=d.id RETURNING * INTO d;
   UPDATE hrm_private.attendance_station_keys SET pairing_hash=NULL,updated_at=stamp WHERE device_id=d.id;
  ELSIF action='revoke' THEN
   UPDATE public.attendance_station_devices SET revoked_at=coalesce(revoked_at,stamp),revoked_by=coalesce(revoked_by,actor),updated_at=stamp WHERE id=(p_command->>'deviceId')::uuid AND station_id=s.id RETURNING * INTO d;
   IF NOT FOUND THEN RAISE EXCEPTION 'STATION_NOT_FOUND: display not found' USING ERRCODE='22023'; END IF;
   UPDATE hrm_private.attendance_station_keys SET pairing_hash=NULL,updated_at=stamp WHERE device_id=d.id;
  ELSIF action='delete' THEN
   IF (p_command->>'expectedUpdatedAt')::timestamptz IS DISTINCT FROM s.updated_at THEN RAISE EXCEPTION 'STATION_STALE: station settings changed; refresh before deleting' USING ERRCODE='23514'; END IF;
   DELETE FROM hrm_private.attendance_station_tokens WHERE station_id=s.id OR device_id IN(SELECT id FROM public.attendance_station_devices WHERE station_id=s.id);
   DELETE FROM hrm_private.attendance_station_keys WHERE device_id IN(SELECT id FROM public.attendance_station_devices WHERE station_id=s.id);
   DELETE FROM public.attendance_station_devices WHERE station_id=s.id;
   DELETE FROM public.attendance_stations WHERE id=s.id;
   INSERT INTO public.attendance_audit_events(store_id,station_id,event_type,attendance_method,entry_point,old_values,created_by)
   VALUES(s.store_id,s.id,'station_delete','station','admin_console',to_jsonb(s),actor);
   RETURN jsonb_build_object('success',true,'data',to_jsonb(s));
  ELSE RAISE EXCEPTION 'STATION_INVALID: unsupported station action' USING ERRCODE='22023'; END IF;
 END IF;
 INSERT INTO public.attendance_audit_events(store_id,station_id,event_type,attendance_method,entry_point,new_values,created_by)
 VALUES(s.store_id,s.id,'station_'||action,'station','admin_console',CASE WHEN d.id IS NOT NULL THEN to_jsonb(d) ELSE to_jsonb(s) END,actor);
 RETURN jsonb_build_object('success',true,'data',to_jsonb(s));
EXCEPTION WHEN OTHERS THEN RETURN jsonb_build_object('success',false,'code',SQLSTATE,'error',CASE WHEN SQLERRM LIKE 'STATION_%' THEN SQLERRM ELSE 'STATION_INVALID: could not save station settings' END);
END $$;

REVOKE ALL ON FUNCTION hrm_private.station_admin(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION hrm_private.station_admin(jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
