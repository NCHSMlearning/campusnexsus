-- Institution-scoped examination delivery policy.
-- Students read their own institution's policy; only active institution
-- administrators or Campus Nexus platform superadmins may change it.

create table if not exists public.institution_exam_access_policies (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  allow_secure_browser boolean not null default true,
  allow_web_browser boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint institution_exam_access_at_least_one_method
    check (allow_secure_browser or allow_web_browser)
);

alter table public.institution_exam_access_policies enable row level security;
revoke all on public.institution_exam_access_policies from anon, authenticated;

create or replace function public.get_institution_exam_access_policy()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_institution_id uuid;
  v_policy public.institution_exam_access_policies%rowtype;
begin
  if v_user_id is null then
    raise exception 'Student sign-in is required to verify examination policy'
      using errcode = '42501';
  end if;

  select p.institution_id
    into v_institution_id
    from public.consolidated_user_profiles_table p
   where p.user_id = v_user_id
     and lower(coalesce(p.status, '')) = 'active'
   limit 1;

  if v_institution_id is null then
    raise exception 'Your active institution profile could not be verified'
      using errcode = '42501';
  end if;

  insert into public.institution_exam_access_policies(institution_id)
  values (v_institution_id)
  on conflict (institution_id) do nothing;

  select * into v_policy
    from public.institution_exam_access_policies
   where institution_id = v_institution_id;

  return jsonb_build_object(
    'institution_id', v_policy.institution_id,
    'allow_secure_browser', v_policy.allow_secure_browser,
    'allow_web_browser', v_policy.allow_web_browser,
    'updated_at', v_policy.updated_at
  );
end;
$$;

create or replace function public.save_institution_exam_access_policy(
  p_allow_secure_browser boolean,
  p_allow_web_browser boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_institution_id uuid;
  v_role text;
  v_policy public.institution_exam_access_policies%rowtype;
begin
  if v_user_id is null then
    raise exception 'Sign-in is required' using errcode = '42501';
  end if;
  if p_allow_secure_browser is null or p_allow_web_browser is null
     or (not p_allow_secure_browser and not p_allow_web_browser) then
    raise exception 'At least one examination method must remain enabled'
      using errcode = '22023';
  end if;

  select p.institution_id, lower(coalesce(p.role, ''))
    into v_institution_id, v_role
    from public.consolidated_user_profiles_table p
   where p.user_id = v_user_id
     and lower(coalesce(p.status, '')) = 'active'
   limit 1;

  if v_institution_id is null then
    raise exception 'Your active institution profile could not be verified'
      using errcode = '42501';
  end if;

  if not (
    public.is_current_user_superadmin()
    or private.has_active_institution_admin_access(v_institution_id)
    or v_role in ('institution_admin', 'admin', 'superadmin', 'super_admin')
  ) then
    raise exception 'Only an institution administrator can change examination access policy'
      using errcode = '42501';
  end if;

  insert into public.institution_exam_access_policies(
    institution_id, allow_secure_browser, allow_web_browser, updated_at, updated_by
  ) values (
    v_institution_id, p_allow_secure_browser, p_allow_web_browser, now(), v_user_id
  )
  on conflict (institution_id) do update
    set allow_secure_browser = excluded.allow_secure_browser,
        allow_web_browser = excluded.allow_web_browser,
        updated_at = now(),
        updated_by = v_user_id
  returning * into v_policy;

  return jsonb_build_object(
    'institution_id', v_policy.institution_id,
    'allow_secure_browser', v_policy.allow_secure_browser,
    'allow_web_browser', v_policy.allow_web_browser,
    'updated_at', v_policy.updated_at
  );
end;
$$;

revoke all on function public.get_institution_exam_access_policy() from public, anon;
grant execute on function public.get_institution_exam_access_policy() to authenticated;
revoke all on function public.save_institution_exam_access_policy(boolean, boolean) from public, anon;
grant execute on function public.save_institution_exam_access_policy(boolean, boolean) to authenticated;
