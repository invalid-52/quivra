import { useMemo, useState } from 'react';
import {
  Compass,
  Link2,
  List,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { buildKnowledgeGraph, type AtlasPerspective, type GraphNode } from './graphLayout';
import type { RelationType } from '../../types/quivra';

function renderNodeGlyph(node: GraphNode, highlighted: boolean, selected: boolean) {
  const r = node.radius;
  const stroke = selected ? '#FFFFFF' : highlighted ? '#69E6CF' : 'rgba(12,17,25,0.85)';
  const strokeWidth = selected ? 2.6 : highlighted ? 2 : 1.4;

  if (node.shape === 'diamond') {
    const pts = `0,${-r} ${r},0 0,${r} ${-r},0`;
    return <polygon points={pts} fill={node.color} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (node.shape === 'square' || node.shape === 'rect') {
    return <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={3} fill={node.color} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (node.shape === 'triangle') {
    const pts = `0,${-r} ${r * 0.95},${r * 0.85} ${-r * 0.95},${r * 0.85}`;
    return <polygon points={pts} fill={node.color} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (node.shape === 'hexagon' || node.shape === 'octagon') {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      return `${Math.cos(a) * r},${Math.sin(a) * r}`;
    }).join(' ');
    return <polygon points={pts} fill={node.color} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  return <circle r={r} fill={node.color} stroke={stroke} strokeWidth={strokeWidth} />;
}

export function CognitiveAtlasView() {
  const {
    items,
    collections,
    links,
    preferences,
    selectedItemId,
    selectItem,
    createLink,
    deleteLink,
    pushToast,
  } = useWorkspace();

  const [perspective, setPerspective] = useState<AtlasPerspective>('constellation');
  const [accessibleListMode, setAccessibleListMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [afterDate, setAfterDate] = useState('');
  const [depth, setDepth] = useState<1 | 2>(1);
  const [maxNodes, setMaxNodes] = useState(90);
  const [includeSuggested, setIncludeSuggested] = useState(true);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [connectTargetId, setConnectTargetId] = useState('');
  const [connectRelation, setConnectRelation] = useState<RelationType>('relates-to');

  const graph = useMemo(
    () =>
      buildKnowledgeGraph(items, collections, links, preferences, {
        perspective,
        focusItemId: selectedItemId,
        typeFilter,
        collectionFilter,
        afterDate: afterDate || undefined,
        depth,
        maxNodes,
        includeSuggested,
        searchQuery,
      }),
    [items, collections, links, preferences, perspective, selectedItemId, typeFilter, collectionFilter, afterDate, depth, maxNodes, includeSuggested, searchQuery],
  );

  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const activeNode = selectedItemId ? nodeById.get(selectedItemId) : graph.nodes[0];
  const queryLower = searchQuery.trim().toLowerCase();

  const connectedEdges = useMemo(() => {
    if (!activeNode) return [];
    return graph.edges.filter((e) => e.source === activeNode.id || e.target === activeNode.id);
  }, [activeNode, graph.edges]);

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleConnect = async () => {
    if (!activeNode || activeNode.kind !== 'item' || !connectTargetId) return;
    await createLink(activeNode.id, connectTargetId, connectRelation);
    setConnectTargetId('');
    pushToast({ tone: 'success', message: 'Added explicit connection in Cognitive Atlas.' });
  };

  return (
    <div
      style={
        fullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 55,
              background: 'var(--bg-canvas)',
              padding: 16,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }
          : { display: 'flex', flexDirection: 'column', gap: 14 }
      }
    >
      {/* Controls Bar */}
      <div className="atlas-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={19} color="var(--accent-primary)" />
            Cognitive Atlas
          </h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Showing {graph.nodes.length} of {graph.totalCandidates} nodes · {graph.edges.length} connections
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(['constellation', 'cluster', 'orbit', 'hierarchy'] as AtlasPerspective[]).map((p) => (
            <button
              key={p}
              type="button"
              className={`pill pill-btn${perspective === p ? ' active' : ''}`}
              style={{ textTransform: 'capitalize' }}
              onClick={() => setPerspective(p)}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            className={`pill pill-btn${accessibleListMode ? ' active' : ''}`}
            onClick={() => setAccessibleListMode((v) => !v)}
          >
            <List size={12} /> Accessible List
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 32, height: 32 }}
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? 'Exit full-screen graph' : 'Full-screen graph'}
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="atlas-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 180px' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: 30, fontSize: '0.82rem' }}
            placeholder="Highlight node in graph…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Highlight graph nodes"
          />
        </div>

        <select className="select" style={{ width: 'auto', fontSize: '0.8rem' }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter graph by type">
          <option value="all">All Types</option>
          <option value="note">Notes</option>
          <option value="idea">Ideas</option>
          <option value="link">Links</option>
          <option value="snippet">Snippets</option>
          <option value="task">Tasks</option>
          <option value="reference">References</option>
          <option value="journal">Journal</option>
        </select>

        <select className="select" style={{ width: 'auto', fontSize: '0.8rem' }} value={collectionFilter} onChange={(e) => setCollectionFilter(e.target.value)} aria-label="Filter graph by collection">
          <option value="all">All Collections</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          className="input"
          style={{ width: 'auto', fontSize: '0.78rem' }}
          value={afterDate}
          onChange={(e) => setAfterDate(e.target.value)}
          aria-label="Created after date"
          title="Show items created after"
        />

        {perspective === 'orbit' && (
          <select className="select" style={{ width: 'auto', fontSize: '0.8rem' }} value={depth} onChange={(e) => setDepth(Number(e.target.value) as 1 | 2)} aria-label="Relationship depth">
            <option value={1}>Depth: 1 hop</option>
            <option value={2}>Depth: 2 hops</option>
          </select>
        )}

        <select className="select" style={{ width: 'auto', fontSize: '0.8rem' }} value={maxNodes} onChange={(e) => setMaxNodes(Number(e.target.value))} aria-label="Visible node limit">
          <option value={50}>Cap: 50 nodes</option>
          <option value={90}>Cap: 90 nodes</option>
          <option value={180}>Cap: 180 nodes</option>
          <option value={300}>Cap: 300 nodes</option>
        </select>

        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          <input type="checkbox" checked={includeSuggested} onChange={(e) => setIncludeSuggested(e.target.checked)} />
          Synapse dashed edges
        </label>
      </div>

      {graph.nodes.length === 0 ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <img src="/assets/illustrations/first-connection.svg" alt="" style={{ width: 220, margin: '0 auto 12px', display: 'block' }} />
          <h3>Your Cognitive Atlas Awaits</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginTop: 4 }}>
            Capture notes, add tags, or load the Demonstration Workspace from Today to explore your knowledge network.
          </p>
        </div>
      ) : accessibleListMode ? (
        <div className="atlas-card" aria-label="Accessible graph relationship table">
          <div className="section-heading">Accessible Graph Directory</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {graph.nodes.map((node) => {
              const nodeEdges = graph.edges.filter((e) => e.source === node.id || e.target === node.id);
              return (
                <div
                  key={node.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => node.kind === 'item' && selectItem(node.id)}
                      style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', color: node.color, fontWeight: 650, cursor: 'pointer' }}
                    >
                      {node.label} ({node.shape})
                    </button>
                    <span className="pill">{nodeEdges.length} connections</span>
                  </div>
                  {nodeEdges.length > 0 && (
                    <ul style={{ margin: '6px 0 0 18px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {nodeEdges.map((edge) => {
                        const otherId = edge.source === node.id ? edge.target : edge.source;
                        const other = nodeById.get(otherId);
                        return (
                          <li key={edge.id}>
                            [{edge.kind === 'suggested' ? 'Suggested' : 'Explicit'}: {edge.label}] →{' '}
                            <strong>{other?.label ?? otherId}</strong>
                            {edge.reason ? ` (${edge.reason})` : ''}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="split-2" style={{ gridTemplateColumns: 'minmax(0, 2.2fr) minmax(260px, 1fr)' }}>
          {/* Interactive SVG Graph Canvas */}
          <div
            className="atlas-card"
            style={{
              position: 'relative',
              padding: 0,
              overflow: 'hidden',
              minHeight: fullscreen ? 580 : 500,
              backgroundImage: 'url("/assets/backgrounds/atlas-grid.svg")',
              backgroundSize: 'cover',
              userSelect: 'none',
            }}
          >
            {/* Zoom Controls */}
            <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 5, display: 'flex', gap: 6 }}>
              <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.min(2.6, +(z + 0.25).toFixed(2)))} aria-label="Zoom in">
                <ZoomIn size={14} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.25).toFixed(2)))} aria-label="Zoom out">
                <ZoomOut size={14} />
              </button>
              <button type="button" className="icon-btn" onClick={handleResetView} aria-label="Reset graph view">
                <RotateCcw size={14} />
              </button>
            </div>

            {/* Legend */}
            <div
              style={{
                position: 'absolute',
                bottom: 12,
                left: 12,
                zIndex: 5,
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                padding: '6px 10px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--glass-bg)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.72rem',
              }}
            >
              <span>● Note · ◆ Idea · ■ Snippet · ▲ Task · ⬡ Link/Collection</span>
              <span style={{ color: 'var(--accent-secondary)' }}>— Explicit</span>
              <span style={{ color: 'var(--accent-amber)' }}>-- Synapse Suggested</span>
            </div>

            <svg
              viewBox="0 0 920 560"
              style={{ width: '100%', height: fullscreen ? 580 : 500, cursor: dragging ? 'grabbing' : 'grab', display: 'block' }}
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.12 : -0.12;
                setZoom((z) => Math.max(0.45, Math.min(2.6, +(z + delta).toFixed(2))));
              }}
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('[data-graph-node]')) return;
                setDragging({ startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
              }}
              onMouseMove={(e) => {
                if (!dragging) return;
                setPan({
                  x: dragging.origX + (e.clientX - dragging.startX) / zoom,
                  y: dragging.origY + (e.clientY - dragging.startY) / zoom,
                });
              }}
              onMouseUp={() => setDragging(null)}
              onMouseLeave={() => setDragging(null)}
              role="img"
              aria-label="Interactive Cognitive Atlas Knowledge Graph"
            >
              <g transform={`translate(${460 + pan.x}, ${280 + pan.y}) scale(${zoom}) translate(-460, -280)`}>
                {/* Edges */}
                {graph.edges.map((edge) => {
                  const s = nodeById.get(edge.source);
                  const t = nodeById.get(edge.target);
                  if (!s || !t) return null;
                  const isConnectedToActive = activeNode && (edge.source === activeNode.id || edge.target === activeNode.id);
                  const stroke =
                    edge.kind === 'suggested'
                      ? '#E8BB75'
                      : edge.kind === 'collection-member'
                        ? 'rgba(143,164,183,0.45)'
                        : '#A3A2FF';
                  return (
                    <line
                      key={edge.id}
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={stroke}
                      strokeWidth={isConnectedToActive ? 2.2 : 1.3}
                      strokeOpacity={isConnectedToActive ? 0.92 : 0.45}
                      strokeDasharray={edge.kind === 'suggested' ? '5 4' : undefined}
                    />
                  );
                })}

                {/* Nodes */}
                {graph.nodes.map((node) => {
                  const isSelected = activeNode?.id === node.id;
                  const isMatch = Boolean(queryLower && node.label.toLowerCase().includes(queryLower));
                  const dimmed = Boolean(queryLower && !isMatch && !isSelected);
                  return (
                    <g
                      key={node.id}
                      data-graph-node={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      style={{ cursor: 'pointer', opacity: dimmed ? 0.25 : 1 }}
                      onClick={() => {
                        if (node.kind === 'item') selectItem(node.id);
                      }}
                      onDoubleClick={() => {
                        if (node.kind === 'item') {
                          selectItem(node.id);
                          setPerspective('orbit');
                        }
                      }}
                    >
                      {renderNodeGlyph(node, isMatch, isSelected)}
                      <text
                        y={node.radius + 15}
                        textAnchor="middle"
                        fill="var(--text-primary)"
                        fontSize={isSelected || isMatch ? 12 : 10.5}
                        fontWeight={isSelected ? 700 : 550}
                        style={{
                          pointerEvents: 'none',
                          paintOrder: 'stroke',
                          stroke: 'var(--bg-canvas)',
                          strokeWidth: 4,
                          strokeLinejoin: 'round',
                        }}
                      >
                        {node.label.length > 24 ? `${node.label.slice(0, 22)}…` : node.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Graph Node Inspector & Edge Editor */}
          <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {activeNode ? (
              <>
                <div>
                  <span className="pill" style={{ color: activeNode.color, marginBottom: 6 }}>
                    {activeNode.kind === 'collection' ? 'Collection' : activeNode.item?.type ?? 'Item'} · {activeNode.shape}
                  </span>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{activeNode.label}</h3>
                  {activeNode.item && (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                      {activeNode.item.content.slice(0, 140)}
                      {activeNode.item.content.length > 140 ? '…' : ''}
                    </p>
                  )}
                </div>

                {activeNode.kind === 'item' && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => selectItem(activeNode.id, { openInStudio: true })}>
                      Open in Studio
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setPerspective('orbit')}>
                      Center Orbit
                    </button>
                  </div>
                )}

                {activeNode.kind === 'item' && (
                  <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
                    <div className="section-heading">Create Explicit Edge</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <select
                        className="select"
                        style={{ fontSize: '0.8rem' }}
                        value={connectTargetId}
                        onChange={(e) => setConnectTargetId(e.target.value)}
                        aria-label="Connect node target"
                      >
                        <option value="">Choose target node…</option>
                        {items
                          .filter((i) => i.status !== 'trashed' && i.id !== activeNode.id)
                          .slice(0, 60)
                          .map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.title}
                            </option>
                          ))}
                      </select>
                      {connectTargetId && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <select
                            className="select"
                            style={{ fontSize: '0.8rem' }}
                            value={connectRelation}
                            onChange={(e) => setConnectRelation(e.target.value as RelationType)}
                          >
                            <option value="relates-to">relates-to</option>
                            <option value="supports">supports</option>
                            <option value="expands">expands</option>
                            <option value="implements">implements</option>
                            <option value="references">references</option>
                          </select>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleConnect()}>
                            <Plus size={12} /> Connect
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
                  <div className="section-heading">Neighborhood ({connectedEdges.length})</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                    {connectedEdges.map((edge) => {
                      const otherId = edge.source === activeNode.id ? edge.target : edge.source;
                      const other = nodeById.get(otherId);
                      return (
                        <div
                          key={edge.id}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-subtle)',
                            border: edge.kind === 'suggested' ? '1px dashed var(--accent-amber)' : '1px solid var(--border-subtle)',
                            fontSize: '0.78rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ color: edge.kind === 'suggested' ? 'var(--accent-amber)' : 'var(--accent-secondary)', fontSize: '0.68rem' }}>
                              {edge.kind === 'suggested' ? 'Suggested' : edge.label}
                            </div>
                            <button
                              type="button"
                              onClick={() => other?.kind === 'item' && selectItem(other.id)}
                              style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', color: 'var(--text-primary)', cursor: 'pointer', fontWeight: 500 }}
                            >
                              {other?.label}
                            </button>
                            {edge.reason && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{edge.reason}</div>}
                          </div>

                          {edge.kind === 'explicit' && edge.linkId && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 24, height: 24 }}
                              onClick={() => void deleteLink(edge.linkId!)}
                              aria-label="Remove edge"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                          {edge.kind === 'suggested' && activeNode.kind === 'item' && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void createLink(activeNode.id, otherId, 'relates-to', edge.reason)}
                            >
                              <Link2 size={11} /> Accept
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function MiniAtlasPreview({ onExplore }: { onExplore: () => void }) {
  const { items, collections, links, preferences, selectItem } = useWorkspace();
  const graph = useMemo(
    () =>
      buildKnowledgeGraph(items, collections, links, preferences, {
        perspective: 'constellation',
        focusItemId: null,
        typeFilter: 'all',
        collectionFilter: 'all',
        depth: 1,
        maxNodes: 24,
        includeSuggested: true,
        searchQuery: '',
      }),
    [items, collections, links, preferences],
  );
  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          height: 170,
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-subtle)',
          backgroundImage: 'url("/assets/backgrounds/atlas-grid.svg")',
          backgroundSize: 'cover',
          border: '1px solid var(--border-subtle)',
          overflow: 'hidden',
        }}
      >
        {graph.nodes.length === 0 ? (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
            No nodes mapped yet
          </div>
        ) : (
          <svg viewBox="0 0 920 560" style={{ width: '100%', height: '100%' }} role="img" aria-label="Mini knowledge graph preview">
            {graph.edges.map((e) => {
              const a = nodeMap.get(e.source);
              const b = nodeMap.get(e.target);
              if (!a || !b) return null;
              return (
                <line
                  key={e.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={e.kind === 'suggested' ? '#E8BB75' : '#A3A2FF'}
                  strokeWidth={2}
                  strokeOpacity={0.5}
                  strokeDasharray={e.kind === 'suggested' ? '6 5' : undefined}
                />
              );
            })}
            {graph.nodes.map((n) => (
              <g key={n.id} transform={`translate(${n.x}, ${n.y})`} style={{ cursor: 'pointer' }} onClick={() => n.kind === 'item' && selectItem(n.id)}>
                <circle r={n.radius + 3} fill={n.color} opacity={0.9} />
              </g>
            ))}
          </svg>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        <span>
          {graph.nodes.length} nodes · {graph.edges.length} edges
        </span>
        <button type="button" className="btn btn-sm" onClick={onExplore}>
          Open Full Atlas
        </button>
      </div>
    </div>
  );
}
