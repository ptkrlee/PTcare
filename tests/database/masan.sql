begin;
insert into public.platform_admins(user_id) values('33333333-3333-4333-8333-333333333333');
update public.therapist_access set approved=true,member_type='therapist' where user_id='11111111-1111-4111-8111-111111111111';
update auth.users set raw_app_meta_data='{"provider":"email"}';
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$begin
 perform public.admin_masan_access(auth.uid(),true,false);
 raise exception 'member granted own access';
exception when insufficient_privilege then null;end;$$;
set local request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
do $$declare t uuid='11111111-1111-4111-8111-111111111111';begin
 assert public.admin_masan_access(t)='{"enabled":false}';
 assert public.admin_masan_access('22222222-2222-4222-8222-222222222222',true,false)='{"code":"therapist"}';
 assert public.admin_masan_access(t,true,false)='{"enabled":true}';
 assert public.admin_masan_access(t)='{"enabled":true}';
 assert public.admin_masan_access(t,false,false)='{"code":"changed"}';
 assert public.admin_masan_access(t,false,true)='{"enabled":false}';
end;$$;
reset role;
do $$begin
 assert (select raw_app_meta_data from auth.users where id='11111111-1111-4111-8111-111111111111')='{"provider":"email","ptcare_masan":false}';
 assert (select count(*) from public.access_audit)=2;
end;$$;
rollback;
