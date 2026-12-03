import type {
  KnowledgeItem,
  QuivraBackupBundle,
  WorkspacePreferences,
} from '../types/quivra';
import { generateId } from '../utils/ids';
import { MAX_IMPORT_BYTES, validateExternalUrl } from '../utils/security';
import {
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
    appVersion: '2.0.0',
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
    appVersion: candidate.appVersion ?? '2.0.0',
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

export async function applyBackupRestore(
  bundle: QuivraBackupBundle,
  policy: DuplicatePolicy,
  existingItems: KnowledgeItem[],
  restorePreferences: boolean,
): Promise<{ importedItems: number; skippedItems: number }> {
  const existingIds = new Set(existingItems.map((i) => i.id));
  const idRemap = new Map<string, string>();
  let importedItems = 0;
  let skippedItems = 0;

  for (const item of bundle.data.items) {
    const exists = existingIds.has(item.id);
    if (exists && policy === 'skip') {
      skippedItems++;
      continue;
    }
    if (exists && policy === 'keep-both') {
      const nextId = generateId();
      idRemap.set(item.id, nextId);
      await putItem({ ...item, id: nextId });
      importedItems++;
    } else {
      await putItem(item);
      importedItems++;
    }
  }

  const remap = (id: string) => idRemap.get(id) ?? id;

  for (const col of bundle.data.collections) {
    await putCollection(col);
  }
  for (const lnk of bundle.data.links) {
    await putLink({
      ...lnk,
      sourceId: remap(lnk.sourceId),
      targetId: remap(lnk.targetId),
    });
  }
  for (const rev of bundle.data.revisions) {
    await putRevision({ ...rev, itemId: remap(rev.itemId) });
  }
  for (const att of bundle.data.attachments) {
    await putAttachment({
      ...att,
      itemId: att.itemId ? remap(att.itemId) : undefined,
    });
  }
  for (const fc of bundle.data.flashcards) {
    await putFlashcard({
      ...fc,
      itemId: fc.itemId ? remap(fc.itemId) : undefined,
    });
  }
  for (const log of bundle.data.reviewLogs) {
    await putReviewLog(log);
  }
  for (const cap of bundle.data.capsules) {
    await putCapsule({
      ...cap,
      itemIds: cap.itemIds.map(remap),
    });
  }
  for (const ss of bundle.data.savedSearches) {
    await putSavedSearch(ss);
  }
  for (const tpl of bundle.data.templates) {
    await putTemplate(tpl);
  }
  if (restorePreferences && bundle.data.preferences) {
    await savePreferences(bundle.data.preferences);
  }

  return { importedItems, skippedItems };
}
