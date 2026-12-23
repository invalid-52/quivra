import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Compass,
  Crosshair,
  FileEdit,
  FolderKanban,
  Inbox,
  Layers,
  Lightbulb,
  Menu,
  Palette,
  PanelRight,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import { WorkspaceProvider, useWorkspace } from './WorkspaceContext';
import type { DestinationId } from '../types/quivra';
import { THEME_PRESETS } from '../utils/defaults';
import { TodayView } from '../features/today/TodayView';
const CaptureView = React.lazy(() => import('../features/capture/CaptureView').then(module => ({default: module.CaptureView})));
const InboxView = React.lazy(() => import('../features/library/InboxView').then(module => ({default: module.InboxView})));
const LibraryView = React.lazy(() => import('../features/library/LibraryView').then(module => ({default: module.LibraryView})));
const CollectionsView = React.lazy(() => import('../features/library/CollectionsView').then(module => ({default: module.CollectionsView})));
const ThoughtStudioView = React.lazy(() => import('../features/editor/ThoughtStudioView').then(module => ({default: module.ThoughtStudioView})));
import { CognitiveAtlasView } from '../features/atlas/CognitiveAtlasView';
const ChronicleView = React.lazy(() => import('../features/chronicle/ChronicleView').then(module => ({default: module.ChronicleView})));
const IdeaIncubatorView = React.lazy(() => import('../features/incubator/IdeaIncubatorView').then(module => ({default: module.IdeaIncubatorView})));
const RecallView = React.lazy(() => import('../features/recall/RecallView').then(module => ({default: module.RecallView})));
const FocusView = React.lazy(() => import('../features/focus/FocusView').then(module => ({default: module.FocusView})));
const IdentityStudioView = React.lazy(() => import('../features/customization/IdentityStudioView').then(module => ({default: module.IdentityStudioView})));
const SettingsView = React.lazy(() => import('../features/settings/SettingsView').then(module => ({default: module.SettingsView})));
const CognitiveLensView = React.lazy(() => import('../features/intelligence/CognitiveLensView').then(module => ({default: module.CognitiveLensView})));
const SyncCenterView = React.lazy(() => import('../features/synchronization/SyncCenterView').then(module => ({default: module.SyncCenterView})));
const AccountView = React.lazy(() => import('../features/authentication/AccountView').then(module => ({default: module.AccountView})));
import { AuthCallbackView } from '../features/authentication/AuthCallbackView';
import { RightInspector } from '../components/RightInspector';
import { CommandPalette } from '../components/CommandPalette';

const RelayView = React.lazy(() => import('../features/relay/RelayView'));
const Landing = React.lazy(() => import('../features/landing/Landing'));

const DEST_META: Record<DestinationId, { labelKey?: keyof ReturnType<typeof useWorkspace>['preferences']['terminology']; fallback: string; icon: React.ReactNode }> = {
  today: { fallback: 'Today', icon: <Sun size={17} /> },
  capture: { fallback: 'Capture', icon: <Plus size={17} /> },
  inbox: { labelKey: 'inbox', fallback: 'Inbox', icon: <Inbox size={17} /> },
  library: { labelKey: 'library', fallback: 'Library', icon: <BookOpen size={17} /> },
  collections: { labelKey: 'collections', fallback: 'Collections', icon: <FolderKanban size={17} /> },
  studio: { fallback: 'Thought Studio', icon: <FileEdit size={17} /> },
  atlas: { labelKey: 'atlas', fallback: 'Cognitive Atlas', icon: <Compass size={17} /> },
  lens: { fallback: 'Cognitive Lens', icon: <Sparkles size={17} /> },
  chronicle: { fallback: 'Chronicle', icon: <Clock size={17} /> },
  incubator: { fallback: 'Idea Incubator', icon: <Lightbulb size={17} /> },
  recall: { fallback: 'Recall', icon: <Brain size={17} /> },
  focus: { fallback: 'Focus', icon: <Crosshair size={17} /> },
  identity: { fallback: 'Identity Studio', icon: <Palette size={17} /> },
  sync: { fallback: 'Sync & Vault', icon: <RefreshCw size={17} /> },
  account: { fallback: 'Account', icon: <UserCircle2 size={17} /> },
  settings: { fallback: 'Settings', icon: <Settings size={17} /> },
};

function QuivraShell() {
  const {
    ready,
    items,
    flashcards,
    capsules,
    preferences,
    destination,
    setDestination,
    setCommandPaletteOpen,
    inspectorOpen,
    setInspectorOpen,
    mobileNavOpen,
    setMobileNavOpen,
    activateCapsule,
    toasts,
    dismissToast,
    tTerm,
    authUser,
    authCallback,
    syncState,
    syncQueue,
  } = useWorkspace();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setDestination('capture');
      } else if (e.key === 'Escape' && mobileNavOpen) {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mobileNavOpen, setCommandPaletteOpen, setDestination, setMobileNavOpen]);

  const inboxCount = useMemo(() => items.filter((i) => i.status === 'inbox').length, [items]);
  const dueRecallCount = useMemo(() => flashcards.filter((f) => f.dueAt <= Date.now()).length, [flashcards]);
  const activeCapsule = useMemo(
    () => capsules.find((c) => c.id === preferences.activeCapsuleId) ?? null,
    [capsules, preferences.activeCapsuleId],
  );

  const themeMode = THEME_PRESETS[preferences.themePreset]?.mode ?? 'dark';
  const markSrc = themeMode === 'light' ? '/assets/brand/quivra-mark-light.svg' : '/assets/brand/quivra-mark.svg';
  const relayLink = (
    <a className="rail-item" href="/relay" aria-label="Relay" title="Relay">
      <Radio size={17} />
      {!railCollapsed && <span className="rail-item-label">Relay</span>}
    </a>
  );

  const getDestLabel = (id: DestinationId): string => {
    const meta = DEST_META[id];
    if (meta.labelKey) return tTerm(meta.labelKey);
    return meta.fallback;
  };

  const handleNavSelect = (id: DestinationId) => {
    setDestination(id);
    setMobileNavOpen(false);
  };

  const renderMainDestination = () => {
    if (!ready) {
      return (
        <div className="atlas-card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
          Initializing QUIVRA Cognitive Atlas…
        </div>
      );
    }
    switch (destination) {
      case 'today':
        return <TodayView />;
      case 'capture':
        return <CaptureView />;
      case 'inbox':
        return <InboxView />;
      case 'library':
        return <LibraryView />;
      case 'collections':
        return <CollectionsView />;
      case 'studio':
        return <ThoughtStudioView key={authUser?.id ?? 'guest'} />;
      case 'atlas':
        return <CognitiveAtlasView />;
      case 'lens':
        return <CognitiveLensView key={authUser?.id ?? 'guest'} />;
      case 'chronicle':
        return <ChronicleView />;
      case 'incubator':
        return <IdeaIncubatorView />;
      case 'recall':
        return <RecallView />;
      case 'focus':
        return <FocusView />;
      case 'identity':
        return <IdentityStudioView />;
      case 'sync':
        return <SyncCenterView />;
      case 'account':
        return <AccountView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <TodayView />;
    }
  };

  if (authCallback.active) {
    return <AuthCallbackView />;
  }

  return (
    <div
      className={`quivra-shell${railCollapsed ? ' rail-collapsed' : ''}${preferences.showTopographicBg ? ' topo-enabled' : ''}`}
    >
      <a className="skip-navigation" href="#main-content">Skip to workspace</a>
      {/* Mobile backdrop */}
      <div
        className={`rail-backdrop${mobileNavOpen ? ' open' : ''}`}
        onClick={() => setMobileNavOpen(false)}
        aria-hidden="true"
      />

      {/* Collapsible Navigation Rail */}
      <aside
        className={`nav-rail${mobileNavOpen ? ' mobile-open' : ''}`}
        aria-label="Primary Workspace Navigation"
      >
        <div className="rail-header">
          <button
            type="button"
            className="rail-brand"
            onClick={() => handleNavSelect('today')}
            title="QUIVRA — The Cognitive Atlas"
          >
            <img src={markSrc} alt="QUIVRA mark" width={30} height={30} style={{ flexShrink: 0 }} />
            {!railCollapsed && (
              <div>
                <span className="rail-brand-title">QUIVRA</span>
                <span className="rail-brand-sub">Living Atlas</span>
              </div>
            )}
          </button>

          <button
            type="button"
            className="icon-btn desktop-only"
            style={{ width: 28, height: 28 }}
            onClick={() => setRailCollapsed((c) => !c)}
            aria-label={railCollapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
          >
            {railCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>

          <button
            type="button"
            className="icon-btn mobile-only"
            style={{ width: 28, height: 28 }}
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={14} />
          </button>
        </div>

        <nav className="rail-nav-list">
          {preferences.navOrder.map((id) => {
            const meta = DEST_META[id];
            if (!meta) return null;
            const label = getDestLabel(id);
            const active = destination === id;
            const badge = id === 'inbox' && inboxCount > 0 ? inboxCount : id === 'recall' && dueRecallCount > 0 ? dueRecallCount : null;
            return (
              <React.Fragment key={id}>
              {!railCollapsed && ['today','studio','chronicle','identity'].includes(id) && <span className="rail-group">{({today:'Workspace',studio:'Knowledge tools',chronicle:'Personal space',identity:'Preferences'} as Record<string,string>)[id]}</span>}
              <button
                type="button"
                className={`rail-item${active ? ' active' : ''}`}
                onClick={() => handleNavSelect(id)}
                title={label}
                aria-current={active ? 'page' : undefined}
              >
                <span style={{ flexShrink: 0, display: 'inline-flex' }}>{meta.icon}</span>
                {!railCollapsed && <span className="rail-item-label">{label}</span>}
                {!railCollapsed && badge !== null && <span className="rail-badge">{badge}</span>}
              </button>
              {id === 'capture' && relayLink}
              </React.Fragment>
            );
          })}
          {!preferences.navOrder.includes('capture') && relayLink}
        </nav>

        <div className="rail-footer">
          {!railCollapsed ? (
            <>
              <span>{isOffline ? 'Offline Local Mode' : 'Local-First Active'}</span>
              <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>RHLIVERSE</span>
            </>
          ) : (
            <span title="Local-first RHLIVERSE" style={{ margin: '0 auto', color: 'var(--accent-primary)' }}>
              ●
            </span>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="workspace-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>
            <div className="topbar-title-group">
              <h1 className="topbar-title">{getDestLabel(destination)}</h1>
              <span className="topbar-sub">Your knowledge, beautifully connected.</span>
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="pill pill-btn desktop-only"
              onClick={() => setDestination(authUser ? 'sync' : 'account')}
              title="Cloud sync and account status"
            >
              <Cloud size={12} />
              <span>
                {!authUser
                  ? 'Guest Local'
                  : syncState === 'syncing'
                    ? 'Syncing…'
                    : syncQueue.length > 0
                      ? `Pending (${syncQueue.length})`
                      : syncState === 'synced'
                        ? 'Synced'
                        : syncState}
              </span>
            </button>

            {activeCapsule && (
              <div className="pill desktop-only" style={{ borderColor: activeCapsule.color, color: activeCapsule.color }}>
                <Layers size={12} />
                <span>{activeCapsule.name}</span>
                <button
                  type="button"
                  onClick={() => void activateCapsule(undefined)}
                  aria-label="Deactivate active capsule"
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit' }}
                >
                  <X size={11} />
                </button>
              </div>
            )}

            <button
              type="button"
              className="search-trigger"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open universal search and command palette"
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <Search size={14} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Search workspace…
                </span>
              </span>
              <span className="kbd-hint">Ctrl K</span>
            </button>

            <button
              type="button"
              className="btn btn-primary btn-sm desktop-only"
              onClick={() => setDestination('capture')}
            >
              <Plus size={14} /> Capture
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setInspectorOpen(!inspectorOpen)}
              aria-label={inspectorOpen ? 'Hide contextual inspector' : 'Show contextual inspector'}
              title="Toggle Contextual Inspector"
              style={{ borderColor: inspectorOpen ? 'var(--accent-secondary)' : undefined }}
            >
              <PanelRight size={16} />
            </button>
          </div>
        </header>

        <main className="workspace-content" id="main-content">
          <React.Suspense fallback={<p role="status">Opening workspace…</p>}>{renderMainDestination()}</React.Suspense>
        </main>

        <footer className="quivra-footer">
          <span>
            <strong>QUIVRA</strong> — Your knowledge, beautifully connected.
          </span>
          <span>Crafted by RHLIVERSE</span>
        </footer>
      </div>

      {/* Contextual Right Inspector */}
      <RightInspector key={authUser?.id ?? 'guest'} />

      {/* Mobile Floating Quick Capture Button */}
      <button
        type="button"
        className="mobile-capture-fab"
        onClick={() => setDestination('capture')}
        aria-label="Quick Capture"
        title="Quick Capture"
      >
        <Plus size={22} />
      </button>

      {/* Command Palette */}
      <CommandPalette />

      {/* Accessible Toast Stack */}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="toast-card"
            style={{
              borderLeft: `3px solid ${
                toast.tone === 'error'
                  ? 'var(--accent-coral)'
                  : toast.tone === 'warning'
                    ? 'var(--accent-amber)'
                    : 'var(--accent-primary)'
              }`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Sparkles size={14} color="var(--accent-primary)" />
              <span>{toast.message}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={12} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  if (path === '/') return <React.Suspense fallback={null}><Landing /></React.Suspense>;
  return (
    <WorkspaceProvider>
      {path === '/relay' ? (
        <React.Suspense fallback={<p role="status">Opening Relay…</p>}>
          <RelayView />
        </React.Suspense>
      ) : <QuivraShell />}
    </WorkspaceProvider>
  );
}
