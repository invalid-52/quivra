import {shareSnapshot} from '../relay/relay';
import {ResumeThread} from '../threads/Connections';
import {forgetPlace, resolveSources} from '../threads/threadState';
import React, { useMemo, useState } from 'react';
import { Copy, FolderPlus, Layers, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { KnowledgeCard } from '../../components/KnowledgeCard';

export function CollectionsView() {
  const {
    items,
    authUser,
    collections,
    capsules,
    templates,
    preferences,
    selectedCollectionId,
    setSelectedCollectionId,
    createCollection,
    deleteCollection,
    createCapsule,
    updateCapsule,
    deleteCapsule,
    activateCapsule,
    createItem,
    selectItem,
    pushToast,
    tTerm,
  } = useWorkspace();

  const [tab, setTab] = useState<'collections' | 'capsules' | 'workflows'>('collections');
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [newColColor, setNewColColor] = useState('#69E6CF');

  const [capName, setCapName] = useState('');
  const [capDesc, setCapDesc] = useState('');
  const [capItems, setCapItems] = useState<string[]>([]);
  const [relayCapsule, setRelayCapsule] = useState<string | null>(null);
  const [relaySelection, setRelaySelection] = useState<string[]>([]);

  const activeItems = useMemo(() => items.filter((i) => i.status !== 'trashed'), [items]);

  const selectedCollection = collections.find((c) => c.id === selectedCollectionId) ?? null;
  const collectionItems = useMemo(() => {
    if (!selectedCollection) return [];
    return activeItems.filter((i) => i.collectionId === selectedCollection.id);
  }, [activeItems, selectedCollection]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    const created = await createCollection({
      name: newColName,
      description: newColDesc,
      icon: 'compass',
      color: newColColor,
    });
    setNewColName('');
    setNewColDesc('');
    setSelectedCollectionId(created.id);
    pushToast({ tone: 'success', message: `Created ${tTerm('collection')} "${created.name}".` });
  };

  const handleCreateCapsule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capName.trim()) return;
    const cap = await createCapsule({
      name: capName,
      description: capDesc,
      icon: 'layers',
      color: '#A3A2FF',
      itemIds: capItems,
    });
    setCapName('');
    setCapDesc('');
    setCapItems([]);
    pushToast({ tone: 'success', message: `Created Context Capsule "${cap.name}".` });
  };

  const handleDuplicateCapsule = async (capId: string) => {
    const src = capsules.find((c) => c.id === capId);
    if (!src) return;
    const copy = await createCapsule({
      name: `${src.name} (Copy)`,
      description: src.description,
      icon: src.icon,
      color: src.color,
      itemIds: src.itemIds,
    });
    pushToast({ tone: 'success', message: `Cloned Context Capsule "${copy.name}".` });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
            {tTerm('collections')} & Context Capsules
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            Organize long-lived spaces, assemble reusable Context Capsules, or launch structured Reality Integration workflows.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`pill pill-btn${tab === 'collections' ? ' active' : ''}`} onClick={() => setTab('collections')}>
            {tTerm('collections')} ({collections.length})
          </button>
          <button type="button" className={`pill pill-btn${tab === 'capsules' ? ' active' : ''}`} onClick={() => setTab('capsules')}>
            Context Capsules ({capsules.length})
          </button>
          <button type="button" className={`pill pill-btn${tab === 'workflows' ? ' active' : ''}`} onClick={() => setTab('workflows')}>
            Workflows ({templates.length})
          </button>
        </div>
      </div>

      {tab === 'collections' && (
        <>
          <form onSubmit={handleCreateCollection} className="atlas-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              type="text"
              className="input"
              placeholder={`New ${tTerm('collection')} name…`}
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              style={{ flex: '1 1 180px' }}
              aria-label="New collection name"
            />
            <input
              type="text"
              className="input"
              placeholder="Purpose or scope…"
              value={newColDesc}
              onChange={(e) => setNewColDesc(e.target.value)}
              style={{ flex: '2 1 220px' }}
              aria-label="New collection description"
            />
            <input
              type="color"
              value={newColColor}
              onChange={(e) => setNewColColor(e.target.value)}
              aria-label="Collection color"
              style={{ width: 38, height: 36, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'transparent', cursor: 'pointer' }}
            />
            <button type="submit" className="btn btn-primary" disabled={!newColName.trim()}>
              <FolderPlus size={15} /> Create
            </button>
          </form>

          {collections.length === 0 ? (
            <div className="atlas-card" style={{ textAlign: 'center', padding: '42px 20px' }}>
              <img className="paper-empty" src="/assets/art/tide-960.webp" alt="" style={{ width: 220, margin: '0 auto 12px', display: 'block' }} />
              <h3>No {tTerm('collections')} Yet</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginTop: 4 }}>
                Create your first thematic space above to group notes, links, and projects.
              </p>
            </div>
          ) : (
            <div className="split-3">
              {collections.map((col) => {
                const count = activeItems.filter((i) => i.collectionId === col.id).length;
                const active = selectedCollectionId === col.id;
                return (
                  <div
                    key={col.id}
                    className="atlas-card interactive"
                    onClick={() => setSelectedCollectionId(active ? null : col.id)}
                    style={{
                      cursor: 'pointer',
                      borderColor: active ? col.color : undefined,
                      borderTop: `3px solid ${col.color}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: '1rem' }}>{col.name}</strong>
                      <span className="pill" style={{ fontFamily: 'var(--font-mono)' }}>{count}</span>
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 10 }}>
                      {col.description || 'No description provided.'}
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.73rem', color: col.color }}>{col.workflow ? `Workflow: ${col.workflow}` : 'General Space'}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteCollection(col.id);
                        }}
                        aria-label={`Delete ${col.name}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedCollection && (
            <section>
              <div className="section-heading">
                Items in {selectedCollection.name} ({collectionItems.length})
              </div>
              {collectionItems.length === 0 ? (
                <div className="atlas-card" style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                  No items assigned to this {tTerm('collection').toLowerCase()} yet. Assign items from Inbox or the Inspector.
                </div>
              ) : (
                <div className="masonry-grid">
                  {collectionItems.map((item) => (
                    <div key={item.id} className="masonry-card-wrap">
                      <KnowledgeCard item={item} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {tab === 'capsules' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={handleCreateCapsule} className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={16} color="var(--accent-secondary)" />
              <strong>Create Context Capsule</strong>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input
                type="text"
                className="input"
                placeholder="Capsule name (e.g., Exam Prep, Incident Review)…"
                value={capName}
                onChange={(e) => setCapName(e.target.value)}
                style={{ flex: '1 1 200px' }}
              />
              <input
                type="text"
                className="input"
                placeholder="Purpose…"
                value={capDesc}
                onChange={(e) => setCapDesc(e.target.value)}
                style={{ flex: '2 1 240px' }}
              />
              <button type="submit" className="btn btn-primary" disabled={!capName.trim()}>
                <Plus size={14} /> Save Capsule
              </button>
            </div>
            <div>
              <div className="section-heading">Reference Existing Knowledge ({capItems.length} selected)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 130, overflowY: 'auto' }}>
                {activeItems.slice(0, 40).map((it) => {
                  const chosen = capItems.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      className={`pill pill-btn${chosen ? ' active' : ''}`}
                      onClick={() =>
                        setCapItems((prev) => (chosen ? prev.filter((id) => id !== it.id) : [...prev, it.id]))
                      }
                    >
                      {it.title}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>

          <div className="split-2">
            {capsules.map((cap) => {
              const isActive = preferences.activeCapsuleId === cap.id;
              const resolvedItems = resolveSources(cap, items);
              return (
                <div
                  key={cap.id}
                  className="atlas-card"
                  style={{ borderColor: isActive ? 'var(--accent-primary)' : undefined, borderTop: `3px solid ${cap.color}` }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <h3 style={{ fontSize: '1rem', fontWeight: 650 }}>{cap.name}</h3>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>{cap.description}</p>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      <button
                        type="button"
                        className={`btn btn-sm${isActive ? ' btn-primary' : ''}`}
                        onClick={() => void activateCapsule(isActive ? undefined : cap.id)}
                      >
                        <Play size={12} /> {isActive ? 'Active' : 'Open'}
                      </button>
                      <button type="button" className="btn btn-sm" aria-expanded={relayCapsule === cap.id}
                        onClick={() => {
                          setRelayCapsule(relayCapsule === cap.id ? null : cap.id);
                          setRelaySelection([]);
                        }}>
                        Share via Relay
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        onClick={() => void handleDuplicateCapsule(cap.id)}
                        title="Duplicate Capsule"
                        aria-label="Duplicate capsule"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        onClick={async () => {
                          if (!window.confirm('Delete this capsule? Its notes will be kept.')) return;
                          await deleteCapsule(cap.id);
                          forgetPlace(authUser?.id ?? 'guest', cap.id);
                        }}
                        aria-label="Delete capsule"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <ResumeThread capsule={cap} />
                  {relayCapsule === cap.id && (
                    <fieldset className="capsule-share">
                      <legend>Choose what to include with the capsule description</legend>
                      {resolvedItems.map(item => item && (
                        <label key={item.id}>
                          <input type="checkbox" checked={relaySelection.includes(item.id)}
                            onChange={e => setRelaySelection(e.target.checked
                              ? [...relaySelection, item.id]
                              : relaySelection.filter(id => id !== item.id))} />
                          {item.title}
                        </label>
                      ))}
                      <button className="btn btn-primary btn-sm" type="button" onClick={() => {
                        const selected = resolvedItems.flatMap(item => item && relaySelection.includes(item.id)
                          ? [[item.title, item.content, item.url].filter(Boolean).join('\n')] : []);
                        shareSnapshot(cap.name, [cap.description, ...selected].filter(Boolean).join('\n\n') || cap.name);
                      }}>Preview Relay</button>
                    </fieldset>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 12 }}>
                    {resolvedItems.length === 0 ? (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No referenced items yet.</span>
                    ) : (
                      resolvedItems.map((it) =>
                        it ? (
                          <div
                            key={it.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '6px 9px',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--bg-subtle)',
                              fontSize: '0.82rem',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => selectItem(it.id, { openInStudio: true })}
                              style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', color: 'var(--text-primary)' }}
                            >
                              {it.title}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                void updateCapsule(cap.id, {
                                  itemIds: cap.itemIds.filter((id) => id !== it.id),
                                })
                              }
                            >
                              Remove
                            </button>
                          </div>
                        ) : null,
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'workflows' && (
        <div className="split-2">
          {templates.map((tpl) => (
            <div key={tpl.id} className="atlas-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span className="pill" style={{ color: 'var(--accent-primary)', textTransform: 'uppercase', fontSize: '0.68rem' }}>
                    {tpl.workflow}
                  </span>
                  <span className="pill" style={{ fontSize: '0.68rem' }}>{tpl.type}</span>
                </div>
                <h3 style={{ fontSize: '1rem', fontWeight: 650 }}>{tpl.name}</h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>{tpl.description}</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  void createItem({
                    type: tpl.type,
                    title: `${tpl.titlePrefix}New Entry`,
                    content: tpl.content,
                    tags: tpl.tags,
                    category: tpl.category,
                    status: 'active',
                  }).then((created) => {
                    selectItem(created.id, { openInStudio: true });
                    pushToast({ tone: 'success', message: `Launched ${tpl.name} in Thought Studio.` });
                  });
                }}
              >
                <Sparkles size={13} /> Launch Workflow Note
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
