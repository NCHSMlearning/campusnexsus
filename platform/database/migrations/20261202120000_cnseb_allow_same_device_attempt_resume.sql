-- Allow a registered CN-SEB installation to resume its own active attempt
-- after an app restart. Electron enforces a single running instance, and the
-- claim function still rejects a different approved device or attempt.
-- The old 90-second token check incorrectly treated a relaunch on the same
-- approved computer as a second concurrent tab.

do $migration$
declare
  v_definition text;
  v_old text := $old$if v_existing.last_heartbeat>now()-interval '90 seconds'
       and v_existing.session_token<>p_session_token then
      return query select false,'Another tab already owns this examination session.',v_existing.last_heartbeat;
      return;
    end if;$old$;
  v_new text := $new$-- Same approved device and same active attempt may rotate its
    -- session token after an app restart. The Electron single-instance lock
    -- prevents a second CN-SEB process on this computer.$new$;
begin
  select pg_get_functiondef(
    'public.cnseb_claim_exam_session(integer,uuid,text,uuid,text)'::regprocedure
  ) into v_definition;

  if v_definition is null then
    raise exception 'CN-SEB exam session claim function is not installed.';
  end if;

  if position(v_old in v_definition) = 0 then
    raise exception 'CN-SEB session claim function differs from the expected version; refusing an unsafe patch.';
  end if;

  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$migration$;
