-- Resolve the PL/pgSQL parameter/column alias ambiguity in HOD supervisor assignment.
do $$
declare fn text;
begin
  select pg_get_functiondef('public.hod_act(text,text,text,jsonb)'::regprocedure) into fn;
  fn:=replace(fn,
    'select * into l from public.consolidated_user_profiles_table p
    where p.user_id::text=p->>''lecturer'' and p.institution_id=h.institution_id
      and (private.hod_norm(p.role)=''lecturer'' or ''lecturer''=any(coalesce(p.additional_roles,''{}''::text[])))
      and private.hod_norm(p.status) in (''active'',''approved'') and p.login_enabled is not false
      and (private.hod_norm(p.department)=private.hod_norm(h.department) or p.user_id=h.user_id);',
    'select * into l from public.consolidated_user_profiles_table lecturer_profile
    where lecturer_profile.user_id::text=p->>''lecturer'' and lecturer_profile.institution_id=h.institution_id
      and (private.hod_norm(lecturer_profile.role)=''lecturer'' or ''lecturer''=any(coalesce(lecturer_profile.additional_roles,''{}''::text[])))
      and private.hod_norm(lecturer_profile.status) in (''active'',''approved'') and lecturer_profile.login_enabled is not false
      and (private.hod_norm(lecturer_profile.department)=private.hod_norm(h.department) or lecturer_profile.user_id=h.user_id);');
  execute fn;
end $$;
notify pgrst,'reload schema';
