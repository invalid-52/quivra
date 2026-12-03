import type { Collection, ItemPriority, ItemStatus, KnowledgeItem, KnowledgeType } from '../../types/quivra';

export interface ParsedSearchQuery {
  raw: string;
  terms: string[];
  typeFilter?: KnowledgeType;
  tagFilters: string[];
  collectionFilter?: string;
  statusFilter?: ItemStatus;
  priorityFilter?: ItemPriority;
  pinnedOnly?: boolean;
  afterDate?: number;
  beforeDate?: number;
}

export interface SearchHit {
  item: KnowledgeItem;
  score: number;
  excerpt: string;
  matchedTerms: string[];
}

export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const tokens = raw.trim().match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  const terms: string[] = [];
  const tagFilters: string[] = [];
  let typeFilter: KnowledgeType | undefined;
  let collectionFilter: string | undefined;
  let statusFilter: ItemStatus | undefined;
  let priorityFilter: ItemPriority | undefined;
  let pinnedOnly: boolean | undefined;
  let afterDate: number | undefined;
  let beforeDate: number | undefined;

  for (const token of tokens) {
    const clean = token.replace(/^"|"$/g, '');
    const colonIdx = clean.indexOf(':');
    if (colonIdx > 0) {
      const key = clean.slice(0, colonIdx).toLowerCase();
      const val = clean.slice(colonIdx + 1).toLowerCase();
      if (!val) continue;

      if (key === 'type') typeFilter = val;
      else if (key === 'tag') tagFilters.push(val);
      else if (key === 'collection' || key === 'col') collectionFilter = val;
      else if (key === 'status') statusFilter = val as ItemStatus;
      else if (key === 'priority') priorityFilter = val as ItemPriority;
      else if (key === 'is') {
        if (val === 'pinned') pinnedOnly = true;
        else if (val === 'inbox' || val === 'active' || val === 'archived' || val === 'trashed') {
          statusFilter = val;
        }
      } else if (key === 'after') {
        const parsed = Date.parse(val);
        if (!Number.isNaN(parsed)) afterDate = parsed;
      } else if (key === 'before') {
        const parsed = Date.parse(val);
        if (!Number.isNaN(parsed)) beforeDate = parsed + 86_400_000 - 1;
      } else {
        terms.push(clean.toLowerCase());
      }
    } else {
      terms.push(clean.toLowerCase());
    }
  }

  return {
    raw,
    terms,
    typeFilter,
    tagFilters,
    collectionFilter,
    statusFilter,
    priorityFilter,
    pinnedOnly,
    afterDate,
    beforeDate,
  };
}

function fuzzySubsequenceScore(needle: string, haystack: string): number {
  if (needle.length < 3) return 0;
  let nIdx = 0;
  let consecutive = 0;
  let bestRun = 0;
  for (let hIdx = 0; hIdx < haystack.length && nIdx < needle.length; hIdx++) {
    if (haystack[hIdx] === needle[nIdx]) {
      nIdx++;
      consecutive++;
      if (consecutive > bestRun) bestRun = consecutive;
    } else {
      consecutive = 0;
    }
  }
  if (nIdx === needle.length && bestRun >= 2) {
    return 6 + bestRun;
  }
  return 0;
}

function buildExcerpt(item: KnowledgeItem, terms: string[]): string {
  const source = item.content.replace(/\s+/g, ' ').trim();
  if (!source) return item.url ?? '';
  if (terms.length === 0) return source.slice(0, 140) + (source.length > 140 ? '…' : '');
  const lower = source.toLowerCase();
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      const start = Math.max(0, idx - 42);
      const end = Math.min(source.length, idx + term.length + 92);
      return `${start > 0 ? '…' : ''}${source.slice(start, end)}${end < source.length ? '…' : ''}`;
    }
  }
  return source.slice(0, 140) + (source.length > 140 ? '…' : '');
}

export function searchKnowledgeItems(
  items: KnowledgeItem[],
  collections: Collection[],
  rawQuery: string,
  options: { includeTrashed?: boolean; limit?: number } = {},
): SearchHit[] {
  const parsed = parseSearchQuery(rawQuery);
  const collectionNameMap = new Map<string, string>();
  for (const c of collections) {
    collectionNameMap.set(c.id, c.name.toLowerCase());
  }

  const hits: SearchHit[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!options.includeTrashed && parsed.statusFilter !== 'trashed' && item.status === 'trashed') {
      continue;
    }
    if (parsed.statusFilter && item.status !== parsed.statusFilter) continue;
    if (parsed.typeFilter && item.type.toLowerCase() !== parsed.typeFilter) continue;
    if (parsed.priorityFilter && item.priority !== parsed.priorityFilter) continue;
    if (parsed.pinnedOnly && !item.pinned) continue;
    if (parsed.afterDate && item.createdAt < parsed.afterDate) continue;
    if (parsed.beforeDate && item.createdAt > parsed.beforeDate) continue;

    if (parsed.tagFilters.length > 0) {
      const itemTagsLower = item.tags.map((t) => t.toLowerCase());
      const matchesAllTags = parsed.tagFilters.every((tf) => itemTagsLower.some((it) => it.includes(tf)));
      if (!matchesAllTags) continue;
    }

    if (parsed.collectionFilter) {
      const colName = item.collectionId ? (collectionNameMap.get(item.collectionId) ?? '') : '';
      if (!colName.includes(parsed.collectionFilter) && item.collectionId?.toLowerCase() !== parsed.collectionFilter) {
        continue;
      }
    }

    if (parsed.terms.length === 0) {
      hits.push({
        item,
        score: (item.pinned ? 20 : 0) + item.updatedAt / 1e13,
        excerpt: buildExcerpt(item, []),
        matchedTerms: [],
      });
      continue;
    }

    const titleLower = item.title.toLowerCase();
    const contentLower = item.content.toLowerCase();
    const tagsJoined = item.tags.join(' ').toLowerCase();
    const urlLower = (item.url ?? '').toLowerCase();
    const propsJoined = item.customProps ? Object.entries(item.customProps).map(([k, v]) => `${k} ${v}`).join(' ').toLowerCase() : '';
    const colName = item.collectionId ? (collectionNameMap.get(item.collectionId) ?? '') : '';

    let score = 0;
    const matchedTerms: string[] = [];
    let allMatched = true;

    for (const term of parsed.terms) {
      let termScore = 0;
      if (titleLower.includes(term)) termScore += titleLower === term ? 60 : 35;
      if (tagsJoined.includes(term)) termScore += 24;
      if (colName.includes(term)) termScore += 18;
      if (urlLower.includes(term)) termScore += 16;
      if (contentLower.includes(term)) termScore += 14;
      if (propsJoined.includes(term)) termScore += 12;

      if (termScore === 0) {
        const fuzzy = Math.max(
          fuzzySubsequenceScore(term, titleLower),
          fuzzySubsequenceScore(term, tagsJoined),
        );
        if (fuzzy > 0) termScore = fuzzy;
      }

      if (termScore === 0) {
        allMatched = false;
        break;
      }
      score += termScore;
      matchedTerms.push(term);
    }

    if (!allMatched) continue;

    if (item.pinned) score += 8;
    const recencyBoost = Math.max(0, 6 - (Date.now() - item.accessedAt) / (7 * 86_400_000));
    score += recencyBoost;

    hits.push({
      item,
      score,
      excerpt: buildExcerpt(item, matchedTerms),
      matchedTerms,
    });
  }

  hits.sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt);
  if (options.limit && hits.length > options.limit) {
    return hits.slice(0, options.limit);
  }
  return hits;
}
