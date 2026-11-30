-- Fix Admin Exams audit route validation for the canonical directory route.
CREATE OR REPLACE FUNCTION public.log_admin_exams_page_access(
  p_event_type text DEFAULT 'page_view',
  p_page_path text DEFAULT '/adminexams.html',
  p_page_title text DEFAULT 'Admin Exams Dashboard',
  p_tab_name text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'auth', 'extensions', 'vault'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_role text;
  v_headers jsonb;
  v_ip text;
  v_ua text;
  v_event text := lower(coalesce(p_event_type, 'page_view'));
  v_path text := left(coalesce(p_page_path, '/adminexams.html'), 300);
  v_normalized_path text;
  v_title text := left(coalesce(p_page_title, 'Admin Exams Dashboard'), 200);
  v_tab text := left(nullif(p_tab_name, ''), 120);
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not private.is_current_auth_session_valid() then raise exception 'Session revoked. Please sign in again.' using errcode = '42501'; end if;
  select coalesce(
    (select lower(role) from public.consolidated_user_profiles_table where user_id = v_uid limit 1),
    (select lower(role) from public.consolidated_user_profiles where user_id = v_uid limit 1),
    (select lower(raw_app_meta_data->>'role') from auth.users where id = v_uid),
    'authenticated'
  ) into v_role;
  if v_role not in ('institution_admin', 'admin', 'administrator', 'superadmin', 'super_admin', 'platform_admin') then
    raise exception 'Not authorized to access Admin Exams audit' using errcode = '42501';
  end if;
  v_normalized_path := regexp_replace(split_part(v_path, '?', 1), '/+$', '');
  if v_normalized_path not in (
    '/adminexams','/adminexams.html','/adminexams/index.html',
    '/platform/examinations/source/adminexams',
    '/platform/examinations/source/adminexams/index.html',
    '/platform/examinations/source/adminexams.html'
  ) then raise exception 'Only Admin Exams dashboard access may be logged' using errcode = '22023'; end if;
  if v_event not in ('page_view', 'tab_view') then raise exception 'Unsupported access event' using errcode = '22023'; end if;
  select email into v_email from auth.users where id = v_uid;
  v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip := coalesce(v_headers->>'x-real-ip', split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1));
  v_ua := v_headers->>'user-agent';
  insert into public.audit_logs
    (user_id,user_email,role,user_role,action_type,module,target_table,description,status,ip_address,device_info,user_agent,details,actor_name,source)
  values
    (v_uid,v_email,v_role,v_role,'PAGE_ACCESS','Admin Exams','page_access',
     case v_event when 'page_view' then 'Opened Admin Exams dashboard' else 'Viewed Admin Exams section: '||coalesce(v_tab,'Unknown') end,
     'Success',nullif(v_ip,''),left(v_ua,500),left(v_ua,1000),
     jsonb_build_object('event_type',v_event,'page_path',v_path,'page_title',v_title,'tab_name',v_tab)::text,v_email,'application');
  return jsonb_build_object('success',true);
end;
$function$;
