import type { Collection, KnowledgeItem, KnowledgeLink } from '../types/quivra';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were', 'will', 'have', 'has',
  'had', 'not', 'but', 'what', 'when', 'where', 'which', 'who', 'why', 'how', 'can', 'could', 'should',
  'would', 'into', 'about', 'over', 'after', 'before', 'than', 'then', 'them', 'they', 'their', 'there',
  'here', 'your', 'our', 'more', 'most', 'some', 'such', 'only', 'also', 'very', 'just', 'like', 'make',
  'made', 'using', 'used', 'each', 'other', 'does', 'doing', 'been', 'being', 'both', 'between', 'through',
  'http', 'https', 'www', 'com', 'org', 'net', 'true', 'false', 'null', 'const', 'return',
]);

export interface SynapseSuggestion {
  id: string; // deterministic suggestion key: `${sourceId}::${targetId}`
  sourceId: string;
  targetId: string;
  targetItem: KnowledgeItem;
  score: number;
  reasons: string[];
  sharedTags: string[];
  sharedTerms: string[];
  sameCollection: boolean;
}

export interface DuplicateCandidate {
  id: string;
  itemA: KnowledgeItem;
  itemB: KnowledgeItem;
  similarity: number;
  reason: string;
}

export interface TagConsolidationCandidate {
  canonical: string;
  variants: string[];
  affectedCount: number;
}

export interface CollectionOrganizationSuggestion {
  item: KnowledgeItem;
  collection: Collection;
  reason: string;
}

export interface WorkspaceInsights {
  orphans: KnowledgeItem[];
  underconnected: KnowledgeItem[];
  forgotten: KnowledgeItem[];
  duplicates: DuplicateCandidate[];
  tagConsolidations: TagConsolidationCandidate[];
  collectionSuggestions: CollectionOrganizationSuggestion[];
}

export function extractSignificantTokens(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/[^\s]+/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ');
  const tokens = cleaned.split(/\s+/);
  const result: string[] = [];
  for (const t of tokens) {
    if (t.length >= 4 && !STOP_WORDS.has(t) && !/^\d+$/.test(t)) {
      result.push(t);
    }
  }
  return result;
}

function buildTermFrequency(item: KnowledgeItem): Map<string, number> {
  const tf = new Map<string, number>();
  const tokens = extractSignificantTokens(`${item.title} ${item.title} ${item.content}`);
  for (const tok of tokens) {
    tf.set(tok, (tf.get(tok) ?? 0) + 1);
  }
  return tf;
}

export function computeSynapseSuggestionsForItem(
  focusItem: KnowledgeItem,
  allItems: KnowledgeItem[],
  links: KnowledgeLink[],
  collections: Collection[],
  dismissedIds: Set<string>,
  limit = 6,
): SynapseSuggestion[] {
  if (focusItem.status === 'trashed') return [];

  const activePool = allItems.filter((i) => i.id !== focusItem.id && i.status !== 'trashed');
  if (activePool.length === 0) return [];

  // Existing direct links
  const linkedIds = new Set<string>();
  for (const l of links) {
    if (l.sourceId === focusItem.id) linkedIds.add(l.targetId);
    if (l.targetId === focusItem.id) linkedIds.add(l.sourceId);
  }

  const colMap = new Map(collections.map((c) => [c.id, c.name]));
  const focusTags = new Set(focusItem.tags.map((t) => t.toLowerCase()));
  const focusTf = buildTermFrequency(focusItem);
  const focusTerms = new Set(focusTf.keys());

  const suggestions: SynapseSuggestion[] = [];

  for (const candidate of activePool) {
    if (linkedIds.has(candidate.id)) continue;
    const pairKey = [focusItem.id, candidate.id].sort().join('::');
    if (dismissedIds.has(pairKey)) continue;

    const sharedTags: string[] = [];
    for (const t of candidate.tags) {
      if (focusTags.has(t.toLowerCase())) sharedTags.push(t);
    }

    const candTf = buildTermFrequency(candidate);
    const sharedTerms: string[] = [];
    for (const term of candTf.keys()) {
      if (focusTerms.has(term)) sharedTerms.push(term);
    }
    sharedTerms.sort((a, b) => ((focusTf.get(b) ?? 0) + (candTf.get(b) ?? 0)) - ((focusTf.get(a) ?? 0) + (candTf.get(a) ?? 0)));

    const sameCollection = Boolean(focusItem.collectionId && focusItem.collectionId === candidate.collectionId);

    // Weighted deterministic similarity score
    let score = 0;
    score += sharedTags.length * 28;
    if (sameCollection) score += 16;
    score += Math.min(35, sharedTerms.length * 7);

    if (score < 18) continue;

    const reasons: string[] = [];
    if (sharedTags.length > 0) {
      reasons.push(`Shared tag${sharedTags.length > 1 ? 's' : ''}: ${sharedTags.slice(0, 4).join(', ')}`);
    }
    if (sameCollection && focusItem.collectionId) {
      reasons.push(`Both belong to collection "${colMap.get(focusItem.collectionId) ?? 'Collection'}"`);
    }
    if (sharedTerms.length > 0) {
      reasons.push(`Common keywords: ${sharedTerms.slice(0, 4).join(', ')}`);
    }

    suggestions.push({
      id: pairKey,
      sourceId: focusItem.id,
      targetId: candidate.id,
      targetItem: candidate,
      score,
      reasons,
      sharedTags,
      sharedTerms: sharedTerms.slice(0, 5),
      sameCollection,
    });
  }

  suggestions.sort((a, b) => b.score - a.score);
  return suggestions.slice(0, limit);
}

export function analyzeWorkspaceInsights(
  items: KnowledgeItem[],
  links: KnowledgeLink[],
  collections: Collection[],
): WorkspaceInsights {
  const activeItems = items.filter((i) => i.status !== 'trashed' && i.status !== 'archived');
  const linkDegree = new Map<string, number>();
  for (const l of links) {
    linkDegree.set(l.sourceId, (linkDegree.get(l.sourceId) ?? 0) + 1);
    linkDegree.set(l.targetId, (linkDegree.get(l.targetId) ?? 0) + 1);
  }

  const tagFrequency = new Map<string, number>();
  const tagVariants = new Map<string, Map<string, number>>();
  for (const item of activeItems) {
    for (const tag of item.tags) {
      const lower = tag.toLowerCase();
      tagFrequency.set(lower, (tagFrequency.get(lower) ?? 0) + 1);
      if (!tagVariants.has(lower)) tagVariants.set(lower, new Map());
      const vMap = tagVariants.get(lower)!;
      vMap.set(tag, (vMap.get(tag) ?? 0) + 1);
    }
  }

  const orphans: KnowledgeItem[] = [];
  const underconnected: KnowledgeItem[] = [];
  const forgotten: KnowledgeItem[] = [];
  const fourteenDaysAgo = Date.now() - 14 * 86_400_000;

  for (const item of activeItems) {
    const degree = linkDegree.get(item.id) ?? 0;
    const sharedTagExists = item.tags.some((t) => (tagFrequency.get(t.toLowerCase()) ?? 0) > 1);
    if (degree === 0 && !sharedTagExists) {
      orphans.push(item);
    } else if (degree === 0 && item.content.length > 120) {
      underconnected.push(item);
    }
    if (item.accessedAt < fourteenDaysAgo) {
      forgotten.push(item);
    }
  }

  // Duplicate detection (bounded scan for scalability up to 5,000+ items)
  const duplicates: DuplicateCandidate[] = [];
  const sample = activeItems.slice(0, 250);
  const tokenSets = sample.map((item) => new Set(extractSignificantTokens(`${item.title} ${item.content}`)));
  for (let i = 0; i < sample.length && duplicates.length < 8; i++) {
    for (let j = i + 1; j < sample.length; j++) {
      const a = sample[i];
      const b = sample[j];
      if (a.title.trim().toLowerCase() === b.title.trim().toLowerCase() && a.title.trim().length > 3) {
        duplicates.push({
          id: `${a.id}::${b.id}`,
          itemA: a,
          itemB: b,
          similarity: 0.95,
          reason: `Identical title "${a.title}"`,
        });
        continue;
      }
      const setA = tokenSets[i];
      const setB = tokenSets[j];
      if (setA.size < 4 || setB.size < 4) continue;
      let intersection = 0;
      for (const tok of setA) if (setB.has(tok)) intersection++;
      const union = setA.size + setB.size - intersection;
      const jaccard = union > 0 ? intersection / union : 0;
      if (jaccard >= 0.65) {
        duplicates.push({
          id: `${a.id}::${b.id}`,
          itemA: a,
          itemB: b,
          similarity: Math.round(jaccard * 100) / 100,
          reason: `${Math.round(jaccard * 100)}% significant keyword overlap`,
        });
      }
    }
  }

  // Tag consolidation (case differences or singular/plural)
  const tagConsolidations: TagConsolidationCandidate[] = [];
  const seenPairs = new Set<string>();

  for (const [lower, variantsMap] of tagVariants.entries()) {
    if (variantsMap.size > 1) {
      const variants = Array.from(variantsMap.keys());
      tagConsolidations.push({
        canonical: lower,
        variants,
        affectedCount: tagFrequency.get(lower) ?? 0,
      });
    }
    const plural = `${lower}s`;
    if (tagFrequency.has(plural) && !seenPairs.has(lower)) {
      seenPairs.add(lower);
      seenPairs.add(plural);
      tagConsolidations.push({
        canonical: lower,
        variants: [lower, plural],
        affectedCount: (tagFrequency.get(lower) ?? 0) + (tagFrequency.get(plural) ?? 0),
      });
    }
  }

  // Collection organization suggestions
  const collectionTagCounts = new Map<string, Map<string, number>>();
  for (const col of collections) {
    collectionTagCounts.set(col.id, new Map());
  }
  for (const item of activeItems) {
    if (!item.collectionId || !collectionTagCounts.has(item.collectionId)) continue;
    const map = collectionTagCounts.get(item.collectionId)!;
    for (const tag of item.tags) {
      const l = tag.toLowerCase();
      map.set(l, (map.get(l) ?? 0) + 1);
    }
  }

  const collectionSuggestions: CollectionOrganizationSuggestion[] = [];
  for (const item of activeItems) {
    if (item.collectionId || item.tags.length === 0 || collectionSuggestions.length >= 10) continue;
    let bestCol: Collection | null = null;
    let bestHits = 0;
    let bestTags: string[] = [];
    for (const col of collections) {
      const colTags = collectionTagCounts.get(col.id);
      if (!colTags) continue;
      const matched: string[] = [];
      let hits = 0;
      for (const t of item.tags) {
        const count = colTags.get(t.toLowerCase()) ?? 0;
        if (count > 0) {
          hits += count;
          matched.push(t);
        }
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestCol = col;
        bestTags = matched;
      }
    }
    if (bestCol && bestHits >= 1) {
      collectionSuggestions.push({
        item,
        collection: bestCol,
        reason: `Shares tag${bestTags.length > 1 ? 's' : ''} (${bestTags.join(', ')}) with items in "${bestCol.name}"`,
      });
    }
  }

  return {
    orphans: orphans.slice(0, 20),
    underconnected: underconnected.slice(0, 20),
    forgotten: forgotten.slice(0, 12),
    duplicates,
    tagConsolidations: tagConsolidations.slice(0, 10),
    collectionSuggestions,
  };
}
