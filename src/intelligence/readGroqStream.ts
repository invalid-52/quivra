import type { QuivraAIResponse, VerifiedCitation } from './quivraIntelligence';

export function readCitations(records: unknown, permitted?: string[]): VerifiedCitation[] {
  if (!Array.isArray(records)) return [];
  const ids = new Set<string>();
  return records.flatMap((row) => {
    if (!row || typeof row.id !== 'string' || typeof row.title !== 'string' || typeof row.type !== 'string' ||
        ids.has(row.id) || (permitted && !permitted.includes(row.id))) return [];
    ids.add(row.id);
    return [{
      id: row.id, title: row.title, type: row.type,
      ...(Number.isFinite(row.updatedAt) ? { updatedAt: row.updatedAt } : {}),
    }];
  });
}

type StreamContext = {
  onToken?: (text: string, citations?: VerifiedCitation[], model?: string) => void;
  permitted?: string[];
  signal: AbortSignal;
};

export async function readGroqStream(body: ReadableStream<Uint8Array>, context: StreamContext): Promise<QuivraAIResponse> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let buffer = '';
  let output = '';
  let model: string | undefined;
  let citations: VerifiedCitation[] = [];
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const incomplete = {ok: false, errorCode: 'INCOMPLETE_STREAM', error: 'The answer stopped early. Retry to finish.'};
  const invalid = {ok: false, errorCode: 'INVALID_STREAM', error: 'The response was unreadable. Retry your question.'};
  context.signal.addEventListener('abort', cancel, {once: true});
  try {
    while (true) {
      context.signal.throwIfAborted();
      const { done, value } = await reader.read();
      context.signal.throwIfAborted();
      buffer += decoder.decode(value, {stream: !done});
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() ?? '';
      if (buffer.length > 1_000_000) return invalid;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const event = trimmed.slice(5).trim();
        if (!event) continue;
        if (event === '[DONE]') return output.trim() ? {ok: true, output, model, citations} : incomplete;
        let packet;
        try { packet = JSON.parse(event); } catch { return invalid; }
        if (!packet || packet.error) return invalid;
        if (typeof packet.model === 'string') model = packet.model;
        if (packet.quivra_citations !== undefined) {
          citations = readCitations(packet.quivra_citations, context.permitted);
          continue;
        }
        const choice = packet.choices?.[0];
        if (choice?.finish_reason === 'length') return { ...incomplete, error: 'The answer reached its token limit. Ask for a shorter response.' };
        const delta = choice?.delta?.content;
        if (delta == null || delta === '') continue;
        if (typeof delta !== 'string') return invalid;
        output += delta;
        context.onToken?.(output, citations, model);
      }
      if (done) return incomplete;
    }
  } finally {
    context.signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}
