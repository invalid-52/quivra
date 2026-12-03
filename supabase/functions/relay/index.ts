import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  authenticateRequest,
  jsonResponse,
  serveWorkspaceFunction,
} from '../_shared/security.ts';

const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, secret, {
  auth: { persistSession: false },
});
const enc = new TextEncoder();
const key = crypto.subtle.importKey(
  'raw',
  enc.encode(secret),
  { name: 'HMAC', hash: 'SHA-256' },
  false,
  ['sign'],
);
const kinds = new Set(['text', 'links', 'markdown', 'code', 'json']);
const actions = new Set([
  'create',
  'retrieve',
  'list',
  'revoke',
  'rotate',
  'delete',
]);
const maxBody = 420_000; // JSON escaping can expand a byte to six ASCII characters.

async function readBody(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw Error();
  const buffer = new Uint8Array(maxBody);
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (size + value.length > maxBody) {
      await reader.cancel();
      throw new RangeError();
    }
    buffer.set(value, size);
    size += value.length;
  }
  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)),
  );
}

serveWorkspaceFunction(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ message: 'Use POST.' }, 405);
  let input;
  try {
    input = await readBody(req);
  } catch (e) {
    return jsonResponse(
      { message: 'Invalid or oversized request.' },
      e instanceof RangeError ? 413 : 400,
    );
  }
  if (!input || !actions.has(input.op))
    return jsonResponse({ message: 'Unknown Relay action.' }, 400);
  const { op } = input;
  let actor = null;
  if (op !== 'retrieve') {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    actor = auth.user.id;
  }
  const password = input.password ?? '';
  if (
    typeof password !== 'string' ||
    enc.encode(password).length > 72 ||
    password.includes('\0')
  )
    return jsonResponse(
      { message: 'Use a password of at most 72 bytes.' },
      400,
    );
  let payload: Record<string, unknown> = {};
  if (op === 'create') {
    const { items, title, minutes, maximum } = input;
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 120 ||
      ![5, 15, 60, 1440, 10080].includes(minutes) ||
      (maximum != null &&
        (!Number.isInteger(maximum) || maximum < 1 || maximum > 1000)) ||
      !Array.isArray(items) ||
      items.length < 1 ||
      items.length > 20
    )
      return jsonResponse(
        { message: 'Check title, entries and access settings.' },
        400,
      );
    let bytes = 0;
    const clean = [];
    for (const item of items) {
      if (
        !item ||
        !kinds.has(item.kind) ||
        typeof item.content !== 'string' ||
        !item.content.trim() ||
        item.content.includes('\0') ||
        typeof (item.language ?? '') !== 'string' ||
        (item.language ?? '').length > 30
      )
        return jsonResponse({ message: 'Invalid clipboard entry.' }, 400);
      bytes += enc.encode(item.content).length;
      clean.push({
        kind: item.kind,
        content: item.content,
        language: item.language ?? '',
      });
    }
    if (bytes > 65536)
      return jsonResponse({ message: 'Clipboard exceeds 64 KiB.' }, 413);
    payload = {
      title: title.trim(),
      minutes,
      maximum: maximum ?? null,
      password,
      items: clean,
    };
  } else if (op === 'retrieve')
    payload = {
      code: typeof input.code === 'string' ? input.code.slice(0, 100) : '',
      password,
    };
  else if (op !== 'list') {
    if (
      typeof input.id !== 'string' ||
      !/^\w{8}-(\w{4}-){3}\w{12}$/.test(input.id)
    )
      return jsonResponse({ message: 'Invalid Relay identifier.' }, 400);
    payload = { id: input.id };
  }
  const address =
    req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'shared';
  const signature = await crypto.subtle.sign(
    'HMAC',
    await key,
    enc.encode(address),
  );
  const client_key = Array.from(new Uint8Array(signature), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  const { data, error } = await admin.rpc('quivra_relay', {
    op,
    actor,
    client_key,
    payload,
  });
  if (error)
    return jsonResponse({ message: 'Relay service unavailable.' }, 503);
  if (data.error) return jsonResponse({ message: data.error }, data.status);
  return jsonResponse(data);
});
