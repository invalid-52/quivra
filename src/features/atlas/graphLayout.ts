import type { Collection, KnowledgeItem, KnowledgeLink, WorkspacePreferences } from '../../types/quivra';
import { computeSynapseSuggestionsForItem } from '../../intelligence/synapse';
import { resolveTypeMeta } from '../../utils/defaults';

export type AtlasPerspective = 'constellation' | 'cluster' | 'orbit' | 'hierarchy';

export interface GraphNode {
  id: string;
  kind: 'item' | 'collection';
  label: string;
  color: string;
  shape: string;
  x: number;
  y: number;
  radius: number;
  degree: number;
  item?: KnowledgeItem;
  collection?: Collection;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'explicit' | 'collection-member' | 'suggested';
  label: string;
  reason?: string;
  linkId?: string;
}

export interface BuildGraphOptions {
  perspective: AtlasPerspective;
  focusItemId: string | null;
  typeFilter: string;
  collectionFilter: string;
  afterDate?: string;
  depth: 1 | 2;
  maxNodes: number;
  includeSuggested: boolean;
  includeMembership?: boolean;
  searchQuery: string;
}

export function buildKnowledgeGraph(
  items: KnowledgeItem[],
  collections: Collection[],
  links: KnowledgeLink[],
  preferences: WorkspacePreferences,
  options: BuildGraphOptions,
): { nodes: GraphNode[]; edges: GraphEdge[]; totalCandidates: number } {
  const activeItems = items.filter((i) => i.status !== 'trashed' && i.status !== 'archived' && !i.deletedAt);
  const query = options.searchQuery.trim().toLowerCase();
  const afterMs = options.afterDate ? Date.parse(options.afterDate) : NaN;

  let filtered = activeItems.filter((item) => {
    if (query && ![item.title, ...item.tags.map(tag => '#' + tag)].some(s => s.toLowerCase().includes(query))) return false;
    if (options.typeFilter !== 'all' && item.type !== options.typeFilter) return false;
    if (options.collectionFilter !== 'all' && item.collectionId !== options.collectionFilter) return false;
    if (!Number.isNaN(afterMs) && item.createdAt < afterMs) return false;
    return true;
  });

  const totalCandidates = filtered.length;

  // For Orbit mode or focused graph, restrict to neighborhood of focusItemId
  const explicitNeighbors = new Map<string, Set<string>>();
  const allowed = new Set(filtered.map(i => i.id));
  for (const l of links) {
    if (!allowed.has(l.sourceId) || !allowed.has(l.targetId)) continue;
    if (!explicitNeighbors.has(l.sourceId)) explicitNeighbors.set(l.sourceId, new Set());
    if (!explicitNeighbors.has(l.targetId)) explicitNeighbors.set(l.targetId, new Set());
    explicitNeighbors.get(l.sourceId)!.add(l.targetId);
    explicitNeighbors.get(l.targetId)!.add(l.sourceId);
  }

  const centerItem =
    (options.focusItemId ? filtered.find((i) => i.id === options.focusItemId) : null) ??
    filtered[0] ??
    null;

  if (options.perspective === 'orbit' && centerItem) {
    const hop1 = explicitNeighbors.get(centerItem.id) ?? new Set<string>();
    const hop2 = new Set<string>();
    if (options.depth === 2) {
      for (const n1 of hop1) {
        for (const n2 of explicitNeighbors.get(n1) ?? []) {
          if (n2 !== centerItem.id) hop2.add(n2);
        }
      }
    }
    const allowedIds = new Set<string>([centerItem.id, ...hop1, ...hop2]);
    // Also add items sharing tags with center so Orbit is rich even before explicit links
    const centerTags = new Set(centerItem.tags.map((t) => t.toLowerCase()));
    for (const candidate of filtered) {
      if (allowedIds.size >= options.maxNodes) break;
      if (candidate.tags.some((t) => centerTags.has(t.toLowerCase()))) {
        allowedIds.add(candidate.id);
      }
    }
    filtered = filtered.filter((i) => allowedIds.has(i.id));
  }

  // Prioritize pinned, focused, and recently updated items if workspace exceeds maxNodes
  const prioritized = [...filtered].sort((a, b) => {
    if (a.id === options.focusItemId) return -1;
    if (b.id === options.focusItemId) return 1;
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });

  const visibleItems = prioritized.slice(0, options.maxNodes);
  const visibleIdSet = new Set(visibleItems.map((i) => i.id));

  const edges: GraphEdge[] = [];
  const degreeMap = new Map<string, number>();

  for (const l of links) {
    if (visibleIdSet.has(l.sourceId) && visibleIdSet.has(l.targetId)) {
      edges.push({
        id: l.id,
        source: l.sourceId,
        target: l.targetId,
        kind: 'explicit',
        label: l.relationType,
        reason: l.note,
        linkId: l.id,
      });
      degreeMap.set(l.sourceId, (degreeMap.get(l.sourceId) ?? 0) + 1);
      degreeMap.set(l.targetId, (degreeMap.get(l.targetId) ?? 0) + 1);
    }
  }

  // Add Synapse-suggested edges for the focused item (or top items) when enabled
  if (options.includeSuggested && preferences.synapseEnabled && visibleItems.length > 1) {
    const dismissed = new Set(preferences.dismissedSuggestions);
    const anchors = visibleItems.slice(0, 6);
    const seenPairs = new Set<string>();
    for (const anchor of anchors) {
      const sugs = computeSynapseSuggestionsForItem(anchor, visibleItems, links, collections, dismissed, 3);
      for (const s of sugs) {
        if (!visibleIdSet.has(s.targetId)) continue;
        const pair = [anchor.id, s.targetId].sort().join('::');
        if (seenPairs.has(pair)) continue;
        seenPairs.add(pair);
        edges.push({
          id: `sug_${pair}`,
          source: anchor.id,
          target: s.targetId,
          kind: 'suggested',
          label: 'Synapse suggestion',
          reason: s.sharedTags.length ? 'Both tagged ' + s.sharedTags.slice(0, 3).join(', ') + '.' : s.reasons.join(' · '),
        });
      }
    }
    // Keep larger maps sparse. Each tag forms a chain instead of a complete graph.
    const previousByTag = new Map<string, string>();
    for (const item of visibleItems) {
      for (const tag of item.tags) {
        const lower = tag.trim().toLowerCase();
        const prev = previousByTag.get(lower);
        previousByTag.set(lower, item.id);
        if (!lower || !prev || prev === item.id || explicitNeighbors.get(prev)?.has(item.id)) continue;
        const pair = [prev, item.id].sort().join('::');
        if (!dismissed.has(pair) && !seenPairs.has(pair)) {
          seenPairs.add(pair);
          edges.push({id: 'sug_' + pair, kind: 'suggested', source: prev, target: item.id,
            label: 'Shared tag', reason: 'Both tagged ' + tag + '.'});
        }
      }
    }
  }

  const width = 920;
  const height = 560;
  const cx = width / 2;
  const cy = height / 2;

  const nodes: GraphNode[] = [];
  function appendCollections(points: GraphNode[]) {
    if (!options.includeMembership) return;
    const grouped = new Map<string, GraphNode[]>();
    for (const n of points) {
      const id = n.item?.collectionId;
      if (!id) continue;
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id)!.push(n);
    }
    for (const collection of collections) {
      const members = grouped.get(collection.id);
      if (!members) continue;
      const x = members.reduce((sum, p) => sum + p.x, 0) / members.length;
      const y = members.reduce((sum, p) => sum + p.y, 0) / members.length;
      points.push({id: collection.id, kind: 'collection', collection, label: collection.name,
        color: collection.color, shape: 'hexagon', x: Math.min(width - 90, x + 70),
        y: Math.max(35, y - 90), radius: 17, degree: members.length});
      for (const child of members) {
        edges.push({id: 'hier_' + collection.id + '_' + child.id, kind: 'collection-member',
          source: collection.id, target: child.id, label: 'contains'});
      }
    }
  }

  if (options.perspective === 'hierarchy') {
    const usedCols = collections.filter((c) => visibleItems.some((i) => i.collectionId === c.id));
    const colSpacing = width / Math.max(1, usedCols.length + 1);

    usedCols.forEach((col, cIdx) => {
      const x = (cIdx + 1) * colSpacing;
      const y = 95;
      nodes.push({
        id: col.id,
        kind: 'collection',
        label: col.name,
        color: col.color,
        shape: 'hexagon',
        x,
        y,
        radius: 19,
        degree: visibleItems.filter((i) => i.collectionId === col.id).length,
        collection: col,
      });
    });

    const colXMap = new Map(usedCols.map((c, idx) => [c.id, (idx + 1) * colSpacing]));
    const colOffsets = new Map<string, number>();

    visibleItems.forEach((item) => {
      const meta = resolveTypeMeta(item.type, preferences.customTypes);
      const deg = degreeMap.get(item.id) ?? 0;
      const parentId = item.collectionId && colXMap.has(item.collectionId) ? item.collectionId : 'unassigned';
      const count = colOffsets.get(parentId) ?? 0;
      colOffsets.set(parentId, count + 1);

      const baseX = colXMap.get(parentId) ?? cx;
      const row = Math.floor(count / 3);
      const colSlot = (count % 3) - 1;
      const x = Math.max(40, Math.min(width - 40, baseX + colSlot * 58));
      const y = parentId === 'unassigned' ? 430 + row * 48 : 210 + row * 72;

      nodes.push({
        id: item.id,
        kind: 'item',
        label: item.title,
        color: meta.color,
        shape: meta.shape,
        x,
        y: Math.min(height - 36, y),
        radius: Math.min(18, 9 + deg * 1.6),
        degree: deg,
        item,
      });

      if (item.collectionId && colXMap.has(item.collectionId)) {
        edges.push({
          id: `hier_${item.collectionId}_${item.id}`,
          source: item.collectionId,
          target: item.id,
          kind: 'collection-member',
          label: 'contains',
        });
      }
    });
    return { nodes, edges, totalCandidates };
  }

  if (options.perspective === 'orbit' && centerItem) {
    const hop1 = explicitNeighbors.get(centerItem.id) ?? new Set<string>();
    const ring1 = visibleItems.filter((i) => i.id !== centerItem.id && hop1.has(i.id));
    const ring2 = visibleItems.filter((i) => i.id !== centerItem.id && !hop1.has(i.id));

    const placeItem = (item: KnowledgeItem, x: number, y: number, rBoost = 0) => {
      const meta = resolveTypeMeta(item.type, preferences.customTypes);
      const deg = degreeMap.get(item.id) ?? 0;
      nodes.push({
        id: item.id,
        kind: 'item',
        label: item.title,
        color: meta.color,
        shape: meta.shape,
        x,
        y,
        radius: Math.min(22, 10 + deg * 1.5 + rBoost),
        degree: deg,
        item,
      });
    };

    placeItem(centerItem, cx, cy, 6);
    ring1.forEach((it, idx) => {
      const angle = (idx / Math.max(1, ring1.length)) * Math.PI * 2 - Math.PI / 2;
      placeItem(it, cx + Math.cos(angle) * 145, cy + Math.sin(angle) * 135);
    });
    ring2.forEach((it, idx) => {
      const angle = (idx / Math.max(1, ring2.length)) * Math.PI * 2;
      placeItem(it, cx + Math.cos(angle) * 265, cy + Math.sin(angle) * 225);
    });
    appendCollections(nodes);
    return { nodes, edges, totalCandidates };
  }

  if (options.perspective === 'cluster') {
    const clusterKeys = Array.from(new Set(visibleItems.map((i) => i.collectionId ?? 'unassigned')));
    const clusterCenters = new Map<string, { x: number; y: number }>();
    clusterKeys.forEach((key, idx) => {
      const angle = (idx / Math.max(1, clusterKeys.length)) * Math.PI * 2 - Math.PI / 2;
      const dist = clusterKeys.length === 1 ? 0 : 175;
      clusterCenters.set(key, {
        x: cx + Math.cos(angle) * dist * 1.25,
        y: cy + Math.sin(angle) * dist * 0.9,
      });
    });

    const clusterIdx = new Map<string, number>();
    visibleItems.forEach((item) => {
      const meta = resolveTypeMeta(item.type, preferences.customTypes);
      const deg = degreeMap.get(item.id) ?? 0;
      const key = item.collectionId ?? 'unassigned';
      const center = clusterCenters.get(key)!;
      const localIdx = clusterIdx.get(key) ?? 0;
      clusterIdx.set(key, localIdx + 1);
      const localAngle = localIdx * 2.39996; // golden angle spiral
      const localRadius = Math.min(115, 24 + Math.sqrt(localIdx) * 28);
      nodes.push({
        id: item.id,
        kind: 'item',
        label: item.title,
        color: meta.color,
        shape: meta.shape,
        x: center.x + Math.cos(localAngle) * localRadius,
        y: center.y + Math.sin(localAngle) * localRadius,
        radius: Math.min(19, 9 + deg * 1.5),
        degree: deg,
        item,
      });
    });
    appendCollections(nodes);
    return { nodes, edges, totalCandidates };
  }

  // Default: Constellation View (deterministic force-directed relaxation)
  const simNodes: GraphNode[] = visibleItems.map((item, idx) => {
    const meta = resolveTypeMeta(item.type, preferences.customTypes);
    const deg = degreeMap.get(item.id) ?? 0;
    const angle = idx * 2.39996;
    const radius = 85 + Math.sqrt(idx + 1) * 62;
    return {
      id: item.id,
      kind: 'item',
      label: item.title,
      color: meta.color,
      shape: meta.shape,
      x: Math.max(70, Math.min(width - 70, cx + Math.cos(angle) * radius * 1.45)),
      y: Math.max(55, Math.min(height - 55, cy + Math.sin(angle) * radius)),
      radius: Math.min(20, 9 + deg * 1.6),
      degree: deg,
      item,
    };
  });

  // Use the print's fixed points on sparse maps to keep labels clear of each other.
  if (simNodes.length <= 7) {
    const slots = [[25, 20], [75, 20], [82, 56], [70, 82], [26, 81], [18, 51]];
    const order = [[], [1], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5]];
    simNodes.forEach((n, i) => {
      const [x, y] = i ? slots[order[simNodes.length - 1][i - 1]] : [50, 48];
      n.x = x * width / 100;
      n.y = y * height / 100;
    });
    appendCollections(simNodes);
    return {nodes: simNodes, edges, totalCandidates};
  }
  const nodeMap = new Map(simNodes.map((n) => [n.id, n]));
  const iterations = simNodes.length > 120 ? 40 : 75;

  for (let step = 0; step < iterations; step++) {
    // Repulsion
    for (let i = 0; i < simNodes.length; i++) {
      for (let j = i + 1; j < simNodes.length; j++) {
        const a = simNodes[i];
        const b = simNodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + 0.01;
        if (distSq > 64_000) continue;
        const force = 5200 / distSq;
        const dist = Math.sqrt(distSq);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.x -= fx;
        a.y -= fy;
        b.x += fx;
        b.y += fy;
      }
    }

    // Spring attraction along edges
    for (const edge of edges) {
      const a = nodeMap.get(edge.source);
      const b = nodeMap.get(edge.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetLen = edge.kind === 'explicit' ? 185 : 225;
      const k = edge.kind === 'explicit' ? 0.035 : 0.012;
      const pull = (dist - targetLen) * k;
      const px = (dx / dist) * pull;
      const py = (dy / dist) * pull;
      a.x += px;
      a.y += py;
      b.x -= px;
      b.y -= py;
    }

    // Gentle centering gravity
    for (const n of simNodes) {
      n.x += (cx - n.x) * 0.008;
      n.y += (cy - n.y) * 0.008;
      n.x = Math.max(76, Math.min(width - 76, n.x));
      n.y = Math.max(54, Math.min(height - 54, n.y));
    }
  }

  appendCollections(simNodes);
  return { nodes: simNodes, edges, totalCandidates };
}
