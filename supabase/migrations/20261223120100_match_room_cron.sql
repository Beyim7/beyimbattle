-- Run after the publication migration only. Verify run history separately.
begin;
set local search_path=pg_catalog;
do $contract$
begin
 if current_user<>'postgres' or current_database()<>'postgres' or not exists(select from pg_roles where rolname=current_user and rolbypassrls)
 or (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('dispatch_room_events','room_recipients'))<>2
 or exists(select from (values
 ('dispatch_room_events','only_match uuid DEFAULT NULL::uuid','void','plpgsql','v','552cb6a137a4ed8e595a2bacd00b1201'),
 ('room_recipients','tid uuid','TABLE(player uuid)','sql','s','a39078872d0987d40f3dbde9abe62a26')
 ) e(fn,args,result,lang,vol,h)
 left join pg_proc p on p.pronamespace='public'::regnamespace and p.proname=e.fn
 left join pg_language l on l.oid=p.prolang
 where p.oid is null or p.prokind<>'f' or p.proowner<>'postgres'::regrole or not p.prosecdef
 or pg_get_function_arguments(p.oid)<>e.args or pg_get_function_result(p.oid)<>e.result
 or p.proconfig is distinct from array['search_path=""','row_security=on']
 or l.lanname<>e.lang or p.provolatile::text<>e.vol or md5(replace(p.prosrc,chr(13),''))<>e.h
 or p.proacl::text is distinct from '{postgres=X/postgres}'
 or not has_function_privilege('postgres',p.oid,'execute')
 or exists(select from pg_roles r where rolname in ('anon','authenticated','service_role') and has_function_privilege(r.oid,p.oid,'execute')))
 then raise exception 'Unexpected room worker or recipient contract'; end if;
end $contract$;
set local search_path=public;
create extension if not exists pg_cron;
set local search_path=pg_catalog;
do $job$
declare registered bigint;
begin
 if current_user <> 'postgres' or current_database() <> 'postgres'
 or to_regprocedure('public.dispatch_room_events(uuid)') is null
 or exists(select from cron.job where jobname='bbz-room-events')
 then raise exception 'Review room worker prerequisites or existing job'; end if;
 registered := cron.schedule('bbz-room-events','10 seconds','select public.dispatch_room_events();');
 if not exists (
   select from cron.job where jobid=registered and jobname='bbz-room-events'
   and schedule='10 seconds' and database='postgres' and username='postgres'
   and command='select public.dispatch_room_events();' and active is true
 ) then raise exception 'Room job registration mismatch'; end if;
end $job$;
commit;
