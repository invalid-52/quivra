import { requireSupabase } from '../../lib/supabase';

export type Kind = 'text' | 'links' | 'code' | 'markdown' | 'json';
export interface Entry {
  content: string;
  kind: Kind;
  language: string;
}
export interface RecordInfo {
  id: string;
  title: string;
  created_at: string;
  expires_at: string;
  maximum: number | null;
  used: number;
  revoked: boolean;
  protected: boolean;
  kinds: Kind[];
}
export const emptyEntry: Entry = { content: '', language: '', kind: 'text' };
export function safeLink(value: string) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function detect(content: string): Kind {
  const value = content.trim();
  if (!value) return 'text';
  if (value.split(/\s+/).every((s) => safeLink(s))) return 'links';
  if (/^[{[]/.test(value))
    try {
      JSON.parse(value);
      return 'json';
    } catch {
      /* Continue with text detection. */
    }
  if (/^(?:const |let |function |class |def |import |SELECT |#!)/im.test(value))
    return 'code';
  if (/^(?:#{1,6} |[-*] |\x60\x60\x60|> )/m.test(value)) return 'markdown';
  return 'text';
}
export function formatCode(value: string) {
  const raw = value
    .trim()
    .toUpperCase()
    .replace(/^QVR[-\s]?/, '')
    .replace(/[-\s]/g, '')
    .slice(0, 12);
  return raw ? 'QVR-' + (raw.match(/.{1,4}/g) || []).join('-') : '';
}
export async function relayRequest<T>(
  op: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const client = requireSupabase();
  const session =
    op === 'retrieve' ? null : (await client.auth.getSession()).data.session;
  if (op !== 'retrieve' && !session)
    throw Error('Sign in to create or manage a Relay.');
  const response = await fetch(
    import.meta.env.VITE_SUPABASE_URL + '/functions/v1/relay',
    {
      method: 'POST',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(30000),
      headers: {
        'Content-Type': 'application/json',
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}),
      },
      body: JSON.stringify({ op, ...body }),
    },
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.message || 'Relay request failed.');
  return result;
}

// Workspace snapshots travel only in memory until the sender confirms publication.
let draft: { title: string; content: string } | null = null;
export function shareSnapshot(title: string, content: string) {
  draft = { title, content };
  history.pushState({}, '', '/relay?create');
  window.dispatchEvent(new PopStateEvent('popstate'));
}
export const currentDraft = () => draft;
export const clearDraft = () => {
  draft = null;
};
export function downloadText(content: string, name: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: 'text/plain;charset=utf-8' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
