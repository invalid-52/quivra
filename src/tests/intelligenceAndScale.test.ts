import { describe, expect, it } from 'vitest';
import { parseQuickCaptureInput } from '../features/capture/captureParser';
import { searchKnowledgeItems } from '../features/search/searchEngine';
import { analyzeWorkspaceInsights, computeSynapseSuggestionsForItem } from '../intelligence/synapse';
import { buildKnowledgeGraph } from '../features/atlas/graphLayout';
import { DEFAULT_PREFERENCES } from '../utils/defaults';
import { bulkPutItems, loadWorkspaceSnapshot, resetDbConnectionForTest } from '../storage/db';
import type { Collection, KnowledgeItem } from '../types/quivra';

describe('Capture Parser, Search, Synapse & 5,000-Item Scalability', () => {
  it('parses slash commands, shorthand tags, collections, dates, and type heuristics', () => {
    const ideaParsed = parseQuickCaptureInput('/idea Build spatial memory map #cartography @Systems !2026-12-20');
    expect(ideaParsed.slashType).toBe('idea');
    expect(ideaParsed.tags).toContain('cartography');
    expect(ideaParsed.collectionHint).toBe('Systems');
    expect(ideaParsed.dateHint).toBe('2026-12-20');

    const urlParsed = parseQuickCaptureInput('https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API');
    expect(urlParsed.suggestedType).toBe('link');
    expect(urlParsed.url).toContain('developer.mozilla.org');

    const taskParsed = parseQuickCaptureInput('- [ ] Audit accessibility\n- [x] Verify contrast');
    expect(taskParsed.suggestedType).toBe('task');
    expect(taskParsed.checklist?.length).toBe(2);
  });

  it('produces explainable Synapse suggestions and detects duplicates and tag consolidations', () => {
    const now = Date.now();
    const cols: Collection[] = [
      { id: 'c1', name: 'ML Lab', description: '', icon: 'compass', color: '#69E6CF', createdAt: now, updatedAt: now },
    ];
    const items: KnowledgeItem[] = [
      {
        id: 'i1',
        type: 'note',
        title: 'Gradient Boosting Notes',
        content: 'Classification trees and python scikit learn pipelines for tabular datasets.',
        tags: ['Python', 'Classification', 'Research'],
        collectionId: 'c1',
        status: 'active',
        priority: 'medium',
        pinned: false,
        attachmentIds: [],
        createdAt: now,
        updatedAt: now,
        accessedAt: now,
      },
      {
        id: 'i2',
        type: 'note',
        title: 'Random Forest Experiments',
        content: 'Evaluating classification metrics in python research notebooks.',
        tags: ['python', 'Classification', 'Research'],
        collectionId: 'c1',
        status: 'active',
        priority: 'medium',
        pinned: false,
        attachmentIds: [],
        createdAt: now,
        updatedAt: now,
        accessedAt: now,
      },
    ];

    const suggestions = computeSynapseSuggestionsForItem(items[0], items, [], cols, new Set());
    expect(suggestions.length).toBe(1);
    expect(suggestions[0].reasons.some((r) => r.includes('Shared tag'))).toBe(true);

    const insights = analyzeWorkspaceInsights(items, [], cols);
    expect(insights.tagConsolidations.some((tc) => tc.canonical === 'python')).toBe(true);
  });

  it('handles 5,000 synthetic knowledge items smoothly across storage, search, and graph capping', async () => {
    resetDbConnectionForTest();
    const now = Date.now();
    const synthetic: KnowledgeItem[] = [];
    const topics = ['cartography', 'typescript', 'indexeddb', 'neural', 'synthesis', 'katex', 'security'];

    for (let i = 0; i < 5000; i++) {
      const topic = topics[i % topics.length];
      synthetic.push({
        id: `syn_${i}`,
        type: i % 5 === 0 ? 'idea' : i % 3 === 0 ? 'snippet' : 'note',
        title: `Synthetic Knowledge Node ${i} — ${topic}`,
        content: `Detailed synthetic text payload #${i} exploring ${topic}, deterministic indexing, and scalable retrieval.`,
        tags: [topic, `batch-${i % 20}`],
        status: i % 10 === 0 ? 'inbox' : 'active',
        priority: i % 50 === 0 ? 'high' : 'medium',
        pinned: i < 5,
        attachmentIds: [],
        createdAt: now - i * 60_000,
        updatedAt: now - i * 30_000,
        accessedAt: now - i * 30_000,
      });
    }

    await bulkPutItems(synthetic);
    const snap = await loadWorkspaceSnapshot();
    expect(snap.items.length).toBeGreaterThanOrEqual(5000);

    const t0 = performance.now();
    const hits = searchKnowledgeItems(snap.items, snap.collections, 'type:idea tag:cartography deterministic', { limit: 50 });
    const searchDuration = performance.now() - t0;

    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.item.type === 'idea')).toBe(true);
    expect(searchDuration).toBeLessThan(500);

    const g0 = performance.now();
    const graph = buildKnowledgeGraph(snap.items, snap.collections, snap.links, DEFAULT_PREFERENCES, {
      perspective: 'constellation',
      focusItemId: null,
      typeFilter: 'all',
      collectionFilter: 'all',
      depth: 1,
      maxNodes: 90,
      includeSuggested: true,
      searchQuery: '',
    });
    const graphDuration = performance.now() - g0;

    expect(graph.totalCandidates).toBeGreaterThanOrEqual(5000);
    expect(graph.nodes.length).toBe(90);
    expect(graphDuration).toBeLessThan(500);
  });
});
