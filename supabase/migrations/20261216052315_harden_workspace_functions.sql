-- All application relations in these routines are schema-qualified.
alter function public.touch_updated_at() set search_path = '';
alter function public.owns_workspace(uuid) set search_path = '';
alter function public.search_quivra_knowledge(uuid,text,integer,boolean,uuid) set search_path = '';
alter function public.purge_my_workspace_data() set search_path = '';

-- The triggers run through PostgreSQL, never through the client RPC interface.
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
