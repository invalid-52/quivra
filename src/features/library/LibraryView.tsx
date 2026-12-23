import { useMemo, useState } from 'react';
import { Archive, Grid, List, Search, Table2, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { BUILTIN_TYPE_META, resolveTypeMeta } from '../../utils/defaults';
import { searchKnowledgeItems } from '../search/searchEngine';
import { KnowledgeCard } from '../../components/KnowledgeCard';
import { formatRelativeTime } from '../../utils/dates';

type LayoutMode = 'masonry' | 'list' | 'table';
type SortMode = 'updated' | 'created' | 'accessed' | 'title' | 'priority';

const PAGE_STEP = 48;

export function LibraryView() {
  const { items, setDestination, savedSearches, saveSearchQuery, collections, preferences, bulkUpdateItems, selectItem, tTerm, pushToast } = useWorkspace();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active-and-inbox' | 'active' | 'inbox' | 'archived'>('active-and-inbox');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('masonry');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const [selection, setSelectedIds] = useState<string[]>([]);

  const nonTrashed = useMemo(() => items.filter((i) => i.status !== 'trashed'), [items]);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: nonTrashed.length };
    for (const item of nonTrashed) {
      counts[item.type] = (counts[item.type] ?? 0) + 1;
    }
    return counts;
  }, [nonTrashed]);

  const filtered = useMemo(() => {
    let base = nonTrashed;
    if (statusFilter === 'active-and-inbox') base = base.filter((i) => i.status === 'active' || i.status === 'inbox');
    else base = base.filter((i) => i.status === statusFilter);

    if (typeFilter !== 'all') base = base.filter((i) => i.type === typeFilter);
    if (collectionFilter !== 'all') {
      base = collectionFilter === 'none' ? base.filter((i) => !i.collectionId) : base.filter((i) => i.collectionId === collectionFilter);
    }
    if (tagFilter) {
      const tf = tagFilter.toLowerCase();
      base = base.filter((i) => i.tags.some((t) => t.toLowerCase() === tf));
    }

    if (query.trim()) {
      const hits = searchKnowledgeItems(base, collections, query);
      base = hits.map((h) => h.item);
    } else {
      const priorityRank = { critical: 4, high: 3, medium: 2, low: 1 };
      base = [...base].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (sortMode === 'created') return b.createdAt - a.createdAt;
        if (sortMode === 'accessed') return b.accessedAt - a.accessedAt;
        if (sortMode === 'title') return a.title.localeCompare(b.title);
        if (sortMode === 'priority') return priorityRank[b.priority] - priorityRank[a.priority];
        return b.updatedAt - a.updatedAt;
      });
    }

    return base;
  }, [nonTrashed, statusFilter, typeFilter, collectionFilter, tagFilter, query, collections, sortMode]);

  const pinnedItems = useMemo(() => filtered.filter((i) => i.pinned), [filtered]);
  const regularItems = useMemo(() => filtered.filter((i) => !i.pinned), [filtered]);
  const pagedRegular = regularItems.slice(0, visibleLimit);

  const [updating,setUpdating]=useState(false);
  const selectedIds=useMemo(()=>{
    const visible=new Set(filtered.map(item=>item.id));
    return selection.filter(id=>visible.has(id));
  },[selection,filtered]);
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkAction = async (action: 'archive' | 'trash' | 'activate') => {
    if (updating || !selectedIds.length) return;
    const selected = new Set(selectedIds);
    const previous = filtered.filter(item=>selected.has(item.id));
    if(action==='trash' && !confirm('Move '+previous.length+' selected items to Trash?')) return;
    const statusMap = { archive: 'archived', trash: 'trashed', activate: 'active' } as const;
    setUpdating(true);
    try {
      await bulkUpdateItems(selectedIds, { status: statusMap[action], trashedAt: action==='trash'? Date.now():undefined });
      pushToast({tone:'info', message:'Updated '+previous.length+' items.', actionLabel:'Undo',onAction:()=>{
        const statuses=new Set(previous.map(item=>item.status));
        void (async()=>{
          for (const status of statuses) {
            await bulkUpdateItems(previous.filter(item=>item.status===status).map(item=>item.id),{status,trashedAt:undefined});
          }
        })().catch(()=>pushToast({tone:'error',message:'Could not undo all changes. Check the library.'}));
      }});
      setSelectedIds([]);
    } catch {
      pushToast({tone:'error',message:'Could not update your selection. Try again.'});
    } finally {setUpdating(false);}
  };

  const allTypes = [...Object.keys(BUILTIN_TYPE_META), ...preferences.customTypes.map((c) => c.id)];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
            {tTerm('library')} ({filtered.length})
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            Find a thought by title, tag or collection.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className={`icon-btn${layoutMode === 'masonry' ? ' active' : ''}`}
            style={{ borderColor: layoutMode === 'masonry' ? 'var(--accent-primary)' : undefined }}
            onClick={() => setLayoutMode('masonry')}
            aria-label="Masonry view"
            title="Masonry"
          >
            <Grid size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ borderColor: layoutMode === 'list' ? 'var(--accent-primary)' : undefined }}
            onClick={() => setLayoutMode('list')}
            aria-label="List view"
            title="List"
          >
            <List size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ borderColor: layoutMode === 'table' ? 'var(--accent-primary)' : undefined }}
            onClick={() => setLayoutMode('table')}
            aria-label="Table view"
            title="Table"
          >
            <Table2 size={15} />
          </button>
        </div>
      </div>

      {/* Search & Filters Bar */}
      <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Filter library (supports type:, tag:, is:pinned, after:YYYY-MM-DD)…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleLimit(PAGE_STEP);
              }}
              aria-label="Filter library"
            />
          </div>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 140 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Status filter"
          >
            <option value="active-and-inbox">Active & Inbox</option>
            <option value="active">Active Only</option>
            <option value="inbox">Inbox Only</option>
            <option value="archived">Archived</option>
          </select>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 150 }}
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            aria-label="Collection filter"
          >
            <option value="all">All {tTerm('collections')}</option>
            <option value="none">Unassigned</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 135 }}
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort order"
          >
            <option value="updated">Sort: Updated</option>
            <option value="created">Sort: Created</option>
            <option value="accessed">Sort: Accessed</option>
            <option value="priority">Sort: Priority</option>
            <option value="title">Sort: Title A–Z</option>
          </select>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className={`pill pill-btn${typeFilter === 'all' ? ' active' : ''}`}
            onClick={() => setTypeFilter('all')}
          >
            All ({typeCounts.all ?? 0})
          </button>
          {allTypes.map((typeId) => {
            const count = typeCounts[typeId] ?? 0;
            if (count === 0 && typeFilter !== typeId) return null;
            const meta = resolveTypeMeta(typeId, preferences.customTypes);
            return (
              <button
                key={typeId}
                type="button"
                className={`pill pill-btn${typeFilter === typeId ? ' active' : ''}`}
                onClick={() => setTypeFilter(typeId)}
              >
                {meta.label} ({count})
              </button>
            );
          })}
          {tagFilter && (
            <span className="pill" style={{ borderColor: 'var(--accent-secondary)', color: 'var(--accent-secondary)' }}>
              Tag: #{tagFilter}
              <button
                type="button"
                onClick={() => setTagFilter('')}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                aria-label="Clear tag filter"
              >
                <X size={12} />
              </button>
            </span>
          )}
        </div>
      </div>

      {(query.trim() || savedSearches.length>0) && <div className="paper-searches">
        {query.trim() && !savedSearches.some(search=>search.query===query.trim()) &&
          <button className="btn btn-sm" onClick={()=>void saveSearchQuery(query.trim(),query.trim())}>Save search</button>}
        {savedSearches.map(search=><button className="pill pill-btn" key={search.id} onClick={()=>setQuery(search.query)}>{search.name}</button>)}
      </div>}
      {/* Bulk actions */}
      {selectedIds.length > 0 && (
        <div
          className="atlas-card"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}
        >
          <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{selectedIds.length} selected</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" disabled={updating} onClick={() => void handleBulkAction('activate')}>
              Mark Active
            </button>
            <button type="button" className="btn btn-sm" disabled={updating} onClick={() => void handleBulkAction('archive')}>
              <Archive size={13} /> Archive
            </button>
            <button type="button" className="btn btn-sm btn-danger" disabled={updating} onClick={() => void handleBulkAction('trash')}>
              <Trash2 size={13} /> Trash
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelectedIds([])}>
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <img className="paper-empty" src="/assets/art/bloom-960.webp" alt="" style={{ width: 200, margin: '0 auto 12px', display: 'block' }} />
          <h3 style={{ fontSize: '1.05rem', marginBottom: 6 }}>{nonTrashed.length?'No matches yet':'Start your '+tTerm('library').toLowerCase()}</h3>
          <button className="btn btn-primary" onClick={()=>setDestination('capture')}>New {tTerm('note').toLowerCase()}</button>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            {nonTrashed.length ? 'Try a different tag, date or keyword.' : 'Your first capture will appear here.'}
          </p>
        </div>
      ) : layoutMode === 'table' ? (
        <div className="atlas-card" style={{ overflowX: 'auto', padding: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-muted)' }}>
                <th style={{ padding: '10px 12px' }}>Select</th>
                <th style={{ padding: '10px 12px' }}>Title</th>
                <th style={{ padding: '10px 12px' }}>Type</th>
                <th style={{ padding: '10px 12px' }}>Status</th>
                <th style={{ padding: '10px 12px' }}>Tags</th>
                <th style={{ padding: '10px 12px' }}>Updated</th>
              </tr>
            </thead>
            <tbody>
              {[...pinnedItems, ...pagedRegular].map((item) => {
                const meta = resolveTypeMeta(item.type, preferences.customTypes);
                return (
                  <tr
                    key={item.id}
                    onClick={() => selectItem(item.id, { openInStudio: true })}
                    style={{ borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}
                  >
                    <td style={{ padding: '9px 12px' }} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelect(item.id)}
                        aria-label={`Select ${item.title}`}
                      />
                    </td>
                    <td style={{ padding:'9px 12px' }}><button className="table-title" onClick={e=>{e.stopPropagation();selectItem(item.id,{openInStudio:true})}}>{item.title}</button></td>
                    <td style={{ padding: '9px 12px', color: meta.color }}>{meta.label}</td>
                    <td style={{ padding: '9px 12px', textTransform: 'capitalize' }}>{item.status}</td>
                    <td style={{ padding: '9px 12px', color: 'var(--text-muted)' }}>{item.tags.map(tag=><button key={tag} className="pill pill-btn" onClick={e=>{e.stopPropagation();setTagFilter(tag)}}>#{tag}</button>)}</td>
                    <td style={{ padding: '9px 12px', color: 'var(--text-muted)' }}>{formatRelativeTime(item.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {pinnedItems.length > 0 && (
            <section>
              <div className="section-heading">Pinned ({pinnedItems.length})</div>
              <div className={layoutMode === 'masonry' ? 'masonry-grid' : undefined} style={layoutMode === 'list' ? { display: 'flex', flexDirection: 'column', gap: 10 } : undefined}>
                {pinnedItems.map((item) => (
                  <div key={item.id} className={layoutMode === 'masonry' ? 'masonry-card-wrap' : undefined}>
                    <KnowledgeCard
                      item={item}
                      selectable
                      selected={selectedIds.includes(item.id)}
                      onToggleSelect={toggleSelect}
                      onTagClick={(tag) => setTagFilter(tag)}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {pagedRegular.length > 0 && (
            <section>
              {pinnedItems.length > 0 && <div className="section-heading">Knowledge Items</div>}
              <div className={layoutMode === 'masonry' ? 'masonry-grid' : undefined} style={layoutMode === 'list' ? { display: 'flex', flexDirection: 'column', gap: 10 } : undefined}>
                {pagedRegular.map((item) => (
                  <div key={item.id} className={layoutMode === 'masonry' ? 'masonry-card-wrap' : undefined}>
                    <KnowledgeCard
                      item={item}
                      selectable
                      selected={selectedIds.includes(item.id)}
                      onToggleSelect={toggleSelect}
                      onTagClick={(tag) => setTagFilter(tag)}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {regularItems.length > visibleLimit && (
            <div style={{ textAlign: 'center', padding: 8 }}>
              <button type="button" className="btn" onClick={() => setVisibleLimit((v) => v + PAGE_STEP)}>
                Show more ({regularItems.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
