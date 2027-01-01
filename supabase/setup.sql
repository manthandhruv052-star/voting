-- Run once in an empty Supabase project. No student records or vote history.
begin;
create schema election;
revoke all on schema election from public, anon, authenticated;
create table election.settings(
 singleton boolean primary key default true check (singleton),
 phase text not null default 'Practice' check(phase in ('Practice','Open','Closed')),
 version uuid not null default gen_random_uuid(),
 config jsonb not null, totals jsonb not null default '{}'
);
insert into election.settings(config)
 select jsonb_build_object('school','School Elections','title','Student Council Election','logo','',
 'stations',jsonb_agg(jsonb_build_array(
 jsonb_build_object('name',case when i=1 then 'Head Boy' else house||' Head' end,'hidden',false,'candidates','[]'::jsonb),
 jsonb_build_object('name',case when i=1 then 'Deputy Head Boy' else house||' Deputy Head' end,'hidden',false,'candidates','[]'::jsonb)
 ) order by i))
 from unnest(array['School','Red House','Blue House','Green House','Yellow House']) with ordinality x(house,i);
create table election.teachers(email text primary key, approved boolean default false not null);
create table election.codes(email text primary key references election.teachers on delete cascade, digest text not null, expires timestamptz not null, attempts int default 0);
create table election.sessions(token text primary key, kind text not null, email text references election.teachers on delete cascade,
 station int unique check(station between 0 and 4), expires timestamptz not null, nonce uuid default gen_random_uuid(),
 check((kind='station')=(station is not null)));
create table election.permissions(id uuid primary key, owner_token text not null, status text not null check(status in ('active','used','cancelled')));
create unique index single_ballot on election.permissions(owner_token) where status='active';
create table election.limits(key text primary key, until_time timestamptz not null, hits int not null);
alter table election.settings enable row level security;
alter table election.teachers enable row level security;
alter table election.codes enable row level security;
alter table election.sessions enable row level security;
alter table election.permissions enable row level security;
alter table election.limits enable row level security;

-- Serialize the five machines at the election row. All mutations are one RPC transaction.
create function public.school_vote(op text, tok text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
<<vote>>
declare
 e election.settings%rowtype; s election.sessions%rowtype;
 a text:=p->>'email'; dest integer; count_hits integer; g uuid; state text;
 r jsonb; item jsonb; post jsonb; options jsonb; ballot jsonb:='[]'; totals jsonb;
 cid text; idx int:=0; zeros jsonb:='[]'; ready boolean:=true;
begin
 select * into strict e from election.settings for update;
 r:=jsonb_build_object('phase',e.phase,'school',e.config->>'school','title',e.config->>'title','logo',e.config->>'logo');
 if op='limit' then
   delete from election.limits where until_time<=now();
   insert into election.limits values(p->>'key',now()+ interval '5 minutes',1)
   on conflict(key) do update set hits=election.limits.hits+1 returning hits into count_hits;
   return jsonb_build_object('ok',count_hits<=(p->>'max')::int);
 end if;
 delete from election.sessions where expires<=now();
 update election.permissions set status='cancelled'
 where status='active' and not exists(select from election.sessions where token=owner_token);
 select * into s from election.sessions where token=tok;
 if op='request' then
   if not exists(select from election.teachers where email=a and approved) then return '{"send":false}'; end if;
   insert into election.codes values(a,p->>'digest',now()+interval '10 minutes',0)
    on conflict(email) do update set digest=excluded.digest, expires=excluded.expires, attempts=0;
   return '{"send":true}';
 elsif op='verify' then
   update election.codes set attempts=attempts+1 where email=a and attempts<5 and expires>now() returning digest into state;
   if state is null or state is distinct from (p->>'digest') then return '{"error":"Code expired or incorrect."}'; end if;
   delete from election.codes where email=a;
   dest:=(p->>'station')::integer;
   if exists(select from election.sessions where station=dest) then return '{"error":"Station in use. A teacher can release it from election management."}'; end if;
   insert into election.sessions(token,kind,email,station,expires) values(p->>'new',case when dest is null then 'teacher' else 'station' end,a,dest,
   least(now()+case when dest is null then interval '30 minutes' else interval '24 hours' end,
   (date_trunc('day',now() at time zone 'Asia/Kolkata')+interval '1 day') at time zone 'Asia/Kolkata'));
   return '{"ok":true}';
 elsif op='admin' then
   insert into election.sessions(token,kind,expires) values(p->>'new','moderator',now()+interval '30 minutes');
   return '{"ok":true}';
 elsif op='status' and s.kind is null then return r;
 end if;
 if s.kind is null then return '{"error":"Please sign in again."}'; end if;
 r:=r||jsonb_build_object('role',s.kind,'version',e.version);
 if op='logout' then
   update election.permissions set status='cancelled' where owner_token=tok and status='active';
   delete from election.sessions where token=tok;
   return '{"ok":true}';
 end if;
 if s.kind='moderator' then
   if op='status' then
     return r||jsonb_build_object('config',e.config,'teachers',coalesce((select jsonb_agg(email order by email) from election.teachers),'[]'),
     'pending',coalesce((select jsonb_agg(email) from election.teachers where not approved),'[]'));
   elsif e.phase='Practice' then
     if op='save' and e.version::text=p->>'version' then
       if exists(select from election.permissions where status='active') then return '{"error":"Finish or cancel all practice ballots first."}'; end if;
       update election.settings set config=p->'config',version=gen_random_uuid(),totals='{}';
       update election.sessions set nonce=gen_random_uuid() where kind='station';
       return '{"ok":true}';
     elsif op='invite' then
       insert into election.teachers(email) values(a) on conflict do nothing;
       return '{"ok":true}';
     elsif op='remove' then
       if not exists(select from election.teachers where approved and email<>a) then return '{"error":"Keep at least one approved teacher."}'; end if;
       delete from election.teachers where email=a;
       return '{"ok":true}';
     end if;
   end if;
 elsif s.kind='teacher' then
   if op='status' then
     r:=r||jsonb_build_object('config',e.config,'active',coalesce((select jsonb_agg(station) from election.sessions where station is not null),'[]'),
     'pending',coalesce((select jsonb_agg(email) from election.teachers where not approved),'[]'));
     if e.phase='Closed' then r:=r||jsonb_build_object('totals',e.totals); end if;
     return r;
   elsif op='release' then
     delete from election.sessions where station=(p->>'station')::integer returning token into state;
     update election.permissions set status='cancelled' where owner_token=state and status='active';
     return '{"ok":true}';
   elsif op='approve' and e.phase='Practice' then
     update election.teachers set approved=true where email=a;
     return '{"ok":true}';
   elsif ((op='open' and e.phase='Practice') or (op='close' and e.phase='Open')) and e.version::text=p->>'version' then
     if op='open' then
       totals:='{}';
       for item in select value from jsonb_array_elements(e.config->'stations') loop
         idx:=0;
         for post in select value from jsonb_array_elements(item) where value->>'hidden'='false' loop
           idx:=idx+1;
           select jsonb_agg(value) into options from jsonb_array_elements(post->'candidates') where value->>'hidden'='false';
           if options is null or jsonb_array_length(options)>8 then ready:=false; end if;
           for cid in select value->>'id' from jsonb_array_elements(options) loop
             totals:=totals||jsonb_build_object(cid,0);
             zeros:=zeros||jsonb_build_array(cid);
           end loop;
           if exists(select from jsonb_array_elements(options) where coalesce(value->>'photo','')='') then ready:=false; end if;
         end loop;
         if idx=0 then ready:=false; end if;
       end loop;
       if not ready then return '{"error":"Add a visible post per station and 1–8 candidates with photos per visible post."}'; end if;
       delete from election.permissions;
       update election.settings set phase='Open', totals=vote.totals,version=gen_random_uuid();
     else
       update election.permissions set status='cancelled' where status='active';
       update election.settings set phase='Closed',version=gen_random_uuid();
     end if;
     update election.sessions set nonce=gen_random_uuid() where kind='station';
     return jsonb_build_object('zeros',zeros);
   end if;
 elsif s.kind='station' then
   select id into g from election.permissions where owner_token=tok and status='active';
   if op='receipt' or op='cast' then
     select status into state from election.permissions where owner_token=tok and id::text=p->>'grant';
     if op='receipt' or state='used' then return jsonb_build_object('status',coalesce(state,'expired')); end if;
   end if;
   if op='status' then
     r:=r||jsonb_build_object('station',s.station,'lock',s.nonce);
     if g is null then return r; end if;
   end if;
   if e.phase='Closed' then return '{"error":"Voting has closed."}'; end if;
   if op='cancel' and g::text=p->>'grant' then
     update election.permissions set status='cancelled' where id=g;
     return '{"ok":true}';
   end if;
   if op='unlock' and (g is not null or s.nonce::text is distinct from (p->>'lock')) then return '{"error":"Station changed. Refresh the screen."}'; end if;
   if op='cast' and (g is null or g::text is distinct from (p->>'grant')) then return '{"error":"This ballot is no longer active."}'; end if;
   if op in ('status','unlock','cast') then
     totals:=e.totals;
     for post in select value from jsonb_array_elements(e.config->'stations'->s.station) where value->>'hidden'='false' loop
       select jsonb_agg(value) into options from jsonb_array_elements(post->'candidates') where value->>'hidden'='false';
       if options is null or jsonb_array_length(options)>8 then return '{"error":"Set up the candidates in the moderator panel first."}'; end if;
       ballot:=ballot||jsonb_build_array(post||jsonb_build_object('candidates',options));
       if op='cast' and jsonb_array_length(options)>1 then
         cid:=p->'choices'->>idx;
         if not exists(select from jsonb_array_elements(options) where value->>'id'=cid) then return '{"error":"Choose one candidate for each contested post."}'; end if;
         totals:=totals||jsonb_build_object(cid,coalesce((totals->>cid)::int,0)+1);
         idx:=idx+1;
       end if;
     end loop;
     if ballot='[]' then return '{"error":"No posts available."}'; end if;
     if op='unlock' then
       g:=gen_random_uuid();
       insert into election.permissions values(g,tok,'active');
       update election.sessions set nonce=gen_random_uuid() where token=tok;
     elsif op='cast' then
       if jsonb_array_length(p->'choices') is distinct from idx then return '{"error":"Invalid ballot."}'; end if;
       update election.settings set totals=vote.totals;
       update election.permissions set status='used' where id=g;
       return '{"status":"used"}';
     end if;
     return r||jsonb_build_object('grant',g,'posts',ballot);
   end if;
 end if;
 return '{"error":"Action unavailable. Refresh to check your access and election status."}';
end;
$$;
revoke all on function public.school_vote(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.school_vote(text,text,jsonb) to service_role;
insert into storage.buckets(id,name,public) values('election-images','election-images',false);
commit;
