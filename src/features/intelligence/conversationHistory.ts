import { requireSupabase } from '../../lib/supabase';
import type { LensMode, VerifiedCitation } from '../../intelligence/quivraIntelligence';
import type { Json } from '../../types/database';

export interface LensMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: VerifiedCitation[];
  model?: string;
}

export async function listConversations(workspaceId: string) {
  const {data, error} = await requireSupabase().from('ai_conversations')
    .select('id,title,mode,context_item_ids,pinned,archived').eq('workspace_id', workspaceId)
    .is('deleted_at', null).order('pinned',{ascending:false}).order('updated_at', {ascending:false}).limit(200);
  if (error) throw error;
  return data;
}

export async function readConversation(workspaceId: string, conversationId: string): Promise<LensMessage[]> {
  const {data, error} = await requireSupabase().from('ai_messages')
    .select('id,role,content,citations,model,created_at').eq('workspace_id', workspaceId)
    .eq('conversation_id', conversationId).order('created_at', {ascending:false}).limit(100);
  if (error) throw error;
  return data.reverse().flatMap(row => row.role !== 'assistant' && row.role !== 'user' ? [] : [{
    id: row.id, role: row.role, content: row.content, model: row.model ?? undefined,
    citations: Array.isArray(row.citations) ? row.citations.filter((c): c is {id:string; title:string; type:string} =>
      !!c && typeof c === 'object' && !Array.isArray(c) && typeof c.id === 'string' && typeof c.title === 'string' && typeof c.type === 'string') : [],
  }]);
}

export async function saveConversationTurn(params: {
  workspaceId: string; ownerId: string; id: string; title: string; mode: LensMode;
  contextIds: string[]; question: LensMessage; answer: LensMessage;
}) {
  const client = requireSupabase();
  const scope = {workspace_id: params.workspaceId, owner_id: params.ownerId};
  const parent = await client.from('ai_conversations').upsert({
    ...scope, id:params.id, title:params.title.slice(0,90), mode:params.mode, context_item_ids:params.contextIds,
  });
  if (parent.error) throw parent.error;
  const now = Date.now();
  const pair = [params.question, params.answer].map((msg, index) => ({
    ...scope, conversation_id:params.id, id:msg.id, role:msg.role, content:msg.content,
    citations:(msg.citations ?? []) as unknown as Json[], model:msg.model ?? null,
    created_at:new Date(now + index).toISOString(),
  }));
  const saved = await client.from('ai_messages').upsert(pair);
  if (saved.error) throw saved.error;
}

export async function organizeConversation(workspaceId:string,id:string,change:{title?:string;pinned?:boolean;archived?:boolean;deleted_at?:string}){
  const {error}=await requireSupabase().from('ai_conversations').update(change).eq('workspace_id',workspaceId).eq('id',id).select('id').single();
  if(error)throw error;
}
