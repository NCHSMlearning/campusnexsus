-- Only administrators may approve, reject or publish marks.
-- SECURITY INVOKER on purpose: trusted SECURITY DEFINER exam functions run as their owner and pass.
create or replace function private.restrict_mark_approval()
returns trigger
language plpgsql security invoker
set search_path = pg_catalog, public, private, auth
as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  status text := lower(trim(coalesce(n->>'approval_status','')));
  k text;
begin
  if current_user not in ('authenticated','anon')
     or private.is_primary_superadmin()
     or public.is_admin_or_superadmin()
     or private.has_active_institution_admin_access(new.institution_id) then
    return new;
  end if;

  if (tg_op = 'INSERT' or n->'approval_status' is distinct from o->'approval_status')
     and status not in ('','draft','pending') then
    raise exception 'Only an administrator can approve or reject marks.' using errcode = '42501';
  end if;
  if coalesce((n->>'published')::boolean, false) and not coalesce((o->>'published')::boolean, false) then
    raise exception 'Only an administrator can publish marks.' using errcode = '42501';
  end if;
  foreach k in array array['approved_by','approved_at','published_by','published_at'] loop
    if n->>k is not null and n->k is distinct from o->k then
      raise exception 'Only an administrator can record mark approval or publication.' using errcode = '42501';
    end if;
  end loop;

  -- Changing an approved result sends it back to draft for a new approval.
  if tg_op = 'UPDATE' and status = 'approved' then
    foreach k in array array['cat1_score','cat2_score','exam_score','final_score','retake_score',
        'student_id','admission_number','subject_name','block','academic_year','program','institution_id'] loop
      if n->k is distinct from o->k then
        new.approval_status := 'draft';
        new.published := false;
        new.published_at := null;
        new.published_by := null;
        new.approved_at := null;
        new.approved_by := null;
        exit;
      end if;
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.restrict_mark_approval() from public;
grant execute on function private.restrict_mark_approval() to authenticated, anon;

-- Named to run after the other BEFORE triggers.
create or replace trigger trg_zz_restrict_mark_approval
  before insert or update on public.student_marks
  for each row execute function private.restrict_mark_approval();
