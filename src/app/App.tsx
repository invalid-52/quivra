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
  Menu, Moon, Ellipsis, FileText, Home,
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
const CognitiveAtlasView = React.lazy(() => import('../features/atlas/CognitiveAtlasView').then(module => ({ default: module.CognitiveAtlasView })));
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


const DEST_META: Record<DestinationId, { labelKey?: keyof ReturnType<typeof useWorkspace>['preferences']['terminology']; fallback: string; icon: React.ReactNode }> = {
  today: { fallback: 'Today', icon: <Home size={17} /> },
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
    authCallback, selectItem, updatePreferences, syncConflicts,
    syncState,
    syncQueue,
  } = useWorkspace();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [more, setMore] = useState(false);
  const [about,setAbout] = useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const drawer = React.useRef<HTMLElement>(null);
  const scroll = React.useRef(new Map<string,number>());
  useEffect(()=>{
    if(!mobileNavOpen)return;
    setRailCollapsed(false);
    const toggle=trigger.current;
    const nav = drawer.current;
    nav?.querySelector<HTMLButtonElement>('[aria-label="Close navigation menu"]')?.focus({preventScroll:true});
    const cycle = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !nav) return;
      const controls = [...nav.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')]
        .filter(control => control.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    nav?.addEventListener('keydown', cycle);
    const resize=()=>{if(innerWidth>860)setMobileNavOpen(false)};
    window.addEventListener('resize',resize);
    return ()=>{
      nav?.removeEventListener('keydown', cycle);
      window.removeEventListener('resize',resize);
      toggle?.focus({preventScroll:true});
    };
  },[mobileNavOpen]);
  useEffect(()=>{
    const content=document.getElementById('main-content');
    if(!content)return;
    const key=(authUser?.id??'guest')+'/'+destination;
    const top=scroll.current.get(key)??0;
    const frame=requestAnimationFrame(()=>content.scrollTop=top);
    const record=()=>scroll.current.set(key,content.scrollTop);
    content.addEventListener('scroll',record);
    return ()=>{cancelAnimationFrame(frame);content.removeEventListener('scroll',record)};
  },[destination,authUser?.id,ready]);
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
  const markSrc = themeMode === 'light' ? '/assets/brand/quivra.svg' : '/assets/brand/quivra-reverse.svg';
  const relayLink = (
    <a className="rail-item" href="/relay" aria-label="Relay" title="Relay">
      <Radio size={17} />
      {!railCollapsed && <span className="rail-item-label">Relay</span>}
    </a>
  );

  const getDestLabel = (id: DestinationId): string => {
    const meta = DEST_META[id];
    if (id==='incubator' && tTerm('ideas')!=='Ideas')return tTerm('ideas');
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
          Opening your workspace…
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
        return <SettingsView key={authUser?.id ?? 'guest'} />;
      default:
        return <TodayView />;
    }
  };

  if (ready && !authCallback.active && destination==='account' && (!authUser ||
      (new URLSearchParams(location.search).has('recovery') && history.state?.recoveryUser === authUser.id))) {
    return <React.Suspense fallback={<p role="status">Opening account…</p>}><AccountView /></React.Suspense>;
  }
  const primary=['today','library','atlas','lens'];
  const railItem=(id:DestinationId)=>{
    const label=getDestLabel(id);
    const count=id==='inbox'?inboxCount:id==='recall'?dueRecallCount:0;
    return <button key={id} className={'rail-item'+(destination===id?' active':'')} title={label}
      aria-label={label} aria-current={destination===id?'page':undefined} onClick={()=>handleNavSelect(id)}>
      {DEST_META[id].icon}
      {!railCollapsed&&<span className="rail-item-label">{label}</span>}
      {!railCollapsed&&count>0&&<span className="rail-badge">{count}</span>}
    </button>
  };
  const status=isOffline?'Offline':!authUser?'Saved locally':syncConflicts.length?'Conflict':syncState==='error'?'Sync failed':syncState==='syncing'?'Syncing…':syncQueue.length?syncQueue.length+' queued':syncState==='synced'?'Synced':'Saved locally';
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
        id="workspace-navigation" ref={drawer} aria-label="Primary Workspace Navigation"
        role={mobileNavOpen ? 'dialog' : undefined} aria-modal={mobileNavOpen || undefined}
      >
        <div className="rail-header">
          <button
            type="button"
            className="rail-brand"
            onClick={() => location.assign('/')}
            title="QUIVRA — Paper Atlas"
          >
            <img src={markSrc} alt="QUIVRA mark" width={30} height={30} style={{ flexShrink: 0 }} />
            {!railCollapsed && (
              <div>
                <span className="rail-brand-title">QUIVRA</span>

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
            style={{ width: 44, height: 44 }}
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={14} />
          </button>
        </div>

        <button className="btn btn-primary paper-new" onClick={()=>handleNavSelect('capture')} aria-label="New note"><Plus size={18}/>{!railCollapsed&&<>New {tTerm('note').toLocaleLowerCase()}</>}</button>
        <nav className="rail-nav-list">
          {preferences.navOrder.filter(id=>primary.includes(id)).map(railItem)}
          {relayLink}
          <button className="rail-item" aria-label="More tools" aria-expanded={more} onClick={()=>setMore(!more)}><Ellipsis size={18}/>{!railCollapsed&&'More tools'}</button>
          {more&&preferences.navOrder.filter(id=>!primary.includes(id)&&id!=='identity').map(railItem)}
          {!railCollapsed&&!more&&items.some(it=>!['trashed','archived'].includes(it.status))&&<>
            <span className="rail-group">Recent {tTerm('notes').toLocaleLowerCase()}</span>
            {items.filter(it=>!['trashed','archived'].includes(it.status)).sort((a,b)=>b.accessedAt-a.accessedAt).slice(0,3).map(it=>
              <button key={it.id} className="rail-item paper-recent" onClick={()=>{selectItem(it.id,{openInStudio:true});setMobileNavOpen(false)}}>
                <FileText size={15}/><span className="rail-item-label">{it.title}</span>
              </button>)}</>}
        </nav>
        <button className="rail-item paper-custom" aria-label="Identity Studio" onClick={()=>handleNavSelect('identity')}><Palette size={17}/>{!railCollapsed&&'Personalize'}</button>
        <div className="rail-footer"><button title="About QUIVRA" onClick={()=>setAbout(true)}>{railCollapsed?'Q':'Crafted by RHLIVERSE'}</button></div>
      </aside>
      {about&&<dialog className="paper-about" ref={el=>{if(el&&!el.open)el.showModal()}} onClose={()=>setAbout(false)}>
        <h2>QUIVRA · Paper Atlas</h2><p>Crafted by RHLIVERSE</p>
        <a href="https://github.com/invalid-52" target="_blank" rel="noreferrer">Contact on GitHub</a>
        <form method="dialog"><button className="btn">Close</button></form>
      </dialog>}

      {/* Main Content Column */}
      <div className="workspace-column" inert={mobileNavOpen}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              ref={trigger} onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen} aria-controls="workspace-navigation"
            >
              <Menu size={17} />
            </button>
            <div className="topbar-title-group">
              <span className="topbar-sub">{preferences.workspaceName}　/</span>
              <span className="topbar-title">{getDestLabel(destination)}</span>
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
              <span>{status}</span>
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
                  Find a note
                </span>
              </span>
              <span className="kbd-hint">Ctrl K</span>
            </button>

            <button className="icon-btn paper-palette" aria-label={themeMode==='dark'?'Daylight':'Midnight'} onClick={()=>void updatePreferences({themePreset:themeMode==='dark'?'daylight':'midnight',accentOverride:undefined})}>{themeMode==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>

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

        <main className="workspace-content" id="main-content" data-route={destination}>
          <React.Suspense fallback={<p role="status">Opening workspace…</p>}>{renderMainDestination()}</React.Suspense>
        </main>


      </div>

      {/* Contextual Right Inspector */}
      <RightInspector key={authUser?.id ?? 'guest'} />

      {!mobileNavOpen&&!inspectorOpen&&!['studio','capture','lens','focus'].includes(destination)&&<button className="mobile-capture-fab" onClick={()=>setDestination('capture')} aria-label="New note"><Plus size={20}/> New {tTerm('note').toLocaleLowerCase()}</button>}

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
