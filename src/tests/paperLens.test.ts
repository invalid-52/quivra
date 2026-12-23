import { describe, expect, it, vi } from 'vitest';
import { filterAuthorizedKnowledge, runQuivraAI } from '../intelligence/quivraIntelligence';
import { readGroqStream } from '../intelligence/readGroqStream';
import { eligibleSource, sourceScope } from '../../supabase/functions/_shared/scope';
import { formatReferences, prepareTurn, safeHistory, searchPassages, taskDraft } from '../features/intelligence/lensTools';
import type { KnowledgeItem, Collection } from '../types/quivra';
import { DEFAULT_PREFERENCES } from '../utils/defaults';

vi.mock('../lib/supabase', () => ({
  supabase: null,
  requireSupabase: () => ({
    auth: {getSession: async () => ({data:{session:{access_token:'local-contract-test'}}})},
  }),
}));

const seed: KnowledgeItem = {
  id:'a', title:'Sketchbook', content:'ఆలోచన A wave of paper.', tags:['motion'],
  type:'note', status:'active', priority:'medium', pinned:false, createdAt:1, updatedAt:1, accessedAt:1, attachmentIds:[],
};
const citation = {id: 'a',title:'Sketchbook',type:'note'};
const settings = {...DEFAULT_PREFERENCES.ai, enabled:true, consentGranted:true};

describe('Cognitive Lens scope', () => {
  it('sends chat only without a source property and keeps an explicit selection separate on the wire', async () => {
    const requests: Array<{action:string,selectedItemIds?:string[]}> = [];
    const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
      requests.push(JSON.parse(String(init?.body)));
      return Response.json({error:'RATE_LIMITED'},{status:429});
    });
    try {
      const common = {settings, workspaceId:'test', prompt:'Test question'};
      const chat = await runQuivraAI({...common, action:'chat-only'});
      expect(chat.errorCode).toBe('RATE_LIMITED');
      await runQuivraAI({...common, action:'lens', selectedItemIds:['note']});
      await runQuivraAI({...common, action:'lens'});
      await runQuivraAI({...common, action:'chat-only', collectionId:'private'});
      expect(requests).toHaveLength(3);
      expect(requests[0]).not.toHaveProperty('selectedItemIds');
      expect(requests.map(body => sourceScope(body.selectedItemIds, body.action === 'chat-only')))
        .toEqual(['chat','selection','search']);
    } finally { request.mockRestore(); }
  });

  it('requires collection access before using selected knowledge', () => {
    const source = {ai_restricted:false, collection_id:'folder', collections:{ai_excluded:false}};
    expect(eligibleSource(source,'folder')).toBe(true);
    expect(eligibleSource(source,'different')).toBe(false);
    expect(eligibleSource({...source,ai_restricted:true})).toBe(false);
    expect(eligibleSource({...source,collections:null})).toBe(false);
    expect(eligibleSource({...source,collections:{ai_excluded:true}})).toBe(false);
    expect(eligibleSource({...source,collection_id:null,collections:null})).toBe(true);
    expect(filterAuthorizedKnowledge([{...seed,collectionId:'unknown'}],[])).toEqual([]);
  });

  it('distinguishes omitted, selected and explicitly empty scopes on both sides', async () => {
    const data = [seed, {...seed,id:'b'}];
    expect(sourceScope(undefined)).toBe('search');
    expect(sourceScope([])).toBe('empty');
    expect(sourceScope(undefined,true)).toBe('chat');
    expect(sourceScope(['a'],true)).toBe('empty');
    expect(sourceScope(['a'])).toBe('selection');
    expect(filterAuthorizedKnowledge(data,[])).toEqual(data);
    expect(filterAuthorizedKnowledge(data,[],['b'])).toEqual([data[1]]);
    expect(filterAuthorizedKnowledge(data,[],[])).toEqual([]);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const result = await runQuivraAI({settings, action:'lens', workspaceId:'test', prompt:'Find', selectedItemIds:[]});
      expect(result.errorCode).toBe('EMPTY_SELECTION');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally { fetchSpy.mockRestore(); }
  });

  it('uses only allowed excerpts and omits both halves of a turn after an exclusion', () => {
    const data = [seed, {...seed, id:'b', deletedAt:1}, {...seed,id:'c',aiRestricted:true},
      {...seed,id:'d',collectionId:'restricted'}, {...seed,id:'e',status:'trashed' as const}];
    const pool = filterAuthorizedKnowledge(data,[{id:'restricted',aiExcluded:true} as Collection]);
    expect(pool).toEqual([seed]);
    for (const term of ['#motion','sketchbook','ఆలోచన']) expect(searchPassages(pool,term)).toHaveLength(1);
    expect(searchPassages(pool,'no matches')).toEqual([]);
    const turn = prepareTurn([], 'What happened?', false);
    const messages = [turn.question, {...turn.answer,content:'Paper.',citations:[citation]}];
    expect(safeHistory(messages, new Set(['b']))).toEqual([]);
    expect(safeHistory(messages, new Set(['a']))).toHaveLength(2);
    expect(formatReferences('Tide [id:a] [id:b]',[citation])).toBe('Tide [1] [unverified]');
    expect(formatReferences('Tide [id:a]',[citation],true)).not.toContain('id:');
  });

  it('replaces only the final pair on retry, preserving IDs for idempotent upsert', () => {
    const one=prepareTurn([], 'First', false);
    const two=prepareTurn([one.question,one.answer], 'Second', false);
    const edited=prepareTurn([...two.previous,two.question,two.answer], 'Edited', true);
    expect(edited.previous).toEqual(two.previous);
    expect(edited.question.id).toBe(two.question.id);
    expect(edited.answer.id).toBe(two.answer.id);
    expect(edited.question.content).toBe('Edited');
    expect(taskDraft('Next steps\n- [ ] Review\n2. Share')).toBe('Review\nShare');
  });
});

function byteStream(source: string) {
  return new ReadableStream<Uint8Array>({start(controller){
    for (const b of new TextEncoder().encode(source)) controller.enqueue(Uint8Array.of(b));
    controller.close();
  }});
}
const successText = 'పేజీ 🌊';
const chunk = 'data: '+JSON.stringify({choices:[{delta:{content:successText}}]})+'\r\n\r\n';
describe('Groq streaming contract',()=>{
  it('handles UTF-8 split at every byte, CRLF, final events without newline and filtered sources', async()=>{
    const onToken = vi.fn();
    const metadata = 'data: '+JSON.stringify({model:'test',quivra_citations:[citation,{...citation,id:'b'}]})+'\n\n';
    const result = await readGroqStream(byteStream(metadata + chunk + 'data: [DONE]'),{
      signal:new AbortController().signal, onToken, permitted:['a'],
    });
    expect(result).toEqual({ok:true,model:'test',output:successText,citations:[citation]});
    expect(onToken).toHaveBeenCalledExactlyOnceWith(successText,[citation],'test');
  });
  it('rejects partial, truncated and corrupt responses', async()=>{
    for (const raw of [chunk, chunk+'data: {broken', 'data: [DONE]',chunk+'data: {"error":{}}\n\ndata: [DONE]']) {
      expect((await readGroqStream(byteStream(raw),{signal:new AbortController().signal})).ok).toBe(false);
    }
  });
  it('aborts pending reads and never reports cancelled output as success', async()=>{
    const c = new AbortController();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({cancel});
    const result = readGroqStream(body,{signal:c.signal});
    c.abort();
    await expect(result).rejects.toMatchObject({name:'AbortError'});
    expect(cancel).toHaveBeenCalledOnce();
    const stopped = await runQuivraAI({settings, workspaceId:'test',action:'lens',prompt:'Stop',signal:c.signal});
    expect(stopped.errorCode).toBe('CANCELLED');
  });
});
