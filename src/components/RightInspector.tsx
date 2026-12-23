import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  History,
  Link2,
  Plus,
  Sparkles,
  Trash2,
  X,
  Bot,
} from 'lucide-react';
import type { ItemPriority, ItemStatus, RelationType } from '../types/quivra';
import { useWorkspace } from '../app/WorkspaceContext';
import { computeSynapseSuggestionsForItem } from '../intelligence/synapse';
import { runQuivraAI } from '../intelligence/quivraIntelligence';
import { formatReadableDate, formatRelativeTime } from '../utils/dates';
import { resolveTypeMeta } from '../utils/defaults';

export function RightInspector() {
  const {
    items,
    collections,
    links,
    revisions,
    preferences,
    workspaceId,
    selectedItemId,
    selectItem,
    inspectorOpen,
    setInspectorOpen,
    updateItem,
    updatePreferences,
    createLink,
    deleteLink,
    createRevisionSnapshot,
    setDestination,
    pushToast,
  } = useWorkspace();

  const [newTag, setNewTag] = useState('');
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkRelation, setLinkRelation] = useState<RelationType>('relates-to');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{ output: string; model?: string } | null>(null);

  const item = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId],
  );

  const itemLinks = useMemo(() => {
    if (!item) return [];
    return links
      .filter((l) => l.sourceId === item.id || l.targetId === item.id)
      .map((l) => {
        const otherId = l.sourceId === item.id ? l.targetId : l.sourceId;
        const other = items.find((i) => i.id === otherId);
        return { link: l, other, direction: l.sourceId === item.id ? 'outgoing' : 'incoming' as const };
      })
      .filter((entry) => Boolean(entry.other));
  }, [item, links, items]);

  const itemRevisions = useMemo(() => {
    if (!item) return [];
    return revisions.filter((r) => r.itemId === item.id).sort((a, b) => b.createdAt - a.createdAt);
  }, [item, revisions]);

  const suggestions = useMemo(() => {
    if (!item || !preferences.synapseEnabled) return [];
    const dismissed = new Set(preferences.dismissedSuggestions);
    return computeSynapseSuggestionsForItem(item, items, links, collections, dismissed, 5);
  }, [item, items, links, collections, preferences.synapseEnabled, preferences.dismissedSuggestions]);

  if (!inspectorOpen) return null;

  const activeCandidates = items.filter((i) => i.id !== item?.id && i.status !== 'trashed').slice(0, 60);

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!item || !newTag.trim()) return;
    const clean = newTag.trim().toLowerCase();
    if (!item.tags.includes(clean)) {
      void updateItem(item.id, { tags: [...item.tags, clean] });
    }
    setNewTag('');
  };

  const handleCreateExplicitLink = async () => {
    if (!item || !linkTargetId) return;
    await createLink(item.id, linkTargetId, linkRelation);
    setLinkTargetId('');
    pushToast({ tone: 'success', message: 'Connection created in Cognitive Atlas.' });
  };

  const handleDismissSuggestion = (suggestionId: string) => {
    void updatePreferences({
      dismissedSuggestions: [...preferences.dismissedSuggestions, suggestionId],
    });
  };

  const handleRunAI = async (task: 'summarize' | 'suggest-tags' | 'extract-actions') => {
    if (!item || item.aiRestricted) return;
    setAiLoading(true);
    setAiResult(null);
    const res = await runQuivraAI({
      settings: preferences.ai,
      workspaceId,
      action: task === 'extract-actions' ? 'action-extract' : 'studio-edit',
      studioAction: task,
      selectionText: item.content,
      prompt: `Perform ${task} on "${item.title}".`,
      selectedItemIds: [item.id],
    });
    setAiLoading(false);
    if (res.ok && res.output) {
      setAiResult({ output: res.output, model: res.model });
    } else {
      pushToast({ tone: 'warning', message: res.error ?? 'QUIVRA AI request failed.' });
    }
  };

  return (
    <aside className="inspector-pane" aria-label="Contextual Inspector">
      <div className="inspector-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={16} color="var(--accent-secondary)" />
          <strong style={{ fontSize: '0.88rem' }}>Contextual Inspector</strong>
        </div>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 28, height: 28 }}
          onClick={() => setInspectorOpen(false)}
          aria-label="Close inspector"
        >
          <X size={14} />
        </button>
      </div>

      {!item ? (
        <div className="inspector-body" style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          <img
            className="paper-empty" src="/assets/art/bloom-960.webp"
            alt=""
            style={{ width: '100%', maxWidth: 200, margin: '8px auto', display: 'block', opacity: 0.9 }}
          />
          <p style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 500 }}>
            Select any knowledge item
          </p>
          <p style={{ textAlign: 'center' }}>
            Inspect properties, backlinks, revision snapshots, and explainable Synapse suggestions here.
          </p>
        </div>
      ) : (
        <div className="inspector-body">
          {/* Header & quick open */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <span className="pill" style={{ color: resolveTypeMeta(item.type, preferences.customTypes).color }}>
                {resolveTypeMeta(item.type, preferences.customTypes).label}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => selectItem(item.id, { openInStudio: true })}
              >
                <Edit3 size={13} />
                Open in Studio
              </button>
            </div>
            <h3 style={{ fontSize: '1rem', fontWeight: 650, lineHeight: 1.35 }}>{item.title}</h3>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
              Created {formatReadableDate(item.createdAt)} · Updated {formatRelativeTime(item.updatedAt)}
            </p>
          </div>

          {/* Properties */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Status
              <select
                className="select"
                style={{ marginTop: 3, fontSize: '0.8rem' }}
                value={item.status}
                onChange={(e) => void updateItem(item.id, { status: e.target.value as ItemStatus })}
              >
                <option value="inbox">Inbox</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
                <option value="trashed">Trashed</option>
              </select>
            </label>

            <label style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Priority
              <select
                className="select"
                style={{ marginTop: 3, fontSize: '0.8rem' }}
                value={item.priority}
                onChange={(e) => void updateItem(item.id, { priority: e.target.value as ItemPriority })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </label>

            <label style={{ fontSize: '0.74rem', color: 'var(--text-muted)', gridColumn: '1 / -1' }}>
              Collection
              <select
                className="select"
                style={{ marginTop: 3, fontSize: '0.8rem' }}
                value={item.collectionId ?? ''}
                onChange={(e) => void updateItem(item.id, { collectionId: e.target.value || undefined })}
              >
                <option value="">Unassigned</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Review Date
              <input
                type="date"
                className="input"
                style={{ marginTop: 3, fontSize: '0.78rem', padding: '6px 8px' }}
                value={item.reviewDate ?? ''}
                onChange={(e) => void updateItem(item.id, { reviewDate: e.target.value || undefined })}
              />
            </label>

            <label style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Event Date
              <input
                type="date"
                className="input"
                style={{ marginTop: 3, fontSize: '0.78rem', padding: '6px 8px' }}
                value={item.eventDate ?? ''}
                onChange={(e) => void updateItem(item.id, { eventDate: e.target.value || undefined })}
              />
            </label>

            <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.77rem', color: 'var(--text-secondary)', paddingTop: 4 }}>
              <input
                type="checkbox"
                checked={Boolean(item.aiRestricted)}
                onChange={(e) => void updateItem(item.id, { aiRestricted: e.target.checked })}
              />
              AI-Restricted (never send to Groq AI)
            </label>
          </div>

          {/* Tags */}
          <div>
            <div className="section-heading">Tags</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
              {item.tags.map((tag) => (
                <span key={tag} className="pill" style={{ fontSize: '0.73rem' }}>
                  #{tag}
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag}`}
                    onClick={() => void updateItem(item.id, { tags: item.tags.filter((t) => t !== tag) })}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)' }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
            <form onSubmit={handleAddTag} style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="input"
                placeholder="Add tag…"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
              />
              <button type="submit" className="btn btn-sm" aria-label="Add tag">
                <Plus size={13} />
              </button>
            </form>
          </div>

          {/* Explicit Graph Links & Backlinks */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="section-heading" style={{ margin: 0 }}>
                Connections ({itemLinks.length})
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDestination('atlas')}
              >
                View in Atlas
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
              {itemLinks.map(({ link, other, direction }) => (
                <div
                  key={link.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '6px 9px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.78rem',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => other && selectItem(other.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <span style={{ color: 'var(--accent-secondary)', fontSize: '0.68rem', display: 'block' }}>
                      {direction === 'outgoing' ? '→' : '←'} {link.relationType}
                    </span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{other?.title}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => void deleteLink(link.id)}
                    aria-label="Remove connection"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <select
                className="select"
                style={{ fontSize: '0.78rem', padding: '6px 8px' }}
                value={linkTargetId}
                onChange={(e) => setLinkTargetId(e.target.value)}
                aria-label="Target knowledge item to link"
              >
                <option value="">Connect to item…</option>
                {activeCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              {linkTargetId && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <select
                    className="select"
                    style={{ fontSize: '0.78rem', padding: '5px 8px' }}
                    value={linkRelation}
                    onChange={(e) => setLinkRelation(e.target.value as RelationType)}
                  >
                    <option value="relates-to">relates-to</option>
                    <option value="supports">supports</option>
                    <option value="contradicts">contradicts</option>
                    <option value="expands">expands</option>
                    <option value="implements">implements</option>
                    <option value="references">references</option>
                    <option value="inspired-by">inspired-by</option>
                  </select>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateExplicitLink}>
                    <Link2 size={12} /> Link
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Synapse Explainable Discovery */}
          {preferences.synapseEnabled && (
            <div>
              <div className="section-heading">Synapse Suggestions</div>
              {suggestions.length === 0 ? (
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  No new unlinked suggestions yet. Add tags or detailed notes to discover connections.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {suggestions.map((sug) => (
                    <div
                      key={sug.id}
                      style={{
                        padding: '9px 10px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-subtle)',
                        border: '1px dashed color-mix(in srgb, var(--accent-secondary) 40%, transparent)',
                        fontSize: '0.78rem',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => selectItem(sug.targetId)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          textAlign: 'left',
                          color: 'var(--text-primary)',
                          fontWeight: 600,
                          cursor: 'pointer',
                          marginBottom: 4,
                        }}
                      >
                        {sug.targetItem.title}
                      </button>
                      <p style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginBottom: 7 }}>
                        {sug.reasons.join(' · ')}
                      </p>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void createLink(item.id, sug.targetId, 'relates-to', sug.reasons[0])}
                        >
                          <Check size={12} /> Connect
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleDismissSuggestion(sug.id)}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Local Revisions */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="section-heading" style={{ margin: 0 }}>
                <History size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Revisions ({itemRevisions.length})
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void createRevisionSnapshot(item.id, 'Saved from Inspector')}
              >
                Snapshot
              </button>
            </div>
            {itemRevisions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {itemRevisions.slice(0, 4).map((rev) => (
                  <div
                    key={rev.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.75rem',
                      padding: '5px 8px',
                      background: 'var(--bg-subtle)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--text-secondary)' }}>{rev.summary}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>
                        {formatRelativeTime(rev.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        void updateItem(
                          item.id,
                          { title: rev.title, content: rev.content },
                          { recordRevision: 'Pre-restore backup' },
                        )
                      }
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Optional AI Assistant (only when explicitly enabled & consented) */}
          {preferences.ai.enabled && (
            <div
              style={{
                padding: 10,
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Bot size={14} color="var(--accent-primary)" />
                  <strong style={{ fontSize: '0.8rem' }}>QUIVRA Intelligence</strong>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDestination('lens')}>
                  Open Lens
                </button>
              </div>
              {item.aiRestricted ? (
                <p style={{ fontSize: '0.75rem', color: 'var(--accent-amber)' }}>
                  This note is marked AI-Restricted and is excluded from Groq processing.
                </p>
              ) : !preferences.ai.consentGranted ? (
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  External consent required in Settings before sending authorized notes.
                </p>
              ) : (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    <button type="button" className="btn btn-sm" disabled={aiLoading} onClick={() => void handleRunAI('summarize')}>
                      Summarize
                    </button>
                    <button type="button" className="btn btn-sm" disabled={aiLoading} onClick={() => void handleRunAI('suggest-tags')}>
                      Suggest Tags
                    </button>
                    <button type="button" className="btn btn-sm" disabled={aiLoading} onClick={() => void handleRunAI('extract-actions')}>
                      Extract Actions
                    </button>
                  </div>
                  {aiResult && (
                    <div style={{ marginTop: 8, fontSize: '0.78rem', padding: 8, borderRadius: 6, background: 'var(--bg-surface)' }}>
                      <div style={{ fontSize: '0.68rem', color: 'var(--accent-primary)', marginBottom: 4 }}>
                        AI-generated ({aiResult.model}) · Source: {item.title}
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{aiResult.output}</div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
