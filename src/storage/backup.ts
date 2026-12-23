import { version as appVersion } from '../../package.json';
import type {
  KnowledgeItem,
  QuivraBackupBundle,
  WorkspacePreferences,
} from '../types/quivra';
import { generateId } from '../utils/ids';
import { MAX_IMPORT_BYTES, validateExternalUrl } from '../utils/security';
import { dexieDb } from './dexieDb';
import {
  getActiveAccountScope,
  importLegacyIdbIfNeeded,
  loadWorkspaceSnapshot,
  putAttachment,
  putCapsule,
  putCollection,
  putFlashcard,
  putItem,
  putLink,
  putReviewLog,
  putRevision,
  putSavedSearch,
  putTemplate,
  savePreferences,
  type WorkspaceSnapshot,
} from './db';

export type DuplicatePolicy = 'skip' | 'keep-both' | 'overwrite';

export interface ImportPreviewReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  bundle?: QuivraBackupBundle;
  counts: {
    items: number;
    newItems: number;
    duplicateItems: number;
    collections: number;
    links: number;
    revisions: number;
    attachments: number;
    flashcards: number;
    capsules: number;
  };
}

export function buildBackupBundle(snapshot: WorkspaceSnapshot): QuivraBackupBundle {
  return {
    format: 'quivra-atlas-backup',
    schemaVersion: 1,
    exportedAt: Date.now(),
    appVersion,
    data: {
      items: snapshot.items,
      collections: snapshot.collections,
      links: snapshot.links,
      revisions: snapshot.revisions,
      attachments: snapshot.attachments,
      flashcards: snapshot.flashcards,
      reviewLogs: snapshot.reviewLogs,
      capsules: snapshot.capsules,
      savedSearches: snapshot.savedSearches,
      templates: snapshot.templates.filter((t) => !t.isBuiltIn),
      preferences: snapshot.preferences,
    },
  };
}

export function exportItemToMarkdown(item: KnowledgeItem): string {
  const fm = [
    '---',
    `id: "${item.id}"`,
    `title: "${item.title.replace(/"/g, '\\"')}"`,
    `type: ${item.type}`,
    `status: ${item.status}`,
    `priority: ${item.priority}`,
    item.tags.length ? `tags: [${item.tags.map((t) => `"${t}"`).join(', ')}]` : null,
    item.url ? `url: "${item.url}"` : null,
    item.category ? `category: "${item.category}"` : null,
    item.source ? `source: "${item.source}"` : null,
    `createdAt: ${new Date(item.createdAt).toISOString()}`,
    `updatedAt: ${new Date(item.updatedAt).toISOString()}`,
    '---',
  ]
    .filter(Boolean)
    .join('\n');

  return `${fm}\n\n# ${item.title}\n\n${item.content}\n`;
}

export function exportWorkspaceToMarkdown(items: KnowledgeItem[]): string {
  const header = `# QUIVRA Workspace Export\nExported: ${new Date().toISOString()} · Total items: ${items.length}\n\n---\n\n`;
  return header + items.map((item) => exportItemToMarkdown(item)).join('\n\n---\n\n');
}

export function inspectBackupFileContent(
  rawText: string,
  byteSize: number,
  existingItems: KnowledgeItem[],
): ImportPreviewReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (byteSize > MAX_IMPORT_BYTES) {
    errors.push(`Backup file exceeds the ${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))} MB safety limit.`);
    return {
      valid: false,
      errors,
      warnings,
      counts: { items: 0, newItems: 0, duplicateItems: 0, collections: 0, links: 0, revisions: 0, attachments: 0, flashcards: 0, capsules: 0 },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    errors.push('File is not valid JSON.');
    return {
      valid: false,
      errors,
      warnings,
      counts: { items: 0, newItems: 0, duplicateItems: 0, collections: 0, links: 0, revisions: 0, attachments: 0, flashcards: 0, capsules: 0 },
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    errors.push('Invalid backup structure.');
    return {
      valid: false,
      errors,
      warnings,
      counts: { items: 0, newItems: 0, duplicateItems: 0, collections: 0, links: 0, revisions: 0, attachments: 0, flashcards: 0, capsules: 0 },
    };
  }

  const candidate = parsed as Partial<QuivraBackupBundle>;
  if (candidate.format !== 'quivra-atlas-backup' || !candidate.data || !Array.isArray(candidate.data.items)) {
    errors.push('Unrecognized backup format. Expected a QUIVRA Atlas JSON backup bundle.');
    return {
      valid: false,
      errors,
      warnings,
      counts: { items: 0, newItems: 0, duplicateItems: 0, collections: 0, links: 0, revisions: 0, attachments: 0, flashcards: 0, capsules: 0 },
    };
  }

  const existingIds = new Set(existingItems.map((i) => i.id));
  const sanitizedItems: KnowledgeItem[] = [];
  let newItems = 0;
  let duplicateItems = 0;

  for (const rawItem of candidate.data.items) {
    if (!rawItem || typeof rawItem !== 'object' || typeof rawItem.id !== 'string') {
      warnings.push('Skipped malformed item without a valid id.');
      continue;
    }

    const item = { ...rawItem } as KnowledgeItem;
    if (!item.id.trim() || typeof item.title !== 'string' || typeof item.content !== 'string' ||
        !Array.isArray(item.tags) || item.tags.some(t => typeof t !== 'string') ||
        (item.url !== undefined && typeof item.url !== 'string')) {
      warnings.push('Skipped an invalid note.');
      continue;
    }
    item.attachmentIds = Array.isArray(item.attachmentIds) ? item.attachmentIds.filter(id => typeof id === 'string') : [];
    if (item.url) {
      const check = validateExternalUrl(item.url);
      if (!check.valid || !check.sanitizedUrl) {
        item.unsafeUrlNotice = `${check.reason ?? 'Unsafe URL'} — removed during safe import`;
        item.content = `${item.content}\n\n[Imported URL sanitized: ${item.url}]`;
        delete item.url;
        warnings.push(`Sanitized unsafe URL in "${item.title || item.id}".`);
      } else {
        item.url = check.sanitizedUrl;
      }
    }

    if (existingIds.has(item.id)) duplicateItems++;
    else newItems++;

    sanitizedItems.push(item);
  }

  const normalizedBundle: QuivraBackupBundle = {
    format: 'quivra-atlas-backup',
    schemaVersion: candidate.schemaVersion ?? 1,
    exportedAt: candidate.exportedAt ?? Date.now(),
    appVersion: candidate.appVersion ?? appVersion,
    data: {
      items: sanitizedItems,
      collections: Array.isArray(candidate.data.collections) ? candidate.data.collections : [],
      links: Array.isArray(candidate.data.links) ? candidate.data.links : [],
      revisions: Array.isArray(candidate.data.revisions) ? candidate.data.revisions : [],
      attachments: Array.isArray(candidate.data.attachments) ? candidate.data.attachments : [],
      flashcards: Array.isArray(candidate.data.flashcards) ? candidate.data.flashcards : [],
      reviewLogs: Array.isArray(candidate.data.reviewLogs) ? candidate.data.reviewLogs : [],
      capsules: Array.isArray(candidate.data.capsules) ? candidate.data.capsules : [],
      savedSearches: Array.isArray(candidate.data.savedSearches) ? candidate.data.savedSearches : [],
      templates: Array.isArray(candidate.data.templates) ? candidate.data.templates : [],
      preferences: candidate.data.preferences as WorkspacePreferences,
    },
  };

  if (normalizedBundle.data.attachments.some(file => file?.storagePath && !file.dataUrl)) {
    warnings.push('Cloud-only files must be accessed from the original private vault. Their contents are not in this backup.');
  }
  return {
    valid: true,
    errors,
    warnings,
    bundle: normalizedBundle,
    counts: {
      items: sanitizedItems.length,
      newItems,
      duplicateItems,
      collections: normalizedBundle.data.collections.length,
      links: normalizedBundle.data.links.length,
      revisions: normalizedBundle.data.revisions.length,
      attachments: normalizedBundle.data.attachments.length,
      flashcards: normalizedBundle.data.flashcards.length,
      capsules: normalizedBundle.data.capsules.length,
    },
  };
}

function planRows<T extends {id: string}>(incoming: T[], current: T[], policy: DuplicatePolicy) {
  const used = new Set(current.map(row => row.id));
  const mapping = new Map<string, string>();
  const rows: T[] = [];
  for (const row of incoming) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || mapping.has(row.id)) {
      throw new Error('Missing or repeated ID in backup.');
    }
    const duplicate = used.has(row.id);
    const id = duplicate && policy === 'keep-both' ? generateId() : row.id;
    mapping.set(row.id, id);
    if (!duplicate || policy !== 'skip') rows.push({...row, id});
  }
  return {rows, map: (id: string) => mapping.get(id) ?? id};
}

export async function applyBackupRestore(
  bundle: QuivraBackupBundle,
  policy: DuplicatePolicy,
  existingItems: KnowledgeItem[],
  restorePreferences: boolean,
): Promise<{ importedItems: number; skippedItems: number }> {
  const scope = getActiveAccountScope();
  const opts = {scope};
  await importLegacyIdbIfNeeded();
  return dexieDb.transaction('rw', dexieDb.tables, async () => {
    // Recheck all IDs under the same lock that protects the writes and sync queue.
    const current = await loadWorkspaceSnapshot(scope);
    const data = bundle.data;
    const notes = planRows(data.items, [...current.items, ...existingItems], policy);
    const collections = planRows(data.collections, current.collections, policy);
    const cards = planRows(data.flashcards, current.flashcards, policy);
    const capsules = planRows(data.capsules, current.capsules, policy);
    const localFiles = data.attachments.filter(file => file.dataUrl && /^data:[^,]*;base64,[a-z0-9+/]*={0,2}$/i.test(file.dataUrl));
    const files = planRows(localFiles, current.attachments, policy);
    const fileIds = new Set([...current.attachments, ...files.rows].map(file => file.id));
    const existingFiles = new Map(current.attachments.map(file => [file.id, file]));
    for (const col of collections.rows) {
      await putCollection({...col, parentId: col.parentId && collections.map(col.parentId)}, opts);
    }
    for (const item of notes.rows) {
      const promoted = item.incubator?.promotedCollectionId;
      await putItem({
        ...item,
        collectionId: item.collectionId && collections.map(item.collectionId),
        incubator: promoted ? {...item.incubator!, promotedCollectionId: collections.map(promoted)} : item.incubator,
        attachmentIds: item.attachmentIds.map(files.map).filter(id => fileIds.has(id)),
      }, opts);
    }
    for (const link of planRows(data.links, current.links, policy).rows) {
      await putLink({...link, sourceId: notes.map(link.sourceId), targetId: notes.map(link.targetId)}, opts);
    }
    for (const rev of planRows(data.revisions, current.revisions, policy).rows) {
      await putRevision({...rev, itemId: notes.map(rev.itemId)}, opts);
    }
    for (const file of files.rows) {
      // Never let an imported storage path or AI approval authorize a remote operation.
      if (existingFiles.get(file.id)?.storagePath) continue;
      await putAttachment({...file, itemId: file.itemId && notes.map(file.itemId), storagePath: undefined, aiApproved: false}, opts);
    }
    for (const card of cards.rows) {
      await putFlashcard({...card, itemId: card.itemId && notes.map(card.itemId)}, opts);
    }
    for (const log of planRows(data.reviewLogs, current.reviewLogs, policy).rows) {
      await putReviewLog({...log, cardId: cards.map(log.cardId)}, opts);
    }
    for (const cap of capsules.rows) {
      await putCapsule({...cap, itemIds: cap.itemIds.map(notes.map)}, opts);
    }
    for (const search of planRows(data.savedSearches, current.savedSearches, policy).rows) {
      await putSavedSearch(search, opts);
    }
    for (const template of planRows(data.templates, current.templates, policy).rows) {
      await putTemplate(template, opts);
    }
    if (restorePreferences && data.preferences) {
      const active = data.preferences.activeCapsuleId;
      await savePreferences({
        ...current.preferences, ...data.preferences, ai: current.preferences.ai,
        activeCapsuleId: active && capsules.map(active),
      }, opts);
    }
    if (getActiveAccountScope() !== scope) throw new Error('Account changed during restore.');
    return {importedItems: notes.rows.length, skippedItems: data.items.length - notes.rows.length};
  });
}
