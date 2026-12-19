-- Keep portal login authorization independent from optional module entitlements.
-- Disabling LMS, Finance, Exams, Attendance, HR, etc. must not disable a role's portal login.
-- Individual modules remain protected by institution_modules and module-specific RLS policies.

create or replace function public.check_institution_role_login(p_school_code text,p_role text)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $$
declare v_id uuid; v_status text; v_role text:=lower(trim(coalesce(p_role,''))); v_enabled boolean:=false;
begin
 if v_role not in ('student','lecturer','institution_admin') then
   raise exception 'Unsupported portal role' using errcode='22023';
 end if;
 select id,lower(trim(coalesce(status,''))) into v_id,v_status
 from public.institutions
 where upper(trim(coalesce(school_code,'')))=upper(trim(coalesce(p_school_code,'')))
 limit 1;
 if v_id is null then
   return jsonb_build_object('enabled',false,'message','The institution code was not recognised.');
 end if;
 if v_status<>'active' then
   return jsonb_build_object('enabled',false,'message','This institution is not currently active.');
 end if;
 select case v_role
   when 'student' then coalesce(a.student_lms_enabled,true)
   when 'lecturer' then coalesce(a.lecturer_lms_enabled,true)
   else coalesce(a.institution_admin_enabled,true)
 end into v_enabled
 from (select 1) seed
 left join public.institution_portal_role_access a on a.institution_id=v_id;
 return jsonb_build_object(
   'enabled',coalesce(v_enabled,false),
   'role',v_role,
   'message',case when coalesce(v_enabled,false) then 'Portal enabled.'
     when v_role='student' then 'Student portal login is disabled for this institution. Contact your institution administrator.'
     when v_role='lecturer' then 'Lecturer portal login is disabled for this institution. Contact your institution administrator.'
     else 'Institutional administrator login is disabled for this institution. Contact Campus Nexus support.' end
 );
end;
$$;

create or replace function public.current_user_institution_role_access()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $$
declare v_institution_id uuid; v_role text; v_enabled boolean:=true; v_is_admin boolean:=false;
begin
 if auth.uid() is null then
   raise exception 'Authentication required' using errcode='42501';
 end if;
 select p.institution_id,lower(trim(coalesce(p.role,''))) into v_institution_id,v_role
 from public.consolidated_user_profiles_table p
 where p.user_id=auth.uid()
 limit 1;
 if not found then
   return jsonb_build_object('enabled',false,'message','Your institutional account profile could not be verified.');
 end if;
 if v_institution_id is null then
   return jsonb_build_object('enabled',true,'role',coalesce(v_role,''));
 end if;
 if v_role='institution_admin' then
   select exists(
     select 1 from public.institution_users iu
     where iu.user_id=auth.uid()
       and iu.institution_id=v_institution_id
       and iu.role='institution_admin'
       and lower(trim(iu.status))='active'
   ) into v_is_admin;
   if not v_is_admin then
     return jsonb_build_object('enabled',false,'role',v_role,
       'message','Active institutional administrator membership could not be verified.');
   end if;
 end if;
 select case v_role
   when 'student' then coalesce(a.student_lms_enabled,true)
   when 'lecturer' then coalesce(a.lecturer_lms_enabled,true)
   when 'instructor' then coalesce(a.lecturer_lms_enabled,true)
   when 'teacher' then coalesce(a.lecturer_lms_enabled,true)
   when 'institution_admin' then coalesce(a.institution_admin_enabled,true)
   else true
 end into v_enabled
 from (select 1) seed
 left join public.institution_portal_role_access a on a.institution_id=v_institution_id;
 return jsonb_build_object(
   'enabled',coalesce(v_enabled,true),
   'role',v_role,
   'institution_id',v_institution_id,
   'message',case when coalesce(v_enabled,true) then 'Portal enabled.'
     else 'Your portal login access has been disabled by the institution platform administrator.' end
 );
end;
$$;

revoke all on function public.check_institution_role_login(text,text) from public;
revoke all on function public.current_user_institution_role_access() from public,anon;
grant execute on function public.check_institution_role_login(text,text) to anon,authenticated;
grant execute on function public.current_user_institution_role_access() to authenticated;
