-- QUIVRA — The Cognitive Atlas
-- Migration 0001: Core Schema, Constraints, Indexes, FTS & Triggers

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Atlas Explorer',
  avatar_path text,
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- 2. Workspaces
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'QUIVRA Atlas',
  schema_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.workspaces enable row level security;

create index if not exists idx_workspaces_owner on public.workspaces(owner_id);

-- 3. Workspace & AI Preferences
create table if not exists public.workspace_preferences (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  ai_preferences jsonb not null default '{}'::jsonb,
  version int not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.workspace_preferences enable row level security;

-- 4. Collections
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.collections(id) on delete set null,
  name text not null check (char_length(name) between 1 and 160),
  description text not null default '',
  icon text not null default 'compass',
  color text not null default '#69E6CF',
  workflow text,
  ai_excluded boolean not null default false,
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.collections enable row level security;

create index if not exists idx_collections_workspace on public.collections(workspace_id, deleted_at);

-- 5. Knowledge Items (Notes, Ideas, Links, Snippets, Tasks, References, Journals, Quotes, Questions, Documents, Custom)
create table if not exists public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  collection_id uuid references public.collections(id) on delete set null,
  type text not null check (char_length(type) between 1 and 64),
  title text not null check (char_length(title) <= 300),
  content text not null default '',
  url text,
  unsafe_url_notice text,
  language text,
  tags text[] not null default '{}',
  status text not null default 'inbox' check (status in ('inbox', 'active', 'archived', 'trashed')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  category text,
  source text,
  review_date date,
  event_date date,
  pinned boolean not null default false,
  ai_restricted boolean not null default false,
  checklist jsonb,
  incubator jsonb,
  custom_props jsonb,
  attachment_ids uuid[] not null default '{}',
  legacy_id text,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(category, '')), 'C')
  ) stored,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accessed_at timestamptz not null default now(),
  completed_at timestamptz,
  trashed_at timestamptz,
  deleted_at timestamptz
);
alter table public.knowledge_items enable row level security;

create index if not exists idx_items_workspace_status on public.knowledge_items(workspace_id, status, deleted_at, updated_at desc);
create index if not exists idx_items_collection on public.knowledge_items(collection_id) where deleted_at is null;
create index if not exists idx_items_tags_gin on public.knowledge_items using gin(tags);
create index if not exists idx_items_fts on public.knowledge_items using gin(search_vector);
create index if not exists idx_items_title_trgm on public.knowledge_items using gin(title gin_trgm_ops);

-- 6. Knowledge Connections
create table if not exists public.knowledge_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid not null references public.knowledge_items(id) on delete cascade,
  target_id uuid not null references public.knowledge_items(id) on delete cascade,
  relation_type text not null default 'relates-to',
  note text,
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_distinct_link_endpoints check (source_id <> target_id)
);
alter table public.knowledge_links enable row level security;

create index if not exists idx_links_workspace on public.knowledge_links(workspace_id, deleted_at);
create index if not exists idx_links_source on public.knowledge_links(source_id);
create index if not exists idx_links_target on public.knowledge_links(target_id);

-- 7. Note Revisions
create table if not exists public.item_revisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.knowledge_items(id) on delete cascade,
  title text not null,
  content text not null,
  summary text not null default 'Revision snapshot',
  version_number int not null default 1,
  created_at timestamptz not null default now()
);
alter table public.item_revisions enable row level security;

create index if not exists idx_revisions_item on public.item_revisions(item_id, created_at desc);

-- 8. Private Attachments Metadata (files stored in private Storage bucket 'quivra-vault')
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid references public.knowledge_items(id) on delete set null,
  name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 10485760),
  storage_bucket text not null default 'quivra-vault',
  storage_path text not null,
  extracted_text text,
  ai_approved boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.attachments enable row level security;

create index if not exists idx_attachments_workspace on public.attachments(workspace_id, deleted_at);

-- 9. Context Capsules
create table if not exists public.context_capsules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  icon text not null default 'layers',
  color text not null default '#A3A2FF',
  item_ids uuid[] not null default '{}',
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.context_capsules enable row level security;

-- 10. Recall Flashcards & Review Logs
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid references public.knowledge_items(id) on delete set null,
  front text not null,
  back text not null,
  deck text not null default 'General Recall',
  interval_days int not null default 1 check (interval_days >= 0),
  ease numeric(4,2) not null default 2.50,
  repetitions int not null default 0,
  due_at timestamptz not null default now(),
  last_reviewed_at timestamptz,
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.flashcards enable row level security;

create index if not exists idx_flashcards_due on public.flashcards(workspace_id, due_at) where deleted_at is null;

create table if not exists public.review_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references public.flashcards(id) on delete cascade,
  rating text not null check (rating in ('again', 'hard', 'good', 'easy')),
  previous_interval int not null,
  new_interval int not null,
  reviewed_at timestamptz not null default now()
);
alter table public.review_logs enable row level security;

-- 11. Custom Templates & Saved Searches
create table if not exists public.custom_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  workflow text not null default 'custom',
  item_type text not null default 'note',
  title_prefix text not null default '',
  content text not null default '',
  tags text[] not null default '{}',
  category text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.custom_templates enable row level security;

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  query text not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.saved_searches enable row level security;

-- 12. Activity Events
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid references public.knowledge_items(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.activity_events enable row level security;

-- 13. AI Conversations, Messages & Usage Telemetry
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  mode text not null default 'ask' check (mode in ('ask', 'research', 'connect', 'create', 'learn', 'organize', 'reflect')),
  title text not null default 'Cognitive Lens Session',
  context_item_ids uuid[] not null default '{}',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ai_conversations enable row level security;

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  model text,
  tokens_used int,
  created_at timestamptz not null default now()
);
alter table public.ai_messages enable row level security;

create index if not exists idx_ai_messages_conv on public.ai_messages(conversation_id, created_at asc);

create table if not exists public.ai_usage_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  mode text not null,
  model text not null,
  status text not null check (status in ('success', 'error', 'rate_limited', 'cancelled')),
  prompt_tokens int not null default 0,
  completion_tokens int not null default 0,
  total_tokens int not null default 0,
  error_code text,
  created_at timestamptz not null default now()
);
alter table public.ai_usage_records enable row level security;

create index if not exists idx_ai_usage_owner_time on public.ai_usage_records(owner_id, created_at desc);

-- 14. Sync Idempotency Log
create table if not exists public.sync_operations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  operation text not null check (operation in ('upsert', 'delete')),
  client_mutation_id text not null,
  base_version int,
  applied_version int,
  created_at timestamptz not null default now(),
  unique (workspace_id, client_mutation_id)
);
alter table public.sync_operations enable row level security;

-- Utility Triggers: updated_at + version bump
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger trg_workspaces_touch before update on public.workspaces for each row execute function public.touch_updated_at();
create trigger trg_prefs_touch before update on public.workspace_preferences for each row execute function public.touch_updated_at();
create trigger trg_collections_touch before update on public.collections for each row execute function public.touch_updated_at();
create trigger trg_items_touch before update on public.knowledge_items for each row execute function public.touch_updated_at();
create trigger trg_links_touch before update on public.knowledge_links for each row execute function public.touch_updated_at();
create trigger trg_capsules_touch before update on public.context_capsules for each row execute function public.touch_updated_at();
create trigger trg_flashcards_touch before update on public.flashcards for each row execute function public.touch_updated_at();
create trigger trg_templates_touch before update on public.custom_templates for each row execute function public.touch_updated_at();
create trigger trg_ai_conv_touch before update on public.ai_conversations for each row execute function public.touch_updated_at();

-- Auto-bootstrap Profile & Default Workspace for new authenticated users
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_ws_id uuid;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, 'Explorer'), '@', 1)))
  on conflict (id) do nothing;

  insert into public.workspaces (owner_id, name)
  values (new.id, 'QUIVRA Atlas')
  returning id into new_ws_id;

  insert into public.workspace_preferences (workspace_id, owner_id, preferences, ai_preferences)
  values (new_ws_id, new.id, '{}'::jsonb, '{}'::jsonb)
  on conflict (workspace_id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
