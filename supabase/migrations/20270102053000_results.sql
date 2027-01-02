begin;
create table election.decisions (
 post text primary key, choice uuid not null, reason text not null,
 actor text not null, decided timestamptz not null default clock_timestamp()
);
alter table election.decisions enable row level security;
revoke all on election.decisions from public,anon,authenticated;
create function election.clear_decisions() returns trigger language plpgsql set search_path='' as $$
begin
 delete from election.decisions;
 return new;
end;
$$;
revoke all on function election.clear_decisions() from public,anon,authenticated;
create trigger remove_election_decisions after update of erased on election.settings
for each row when (new.erased) execute function election.clear_decisions();

create function public.school_report(op text,tok text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 e election.settings%rowtype; teacher text; station int; n int; item jsonb; ids uuid[];
 keyname text; selected uuid; leaders uuid[]; why text; res jsonb;
 denied constant jsonb:='{"error":"Results need a registered teacher and a closed election. Sign in again."}';
begin
 select * into strict e from election.settings for update;
 select s.email into teacher from election.sessions s join election.teachers t on t.email=s.email
 where s.token=tok and s.kind='teacher' and t.approved and s.expires>clock_timestamp();
 if teacher is null or e.phase<>'Closed' or e.erased or e.version::text is distinct from p->>'version' then return denied;end if;
 if op='decide' and e.seen then
   keyname:=p->>'post';selected:=(p->>'choice')::uuid;why:=trim(p->>'reason');
   if coalesce(length(why),0) not between 1 and 180 then return '{"error":"Add the school decision reason."}';end if;
   station:=split_part(keyname,'/',1)::integer;n:=0;
   for item in select value from jsonb_array_elements(e.config->'stations'->station) where value->>'hidden'='false' loop
     select array_agg((value->>'id')::uuid) into ids from jsonb_array_elements(item->'candidates') where value->>'hidden'='false';
     if coalesce(cardinality(ids),0)<2 then continue;end if;
     n:=n+1;
     if keyname<>station::text||'/'||n::text then continue;end if;
     if e.config->>'nota'='true' then ids:=array_append(ids,'00000000-0000-0000-0000-000000000000'::uuid);end if;
     with tally as (select id,(select count(*) from election.votes v where v.post=keyname and not v.practice and v.choice=id_list.id) as total from unnest(ids) id_list(id))
     select array_agg(id) into leaders from tally where total=(select max(total) from tally);
     exit;
   end loop;
   if coalesce(cardinality(leaders),0)<2 or (selected=any(leaders)) is not true then return '{"error":"Choose a tied leader."}';end if;
   insert into election.decisions(post,choice,reason,actor) values(keyname,selected,why,teacher) on conflict do nothing;
   if found then insert into election.history(actor,action) values(teacher,'Tie resolved for post '||keyname);end if;
 elsif op='report' then
   res:=public.school_vote('results',tok,p);
   if not (res ? 'totals') then return denied;end if;
 else return denied;end if;
 return jsonb_build_object(
   'closed',(select max(occurred) from election.history where action='close'),
   'ballots',(select jsonb_object_agg(id,ballots) from election.stations),
   'counts',coalesce((select jsonb_object_agg(post,items) from
      (select post,jsonb_object_agg(choice,num) items from
       (select post,choice,count(*) num from election.votes where not practice group by post,choice) details group by post) totals),'{}'),
   'decisions',coalesce((select jsonb_object_agg(post,jsonb_build_object('id',choice,'reason',reason)) from election.decisions),'{}'));
end;
$$;
revoke all on function public.school_report(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.school_report(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
