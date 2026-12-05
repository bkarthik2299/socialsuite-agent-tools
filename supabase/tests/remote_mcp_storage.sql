-- Run against the installed migration. All fixtures are rolled back.
begin;
insert into mcp_private.environments(namespace,secret_hash)
values ('transaction_test',encode(extensions.digest(repeat('a',64),'sha256'),'hex'));
do $$ begin
  if has_table_privilege('anon','mcp_private.records','SELECT')
     or has_table_privilege('authenticated','mcp_private.records','SELECT') then
    raise exception 'Private records exposed';
  end if;
  if has_function_privilege('authenticated','public.socialsuite_mcp_storage(text,text,text,text,timestamptz)','EXECUTE') then
    raise exception 'Unexpected authenticated RPC access';
  end if;
end $$;
set local role anon;
select set_config('request.headers','{}',true);
do $$ begin
  begin
    perform public.socialsuite_mcp_storage('ping','transaction_test');
    raise exception 'Missing secret accepted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.headers',jsonb_build_object('x-socialsuite-mcp-storage-key',repeat('a',64))::text,true);
do $$ declare result jsonb; i integer; begin
  perform public.socialsuite_mcp_storage('put','transaction_test',repeat('b',64),'encrypted-fixture',now()+interval '1 minute');
  result := public.socialsuite_mcp_storage('get','transaction_test',repeat('b',64));
  if result <> '"encrypted-fixture"'::jsonb then raise exception 'Get failed'; end if;
  result := public.socialsuite_mcp_storage('take','transaction_test',repeat('b',64));
  if result <> '"encrypted-fixture"'::jsonb then raise exception 'Take failed'; end if;
  if public.socialsuite_mcp_storage('take','transaction_test',repeat('b',64)) is not null then raise exception 'Replay succeeded'; end if;
  for i in 1..300 loop
    result := public.socialsuite_mcp_storage('rate','transaction_test',repeat('c',64));
    if not (result->>'allowed')::boolean then raise exception 'Rate limit denied too early'; end if;
  end loop;
  result := public.socialsuite_mcp_storage('rate','transaction_test',repeat('c',64));
  if (result->>'allowed')::boolean then raise exception 'Rate limit not enforced'; end if;
  begin
    perform public.socialsuite_mcp_storage('ping','mcp_production');
    raise exception 'Cross-environment access accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'MCP storage access, single-use records, rate limits and environment isolation verified' as result;
