import type { KnowledgeItem, KnowledgeType } from '../types/quivra';
import { generateId } from '../utils/ids';
import { validateExternalUrl } from '../utils/security';
import { bulkPutItems } from './db';

export const LEGACY_STORAGE_KEY = 'second-brain-v1';

interface LegacyItemShape {
  id?: string | number;
  type?: string;
  content?: string;
  url?: string;
  tags?: unknown;
  pinned?: boolean;
  createdAt?: number;
}

export interface LegacyMigrationResult {
  found: boolean;
  migratedCount: number;
  skippedDuplicates: number;
  warnings: string[];
  migratedItems: KnowledgeItem[];
}

const VALID_LEGACY_TYPES = new Set(['note', 'idea', 'link', 'snippet']);

function deriveTitle(content: string, type: string): string {
  const firstLine = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^#+\s*/, '').trim())
    .find(Boolean);
  if (!firstLine) return `Migrated ${type}`;
  return firstLine.length > 76 ? `${firstLine.slice(0, 73)}…` : firstLine;
}

export function hasLegacyData(): boolean {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

let activeMigrationPromise: Promise<LegacyMigrationResult> | null = null;

export async function migrateLegacySecondBrain(existingItems: KnowledgeItem[]): Promise<LegacyMigrationResult> {
  if (activeMigrationPromise) {
    return activeMigrationPromise;
  }
  activeMigrationPromise = runMigrationInternal(existingItems).finally(() => {
    activeMigrationPromise = null;
  });
  return activeMigrationPromise;
}

async function runMigrationInternal(existingItems: KnowledgeItem[]): Promise<LegacyMigrationResult> {
  const warnings: string[] = [];
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return { found: false, migratedCount: 0, skippedDuplicates: 0, warnings: ['Unable to access localStorage.'], migratedItems: [] };
  }

  if (!raw) {
    return { found: false, migratedCount: 0, skippedDuplicates: 0, warnings: [], migratedItems: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      found: true,
      migratedCount: 0,
      skippedDuplicates: 0,
      warnings: ['Legacy "second-brain-v1" entry is not valid JSON. Kept untouched in localStorage.'],
      migratedItems: [],
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      found: true,
      migratedCount: 0,
      skippedDuplicates: 0,
      warnings: ['Legacy "second-brain-v1" entry is not an array. Kept untouched in localStorage.'],
      migratedItems: [],
    };
  }

  const existingLegacyIds = new Set(existingItems.map((i) => i.legacyId).filter(Boolean));
  const migratedItems: KnowledgeItem[] = [];
  let skippedDuplicates = 0;

  for (let idx = 0; idx < parsed.length; idx++) {
    const entry = parsed[idx] as LegacyItemShape;
    if (!entry || typeof entry !== 'object') {
      warnings.push(`Skipped non-object legacy record at index ${idx}.`);
      continue;
    }

    const legacyKey = entry.id !== undefined ? String(entry.id) : `idx_${idx}_${entry.createdAt ?? 0}`;
    if (existingLegacyIds.has(legacyKey)) {
      skippedDuplicates++;
      continue;
    }

    const rawContent = typeof entry.content === 'string' ? entry.content : String(entry.content ?? '');
    if (!rawContent.trim() && !entry.url) {
      continue;
    }

    const mappedType: KnowledgeType =
      typeof entry.type === 'string' && VALID_LEGACY_TYPES.has(entry.type)
        ? (entry.type as KnowledgeType)
        : 'note';

    const tags = Array.isArray(entry.tags)
      ? entry.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];

    let cleanUrl: string | undefined;
    let unsafeUrlNotice: string | undefined;
    let finalContent = rawContent;

    if (typeof entry.url === 'string' && entry.url.trim()) {
      const check = validateExternalUrl(entry.url);
      if (check.valid && check.sanitizedUrl) {
        cleanUrl = check.sanitizedUrl;
      } else {
        unsafeUrlNotice = `${check.reason ?? 'Unsafe URL'} — preserved as plain text`;
        finalContent = `${rawContent}\n\n[Legacy URL preserved safely as text: ${entry.url.trim()}]`.trim();
        warnings.push(`Sanitized unsafe legacy URL in item "${deriveTitle(rawContent, mappedType)}".`);
      }
    }

    const createdAt = typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt)
      ? entry.createdAt
      : Date.now();

    migratedItems.push({
      id: generateId('itm'),
      type: mappedType,
      title: deriveTitle(finalContent, mappedType),
      content: finalContent,
      url: cleanUrl,
      unsafeUrlNotice,
      tags,
      status: 'active',
      priority: 'medium',
      category: 'Migrated',
      pinned: Boolean(entry.pinned),
      attachmentIds: [],
      legacyId: legacyKey,
      createdAt,
      updatedAt: createdAt,
      accessedAt: createdAt,
    });
  }

  if (migratedItems.length > 0) {
    await bulkPutItems(migratedItems);
  }

  return {
    found: true,
    migratedCount: migratedItems.length,
    skippedDuplicates,
    warnings,
    migratedItems,
  };
}
