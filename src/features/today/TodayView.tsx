import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Pin,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { QuickCaptureBar } from '../capture/QuickCaptureBar';
import { MiniAtlasPreview } from '../atlas/CognitiveAtlasView';
import { analyzeWorkspaceInsights } from '../../intelligence/synapse';
import { formatRelativeTime } from '../../utils/dates';
import type { DashboardWidgetConfig } from '../../types/quivra';

export function TodayView() {
  const {
    items,
    collections,
    links,
    flashcards,
    capsules,
    preferences,
    selectItem,
    setDestination,
    setSelectedCollectionId,
    updatePreferences,
    activateCapsule,
    consolidateTag,
    updateItem,
    loadDemoWorkspaceData,
    pushToast,
    tTerm,
  } = useWorkspace();

  const [customizeOpen, setCustomizeOpen] = useState(false);

  const activeItems = useMemo(() => items.filter((i) => i.status !== 'trashed'), [items]);
  const pinnedItems = useMemo(() => activeItems.filter((i) => i.pinned).slice(0, 6), [activeItems]);
  const recentAccessed = useMemo(
    () => [...activeItems].sort((a, b) => b.accessedAt - a.accessedAt).slice(0, 5),
    [activeItems],
  );
  const inboxItems = useMemo(
    () => activeItems.filter((i) => i.status === 'inbox').sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
    [activeItems],
  );
  const upcomingReviews = useMemo(
    () =>
      activeItems
        .filter((i) => Boolean(i.reviewDate))
        .sort((a, b) => (a.reviewDate ?? '').localeCompare(b.reviewDate ?? ''))
        .slice(0, 5),
    [activeItems],
  );
  const dueFlashcardsCount = useMemo(
    () => flashcards.filter((f) => f.dueAt <= Date.now()).length,
    [flashcards],
  );

  const insights = useMemo(
    () => (preferences.synapseEnabled ? analyzeWorkspaceInsights(activeItems, links, collections) : null),
    [activeItems, links, collections, preferences.synapseEnabled],
  );

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const next = [...preferences.dashboardWidgets];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    void updatePreferences({ dashboardWidgets: next });
  };

  const toggleWidgetVis = (id: DashboardWidgetConfig['id']) => {
    const next = preferences.dashboardWidgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w));
    void updatePreferences({ dashboardWidgets: next });
  };

  const toggleWidgetSize = (id: DashboardWidgetConfig['id']) => {
    const next = preferences.dashboardWidgets.map((w) =>
      w.id === id ? { ...w, size: w.size === 'wide' ? ('compact' as const) : ('wide' as const) } : w,
    );
    void updatePreferences({ dashboardWidgets: next });
  };

  const renderWidget = (w: DashboardWidgetConfig) => {
    if (!w.visible) return null;
    const spanClass = w.size === 'wide' ? 'widget-wide' : '';

    if (w.id === 'quick-capture') {
      return (
        <div key={w.id} className={spanClass}>
          <QuickCaptureBar compact defaultStatus="inbox" />
        </div>
      );
    }

    if (w.id === 'workspace-stats') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div className="section-heading">Your library in numbers</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
            <div style={{ padding: 10, borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>
                {activeItems.length}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Knowledge Items</div>
            </div>
            <div style={{ padding: 10, borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-secondary)' }}>
                {links.length}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Explicit Links</div>
            </div>
            <div style={{ padding: 10, borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-amber)' }}>
                {collections.length}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{tTerm('collections')}</div>
            </div>
            <div style={{ padding: 10, borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                {activeItems.filter(item => item.status === 'inbox').length}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{tTerm('inbox')} Queue</div>
            </div>
            <div style={{ padding: 10, borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>
                {dueFlashcardsCount}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Recall Due</div>
            </div>
          </div>
        </section>
      );
    }

    if (w.id === 'continue-working') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div className="section-heading">Continue Where You Left Off</div>
          {recentAccessed.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No recently accessed knowledge yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {recentAccessed.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => selectItem(it.id, { openInStudio: true })}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontWeight: 550, fontSize: '0.86rem' }}>{it.title}</span>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{formatRelativeTime(it.accessedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (w.id === 'pinned') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div className="section-heading">
            <Pin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Pinned Knowledge
          </div>
          {pinnedItems.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Pin essential notes or references to keep them anchored here.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {pinnedItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => selectItem(it.id, { openInStudio: true })}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontWeight: 550, fontSize: '0.86rem' }}>{it.title}</span>
                  <span className="pill" style={{ fontSize: '0.68rem' }}>{it.type}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (w.id === 'atlas-preview') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div className="section-heading">Cognitive Atlas Preview</div>
          <MiniAtlasPreview onExplore={() => setDestination('atlas')} />
        </section>
      );
    }

    if (w.id === 'synapse-rediscovery') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div className="section-heading">Synapse Knowledge Discovery</div>
          {!insights ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Synapse discovery is disabled in Settings.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.82rem' }}>
              {insights.orphans.slice(0, 2).map((orp) => (
                <div key={orp.id} style={{ padding: '7px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)' }}>
                  <span style={{ color: 'var(--accent-amber)', fontSize: '0.72rem', display: 'block' }}>Orphaned item (0 links or shared tags)</span>
                  <button
                    type="button"
                    onClick={() => selectItem(orp.id)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-primary)', fontWeight: 600 }}
                  >
                    {orp.title}
                  </button>
                </div>
              ))}
              {insights.tagConsolidations.slice(0, 1).map((tc) => (
                <div
                  key={tc.canonical}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>
                    Consolidate tags <strong>{tc.variants.join(' / ')}</strong> → #{tc.canonical}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void consolidateTag(tc.variants, tc.canonical).then((n) =>
                        pushToast({ tone: 'success', message: `Normalized tag across ${n} items.` }),
                      )
                    }
                  >
                    Merge
                  </button>
                </div>
              ))}
              {insights.collectionSuggestions.slice(0, 1).map((cs) => (
                <div
                  key={cs.item.id}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <div>
                    <strong>{cs.item.title}</strong>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{cs.reason}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void updateItem(cs.item.id, { collectionId: cs.collection.id })}
                  >
                    File
                  </button>
                </div>
              ))}
              {insights.orphans.length === 0 && insights.tagConsolidations.length === 0 && insights.collectionSuggestions.length === 0 && (
                <p style={{ color: 'var(--text-muted)' }}>Your network is cleanly connected with no urgent tag duplicates or orphans.</p>
              )}
            </div>
          )}
        </section>
      );
    }

    if (w.id === 'inbox-triage') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="section-heading" style={{ margin: 0 }}>{tTerm('inbox')} Awaiting Triage</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDestination('inbox')}>
              Open {tTerm('inbox')}
            </button>
          </div>
          {inboxItems.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No unprocessed inbox items.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {inboxItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => selectItem(it.id)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                  }}
                >
                  {it.title}
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (w.id === 'upcoming-reviews') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="section-heading" style={{ margin: 0 }}>Upcoming Reviews & Recall</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDestination('recall')}>
              Open Recall ({dueFlashcardsCount} due)
            </button>
          </div>
          {upcomingReviews.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No scheduled review dates set on notes.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {upcomingReviews.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => selectItem(it.id, { openInStudio: true })}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                  }}
                >
                  <span>{it.title}</span>
                  <span style={{ color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}>{it.reviewDate}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (w.id === 'active-collections') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="section-heading" style={{ margin: 0 }}>Active {tTerm('collections')}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDestination('collections')}>
              View All
            </button>
          </div>
          {collections.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Create collections to group related notes and projects.</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="pill pill-btn"
                  style={{ borderColor: c.color, color: c.color }}
                  onClick={() => {
                    setSelectedCollectionId(c.id);
                    setDestination('collections');
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (w.id === 'context-capsules') {
      return (
        <section key={w.id} className={`atlas-card ${spanClass}`}>
          <div className="section-heading">Context Capsules</div>
          {capsules.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Bundle curated notes & links into a reusable Context Capsule.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {capsules.map((cap) => (
                <div
                  key={cap.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.86rem' }}>{cap.name}</strong>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{cap.itemIds.length} items</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void activateCapsule(cap.id);
                      setDestination('focus');
                    }}
                  >
                    <Play size={12} /> Launch
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    return null;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <header className="atlas-home-header">
        <div>
          <time>{new Intl.DateTimeFormat(undefined, {weekday: 'long', month: 'long', day: 'numeric'}).format(new Date())}</time>
          <h2>{preferences.workspaceName}</h2>
          <p>{preferences.welcomeMessage}</p>
          <button className="btn" type="button" onClick={() => setDestination('lens')}>Open Cognitive Lens</button>
        </div>
        <picture>
          <source media="(max-width: 640px)" srcSet="/assets/artwork/atlas-mobile.webp" />
          <img src="/assets/artwork/atlas-hero.webp" alt="" />
        </picture>
      </header>
      <div className="home-tools">
        <h3>Workspace</h3>
        <button type="button" className="btn btn-sm" aria-expanded={customizeOpen} onClick={() => setCustomizeOpen(!customizeOpen)}>
          <SlidersHorizontal size={15} /> Customize
        </button>
      </div>
      {activeItems.length === 0 && (
        <details className="demo-disclosure">
          <summary>Explore a demonstration workspace</summary>
          <p>Add a sample collection of connected notes, ideas and flashcards to this workspace.</p>
          <button className="btn btn-sm" onClick={() => void loadDemoWorkspaceData()}>Load Demonstration Workspace</button>
        </details>
      )}
      {/* Widget Customizer */}
      {customizeOpen && (
        <div className="atlas-card">
          <label>Workspace density <select className="select" value={preferences.density} onChange={e => void updatePreferences({density: e.target.value as typeof preferences.density})}>
            <option value="compact">Compact</option><option value="balanced">Balanced</option><option value="spacious">Spacious</option>
          </select></label>
          <div className="section-heading">Reposition, Hide, or Resize Dashboard Widgets</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {preferences.dashboardWidgets.map((w, idx) => (
              <div
                key={w.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 500 }}>{w.label}</span>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => moveWidget(idx, -1)} aria-label={`Move ${w.label} up`}>
                    <ArrowUp size={12} />
                  </button>
                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => moveWidget(idx, 1)} aria-label={`Move ${w.label} down`}>
                    <ArrowDown size={12} />
                  </button>
                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => toggleWidgetSize(w.id)} title="Toggle compact/wide" aria-label={`Resize ${w.label}`}>
                    {w.size === 'wide' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                  </button>
                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => toggleWidgetVis(w.id)} aria-label={`Toggle ${w.label} visibility`}>
                    {w.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modular Dashboard Grid */}
      <div className="dashboard-grid">
        {preferences.dashboardWidgets.map((w) => renderWidget(w))}
      </div>
    </div>
  );
}
