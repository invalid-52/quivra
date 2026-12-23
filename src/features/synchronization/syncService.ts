import type { RealtimeChannel, User } from '@supabase/supabase-js';
import { requireSupabase, supabase } from '../../lib/supabase';
import {
  getSyncConflicts,
  getSyncQueue,
  loadWorkspaceSnapshot,
  putCapsule,
  putAttachment,
  putSavedSearch,
  putTemplate,
  putCollection,
  putFlashcard,
  putItem,
  putLink,
  putReviewLog,
  putRevision,
  savePreferences,
  setAccountSyncMeta,
} from '../../storage/db';
import { dexieDb, makeScopedKey, type SyncConflictRecord, type SyncQueueEntry } from '../../storage/dexieDb';
import type {
  Collection,
  ContextCapsule,
  Flashcard,
  ItemRevision,
  KnowledgeItem,
  KnowledgeLink,
  WorkspacePreferences,
  AttachmentRecord,
  ReviewLog,
  KnowledgeTemplate,
  SavedSearch,
} from '../../types/quivra';
import type { Json } from '../../types/database';
import { generateId, toCloudUuid } from '../../utils/ids';

export interface SyncStatusReport {
  syncedCount: number;
  conflictsDetected: number;
  errors: string[];
}

export async function ensureUserProfile(user: User): Promise<void> {
  const client = requireSupabase();
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string; display_name?: string };
  const fallbackName =
    meta.display_name ||
    meta.full_name ||
    meta.name ||
    (user.email ? user.email.split('@')[0] : 'Atlas Explorer');

  const { data: existing } = await client
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle();

  if (!existing) {
    await client.from('profiles').upsert({
      id: user.id,
      display_name: String(fallbackName).slice(0, 120),
    });
  }
}

export async function ensureUserWorkspace(userId: string): Promise<string> {
  const client = requireSupabase();
  const { data: existing, error: selErr } = await client
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (selErr) throw new Error(selErr.message);
  if (existing?.id) return existing.id;

  const { data: created, error: insErr } = await client
    .from('workspaces')
    .insert({ owner_id: userId, name: 'QUIVRA Atlas' })
    .select('id')
    .single();

  if (insErr || !created) {
    throw new Error(insErr?.message ?? 'Failed to initialize user workspace.');
  }

  await client.from('workspace_preferences').upsert({
    workspace_id: created.id,
    owner_id: userId,
    preferences: {},
    ai_preferences: {},
  });

  return created.id;
}

function withAccountLock<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(`quivra-sync:${userId}`, operation);
  }
  return operation();
}

export async function flushSyncQueue(userId: string, workspaceId: string): Promise<SyncStatusReport> {
  return withAccountLock(userId, () => flushAccountQueue(userId, workspaceId));
}

async function flushAccountQueue(userId: string, workspaceId: string): Promise<SyncStatusReport> {
  const client = requireSupabase();
  const pending = (await getSyncQueue(userId)).filter(
    (q) => q.status !== 'conflict',
  );

  let syncedCount = 0;
  let conflictsDetected = 0;
  const errors: string[] = [];

  for (const snapshot of pending) {
    // Claim the current payload. A later queued edit can replace a pending snapshot during a network request.
    const entry = await dexieDb.transaction('rw', dexieDb.syncQueue, async () => {
      const current = await dexieDb.syncQueue.get(snapshot.id);
      if (!current || current.status === 'conflict' || current.accountScope !== userId) return;
      await dexieDb.syncQueue.update(current.id, {status: 'syncing', updatedAt: Date.now()});
      return current;
    });
    if (!entry) continue;
    try {
      const result = await pushSingleMutation(client, userId, workspaceId, entry);
      if (result === 'conflict') {
        conflictsDetected++;
      } else {
        await dexieDb.syncQueue.delete(entry.id);
        syncedCount++;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sync mutation failed';
      errors.push(`${entry.entityType}: ${message}`);
      await dexieDb.syncQueue.update(entry.id, {
        status: 'error',
        errorMessage: message,
        attempts: entry.attempts + 1,
        updatedAt: Date.now(),
      });
    }
  }

  return { syncedCount, conflictsDetected, errors };
}

async function pushSingleMutation(
  client: ReturnType<typeof requireSupabase>,
  userId: string,
  workspaceId: string,
  entry: SyncQueueEntry,
): Promise<'ok' | 'conflict'> {
  const cloudId = toCloudUuid(entry.entityId);

  // Record idempotency operation
  await client.from('sync_operations').upsert(
    {
      workspace_id: workspaceId,
      owner_id: userId,
      entity_type: entry.entityType,
      entity_id: cloudId,
      operation: entry.operation,
      client_mutation_id: entry.clientMutationId,
      base_version: entry.baseVersion,
      applied_version: entry.baseVersion + 1,
    },
    { onConflict: 'workspace_id,client_mutation_id' },
  );

  if (entry.entityType === 'item') {
    if (entry.operation === 'delete') {
      const { error } = await client
        .from('knowledge_items')
        .update({ deleted_at: new Date().toISOString(), version: entry.baseVersion + 1 })
        .eq('id', cloudId)
        .eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return 'ok';
    }

    const item = entry.payload as KnowledgeItem;
    const { data: remote } = await client
      .from('knowledge_items')
      .select('id, version, title, content, tags, status, priority, updated_at')
      .eq('id', cloudId)
      .eq('workspace_id', workspaceId)
      .maybeSingle().throwOnError();

    if (remote && remote.version > (entry.baseVersion ?? 1)) {
      const conflict: SyncConflictRecord = {
        id: generateId(),
        accountScope: userId,
        entityType: 'item',
        entityId: item.id,
        title: item.title,
        localSnapshot: item,
        remoteSnapshot: remote,
        localVersion: entry.baseVersion,
        remoteVersion: remote.version,
        detectedAt: Date.now(),
      };
      await dexieDb.syncConflicts.put(conflict);
      await dexieDb.syncQueue.update(entry.id, { status: 'conflict', updatedAt: Date.now() });
      return 'conflict';
    }

    const nextVersion = (remote?.version ?? entry.baseVersion ?? 0) + 1;
    const record = {
      id: cloudId,
      workspace_id: workspaceId,
      owner_id: userId,
      collection_id: item.collectionId ? toCloudUuid(item.collectionId) : null,
      type: item.type,
      title: item.title,
      content: item.content,
      url: item.url ?? null,
      unsafe_url_notice: item.unsafeUrlNotice ?? null,
      language: item.language ?? null,
      tags: item.tags,
      status: item.status,
      priority: item.priority,
      category: item.category ?? null,
      source: item.source ?? null,
      review_date: item.reviewDate ?? null,
      event_date: item.eventDate ?? null,
      pinned: item.pinned,
      ai_restricted: Boolean(item.aiRestricted),
      checklist: (item.checklist ?? null) as unknown as Json,
      incubator: (item.incubator ?? null) as unknown as Json,
      custom_props: (item.customProps ?? null) as unknown as Json,
      attachment_ids: (item.attachmentIds ?? []).map(toCloudUuid),
      legacy_id: item.legacyId ?? null,
      version: nextVersion,
      created_at: new Date(item.createdAt).toISOString(),
      updated_at: new Date(item.updatedAt).toISOString(),
      accessed_at: new Date(item.accessedAt).toISOString(),
      completed_at: item.completedAt ? new Date(item.completedAt).toISOString() : null,
      trashed_at: item.trashedAt ? new Date(item.trashedAt).toISOString() : null,
      deleted_at: item.deletedAt ? new Date(item.deletedAt).toISOString() : null,
    };
    if (remote) {
      const {data} = await client.from('knowledge_items').update(record)
        .eq('workspace_id', workspaceId).eq('id', cloudId).eq('version', remote.version)
        .select('id').maybeSingle().throwOnError();
      if (!data) throw new Error('The remote note changed during sync. Retry to review the conflict.');
    } else {
      await client.from('knowledge_items').insert(record).throwOnError();
    }
    await dexieDb.transaction('rw', dexieDb.items, dexieDb.syncQueue, async () => {
      const key = makeScopedKey(userId, item.id);
      await dexieDb.items.update(key, {'data.version': nextVersion});
      await dexieDb.syncQueue.where('accountScope').equals(userId)
        .filter(q => q.entityType === 'item' && q.entityId === item.id && q.status === 'pending' && q.baseVersion === entry.baseVersion)
        .modify({baseVersion:nextVersion});
    });
    return 'ok';
  }

  if (entry.entityType === 'collection') {
    if (entry.operation === 'delete') {
      const { error } = await client
        .from('collections')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', cloudId)
        .eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return 'ok';
    }
    const col = entry.payload as Collection;
    const { error } = await client.from('collections').upsert({
      id: cloudId,
      workspace_id: workspaceId,
      owner_id: userId,
      parent_id: col.parentId ? toCloudUuid(col.parentId) : null,
      name: col.name,
      description: col.description,
      icon: col.icon,
      color: col.color,
      workflow: col.workflow ?? null,
      ai_excluded: Boolean(col.aiExcluded),
      version: (col.version ?? 0) + 1,
    });
    if (error) throw new Error(error.message);
    return 'ok';
  }

  if (entry.entityType === 'link') {
    if (entry.operation === 'delete') {
      const { error } = await client
        .from('knowledge_links')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', cloudId)
        .eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return 'ok';
    }
    const lnk = entry.payload as KnowledgeLink;
    const { error } = await client.from('knowledge_links').upsert({
      id: cloudId,
      workspace_id: workspaceId,
      owner_id: userId,
      source_id: toCloudUuid(lnk.sourceId),
      target_id: toCloudUuid(lnk.targetId),
      relation_type: lnk.relationType,
      note: lnk.note ?? null,
    });
    if (error) throw new Error(error.message);
    return 'ok';
  }

  if (entry.entityType === 'revision') {
    const rev = entry.payload as ItemRevision;
    const { error } = await client.from('item_revisions').upsert({
      id: cloudId,
      workspace_id: workspaceId,
      owner_id: userId,
      item_id: toCloudUuid(rev.itemId),
      title: rev.title,
      content: rev.content,
      summary: rev.summary,
    });
    if (error) throw new Error(error.message);
    return 'ok';
  }

  if (entry.entityType === 'capsule') {
    if (entry.operation === 'delete') {
      const { error } = await client
        .from('context_capsules')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', cloudId)
        .eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return 'ok';
    }
    const cap = entry.payload as ContextCapsule;
    const { error } = await client.from('context_capsules').upsert({
      id: cloudId,
      workspace_id: workspaceId,
      owner_id: userId,
      name: cap.name,
      description: cap.description,
      icon: cap.icon,
      color: cap.color,
      item_ids: cap.itemIds.map(toCloudUuid),
    });
    if (error) throw new Error(error.message);
    return 'ok';
  }

  if (entry.entityType === 'flashcard') {
    if (entry.operation === 'delete') {
      const { error } = await client
        .from('flashcards')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', cloudId)
        .eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return 'ok';
    }
    const fc = entry.payload as Flashcard;
    const { error } = await client.from('flashcards').upsert({
      id: cloudId,
      workspace_id: workspaceId,
      owner_id: userId,
      item_id: fc.itemId ? toCloudUuid(fc.itemId) : null,
      front: fc.front,
      back: fc.back,
      deck: fc.deck,
      interval_days: fc.intervalDays,
      ease: fc.ease,
      repetitions: fc.repetitions,
      due_at: new Date(fc.dueAt).toISOString(),
      last_reviewed_at: fc.lastReviewedAt ? new Date(fc.lastReviewedAt).toISOString() : null,
    });
    if (error) throw new Error(error.message);
    return 'ok';
  }

  if (entry.entityType === 'preferences') {
    const prefs = entry.payload as WorkspacePreferences;
    const { error } = await client.from('workspace_preferences').upsert({
      workspace_id: workspaceId,
      owner_id: userId,
      preferences: prefs as unknown as NonNullable<Json>,
      ai_preferences: prefs.ai as unknown as NonNullable<Json>,
    });
    if (error) throw new Error(error.message);
    return 'ok';
  }

  const scope = {id:cloudId, workspace_id:workspaceId, owner_id:userId};
  const deleted_at = entry.operation === 'delete' ? new Date().toISOString() : null;
  if (entry.entityType === 'reviewLog') {
    const log = entry.payload as ReviewLog;
    await client.from('review_logs').upsert({...scope, card_id:toCloudUuid(log.cardId), rating:log.rating,
      previous_interval:log.previousInterval, new_interval:log.newInterval, reviewed_at:new Date(log.reviewedAt).toISOString()}).throwOnError();
    return 'ok';
  }
  if (entry.entityType === 'savedSearch') {
    const saved = entry.payload as SavedSearch;
    if (deleted_at) await client.from('saved_searches').update({deleted_at}).eq('workspace_id',workspaceId).eq('id',cloudId).throwOnError();
    else await client.from('saved_searches').upsert({...scope, name:saved.name, query:saved.query, deleted_at}).throwOnError();
    return 'ok';
  }
  if (entry.entityType === 'template') {
    const template = entry.payload as KnowledgeTemplate;
    if (deleted_at) await client.from('custom_templates').update({deleted_at}).eq('workspace_id',workspaceId).eq('id',cloudId).throwOnError();
    else await client.from('custom_templates').upsert({...scope, name:template.name, description:template.description,
      workflow:template.workflow, item_type:template.type, title_prefix:template.titlePrefix, content:template.content,
      tags:template.tags, category:template.category, deleted_at}).throwOnError();
    return 'ok';
  }
  if (entry.entityType === 'attachment') {
    const file = entry.payload as AttachmentRecord;
    if (deleted_at) await client.from('attachments').update({deleted_at}).eq('workspace_id',workspaceId).eq('id',cloudId).throwOnError();
    else if (file.storagePath) await client.from('attachments').upsert({...scope, item_id:file.itemId ? toCloudUuid(file.itemId) : null,
      name:file.name, mime_type:file.mimeType, size_bytes:file.size, storage_path:file.storagePath,
      extracted_text:file.extractedText, ai_approved:!!file.aiApproved, deleted_at}).throwOnError();
    else throw new Error('This file is saved on this device. Upload it to the vault to sync it.');
    return 'ok';
  }
  throw new Error(`Cloud synchronization for ${entry.entityType} is pending. The local copy is preserved.`);
}

async function readPages<T>(page: (start: number, end: number) => PromiseLike<{data:T[] | null; error:{message:string} | null}>): Promise<T[]> {
  const rows: T[] = [];
  const size = 250;
  for (let offset = 0; ; offset += size) {
    const {data, error} = await page(offset, offset + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

export async function pullWorkspaceFromCloud(userId: string, workspaceId: string): Promise<{ pulledItems: number }> {
  return withAccountLock(userId, () => pullAccountSnapshot(userId, workspaceId));
}

async function pullAccountSnapshot(userId: string, workspaceId: string): Promise<{ pulledItems: number }> {
  const client = requireSupabase();
  const [remoteItems, remoteCols, remoteLinks, remoteCaps, remoteCards, revisions, searches, templates, reviews, files, {data:remotePrefs}] = await Promise.all([
    readPages((a,b) => client.from('knowledge_items').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('collections').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('knowledge_links').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('context_capsules').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('flashcards').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('item_revisions').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('saved_searches').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('custom_templates').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('review_logs').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    readPages((a,b) => client.from('attachments').select('*').eq('workspace_id', workspaceId).order('id').range(a,b)),
    client.from('workspace_preferences').select('*').eq('workspace_id', workspaceId).maybeSingle().throwOnError(),
  ]);
  return dexieDb.transaction('rw', dexieDb.tables, async () => {
    // Check the queue after fetching, in the same transaction as applying the cloud snapshot.
    const pendingIds = new Set((await getSyncQueue(userId)).map(q => toCloudUuid(q.entityId)));
    const local = {skipQueue:true, scope:userId};
    for (const r of revisions) if (!pendingIds.has(r.id)) {
      await putRevision({id:r.id, itemId:r.item_id, title:r.title, content:r.content, summary:r.summary, createdAt:Date.parse(r.created_at)},local);
    }
    for (const r of reviews) if (!pendingIds.has(r.id)) {
      await putReviewLog({id:r.id, cardId:r.card_id, rating:r.rating as ReviewLog['rating'], previousInterval:r.previous_interval,
        newInterval:r.new_interval, reviewedAt:Date.parse(r.reviewed_at)},local);
    }
    for (const r of searches) if (!pendingIds.has(r.id)) {
      if (r.deleted_at) await dexieDb.savedSearches.delete(makeScopedKey(userId,r.id));
      else await putSavedSearch({id:r.id,name:r.name,query:r.query,createdAt:Date.parse(r.created_at)},local);
    }
    for (const r of templates) if (!pendingIds.has(r.id)) {
      if (r.deleted_at) await dexieDb.templates.delete(makeScopedKey(userId,r.id));
      else await putTemplate({id:r.id,name:r.name,description:r.description,workflow:r.workflow as KnowledgeTemplate['workflow'],
        type:r.item_type,titlePrefix:r.title_prefix,content:r.content,tags:r.tags,category:r.category ?? undefined},local);
    }
    for (const r of files) if (!pendingIds.has(r.id)) {
      const key = makeScopedKey(userId,r.id);
      if (r.deleted_at) await dexieDb.attachments.delete(key);
      else {
        const existing = await dexieDb.attachments.get(key);
        await putAttachment({id:r.id,itemId:r.item_id ?? undefined,name:r.name,mimeType:r.mime_type,size:r.size_bytes,
          dataUrl:existing?.data.dataUrl ?? '',storagePath:r.storage_path,extractedText:r.extracted_text ?? undefined,
          aiApproved:r.ai_approved,createdAt:Date.parse(r.created_at)},local);
      }
    }

    for (const col of remoteCols ?? []) {
      if (pendingIds.has(col.id)) continue;
      if (col.deleted_at) {
        await dexieDb.collections.delete(makeScopedKey(userId, col.id));
      } else {
        await putCollection(
          {
            id: col.id,
            name: col.name,
            description: col.description,
            icon: col.icon,
            color: col.color,
            workflow: col.workflow ?? undefined,
            parentId: col.parent_id ?? undefined,
            aiExcluded: col.ai_excluded,
            version: col.version,
            createdAt: Date.parse(col.created_at),
            updatedAt: Date.parse(col.updated_at),
          },
          { skipQueue: true, scope: userId },
        );
      }
    }

    let pulledItems = 0;
    for (const row of remoteItems ?? []) {
      if (pendingIds.has(row.id)) continue;
      const key = makeScopedKey(userId, row.id);
      const cached = await dexieDb.items.get(key);
      if ((cached?.data.version ?? 0) > row.version) continue;
      if (row.deleted_at) {
        await dexieDb.items.delete(key);
        continue;
      }
      await putItem(
        {
          id: row.id,
          type: row.type,
          title: row.title,
          content: row.content,
          url: row.url ?? undefined,
          unsafeUrlNotice: row.unsafe_url_notice ?? undefined,
          language: row.language ?? undefined,
          tags: row.tags ?? [],
          collectionId: row.collection_id ?? undefined,
          status: row.status as KnowledgeItem['status'],
          priority: row.priority as KnowledgeItem['priority'],
          category: row.category ?? undefined,
          source: row.source ?? undefined,
          reviewDate: row.review_date ?? undefined,
          eventDate: row.event_date ?? undefined,
          pinned: row.pinned,
          aiRestricted: row.ai_restricted,
          version: row.version,
          checklist: (row.checklist as unknown as KnowledgeItem['checklist']) ?? undefined,
          incubator: (row.incubator as unknown as KnowledgeItem['incubator']) ?? undefined,
          customProps: (row.custom_props as unknown as KnowledgeItem['customProps']) ?? undefined,
          attachmentIds: row.attachment_ids ?? [],
          legacyId: row.legacy_id ?? undefined,
          createdAt: Date.parse(row.created_at),
          updatedAt: Date.parse(row.updated_at),
          accessedAt: Date.parse(row.accessed_at),
          completedAt: row.completed_at ? Date.parse(row.completed_at) : undefined,
          trashedAt: row.trashed_at ? Date.parse(row.trashed_at) : undefined,
        },
        { skipQueue: true, scope: userId },
      );
      pulledItems++;
    }

    for (const lnk of remoteLinks ?? []) {
      if (pendingIds.has(lnk.id)) continue;
      if (lnk.deleted_at) {
        await dexieDb.links.delete(makeScopedKey(userId, lnk.id));
      } else {
        await putLink(
          {
            id: lnk.id,
            sourceId: lnk.source_id,
            targetId: lnk.target_id,
            relationType: lnk.relation_type as KnowledgeLink['relationType'],
            note: lnk.note ?? undefined,
            createdAt: Date.parse(lnk.created_at),
          },
          { skipQueue: true, scope: userId },
        );
      }
    }

    for (const cap of remoteCaps ?? []) {
      if (pendingIds.has(cap.id)) continue;
      if (cap.deleted_at) {
        await dexieDb.capsules.delete(makeScopedKey(userId, cap.id));
      } else {
        await putCapsule(
          {
            id: cap.id,
            name: cap.name,
            description: cap.description,
            icon: cap.icon,
            color: cap.color,
            itemIds: cap.item_ids ?? [],
            createdAt: Date.parse(cap.created_at),
            updatedAt: Date.parse(cap.updated_at),
          },
          { skipQueue: true, scope: userId },
        );
      }
    }

    for (const card of remoteCards ?? []) {
      if (pendingIds.has(card.id)) continue;
      if (card.deleted_at) {
        await dexieDb.flashcards.delete(makeScopedKey(userId, card.id));
      } else {
        await putFlashcard(
          {
            id: card.id,
            itemId: card.item_id ?? undefined,
            front: card.front,
            back: card.back,
            deck: card.deck,
            intervalDays: card.interval_days,
            ease: Number(card.ease),
            repetitions: card.repetitions,
            dueAt: Date.parse(card.due_at),
            lastReviewedAt: card.last_reviewed_at ? Date.parse(card.last_reviewed_at) : undefined,
            createdAt: Date.parse(card.created_at),
          },
          { skipQueue: true, scope: userId },
        );
      }
    }

    if (!pendingIds.has(toCloudUuid(userId)) && remotePrefs && typeof remotePrefs.preferences === 'object' && remotePrefs.preferences && Object.keys(remotePrefs.preferences).length > 0) {
      const merged = remotePrefs.preferences as unknown as WorkspacePreferences;
      await savePreferences(merged, { skipQueue: true, scope: userId });
    }

    if (pendingIds.size === 0) {
      await setAccountSyncMeta({accountScope:userId, workspaceId, lastSyncedAt:Date.now()});
    }

    return { pulledItems };
  });
}

export async function resolveConflictChoice(
  userId: string,
  workspaceId: string,
  conflictId: string,
  choice: 'keep-local' | 'keep-remote' | 'keep-both',
): Promise<void> {
  const conflicts = await getSyncConflicts(userId);
  const conflict = conflicts.find((c) => c.id === conflictId);
  if (!conflict) return;

  const client = requireSupabase();
  const localItem = conflict.localSnapshot as KnowledgeItem;
  const remoteRow = conflict.remoteSnapshot as { version: number };

  if (choice === 'keep-local') {
    const bumped: KnowledgeItem = {
      ...localItem,
      version: remoteRow.version,
      updatedAt: Date.now(),
    };
    await putItem(bumped, { skipQueue: true, scope: userId });
    await dexieDb.syncQueue
      .where('accountScope')
      .equals(userId)
      .filter((q) => q.entityId === conflict.entityId)
      .delete();
    await putItem(bumped, { skipQueue: false, scope: userId });
    await flushSyncQueue(userId, workspaceId);
  } else if (choice === 'keep-remote') {
    await dexieDb.syncQueue
      .where('accountScope')
      .equals(userId)
      .filter((q) => q.entityId === conflict.entityId)
      .delete();
    await pullWorkspaceFromCloud(userId, workspaceId);
  } else {
    // Keep both: duplicate local version as a brand-new item and accept remote for original
    const copy: KnowledgeItem = {
      ...localItem,
      id: generateId(),
      title: `${localItem.title} (Local Conflict Copy)`,
      version: 1,
      updatedAt: Date.now(),
    };
    await putItem(copy, { skipQueue: false, scope: userId });
    await dexieDb.syncQueue
      .where('accountScope')
      .equals(userId)
      .filter((q) => q.entityId === conflict.entityId)
      .delete();
    await pullWorkspaceFromCloud(userId, workspaceId);
    await flushSyncQueue(userId, workspaceId);
  }

  await dexieDb.syncConflicts.delete(conflictId);
  void client;
}

// The guest copy stays intact. Scope new IDs to the account so imports on a shared
// device cannot collide across owners. Respect earlier imports as well.
export function guestCopyId(userId: string, id: string): string {
  return toCloudUuid('guest-copy/' + userId + '/' + id);
}

export async function migrateGuestDataToAccount(userId: string): Promise<number> {
  if (!userId || userId === 'guest') throw new Error('Sign in to import your guest workspace.');
  const guest = await loadWorkspaceSnapshot('guest');
  return dexieDb.transaction('rw', dexieDb.tables, async () => {
    const current = await loadWorkspaceSnapshot(userId);
    const opts = {scope:userId};
    function index(rows: {id:string}[]) {
      const present = new Set(rows.map(row=>row.id));
      const ref = (id: string) => present.has(id) ? id : present.has(toCloudUuid(id)) ? toCloudUuid(id) : guestCopyId(userId,id);
      return { ref, fresh:(id:string)=>!present.has(ref(id)) };
    }
    const folders = index(current.collections);
    const notes = index(current.items);
    const links = index(current.links);
    const files = index(current.attachments);
    const revisions = index(current.revisions);
    const cards = index(current.flashcards);
    const reviews = index(current.reviewLogs);
    const capsules = index(current.capsules);
    const searches = index(current.savedSearches);
    const templates = index(current.templates);
    const itemId = (id?:string) => id ? notes.ref(id) : undefined;
    let count=0;
    for (const col of guest.collections) if (folders.fresh(col.id)) {
      await putCollection({...col, id:folders.ref(col.id), parentId:col.parentId && folders.ref(col.parentId)},opts);
    }
    for (const item of guest.items) if (notes.fresh(item.id)) {
      const promoted = item.incubator?.promotedCollectionId;
      await putItem({...item, id:notes.ref(item.id),
        collectionId:item.collectionId && folders.ref(item.collectionId),
        attachmentIds:item.attachmentIds.map(files.ref),
        incubator:promoted && item.incubator ? {...item.incubator, promotedCollectionId:folders.ref(promoted)} : item.incubator,
      },opts);
      count++;
    }
    for (const link of guest.links) if (links.fresh(link.id)) {
      await putLink({...link,id:links.ref(link.id),sourceId:notes.ref(link.sourceId),targetId:notes.ref(link.targetId)},opts);
    }
    for (const rev of guest.revisions) if (revisions.fresh(rev.id)) {
      await putRevision({...rev,id:revisions.ref(rev.id),itemId:notes.ref(rev.itemId)},opts);
    }
    for (const file of guest.attachments) if (files.fresh(file.id) && file.dataUrl) {
      await putAttachment({...file,id:files.ref(file.id),itemId:itemId(file.itemId),storagePath:undefined,aiApproved:false},
        {...opts,skipQueue:true});
    }
    for (const card of guest.flashcards) if (cards.fresh(card.id)) {
      await putFlashcard({...card,id:cards.ref(card.id),itemId:itemId(card.itemId)},opts);
    }
    for (const review of guest.reviewLogs) if (reviews.fresh(review.id)) {
      await putReviewLog({...review,id:reviews.ref(review.id),cardId:cards.ref(review.cardId)},opts);
    }
    for (const capsule of guest.capsules) if (capsules.fresh(capsule.id)) {
      await putCapsule({...capsule,id:capsules.ref(capsule.id),itemIds:capsule.itemIds.map(notes.ref)},opts);
    }
    for (const search of guest.savedSearches) if (searches.fresh(search.id)) {
      await putSavedSearch({...search,id:searches.ref(search.id)},opts);
    }
    for (const template of guest.templates) if (!template.isBuiltIn && templates.fresh(template.id)) {
      await putTemplate({...template,id:templates.ref(template.id)},opts);
    }
    return count;
  });
}

export function subscribeWorkspaceRealtime(
  workspaceId: string,
  onRemoteChange: () => void,
): RealtimeChannel | null {
  if (!supabase) return null;
  const channel = supabase
    .channel(`quivra-ws-${workspaceId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'knowledge_items', filter: `workspace_id=eq.${workspaceId}` },
      onRemoteChange,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'collections', filter: `workspace_id=eq.${workspaceId}` },
      onRemoteChange,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'knowledge_links', filter: `workspace_id=eq.${workspaceId}` },
      onRemoteChange,
    )
    .subscribe();

  return channel;
}
