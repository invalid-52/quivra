-- Keep references inside their workspace, including writes made directly via PostgREST.
alter table public.knowledge_items add unique (workspace_id, id);
alter table public.collections add unique (workspace_id, id);
alter table public.flashcards add unique (workspace_id, id);
alter table public.ai_conversations add unique (workspace_id, id);
alter table public.knowledge_items add foreign key (workspace_id, collection_id) references public.collections(workspace_id, id);
alter table public.collections add foreign key (workspace_id, parent_id) references public.collections(workspace_id, id);
alter table public.knowledge_links add foreign key (workspace_id, source_id) references public.knowledge_items(workspace_id, id);
alter table public.knowledge_links add foreign key (workspace_id, target_id) references public.knowledge_items(workspace_id, id);
alter table public.item_revisions add foreign key (workspace_id, item_id) references public.knowledge_items(workspace_id, id);
alter table public.attachments add foreign key (workspace_id, item_id) references public.knowledge_items(workspace_id, id);
alter table public.activity_events add foreign key (workspace_id, item_id) references public.knowledge_items(workspace_id, id);
alter table public.flashcards add foreign key (workspace_id, item_id) references public.knowledge_items(workspace_id, id);
alter table public.review_logs add foreign key (workspace_id, card_id) references public.flashcards(workspace_id, id);
alter table public.ai_messages add foreign key (workspace_id, conversation_id) references public.ai_conversations(workspace_id, id);

create schema if not exists quivra_private;
revoke all on schema quivra_private from public, anon, authenticated;
create table quivra_private.ai_quota (
  scope text primary key,
  window_start timestamptz not null,
  requests integer not null
);

create function public.reserve_ai_request() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  minute_start timestamptz := date_trunc('minute', now());
  day_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
begin
  if caller is null then return false; end if;
  perform pg_advisory_xact_lock(721944003);
  if exists (select 1 from quivra_private.ai_quota where
    (scope = 'app-day' and window_start = day_start and requests >= 500) or
    (scope = 'app-minute' and window_start = minute_start and requests >= 20) or
    (scope = caller::text and window_start = minute_start and requests >= 5)) then
    return false;
  end if;
  insert into quivra_private.ai_quota as quota values
    ('app-day',day_start,1), ('app-minute',minute_start,1), (caller::text,minute_start,1)
    on conflict(scope) do update set window_start = excluded.window_start,
    requests = case when quota.window_start = excluded.window_start then quota.requests + 1 else 1 end;
  return true;
end;
$$;
revoke all on function public.reserve_ai_request() from public, anon;
grant execute on function public.reserve_ai_request() to authenticated;
