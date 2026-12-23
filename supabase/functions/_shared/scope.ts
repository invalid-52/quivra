// The absence of an ID list permits search. An empty list explicitly permits no records.
export function sourceScope(ids: string[] | undefined, chatOnly=false) {
  if (chatOnly) return ids === undefined ? 'chat' : 'empty';
  if (ids === undefined) return 'search';
  return ids.length ? 'selection' : 'empty';
}

// PostgREST can return null for an inaccessible relationship. Require an explicit
// permission value when the item belongs to a collection.
export function eligibleSource(row: {
  ai_restricted: unknown;
  collection_id: unknown;
  collections: unknown;
}, collectionId?: string) {
  if (row.ai_restricted !== false || (collectionId && row.collection_id !== collectionId)) return false;
  if (row.collection_id === null) return true;
  const collection = row.collections;
  return !!collection && typeof collection === 'object' &&
    'ai_excluded' in collection && collection.ai_excluded === false;
}
