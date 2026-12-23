import { useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { GraphEdge, GraphNode } from './graphLayout';
import type { TrailStep } from './trail';

interface SheetProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  activeId: string;
  select: (id: string) => void;
  orbit: (id: string) => void;
  trail: TrailStep[] | null;
  animated: boolean;
}

function curve(a: GraphNode, b: GraphNode) {
  const bend = Math.min(40, Math.hypot(b.y - a.y, b.x - a.x) / 9);
  return 'M' + a.x + ' ' + a.y + ' Q' + ((b.x + a.x) / 2 + bend) + ' ' +
    ((b.y + a.y) / 2 - bend) + ' ' + b.x + ' ' + b.y;
}

export function MapSheet({nodes, edges, activeId, select, orbit, trail, animated}: SheetProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({x: 0, y: 0});
  const start = useRef<{x: number; y: number} | null>(null);
  const byId = new Map(nodes.map(p => [p.id, p]));
  const steps = new Set(trail?.map(s => s.edge.id));
  const route = new Map<string, number>();
  trail?.forEach(({from, to}, i) => {
    if (i === 0) route.set(from, 1);
    route.set(to, i + 2);
  });
  const sparse = nodes.length < 10;

  function scale(delta: number) {
    setZoom(v => Math.max(.65, Math.min(3, v + delta)));
  }

  return (
    <div className="map-sheet"
      onWheel={e => { if (e.altKey) scale(e.deltaY < 0 ? .12 : -.12); }}
      onPointerDown={e => {
        if (e.button !== 0 || (e.target as Element).closest('button')) return;
        start.current = {x: e.clientX - pan.x, y: e.clientY - pan.y};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (!start.current) return;
        setPan({x: e.clientX - start.current.x, y: e.clientY - start.current.y});
      }}
      onLostPointerCapture={() => {start.current = null;}}>
      <div className="map-paper" style={{transform: 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')'}}>
        <svg viewBox="0 0 920 560" preserveAspectRatio="none" role="img" aria-label="Interactive Cognitive Atlas Knowledge Graph">
          {[150, 295].map(r => <circle key={r} cx="460" cy="275" r={r} fill="none" stroke="var(--rule)" strokeDasharray="2 4"/>)}
          {edges.map(edge => {
            const a = byId.get(edge.source), b = byId.get(edge.target);
            if (!a || !b) return null;
            const connected = a.id === activeId || b.id === activeId;
            const onPath = steps.has(edge.id);
            const highlighted = steps.size ? onPath : connected;
            const [begin, end] = b.id === activeId ? [b, a] : [a, b];
            return (
              <path key={edge.id + (highlighted ? activeId : '')}
                className={animated && highlighted ? 'map-draw' : ''}
                d={curve(begin, end)}
                stroke={highlighted ? 'var(--red)' : edge.kind === 'collection-member' ? 'var(--muted)' : 'var(--cobalt)'}
                strokeDasharray={edge.kind === 'suggested' ? '6 5' : undefined}
                strokeWidth={onPath ? 3 : highlighted ? 1.8 : 1}
                opacity={highlighted ? 1 : steps.size ? .16 : .53} fill="none" vectorEffect="non-scaling-stroke">
                <title>{[a.label, edge.label, b.label, edge.reason].filter(Boolean).join(' ')}</title>
              </path>
            );
          })}
        </svg>
        {nodes.map((point, i) => {
          const selected = point.id === activeId;
          const number = route.get(point.id);
          return <button type="button"
            key={point.id}
            className={'map-point' + (selected ? ' map-active' : '') + (number ? ' map-step' : '')}
            data-graph-node={point.id}
            data-shape={point.shape}
            style={{left: point.x / 9.2 + '%', top: point.y / 5.6 + '%', zIndex: selected ? 4 : number ? 3 : 1}}
            aria-pressed={selected}
            aria-label={'Focus ' + point.label} title={point.label}
            onClick={() => select(point.id)}
            onDoubleClick={() => point.item && orbit(point.id)}>
            <i>{number}</i>
            <span className={selected || number || sparse || i < 4 ? '' : 'map-hidden-title'}>{point.label}</span>
          </button>;
        })}
      </div>
      <div className="map-zoom">
        <button type="button" className="icon-btn" aria-label="Zoom out" disabled={zoom <= .65} onClick={() => scale(-.2)}><ZoomOut size={16}/></button>
        <button type="button" className="icon-btn" aria-label="Reset graph view" onClick={() => { setZoom(1); setPan({x:0,y:0}); }}><RotateCcw size={16}/></button>
        <button type="button" className="icon-btn" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => scale(.2)}><ZoomIn size={16}/></button>
      </div>
    </div>
  );
}
