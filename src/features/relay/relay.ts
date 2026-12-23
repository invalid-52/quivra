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
  if (!/^https?:\/\/[^\s\\]+$/i.test(value)) return null;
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
  let input = value.trim();
  if (input.includes(':') || input.includes('#') || input.includes('/')) {
    try {
      const url = new URL(input);
      if (![location.origin,'https://quivra-seven.vercel.app'].includes(url.origin) ||
          url.username || url.password || url.search || !/^\/relay\/?$/.test(url.pathname) ||
          !url.hash || /[\\\s]/.test(input)) return '';
      input = url.hash.slice(1);
    } catch { return ''; }
  }
  input = input.toUpperCase();
  // Keep partially typed prefixes editable, including when backspacing.
  if ('QVR-'.startsWith(input)) return input;
  const compact = input.replace(/[-\s]/g, '');
  const prefixed =
    /^QVR[-\s]/.test(input) ||
    (compact.startsWith('QVR') && compact.length !== 12);
  const raw = prefixed ? compact.slice(3) : compact;
  if (raw.length > 12) return input;
  return raw ? 'QVR-' + (raw.match(/.{1,4}/g) || []).join('-') : '';
}

export const validCode = (value: string) =>
  /^QVR-(?:[2-9A-HJ-NP-Z]{4}-){2}[2-9A-HJ-NP-Z]{4}$/.test(value);

function isValidResponse(op: string, value: unknown) {
  if (!value || typeof value !== 'object') return false;
  if (op === 'create' || op === 'rotate')
    return (
      'code' in value &&
      typeof value.code === 'string' &&
      validCode(value.code) &&
      'id' in value &&
      typeof value.id === 'string'
    );
  if (op === 'retrieve')
    return (
      'title' in value &&
      typeof value.title === 'string' &&
      'items' in value &&
      Array.isArray(value.items) &&
      value.items.length > 0 &&
      value.items.length <= 20 &&
      value.items.every(
        (item) =>
          typeof item?.content === 'string' &&
          typeof item.language === 'string' &&
          ['text', 'code', 'markdown', 'links', 'json'].includes(item.kind),
      )
    );
  if (op === 'list')
    return (
      'records' in value &&
      Array.isArray(value.records) &&
      value.records.every(
        (record) =>
          typeof record?.id === 'string' &&
          typeof record.title === 'string' &&
          Array.isArray(record.kinds),
      )
    );
  return 'ok' in value && value.ok === true;
}

export async function relayRequest<T>(
  op: string,
  body: Record<string, unknown> = {},
  ownerId?: string,
): Promise<T> {
  if (!navigator.onLine) throw Error('You’re offline. Reconnect to use Relay.');
  const client = requireSupabase();
  const session =
    op === 'retrieve' ? null : (await client.auth.getSession()).data.session;
  if (op !== 'retrieve' && (!session || session.user.id !== ownerId))
    throw Error('Your account changed. Sign in again before continuing.');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(
      import.meta.env.VITE_SUPABASE_URL.trim() + '/functions/v1/relay',
      {
        method: 'POST',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY.trim(),
          ...(session
            ? { Authorization: 'Bearer ' + session.access_token }
            : {}),
        },
        body: JSON.stringify({ op, ...body }),
      },
    );
    const result = await response.json().catch(() => null);
    if (response.status === 401)
      throw Error('Your session has expired. Sign in again.');
    if (response.status === 429)
      throw Error(result?.message || 'Too many requests. Try again later.');
    if (!response.ok)
      throw Error(result?.message || 'Relay is unavailable. Try again later.');
    if (!isValidResponse(op, result))
      throw Error(
        'Relay returned an incomplete response. Check the transfer before retrying.',
      );
    return result;
  } catch (error) {
    if (controller.signal.aborted || error instanceof TypeError) {
      const hint =
        op === 'create' || op === 'rotate'
          ? 'Check My Relays before trying again.'
          : 'Check your connection and try again.';
      throw Error('Relay could not confirm the request. ' + hint);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

// Workspace snapshots travel only in memory until the sender confirms publication.
let draft: { title: string; content: string } | null = null;
export function snapshotText(value:string) {
  return value
    .replace(/!\[[^\]\n]*\]\(data:[^)\n]*\)/gi,'[embedded file omitted]')
    .replace(/\bdata:[^\s;,]+;base64,[a-z\d+/=]+/gi,'[embedded file omitted]')
    .replace(/https?:\/\/[^\s<>)]*\/storage\/v1\/object\/(?:sign|authenticated)\/[^\s<>)]*/gi,'[private link omitted]')
    .replace(/(?:file:\/\/\/|[A-Za-z]:\\(?:Users|Documents and Settings)\\)[^\n)]*/gi,'[local path omitted]');
}
export function shareSnapshot(title: string, content: string) {
  draft = { title:snapshotText(title), content:snapshotText(content) };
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
