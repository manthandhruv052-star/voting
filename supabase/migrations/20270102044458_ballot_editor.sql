begin;
create table election.corrections (
  id uuid primary key default gen_random_uuid(),
  occurred timestamptz not null default clock_timestamp(),
  candidate uuid not null, description text not null
);
alter table election.corrections enable row level security;
revoke all on election.corrections from public,anon,authenticated;
update election.settings set config=jsonb_set(config,'{school}','"Your School"')
 where phase='Practice' and config->>'school'='School Elections' and not frozen;

-- Keep the tested ballot transaction private. Only the wrapper is callable through the API.
alter function public.school_vote(text,text,jsonb) set schema election;
revoke all on function election.school_vote(text,text,jsonb) from public,anon,authenticated,service_role;
create function public.school_vote(op text,tok text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 e election.settings%rowtype; m boolean; now_at timestamptz;
 res jsonb; k text; tries int; deadline timestamptz;
 rowdata record; current_candidate jsonb; newvalue text; fieldname text;
begin
 select * into strict e from election.settings for update;
 now_at:=clock_timestamp();
 if op='admin' then return '{"error":"Update the server before signing in."}';end if;
 if op='moderator_login' then
   op:='admin';
   k:='moderator:'||(p->>'device');
   select hits,until_time into tries,deadline from election.limits where key=k and until_time>now_at;
   if tries>=5 then
     return jsonb_build_object('error','Too many attempts.','wait',ceil(extract(epoch from deadline-now_at)));
   end if;
   if p->>'valid' is distinct from 'true' then
     tries:=coalesce(tries,0)+1;
     insert into election.limits values(k,now_at+case when tries>=5 then interval '30 seconds' else interval '12 hours' end,tries)
      on conflict(key) do update set hits=excluded.hits,until_time=excluded.until_time;
     return jsonb_build_object('error','That password is not correct. Try again.','wait',case when tries>=5 then 30 else 0 end);
   end if;
   delete from election.limits where key=k;
 end if;
 select exists(select from election.sessions where token=tok and kind='moderator' and expires>now_at) into m;
 if m and op in ('touch','save','correct','invite','remove','issue','upload') then
   update election.sessions set expires=now_at+interval '30 minutes' where token=tok;
 end if;
 if op='touch' then return jsonb_build_object('ok',m);end if;
 if op in ('correct','save','invite','remove','issue','upload') and not m then
    return '{"error":"Moderator session expired. Sign in again."}';
 end if;
 if m and op in ('correct','save','invite','remove','issue','upload') then
   if e.phase='Closed' or e.frozen then return '{"error":"The ballot is locked."}';end if;
   if e.phase='Open' and op not in ('correct','upload','issue') then
      return '{"error":"Voting is open, so the ballot cannot change."}';
   end if;
   if op='save' then
     -- A locked station already has a fresh single-use unlock token.
     -- Only opening a ballot or changing election phases should rotate it.
     if e.phase<>'Practice' then return '{"error":"The ballot is locked."}';end if;
     if e.config=p->'config' then return jsonb_build_object('ok',true,'version',e.version);end if;
     if e.version::text is distinct from (p->>'version') then return '{"error":"Another moderator saved changes. Refresh before editing."}';end if;
     if exists(select from election.permissions b join election.sessions s on s.token=b.owner_token where b.status='active' and s.expires>now_at) then
       return '{"error":"Finish or cancel all practice ballots first."}';
     end if;
     update election.settings set config=p->'config',version=gen_random_uuid() returning version into e.version;
     delete from election.votes where practice;
     delete from election.permissions;
     update election.stations set ballots=0,cancelled=0;
     return jsonb_build_object('ok',true,'version',e.version);
   end if;
   if op='upload' then
     if e.phase='Open' and p->>'target' is distinct from 'photo' then return '{"error":"Only candidate photos can change."}';end if;
     return '{"ok":true}';
   end if;
   if op='correct' then
     fieldname:=p->>'field'; newvalue:=p->>'value';
     if e.phase<>'Open' or p->>'confirmed' is distinct from 'true' or fieldname is null or fieldname not in ('name','photo') or
        coalesce(length(trim(newvalue)),0) not between 1 and 90 then return '{"error":"Confirm one name or photo correction."}';end if;
     select a.i-1 as i,b.j-1 as j,c.l-1 as l,c.val into rowdata
     from jsonb_array_elements(e.config->'stations') with ordinality a(val,i)
     cross join lateral jsonb_array_elements(a.val) with ordinality b(val,j)
     cross join lateral jsonb_array_elements(b.val->'candidates') with ordinality c(val,l)
     where c.val->>'id'=p->>'id' and b.val->>'hidden'='false' and c.val->>'hidden'='false';
     if not found then return '{"error":"Candidate not available."}';end if;
     current_candidate:=rowdata.val;
     if current_candidate->>fieldname=newvalue then return '{"ok":true}';end if;
     if current_candidate->>fieldname is distinct from (p->>'old') then return '{"error":"Another moderator changed this candidate. Refresh before correcting."}';end if;
     if fieldname='photo' and not exists(select from storage.objects where bucket_id='election-images' and name=newvalue)
       then return '{"error":"Upload the photo first."}';end if;
     update election.settings set config=jsonb_set(config,array['stations',rowdata.i::text,rowdata.j::text,'candidates',rowdata.l::text,fieldname],to_jsonb(newvalue));
     insert into election.corrections(candidate,description) values((p->>'id')::uuid,
       (current_candidate->>'name')||case when fieldname='photo' then ' - photo replaced' else ' to '||newvalue end);
     return '{"ok":true}';
   end if;
 end if;
 res:=election.school_vote(op,tok,p);
 if op='delete' and res->>'purge'='true' then delete from election.corrections;end if;
 if op='status' and res->>'role' in ('moderator','teacher') then
   res:=res||jsonb_build_object('corrections',coalesce((select jsonb_agg(c order by occurred desc) from election.corrections c),'[]'));
 end if;
 return res;
end;
$$;
revoke all on function public.school_vote(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.school_vote(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
