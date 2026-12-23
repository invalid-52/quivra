import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, Bookmark, ChevronDown, Link2, List, Maximize2, Minimize2, Network, Plus,
  Route, Search, SlidersHorizontal, Trash2, X,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import type { RelationType } from '../../types/quivra';
import { resolveTypeMeta } from '../../utils/defaults';
import { availableSource, clearPlace, pendingPlace, savePlace } from '../threads/threadState';
import { buildKnowledgeGraph, type AtlasPerspective, type GraphEdge, type GraphNode } from './graphLayout';
import { MapSheet } from './MapSheet';
import { findTrail } from './trail';
import './atlas.css';

const relations: RelationType[] = ['relates-to', 'supports', 'contradicts', 'expands', 'implements', 'references', 'inspired-by'];
const projections: AtlasPerspective[] = ['constellation', 'cluster', 'orbit', 'hierarchy'];

function relation(edge: GraphEdge, byId: Map<string, GraphNode>) {
  const source = byId.get(edge.source)?.label;
  const target = byId.get(edge.target)?.label;
  if (edge.kind === 'suggested') return 'Suggested · ' + edge.reason;
  const label = edge.label === 'inspired-by' ? 'is inspired by' : edge.label.replaceAll('-', ' ');
  return source + ' ' + label + ' ' + target + (edge.reason ? ' · ' + edge.reason : '');
}

export function CognitiveAtlasView() {
  const {
    items, collections, links, preferences, selectedItemId, selectItem, createLink, deleteLink,
    createCapsule, pushToast, authUser, tTerm, setDestination,
  } = useWorkspace();
  const owner = authUser?.id ?? 'guest';
  const [resume] = useState(() => pendingPlace(owner, 'atlas'));
  const entry = resume?.place.view === 'atlas' && resume.owner === owner ? resume.place : null;
  const initial = entry ? resume!.itemIds : [];
  const [limited, setLimited] = useState(!!entry);
  const [perspective, setPerspective] = useState<AtlasPerspective>(entry?.perspective ?? 'constellation');
  const [directory, setDirectory] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [filters, setFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [afterDate, setAfterDate] = useState('');
  const [depth, setDepth] = useState<1 | 2>(1);
  const [maxNodes, setMaxNodes] = useState(90);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [focusItemId, setFocus] = useState<string | null>(initial[0] ?? selectedItemId);
  const [selected, setSelected] = useState<string | null>(initial[0] ?? selectedItemId);
  const [target, setTarget] = useState('');
  const [kind, setKind] = useState<RelationType>('relates-to');
  const [from, setFrom] = useState(initial[0] ?? '');
  const [to, setTo] = useState(initial.at(-1) ?? '');
  const [finding, setFinding] = useState(!!entry);
  const [searched, setSearched] = useState(initial.length > 1);
  const [suggestions, setSuggestions] = useState(entry?.suggestions ?? false);
  const [membership, setMembership] = useState(entry?.membership ?? false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [next, setNext] = useState('');
  const [saveIds, setSaveIds] = useState<string[]>([]);
  const [saveError, setSaveError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const container = useRef<HTMLElement>(null);

  useEffect(() => { if (resume) clearPlace(resume); }, [resume]);
  useEffect(() => {
    if (!fullscreen) return;
    const stop = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dialog.current?.open) setFullscreen(false);
    };
    window.addEventListener('keydown', stop);
    return () => window.removeEventListener('keydown', stop);
  }, [fullscreen]);

  const scopedItems = useMemo(() => {
    if (!limited || !resume || resume.owner !== owner) return items;
    const included = new Set(resume.itemIds);
    return items.filter(i => included.has(i.id));
  }, [limited, items, owner, resume]);
  const graph = useMemo(() => buildKnowledgeGraph(scopedItems, collections, links, preferences, {
    perspective, focusItemId, typeFilter, collectionFilter, afterDate, depth, maxNodes,
    includeSuggested: showSuggestions || suggestions, includeMembership: membership, searchQuery,
  }), [scopedItems, collections, links, preferences, perspective, focusItemId, typeFilter, collectionFilter,
    afterDate, depth, maxNodes, showSuggestions, suggestions, membership, searchQuery]);
  const byId = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph]);
  const notes = useMemo(() => graph.nodes.filter(n => n.kind === 'item'), [graph]);
  const active = (selected ? byId.get(selected) : null) ?? notes[0];
  const connected = graph.edges.filter(e => e.source === active?.id || e.target === active?.id);
  const result = useMemo(() => searched ? findTrail(graph.nodes, graph.edges, from, to,
    {membership, suggestions}) : null, [searched, graph, from, to, membership, suggestions]);
  const ids = result ? [from, ...result.map(s => s.to)].filter(id => byId.get(id)?.kind === 'item') : [];
  const canBroaden = limited || !!searchQuery || typeFilter !== 'all' || collectionFilter !== 'all' ||
    !!afterDate || perspective === 'orbit' || graph.totalCandidates > notes.length;
  const types = useMemo(() => Array.from(new Set(items.filter(availableSource).map(item => item.type))), [items]);
  const lens = tTerm('atlas');

  function focus(id: string) {
    setSelected(id);
    setTarget('');
  }

  function orbit(id: string) {
    focus(id);
    setFocus(id);
    setPerspective('orbit');
  }

  function broaden() {
    setLimited(false);
    setSearchQuery('');
    setTypeFilter('all');
    setCollectionFilter('all');
    setAfterDate('');
    setMaxNodes(300);
    setPerspective('constellation');
  }

  function choosePath() {
    if (!finding) {
      setFrom(active?.kind === 'item' ? active.id : notes[0]?.id ?? '');
      setTo('');
      setSearched(false);
    }
    setFinding(!finding);
  }

  function save(choices: string[]) {
    setName((choices.length > 1 ? 'Trail' : 'Atlas') + ' · ' + new Date().toLocaleDateString());
    setNext('');
    setSaveError('');
    setSaveIds(choices);
    dialog.current?.showModal();
  }

  async function saveCapsule() {
    if (busy || !name.trim()) return;
    if (!saveIds.length || saveIds.some(id => !byId.get(id)?.item)) {
      setSaveError('Source unavailable. Review your selection and try again.');
      return;
    }
    setBusy(true);
    try {
      const cap = await createCapsule({name, description: '', itemIds: saveIds, color: '#b7391e', icon: 'route'});
      const saved = savePlace(owner, cap.id, {view: 'atlas', perspective, membership, suggestions, next: next.trim()});
      dialog.current?.close();
      pushToast(saved ? {tone: 'success', message: 'Saved to Context Capsules. Resume from Today.'}
        : {tone: 'warning', message: 'Capsule saved. This device could not save your view or next step.'});
    } catch { setSaveError('Unable to save. Check your device storage.'); }
    finally { setBusy(false); }
  }

  async function connect(otherId: string, type: RelationType, note?: string) {
    if (busy || !active?.item || !byId.get(otherId)?.item || active.id === otherId) return;
    if (connected.some(e => e.kind === 'explicit' && [e.source, e.target].includes(otherId))) {
      pushToast({tone: 'info', message: 'These notes are already connected.'});
      return;
    }
    setBusy(true);
    try {
      await createLink(active.id, otherId, type, note);
      setTarget('');
      pushToast({tone: 'success', message: 'Connection saved.'});
    } catch { pushToast({tone: 'error', message: 'Could not save the connection.'}); }
    finally { setBusy(false); }
  }

  const options = notes.map(n => <option key={n.id} value={n.id}>{n.label}</option>);
  const mapTitle = lens === 'Atlas' ? 'Knowledge Atlas' : lens;
  return (
    <section className={'paper-atlas' + (fullscreen ? ' atlas-full' : '')} ref={container}>
      <header>
        <div className="map-tools">
          <span className="map-kicker">{notes.length} of {graph.totalCandidates} visible · {graph.edges.length} connections</span>
          <div className="map-controls">
            <button type="button" className="btn btn-sm" aria-expanded={filters} onClick={() => setFilters(!filters)}><SlidersHorizontal size={14}/> Filters</button>
            <button type="button" className="btn btn-sm" aria-pressed={directory} onClick={() => setDirectory(!directory)}><List size={15}/> Accessible List</button>
            <button type="button" className="icon-btn" aria-label={fullscreen ? 'Exit full-screen graph' : 'Full-screen graph'}
              onClick={() => setFullscreen(!fullscreen)}>{fullscreen ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button>
          </div>
        </div>
        <h2>{mapTitle}<span aria-hidden="true">.</span></h2>
        <p>Select a point to see its neighbors, or trace a path between two notes.</p>
      </header>

      <div className="map-tools">
        <div className="map-controls">
          {projections.map(p => <button type="button" key={p} className={'pill pill-btn' + (perspective === p ? ' active' : '')}
            aria-pressed={perspective === p}
            onClick={() => p === 'orbit' && active?.item ? orbit(active.id) : setPerspective(p)}>
            {p[0].toUpperCase() + p.slice(1)}
          </button>)}
        </div>
        <button type="button" className="btn btn-primary btn-sm" aria-expanded={finding} onClick={choosePath}>
          <Route size={16}/> {finding ? 'Close path finder' : 'Find a path'}
        </button>
      </div>

      {filters && <div className="map-filters">
        <label><Search size={14}/> Title or tag
          <input type="search" className="input" placeholder="Filter notes…" aria-label="Filter graph by title or tag"
            value={searchQuery} onChange={e => setSearchQuery(e.target.value)}/>
        </label>
        <label>Type
          <select className="select" aria-label="Filter graph by type" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="all">All types</option>
            {types.map(type => <option key={type} value={type}>{resolveTypeMeta(type, preferences.customTypes).pluralLabel}</option>)}
          </select>
        </label>
        <label>{tTerm('collection')}
          <select className="select" aria-label="Filter graph by collection" value={collectionFilter} onChange={e => setCollectionFilter(e.target.value)}>
            <option value="all">All {tTerm('collections')}</option>
            {collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Created after
          <input type="date" className="input" value={afterDate} onChange={e => setAfterDate(e.target.value)} aria-label="Created after date"/>
        </label>
        <label>Visible node limit<select className="select" value={maxNodes} onChange={e => setMaxNodes(Number(e.target.value))}>
          {[50, 90, 180, 300].map(count => <option key={count}>{count}</option>)}
        </select></label>
        <label className="map-check"><input type="checkbox" disabled={!preferences.synapseEnabled || suggestions} checked={preferences.synapseEnabled && (showSuggestions || suggestions)} onChange={e => setShowSuggestions(e.target.checked)}/>Show suggestions on map</label>
      </div>}

      {perspective === 'orbit' && <label>Relationship depth <select className="select" value={depth} onChange={e => setDepth(Number(e.target.value) as 1 | 2)}>
        <option value="1">1 hop</option><option value="2">2 hops</option>
      </select></label>}
      {canBroaden && <div className="map-tools">
        <p>{limited ? 'Showing only this working set.' : 'Filters or the visible limit can hide a connection.'}</p>
        <button className="btn btn-sm" type="button" onClick={broaden}>Broaden view</button>
      </div>}

      {finding && <form className="map-finder" onSubmit={e => {e.preventDefault(); setSearched(true); focus(from);}}>
        <div className="map-controls">
          <label>From<select className="select" aria-label="Trail start" required value={byId.has(from) ? from : ''}
            onChange={e => {setFrom(e.target.value);setSearched(false);}}><option value="">Choose a note</option>{options}</select></label>
          <label>To<select className="select" aria-label="Trail end" required value={byId.has(to) ? to : ''}
            onChange={e => {setTo(e.target.value);setSearched(false);}}><option value="">Choose a note</option>{options}</select></label>
          <button type="submit" className="btn btn-primary" disabled={!byId.has(from) || !byId.has(to)}>Find a path</button>
        </div>
        <div className="map-controls">
          <label className="map-check"><input type="checkbox" disabled={!preferences.synapseEnabled} checked={suggestions && preferences.synapseEnabled} onChange={e => setSuggestions(e.target.checked)}/>Include suggestions</label>
          <label className="map-check"><input type="checkbox" checked={membership} onChange={e => setMembership(e.target.checked)}/>Include collection membership</label>
          <span>Up to five steps</span>
        </div>
      </form>}

      {searched && !result && <p role="status">{(!byId.has(from) || !byId.has(to)) && 'Source unavailable. '}No path in this view. {canBroaden ? 'Try a broader view.' : 'Try another pair or include suggestions.'}</p>}
      {searched && result?.length === 0 && <p role="status">These are the same note. Choose a different endpoint.</p>}
      {!notes.length ? <div className="map-empty">
        <Network size={30}/>
        {canBroaden ? <p>No visible notes match this view.</p> : <>
          <h3>Your first point starts with a {tTerm('note')}.</h3>
          <button type="button" className="btn btn-primary" onClick={() => setDestination('capture')}>Open capture</button>
        </>}
      </div> : <div className="map-split">
        <div>
          {directory ? <div className="map-directory">
            <h3>Accessible Graph Directory</h3>
            {graph.nodes.map(point => <div key={point.id}>
              <button type="button" className="map-title" onClick={() => focus(point.id)}>{point.label}</button>
              {graph.edges.filter(edge => edge.source === point.id || edge.target === point.id).map(edge =>
                <p key={edge.id}>{relation(edge, byId)}</p>)}
            </div>)}
          </div> : <MapSheet nodes={graph.nodes} edges={graph.edges}
            key={perspective} activeId={active.id} select={focus} orbit={orbit} trail={result}
            animated={preferences.motionIntensity !== 'reduced'}/>}
          <p className="map-key">Solid lines show saved relationships. Dashed lines are suggestions.</p>
        </div>
        <aside>
          {result && result.length > 0 && <section className="map-trail" aria-label="Trail steps">
            <span className="map-kicker"><Route size={15}/> {result.length} {result.length === 1 ? 'step' : 'steps'}</span>
            <ol>
              {[from, ...result.map(s => s.to)].map((id, i) => {
                const step = result[i - 1];
                return <li key={id}>
                  {step && <p>{relation(step.edge, byId)}
                    {step.reverse && step.edge.kind === 'explicit' && ' · Upstream'}</p>}
                  <button type="button" className="map-title" aria-current={id === active.id ? 'step' : undefined} onClick={() => focus(id)}>{byId.get(id)?.label}</button>
                </li>;
              })}
            </ol>
            <button className="btn btn-primary" type="button" onClick={() => save(ids)}><Bookmark size={14}/>Save trail</button>
          </section>}
          <span className="map-kicker"><Network size={16}/> In focus</span>
          <h3>{active.label}</h3>
          {active.item && <>
            <p>{active.item.content.slice(0, 190)}{active.item.content.length > 190 ? '…' : ''}</p>
            <div className="map-controls">
              {active.item.tags.slice(0, 8).map((tag, i) => <span className="map-tag" key={i}>#{tag}</span>)}
            </div>
            <div className="map-controls">
              <button type="button" className="btn btn-primary" onClick={() => selectItem(active.id, {openInStudio:true})}>Read {tTerm('note')}<ArrowUpRight size={15}/></button>
              <button type="button" className="btn btn-sm" onClick={() => orbit(active.id)}>Center orbit</button>
              <button type="button" className="btn btn-sm" onClick={() => save(ids.length ? ids : [active.id])}>Pause here</button>
            </div>
          </>}
          <strong>Neighbors · {connected.length}</strong>
          <div>
            {connected.map(edge => {
              const other = byId.get(edge.source === active.id ? edge.target : edge.source)!;
              return <div key={edge.id} className="map-neighbor">
                <button type="button" className="map-title" onClick={() => focus(other.id)}>{other.label}</button>
                {edge.kind === 'suggested' && <button type="button" className="btn btn-sm" disabled={busy}
                  onClick={() => void connect(other.id,'relates-to',edge.reason)}><Link2 size={14}/>Accept</button>}
                {edge.linkId && <button type="button" className="icon-btn" aria-label={'Remove link with ' + other.label}
                  onClick={() => {
                    if (window.confirm('Remove this saved relationship? Both notes will be kept.')) {
                      void deleteLink(edge.linkId!).catch(() => pushToast({tone: 'error', message: 'Unable to remove the link.'}));
                    }
                  }}><Trash2 size={15}/></button>}
                <p>{relation(edge, byId)}</p>
              </div>;
            })}
            {!connected.length && <p>Save a link or give two notes a shared tag.</p>}
          </div>
          {active.item && notes.length > 1 && <details className="map-add">
            <summary><Plus size={15}/> Add a link <ChevronDown size={14}/></summary>
            <select className="select" aria-label="Connect node target" value={byId.has(target) ? target : ''} onChange={e => setTarget(e.target.value)}>
              <option value="">Choose a visible target</option>
              {notes.filter(n => n.id !== active.id).map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
            </select>
            {target && byId.has(target) && <>
              <select className="select" aria-label="Relationship" value={kind} onChange={e => setKind(e.target.value as RelationType)}>
                {relations.map(r => <option key={r}>{r}</option>)}
              </select>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void connect(target,kind)}>Connect</button>
            </>}
          </details>}
        </aside>
      </div>}
      <dialog ref={dialog} className="thread-dialog" aria-label="Save a Context Capsule">
        <form onSubmit={e => {e.preventDefault(); void saveCapsule();}}>
          <div className="thread-row">
            <h3>Save this thread</h3>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => dialog.current?.close()}><X size={17}/></button>
          </div>
          <p>Save {saveIds.length} references in a Context Capsule. Suggested links stay suggestions.</p>
          <label>Capsule name<input className="input" required maxLength={100} value={name} onChange={e => setName(e.target.value)}/></label>
          <label>Next step on this device (optional)<textarea rows={2} className="textarea" maxLength={500} value={next} onChange={e => setNext(e.target.value)}/></label>
          {saveError && <p role="alert">{saveError}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>Save capsule</button>
        </form>
      </dialog>
    </section>
  );
}

export function MiniAtlasPreview({onExplore}: {onExplore: () => void}) {
  const {items, collections, links, preferences, selectItem} = useWorkspace();
  const graph = useMemo(() => buildKnowledgeGraph(items, collections, links, preferences, {
    perspective: 'constellation', focusItemId: null, typeFilter: 'all', collectionFilter: 'all', depth: 1,
    maxNodes: 24, includeSuggested: true, searchQuery: '',
  }), [items, collections, links, preferences]);
  const lookup = new Map(graph.nodes.map(p => [p.id,p]));
  return <div className="map-mini">
    {graph.nodes.length ? <svg viewBox="0 0 920 560" role="img" aria-label="Mini knowledge graph preview">
      {graph.edges.map(edge => {
        const a = lookup.get(edge.source)!, b = lookup.get(edge.target)!;
        return <line key={edge.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--muted)" strokeWidth={3} strokeDasharray={edge.kind === 'suggested' ? '8 6' : undefined}/>;
      })}
      {graph.nodes.map(p => <circle key={p.id} cx={p.x} cy={p.y} r={p.radius + 7} fill="var(--cobalt)" onClick={() => selectItem(p.id)}><title>{p.label}</title></circle>)}
    </svg> : <p>No notes mapped yet.</p>}
    <div className="map-tools">
      <small>{graph.nodes.length} points · {graph.edges.length} connections</small>
      <button className="btn btn-sm" type="button" onClick={onExplore}>Open Full Atlas</button>
    </div>
  </div>;
}
