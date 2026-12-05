-- Isolated MCP infrastructure. No existing app tables or policies are modified.
create schema mcp_private;
revoke all on schema mcp_private from public, anon, authenticated;

create table mcp_private.environments (
  namespace text primary key check (namespace ~ '^[a-z0-9_-]{1,64}$'),
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  enabled boolean not null default true
);
create table mcp_private.records (
  namespace text not null references mcp_private.environments(namespace) on delete cascade,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  ciphertext text not null check (octet_length(ciphertext) <= 131072),
  expires_at timestamptz not null,
  primary key (namespace, key_hash)
);
create index mcp_records_expiry on mcp_private.records(expires_at);
create table mcp_private.rate_limits (
  namespace text not null references mcp_private.environments(namespace) on delete cascade,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  requests integer not null default 1,
  expires_at timestamptz not null,
  primary key (namespace, key_hash)
);
create index mcp_rate_limits_expiry on mcp_private.rate_limits(expires_at);
alter table mcp_private.environments enable row level security;
alter table mcp_private.records enable row level security;
alter table mcp_private.rate_limits enable row level security;
revoke all on all tables in schema mcp_private from public, anon, authenticated;

-- The definer is intentionally confined to a private schema. A public invoker
-- wrapper is exposed through PostgREST; this gate authenticates every operation
-- with a high-entropy storage secret, scoped to exactly one environment.
create function mcp_private.storage(
  operation text, environment text, record_key text default null,
  record_value text default null, record_expiry timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  supplied text := coalesce(current_setting('request.headers', true), '{}')::jsonb ->> 'x-socialsuite-mcp-storage-key';
  result text;
  request_count integer;
begin
  if supplied is null or length(supplied) <> 64 or not exists (
    select 1 from mcp_private.environments e where e.namespace = environment and e.enabled
      and e.secret_hash = encode(extensions.digest(supplied, 'sha256'), 'hex')
  ) then raise insufficient_privilege using message = 'MCP storage authorization required'; end if;
  if operation = 'ping' then return jsonb_build_object('ok', true); end if;
  if operation is null or operation not in ('put','get','take','remove','rate') or record_key is null or record_key !~ '^[a-f0-9]{64}$' then
    raise invalid_parameter_value using message = 'Invalid MCP storage operation';
  end if;
  if operation = 'put' then
    if record_value is null or octet_length(record_value) > 131072 or record_expiry is null
       or record_expiry <= now() or record_expiry > now() + interval '91 days' then
      raise invalid_parameter_value using message = 'Invalid MCP storage value or expiry';
    end if;
    insert into mcp_private.records(namespace,key_hash,ciphertext,expires_at)
      values(environment,record_key,record_value,record_expiry)
      on conflict(namespace,key_hash) do update set ciphertext=excluded.ciphertext,expires_at=excluded.expires_at;
    return 'null'::jsonb;
  elsif operation = 'get' then
    select r.ciphertext into result from mcp_private.records r
      where r.namespace=environment and r.key_hash=record_key and r.expires_at>now();
    return to_jsonb(result);
  elsif operation = 'take' then
    -- DELETE RETURNING is one atomic statement: exactly one caller can redeem
    -- a code or refresh token, including across concurrent Vercel instances.
    delete from mcp_private.records r where r.namespace=environment and r.key_hash=record_key
      and r.expires_at>now() returning r.ciphertext into result;
    return to_jsonb(result);
  elsif operation = 'remove' then
    delete from mcp_private.records r where r.namespace=environment and r.key_hash=record_key;
    return 'null'::jsonb;
  else
    insert into mcp_private.rate_limits(namespace,key_hash,expires_at)
      values(environment,record_key,now()+interval '1 minute')
      on conflict(namespace,key_hash) do update set
        requests=case when mcp_private.rate_limits.expires_at<=now() then 1 else least(mcp_private.rate_limits.requests+1,301) end,
        expires_at=case when mcp_private.rate_limits.expires_at<=now() then now()+interval '1 minute' else mcp_private.rate_limits.expires_at end
      returning requests into request_count;
    return jsonb_build_object('allowed',request_count<=300);
  end if;
end $$;
revoke all on function mcp_private.storage(text,text,text,text,timestamptz) from public;
grant usage on schema mcp_private to anon;
grant execute on function mcp_private.storage(text,text,text,text,timestamptz) to anon;

create function public.socialsuite_mcp_storage(
  operation text, environment text, record_key text default null,
  record_value text default null, record_expiry timestamptz default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select mcp_private.storage(operation,environment,record_key,record_value,record_expiry)
$$;
revoke all on function public.socialsuite_mcp_storage(text,text,text,text,timestamptz) from public, authenticated, service_role;
grant execute on function public.socialsuite_mcp_storage(text,text,text,text,timestamptz) to anon;

-- Bounded cleanup touches only this new infrastructure schema.
select cron.schedule('socialsuite-mcp-expiry', '*/10 * * * *', $job$
  delete from mcp_private.records where ctid in (select ctid from mcp_private.records where expires_at < now() limit 10000);
  delete from mcp_private.rate_limits where ctid in (select ctid from mcp_private.rate_limits where expires_at < now() limit 10000);
$job$);
notify pgrst, 'reload schema';
