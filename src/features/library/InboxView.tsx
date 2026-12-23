import { useState } from 'react';
import { Archive, CheckCircle2, Edit3, Sparkles, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { formatRelativeTime } from '../../utils/dates';
import { resolveTypeMeta } from '../../utils/defaults';
import { QuickCaptureBar } from '../capture/QuickCaptureBar';
import { filterAuthorizedKnowledge, runQuivraAI } from '../../intelligence/quivraIntelligence';

export function InboxView() {
  const { items, collections, preferences, workspaceId, updateItem, trashItem, selectItem, pushToast, tTerm } = useWorkspace();
  const [aiTriageMap, setAiTriageMap] = useState<Record<string, string>>({});
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);

  const handleAnalyzeInboxItem = async (item: typeof items[number]) => {
    if (!filterAuthorizedKnowledge([item],collections).length) {
      pushToast({ tone: 'warning', message: 'Item is marked AI-Restricted.' });
      return;
    }
    setAiBusyId(item.id);
    const res = await runQuivraAI({
      settings: preferences.ai,
      workspaceId,
      action: 'inbox-triage',
      prompt: `Title: ${item.title}\nContent: ${item.content}\nAvailable collections: ${collections.filter(c=>!c.aiExcluded).map((c) => c.name).join(', ')}`,
      selectedItemIds: [item.id],
    });
    setAiBusyId(null);
    if (res.ok && res.output) {
      setAiTriageMap((prev) => ({ ...prev, [item.id]: res.output! }));
    } else {
      pushToast({ tone: 'warning', message: res.error ?? 'QUIVRA AI triage unavailable.' });
    }
  };

  const inboxItems = items
    .filter((i) => i.status === 'inbox')
    .sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
            {tTerm('inbox')} ({inboxItems.length})
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 3 }}>
            Sort new captures, link them or move them to {tTerm('library')}.
          </p>
        </div>
      </div>

      <QuickCaptureBar compact defaultStatus="inbox" />

      {inboxItems.length === 0 ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: '42px 20px' }}>
          <img
            className="paper-empty" src="/assets/art/ridge-960.webp"
            alt=""
            style={{ width: 220, maxWidth: '100%', margin: '0 auto 12px', display: 'block' }}
          />
          <h3 style={{ fontSize: '1.05rem', marginBottom: 6 }}>Inbox Clear</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            Every captured thought has been processed into your Cognitive Atlas.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {inboxItems.map((item) => {
            const meta = resolveTypeMeta(item.type, preferences.customTypes);
            return (
              <div
                key={item.id}
                className="atlas-card"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  borderLeft: `3px solid ${meta.color}`,
                }}
              >
                <div style={{ flex: '1 1 280px', minWidth: 0, cursor: 'pointer' }} onClick={() => selectItem(item.id)}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span className="pill" style={{ color: meta.color, fontSize: '0.7rem' }}>
                      {meta.label}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <h3 style={{ fontSize: '0.98rem', fontWeight: 650 }}>{item.title}</h3>
                  <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    {item.content.slice(0, 180)}
                    {item.content.length > 180 ? '…' : ''}
                  </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <select
                    className="select"
                    aria-label={`Assign collection for ${item.title}`}
                    value={item.collectionId ?? ''}
                    onChange={(e) => {
                      const colId = e.target.value || undefined;
                      void updateItem(item.id, { collectionId: colId, status: colId ? 'active' : item.status });
                      if (colId) pushToast({ tone: 'success', message: 'Filed into collection and marked Active.' });
                    }}
                    style={{ width: 'auto', minWidth: 150, fontSize: '0.8rem', padding: '5px 8px' }}
                  >
                    <option value="">Assign {tTerm('collection')}…</option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      void updateItem(item.id, { status: 'active' });
                      pushToast({ tone: 'success', message: `Moved "${item.title}" to ${tTerm('library')}.` });
                    }}
                  >
                    <CheckCircle2 size={14} /> Promote
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={aiBusyId === item.id}
                    onClick={() => void handleAnalyzeInboxItem(item)}
                    title="Analyze with QUIVRA AI"
                  >
                    <Sparkles size={13} /> {aiBusyId === item.id ? 'Analyzing…' : 'AI Triage'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => selectItem(item.id, { openInStudio: true })}
                  >
                    <Edit3 size={14} /> Edit
                  </button>

                  <button
                    type="button"
                    className="icon-btn"
                    title="Archive"
                    aria-label="Archive item"
                    onClick={() => void updateItem(item.id, { status: 'archived' })}
                  >
                    <Archive size={14} />
                  </button>

                  <button
                    type="button"
                    className="icon-btn"
                    title="Move to Trash"
                    aria-label="Trash item"
                    onClick={() => void trashItem(item.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {aiTriageMap[item.id] && (
                  <div
                    style={{
                      flexBasis: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-subtle)',
                      border: '1px solid color-mix(in srgb, var(--accent-primary) 35%, transparent)',
                      fontSize: '0.8rem',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <strong style={{ color: 'var(--accent-primary)', fontSize: '0.73rem' }}>QUIVRA AI Triage Suggestion</strong>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setAiTriageMap((prev) => {
                          const next = { ...prev };
                          delete next[item.id];
                          return next;
                        })}
                      >
                        Dismiss
                      </button>
                    </div>
                    {aiTriageMap[item.id]}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
