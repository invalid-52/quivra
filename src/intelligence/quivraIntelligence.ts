import { toCloudUuid } from '../utils/ids';
import { requireSupabase, supabase } from '../lib/supabase';
import type { AISettings, Collection, KnowledgeItem } from '../types/quivra';

export type LensMode = 'ask' | 'research' | 'connect' | 'create' | 'learn' | 'organize' | 'reflect';

export type QuivraAIAction =
  | 'health'
  | 'lens'
  | 'studio-edit'
  | 'synapse-interpret'
  | 'synthesize'
  | 'gaps'
  | 'idea-evolve'
  | 'recall-draft'
  | 'action-extract'
  | 'inbox-triage'
  | 'reflect';

export interface VerifiedCitation {
  id: string;
  title: string;
  type: string;
}

export interface QuivraAIResponse {
  ok: boolean;
  output?: string;
  model?: string;
  citations?: VerifiedCitation[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  errorCode?: string;
  error?: string;
}

export interface GroqHealthReport {
  configured: boolean;
  available: boolean;
  model: string;
  modelSupported?: boolean;
  availableModels?: string[];
  reason?: string;
}

export function filterAuthorizedKnowledge(
  items: KnowledgeItem[],
  collections: Collection[],
  selectedIds?: string[],
): KnowledgeItem[] {
  const excludedCols = new Set(collections.filter((c) => c.aiExcluded).map((c) => c.id));
  const pool = items.filter(
    (i) => i.status !== 'trashed' && !i.aiRestricted && (!i.collectionId || !excludedCols.has(i.collectionId)),
  );
  if (!selectedIds || selectedIds.length === 0) return pool;
  const selSet = new Set(selectedIds);
  return pool.filter((i) => selSet.has(i.id));
}

async function getAccessTokenAndEndpoint(): Promise<{ token: string; fnUrl: string }> {
  const client = requireSupabase();
  let { data } = await client.auth.getSession();
  const expiresAt = data.session?.expires_at ?? 0;
  if (data.session && expiresAt > 0 && expiresAt * 1000 < Date.now() + 30_000) {
    const refreshed = await client.auth.refreshSession();
    if (refreshed.data.session) {
      data = { session: refreshed.data.session };
    }
  }
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Sign in to your QUIVRA account to invoke cloud QUIVRA Intelligence.');
  }
  const baseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
  return {
    token,
    fnUrl: `${baseUrl}/functions/v1/quivra-ai`,
  };
}

export async function checkGroqEdgeHealth(): Promise<GroqHealthReport> {
  if (!supabase) {
    return { configured: false, available: false, model: 'unconfigured', reason: 'Supabase is not configured.' };
  }
  try {
    const { token, fnUrl } = await getAccessTokenAndEndpoint();
    const res = await fetch(fnUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ action: 'health', workspaceId: '', prompt: 'health' }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      return {
        configured: false,
        available: false,
        model: 'unknown',
        reason:
          res.status === 404
            ? 'Edge Function "quivra-ai" is not deployed yet on Supabase (HTTP 404).'
            : errBody.message ?? `Edge Function returned HTTP ${res.status}`,
      };
    }
    return (await res.json()) as GroqHealthReport;
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    const isUnreachable = raw.toLowerCase().includes('failed to fetch') || raw.toLowerCase().includes('networkerror');
    return {
      configured: false,
      available: false,
      model: 'unknown',
      reason: isUnreachable
        ? 'The browser could not reach the AI service. Check your connection and try again.'
        : raw || 'Unable to reach quivra-ai Edge Function.',
    };
  }
}

export async function runQuivraAI(params: {
  settings: AISettings;
  workspaceId: string | null;
  action: QuivraAIAction;
  mode?: LensMode;
  prompt: string;
  selectedItemIds?: string[];
  collectionId?: string;
  studioAction?: string;
  selectionText?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
  onToken?: (partialText: string, citations?: VerifiedCitation[], model?: string) => void;
}): Promise<QuivraAIResponse> {
  if (!params.settings.enabled) {
    return { ok: false, errorCode: 'AI_DISABLED', error: 'QUIVRA Intelligence is disabled in Settings.' };
  }
  if (!params.settings.consentGranted) {
    return {
      ok: false,
      errorCode: 'CONSENT_REQUIRED',
      error: 'Explicit data-processing consent is required before sending selected notes to Groq.',
    };
  }
  if (!params.workspaceId) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Sign in with a QUIVRA cloud account to run authenticated Groq intelligence.',
    };
  }

  let token = '';
  let fnUrl = '';
  try {
    const auth = await getAccessTokenAndEndpoint();
    token = auth.token;
    fnUrl = auth.fnUrl;
  } catch (err) {
    return { ok: false, errorCode: 'AUTH_REQUIRED', error: err instanceof Error ? err.message : 'Sign-in required.' };
  }

  const wantStream = Boolean(params.onToken);

  try {
    const res = await fetch(fnUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
        'Content-Type': 'application/json',
      },
      signal: params.signal ? AbortSignal.any([params.signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000),
      body: JSON.stringify({
        action: params.action,
        workspaceId: params.workspaceId,
        mode: params.mode ?? 'ask',
        prompt: params.prompt,
        selectedItemIds: params.selectedItemIds?.map(toCloudUuid),
        collectionId: params.collectionId ? toCloudUuid(params.collectionId) : undefined,
        studioAction: params.studioAction,
        selectionText: params.selectionText?.slice(0, 6000),
        maxContextItems: Math.min(14, Math.max(1, Math.round(params.settings.maxContextItems ?? 8))),
        maxOutputTokens: Math.min(2048, Math.max(128, Math.round(params.settings.maxOutputTokens ?? 1100))),
        stream: wantStream,
        history: params.history?.slice(-6).map(({role, content}) => ({role, content: content.slice(0, 2000)})),
        personalization: {
          assistantName: params.settings.assistantName,
          tone: params.settings.tone,
          length: params.settings.length,
          depth: params.settings.depth,
          formatting: params.settings.formatting,
          technicalComplexity: params.settings.technicalComplexity,
        },
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      return {
        ok: false,
        errorCode: errBody.error ?? `HTTP_${res.status}`,
        error: errBody.message ?? `QUIVRA Intelligence returned HTTP ${res.status}.`,
      };
    }

    if (wantStream && res.body && res.headers.get('content-type')?.includes('text/event-stream')) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let completed = false;
      let streamCitations: VerifiedCitation[] = [];
      let streamModel = params.settings.modelName;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (jsonStr === '[DONE]') {
            completed = true;
            break;
          }
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr) as {
              quivra_citations?: VerifiedCitation[];
              model?: string;
              choices?: Array<{ delta?: { content?: string } }>;
            };
            if (parsed.quivra_citations) {
              streamCitations = parsed.quivra_citations;
              if (parsed.model) streamModel = parsed.model;
              params.onToken?.(accumulated, streamCitations, streamModel);
              continue;
            }
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              accumulated += delta;
              params.onToken?.(accumulated, streamCitations, streamModel);
            }
          } catch {
            await reader.cancel();
            return { ok: false, errorCode: 'INVALID_STREAM', error: 'The response was unreadable. Retry your question.' };
          }
        }
        if (completed) {
          await reader.cancel();
          break;
        }
      }
      if (!completed || !accumulated.trim()) {
        return { ok: false, errorCode: 'INCOMPLETE_STREAM', error: 'The response stopped early. Retry your question to finish.' };
      }

      const finalResult: QuivraAIResponse = {
        ok: true,
        output: accumulated,
        model: streamModel,
        citations: streamCitations,
      };

      return finalResult;
    }

    const data = (await res.json()) as {
      output?: string;
      model?: string;
      citations?: VerifiedCitation[];
      usage?: QuivraAIResponse['usage'];
    };
    if (typeof data.output !== 'string' || !data.output.trim()) {
      return { ok: false, errorCode: 'EMPTY_RESPONSE', error: 'The service returned an empty response.' };
    }
    const result: QuivraAIResponse = {
      ok: true,
      output: data.output,
      model: data.model,
      citations: data.citations ?? [],
      usage: data.usage,
    };

    return result;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, errorCode: 'CANCELLED', error: 'Generation cancelled.' };
    }
    const raw = err instanceof Error ? err.message : '';
    const isUnreachable = raw.toLowerCase().includes('failed to fetch') || raw.toLowerCase().includes('networkerror');
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      error: isUnreachable
        ? 'The browser could not reach the AI service. Check your connection and try again.'
        : raw || 'Network error reaching QUIVRA Intelligence.',
    };
  }
}

export async function fetchUsageTelemetry(workspaceId: string): Promise<{
  totalRequests: number;
  successCount: number;
  failedCount: number;
  totalTokens: number;
  recent: Array<{ id: string; mode: string; model: string; status: string; total_tokens: number; created_at: string }>;
}> {
  if (!supabase || !workspaceId) {
    return { totalRequests: 0, successCount: 0, failedCount: 0, totalTokens: 0, recent: [] };
  }
  const { data } = await supabase
    .from('ai_usage_records')
    .select('id, mode, model, status, total_tokens, created_at')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(30);

  const rows = data ?? [];
  return {
    totalRequests: rows.length,
    successCount: rows.filter((r) => r.status === 'success').length,
    failedCount: rows.filter((r) => r.status !== 'success').length,
    totalTokens: rows.reduce((sum, r) => sum + (r.total_tokens ?? 0), 0),
    recent: rows,
  };
}
