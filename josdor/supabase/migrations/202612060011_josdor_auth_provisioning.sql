-- Provision JOSDOR profile and farm membership when an invited or self-registered
-- Supabase Auth user is created. Auth remains the single source of credentials.
create or replace function public.josdor_provision_auth_user()
returns trigger language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare
 v_type text;
 v_name text;
 v_farm uuid;
 v_role text;
 v_vendor uuid;
begin
 v_type:=coalesce(new.raw_user_meta_data->>'josdor_account_type',new.raw_user_meta_data->>'account_type','employer');
 if v_type not in ('super_admin','employee','employer','user','vendor') then v_type:='employer'; end if;
 v_name:=coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),nullif(split_part(coalesce(new.email,''),'@',1),''),'JOSDOR user');
 begin v_farm:=nullif(new.raw_user_meta_data->>'farm_id','')::uuid; exception when others then v_farm:=null; end;
 v_role:=coalesce(new.raw_user_meta_data->>'farm_role','worker');
 begin v_vendor:=nullif(new.raw_user_meta_data->>'vendor_id','')::uuid; exception when others then v_vendor:=null; end;
 insert into public.josdor_user_profiles(user_id,account_type,full_name,phone,is_active)
 values(new.id,v_type,v_name,new.raw_user_meta_data->>'phone',true)
 on conflict(user_id) do update set account_type=excluded.account_type,full_name=excluded.full_name,phone=excluded.phone,updated_at=now();
 if v_type='user' and v_farm is not null then
   if v_role not in ('admin','manager','vet','worker','accountant','read_only') then v_role:='worker'; end if;
   insert into public.josdor_farm_members(farm_id,user_id,role,display_name,is_active)
   values(v_farm,new.id,v_role,v_name,true)
   on conflict(farm_id,user_id) do update set role=excluded.role,display_name=excluded.display_name,is_active=true;
 end if;
 if v_type='vendor' and v_vendor is not null then
   update public.josdor_vendors set user_id=new.id,updated_at=now() where id=v_vendor;
 end if;
 update public.josdor_account_invitations set status='accepted',accepted_at=now()
 where auth_invitation_id=new.id and status='pending';
 return new;
end; $$;

drop trigger if exists josdor_auth_user_provision on auth.users;
create trigger josdor_auth_user_provision after insert on auth.users
for each row execute function public.josdor_provision_auth_user();

revoke all on function public.josdor_provision_auth_user() from public,anon,authenticated;
