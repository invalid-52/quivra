import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(status >= 400 ? { ...(body as object), requestId: crypto.randomUUID() } : body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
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
  if (userErr || !userData?.user) {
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
