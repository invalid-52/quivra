import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type {
  AttachmentRecord,
  Collection,
  ContextCapsule,
  DestinationId,
  Flashcard,
  ItemRevision,
  ItemStatus,
  KnowledgeItem,
  KnowledgeLink,
  KnowledgeTemplate,
  RelationType,
  ReviewLog,
  SavedSearch,
  WorkspacePreferences,
} from '../types/quivra';
import {
  bulkPutItems,
  deleteAttachmentRecord,
  deleteCapsuleRecord,
  deleteCollectionRecord,
  deleteFlashcardRecord,
  deleteItemPermanent,
  deleteLinkRecord,
  deleteSavedSearchRecord,
  deleteTemplateRecord,
  getAccountSyncMeta,
  getSyncConflicts,
  getSyncQueue,
  loadWorkspaceSnapshot,
  putAttachment,
  putCapsule,
  putCollection,
  putFlashcard,
  putItem,
  putLink,
  putReviewLog,
  putRevision,
  putSavedSearch,
  putTemplate,
  savePreferences,
  setActiveAccountScope,
} from '../storage/db';
import type { SyncConflictRecord, SyncQueueEntry } from '../storage/dexieDb';
import { migrateLegacySecondBrain } from '../storage/migration';
import { DEFAULT_NAV_ORDER, DEFAULT_PREFERENCES } from '../utils/defaults';
import { applyThemeToDocument } from '../utils/theme';
import { generateId } from '../utils/ids';
import { createDemoWorkspace } from '../utils/demoData';
import { validateExternalUrl } from '../utils/security';
import { checkGoogleSignIn, getOAuthCallbackUrl, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  ensureUserProfile,
  ensureUserWorkspace,
  flushSyncQueue,
  guestCopyId,
  migrateGuestDataToAccount,
  pullWorkspaceFromCloud,
  resolveConflictChoice,
  subscribeWorkspaceRealtime,
} from '../features/synchronization/syncService';

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface WorkspaceContextValue {
  ready: boolean;
  items: KnowledgeItem[];
  collections: Collection[];
  links: KnowledgeLink[];
  revisions: ItemRevision[];
  attachments: AttachmentRecord[];
  flashcards: Flashcard[];
  reviewLogs: ReviewLog[];
  capsules: ContextCapsule[];
  savedSearches: SavedSearch[];
  templates: KnowledgeTemplate[];
  preferences: WorkspacePreferences;

  destination: DestinationId;
  setDestination: (dest: DestinationId) => void;
  selectedItemId: string | null;
  selectItem: (id: string | null, options?: { openInStudio?: boolean }) => void;
  selectedCollectionId: string | null;
  setSelectedCollectionId: (id: string | null) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;

  toasts: ToastNotice[];
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;

  createItem: (partial: Partial<KnowledgeItem> & { content: string }) => Promise<KnowledgeItem>;
  updateItem: (id: string, patch: Partial<KnowledgeItem>, options?: { recordRevision?: string }) => Promise<void>;
  trashItem: (id: string) => Promise<void>;
  restoreItem: (id: string) => Promise<void>;
  permanentlyDeleteItem: (id: string) => Promise<void>;
  bulkUpdateItems: (ids: string[], patch: Partial<KnowledgeItem>) => Promise<void>;
  createRevisionSnapshot: (itemId: string, summary?: string) => Promise<void>;

  createCollection: (data: Pick<Collection, 'name' | 'description' | 'icon' | 'color'> & { workflow?: string; parentId?: string }) => Promise<Collection>;
  updateCollection: (id: string, patch: Partial<Collection>) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;

  createLink: (sourceId: string, targetId: string, relationType?: RelationType, note?: string) => Promise<KnowledgeLink | null>;
  deleteLink: (id: string) => Promise<void>;

  addAttachment: (att: Omit<AttachmentRecord, 'id' | 'createdAt'> & Partial<Pick<AttachmentRecord, 'id' | 'createdAt'>>) => Promise<AttachmentRecord>;
  removeAttachment: (id: string) => Promise<void>;

  createFlashcard: (card: Pick<Flashcard, 'front' | 'back' | 'deck' | 'itemId'>) => Promise<Flashcard>;
  reviewFlashcard: (cardId: string, rating: ReviewLog['rating'], customIntervalDays?: number) => Promise<void>;
  deleteFlashcard: (cardId: string) => Promise<void>;

  createCapsule: (cap: Pick<ContextCapsule, 'name' | 'description' | 'icon' | 'color' | 'itemIds'>) => Promise<ContextCapsule>;
  updateCapsule: (id: string, patch: Partial<ContextCapsule>) => Promise<void>;
  deleteCapsule: (id: string) => Promise<void>;
  activateCapsule: (id: string | undefined) => Promise<void>;

  saveSearchQuery: (name: string, query: string) => Promise<void>;
  deleteSavedSearch: (id: string) => Promise<void>;
  createTemplate: (tpl: Omit<KnowledgeTemplate, 'id' | 'isBuiltIn'>) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;

  updatePreferences: (patch: Partial<WorkspacePreferences>) => Promise<boolean>;
  consolidateTag: (variants: string[], canonical: string) => Promise<number>;
  promoteIdeaToCollection: (itemId: string) => Promise<Collection | null>;
  loadDemoWorkspaceData: () => Promise<void>;
  runLegacyMigrationCheck: () => Promise<{ migratedCount: number; warnings: string[] }>;
  reloadFromDatabase: () => Promise<void>;
  tTerm: (key: keyof WorkspacePreferences['terminology']) => string;

  // Cloud Authentication & Synchronization
  supabaseConfigured: boolean;
  authUser: User | null;
  authSession: Session | null;
  profile: { displayName: string; bio: string; avatarPath: string | null };
  workspaceId: string | null;
  syncState: 'local-only' | 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  syncQueue: SyncQueueEntry[];
  syncConflicts: SyncConflictRecord[];
  lastSyncedAt: number | null;
  lastSyncError: string | null;
  guestItemCount: number;
  authCallback: { active: boolean; processing: boolean; error: string | null };
  dismissAuthCallback: () => void;
  signInWithGoogle: (returnTo?: DestinationId) => Promise<{ ok: boolean; error?: string }>;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<{ ok: boolean; needsConfirmation?: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  signOutAccount: () => Promise<void>;
  updateUserProfile: (patch: { displayName?: string; bio?: string; avatarPath?: string | null }) => Promise<void>;
  syncNow: () => Promise<void>;
  resolveSyncConflict: (conflictId: string, choice: 'keep-local' | 'keep-remote' | 'keep-both') => Promise<void>;
  migrateGuestToAccount: () => Promise<number>;
  deleteAccountCloudData: () => Promise<{ ok: boolean; error?: string }>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const THEME_BOOT_KEY = 'quivra-theme-boot';

function loadBootPreferences(): WorkspacePreferences {
  try {
    const raw = localStorage.getItem(THEME_BOOT_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [links, setLinks] = useState<KnowledgeLink[]>([]);
  const [revisions, setRevisions] = useState<ItemRevision[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLog[]>([]);
  const [capsules, setCapsules] = useState<ContextCapsule[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [templates, setTemplates] = useState<KnowledgeTemplate[]>([]);
  const [preferences, setPreferences] = useState<WorkspacePreferences>(loadBootPreferences);

  const readDestination = (): DestinationId => location.pathname === '/login' ? 'account' : DEFAULT_NAV_ORDER.find(id => '/' + id === window.location.pathname) ?? 'today';
  const [destination, setCurrentDestination] = useState<DestinationId>(readDestination);
  const setDestination = useCallback((next: DestinationId) => {
    if (!DEFAULT_NAV_ORDER.includes(next)) return;
    const path = '/' + next;
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    setCurrentDestination(next);
  }, []);
  useEffect(() => {
    const restore = () => setCurrentDestination(readDestination());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<{ displayName: string; bio: string; avatarPath: string | null }>({
    displayName: 'Atlas Explorer',
    bio: '',
    avatarPath: null,
  });
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<'local-only' | 'idle' | 'syncing' | 'synced' | 'offline' | 'error'>(
    isSupabaseConfigured() ? 'idle' : 'local-only',
  );
  const [syncQueue, setSyncQueue] = useState<SyncQueueEntry[]>([]);
  const [syncConflicts, setSyncConflicts] = useState<SyncConflictRecord[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [guestItemCount, setGuestItemCount] = useState(0);
  const [authCallback, setAuthCallback] = useState<{ active: boolean; processing: boolean; error: string | null }>(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/auth/callback') {
      return { active: true, processing: true, error: null };
    }
    return { active: false, processing: false, error: null };
  });

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const authUserRef = useRef(authUser);
  authUserRef.current = authUser;
  const workspaceIdRef = useRef(workspaceId);
  workspaceIdRef.current = workspaceId;

  const pushToast = useCallback((toast: Omit<ToastNotice, 'id'>) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const hydrate = useCallback(async (checkMigration: boolean) => {
    const scope = authUserRef.current?.id ?? 'guest';
    const stillActive = () => (authUserRef.current?.id ?? 'guest') === scope;
    try {
      const snap = await loadWorkspaceSnapshot(scope);
      if (!stillActive()) return;
      let currentItems = snap.items;
      let currentPrefs = snap.preferences;

      if (checkMigration) {
        const mig = await migrateLegacySecondBrain(currentItems);
        if (mig.migratedCount > 0) {
          currentItems = [...mig.migratedItems, ...currentItems];
          currentPrefs = {
            ...currentPrefs,
            legacyMigratedAt: Date.now(),
            legacyItemCount: (currentPrefs.legacyItemCount ?? 0) + mig.migratedCount,
          };
          await savePreferences(currentPrefs);
          pushToast({
            tone: 'success',
            message: `Migrated ${mig.migratedCount} legacy Second Brain item${mig.migratedCount > 1 ? 's' : ''} safely into QUIVRA.`,
          });
        }
        if (mig.warnings.length > 0) {
          pushToast({
            tone: 'warning',
            message: mig.warnings[0],
          });
        }
      }

      if (!stillActive()) return;
      setItems(currentItems);
      if (location.pathname === '/studio') {
        try {
          const last = sessionStorage.getItem('quivra-recent:' + scope);
          if (last && currentItems.some(item => item.id === last && item.status !== 'trashed'))
            setSelectedItemId(previous => previous ?? last);
        } catch { /* optional navigation state */ }
      }
      setCollections(snap.collections);
      setLinks(snap.links);
      setRevisions(snap.revisions);
      setAttachments(snap.attachments);
      setFlashcards(snap.flashcards);
      setReviewLogs(snap.reviewLogs);
      setCapsules(snap.capsules);
      setSavedSearches(snap.savedSearches);
      setTemplates(snap.templates);
      setPreferences(currentPrefs);
      applyThemeToDocument(currentPrefs);

      const [q, conf, meta, guestSnap] = await Promise.all([
        getSyncQueue(scope),
        getSyncConflicts(scope),
        getAccountSyncMeta(scope),
        scope !== 'guest' ? loadWorkspaceSnapshot('guest') : Promise.resolve(null),
      ]);
      if (!stillActive()) return;
      setSyncQueue(q);
      setSyncConflicts(conf);
      setLastSyncedAt(meta?.lastSyncedAt ?? null);
      setLastSyncError(meta?.lastSyncError ?? null);
      const known = new Set(snap.items.map(item=>item.id));
      setGuestItemCount(guestSnap?.items.filter(item=>!known.has(item.id) && !known.has(guestCopyId(scope,item.id))).length ?? 0);
    } catch (err) {
      pushToast({
        tone: 'error',
        message: err instanceof Error ? `Storage initialization error: ${err.message}` : 'Unable to open IndexedDB storage.',
      });
    } finally {
      if (stillActive()) setReady(true);
    }
  }, [pushToast]);

  const refreshSyncIndicators = useCallback(async () => {
    const scope = authUserRef.current?.id ?? 'guest';
    const [q, conf] = await Promise.all([getSyncQueue(scope), getSyncConflicts(scope)]);
    if (scope !== (authUserRef.current?.id ?? 'guest')) return;
    setSyncQueue(q);
    setSyncConflicts(conf);
  }, []);

  const syncingFor = useRef<string | null>(null);
  const syncNow = useCallback(async () => {
    const user = authUserRef.current;
    const wsId = workspaceIdRef.current;
    if (!supabase || !user || !wsId) {
      setSyncState(isSupabaseConfigured() ? 'idle' : 'local-only');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncState('offline');
      return;
    }

    if (syncingFor.current === user.id) return;
    syncingFor.current = user.id;
    setSyncState('syncing');
    try {
      const pushRes = await flushSyncQueue(user.id, wsId);
      await pullWorkspaceFromCloud(user.id, wsId);
      if (authUserRef.current?.id !== user.id) return;
      await hydrate(false);
      if (authUserRef.current?.id !== user.id) return;
      const outstanding = await getSyncQueue(user.id);
      if (authUserRef.current?.id !== user.id) return;
      setLastSyncError(pushRes.errors[0] ?? null);
      setSyncState(pushRes.errors.length ? 'error' : outstanding.length ? 'idle' : 'synced');
      if (pushRes.conflictsDetected > 0) {
        pushToast({
          tone: 'warning',
          message: `${pushRes.conflictsDetected} sync conflict(s) detected. Review in Sync Center.`,
        });
      }
    } catch (err) {
      if (authUserRef.current?.id !== user.id) return;
      const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
      setLastSyncError(msg);
      setSyncState('error');
    } finally {
      if (syncingFor.current === user.id) syncingFor.current = null;
    }
  }, [hydrate, pushToast]);

  // React StrictMode can replay the bootstrap effect before PKCE exchange finishes.
  const pendingExchange = useRef<ReturnType<NonNullable<typeof supabase>['auth']['exchangeCodeForSession']> | null>(null);

  // Bootstrap Supabase session + account-isolated Dexie scope
  useEffect(() => {
    let mounted = true;
    let realtimeCleanup: (() => void) | null = null;

    const activateSession = async (session: Session | null) => {
      if (!mounted) return;
      const previousOwner = authUserRef.current?.id;
      if (previousOwner !== session?.user.id) {
        if (previousOwner) {
          try { sessionStorage.removeItem('quivra-lens-draft:' + previousOwner); }
          catch { /* Storage may be unavailable in private browsing. */ }
        }
        // Clear the previous view even if opening the next account's local storage fails.
        itemsRef.current = [];
        prefsRef.current = DEFAULT_PREFERENCES;
        setItems([]);
        setCollections([]);
        setLinks([]);
        setRevisions([]);
        setAttachments([]);
        setFlashcards([]);
        setReviewLogs([]);
        setCapsules([]);
        setSavedSearches([]);
        setTemplates([]);
        setPreferences(DEFAULT_PREFERENCES);
        setGuestItemCount(0);
        setLastSyncedAt(null);
        setSyncState(isSupabaseConfigured() ? 'idle' : 'local-only');
        setProfile({displayName:'Atlas Explorer',bio:'',avatarPath:null});
        setSelectedCollectionId(null);
        setCommandPaletteOpen(false);
        setInspectorOpen(false);
        setToasts([]);
        setSyncQueue([]);
        setSyncConflicts([]);
        setLastSyncError(null);
      }
      setReady(false);
      setWorkspaceId(null);
      workspaceIdRef.current = null;
      setSelectedItemId(null);
      setAuthSession(session);
      setAuthUser(session?.user ?? null);
      authUserRef.current = session?.user ?? null;

      if (realtimeCleanup) {
        realtimeCleanup();
        realtimeCleanup = null;
      }

      if (!session?.user || !supabase) {
        setActiveAccountScope('guest');
        setWorkspaceId(null);
        workspaceIdRef.current = null;
        setSyncState(isSupabaseConfigured() ? 'idle' : 'local-only');
        await hydrate(true);
        return;
      }

      const uid = session.user.id;
      setActiveAccountScope(uid);
      await hydrate(false);
      if (!mounted || authUserRef.current?.id !== uid) return;

      const meta = (session.user.user_metadata ?? {}) as { full_name?: string; name?: string; display_name?: string };
      setProfile((prev) => ({
        ...prev,
        displayName: meta.display_name || meta.full_name || meta.name || prev.displayName,
      }));

      try {
        await ensureUserProfile(session.user);
        const wsId = await ensureUserWorkspace(uid);
        if (!mounted || authUserRef.current?.id !== uid) return;
        setWorkspaceId(wsId);
        workspaceIdRef.current = wsId;

        const { data: prof } = await supabase
          .from('profiles')
          .select('display_name, bio, avatar_path')
          .eq('id', uid)
          .maybeSingle();
        if (prof && mounted && authUserRef.current?.id === uid) {
          setProfile({
            displayName: prof.display_name,
            bio: prof.bio ?? '',
            avatarPath: prof.avatar_path ?? null,
          });
        }

        if (!mounted || authUserRef.current?.id !== uid) return;
        await syncNow();
        if (!mounted || authUserRef.current?.id !== uid) return;

        let pullTimer: number | null = null;
        const channel = subscribeWorkspaceRealtime(wsId, () => {
          if (pullTimer) window.clearTimeout(pullTimer);
          pullTimer = window.setTimeout(() => {
            void syncNow();
          }, 800);
        });
        realtimeCleanup = () => {
          if (pullTimer) window.clearTimeout(pullTimer);
          if (channel && supabase) void supabase.removeChannel(channel);
        };
      } catch (err) {
        if (!mounted || authUserRef.current?.id !== uid) return;
        setLastSyncError(err instanceof Error ? err.message : 'Unable to connect workspace.');
        setSyncState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      }
    };

    const isCallbackRoute = window.location.pathname === '/auth/callback';
    let lastHandledScope: string | null = null;
    const acceptSession = (session: Session | null) => {
      if (!mounted) return;
      const nextScope = session?.user.id ?? 'guest';
      if (lastHandledScope === nextScope) {
        setAuthSession(session);
        return;
      }
      lastHandledScope = nextScope;
      void activateSession(session);
    };

    if (supabase) {
      const client = supabase;
      const { data: authSub } = client.auth.onAuthStateChange((_event, session) => {
        // An existing session is not evidence that this callback succeeded.
        if (isCallbackRoute && window.location.pathname === '/auth/callback') return;
        acceptSession(session);
      });

      const bootstrap = async () => {
        const { data } = await client.auth.getSession();
        if (!mounted) return;
        if (!isCallbackRoute) {
          acceptSession(data.session);
          return;
        }
        const query = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const code = query.get('code');
        const failure = query.get('error') || hash.get('error');
        if (failure || query.has('error_description') || hash.has('error_description') || !code) {
          window.history.replaceState({}, '', '/auth/callback');
          acceptSession(data.session);
          setAuthCallback({ active:true, processing:false, error: failure === 'access_denied'
            ? 'User cancelled login' : 'The sign-in link is incomplete or expired. Please try again.' });
          return;
        }
        pendingExchange.current ??= client.auth.exchangeCodeForSession(code);
        const result = await pendingExchange.current;
        if (!mounted) return;
        if (result.error || !result.data.session) {
          window.history.replaceState({}, '', '/auth/callback');
          acceptSession(data.session);
          setAuthCallback({active:true, processing:false, error:'This link is invalid or expired. Request a new link in this browser.'});
          return;
        }
        const recovery = 'redirectType' in result.data && result.data.redirectType === 'recovery';
        let destination: DestinationId | null = null;
        try {
          destination = sessionStorage.getItem('quivra-auth-return-dest') as DestinationId | null;
          sessionStorage.removeItem('quivra-auth-return-dest');
        } catch { /* The callback can still open Account. */ }
        const next = !recovery && destination && DEFAULT_NAV_ORDER.includes(destination) ? destination : 'account';
        window.history.replaceState(recovery ? {recoveryUser: result.data.session.user.id} : {}, '', '/' + next + (recovery ? '?recovery' : ''));
        setCurrentDestination(next);
        setAuthCallback({active:false, processing:false, error:null});
        acceptSession(result.data.session);
      };
      void bootstrap().catch(() => {
        if (!mounted) return;
        if (isCallbackRoute) {
          window.history.replaceState({}, '', '/auth/callback');
          setAuthCallback({active:true, processing:false, error:'Sign-in could not finish. Check your connection and retry.'});
        }
        acceptSession(null);
      });
      return () => {
        mounted = false;
        authSub.subscription.unsubscribe();
        realtimeCleanup?.();
      };
    }

    setActiveAccountScope('guest');
    void hydrate(true);
    return () => {
      mounted = false;
    };
  }, [hydrate, syncNow]);

  useEffect(() => {
    if (!workspaceId || !syncQueue.some(entry => entry.status === 'pending')) return;
    const timer = window.setTimeout(() => void syncNow(), 800);
    return () => window.clearTimeout(timer);
  }, [workspaceId, syncQueue, syncNow]);

  // Automatic sync recovery on network reconnection
  useEffect(() => {
    const onOnline = () => {
      if (authUserRef.current && workspaceIdRef.current) {
        void syncNow();
      }
    };
    const onOffline = () => {
      if (authUserRef.current) setSyncState('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncNow]);

  useEffect(() => {
    applyThemeToDocument(preferences);
  }, [preferences]);

  const reloadFromDatabase = useCallback(async () => {
    await hydrate(false);
  }, [hydrate]);

  const updatePreferences = useCallback(async (patch: Partial<WorkspacePreferences>) => {
    const next: WorkspacePreferences = {
      ...prefsRef.current,
      ...patch,
      terminology: { ...prefsRef.current.terminology, ...(patch.terminology ?? {}) },
      categoryColors: { ...prefsRef.current.categoryColors, ...(patch.categoryColors ?? {}) },
      ai: { ...prefsRef.current.ai, ...(patch.ai ?? {}) },
    };
    const previous = prefsRef.current;
    const scope = authUserRef.current?.id ?? 'guest';
    const name = patch.terminology?.assistant ?? patch.ai?.assistantName;
    if (name?.trim()) {
      next.terminology.assistant = name.trim();
      next.ai.assistantName = name.trim();
    }
    prefsRef.current = next;
    setPreferences(next);
    applyThemeToDocument(next);
    try {
      localStorage.setItem(
        THEME_BOOT_KEY,
        JSON.stringify({
          themePreset: next.themePreset,
          accentOverride: next.accentOverride,
          fontFamily: next.fontFamily,
          fontScale: next.fontScale,
          density: next.density,
          cardStyle: next.cardStyle,
          motionIntensity: next.motionIntensity,
        }),
      );
    } catch {
      // ignore localStorage quota
    }
    try {
      await savePreferences(next,{scope});
    } catch {
      if (prefsRef.current === next && (authUserRef.current?.id ?? 'guest') === scope) {
        prefsRef.current = previous;
        setPreferences(previous);
        applyThemeToDocument(previous);
        pushToast({tone:'error',message:'Unable to save these preferences on this device.'});
      }
      return false;
    }
    await refreshSyncIndicators().catch(() => setSyncState('error'));
    return true;
  }, [pushToast,refreshSyncIndicators]);

  const selectItem = useCallback((id: string | null, options?: { openInStudio?: boolean }) => {
    setSelectedItemId(id);
    if (id) {
      setInspectorOpen(!options?.openInStudio);
      try { sessionStorage.setItem('quivra-recent:' + (authUserRef.current?.id ?? 'guest'), id); } catch { /* optional navigation state */ }
      const now = Date.now();
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, accessedAt: now };
          void putItem(updated, {skipQueue: true}).catch(() => {});
          return updated;
        }),
      );
      if (options?.openInStudio) {
        setDestination('studio');
      }
    }
  }, []);

  const createItem = useCallback(async (partial: Partial<KnowledgeItem> & { content: string }): Promise<KnowledgeItem> => {
    const now = Date.now();
    let cleanUrl: string | undefined;
    let unsafeUrlNotice = partial.unsafeUrlNotice;
    let content = partial.content;

    if (partial.url && partial.url.trim()) {
      const check = validateExternalUrl(partial.url);
      if (check.valid && check.sanitizedUrl) {
        cleanUrl = check.sanitizedUrl;
      } else {
        unsafeUrlNotice = check.reason ?? 'Blocked unsafe URL';
        content = `${content}\n\n[Blocked URL saved safely as text: ${partial.url.trim()}]`.trim();
      }
    }

    const derivedTitle =
      partial.title?.trim() ||
      content
        .split(/\r?\n/)
        .map((l) => l.replace(/^#+\s*/, '').trim())
        .find(Boolean)
        ?.slice(0, 76) ||
      'Untitled Knowledge';

    const newItem: KnowledgeItem = {
      id: partial.id ?? generateId('itm'),
      type: partial.type ?? 'note',
      title: derivedTitle,
      content,
      url: cleanUrl,
      unsafeUrlNotice,
      language: partial.language,
      tags: Array.from(new Set((partial.tags ?? []).map((t) => t.trim()).filter(Boolean))),
      collectionId: partial.collectionId,
      status: partial.status ?? 'inbox',
      priority: partial.priority ?? 'medium',
      category: partial.category,
      source: partial.source,
      reviewDate: partial.reviewDate,
      eventDate: partial.eventDate,
      pinned: Boolean(partial.pinned),
      aiRestricted: Boolean(partial.aiRestricted),
      checklist: partial.checklist,
      incubator: partial.incubator,
      attachmentIds: partial.attachmentIds ?? [],
      customProps: partial.customProps,
      createdAt: partial.createdAt ?? now,
      updatedAt: now,
      accessedAt: now,
    };

    try {
      await putItem(newItem);
      setItems((prev) => [newItem, ...prev]);
    } catch (err) {
      const isQuota = err instanceof DOMException && err.name === 'QuotaExceededError';
      pushToast({
        tone: 'error',
        message: isQuota
          ? 'Browser storage quota exceeded. Export a backup and remove large attachments.'
          : 'Failed to persist item in local storage.',
      });
      throw err;
    }
    return newItem;
  }, [pushToast]);

  const updateItem = useCallback(
    async (id: string, patch: Partial<KnowledgeItem>, options?: { recordRevision?: string }) => {
      const target = itemsRef.current.find((i) => i.id === id);
      if (!target) return;

      let nextPatch = { ...patch };
      if (typeof nextPatch.url === 'string') {
        if (!nextPatch.url.trim()) {
          nextPatch.url = undefined;
          nextPatch.unsafeUrlNotice = undefined;
        } else {
          const check = validateExternalUrl(nextPatch.url);
          if (check.valid && check.sanitizedUrl) {
            nextPatch.url = check.sanitizedUrl;
            nextPatch.unsafeUrlNotice = undefined;
          } else {
            nextPatch.unsafeUrlNotice = check.reason ?? 'Unsafe URL protocol blocked';
            delete nextPatch.url;
            pushToast({ tone: 'warning', message: nextPatch.unsafeUrlNotice });
          }
        }
      }

      const now = Date.now();
      const updated: KnowledgeItem = {
        ...target,
        ...nextPatch,
        updatedAt: now,
      };

      await putItem(updated);
      setItems((prev) => prev.map((i) => (i.id === id ? updated : i)));

      if (options?.recordRevision) {
        const rev: ItemRevision = {
          id: generateId('rev'),
          itemId: id,
          title: target.title,
          content: target.content,
          summary: options.recordRevision,
          createdAt: now,
        };
        await putRevision(rev);
        setRevisions((prev) => [rev, ...prev]);
      }
    },
    [pushToast],
  );

  const createRevisionSnapshot = useCallback(async (itemId: string, summary = 'Manual checkpoint') => {
    const item = itemsRef.current.find((i) => i.id === itemId);
    if (!item) return;
    const rev: ItemRevision = {
      id: generateId('rev'),
      itemId,
      title: item.title,
      content: item.content,
      summary,
      createdAt: Date.now(),
    };
    await putRevision(rev);
    setRevisions((prev) => [rev, ...prev]);
    pushToast({ tone: 'success', message: 'Revision checkpoint saved.' });
  }, [pushToast]);

  const restoreItem = useCallback(async (id: string) => {
    const item = itemsRef.current.find((i) => i.id === id);
    if (!item) return;
    const restored: KnowledgeItem = { ...item, status: 'active', trashedAt: undefined, updatedAt: Date.now() };
    await putItem(restored);
    setItems((prev) => prev.map((i) => (i.id === id ? restored : i)));
    pushToast({ tone: 'success', message: `Restored "${item.title}".` });
  }, [pushToast]);

  const trashItem = useCallback(async (id: string) => {
    const item = itemsRef.current.find((i) => i.id === id);
    if (!item) return;
    const prevStatus: ItemStatus = item.status === 'trashed' ? 'active' : item.status;
    const trashed: KnowledgeItem = { ...item, status: 'trashed', trashedAt: Date.now(), updatedAt: Date.now() };
    await putItem(trashed);
    setItems((prev) => prev.map((i) => (i.id === id ? trashed : i)));
    if (selectedItemId === id) {
      setSelectedItemId(null);
    }
    pushToast({
      tone: 'info',
      message: `Moved "${item.title}" to Trash.`,
      actionLabel: 'Undo',
      onAction: () => {
        const reverted: KnowledgeItem = { ...trashed, status: prevStatus, trashedAt: undefined, updatedAt: Date.now() };
        void putItem(reverted).then(() => {
          setItems((prev) => prev.map((i) => (i.id === id ? reverted : i)));
        });
      },
    });
  }, [pushToast, selectedItemId]);

  const permanentlyDeleteItem = useCallback(async (id: string) => {
    await deleteItemPermanent(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setRevisions((prev) => prev.filter((r) => r.itemId !== id));
    setLinks((prev) => prev.filter((l) => l.sourceId !== id && l.targetId !== id));
    if (selectedItemId === id) setSelectedItemId(null);
    pushToast({ tone: 'info', message: 'Item permanently deleted.' });
  }, [pushToast, selectedItemId]);

  const bulkUpdateItems = useCallback(async (ids: string[], patch: Partial<KnowledgeItem>) => {
    const idSet = new Set(ids);
    const now = Date.now();
    const updatedList: KnowledgeItem[] = [];
    const nextAll = itemsRef.current.map((item) => {
      if (!idSet.has(item.id)) return item;
      const next = { ...item, ...patch, updatedAt: now };
      updatedList.push(next);
      return next;
    });
    await bulkPutItems(updatedList);
    setItems(nextAll);
  }, []);

  const createCollection = useCallback(
    async (data: Pick<Collection, 'name' | 'description' | 'icon' | 'color'> & { workflow?: string; parentId?: string }) => {
      const now = Date.now();
      const col: Collection = {
        id: generateId('col'),
        name: data.name.trim() || 'Untitled Collection',
        description: data.description.trim(),
        icon: data.icon || 'compass',
        color: data.color || '#69E6CF',
        workflow: data.workflow,
        parentId: data.parentId,
        createdAt: now,
        updatedAt: now,
      };
      await putCollection(col);
      setCollections((prev) => [...prev, col]);
      return col;
    },
    [],
  );

  const updateCollection = useCallback(async (id: string, patch: Partial<Collection>) => {
    setCollections((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch, updatedAt: Date.now() };
        void putCollection(next);
        return next;
      }),
    );
  }, []);

  const deleteCollection = useCallback(async (id: string) => {
    await deleteCollectionRecord(id);
    setCollections((prev) => prev.filter((c) => c.id !== id));
    const affected = itemsRef.current.filter((i) => i.collectionId === id).map((i) => ({ ...i, collectionId: undefined }));
    if (affected.length > 0) {
      await bulkPutItems(affected);
      setItems((prev) => prev.map((i) => (i.collectionId === id ? { ...i, collectionId: undefined } : i)));
    }
    if (selectedCollectionId === id) setSelectedCollectionId(null);
  }, [selectedCollectionId]);

  const createLink = useCallback(
    async (sourceId: string, targetId: string, relationType: RelationType = 'relates-to', note?: string) => {
      if (sourceId === targetId) return null;
      const duplicate = links.find(
        (l) =>
          (l.sourceId === sourceId && l.targetId === targetId) ||
          (l.sourceId === targetId && l.targetId === sourceId),
      );
      if (duplicate) return duplicate;

      const link: KnowledgeLink = {
        id: generateId('lnk'),
        sourceId,
        targetId,
        relationType,
        note,
        createdAt: Date.now(),
      };
      await putLink(link);
      setLinks((prev) => [...prev, link]);
      return link;
    },
    [links],
  );

  const deleteLink = useCallback(async (id: string) => {
    await deleteLinkRecord(id);
    setLinks((prev) => prev.filter((l) => l.id !== id));
  }, []);

  const addAttachment = useCallback(async (att: Omit<AttachmentRecord, 'id' | 'createdAt'> & Partial<Pick<AttachmentRecord, 'id' | 'createdAt'>>) => {
    const owner = authUser?.id ?? 'guest';
    if ((authUserRef.current?.id ?? 'guest') !== owner) throw Error('Account changed.');
    if (att.storagePath && (!workspaceId || !authUser || !att.id || !att.storagePath.startsWith(owner+'/'+workspaceId+'/'))) {
      throw Error('File does not belong to this workspace.');
    }
    const rec: AttachmentRecord = {
      ...att,
      id: att.storagePath && att.id ? att.id : generateId('att'),
      createdAt: att.createdAt ?? Date.now(),
    };
    // Vault uploads already wrote metadata. Device-only files have no server path.
    await putAttachment(rec,{skipQueue:true,scope:owner});
    if ((authUserRef.current?.id ?? 'guest') === owner) {
      setAttachments(prev=>[...prev.filter(file=>file.id!==rec.id),rec]);
    }
    return rec;
  }, [authUser?.id,workspaceId]);

  const removeAttachment = useCallback(async (id: string) => {
    const owner=authUser?.id ?? 'guest';
    await deleteAttachmentRecord(id,{scope:owner,skipQueue:true});
    if ((authUserRef.current?.id ?? 'guest') === owner) setAttachments(prev=>prev.filter(a=>a.id!==id));
  }, [authUser?.id]);

  const createFlashcard = useCallback(async (card: Pick<Flashcard, 'front' | 'back' | 'deck' | 'itemId'>) => {
    const now = Date.now();
    const fc: Flashcard = {
      id: generateId('fc'),
      itemId: card.itemId,
      front: card.front.trim(),
      back: card.back.trim(),
      deck: card.deck.trim() || 'General Recall',
      intervalDays: 1,
      ease: 2.5,
      repetitions: 0,
      dueAt: now,
      createdAt: now,
    };
    await putFlashcard(fc);
    setFlashcards((prev) => [fc, ...prev]);
    return fc;
  }, []);

  const reviewFlashcard = useCallback(
    async (cardId: string, rating: ReviewLog['rating'], customIntervalDays?: number) => {
      const card = flashcards.find((f) => f.id === cardId);
      if (!card) return;
      const now = Date.now();
      const prevInterval = card.intervalDays;
      let nextInterval = prevInterval;
      let nextEase = card.ease;
      let nextReps = card.repetitions;

      if (customIntervalDays !== undefined && customIntervalDays >= 0) {
        nextInterval = customIntervalDays;
        nextReps = card.repetitions + 1;
      } else {
        if (rating === 'again') {
          nextReps = 0;
          nextInterval = 1;
          nextEase = Math.max(1.3, card.ease - 0.2);
        } else if (rating === 'hard') {
          nextReps = card.repetitions + 1;
          nextInterval = Math.max(1, Math.round(prevInterval * 1.2));
          nextEase = Math.max(1.3, card.ease - 0.1);
        } else if (rating === 'good') {
          nextReps = card.repetitions + 1;
          nextInterval = card.repetitions === 0 ? 1 : card.repetitions === 1 ? 3 : Math.round(prevInterval * card.ease);
        } else {
          nextReps = card.repetitions + 1;
          nextInterval = Math.max(2, Math.round((card.repetitions === 0 ? 2 : prevInterval * card.ease) * 1.3));
          nextEase = Math.min(3.2, card.ease + 0.15);
        }
      }

      const updated: Flashcard = {
        ...card,
        intervalDays: nextInterval,
        ease: nextEase,
        repetitions: nextReps,
        lastReviewedAt: now,
        dueAt: now + nextInterval * 86_400_000,
      };

      const log: ReviewLog = {
        id: generateId('rlog'),
        cardId,
        rating,
        previousInterval: prevInterval,
        newInterval: nextInterval,
        reviewedAt: now,
      };

      await Promise.all([putFlashcard(updated), putReviewLog(log)]);
      setFlashcards((prev) => prev.map((f) => (f.id === cardId ? updated : f)));
      setReviewLogs((prev) => [log, ...prev]);
    },
    [flashcards],
  );

  const deleteFlashcard = useCallback(async (cardId: string) => {
    await deleteFlashcardRecord(cardId);
    setFlashcards((prev) => prev.filter((f) => f.id !== cardId));
  }, []);

  const createCapsule = useCallback(
    async (cap: Pick<ContextCapsule, 'name' | 'description' | 'icon' | 'color' | 'itemIds'>) => {
      const now = Date.now();
      const created: ContextCapsule = {
        id: generateId('cap'),
        name: cap.name.trim() || 'Untitled Capsule',
        description: cap.description.trim(),
        icon: cap.icon || 'layers',
        color: cap.color || '#A3A2FF',
        itemIds: Array.from(new Set(cap.itemIds)),
        createdAt: now,
        updatedAt: now,
      };
      await putCapsule(created);
      setCapsules((prev) => [created, ...prev]);
      return created;
    },
    [],
  );

  const updateCapsule = useCallback(async (id: string, patch: Partial<ContextCapsule>) => {
    setCapsules((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch, updatedAt: Date.now() };
        void putCapsule(next);
        return next;
      }),
    );
  }, []);

  const deleteCapsule = useCallback(async (id: string) => {
    await deleteCapsuleRecord(id);
    setCapsules((prev) => prev.filter((c) => c.id !== id));
    if (prefsRef.current.activeCapsuleId === id) {
      await updatePreferences({ activeCapsuleId: undefined });
    }
  }, [updatePreferences]);

  const activateCapsule = useCallback(
    async (id: string | undefined) => {
      await updatePreferences({ activeCapsuleId: id });
      if (id) {
        const cap = capsules.find((c) => c.id === id);
        if (cap) {
          pushToast({ tone: 'info', message: `Context Capsule "${cap.name}" active (${cap.itemIds.length} items).` });
        }
      }
    },
    [capsules, pushToast, updatePreferences],
  );

  const saveSearchQuery = useCallback(async (name: string, query: string) => {
    const saved: SavedSearch = {
      id: generateId('srch'),
      name: name.trim() || query.trim(),
      query: query.trim(),
      createdAt: Date.now(),
    };
    await putSavedSearch(saved);
    setSavedSearches((prev) => [saved, ...prev]);
  }, []);

  const deleteSavedSearch = useCallback(async (id: string) => {
    await deleteSavedSearchRecord(id);
    setSavedSearches((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const createTemplate = useCallback(async (tpl: Omit<KnowledgeTemplate, 'id' | 'isBuiltIn'>) => {
    const next: KnowledgeTemplate = {
      ...tpl,
      id: generateId('tpl'),
      isBuiltIn: false,
    };
    await putTemplate(next);
    setTemplates((prev) => [...prev, next]);
  }, []);

  const deleteTemplate = useCallback(async (id: string) => {
    await deleteTemplateRecord(id);
    setTemplates((prev) => prev.filter((t) => t.id !== id || t.isBuiltIn));
  }, []);

  const consolidateTag = useCallback(async (variants: string[], canonical: string): Promise<number> => {
    const variantSet = new Set(variants.map((v) => v.toLowerCase()));
    const cleanCanonical = canonical.trim().toLowerCase();
    if (!cleanCanonical) return 0;

    const changed: KnowledgeItem[] = [];
    const nextItems = itemsRef.current.map((item) => {
      const hasMatch = item.tags.some((t) => variantSet.has(t.toLowerCase()));
      if (!hasMatch) return item;
      const merged = Array.from(
        new Set(item.tags.map((t) => (variantSet.has(t.toLowerCase()) ? cleanCanonical : t))),
      );
      const updated = { ...item, tags: merged, updatedAt: Date.now() };
      changed.push(updated);
      return updated;
    });

    if (changed.length > 0) {
      await bulkPutItems(changed);
      setItems(nextItems);
    }
    return changed.length;
  }, []);

  const promoteIdeaToCollection = useCallback(
    async (itemId: string) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      if (!item) return null;
      const col = await createCollection({
        name: item.title,
        description: item.incubator?.problemStatement || item.content.slice(0, 140),
        icon: 'sparkles',
        color: '#E8BB75',
        workflow: 'project',
      });
      await updateItem(
        itemId,
        {
          collectionId: col.id,
          status: 'active',
          incubator: {
            stage: item.incubator?.stage ?? 'execute',
            originalThought: item.incubator?.originalThought ?? item.content,
            problemStatement: item.incubator?.problemStatement ?? '',
            proposedSolution: item.incubator?.proposedSolution ?? '',
            evidence: item.incubator?.evidence ?? '',
            researchQuestions: item.incubator?.researchQuestions ?? '',
            constraints: item.incubator?.constraints ?? '',
            nextSteps: item.incubator?.nextSteps ?? '',
            evaluationCriteria: item.incubator?.evaluationCriteria ?? '',
            promotedCollectionId: col.id,
          },
        },
        { recordRevision: `Promoted idea to Collection "${col.name}"` },
      );
      pushToast({ tone: 'success', message: `Promoted "${item.title}" to Collection "${col.name}".` });
      return col;
    },
    [createCollection, pushToast, updateItem],
  );

  const loadDemoWorkspaceData = useCallback(async () => {
    const demo = createDemoWorkspace();
    const existingIds = new Set(itemsRef.current.map((i) => i.id));
    const newItems = demo.items.filter((i) => !existingIds.has(i.id));
    const existingColIds = new Set(collections.map((c) => c.id));
    const newCols = demo.collections.filter((c) => !existingColIds.has(c.id));

    for (const c of newCols) await putCollection(c);
    if (newItems.length > 0) await bulkPutItems(newItems);
    for (const l of demo.links) await putLink(l);
    for (const f of demo.flashcards) await putFlashcard(f);
    for (const cap of demo.capsules) await putCapsule(cap);

    await updatePreferences({ demoLoaded: true });
    await reloadFromDatabase();
    pushToast({ tone: 'success', message: 'Demonstration workspace loaded cleanly.' });
  }, [collections, pushToast, reloadFromDatabase, updatePreferences]);

  const runLegacyMigrationCheck = useCallback(async () => {
    const res = await migrateLegacySecondBrain(itemsRef.current);
    if (res.migratedCount > 0) {
      setItems((prev) => [...res.migratedItems, ...prev]);
      await updatePreferences({
        legacyMigratedAt: Date.now(),
        legacyItemCount: (prefsRef.current.legacyItemCount ?? 0) + res.migratedCount,
      });
    }
    return { migratedCount: res.migratedCount, warnings: res.warnings };
  }, [updatePreferences]);

  const tTerm = useCallback(
    (key: keyof WorkspacePreferences['terminology']) => preferences.terminology[key] || DEFAULT_PREFERENCES.terminology[key],
    [preferences.terminology],
  );

  const dismissAuthCallback = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/auth/callback') {
      window.history.replaceState({}, '', '/');
    }
    setAuthCallback({ active: false, processing: false, error: null });
  }, []);

  const signInWithGoogle = useCallback(async (returnTo?: DestinationId) => {
    if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
    const unavailable = await checkGoogleSignIn();
    if (unavailable) return {ok: false, error: unavailable};
    try {
      sessionStorage.setItem('quivra-auth-return-dest', returnTo ?? destination);
    } catch { /* The callback can still open Account. */ }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getOAuthCallbackUrl(),
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, [destination]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { ok: false, error: error.message };
    pushToast({ tone: 'success', message: 'Signed in to QUIVRA Cloud.' });
    return { ok: true };
  }, [pushToast]);

  const signUpWithEmail = useCallback(async (email: string, password: string, displayName: string) => {
    if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: getOAuthCallbackUrl(), data: { display_name: displayName.trim() || 'Atlas Explorer' } },
    });
    if (error) return { ok: false, error: error.message };
    const needsConfirmation = !data.session;
    pushToast({
      tone: 'success',
      message: needsConfirmation
        ? 'Account created. Check your inbox to verify your email.'
        : 'Account created and signed in.',
    });
    return { ok: true, needsConfirmation };
  }, [pushToast]);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getOAuthCallbackUrl(),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const signOutAccount = useCallback(async () => {
    if (!supabase) return;
    if (authUserRef.current && workspaceIdRef.current && navigator.onLine) {
      await flushSyncQueue(authUserRef.current.id, workspaceIdRef.current).catch(() => {});
    }
    const {error} = await supabase.auth.signOut({scope:'local'});
    if (error) {
      pushToast({tone:'error',message:'Sign-out failed. Check your connection and try again.'});
      return;
    }
    pushToast({ tone: 'info', message: 'Signed out. Switched cleanly to Guest mode.' });
  }, [pushToast]);

  const updateUserProfile = useCallback(
    async (patch: { displayName?: string; bio?: string; avatarPath?: string | null }) => {
      const next = { ...profile, ...patch };
      setProfile(next);
      if (supabase && authUserRef.current) {
        const { error } = await supabase
          .from('profiles')
          .update({
            display_name: next.displayName,
            bio: next.bio,
            avatar_path: next.avatarPath,
          })
          .eq('id', authUserRef.current.id);
        if (error) {
          pushToast({ tone: 'error', message: error.message });
          return;
        }
        pushToast({ tone: 'success', message: 'Profile updated.' });
      }
    },
    [profile, pushToast],
  );

  const resolveSyncConflict = useCallback(
    async (conflictId: string, choice: 'keep-local' | 'keep-remote' | 'keep-both') => {
      if (!authUserRef.current || !workspaceIdRef.current) return;
      await resolveConflictChoice(authUserRef.current.id, workspaceIdRef.current, conflictId, choice);
      await hydrate(false);
      pushToast({ tone: 'success', message: 'Sync conflict resolved.' });
    },
    [hydrate, pushToast],
  );

  const migrateGuestToAccount = useCallback(async () => {
    if (!authUserRef.current || !workspaceIdRef.current) return 0;
    const owner = authUserRef.current.id;
    const count = await migrateGuestDataToAccount(owner);
    if (authUserRef.current?.id !== owner) return count;
    await hydrate(false);
    if (authUserRef.current?.id !== owner) return count;
    pushToast({tone:'info',message:count+' guest items copied locally. Check Sync & Vault for cloud progress.'});
    await syncNow();
    return count;
  }, [hydrate, syncNow, pushToast]);

  const deleteAccountCloudData = useCallback(async () => {
    if (!supabase || !authUserRef.current) return { ok: false, error: 'Not authenticated.' };
    const { error } = await supabase.rpc('purge_my_workspace_data');
    if (error) return { ok: false, error: error.message };
    await supabase.auth.signOut();
    pushToast({ tone: 'info', message: 'Cloud workspace data purged and signed out.' });
    return { ok: true };
  }, [pushToast]);

  // Refresh queue counter & invalidate AI cache whenever local data mutates
  useEffect(() => {
    void refreshSyncIndicators();
  }, [items, collections, links, flashcards, capsules, refreshSyncIndicators]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      ready,
      items,
      collections,
      links,
      revisions,
      attachments,
      flashcards,
      reviewLogs,
      capsules,
      savedSearches,
      templates,
      preferences,
      destination,
      setDestination,
      selectedItemId,
      selectItem,
      selectedCollectionId,
      setSelectedCollectionId,
      commandPaletteOpen,
      setCommandPaletteOpen,
      inspectorOpen,
      setInspectorOpen,
      mobileNavOpen,
      setMobileNavOpen,
      toasts,
      pushToast,
      dismissToast,
      createItem,
      updateItem,
      trashItem,
      restoreItem,
      permanentlyDeleteItem,
      bulkUpdateItems,
      createRevisionSnapshot,
      createCollection,
      updateCollection,
      deleteCollection,
      createLink,
      deleteLink,
      addAttachment,
      removeAttachment,
      createFlashcard,
      reviewFlashcard,
      deleteFlashcard,
      createCapsule,
      updateCapsule,
      deleteCapsule,
      activateCapsule,
      saveSearchQuery,
      deleteSavedSearch,
      createTemplate,
      deleteTemplate,
      updatePreferences,
      consolidateTag,
      promoteIdeaToCollection,
      loadDemoWorkspaceData,
      runLegacyMigrationCheck,
      reloadFromDatabase,
      tTerm,
      supabaseConfigured: isSupabaseConfigured(),
      authUser,
      authSession,
      profile,
      workspaceId,
      syncState,
      syncQueue,
      syncConflicts,
      lastSyncedAt,
      lastSyncError,
      guestItemCount,
      authCallback,
      dismissAuthCallback,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      signOutAccount,
      updateUserProfile,
      syncNow,
      resolveSyncConflict,
      migrateGuestToAccount,
      deleteAccountCloudData,
    }),
    [
      ready,
      items,
      collections,
      links,
      revisions,
      attachments,
      flashcards,
      reviewLogs,
      capsules,
      savedSearches,
      templates,
      preferences,
      destination,
      selectedItemId,
      selectItem,
      selectedCollectionId,
      commandPaletteOpen,
      inspectorOpen,
      mobileNavOpen,
      toasts,
      pushToast,
      dismissToast,
      createItem,
      updateItem,
      trashItem,
      restoreItem,
      permanentlyDeleteItem,
      bulkUpdateItems,
      createRevisionSnapshot,
      createCollection,
      updateCollection,
      deleteCollection,
      createLink,
      deleteLink,
      addAttachment,
      removeAttachment,
      createFlashcard,
      reviewFlashcard,
      deleteFlashcard,
      createCapsule,
      updateCapsule,
      deleteCapsule,
      activateCapsule,
      saveSearchQuery,
      deleteSavedSearch,
      createTemplate,
      deleteTemplate,
      updatePreferences,
      consolidateTag,
      promoteIdeaToCollection,
      loadDemoWorkspaceData,
      runLegacyMigrationCheck,
      reloadFromDatabase,
      tTerm,
      authUser,
      authSession,
      profile,
      workspaceId,
      syncState,
      syncQueue,
      syncConflicts,
      lastSyncedAt,
      lastSyncError,
      guestItemCount,
      authCallback,
      dismissAuthCallback,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      signOutAccount,
      updateUserProfile,
      syncNow,
      resolveSyncConflict,
      migrateGuestToAccount,
      deleteAccountCloudData,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
