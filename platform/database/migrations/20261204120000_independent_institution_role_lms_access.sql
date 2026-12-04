-- Independent institution portal access by account role.
-- Existing institutions remain enabled by default; central admins can then disable each role.
create table if not exists public.institution_portal_role_access (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  student_lms_enabled boolean not null default true,
  lecturer_lms_enabled boolean not null default true,
  institution_admin_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.institution_portal_role_access enable row level security;
drop policy if exists institution_portal_role_access_superadmin on public.institution_portal_role_access;
create policy institution_portal_role_access_superadmin on public.institution_portal_role_access
 for all to authenticated using (public.is_current_user_superadmin())
 with check (public.is_current_user_superadmin());

create or replace function public.platform_list_institution_role_access()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $$
begin
 if auth.uid() is null or not public.is_current_user_superadmin() then
   raise exception 'Only the Campus Nexus Platform Super Admin can view institution portal access' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
   'institution_id',i.id,
   'student_lms_enabled',coalesce(a.student_lms_enabled,true),
   'lecturer_lms_enabled',coalesce(a.lecturer_lms_enabled,true),
   'institution_admin_enabled',coalesce(a.institution_admin_enabled,true)
 )) from public.institutions i left join public.institution_portal_role_access a on a.institution_id=i.id),'[]'::jsonb);
end; $$;

create or replace function public.platform_set_institution_role_access(
 p_institution_id uuid,p_role text,p_enabled boolean
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare v_role text:=lower(trim(coalesce(p_role,''))); v_name text; v_column text;
begin
 if auth.uid() is null or not public.is_current_user_superadmin() then
   raise exception 'Only the Campus Nexus Platform Super Admin can change institution portal access' using errcode='42501';
 end if;
 if p_institution_id is null or p_enabled is null then raise exception 'Institution and access state are required' using errcode='22023'; end if;
 v_column:=case v_role when 'student' then 'student_lms_enabled' when 'lecturer' then 'lecturer_lms_enabled' when 'institution_admin' then 'institution_admin_enabled' else null end;
 if v_column is null then raise exception 'Role must be student, lecturer or institution_admin' using errcode='22023'; end if;
 select name into v_name from public.institutions where id=p_institution_id for update;
 if not found then raise exception 'Institution not found' using errcode='P0002'; end if;
 insert into public.institution_portal_role_access(institution_id,student_lms_enabled,lecturer_lms_enabled,institution_admin_enabled,updated_at,updated_by)
 values(p_institution_id,true,true,true,now(),auth.uid())
 on conflict(institution_id) do nothing;
 execute format('update public.institution_portal_role_access set %I=$1,updated_at=now(),updated_by=$2 where institution_id=$3',v_column)
 using p_enabled,auth.uid(),p_institution_id;
 insert into public.platform_audit_logs(actor_user_id,institution_id,action,entity_type,entity_id,details)
 values(auth.uid(),p_institution_id,'institution_role_portal_access_changed','institution',p_institution_id,
   jsonb_build_object('role',v_role,'enabled',p_enabled,'institution_name',v_name));
 return jsonb_build_object('success',true,'institution_id',p_institution_id,'role',v_role,'enabled',p_enabled);
end; $$;

create or replace function public.check_institution_role_login(p_school_code text,p_role text)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $$
declare v_id uuid; v_status text; v_role text:=lower(trim(coalesce(p_role,''))); v_enabled boolean:=false;
begin
 if v_role not in ('student','lecturer','institution_admin') then raise exception 'Unsupported portal role' using errcode='22023'; end if;
 select id,lower(trim(coalesce(status,''))) into v_id,v_status from public.institutions
 where upper(trim(coalesce(school_code,'')))=upper(trim(coalesce(p_school_code,''))) limit 1;
 if v_id is null then return jsonb_build_object('enabled',false,'message','The institution code was not recognised.'); end if;
 if v_status<>'active' then return jsonb_build_object('enabled',false,'message','This institution is not currently active.'); end if;
 select case v_role when 'student' then coalesce(a.student_lms_enabled,true)
  when 'lecturer' then coalesce(a.lecturer_lms_enabled,true)
  else coalesce(a.institution_admin_enabled,true) end into v_enabled
 from (select 1) seed left join public.institution_portal_role_access a on a.institution_id=v_id;
 -- The LMS product entitlement applies to students and lecturers only.
 -- Institutional administrators retain their separate management login.
 if v_role in ('student','lecturer') and not exists(
   select 1 from public.institution_modules im
   where im.institution_id=v_id and im.module_key='learning_management' and im.enabled=true
 ) then v_enabled:=false; end if;
 return jsonb_build_object('enabled',coalesce(v_enabled,false),'role',v_role,
  'message',case when coalesce(v_enabled,false) then 'Portal enabled.'
   when v_role='student' then 'Student LMS login is disabled for this institution. Contact your institution administrator.'
   when v_role='lecturer' then 'Lecturer LMS login is disabled for this institution. Contact your institution administrator.'
   else 'Institutional administrator login is disabled for this institution. Contact Campus Nexus support.' end);
end; $$;

create or replace function public.current_user_institution_role_access()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $$
declare v_institution_id uuid; v_role text; v_enabled boolean:=true; v_is_admin boolean:=false;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select p.institution_id,lower(trim(coalesce(p.role,''))) into v_institution_id,v_role
 from public.consolidated_user_profiles_table p where p.user_id=auth.uid() limit 1;
 if not found then return jsonb_build_object('enabled',false,'message','Your institutional account profile could not be verified.'); end if;
 if v_institution_id is null then return jsonb_build_object('enabled',true,'role',coalesce(v_role,'')); end if;
 if v_role='institution_admin' then
  select exists(select 1 from public.institution_users iu where iu.user_id=auth.uid()
   and iu.institution_id=v_institution_id and iu.role='institution_admin' and lower(trim(iu.status))='active')
   into v_is_admin;
  if not v_is_admin then return jsonb_build_object('enabled',false,'role',v_role,'message','Active institutional administrator membership could not be verified.'); end if;
 end if;
 select case v_role when 'student' then coalesce(a.student_lms_enabled,true)
  when 'lecturer' then coalesce(a.lecturer_lms_enabled,true)
  when 'instructor' then coalesce(a.lecturer_lms_enabled,true)
  when 'teacher' then coalesce(a.lecturer_lms_enabled,true)
  when 'institution_admin' then coalesce(a.institution_admin_enabled,true)
  else true end into v_enabled
 from (select 1) seed left join public.institution_portal_role_access a on a.institution_id=v_institution_id;
 if v_role in ('student','lecturer','instructor','teacher') and not exists(
   select 1 from public.institution_modules im
   where im.institution_id=v_institution_id and im.module_key='learning_management' and im.enabled=true
 ) then v_enabled:=false; end if;
 return jsonb_build_object('enabled',coalesce(v_enabled,true),'role',v_role,
  'institution_id',v_institution_id,
  'message',case when coalesce(v_enabled,true) then 'Portal enabled.' else 'Your portal access has been disabled by the institution platform administrator.' end);
end; $$;

revoke all on function public.platform_list_institution_role_access() from public,anon;
revoke all on function public.platform_set_institution_role_access(uuid,text,boolean) from public,anon;
revoke all on function public.check_institution_role_login(text,text) from public;
revoke all on function public.current_user_institution_role_access() from public,anon;
grant execute on function public.platform_list_institution_role_access() to authenticated;
grant execute on function public.platform_set_institution_role_access(uuid,text,boolean) to authenticated;
grant execute on function public.check_institution_role_login(text,text) to anon,authenticated;
grant execute on function public.current_user_institution_role_access() to authenticated;
