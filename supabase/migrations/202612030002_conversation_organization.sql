alter table public.ai_conversations
  add column pinned boolean not null default false,
  add column archived boolean not null default false;
create index ai_conversation_navigation on public.ai_conversations(workspace_id,pinned desc,updated_at desc)
  where deleted_at is null;
