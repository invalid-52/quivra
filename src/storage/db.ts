import { openDB } from 'idb';
import type {
  AttachmentRecord,
  Collection,
  ContextCapsule,
  Flashcard,
  ItemRevision,
  KnowledgeItem,
  KnowledgeLink,
  KnowledgeTemplate,
  ReviewLog,
  SavedSearch,
  WorkspacePreferences,
} from '../types/quivra';
import { BUILTIN_TEMPLATES, DEFAULT_PREFERENCES } from '../utils/defaults';
import { generateId } from '../utils/ids';
import {
  dexieDb,
  makeScopedKey,
  type AccountSyncMeta,
  type SyncConflictRecord,
  type SyncEntityType,
  type SyncQueueEntry,
} from './dexieDb';

export const LEGACY_IDB_NAME = 'quivra-atlas-db';

let activeScope = 'guest';
let legacyIdbMigrated = false;

export function getActiveAccountScope(): string {
  return activeScope;
}

export function setActiveAccountScope(scope: string): void {
  activeScope = scope || 'guest';
}

export function resetDbConnectionForTest(): void {
  activeScope = 'guest';
  legacyIdbMigrated = true;
}

export interface WorkspaceSnapshot {
  items: KnowledgeItem[];
  collections: Collection[];
  links: KnowledgeLink[];
  revisions: ItemRevision[];
  attachments: AttachmentRecord[];
  flashcards: Flashcard[];
  reviewLogs: ReviewLog[];
  capsules: ContextCapsule[];
  savedSearches: SavedSearch[];
  templates: KnowledgeTemplate[];
  preferences: WorkspacePreferences;
}

function mergePreferences(saved?: Partial<WorkspacePreferences>): WorkspacePreferences {
  if (!saved) return { ...DEFAULT_PREFERENCES };
  return {
    ...DEFAULT_PREFERENCES,
    ...saved,
    terminology: { ...DEFAULT_PREFERENCES.terminology, ...(saved.terminology ?? {}), assistant:saved.terminology?.assistant || saved.ai?.assistantName || DEFAULT_PREFERENCES.terminology.assistant },
    categoryColors: { ...DEFAULT_PREFERENCES.categoryColors, ...(saved.categoryColors ?? {}) },
    ai: { ...DEFAULT_PREFERENCES.ai, ...(saved.ai ?? {}), assistantName:saved.terminology?.assistant || saved.ai?.assistantName || DEFAULT_PREFERENCES.ai.assistantName },
    dashboardWidgets: saved.dashboardWidgets?.length ? saved.dashboardWidgets : DEFAULT_PREFERENCES.dashboardWidgets,
    navOrder: saved.navOrder?.length ? saved.navOrder : DEFAULT_PREFERENCES.navOrder,
  };
}

/**
 * One-time non-destructive import from earlier idb (`quivra-atlas-db`) into Dexie `guest` scope.
 */
export async function importLegacyIdbIfNeeded(): Promise<void> {
  if (legacyIdbMigrated || typeof indexedDB === 'undefined') return;
  legacyIdbMigrated = true;

  try {
    const dbs = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    if (!dbs.some((d) => d.name === LEGACY_IDB_NAME)) return;

    const existingCount = await dexieDb.items.where('accountScope').equals('guest').count();
    if (existingCount > 0) return;

    const oldDb = await openDB(LEGACY_IDB_NAME, 1);
    const stores = oldDb.objectStoreNames;
    if (stores.contains('items')) {
      const oldItems = (await oldDb.getAll('items')) as KnowledgeItem[];
      if (oldItems.length) {
        await dexieDb.items.bulkPut(
          oldItems.map((i) => ({
            scopedKey: makeScopedKey('guest', i.id),
            accountScope: 'guest',
            id: i.id,
            data: i,
            updatedAt: i.updatedAt,
          })),
        );
      }
    }
    if (stores.contains('collections')) {
      const oldCols = (await oldDb.getAll('collections')) as Collection[];
      if (oldCols.length) {
        await dexieDb.collections.bulkPut(
          oldCols.map((c) => ({
            scopedKey: makeScopedKey('guest', c.id),
            accountScope: 'guest',
            id: c.id,
            data: c,
            updatedAt: c.updatedAt,
          })),
        );
      }
    }
    if (stores.contains('links')) {
      const oldLinks = (await oldDb.getAll('links')) as KnowledgeLink[];
      if (oldLinks.length) {
        await dexieDb.links.bulkPut(
          oldLinks.map((l) => ({
            scopedKey: makeScopedKey('guest', l.id),
            accountScope: 'guest',
            id: l.id,
            data: l,
            updatedAt: l.createdAt,
          })),
        );
      }
    }
    oldDb.close();
  } catch {
    // Ignore if legacy DB doesn't exist or cannot be inspected
  }
}

export async function enqueueSyncMutation(
  entityType: SyncEntityType,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload: unknown,
  baseVersion = 1,
  scope = activeScope,
): Promise<void> {
  if (scope === 'guest') return;
  const now = Date.now();
  // Coalesce pending mutations for same entity to avoid redundant queue bloat
  const existing = await dexieDb.syncQueue
    .where('[accountScope+status]')
    .equals([scope, 'pending'])
    .filter((entry) => entry.entityType === entityType && entry.entityId === entityId)
    .first();

  if (existing) {
    await dexieDb.syncQueue.update(existing.id, {
      operation,
      payload,
      updatedAt: now,
      clientMutationId: generateId(),
    });
    return;
  }

  const entry: SyncQueueEntry = {
    id: generateId(),
    accountScope: scope,
    entityType,
    entityId,
    operation,
    payload,
    clientMutationId: generateId(),
    baseVersion,
    status: 'pending',
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
  await dexieDb.syncQueue.put(entry);
}

export async function loadWorkspaceSnapshot(scope = activeScope): Promise<WorkspaceSnapshot> {
  await importLegacyIdbIfNeeded();

  const [
    itemRows,
    colRows,
    linkRows,
    revRows,
    attRows,
    fcRows,
    logRows,
    capRows,
    searchRows,
    tplRows,
    prefRow,
  ] = await Promise.all([
    dexieDb.items.where('accountScope').equals(scope).toArray(),
    dexieDb.collections.where('accountScope').equals(scope).toArray(),
    dexieDb.links.where('accountScope').equals(scope).toArray(),
    dexieDb.revisions.where('accountScope').equals(scope).toArray(),
    dexieDb.attachments.where('accountScope').equals(scope).toArray(),
    dexieDb.flashcards.where('accountScope').equals(scope).toArray(),
    dexieDb.reviewLogs.where('accountScope').equals(scope).toArray(),
    dexieDb.capsules.where('accountScope').equals(scope).toArray(),
    dexieDb.savedSearches.where('accountScope').equals(scope).toArray(),
    dexieDb.templates.where('accountScope').equals(scope).toArray(),
    dexieDb.preferences.get(scope),
  ]);

  const customMap = new Map<string, KnowledgeTemplate>();
  for (const t of BUILTIN_TEMPLATES) customMap.set(t.id, t);
  for (const row of tplRows) customMap.set(row.id, row.data);

  return {
    items: itemRows.map((r) => r.data),
    collections: colRows.map((r) => r.data),
    links: linkRows.map((r) => r.data),
    revisions: revRows.map((r) => r.data),
    attachments: attRows.map((r) => r.data),
    flashcards: fcRows.map((r) => r.data),
    reviewLogs: logRows.map((r) => r.data),
    capsules: capRows.map((r) => r.data),
    savedSearches: searchRows.map((r) => r.data),
    templates: Array.from(customMap.values()),
    preferences: mergePreferences(prefRow?.value),
  };
}

export async function savePreferences(
  preferences: WorkspacePreferences,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.transaction('rw', dexieDb.preferences, dexieDb.syncQueue, async () => {
    await dexieDb.preferences.put({ accountScope: scope, value: preferences });
    if (!options.skipQueue) {
      await enqueueSyncMutation('preferences', scope, 'upsert', preferences, 1, scope);
    }
  });
}

export async function putItem(
  item: KnowledgeItem,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.transaction('rw', dexieDb.items, dexieDb.syncQueue, async () => {
    await dexieDb.items.put({
      scopedKey: makeScopedKey(scope, item.id),
      accountScope: scope,
      id: item.id,
      data: item,
      updatedAt: item.updatedAt,
    });
    if (!options.skipQueue) {
      await enqueueSyncMutation('item', item.id, 'upsert', item, item.version ?? 1, scope);
    }
  });
}

export async function bulkPutItems(
  items: KnowledgeItem[],
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.transaction('rw', dexieDb.items, dexieDb.syncQueue, async () => {
    await dexieDb.items.bulkPut(
      items.map((item) => ({
        scopedKey: makeScopedKey(scope, item.id),
        accountScope: scope,
        id: item.id,
        data: item,
        updatedAt: item.updatedAt,
      })),
    );
    if (!options.skipQueue && scope !== 'guest') {
      for (const item of items) {
        await enqueueSyncMutation('item', item.id, 'upsert', item, item.version ?? 1, scope);
      }
    }
  });
}

export async function deleteItemPermanent(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.items.delete(makeScopedKey(scope, id));

  const revs = await dexieDb.revisions
    .where('accountScope')
    .equals(scope)
    .filter((r) => r.data.itemId === id)
    .primaryKeys();
  await dexieDb.revisions.bulkDelete(revs);

  const lnks = await dexieDb.links
    .where('accountScope')
    .equals(scope)
    .filter((l) => l.data.sourceId === id || l.data.targetId === id)
    .primaryKeys();
  await dexieDb.links.bulkDelete(lnks);

  if (!options.skipQueue) {
    await enqueueSyncMutation('item', id, 'delete', { id }, 1, scope);
  }
}

export async function putCollection(
  collection: Collection,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.collections.put({
    scopedKey: makeScopedKey(scope, collection.id),
    accountScope: scope,
    id: collection.id,
    data: collection,
    updatedAt: collection.updatedAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('collection', collection.id, 'upsert', collection, collection.version ?? 1, scope);
  }
}

export async function deleteCollectionRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.collections.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('collection', id, 'delete', { id }, 1, scope);
  }
}

export async function putLink(
  link: KnowledgeLink,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.links.put({
    scopedKey: makeScopedKey(scope, link.id),
    accountScope: scope,
    id: link.id,
    data: link,
    updatedAt: link.createdAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('link', link.id, 'upsert', link, 1, scope);
  }
}

export async function deleteLinkRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.links.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('link', id, 'delete', { id }, 1, scope);
  }
}

export async function putRevision(
  revision: ItemRevision,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.revisions.put({
    scopedKey: makeScopedKey(scope, revision.id),
    accountScope: scope,
    id: revision.id,
    data: revision,
    updatedAt: revision.createdAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('revision', revision.id, 'upsert', revision, 1, scope);
  }
}

export async function putAttachment(
  attachment: AttachmentRecord,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.attachments.put({
    scopedKey: makeScopedKey(scope, attachment.id),
    accountScope: scope,
    id: attachment.id,
    data: attachment,
    updatedAt: attachment.createdAt,
  });
  if (attachment.storagePath && !options.skipQueue) {
    await enqueueSyncMutation('attachment', attachment.id, 'upsert', {...attachment,dataUrl:''}, 1, scope);
  }
}

export async function deleteAttachmentRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.attachments.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('attachment', id, 'delete', { id }, 1, scope);
  }
}

export async function putFlashcard(
  card: Flashcard,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.flashcards.put({
    scopedKey: makeScopedKey(scope, card.id),
    accountScope: scope,
    id: card.id,
    data: card,
    updatedAt: card.createdAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('flashcard', card.id, 'upsert', card, 1, scope);
  }
}

export async function deleteFlashcardRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.flashcards.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('flashcard', id, 'delete', { id }, 1, scope);
  }
}

export async function putReviewLog(
  log: ReviewLog,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.reviewLogs.put({
    scopedKey: makeScopedKey(scope, log.id),
    accountScope: scope,
    id: log.id,
    data: log,
    updatedAt: log.reviewedAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('reviewLog', log.id, 'upsert', log, 1, scope);
  }
}

export async function putCapsule(
  capsule: ContextCapsule,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.capsules.put({
    scopedKey: makeScopedKey(scope, capsule.id),
    accountScope: scope,
    id: capsule.id,
    data: capsule,
    updatedAt: capsule.updatedAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('capsule', capsule.id, 'upsert', capsule, 1, scope);
  }
}

export async function deleteCapsuleRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.capsules.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('capsule', id, 'delete', { id }, 1, scope);
  }
}

export async function putSavedSearch(
  saved: SavedSearch,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.savedSearches.put({
    scopedKey: makeScopedKey(scope, saved.id),
    accountScope: scope,
    id: saved.id,
    data: saved,
    updatedAt: saved.createdAt,
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('savedSearch', saved.id, 'upsert', saved, 1, scope);
  }
}

export async function deleteSavedSearchRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.savedSearches.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('savedSearch', id, 'delete', { id }, 1, scope);
  }
}

export async function putTemplate(
  tpl: KnowledgeTemplate,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.templates.put({
    scopedKey: makeScopedKey(scope, tpl.id),
    accountScope: scope,
    id: tpl.id,
    data: tpl,
    updatedAt: Date.now(),
  });
  if (!options.skipQueue) {
    await enqueueSyncMutation('template', tpl.id, 'upsert', tpl, 1, scope);
  }
}

export async function deleteTemplateRecord(
  id: string,
  options: { skipQueue?: boolean; scope?: string } = {},
): Promise<void> {
  const scope = options.scope ?? activeScope;
  await dexieDb.templates.delete(makeScopedKey(scope, id));
  if (!options.skipQueue) {
    await enqueueSyncMutation('template', id, 'delete', { id }, 1, scope);
  }
}

export async function getSyncQueue(scope = activeScope): Promise<SyncQueueEntry[]> {
  return dexieDb.syncQueue.where('accountScope').equals(scope).sortBy('createdAt');
}

export async function getSyncConflicts(scope = activeScope): Promise<SyncConflictRecord[]> {
  return dexieDb.syncConflicts.where('accountScope').equals(scope).toArray();
}

export async function getAccountSyncMeta(scope = activeScope): Promise<AccountSyncMeta | undefined> {
  return dexieDb.syncMeta.get(scope);
}

export async function setAccountSyncMeta(meta: AccountSyncMeta): Promise<void> {
  await dexieDb.syncMeta.put(meta);
}

export async function estimateStorageUsage(): Promise<{ usageBytes: number; quotaBytes: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage ?? 0,
        quotaBytes: est.quota ?? 0,
      };
    } catch {
      return { usageBytes: 0, quotaBytes: 0 };
    }
  }
  return { usageBytes: 0, quotaBytes: 0 };
}
