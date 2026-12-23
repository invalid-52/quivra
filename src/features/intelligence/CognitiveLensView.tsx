import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import {
  AlertCircle, ArrowDown, ArrowUpRight, Copy, History, Layers, Pin, Plus, RefreshCw,
  Search, Send, Sparkles, Square, X,
} from 'lucide-react';
import { LensActions, LensSheet } from './LensActions';
import { LensSources, type Preview } from './LensSources';
import { formatReferences, prepareTurn, safeHistory, searchPassages, type Scope } from './lensTools';
import { useWorkspace } from '../../app/WorkspaceContext';
import {
  filterAuthorizedKnowledge,
  runQuivraAI,
  type LensMode,
  type QuivraAIAction,
} from '../../intelligence/quivraIntelligence';
import { renderSafeMarkdown } from '../../utils/markdown';
import DOMPurify from 'dompurify';
import { safeCopyToClipboard } from '../../utils/security';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';

import {
  listConversations,
  organizeConversation,
  readConversation,
  saveConversationTurn,
  type LensMessage,
} from './conversationHistory';
import { generateId, toCloudUuid } from '../../utils/ids';
import './lens.css';

type Turn = Parameters<typeof saveConversationTurn>[0];
const promptLimit = 8000;

function readDraft(key: string) {
  try {
    return sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function LensAnswer({ message, streaming }: { message: LensMessage; streaming: boolean }) {
  const { pushToast } = useWorkspace();
  const snippets = useMemo(() => {
    if (streaming || (!message.content.includes('```') && !message.content.includes('~~~'))) return [];
    return marked
      .lexer(message.content)
      .flatMap((token) => (token.type === 'code' && typeof token.text === 'string' ? [token.text] : []));
  }, [message.content, streaming]);
  const rendered = useMemo(() => {
    if (streaming) return '';
    const text = formatReferences(message.content, message.citations);
    return DOMPurify.sanitize(renderSafeMarkdown(text), {
      FORBID_TAGS: ['img', 'button', 'input', 'audio', 'video', 'source', 'picture', 'object', 'iframe', 'style', 'form'],
      ADD_ATTR: ['target', 'rel'],
    });
  }, [message.content, message.citations, streaming]);
  if (streaming && message.content) return <p className="lens-progress">{formatReferences(message.content, message.citations)}</p>;
  if (!message.content) return <span role="status">Connecting to Groq…</span>;
  return (
    <>
      <div className="quivra-prose" dangerouslySetInnerHTML={{__html: rendered}} />
      {snippets.map((snippet, index) => (
        <button
          key={index}
          className="btn btn-sm"
          onClick={async () => {
            const result = await safeCopyToClipboard(snippet);
            pushToast(
              result.ok
                ? { tone: 'success', message: 'Copied code.' }
                : { tone: 'error', message: 'Clipboard access unavailable.' },
            );
          }}
        >
          <Copy size={13} /> Copy code{snippets.length > 1 ? ' ' + (index + 1) : ''}
        </button>
      ))}
    </>
  );
}

const LENS_MODES: Array<{
  id: LensMode;
  label: string;
  description: string;
  starter: string;
  action: QuivraAIAction;
}> = [
  {
    id: 'ask',
    label: 'Ask',
    description: 'Ask a question about your sources or a new idea.',
    starter: 'What are the key themes and decisions across my notes?',
    action: 'lens',
  },
  {
    id: 'research',
    label: 'Research',
    description: 'Compare evidence and find gaps.',
    starter: 'Analyze my selected notes for unanswered questions and research gaps.',
    action: 'gaps',
  },
  {
    id: 'connect',
    label: 'Connect',
    description: 'Look for connections between sources.',
    starter: 'Explain meaningful potential connections between these items.',
    action: 'synapse-interpret',
  },
  {
    id: 'create',
    label: 'Create',
    description: 'Draft a brief, report or outline.',
    starter: 'Use the available evidence to draft a short, structured brief.',
    action: 'synthesize',
  },
  {
    id: 'learn',
    label: 'Learn',
    description: 'Turn a subject into review questions.',
    starter: 'Create active recall flashcards and short-answer questions from these notes.',
    action: 'recall-draft',
  },
  {
    id: 'organize',
    label: 'Organize',
    description: 'Suggest collections, tags and next steps.',
    starter: 'Group these by theme. Suggest collections, tags and actionable next steps.',
    action: 'action-extract',
  },
  {
    id: 'reflect',
    label: 'Reflect',
    description: 'Compare notes and revisit open questions.',
    starter: 'Reflect on recent notes, open questions, and older ideas worth revisiting.',
    action: 'reflect',
  },
];

export function CognitiveLensView() {
  const {
    items,
    collections,
    preferences,
    authUser,
    workspaceId,
    selectedItemId,
    tTerm,
    updatePreferences,
    syncNow,
    setDestination,
  } = useWorkspace();

  const [threadId, setThreadId] = useState(() => generateId());
  const [threads, setThreads] = useState<Awaited<ReturnType<typeof listConversations>>>([]);
  const [historyQuery, setHistoryQuery] = useState('');
  const [archiveView, setArchiveView] = useState(false);
  const [pendingSave, setPendingSave] = useState<Turn | null>(null);
  const [sendingConsent, setSendingConsent] = useState(false);
  const [retryQuestion, setRetryQuestion] = useState('');
  const retryRegeneration = useRef(false);
  const [saving, setSaving] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    listConversations(workspaceId)
      .then((rows) => {
        if (active) setThreads(rows);
      })
      .catch(() => {
        if (active) setErrorMsg('Conversation history could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [workspaceId, historyVersion]);

  const [mode, setMode] = useState<LensMode>('ask');
  const [scopeCollectionId, setScopeCollectionId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    selectedItemId && filterAuthorizedKnowledge(items, collections, [selectedItemId]).length
      ? [selectedItemId]
      : [],
  );
  const draftKey = 'quivra-lens-draft:' + (authUser?.id ?? 'guest');
  const [prompt, setPrompt] = useState(() => readDraft(draftKey));
  const composer = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const followStream = useRef(true);
  useEffect(() => {
    try {
      if (prompt) sessionStorage.setItem(draftKey, prompt);
      else sessionStorage.removeItem(draftKey);
    } catch {
      /* The active editor still works when browser storage is disabled. */
    }
    if (composer.current) {
      composer.current.style.height = 'auto';
      composer.current.style.height = Math.min(composer.current.scrollHeight + 2, 220) + 'px';
    }
  }, [draftKey, prompt]);
  const [messages, setMessages] = useState<LensMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const defaultScope: Scope = preferences.ai.defaultScope ?? 'selected';
  const [scope, setScope] = useState<Scope>(() => selectedItemId ? 'selected' :
    authUser ? defaultScope : 'workspace');
  const [localOnly, setLocalOnly] = useState(false);
  const [localQuery, setLocalQuery] = useState('');
  const [panel, setPanel] = useState<'auth' | 'sources' | 'history'>();
  const [preview, setPreview] = useState<Preview>();
  const [online, setOnline] = useState(navigator.onLine);
  const [jump, setJump] = useState(false);
  const [wide, setWide] = useState(window.innerWidth >= 1200);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    function update() {
      setOnline(navigator.onLine);
      setWide(window.innerWidth >= 1200);
      setKeyboardOffset(viewport && viewport.scale === 1 && window.innerWidth < 820
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0);
    }
    window.addEventListener('resize', update);
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    viewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('offline', update);
      window.removeEventListener('online', update);
      viewport?.removeEventListener('resize', update);
    };
  }, []);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (transcript.current && followStream.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages]);

  const authorizedPool = useMemo(() => filterAuthorizedKnowledge(items, collections), [items, collections]);

  const currentModeDef = LENS_MODES.find((m) => m.id === mode) ?? LENS_MODES[0];
  const availableIds = useMemo(() => new Set(authorizedPool.map((item) => item.id)), [authorizedPool]);
  const allowedByCloudId = useMemo(
    () => new Map(authorizedPool.map((item) => [toCloudUuid(item.id), item])),
    [authorizedPool],
  );
  const contextLimit = Math.max(1, Math.min(10, preferences.ai.maxContextItems ?? 8));
  const needsConsent = !preferences.ai.enabled || !preferences.ai.consentGranted;
  const needsAuth = !authUser || !workspaceId;
  const busy = streaming || saving || loadingHistory || sendingConsent;
  const missingSource =
    selectedIds.some((id) => !availableIds.has(id)) ||
    Boolean(scopeCollectionId && !collections.some((c) => c.id === scopeCollectionId && !c.aiExcluded));
  const local = localOnly || needsConsent || needsAuth || !online;
  const empty = scope === 'selected' && !selectedIds.length;
  const invalidContext = (scope==='chat' && local) || empty || missingSource || selectedIds.length > contextLimit || (scope === 'collection' && !scopeCollectionId);
  const canSend = !busy && !pendingSave && !invalidContext;
  const sourcePool = useMemo(() => {
    if (scope === 'chat') return [];
    if (scope === 'selected') return authorizedPool.filter(item => selectedIds.includes(item.id));
    if (scope === 'collection') return authorizedPool.filter(item => item.collectionId === scopeCollectionId);
    return authorizedPool;
  }, [scope, scopeCollectionId, authorizedPool, selectedIds]);
  const matches = useMemo(() => searchPassages(sourcePool, localQuery), [sourcePool, localQuery]);
  const suggestedTerms = useMemo(() => {
    const terms = new Set<string>();
    for (const item of sourcePool) {
      for (const tag of item.tags) if (tag.trim() && tag.length <= 32) terms.add(tag);
      if (terms.size >= 3) break;
    }
    for (const item of sourcePool) {
      if (terms.size >= 3) break;
      if (item.title.trim()) terms.add(item.title.trim().slice(0, 26));
    }
    return [...terms].slice(0,3);
  }, [sourcePool]);
  const visibleThreads = threads.filter(
    (t) => t.archived === archiveView && t.title.toLowerCase().includes(historyQuery.trim().toLowerCase()),
  );
  useEffect(() => {
    if (needsConsent || missingSource || needsAuth) abortRef.current?.abort();
  }, [needsConsent, missingSource, needsAuth]);

  function chooseScope(choice: Scope) {
    setScope(choice);
    if (choice==='chat') setMode('ask');
    setScopeCollectionId('');
    setSelectedIds([]);
    setPreview(undefined);
    setLocalQuery('');
  }
  function inspectSource(item?: Preview) {
    setPreview(item);
    if (item && !wide) setPanel('sources');
    if (item && wide) requestAnimationFrame(() => document.querySelector<HTMLElement>('.lens-sources')?.scrollTo({top:0}));
  }
  function showSources() {
    if (!wide) setPanel('sources');
    else {
      setPreview(undefined);
      requestAnimationFrame(() => document.querySelector<HTMLSelectElement>('.lens-scope select')?.focus());
    }
  }
  function startConversation(question = '') {
    if (pendingSave && !window.confirm('The last response has not synced. Leave this conversation?')) return;
    setLocalQuery('');
    setEditing(false);
    setThreadId(generateId());
    setMessages([]);
    setPendingSave(null);
    setErrorMsg(null);
    setRetryQuestion('');
    setPrompt(question);
    if (!question) {
      chooseScope(defaultScope);
      setMode('ask');
    }
    composer.current?.focus();
  }

  async function persistTurn(turn: Turn) {
    setSaving(true);
    try {
      await saveConversationTurn(turn);
      setPendingSave(null);
      setHistoryVersion((n) => n + 1);
    } catch {
      setPendingSave(turn);
    } finally {
      setSaving(false);
    }
  }

  function handleToggleItem(id: string) {
    setScopeCollectionId('');
    setScope('selected');
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    setLocalQuery('');
  }

  const handleSend = async (overridePrompt?: string, retry = false) => {
    const q = (overridePrompt ?? prompt).trim();
    if (!canSend || !q || abortRef.current) return;
    if (local) {
      if (overridePrompt) return;
      setLocalQuery(q);
      setPrompt('');
      setErrorMsg(null);
      return;
    }
    if (!authUser || !workspaceId) return;
    if (q.length > promptLimit) {
      setErrorMsg('Shorten the prompt to 8,000 characters or fewer.');
      return;
    }

    setErrorMsg(null);
    setRetryQuestion('');
    retryRegeneration.current = retry;
    followStream.current = true;
    setJump(false);
    const {previous, question: userMsg, answer: placeholder} = prepareTurn(messages, q, retry);
    const assistantId = placeholder.id;
    const permitted = new Set(sourcePool.map(i => toCloudUuid(i.id)));
    const historyPayload = safeHistory(previous, permitted);
    setMessages([...previous, userMsg, placeholder]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await runQuivraAI({
        settings: preferences.ai,
        workspaceId,
        action: scope==='chat' ? 'chat-only' : currentModeDef.action,
        mode,
        prompt: q,
        selectedItemIds: scope === 'selected' ? selectedIds : undefined,
        collectionId: scope === 'collection' ? scopeCollectionId : undefined,
        history: historyPayload,
        signal: controller.signal,
        onToken: (partial, citations, model) => {
          if (controller.signal.aborted) return;
          setMessages(prev => prev.map(m => (m.id === assistantId ? { ...m, content: partial, citations, model } : m)));
        },
      });

      if (controller.signal.aborted || !res.ok || !res.output) {
        setMessages(messages);
        setRetryQuestion(q);
        setErrorMsg(
          controller.signal.aborted ? 'Generation stopped.' : (res.error ?? 'The response was empty. Try again.'),
        );
        return;
      }
      const answer: LensMessage = {
        id: assistantId,
        role: 'assistant',
        content: res.output,
        citations: res.citations?.map(c => ({...c, updatedAt: c.updatedAt ?? allowedByCloudId.get(c.id)?.updatedAt})),
        model: res.model,
      };
      setEditing(false);
      setMessages([...previous, userMsg, answer]);
      setStreaming(false);
      if (!overridePrompt || prompt.trim() === q) setPrompt('');
      await persistTurn({
        workspaceId,
        ownerId: authUser.id,
        id: threadId,
        title: threads.find((t) => t.id === threadId)?.title ?? previous[0]?.content ?? q,
        mode,
        contextIds: scope === 'collection' ? answer.citations?.map(c => c.id) ?? [] : selectedIds.map(toCloudUuid),
        question: userMsg,
        answer,
      });
    } catch {
      setMessages(messages);
      setRetryQuestion(q);
      setErrorMsg('This request could not be completed. Try again.');
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  async function organize(id: string, change: Parameters<typeof organizeConversation>[2]) {
    if (!workspaceId || busy || pendingSave) return;
    setLoadingHistory(true);
    try {
      await organizeConversation(workspaceId, id, change);
      if (id === threadId && (change.deleted_at || change.archived)) startConversation();
      setThreads((rows) =>
        change.deleted_at
          ? rows.filter((row) => row.id !== id)
          : rows.map((row) => (row.id === id ? { ...row, ...change } : row)),
      );
      setHistoryVersion((n) => n + 1);
    } catch {
      setErrorMsg('Conversation changes could not be saved.');
    } finally {
      setLoadingHistory(false);
    }
  }

  async function openConversation(thread: (typeof threads)[number]) {
    if (!workspaceId || busy || pendingSave) return;
    setLoadingHistory(true);
    try {
      const history = await readConversation(workspaceId, thread.id);
      followStream.current = true;
      setThreadId(thread.id);
      setMode(LENS_MODES.find((m) => m.id === thread.mode)?.id ?? 'ask');
      setMessages(history);
      setErrorMsg(null);
      setRetryQuestion('');
      setPrompt('');
      setLocalOnly(false);
      setLocalQuery('');
      setEditing(false);
      setPanel(undefined);
      chooseScope(thread.context_item_ids.length ? 'selected' : 'chat');
      const selected = authorizedPool.filter((i) => thread.context_item_ids.includes(toCloudUuid(i.id)));
      const unavailable = thread.context_item_ids.filter((id) => !allowedByCloudId.has(id));
      setSelectedIds([...selected.map((i) => i.id), ...unavailable]);
      if (selected.length < thread.context_item_ids.length) {
        setErrorMsg('Some earlier sources are unavailable. Review the context before asking another question.');
        showSources();
      }
    } catch {
      setErrorMsg('This conversation could not be opened.');
    } finally {
      setLoadingHistory(false);
    }
  }

  async function grantConsent() {
    if (needsAuth || busy) return;
    setSendingConsent(true);
    setErrorMsg(null);
    try {
      const saved = await updatePreferences({ ai: { ...preferences.ai, enabled: true, consentGranted: true } });
      if (!saved) throw new Error('Consent not saved');
      await syncNow();
      setPanel(undefined);
      setLocalOnly(false);
    } catch {
      setErrorMsg('Consent could not sync. Check your connection and try again.');
    } finally {
      setSendingConsent(false);
    }
  }


  const sourceLabel = scope==='chat' ? 'Chat only' : scope === 'workspace' ? 'Workspace' : scope === 'collection' ?
    collections.find(c => c.id === scopeCollectionId)?.name || tTerm('collection') :
    selectedIds.length + (selectedIds.length === 1 ? ' source' : ' sources');
  const sources = <LensSources
    scope={scope} choose={chooseScope} collection={scopeCollectionId}
    setCollection={id => {setScopeCollectionId(id);setLocalQuery('');}}
    pool={authorizedPool} selected={selectedIds} clear={() => chooseScope('selected')}
    toggle={handleToggleItem} limit={contextLimit} busy={busy} preview={preview} inspect={inspectSource} local={local} />;
  const history = (
    <aside className="lens-history" aria-label="Recent conversations">
      <h3>{archiveView ? 'Archive' : 'History'}</h3>
            <input
              className="input"
              type="search"
              aria-label="Search recent conversations"
              placeholder="Search conversations"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
            />
            <button className="btn btn-sm btn-ghost" onClick={() => setArchiveView(!archiveView)}>
              {archiveView ? 'Recent conversations' : 'Archived conversations'}
            </button>
            <nav aria-label="Conversation history">
              {visibleThreads.length === 0 && (
                <small>
                  {historyQuery
                    ? 'No matching conversations.'
                    : archiveView
                      ? 'No archived conversations.'
                      : 'Your first question starts a conversation.'}
                </small>
              )}
              {visibleThreads.map((t) => (
                <div className="lens-history-row" key={t.id}>
                  <button
                    className="btn btn-ghost"
                    aria-current={t.id === threadId ? 'true' : undefined}
                    disabled={busy || Boolean(pendingSave)}
                    onClick={() => void openConversation(t)}
                  >
                    {t.pinned && <Pin aria-label="Pinned" size={13} />} {t.title}
                  </button>
                  <details>
                    <summary aria-label={'Options for ' + t.title}>Options</summary>
                    <fieldset className="lens-controls" disabled={busy || Boolean(pendingSave)}>
                      <button onClick={() => void organize(t.id, { pinned: !t.pinned })}>
                        {t.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        onClick={() => {
                          const name = window.prompt('Conversation title', t.title)?.trim();
                          if (name) void organize(t.id, { title: name.slice(0, 90) });
                        }}
                      >
                        Rename
                      </button>
                      <button onClick={() => void organize(t.id, { archived: !t.archived })}>
                        {t.archived ? 'Restore' : 'Archive'}
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm('Delete this conversation from history?'))
                            void organize(t.id, { deleted_at: new Date().toISOString() });
                        }}
                      >
                        Delete
                      </button>
                    </fieldset>
                  </details>
                </div>
              ))}
            </nav>

    </aside>
  );

  const useAI = () => {
    if (needsAuth || needsConsent) setPanel('auth');
    else {
      setLocalOnly(false);
      setLocalQuery('');
    }
  };
  const hint = local ? 'Search on this device. Only matching passages appear. No AI request is sent.' :
    scope==='chat' ? 'Ask a question without searching your notes.' : currentModeDef.description;
  const emptyScreen = local ? !localQuery : !messages.length;
  const canRunAI = !needsAuth && !needsConsent && online;
  const chooseSuggestion = (text: string, nextMode?: LensMode) => {
    if (nextMode) setMode(nextMode);
    setRetryQuestion('');
    setPrompt(text);
    composer.current?.focus();
  };
  const closePanel = () => setPanel(undefined);

  return (
    <section className="lens-studio" aria-label="Cognitive Lens" style={{'--lens-keyboard':keyboardOffset+'px'} as React.CSSProperties}>
      <header className="lens-heading">
        <div className="lens-row">
          <span className="lens-small lens-status">{!online ? 'Offline · Local search' : local ? 'Local search' : 'Groq · ' + currentModeDef.label}</span>
          <div className="lens-actions">
            {!needsAuth && <>
              <button aria-expanded={wide ? historyOpen : panel === 'history'} className="lens-pill"
                onClick={() => wide ? setHistoryOpen(!historyOpen) : setPanel('history')}><History size={15}/> History</button>
              <button aria-label="New conversation" disabled={busy} className="lens-pill"
                onClick={() => {startConversation(); setLocalOnly(false);}}><Plus size={15}/> New</button>
            </>}
            {local && online && <button className="lens-pill" disabled={busy} onClick={useAI}>
              <Sparkles size={15}/> {needsAuth ? 'Sign in for AI' : needsConsent ? 'Enable AI' : 'Back to AI'}
            </button>}
            {!local && <button className="lens-pill" disabled={busy} onClick={()=>{if(scope==='chat') chooseScope('selected'); setLocalOnly(true)}}><Search size={15}/> Local search</button>}
          </div>
        </div>
        <h2>Cognitive Lens<span>.</span></h2>
        <p>{hint}</p>
      </header>

      <div className={'lens-layout' + (wide && historyOpen && !needsAuth ? ' with-history' : '')}>
        {wide && historyOpen && !needsAuth && history}
        <div className="lens-center">
          {emptyScreen ? (
            <div className="lens-welcome">
              <img src="/assets/art/bloom-portrait.webp" alt="" width="122" height="122"/>
              <h3>What would you <br/>like to <em>explore?</em></h3>
              <div className="lens-actions">
                {!local && invalidContext ? <>
                  <button className="lens-pill" onClick={showSources}>Choose sources <Layers size={15}/></button>
                  <button className="lens-pill" onClick={()=>{chooseScope('chat');setMode('ask');}}>Chat without notes</button>
                </> : scope==='chat' && !local ? <button className="lens-pill" onClick={showSources}>Choose sources <Layers size={15}/></button> :
                local ? suggestedTerms.length ? suggestedTerms.map(term =>
                  <button key={term} className="lens-pill" disabled={busy} onClick={()=>chooseSuggestion(term)}>
                    <span>{term}</span> <ArrowUpRight size={15}/>
                  </button>) : invalidContext ?
                  <button className="lens-pill" onClick={showSources}>Choose sources <Layers size={15}/></button> :
                  <button className="lens-pill" onClick={()=>setDestination('capture')}>Capture a {tTerm('note').toLocaleLowerCase()} <ArrowUpRight size={15}/></button> :
                  LENS_MODES.filter(m => m.id === mode || (m.id === 'connect' && sourcePool.length > 1) ||
                    m.id === 'create' || (m.id === 'learn' && sourcePool.length)).slice(0,3).map(m =>
                      <button className="lens-pill" disabled={busy} key={m.id}
                        onClick={() => chooseSuggestion(m.starter, m.id)}>
                        {m.id === 'ask' ? 'Key themes' : m.id === 'create' ? 'Draft a brief' :
                          m.id === 'connect' ? 'Connect ideas' : m.id === 'learn' ? 'Review cards' : m.label} <ArrowUpRight size={15}/>
                      </button>)}
              </div>
            </div>
          ) : local ? (
            <section className="lens-turns" aria-label="Local search results" tabIndex={0}>
              <p className="lens-user">{localQuery}</p>
              <h3 className="lens-small">Matching passages</h3>
              {!matches.length && <p role="status">No matches in this scope. Try another phrase or choose more sources.</p>}
              {matches.map((match,index) => (
                <article className="lens-passage" key={match.id}>
                  <button className="lens-link" onClick={()=>inspectSource({id:match.id, citation:true})}>
                    [{index+1}] {match.title} <ArrowUpRight size={16}/>
                  </button>
                  <p>{match.passage}</p>
                </article>
              ))}
              {matches.length === 24 && <small>Showing the first 24 matches.</small>}
              <button className="lens-link" onClick={() => {setLocalQuery(''); composer.current?.focus();}}>Clear search</button>
            </section>
          ) : (
            <div className="lens-turns" ref={transcript} role="region" aria-label="Conversation messages" tabIndex={0}
              onScroll={(e) => {
                const el = e.currentTarget;
                followStream.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
                setJump(!followStream.current);
              }}>
              {messages.map((msg, index) => {
                const last = index === messages.length - 1;
                const question = messages[index - 1];
                const firstId = msg.citations?.[0]?.id;
                const original = firstId && allowedByCloudId.get(firstId);
                if (msg.role === 'user') return <article key={msg.id} className="lens-user">
                  <p>{msg.content}</p>
                  {index === messages.length - 2 && !busy && !pendingSave &&
                    <button className="lens-link" onClick={() => {setEditing(true);chooseSuggestion(msg.content);}}>Edit &amp; resend</button>}
                </article>;
                return (
                  <article key={msg.id} className="lens-assistant">
                    <div className="lens-byline">
                      <span className="lens-small">{preferences.ai.assistantName || 'Cognitive Lens'}</span>
                      {msg.model && <small>{msg.model}</small>}
                    </div>
                    <LensAnswer message={msg} streaming={streaming && last} />
                    {msg.citations?.length ? <div className="lens-citations" aria-label="Authorized sources">
                      {msg.citations.map((cit,i) => {
                        const source = allowedByCloudId.get(cit.id);
                        return <button className="lens-link" key={cit.id} disabled={!source}
                          onClick={() => source && inspectSource({id:source.id,updatedAt:cit.updatedAt,citation:true})}>
                          [{i+1}] {source?.title ?? 'Source unavailable'} {source && <ArrowUpRight size={15}/>}
                        </button>;
                      })}
                    </div> : null}
                    {!(last && streaming) && <div className="lens-actions lens-tools">
                      <LensActions answer={msg} question={question?.content} sourceId={original ? original.id : undefined} disabled={busy} />
                      {question?.role === 'user' && <>
                        {last && <button disabled={!canSend} onClick={() => void handleSend(question.content,true)}><RefreshCw size={14}/> Regenerate</button>}
                        <button disabled={busy} onClick={() => startConversation(question.content)}>Branch question</button>
                      </>}
                    </div>}
                  </article>
                );
              })}
            </div>
          )}

          <div className="lens-bottom">
            {jump && !local && !!messages.length &&
              <button className="lens-pill lens-jump" onClick={() => {
                followStream.current = true;
                if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
                setJump(false);
              }}><ArrowDown size={15}/> Jump to latest</button>}
            {errorMsg && <div role="alert" className="lens-alert">
              <AlertCircle size={16}/> <span>{errorMsg}</span>
              {!local && retryQuestion && <button className="lens-link" disabled={!canSend}
                onClick={()=>void handleSend(retryQuestion,retryRegeneration.current)}>Retry</button>}
              <button aria-label="Dismiss message" className="lens-icon" onClick={()=>setErrorMsg(null)}><X size={16}/></button>
            </div>}
            {pendingSave && <div role="alert" className="lens-alert">
              This answer has not synced to history.
              <button className="lens-link" disabled={busy} onClick={() => void persistTurn(pendingSave)}>Retry save</button>
            </div>}
            {sendingConsent && <small role="status">Syncing your consent…</small>}
            {saving && <small role="status">Saving conversation…</small>}
            {invalidContext && <p className="lens-alert" role="status">
              {missingSource ? 'Source unavailable. Review your selection.' :
                selectedIds.length > contextLimit ? 'Select up to ' + contextLimit + ' sources.' :
                'Choose sources or switch to workspace search.'}
              <button className="lens-link" onClick={showSources}>Review</button>
            </p>}
            {editing && !local && <p className="lens-alert">
              A successful resend replaces the previous turn.
              <button className="lens-link" onClick={() => {setEditing(false);setPrompt('');setRetryQuestion('');}}>Cancel</button>
            </p>}
            <form className="lens-composer" onSubmit={e => { e.preventDefault(); void handleSend(undefined,!local && editing); }}>
              <textarea rows={2} ref={composer} onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault(); e.currentTarget.form?.requestSubmit();
                }
              }}
                placeholder={local ? (scope === 'selected' ? 'Search your selected notes…' : 'Search these sources…') :
                  currentModeDef.label + ' with ' + (preferences.ai.assistantName || 'Cognitive Lens') + '…'}
                value={prompt} onChange={e => {setPrompt(e.target.value);setRetryQuestion('');}}
                aria-label={local ? 'Search local notes' : 'Cognitive Lens prompt'}
                readOnly={streaming || loadingHistory} aria-invalid={prompt.trim().length > promptLimit} />
              <div className="lens-bottom-row">
                <button className="lens-link" aria-label={'Sources · '+sourceLabel} title={'Review sources · ' + sourceLabel}
                  type="button" onClick={showSources}><Layers size={16}/><span>{sourceLabel}</span></button>
                {canRunAI && !local && scope!=='chat' && <select aria-label="Intelligence mode" className="lens-mode" value={mode} disabled={busy}
                  onChange={e=>{setMode(e.target.value as LensMode);setRetryQuestion('');}}>
                  {LENS_MODES.map(m => <option value={m.id} key={m.id}>{m.label}</option>)}
                </select>}
                <div className="lens-send">
                  {streaming ?
                    <button type="button" aria-label="Stop" title="Stop" onClick={()=>abortRef.current?.abort()}><Square size={16}/></button> :
                    <button type="submit" aria-label={local ? 'Search local notes' : editing ? 'Resend' : 'Send'}
                      title={local ? 'Search local notes' : editing ? 'Resend' : 'Send'}
                      disabled={!canSend || !prompt.trim() || prompt.trim().length > promptLimit}>
                      {local ? <Search size={18}/> : <Send size={18}/>}
                    </button>}
                </div>
              </div>
              {prompt.length > 7000 && <small role="status">{prompt.trim().length.toLocaleString()} / 8,000</small>}
            </form>
          </div>
        </div>
        {wide && sources}
      </div>

      {!wide && panel === 'sources' && <LensSheet side="right" label="Sources" close={closePanel}>{sources}</LensSheet>}
      {!wide && panel === 'history' && <LensSheet side="left" label="History" close={closePanel}>{history}</LensSheet>}
      {panel === 'auth' && <LensSheet label="Enable AI" close={closePanel}>
        <div className="lens-write">
          <h3>{needsAuth ? 'Sign in for AI' : 'Use Cognitive Lens'}</h3>
          {needsAuth ? <>
            <p>Sign in for Groq answers and private conversations. You can keep searching this device without signing in.</p>
            <GoogleSignInButton returnTo="lens" onError={setErrorMsg}/>
            <button className="lens-pill" onClick={() => setDestination('account')}>Sign in with email</button>
          </> : <>
            <p>Groq receives your question, recent conversation and relevant synced excerpts from the scope you choose.
              Your questions and answers are saved in your private cloud history. You can withdraw consent in Settings.</p>
            <button className="lens-filled" disabled={busy} onClick={()=>void grantConsent()}>Approve &amp; Enable</button>
          </>}
          {errorMsg && <p role="alert">{errorMsg}</p>}
        </div>
      </LensSheet>}
    </section>
  );
}
