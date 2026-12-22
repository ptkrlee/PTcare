-- PTcare: install only the format permission RPC. No grants to individual members.
begin;
create or replace function public.admin_masan_access(
 p_user_id uuid, p_enabled boolean default null, p_expected boolean default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 member public.therapist_access;
 current_flag boolean;
 suspended boolean;
begin
 if not exists (
  select 1 from public.platform_admins a join auth.users u on u.id=a.user_id
  where a.user_id=auth.uid() and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 ) then raise insufficient_privilege; end if;
 select * into member from public.therapist_access where user_id=p_user_id for update;
 if not found then return jsonb_build_object('code','lookup');end if;
 select coalesce(raw_app_meta_data->'ptcare_masan'='true'::jsonb,false),coalesce(banned_until>now(),false)
 into current_flag,suspended from auth.users where id=p_user_id and deleted_at is null for update;
 if not found then return jsonb_build_object('code','lookup');end if;
 if p_enabled is null then return jsonb_build_object('enabled',current_flag);end if;
 if p_expected is distinct from current_flag then return jsonb_build_object('code','changed');end if;
 if p_enabled and (member.approved is not true or member.member_type is distinct from 'therapist' or suspended)
 then return jsonb_build_object('code','therapist');end if;
 if p_enabled<>current_flag then
  update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)
   || jsonb_build_object('ptcare_masan',p_enabled),updated_at=now() where id=p_user_id;
  insert into public.access_audit(actor_id,therapist_id,before_access,after_access,reason)
  values(auth.uid(),p_user_id,to_jsonb(member)||jsonb_build_object('ptcare_masan',current_flag),
   to_jsonb(member)||jsonb_build_object('ptcare_masan',p_enabled),
   case when p_enabled then '마산의료원 양식 허용' else '마산의료원 양식 해제' end);
 end if;
 return jsonb_build_object('enabled',p_enabled);
end;$$;
revoke all on function public.admin_masan_access(uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.admin_masan_access(uuid,boolean,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
