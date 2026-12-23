import type { ContextCapsule, EditorMode, KnowledgeItem, KnowledgeLink } from '../../types/quivra';
import type { AtlasPerspective } from '../atlas/graphLayout';

export function availableSource(item: KnowledgeItem) {
  return !item.deletedAt && item.status !== 'archived' && item.status !== 'trashed';
}

interface EditorPlace {
  view: 'studio';
  mode: EditorMode;
  selectionStart: number;
  selectionEnd: number;
  editorScroll: number;
  windowScroll: number;
  paneScroll: number;
}

interface AtlasPlace {
  view: 'atlas';
  perspective: AtlasPerspective;
  suggestions: boolean;
  membership: boolean;
}

export type Place = (EditorPlace | AtlasPlace) & { next?: string };

export function savePlace(owner: string, capsuleId: string, place: Place) {
  try {
    localStorage.setItem('quivra-place:' + owner + ':' + capsuleId, JSON.stringify(place));
    return true;
  } catch {
    return false;
  }
}

export function readPlace(owner: string, capsuleId: string): Place | null {
  try {
    const value = JSON.parse(localStorage.getItem('quivra-place:' + owner + ':' + capsuleId) ?? 'null');
    if (!value || (value.next !== undefined && typeof value.next !== 'string')) return null;
    if (value.view === 'studio' && ['edit', 'preview', 'split'].includes(value.mode) &&
        [value.selectionStart, value.selectionEnd, value.editorScroll, value.windowScroll, value.paneScroll]
          .every(n => Number.isFinite(n) && n >= 0)) return value;
    if (value.view === 'atlas' && ['constellation', 'orbit', 'cluster', 'hierarchy'].includes(value.perspective) &&
        typeof value.membership === 'boolean' && typeof value.suggestions === 'boolean') return value;
  } catch { /* The capsule stays usable if local storage is unavailable. */ }
  return null;
}

export function forgetPlace(owner: string, capsuleId: string) {
  try { localStorage.removeItem('quivra-place:' + owner + ':' + capsuleId); } catch { /* Storage disabled. */ }
}

interface Handoff {
  owner: string;
  itemIds: string[];
  place: Place;
  capsuleId?: string;
  expiresAt: number;
}

let handoff: Handoff | null = null;

// Only the destination of an explicit resume may consume this short-lived, in-memory handoff.
export function queuePlace(owner: string, itemIds: string[], place: Place, capsuleId?: string) {
  handoff = {owner, itemIds, place, capsuleId, expiresAt: Date.now() + 60_000};
}

export function pendingPlace(owner: string, view: Place['view']) {
  if (!handoff || handoff.owner !== owner || handoff.expiresAt < Date.now() || handoff.place.view !== view) return null;
  return handoff;
}

export function clearPlace(request: Handoff) {
  if (handoff === request) handoff = null;
}

export function resolveSources(capsule: Pick<ContextCapsule, 'itemIds'>, items: KnowledgeItem[]) {
  const available = new Map(items.filter(availableSource).map(item => [item.id, item]));
  return capsule.itemIds.map(id => available.get(id) ?? null);
}

export function pairId(source: string, target: string) {
  return [source, target].sort().join('::');
}

export interface Connection {
  anchor: KnowledgeItem;
  other: KnowledgeItem;
  reason: string;
  saved: boolean;
}

// Build a tag index once. Ranking never requires a network call or reading excluded notes.
export function pickConnection(
  items: KnowledgeItem[], links: KnowledgeLink[], dismissed: ReadonlySet<string>,
  suggestions: boolean, olderThan?: number,
): Connection | null {
  const candidates = items.filter(availableSource).sort((a, b) => olderThan === undefined
    ? b.updatedAt - a.updatedAt : a.accessedAt - b.accessedAt);
  const byId = new Map(candidates.map(i => [i.id, i]));
  const byTag = new Map<string, KnowledgeItem[]>();
  const bySource = new Map<string, KnowledgeLink[]>();
  const savedPairs = new Set<string>();
  for (const link of links) {
    if (!byId.has(link.sourceId) || !byId.has(link.targetId) || link.sourceId === link.targetId) continue;
    savedPairs.add(pairId(link.sourceId, link.targetId));
    for (const id of [link.sourceId, link.targetId]) {
      if (!bySource.has(id)) bySource.set(id, []);
      bySource.get(id)!.push(link);
    }
  }
  if (suggestions) {
    for (const item of candidates) {
      for (const tag of item.tags) {
        const key = tag.trim().toLowerCase();
        if (!key) continue;
        if (!byTag.has(key)) byTag.set(key, []);
        byTag.get(key)!.push(item);
      }
    }
  }
  for (const anchor of candidates) {
    if (olderThan !== undefined && Math.max(anchor.updatedAt, anchor.accessedAt) > olderThan) continue;
    const link = bySource.get(anchor.id)?.find(l => !dismissed.has(pairId(l.sourceId, l.targetId)));
    if (link) {
      const reverse = link.targetId === anchor.id;
      const other = byId.get(reverse ? link.sourceId : link.targetId)!;
      return {anchor, other, reason: reverse ? '↑ ' + link.relationType : '↓ ' + link.relationType, saved: true};
    }
    for (const tag of anchor.tags) {
      const other = byTag.get(tag.trim().toLowerCase())?.find(item => item.id !== anchor.id &&
        !savedPairs.has(pairId(anchor.id, item.id)) && !dismissed.has(pairId(anchor.id, item.id)));
      if (other) return {anchor, other, reason: 'Both tagged #' + tag, saved: false};
    }
  }
  return null;
}
