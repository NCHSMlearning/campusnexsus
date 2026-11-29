-- Keep privileged institution/module reads in the non-exposed private schema.
-- The public RPC is SECURITY INVOKER and returns only the enabled state/message.
create or replace function private.check_institution_portal_login(
  p_school_code text,
  p_product text
) returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_institution_id uuid;
  v_status text;
  v_product text := lower(trim(coalesce(p_product,'')));
  v_enabled boolean := false;
  v_keys text[];
begin
  if v_product = 'exams' then
    v_keys := array['examinations','admin_exams','proctoring'];
  elsif v_product = 'lms' then
    v_keys := array['learning_management'];
  else
    raise exception 'Product must be exams or lms' using errcode='22023';
  end if;

  select i.id, lower(trim(coalesce(i.status,'')))
    into v_institution_id, v_status
  from public.institutions i
  where upper(trim(coalesce(i.school_code,''))) = upper(trim(coalesce(p_school_code,'')))
  limit 1;

  if v_institution_id is null then
    return jsonb_build_object('enabled',false,'message','The institution code was not recognised.');
  end if;
  if v_status <> 'active' then
    return jsonb_build_object('enabled',false,'message','This institution is not currently active.');
  end if;

  select coalesce(bool_and(coalesce(im.enabled,false)),false)
    into v_enabled
  from unnest(v_keys) as required(module_key)
  left join public.institution_modules im
    on im.institution_id = v_institution_id
   and im.module_key = required.module_key;

  return jsonb_build_object(
    'enabled',v_enabled,
    'product',v_product,
    'message',case
      when v_enabled then 'Portal enabled.'
      when v_product = 'exams' then 'Examination login is currently disabled for this institution. Use the LMS Login if it is enabled, or contact your institution administrator.'
      else 'LMS login is currently disabled for this institution. Use the Examination Login if it is enabled, or contact your institution administrator.'
    end
  );
end;
$$;

revoke all on function private.check_institution_portal_login(text,text) from public;
revoke all on function private.check_institution_portal_login(text,text) from public, anon, authenticated;

create or replace function public.check_institution_portal_login(
  p_school_code text,
  p_product text
) returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, private, auth
as $
begin
  if auth.uid() is null
     and coalesce(
       current_setting('request.jwt.claim.role',true),
       current_setting('role',true),
       ''
     ) <> 'anon' then
    raise exception 'A valid anonymous or authenticated request is required'
      using errcode='42501';
  end if;
  return private.check_institution_portal_login(p_school_code,p_product);
end;
$;

revoke all on function public.check_institution_portal_login(text,text) from public;
grant execute on function public.check_institution_portal_login(text,text) to anon, authenticated;
