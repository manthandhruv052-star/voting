begin;
create or replace function public.school_vote(op text, tok text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 e election.settings%rowtype; s election.sessions%rowtype;
 a text:=p->>'email'; dest integer; n integer; g uuid; st text;
 r jsonb; post jsonb; options jsonb; ballot jsonb:='[]'; issues jsonb:='[]';
 cid text; idx int:=0; item jsonb; validated uuid[]:='{}'; station_name text;
 ready boolean:=false; deadline timestamptz; t timestamptz; k text;
 denied constant jsonb:='{"error":"Action unavailable. Refresh and sign in again."}';
 bad constant jsonb:='{"error":"Incorrect or expired code. Try again."}';
begin
 select * into strict e from election.settings for update;
 t:=clock_timestamp();
 r:=jsonb_build_object('phase',e.phase,'school',e.config->>'school','title',e.config->>'title','logo',e.config->>'logo','frozen',e.frozen);
 delete from election.limits where until_time<=t;
 if op='limit' then
   insert into election.limits values(p->>'key',t+interval '5 minutes',1)
   on conflict(key) do update set hits=election.limits.hits+1 returning hits into n;
   return jsonb_build_object('ok',n<=(p->>'max')::int);
 end if;
 delete from election.sessions where expires<=t;
 with stale as (update election.permissions set status='cancelled' where status='active'
   and not exists(select from election.sessions where token=owner_token) returning station)
 update election.stations d set cancelled=cancelled+1 from stale where d.id=stale.station;
 select * into s from election.sessions where token=tok;
 if op in ('gate','unlock','cancel') then
   k:='password:'||case when s.kind='station' then tok else p->>'device' end;
   select hits,until_time into n,deadline from election.limits where key=k;
   if n>=5 then return jsonb_build_object('wait',ceil(extract(epoch from deadline-t)),'error','Too many attempts.'); end if;
   if (p->>'valid') is distinct from 'true' then
     n:=coalesce(n,0)+1;
     insert into election.limits values(k,t+case when n=5 then interval '30 seconds' else interval '12 hours' end,n)
     on conflict(key) do update set hits=excluded.hits,until_time=excluded.until_time;
     return jsonb_build_object('error','That password is not correct. Try again.','wait',case when n=5 then 30 else 0 end);
   end if;
   delete from election.limits where key=k;
 end if;
 if op='logout' then
   delete from election.sessions where token=tok;
   return '{"ok":true}';
 elsif op='gate' or op='admin' then
   if s.kind='station' then return denied; end if;
   insert into election.sessions(token,kind,expires) values(p->>'new',case when op='gate' then 'gate' else 'moderator' end,t+interval '30 minutes');
   delete from election.sessions where token=tok;
   return '{"ok":true}';
 elsif op='status' and s.kind is null then return r;
 elsif s.kind is null then return denied;
 end if;
 r:=r||jsonb_build_object('role',s.kind,'version',e.version);
 if s.kind='gate' and op='request' then
   delete from election.requests where sent<=t-interval '1 hour';
   select count(*),max(sent) into n,deadline from election.requests where address=p->>'address';
   if n>=5 or deadline>t-interval '60 seconds' then return '{"send":false}'; end if;
   insert into election.requests values(p->>'address',t);
   if not exists(select from election.teachers where email=a and approved) then return '{"send":false}'; end if;
   insert into election.codes values(a,p->>'digest',t+interval '10 minutes',0)
   on conflict(email) do update set digest=excluded.digest,expires=excluded.expires,attempts=0;
   return '{"send":true}';
 elsif s.kind='gate' and op in ('verify','redeem') then
   if op='verify' then
     update election.codes set attempts=attempts+1 where email=a and attempts<5 and expires>t returning digest into st;
     if st is null or st is distinct from (p->>'digest') then return bad; end if;
     delete from election.codes where email=a;
   else
     update election.backup set attempts=attempts+1 where expires>t and attempts<5 returning digest,expires into st,deadline;
     if st is null or st is distinct from (p->>'digest') then return bad; end if;
     delete from election.backup;
   end if;
   delete from election.sessions where token=tok;
   insert into election.sessions(token,kind,email,expires) values(p->>'new',case when op='verify' then 'teacher' else 'setup' end,a,
   case when op='verify' then t+interval '30 minutes' else deadline end);
   return '{"ok":true}';
 elsif s.kind in ('gate','setup') and op='status' then return r;
 end if;
 if s.kind='moderator' then
   if op='issue' and not e.erased then
     delete from election.backup;
     insert into election.backup values(p->>'digest',t+interval '10 minutes',0);
     return '{"ok":true}';
   elsif op='status' then
     return r||jsonb_build_object('config',e.config,'teachers',coalesce((select jsonb_agg(email order by email) from election.teachers),'[]'),
     'pending',coalesce((select jsonb_agg(email) from election.teachers where not approved),'[]'));
   elsif e.phase='Practice' and not e.frozen then
     if op='save' and e.version::text=p->>'version' then
       if exists(select from election.permissions where status='active') then return '{"error":"Finish or cancel all practice ballots first."}'; end if;
       update election.settings set config=p->'config',version=gen_random_uuid();
       delete from election.votes;delete from election.permissions;update election.stations set ballots=0,cancelled=0;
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
   return denied;
 end if;
 if s.kind in ('teacher','setup') and op='assign' and not e.erased then
   dest:=(p->>'station')::integer;
   select token into st from election.sessions where station=dest;
   if st is not null then
     if p->>'confirm' is distinct from 'true' then return '{"conflict":true}'; end if;
     update election.permissions set status='cancelled' where owner_token=st and status='active';
     if found then update election.stations set cancelled=cancelled+1 where id=dest;end if;
     delete from election.sessions where token=st;
   end if;
   update election.sessions set kind='station',station=dest,email=null,expires=t+interval '12 hours' where token=tok returning * into s;
   r:=r||jsonb_build_object('role','station');
   ready:=true;
 elsif s.kind='teacher' then
   if op='status' then
     return r||jsonb_build_object('config',e.config,'seen',e.seen,'erased',e.erased,
       'stations',(select jsonb_agg(to_jsonb(d)||jsonb_build_object('active',exists(select from election.sessions where station=d.id),'busy',exists(select from election.permissions where station=d.id and status='active')) order by d.id) from election.stations d),
       'history',coalesce((select jsonb_agg(h order by occurred desc) from election.history h),'[]'),
       'pending',coalesce((select jsonb_agg(email) from election.teachers where not approved),'[]'));
   elsif op='approve' and e.phase='Practice' then
     update election.teachers set approved=true where email=a;return '{"ok":true}';
   elsif op='purge' and e.erased then return '{"purge":true}';
   elsif e.erased or e.version::text is distinct from (p->>'version') then return denied;
   end if;
   if op='zero' and e.phase='Practice' then
     for dest in 0..4 loop
       station_name:=(array['School','Red House','Blue House','Green House','Yellow House'])[dest+1];
       n:=0;
       for post in select value from jsonb_array_elements(e.config->'stations'->dest) where value->>'hidden'='false' loop
         n:=n+1;idx:=0;
         for item in select value from jsonb_array_elements(post->'candidates') where value->>'hidden'='false' loop
           idx:=idx+1;
           if coalesce(item->>'photo','')='' or not exists(select from storage.objects o where o.bucket_id='election-images' and o.name=item->>'photo') then
             issues:=issues||jsonb_build_array((post->>'name')||' — missing photo for '||(item->>'name'));
           end if;
         end loop;
         if idx=0 then issues:=issues||jsonb_build_array((post->>'name')||' — no candidates');end if;
       end loop;
       if n=0 then issues:=issues||jsonb_build_array(station_name||' — no posts');end if;
     end loop;
     if issues<>'[]' then return jsonb_build_object('issues',issues);end if;
     delete from election.votes where practice;delete from election.permissions;
     update election.sessions set nonce=gen_random_uuid() where kind='station';
     update election.stations set ballots=0,cancelled=0;
     update election.settings set frozen=true,version=gen_random_uuid();
   elsif op='resume' and e.frozen then update election.settings set frozen=false,version=gen_random_uuid();
   elsif op='open' and e.frozen and p->>'confirm'='OPEN' and not exists(select from election.votes) then
     update election.settings set frozen=false,phase='Open',version=gen_random_uuid();
   elsif op='close' and e.phase='Open' and p->>'confirm'='CLOSE' then
     if exists(select from election.permissions where status='active') and (p->>'ack') is distinct from 'true' then return '{"warning":true}';end if;
     with stopped as (update election.permissions set status='cancelled' where status='active' returning station)
     update election.stations d set cancelled=cancelled+1 from stopped where d.id=stopped.station;
     update election.settings set phase='Closed',version=gen_random_uuid();
   elsif op='reopen' and e.phase='Closed' and not e.seen then
     update election.settings set phase='Open',version=gen_random_uuid();
   elsif op='delete' and e.phase='Closed' and p->>'confirm'='DELETE' then
     delete from election.votes;delete from election.permissions;delete from election.backup;delete from election.codes;
     delete from election.sessions where kind<>'teacher';
     update election.stations set ballots=0,cancelled=0;
     update election.settings set erased=true,version=gen_random_uuid(),config='{"school":"School Elections","title":"Election deleted","logo":"","stations":[[],[],[],[],[]]}';
   elsif op='results' and e.phase='Closed' then
     update election.settings set seen=true;
   elsif op='zeros' and e.frozen then null;
   else return denied;end if;
   if op<>'zeros' then insert into election.history(actor,action) values(s.email,op);end if;
   if op in ('results','zeros','zero') then
     return jsonb_build_object('totals',(select coalesce(jsonb_object_agg(c->>'id',(select count(*) from election.votes where choice=(c->>'id')::uuid)),'{}')
        from jsonb_array_elements(e.config->'stations') x cross join lateral jsonb_array_elements(x) j cross join lateral jsonb_array_elements(j->'candidates') c
        where j->>'hidden'='false' and c->>'hidden'='false') ||
        (select coalesce(jsonb_object_agg(q.post,q.total),'{}') from
         (select v.post,count(*) as total from election.votes v where choice='00000000-0000-0000-0000-000000000000' group by v.post) q));
   end if;
   update election.sessions set nonce=gen_random_uuid() where kind='station';
   return jsonb_build_object('ok',true,'purge',op='delete');
 end if;

 if s.kind<>'station' then return denied;end if;
 select ballots into n from election.stations where id=s.station;
 r:=r||jsonb_build_object('station',s.station,'lock',s.nonce,'count',n);
 if op='cast' then
   select status into st from election.permissions where owner_token=tok and station=s.station and id::text=p->>'grant' for update;
   if st='used' then return jsonb_build_object('status','already recorded','count',n);end if;
   if st is distinct from 'active' then return denied;end if;
 end if;
 select id into g from election.permissions where owner_token=tok and station=s.station and status='active' for update;
 if op='cancel' and g::text=p->>'grant' then
   update election.permissions set status='cancelled' where id=g;
   update election.stations set cancelled=cancelled+1 where id=s.station;
   return r;
 end if;
 if e.phase='Closed' or e.frozen then
   if op='status' or ready then return r;end if;
   return denied;
 end if;
 if op='status' and g is null then return r;end if;
 if not ready and op not in ('status','unlock','cast') then return denied;end if;
 if op='unlock' and g is null and s.nonce::text is distinct from (p->>'lock') then return denied;end if;
 for post in select value from jsonb_array_elements(e.config->'stations'->s.station) where value->>'hidden'='false' loop
   select jsonb_agg(value order by seq) into options from jsonb_array_elements(post->'candidates') with ordinality list(value,seq) where value->>'hidden'='false';
   if options is null then return r||'{"empty":true}';end if;
   if jsonb_array_length(options)=1 then continue;end if;
   if e.config->>'nota'='true' then
      options:=options||'[{"id":"00000000-0000-0000-0000-000000000000","name":"None of these","none":true}]';
   end if;
   ballot:=ballot||jsonb_build_array(post||jsonb_build_object('candidates',options));
   if op='cast' then
     cid:=p->'choices'->>idx;
     if not exists(select from jsonb_array_elements(options) where value->>'id'=cid) then return '{"error":"Invalid candidate for this post."}';end if;
     validated:=array_append(validated,cid::uuid);
   end if;
   idx:=idx+1;
 end loop;
 if idx=0 then return r||'{"empty":true}';end if;
 if op='cast' then
   if jsonb_typeof(p->'choices') is distinct from 'array' or jsonb_array_length(p->'choices') is distinct from idx then return '{"error":"Incomplete ballot."}';end if;
   insert into election.votes(post,choice,practice)
     select s.station::text||'/'||ordinality,validated[ordinality],e.phase='Practice' from jsonb_array_elements(ballot) with ordinality;
   update election.permissions set status='used' where id=g;
   update election.stations set ballots=ballots+1 where id=s.station returning ballots into n;
   return jsonb_build_object('status','recorded','count',n);
 end if;
 if g is null then
   g:=gen_random_uuid();
   insert into election.permissions values(g,s.station,tok,'active');
   update election.sessions set nonce=gen_random_uuid() where token=tok returning nonce into s.nonce;
 end if;
 return r||jsonb_build_object('grant',g,'posts',ballot,'lock',s.nonce);
end;
$$;
revoke all on function public.school_vote(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.school_vote(text,text,jsonb) to service_role;
commit;
