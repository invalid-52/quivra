import { useState } from 'react';
import { ArrowUpRight, Eye, X } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import type { KnowledgeItem } from '../../types/quivra';
import type { Scope } from './lensTools';

export interface Preview { id: string; updatedAt?: number; citation?: boolean }

export function LensSources({scope, choose, collection, setCollection, pool, selected, clear, toggle, limit,
  busy, preview, inspect, local}: {
  scope: Scope; choose: (scope: Scope) => void;
  collection: string; setCollection: (id: string) => void;
  pool: KnowledgeItem[]; selected: string[]; clear: () => void; toggle: (id: string) => void;
  limit: number; busy: boolean; preview?: Preview; inspect: (value?: Preview) => void; local: boolean;
}) {
  const { collections, selectItem, tTerm } = useWorkspace();
  const [filter, setFilter] = useState('');
  const term = filter.trim().toLocaleLowerCase();
  const visible = pool.filter(item => (scope !== 'collection' || item.collectionId === collection)
    && (!term || item.title.toLocaleLowerCase().includes(term) || item.tags.some(tag => tag.toLocaleLowerCase().includes(term))));
  const source = preview && pool.find(item => item.id === preview.id);
  const changed = source && preview.updatedAt && source.updatedAt > preview.updatedAt;
  return <aside className="lens-sources" aria-label="Knowledge context">
    <div className="lens-row">
      <h3>Sources</h3>
      <button className="lens-link" disabled={busy} onClick={() => {clear(); setFilter(''); inspect();}}>Clear</button>
    </div>
    {preview ? <>
      <button className="lens-link" onClick={() => inspect()}>← All sources</button>
      {source ? <article className="lens-original">
        <h4>{source.title}</h4>
        <small>{changed ? 'Updated since this answer' :
          preview.citation && !preview.updatedAt ? 'Current version' : 'Last edited'} · {new Date(source.updatedAt).toLocaleString()}</small>
        {!preview.citation && !local && <p className="lens-muted">Lens uses the title, type, tags and up to 2,000 characters of the synced text. Sync edits before asking.</p>}
        <div className="lens-excerpt">{!local && !preview.citation ? source.content.slice(0, 2000) : source.content}</div>
        {source.tags.length > 0 && <small>{source.tags.map(t=>'#'+t).join(' ')}</small>}
        <div className="lens-actions">
          <button className="lens-pill" disabled={busy || (!selected.includes(source.id) && selected.length >= limit)}
            onClick={() => {toggle(source.id); inspect();}}>
            {selected.includes(source.id) ? 'Remove source' : 'Select source'}
          </button>
          <button className="lens-link" disabled={busy} onClick={() => selectItem(source.id, {openInStudio:true})}>Open in Studio <ArrowUpRight size={15}/></button>
        </div>
      </article> : <p>Source unavailable</p>}
    </> : <>
      <div className="lens-scope">
        <select aria-label="Source scope" disabled={busy} value={scope} onChange={e => choose(e.target.value as Scope)}>
          {(!local || scope==='chat') && <option value="chat">Chat only · no notes</option>}
          <option value="selected">Selected ({selected.length})</option>
          <option value="collection">{tTerm('collection')}</option>
          <option value="workspace">Workspace</option>
        </select>
        {scope === 'collection' && <select aria-label="Choose collection" disabled={busy} value={collection}
            onChange={e => setCollection(e.target.value)}>
          <option value="">Choose {tTerm('collection').toLocaleLowerCase()}</option>
          {collections.filter(c => !c.aiExcluded).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
        {pool.length > 6 && <input type="search" aria-label="Find a source" placeholder="Find a source" value={filter} onChange={e=>setFilter(e.target.value)}/>}
      </div>
      <div className="lens-source-list">
        {visible.slice(0, 100).map(item => {
          const checked = selected.includes(item.id);
          return <div key={item.id}>
            <label>
              <input type="checkbox" checked={checked} disabled={busy || (!checked && selected.length >= limit)} onChange={() => toggle(item.id)} />
              <span>{item.title}</span>
            </label>
            <button className="lens-icon" aria-label={'Preview ' + item.title} onClick={() => inspect({id:item.id})}><Eye size={15}/></button>
          </div>;
        })}
        {!visible.length && <p className="lens-muted">{!pool.length ? 'No eligible sources yet.' :
          scope === 'collection' && !collection ? 'Choose a collection above.' : 'No matches.'}</p>}
        {visible.length > 100 && <small>Showing 100 of {visible.length}. Narrow your search to see more.</small>}
      </div>
      {selected.filter(id => !pool.some(item => item.id === id)).map(id => (
        <button className="lens-link" key={id} disabled={busy} onClick={() => toggle(id)}>Source unavailable <X size={14}/></button>
      ))}
      <p className="lens-muted">{scope==='chat' ? (local?'Choose a scope to search locally.':'No notes are sent. Check a note to switch to selected sources.') : scope === 'selected'
        ? selected.length ? 'Only checked sources are used. Select up to ' + limit + '.' : 'Choose at least one source or change the scope.'
        : local ? 'Local search uses the whole scope. Check individual sources to narrow it.'
        : 'Relevant synced excerpts are retrieved automatically. Check individual sources to narrow it.'}</p>
      <small>Restricted items and excluded collections stay out.</small>
    </>}
  </aside>;
}
