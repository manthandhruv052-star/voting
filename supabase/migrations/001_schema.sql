-- Run once in an empty Supabase project. Dedicated school election.
begin;
create schema election;
revoke all on schema election from public, anon, authenticated;
create table election.settings(
 singleton boolean primary key default true check (singleton),
 phase text not null default 'Practice' check(phase in ('Practice','Open','Closed')),
 version uuid not null default gen_random_uuid(),
 config jsonb not null, frozen boolean default false, seen boolean default false, erased boolean default false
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
create table election.permissions(id uuid primary key, station int not null, owner_token text not null, status text not null check(status in ('active','used','cancelled')));
create unique index single_ballot on election.permissions(owner_token) where status='active';
create table election.limits(key text primary key, until_time timestamptz not null, hits int not null);
alter table election.settings enable row level security;
alter table election.teachers enable row level security;
alter table election.codes enable row level security;
alter table election.sessions enable row level security;
alter table election.permissions enable row level security;
alter table election.limits enable row level security;


create table election.votes(id uuid primary key default gen_random_uuid(),post text not null,choice uuid not null,practice boolean not null);
create table election.stations(id integer primary key, ballots integer default 0, cancelled integer default 0);
insert into election.stations(id) select generate_series(0,4);
create table election.history(actor text not null, action text not null, occurred timestamptz default clock_timestamp());
create table election.requests(address text not null, sent timestamptz not null);
create table election.backup(digest text primary key, expires timestamptz, attempts int default 0);
alter table election.votes enable row level security;
alter table election.stations enable row level security;
alter table election.history enable row level security;
alter table election.requests enable row level security;
alter table election.backup enable row level security;
revoke all on all tables in schema election from public,anon,authenticated;
insert into storage.buckets(id,name,public) values('election-images','election-images',false);
commit;
