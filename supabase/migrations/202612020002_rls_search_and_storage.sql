-- QUIVRA — The Cognitive Atlas
-- Migration 0002: Strict Row-Level Security, Private Storage Bucket, FTS RPC & Realtime

-- Helper: verify requesting user owns the target workspace
create or replace function public.owns_workspace(ws_id uuid)
returns boolean
language sql
stable
security invoker
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = ws_id and w.owner_id = (select auth.uid())
  );
$$;

-- Enable RLS on every private table
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_preferences enable row level security;
alter table public.collections enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.knowledge_links enable row level security;
alter table public.item_revisions enable row level security;
alter table public.attachments enable row level security;
alter table public.context_capsules enable row level security;
alter table public.flashcards enable row level security;
alter table public.review_logs enable row level security;
alter table public.custom_templates enable row level security;
alter table public.saved_searches enable row level security;
alter table public.activity_events enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage_records enable row level security;
alter table public.sync_operations enable row level security;

-- Profiles Policies
create policy "profiles_select_own" on public.profiles for select using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles for insert with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "profiles_delete_own" on public.profiles for delete using ((select auth.uid()) = id);

-- Workspaces Policies
create policy "workspaces_select_own" on public.workspaces for select using ((select auth.uid()) = owner_id);
create policy "workspaces_insert_own" on public.workspaces for insert with check ((select auth.uid()) = owner_id);
create policy "workspaces_update_own" on public.workspaces for update using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "workspaces_delete_own" on public.workspaces for delete using ((select auth.uid()) = owner_id);

-- Macro pattern applied explicitly as separate SELECT/INSERT/UPDATE/DELETE policies per table
do $$
declare
  tbl text;
  tables text[] := array[
    'workspace_preferences',
    'collections',
    'knowledge_items',
    'knowledge_links',
    'item_revisions',
    'attachments',
    'context_capsules',
    'flashcards',
    'review_logs',
    'custom_templates',
    'saved_searches',
    'activity_events',
    'ai_conversations',
    'ai_messages',
    'ai_usage_records',
    'sync_operations'
  ];
begin
  foreach tbl in array tables loop
    execute format('create policy "%s_select_own" on public.%I for select using ((select auth.uid()) = owner_id and public.owns_workspace(workspace_id));', tbl, tbl);
    execute format('create policy "%s_insert_own" on public.%I for insert with check ((select auth.uid()) = owner_id and public.owns_workspace(workspace_id));', tbl, tbl);
    execute format('create policy "%s_update_own" on public.%I for update using ((select auth.uid()) = owner_id and public.owns_workspace(workspace_id)) with check ((select auth.uid()) = owner_id and public.owns_workspace(workspace_id));', tbl, tbl);
    execute format('create policy "%s_delete_own" on public.%I for delete using ((select auth.uid()) = owner_id and public.owns_workspace(workspace_id));', tbl, tbl);
  end loop;
end $$;

-- PostgreSQL Full-Text Retrieval RPC (Security Invoker -> respects RLS)
create or replace function public.search_quivra_knowledge(
  target_workspace_id uuid,
  search_query text,
  max_results int default 12,
  exclude_ai_restricted boolean default false,
  filter_collection_id uuid default null
)
returns table (
  id uuid,
  title text,
  type text,
  content text,
  tags text[],
  collection_id uuid,
  status text,
  updated_at timestamptz,
  rank real
)
language sql
stable
security invoker
as $$
  select
    ki.id,
    ki.title,
    ki.type,
    ki.content,
    ki.tags,
    ki.collection_id,
    ki.status,
    ki.updated_at,
    ts_rank(ki.search_vector, websearch_to_tsquery('english', coalesce(search_query, ''))) as rank
  from public.knowledge_items ki
  left join public.collections c on c.id = ki.collection_id
  where ki.workspace_id = target_workspace_id
    and ki.owner_id = (select auth.uid())
    and ki.deleted_at is null
    and ki.status <> 'trashed'
    and (not exclude_ai_restricted or (ki.ai_restricted = false and coalesce(c.ai_excluded, false) = false))
    and (filter_collection_id is null or ki.collection_id = filter_collection_id)
    and (
      coalesce(trim(search_query), '') = ''
      or ki.search_vector @@ websearch_to_tsquery('english', search_query)
      or ki.title ilike '%' || search_query || '%'
      or exists (select 1 from unnest(ki.tags) t where t ilike '%' || search_query || '%')
    )
  order by rank desc, ki.pinned desc, ki.updated_at desc
  limit least(greatest(max_results, 1), 30);
$$;

-- Account self-deletion cleanup (purges user workspaces and profile cleanly)
create or replace function public.purge_my_workspace_data()
returns void
language plpgsql
security invoker
as $$
begin
  delete from public.workspaces where owner_id = (select auth.uid());
  delete from public.profiles where id = (select auth.uid());
end;
$$;

-- Private Storage Bucket: quivra-vault (never public)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'quivra-vault',
  'quivra-vault',
  false,
  10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
    'application/pdf'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760;

-- Storage RLS: users may only read/write inside their own "<uid>/..." folder
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'quivra_vault_select_own') then
    create policy "quivra_vault_select_own"
on storage.objects for select
using (bucket_id = 'quivra-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'quivra_vault_insert_own') then
    create policy "quivra_vault_insert_own"
on storage.objects for insert
with check (bucket_id = 'quivra-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'quivra_vault_update_own') then
    create policy "quivra_vault_update_own"
on storage.objects for update
using (bucket_id = 'quivra-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'quivra_vault_delete_own') then
    create policy "quivra_vault_delete_own"
on storage.objects for delete
using (bucket_id = 'quivra-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;

-- Enable Realtime change notifications for sync-aware entities
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.knowledge_items;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.collections;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.knowledge_links;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.flashcards;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.context_capsules;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
