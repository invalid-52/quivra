create table quivra_private.relay_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  digest bytea not null unique,
  title text not null check (length(title) between 1 and 120),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 20),
  kinds text[] not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  password_hash text,
  used integer not null default 0,
  maximum integer check (maximum between 1 and 1000)
);
create index relay_owner_created on quivra_private.relay_sessions(owner_id,created_at desc);
create index relay_expiry on quivra_private.relay_sessions(expires_at);
create table quivra_private.relay_limits (bucket text primary key, window_start timestamptz not null, attempts int not null);
alter table quivra_private.relay_sessions enable row level security;
alter table quivra_private.relay_limits enable row level security;
revoke all on quivra_private.relay_sessions, quivra_private.relay_limits from public,anon,authenticated;

create function quivra_private.relay_allow(k text, cap int, span interval) returns boolean
language sql set search_path='' as $$
  insert into quivra_private.relay_limits as l values(k,now(),1)
  on conflict(bucket) do update set
    attempts=case when l.window_start + span <= now() then 1 else least(cap+1,l.attempts+1) end,
    window_start=case when l.window_start + span <= now() then now() else l.window_start end
  returning attempts <= cap;
$$;

create function public.quivra_relay(op text, actor uuid, client_key text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  r quivra_private.relay_sessions;
  code text; raw_bytes bytea; fingerprint bytea; i integer;
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  pw text := coalesce(payload->>'password','');
  k text[];
begin
  if not quivra_private.relay_allow('global',600,interval '1 minute') or
     not quivra_private.relay_allow('client:'||client_key,60,interval '1 minute') then
    return '{"error":"Too many requests. Try again in a minute.","status":429}';
  end if;
  if op <> 'retrieve' and actor is null then return '{"error":"Sign in to manage Relays.","status":401}'; end if;
  if octet_length(pw)>72 or position(chr(92)||'u0000' in payload::text)>0 then return '{"error":"Invalid input.","status":400}'; end if;
  if op='list' then
    return jsonb_build_object('records',coalesce((select jsonb_agg(to_jsonb(v)) from (
      select id,title,kinds,created_at,expires_at,revoked,used,maximum,password_hash is not null as protected
      from quivra_private.relay_sessions where owner_id=actor order by created_at desc limit 200
    ) v),'[]'::jsonb));
  end if;
  if op='retrieve' then
    code:=upper(regexp_replace(payload->>'code','[-[:space:]]','','g'));
    if code is null or code !~ '^QVR[2-9A-HJ-NP-Z]{12}$' then return '{"error":"Enter a valid Relay code.","status":400}'; end if;
    select * into r from quivra_private.relay_sessions where digest=extensions.digest(code,'sha256') for update;
    if not found or r.revoked then return '{"error":"Relay unavailable.","status":404}'; end if;
    if now()>=r.expires_at then return '{"error":"This Relay has expired.","status":410}'; end if;
    if r.used>=r.maximum then return '{"error":"Retrieval limit reached.","status":410}'; end if;
    if r.password_hash is not null and extensions.crypt(pw,r.password_hash)<>r.password_hash then
      return '{"error":"A valid Relay password is required.","status":403}';
    end if;
    update quivra_private.relay_sessions set used=used+1 where id=r.id;
    return jsonb_build_object('title',r.title,'items',r.items);
  end if;
  if op='create' then
    if not quivra_private.relay_allow('create:'||actor,15,interval '1 hour') or
       not quivra_private.relay_allow('creates',250,interval '1 day') then return '{"error":"Creation quota reached. Try later.","status":429}'; end if;
    if coalesce((payload->>'minutes')::int,0) not in (5,15,60,1440,10080) or
       coalesce(jsonb_array_length(payload->'items'),0) not between 1 and 20 or
       (select sum(octet_length(v->>'content')) from jsonb_array_elements(payload->'items') v)>65536 then
      return '{"error":"Relay exceeds the supported limits.","status":400}'; end if;
    select array_agg(distinct v->>'kind') into k from jsonb_array_elements(payload->'items') v;
  else
    select * into r from quivra_private.relay_sessions where id=(payload->>'id')::uuid and owner_id=actor for update;
    if not found then return '{"error":"Relay unavailable.","status":404}'; end if;
    if op='delete' then delete from quivra_private.relay_sessions where id=r.id; return '{"ok":true}'; end if;
    if op='revoke' then update quivra_private.relay_sessions set revoked=true,items='[]' where id=r.id; return '{"ok":true}'; end if;
    if op<>'rotate' or r.revoked or r.expires_at<=now() or r.used>=r.maximum then return '{"error":"This Relay cannot be rotated.","status":409}'; end if;
  end if;
  loop
    raw_bytes:=extensions.gen_random_bytes(12); code:='QVR';
    for i in 0..11 loop code:=code||substr(alphabet,1+(get_byte(raw_bytes,i)%32),1); end loop;
    fingerprint:=extensions.digest(code,'sha256');
    begin
      if op='create' then
        insert into quivra_private.relay_sessions(owner_id,digest,title,items,kinds,expires_at,password_hash,maximum)
        values(actor,fingerprint,payload->>'title',payload->'items',k,now()+make_interval(mins=>(payload->>'minutes')::int),
          case when pw<>'' then extensions.crypt(pw,extensions.gen_salt('bf',10)) end,(payload->>'maximum')::int) returning id into r.id;
      else update quivra_private.relay_sessions set digest=fingerprint where id=r.id; end if;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('id',r.id,'code','QVR-'||substr(code,4,4)||'-'||substr(code,8,4)||'-'||substr(code,12,4));
end; $$;
revoke all on function quivra_private.relay_allow(text,int,interval) from public,anon,authenticated;
revoke all on function public.quivra_relay(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.quivra_relay(text,uuid,text,jsonb) to service_role;

create extension if not exists pg_cron;
select cron.schedule('quivra-relay-retention','7 * * * *',$job$
  update quivra_private.relay_sessions set items='[]',password_hash=null where expires_at<=now() and items<>'[]';
  delete from quivra_private.relay_sessions where expires_at<now()-interval '7 days';
  delete from quivra_private.relay_limits where window_start<now()-interval '2 days';
$job$);
