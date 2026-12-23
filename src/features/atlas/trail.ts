import type { GraphEdge } from './graphLayout';

export interface TrailStep {
  from: string;
  to: string;
  reverse: boolean;
  edge: GraphEdge;
}

export interface TrailOptions {
  membership?: boolean;
  suggestions?: boolean;
  maxSteps?: number;
}

const rank = { explicit: 0, 'collection-member': 1, suggested: 2 };
const compare = (a: string, b: string) => a === b ? 0 : a > b ? 1 : -1;

// The caller supplies only the current view. A reversed walk retains the original edge.
export function findTrail(
  nodes: readonly {id: string}[],
  edges: readonly GraphEdge[],
  from: string,
  to: string,
  {membership = false, suggestions = false, maxSteps = 5}: TrailOptions = {},
): TrailStep[] | null {
  const graph = new Map(nodes.map(n => [n.id, [] as TrailStep[]]));
  if (!graph.has(from) || !graph.has(to)) return null;
  if (from === to) return [];
  if (!Number.isInteger(maxSteps) || maxSteps < 1) return null;

  for (const edge of edges) {
    if (edge.kind !== 'explicit' && !(membership && edge.kind === 'collection-member') &&
      !(suggestions && edge.kind === 'suggested')) continue;
    const {source, target} = edge;
    if (!graph.has(source) || !graph.has(target)) continue;
    graph.get(source)!.push({from: source, to: target, reverse: false, edge});
    graph.get(target)!.push({from: target, to: source, reverse: true, edge});
  }

  const parent = new Map<string, TrailStep | null>([[from, null]]);
  const queue = [{id: from, depth: 0}];
  for (let i = 0; i < queue.length; i++) {
    const {id, depth} = queue[i];
    if (depth >= maxSteps) continue;
    const neighbors = graph.get(id)!.sort((a, b) => rank[a.edge.kind] - rank[b.edge.kind] ||
      compare(a.to, b.to) || compare(a.edge.id, b.edge.id));
    for (const step of neighbors) {
      if (parent.has(step.to)) continue;
      parent.set(step.to, step);
      if (step.to === to) {
        const result: TrailStep[] = [];
        for (let p = parent.get(to); p; p = parent.get(p.from)) result.push(p);
        return result.reverse();
      }
      queue.push({id: step.to, depth: depth + 1});
    }
  }
  return null;
}
