import { authenticateRequest, serveWorkspaceFunction, jsonResponse, readBody, validSourceScope, verifyWorkspaceAccess } from '../_shared/security.ts';
import { eligibleSource, sourceScope } from '../_shared/scope.ts';

interface RetrievalRequest {
  workspaceId: string;
  query: string;
  collectionId?: string;
  selectedItemIds?: string[];
  limit?: number;
}

serveWorkspaceFunction(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const auth = await authenticateRequest(req);
  if ('error' in auth && auth.error) return auth.error;
  const { supabase, user } = auth;

  let payload: RetrievalRequest;
  try {
    payload = await readBody(req);
  } catch (error) {
    return jsonResponse({ error: 'INVALID_JSON' }, error instanceof RangeError ? 413 : 400);
  }

  if (!payload || !validSourceScope(payload) ||
      (payload.query !== undefined && typeof payload.query !== 'string') ||
      (payload.limit !== undefined && (!Number.isInteger(payload.limit) || payload.limit < 1 || payload.limit > 20))) {
    return jsonResponse({error: 'INVALID_REQUEST', message: 'Invalid search request.'}, 400);
  }
  if (!(await verifyWorkspaceAccess(supabase, user.id, payload.workspaceId))) {
    return jsonResponse({ error: 'FORBIDDEN', message: 'Workspace access denied.' }, 403);
  }

  const scope = sourceScope(payload.selectedItemIds);
  if (scope === 'empty') return jsonResponse({ records: [], retrievalMethod: 'empty-selection' });
  const cleanQuery = String(payload.query ?? '').slice(0, 600).trim();
  const limit = payload.limit ?? 10;


  // 1. Explicitly selected items (enforcing ai_restricted and excluded collection checks)
  const selectedRecords: Array<Record<string, unknown>> = [];
  if (Array.isArray(payload.selectedItemIds) && payload.selectedItemIds.length > 0) {
    const safeIds = payload.selectedItemIds.slice(0, 10);
    const { data: selRows, error: selectionError } = await supabase
      .from('knowledge_items')
      .select('id, title, type, content, tags, collection_id, status, ai_restricted, updated_at, collections!knowledge_items_collection_id_fkey(ai_excluded)')
      .eq('workspace_id', payload.workspaceId)
      .in('id', safeIds)
      .is('deleted_at', null)
      .neq('status', 'trashed');

    if (selectionError) return jsonResponse({error: 'RETRIEVAL_ERROR', message: 'Could not verify the selected notes.'}, 503);
    if (selRows) {
      for (const row of selRows) {
        if (!eligibleSource(row, payload.collectionId)) continue;
        selectedRecords.push({
          id: row.id,
          title: row.title,
          type: row.type,
          content: String(row.content ?? '').slice(0, 2200),
          tags: row.tags ?? [],
          collection_id: row.collection_id,
          status: row.status,
          updated_at: row.updated_at,
          rank: 99,
        });
      }
    }
  }

  // 2. PostgreSQL Full-Text Retrieval via RLS-enforced RPC
  const { data: ftsRows, error: ftsError } = scope !== 'search' ? {data: [], error: null} : await supabase.rpc('search_quivra_knowledge', {
    target_workspace_id: payload.workspaceId,
    search_query: cleanQuery,
    max_results: limit,
    exclude_ai_restricted: true,
    filter_collection_id: payload.collectionId ?? null,
  });

  if (ftsError) {
    return jsonResponse({ error: 'RETRIEVAL_ERROR', message: 'Workspace search is unavailable.' }, 500);
  }

  const mergedMap = new Map<string, Record<string, unknown>>();
  for (const r of selectedRecords) mergedMap.set(String(r.id), r);
  for (const r of ftsRows ?? []) {
    if (!mergedMap.has(String(r.id))) {
      mergedMap.set(String(r.id), {
        ...r,
        content: String(r.content ?? '').slice(0, 1800),
      });
    }
  }

  return jsonResponse({
    records: Array.from(mergedMap.values()).slice(0, limit),
    retrievalMethod: 'postgresql-fts-and-selection',
  });
});
