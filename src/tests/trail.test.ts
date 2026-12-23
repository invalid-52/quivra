import { describe, expect, it } from 'vitest';
import { findTrail, type TrailOptions } from '../features/atlas/trail';
import { buildKnowledgeGraph, type BuildGraphOptions, type GraphEdge } from '../features/atlas/graphLayout';
import { clearPlace, pendingPlace, pickConnection, queuePlace, readPlace, resolveSources, savePlace } from '../features/threads/threadState';
import type { KnowledgeItem, KnowledgeLink, Collection } from '../types/quivra';
import { DEFAULT_PREFERENCES } from '../utils/defaults';

const nodes = ['A','B','C','D'].map(id => ({id}));
function edge(id: string, kind: GraphEdge['kind'] = 'explicit'): GraphEdge {
  return {id, source: id[0], target: id[1], kind, label: id === 'CB' ? 'contradicts' : 'references'};
}
const edges = [edge('AB'), edge('CB'), edge('AC','suggested'), edge('CD','collection-member')];
const trail = (to: string, options?: TrailOptions) => findTrail(nodes, edges, 'A', to, options);

describe('Paper Atlas trail reference cases', () => {
  it('walks saved links without reversing the meaning of a contradiction', () => {
    expect(trail('C')?.map(s => [s.edge.id, s.reverse, s.edge.label])).toEqual([
      ['AB',false,'references'], ['CB',true,'contradicts'],
    ]);
  });
  it('includes suggestions only on request', () => {
    expect(trail('C',{suggestions:true})?.[0].edge.kind).toBe('suggested');
  });
  it('allows collection membership separately', () => {
    expect(trail('D')).toBeNull();
    expect(trail('D',{membership:true})).toHaveLength(3);
  });
  it('does not bridge a hidden or missing note', () => {
    expect(findTrail(nodes.filter(n => n.id !== 'B'), edges, 'A','C')).toBeNull();
    expect(trail('E')).toBeNull();
  });
  it('checks the step limit', () => {
    expect(trail('C',{maxSteps:1})).toBeNull();
  });
  it('terminates cycles and identical endpoints', () => {
    expect(trail('A')).toEqual([]);
    expect(findTrail(nodes,['AA','AB','BC','CA'].map(id => edge(id)), 'A','D')).toBeNull();
  });
  it('keeps stable routes after edge reordering', () => {
    const candidates = ['AD','DC','AB','BC'].map(id => edge(id));
    expect(findTrail(nodes,candidates,'A','C')).toEqual(findTrail(nodes,candidates.reverse(),'A','C'));
  });
});

function note(id: string, extra?: Partial<KnowledgeItem>): KnowledgeItem {
  return {id, title: id, type:'note', content:'Example', tags:[], pinned:false, priority:'medium', status:'active', attachmentIds:[],
    createdAt:1, accessedAt:1, updatedAt:1, ...extra};
}

const links: KnowledgeLink[] = [
  {id:'AB',sourceId:'A',targetId:'B',relationType:'references',createdAt:3},
  {id:'CB',sourceId:'C',targetId:'B',relationType:'contradicts',createdAt:4},
];
const options: BuildGraphOptions = {typeFilter:'all',collectionFilter:'all',includeSuggested:false,maxNodes:90,depth:1,
  perspective:'constellation',focusItemId:null,searchQuery:''};

describe('Trails, threads and local discovery', () => {
  it('recomputes paths when a bridge is hidden, including by a title or tag filter', () => {
    const visible = [note('A',{tags:['keep']}), note('B'), note('C',{tags:['keep']})];
    const filtered = buildKnowledgeGraph(visible, [], links, DEFAULT_PREFERENCES, {...options, searchQuery:'#keep'});
    expect(filtered.nodes).toHaveLength(2);
    expect(findTrail(filtered.nodes, filtered.edges, 'A','C')).toBeNull();
    for (const removed of [note('B',{status:'trashed'}), note('B',{status:'archived'}),note('B',{deletedAt:12})]) {
      const items = [visible[0], removed, visible[2]];
      const graph = buildKnowledgeGraph(items, [], links, DEFAULT_PREFERENCES, options);
      expect(graph.edges).toHaveLength(0);
      expect(findTrail(graph.nodes, graph.edges, 'A','C')).toBeNull();
      expect(resolveSources({itemIds:['A','B']}, items)[1]).toBeNull();
      expect(pickConnection(items, links, new Set(), false)).toBeNull();
    }
  });
  it('builds membership trails outside hierarchy without saving connections', () => {
    const collection: Collection = {id:'X', name:'Lab', icon:'layers',color:'#194ca0',description:'',createdAt:1,updatedAt:1};
    const items = ['A','C'].map(id => note(id,{collectionId:'X'}));
    const graph = buildKnowledgeGraph(items,[collection],[],DEFAULT_PREFERENCES,{...options, includeMembership:true});
    expect(findTrail(graph.nodes,graph.edges,'A','C')).toBeNull();
    expect(findTrail(graph.nodes,graph.edges,'A','C',{membership:true})?.map(s => s.to)).toEqual(['X','C']);
    expect(graph.edges.every(e => e.kind === 'collection-member')).toBe(true);
  });
  it('keeps saved places local to their owner without copying a note into storage', () => {
    const place = {view:'studio', mode:'split', next:'Compare tomorrow', selectionStart:35, selectionEnd:42, windowScroll:360, editorScroll:96, paneScroll:0} as const;
    expect(savePlace('alice','thread',place)).toBe(true);
    expect(readPlace('bob','thread')).toBeNull();
    expect(readPlace('alice','thread')).toEqual(place);
    queuePlace('alice',['A','B'],place);
    expect(pendingPlace('bob','studio')).toBeNull();
    expect(pendingPlace('alice','atlas')).toBeNull();
    const request = pendingPlace('alice','studio');
    expect(request?.itemIds).toEqual(['A','B']);
    clearPlace(request!);
    expect(pendingPlace('alice','studio')).toBeNull();
  });
  it('ranks an older note with actual tag overlap and honors dismissed links and age', () => {
    const items = [note('A',{tags:['motion']}), note('C',{tags:['Motion'],accessedAt:50}), note('B',{updatedAt:120})];
    expect(pickConnection(items,[],new Set(),true,20)).toMatchObject({anchor:{id:'A'},other:{id:'C'},reason:'Both tagged #motion'});
    expect(pickConnection(items,[],new Set(['A::C']),true,20)).toBeNull();
    expect(pickConnection(items,[],new Set(),true,0)).toBeNull();
    expect(pickConnection(items,[],new Set(),false)).toBeNull();
  });
});
