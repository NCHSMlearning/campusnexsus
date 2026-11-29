-- Restrict the public portal availability RPC to anonymous pre-login checks
-- or authenticated users, while keeping table access inside the private schema.
revoke all on function private.check_institution_portal_login(text,text) from public, anon, authenticated;

create or replace function public.check_institution_portal_login(
  p_school_code text,
  p_product text
) returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, private, auth
as $$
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
$$;

revoke all on function public.check_institution_portal_login(text,text) from public;
grant execute on function public.check_institution_portal_login(text,text) to anon, authenticated;
