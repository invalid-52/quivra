import type { AISettings, KnowledgeItem } from '../types/quivra';

export type AITaskKind =
  | 'summarize'
  | 'suggest-title'
  | 'suggest-tags'
  | 'extract-actions'
  | 'explain'
  | 'compare'
  | 'draft-flashcards'
  | 'ask-workspace'
  | 'suggest-links';

export interface AIRequestPayload {
  task: AITaskKind;
  prompt: string;
  authorizedItems: Pick<KnowledgeItem, 'id' | 'title' | 'type' | 'content' | 'tags'>[];
}

export interface AIResponsePayload {
  ok: boolean;
  output?: string;
  citations?: { id: string; title: string }[];
  error?: string;
  model?: string;
}

export async function invokeOptionalAI(
  settings: AISettings,
  payload: AIRequestPayload,
): Promise<AIResponsePayload> {
  if (!settings.enabled) {
    return { ok: false, error: 'Optional AI extension is disabled in Settings.' };
  }
  if (!settings.consentGranted) {
    return {
      ok: false,
      error: 'Explicit external-transfer consent has not been granted. Review consent in Settings → Optional AI.',
    };
  }
  if (!settings.endpointUrl.trim()) {
    return {
      ok: false,
      error: 'No server-side AI adapter endpoint configured. Core QUIVRA features operate 100% locally without AI.',
    };
  }

  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(settings.endpointUrl.trim());
    if (!['https:', 'http:'].includes(parsedEndpoint.protocol)) {
      return { ok: false, error: 'AI endpoint must use HTTP or HTTPS.' };
    }
  } catch {
    return { ok: false, error: 'Invalid AI endpoint URL.' };
  }

  try {
    const res = await fetch(parsedEndpoint.href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: settings.modelName || undefined,
        task: payload.task,
        prompt: payload.prompt,
        context: payload.authorizedItems,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'Server-side AI adapter rejected credentials (401/403).' };
    }
    if (res.status === 429) {
      return { ok: false, error: 'AI provider rate limit reached (429). Please retry later.' };
    }
    if (!res.ok) {
      return { ok: false, error: `AI endpoint returned HTTP ${res.status}.` };
    }

    const data = (await res.json()) as { output?: string; text?: string; model?: string };
    const output = data.output ?? data.text;
    if (!output) {
      return { ok: false, error: 'AI endpoint returned an empty response.' };
    }

    return {
      ok: true,
      output,
      model: data.model ?? (settings.modelName || 'External Adapter'),
      citations: payload.authorizedItems.map((i) => ({ id: i.id, title: i.title })),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Unable to reach configured AI adapter (${err.message}).`
          : 'Unable to reach configured AI adapter.',
    };
  }
}
