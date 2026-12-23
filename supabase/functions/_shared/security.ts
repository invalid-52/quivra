import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const origins = new Set([
  'https://quivra-seven.vercel.app', 'http://localhost:5173', 'http://127.0.0.1:5173',
  'http://127.0.0.1:4173', 'http://localhost:4173',
]);

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

export function validSourceScope(scope: { workspaceId: string; collectionId?: string; selectedItemIds?: string[] }) {
  return isUuid(scope.workspaceId) &&
    (scope.collectionId === undefined || isUuid(scope.collectionId)) &&
    (scope.selectedItemIds === undefined || (Array.isArray(scope.selectedItemIds) &&
      scope.selectedItemIds.length <= 10 && scope.selectedItemIds.every(isUuid)));
}

export async function readBody(req: Request, maxBody = 196_608) {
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
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)));
}

export function serveWorkspaceFunction(handle: (request: Request) => Promise<Response>) {
  Deno.serve(async request => {
    const origin = request.headers.get('Origin');
    if (origin && !origins.has(origin)) return jsonResponse({error:'ORIGIN_DENIED', message:'Origin is not authorized.'}, 403);
    let response: Response;
    try {
      response = request.method === 'OPTIONS' ? new Response(null, {status:204}) : await handle(request);
    } catch {
      response = jsonResponse({error:'SERVICE_ERROR', message:'The workspace service could not complete this request.'}, 500);
    }
    for (const [key, value] of Object.entries(corsHeaders)) response.headers.set(key, value);
    if (origin) response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Vary', 'Origin');
    return response;
  });
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(status >= 400 ? { ...(body as object), requestId: crypto.randomUUID() } : body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function authenticateRequest(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return { error: jsonResponse({ error: 'UNAUTHORIZED', message: 'Missing bearer authorization token.' }, 401) };
  }

  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) {
    return { error: jsonResponse({ error: 'UNAUTHORIZED', message: 'Empty bearer authorization token.' }, 401) };
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '';
  if (!supabaseUrl || !supabaseAnonKey) {
    return { error: jsonResponse({ error: 'SERVER_MISCONFIGURED', message: 'Supabase Edge Function environment missing URL or anon key.' }, 500) };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
  if (userErr || !userData?.user || userData.user.is_anonymous) {
    return { error: jsonResponse({ error: 'UNAUTHORIZED', message: 'Invalid or expired session token.' }, 401) };
  }

  return { supabase, user: userData.user };
}

export async function verifyWorkspaceAccess(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  if (!workspaceId || typeof workspaceId !== 'string') return false;
  const { data, error } = await supabase
    .from('workspaces')
    .select('id, owner_id')
    .eq('id', workspaceId)
    .eq('owner_id', userId)
    .maybeSingle();

  return !error && Boolean(data);
}
