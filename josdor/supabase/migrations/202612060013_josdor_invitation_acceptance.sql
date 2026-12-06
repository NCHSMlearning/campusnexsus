create or replace function public.josdor_mark_invitation_accepted()
returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
 if old.email_confirmed_at is null and new.email_confirmed_at is not null then
   update public.josdor_account_invitations
   set status='accepted',accepted_at=now()
   where auth_invitation_id=new.id and status='pending';
 end if;
 return new;
end; $$;
drop trigger if exists josdor_auth_invitation_accepted on auth.users;
create trigger josdor_auth_invitation_accepted after update of email_confirmed_at on auth.users
for each row execute function public.josdor_mark_invitation_accepted();
revoke all on function public.josdor_mark_invitation_accepted() from public,anon,authenticated;
