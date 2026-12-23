import { shareSnapshot } from '../relay/relay';
import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import {
  AlertCircle,
  BookOpen,
  Compass,
  Copy,
  FilePlus2,
  GitCompare,
  HelpCircle,
  Layers,
  Lightbulb,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Plus,
  Pin,
  Check,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import {
  filterAuthorizedKnowledge,
  runQuivraAI,
  type LensMode,
  type QuivraAIAction,
} from '../../intelligence/quivraIntelligence';
import { MarkdownView } from '../../components/MarkdownView';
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
  if (!message.content) return <span role="status">Connecting to Groq…</span>;
  return (
    <>
      <MarkdownView content={message.content} />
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
    description: 'Converse with retrieved notes & get grounded citations',
    starter: 'What are the key themes and decisions across my notes?',
    action: 'lens',
  },
  {
    id: 'research',
    label: 'Research',
    description: 'Detect knowledge gaps, contradictions & next inquiries',
    starter: 'Analyze my selected notes for unanswered questions and research gaps.',
    action: 'gaps',
  },
  {
    id: 'connect',
    label: 'Connect',
    description: 'Interpret non-obvious relationships across concepts',
    starter: 'Explain meaningful potential connections between these items.',
    action: 'synapse-interpret',
  },
  {
    id: 'create',
    label: 'Create',
    description: 'Synthesize multiple notes into briefs, reports & overviews',
    starter: 'Synthesize selected notes into a structured architecture briefing.',
    action: 'synthesize',
  },
  {
    id: 'learn',
    label: 'Learn',
    description: 'Generate flashcards, practice quizzes & study explanations',
    starter: 'Create active recall flashcards and short-answer questions from these notes.',
    action: 'recall-draft',
  },
  {
    id: 'organize',
    label: 'Organize',
    description: 'Extract reviewable action items & triage structure',
    starter: 'Extract actionable next steps and unresolved decisions for review.',
    action: 'action-extract',
  },
  {
    id: 'reflect',
    label: 'Reflect',
    description: 'Summarize recent capture momentum & emerging themes',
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
    selectItem,
    createItem,
    createFlashcard,
    updatePreferences,
    syncNow,
    pushToast,
    setDestination,
  } = useWorkspace();

  const [threadId, setThreadId] = useState(() => generateId());
  const [threads, setThreads] = useState<Awaited<ReturnType<typeof listConversations>>>([]);
  const [historyQuery, setHistoryQuery] = useState('');
  const [archiveView, setArchiveView] = useState(false);
  const [sourceQuery, setSourceQuery] = useState('');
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
  const sourceSearch = useRef<HTMLInputElement>(null);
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
  const [showContextInspector, setShowContextInspector] = useState(
    () => window.innerWidth >= 1350 && Boolean(authUser),
  );

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (transcript.current && followStream.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages]);

  const authorizedPool = useMemo(() => filterAuthorizedKnowledge(items, collections), [items, collections]);

  const restrictedCount = useMemo(
    () => items.filter((i) => i.status !== 'trashed').length - authorizedPool.length,
    [items, authorizedPool],
  );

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
  const canSend =
    !busy && !needsConsent && !needsAuth && !pendingSave && !missingSource && selectedIds.length <= contextLimit;
  const filteredSources = useMemo(
    () =>
      authorizedPool.filter(
        (item) =>
          (!scopeCollectionId || item.collectionId === scopeCollectionId) &&
          item.title.toLowerCase().includes(sourceQuery.trim().toLowerCase()),
      ),
    [authorizedPool, scopeCollectionId, sourceQuery],
  );
  const visibleThreads = threads.filter(
    (t) => t.archived === archiveView && t.title.toLowerCase().includes(historyQuery.trim().toLowerCase()),
  );
  const attachedItems = authorizedPool.filter((item) => selectedIds.includes(item.id));
  const activeCollection = collections.find((c) => c.id === scopeCollectionId && !c.aiExcluded);
  useEffect(() => {
    if (needsConsent || missingSource) abortRef.current?.abort();
  }, [needsConsent, missingSource]);

  function clearContext() {
    setScopeCollectionId('');
    setSelectedIds([]);
    setSourceQuery('');
  }

  function toggleSources() {
    if (showContextInspector) {
      setShowContextInspector(false);
      composer.current?.focus();
    } else {
      setShowContextInspector(true);
      requestAnimationFrame(() => sourceSearch.current?.focus());
    }
  }

  function startConversation(question = '') {
    if (pendingSave && !window.confirm('The last response has not synced. Leave this conversation?')) return;
    setThreadId(generateId());
    setMessages([]);
    setPendingSave(null);
    setErrorMsg(null);
    setRetryQuestion('');
    setPrompt(question);
    if (!question) {
      clearContext();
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

  const handleToggleItem = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSend = async (overridePrompt?: string, retry = false) => {
    const q = (overridePrompt ?? prompt).trim();
    if (!authUser || !workspaceId || !canSend || !q || abortRef.current) return;
    if (q.length > promptLimit) {
      setErrorMsg('Shorten the prompt to 8,000 characters or fewer.');
      return;
    }

    setErrorMsg(null);
    setRetryQuestion('');
    retryRegeneration.current = retry;
    followStream.current = true;
    const questionIndex = messages.map((m) => m.role).lastIndexOf('user');
    const previous = retry && questionIndex >= 0 ? messages.slice(0, questionIndex) : messages;
    const userMsg: LensMessage = {
      id: retry ? (messages[questionIndex]?.id ?? generateId()) : generateId(),
      role: 'user',
      content: q,
    };
    const lastMessage = messages.at(-1);
    const assistantId = retry && lastMessage?.role === 'assistant' ? lastMessage.id : generateId();
    const historyPayload = previous
      .filter((m) => !m.citations?.some((c) => !allowedByCloudId.has(c.id)))
      .slice(-6)
      .map(({ role, content }) => ({ role, content }));

    setMessages([...previous, userMsg, { id: assistantId, role: 'assistant', content: '' }]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await runQuivraAI({
        settings: preferences.ai,
        workspaceId,
        action: currentModeDef.action,
        mode,
        prompt: q,
        selectedItemIds: selectedIds.length > 0 ? selectedIds : undefined,
        collectionId: scopeCollectionId || undefined,
        history: historyPayload,
        signal: controller.signal,
        onToken: (partial, citations, model) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: partial, citations, model } : m)),
          );
        },
      });

      if (controller.signal.aborted || !res.ok || !res.output) {
        setMessages(messages);
        setRetryQuestion(controller.signal.aborted ? '' : q);
        setErrorMsg(
          controller.signal.aborted ? 'Generation stopped.' : (res.error ?? 'The response was empty. Try again.'),
        );
        return;
      }
      const answer: LensMessage = {
        id: assistantId,
        role: 'assistant',
        content: res.output,
        citations: res.citations,
        model: res.model,
      };
      setMessages([...previous, userMsg, answer]);
      setStreaming(false);
      if (!overridePrompt || prompt.trim() === q) setPrompt('');
      await persistTurn({
        workspaceId,
        ownerId: authUser.id,
        id: threadId,
        title: threads.find((t) => t.id === threadId)?.title ?? previous[0]?.content ?? q,
        mode,
        contextIds: selectedIds.map(toCloudUuid),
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

  async function handleSaveAsNote(msg: LensMessage, type: 'note' | 'task' = 'note') {
    try {
      const note = await createItem({
        type,
        title: `Lens ${currentModeDef.label}: ${msg.content.slice(0, 48).replace(/[#*\n]/g, '')}`,
        content: `${msg.content}\n\n---\n*Generated via QUIVRA Cognitive Lens (${msg.model ?? 'Groq'})*`,
        tags: ['cognitive-lens', mode],
        status: 'active',
      });
      selectItem(note.id, { openInStudio: true });
      pushToast({ tone: 'success', message: `Saved the answer as a ${type}.` });
    } catch {
      setErrorMsg('The answer could not be saved. Your conversation is still here.');
    }
  }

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
      clearContext();
      const selected = authorizedPool.filter((i) => thread.context_item_ids.includes(toCloudUuid(i.id)));
      const unavailable = thread.context_item_ids.filter((id) => !allowedByCloudId.has(id));
      setSelectedIds([...selected.map((i) => i.id), ...unavailable]);
      if (selected.length < thread.context_item_ids.length) {
        setErrorMsg('Some earlier sources are unavailable. Review the context before asking another question.');
        setShowContextInspector(true);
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
      await updatePreferences({ ai: { ...preferences.ai, enabled: true, consentGranted: true } });
      await syncNow();
    } catch {
      setErrorMsg('Consent could not sync. Check your connection and try again.');
    } finally {
      setSendingConsent(false);
    }
  }

  return (
    <div className="lens-studio">
      <header className="lens-heading">
        <h2>
          <Sparkles aria-hidden size={20} /> Cognitive Lens — QUIVRA Intelligence
        </h2>
        <div className="lens-controls">
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={showContextInspector}
            onClick={toggleSources}
          >
            <Layers size={15} /> Inspect Scope ({selectedIds.length || 'Auto'})
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={busy}
            onClick={() => startConversation()}
          >
            <Plus size={15} /> New conversation
          </button>
        </div>
      </header>

      <div className="lens-layout">
        {authUser && workspaceId && (
          <details className="lens-history" open={window.innerWidth >= 1150}>
            <summary>Recent conversations ({threads.filter((t) => !t.archived).length})</summary>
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
          </details>
        )}

        {showContextInspector && (
          <aside className="lens-sources" aria-label="Knowledge context">
            <div className="lens-controls">
              <h3>Knowledge context</h3>
              <button className="icon-btn" aria-label="Close knowledge context" onClick={toggleSources}>
                <X size={15} />
              </button>
            </div>
            <small>
              {authorizedPool.length} available · {restrictedCount} restricted or excluded
            </small>
            <select
              className="select"
              value={scopeCollectionId}
              disabled={busy}
              onChange={(e) => {
                setScopeCollectionId(e.target.value);
                setSelectedIds([]);
                setSourceQuery('');
              }}
              aria-label="Filter AI scope by collection"
            >
              <option value="">All Authorized Collections</option>
              {collections
                .filter((c) => !c.aiExcluded)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <input
              ref={sourceSearch}
              className="input"
              type="search"
              aria-label="Find a source"
              value={sourceQuery}
              onChange={(e) => setSourceQuery(e.target.value)}
              placeholder="Find a source"
            />
            <div className="lens-source-list">
              {filteredSources.slice(0, 100).map((item) => {
                const selected = selectedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="btn btn-ghost"
                    aria-pressed={selected}
                    disabled={busy || (!selected && selectedIds.length >= contextLimit)}
                    onClick={() => handleToggleItem(item.id)}
                  >
                    {selected ? <Check size={14} /> : <Plus size={14} />} {item.title}
                  </button>
                );
              })}
              {!filteredSources.length && <small>No matching sources.</small>}
              {filteredSources.length > 100 && <small>Search to narrow the first 100 results.</small>}
            </div>
            <small>
              {selectedIds.length} of {contextLimit} selected. Without a selection, Lens searches permitted notes
              for each question.
            </small>
          </aside>
        )}

        <section className="lens-conversation" aria-label="Conversation">
          <div className="lens-modes" role="group" aria-label="Intelligence mode">
            {LENS_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={busy}
                aria-pressed={mode === m.id}
                className={`pill pill-btn${mode === m.id ? ' active' : ''}`}
                onClick={() => setMode(m.id)}
                title={m.description}
              >
                {m.id === 'ask' && <HelpCircle size={13} />}
                {m.id === 'research' && <BookOpen size={13} />}
                {m.id === 'connect' && <GitCompare size={13} />}
                {m.id === 'create' && <Sparkles size={13} />}
                {m.id === 'learn' && <Lightbulb size={13} />}
                {m.id === 'organize' && <Layers size={13} />}
                {m.id === 'reflect' && <Compass size={13} />}
                {m.label}
              </button>
            ))}
          </div>

          {needsAuth && (
            <div className="lens-notice">
              <p>Sign in to use Groq and keep your conversations in your private workspace.</p>
              <div className="lens-controls">
                <GoogleSignInButton label="Continue with Google" returnTo="lens" onError={setErrorMsg} />
                <button type="button" className="btn btn-sm" onClick={() => setDestination('account')}>
                  Email Sign-In
                </button>
              </div>
            </div>
          )}

          {!needsAuth && needsConsent && (
            <div className="lens-notice">
              <p>
                <ShieldCheck size={16} /> Groq receives your prompt, recent conversation and relevant permitted
                notes. AI-restricted notes and excluded collections stay out of retrieval. You can withdraw
                consent in Settings.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void grantConsent()}
              >
                Approve &amp; Enable
              </button>
            </div>
          )}

          <div className="atlas-card lens-transcript">
            <div className="lens-mode-description">
              <p>{currentModeDef.description}</p>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={!canSend}
                onClick={() => void handleSend(currentModeDef.starter)}
              >
                Run Mode Starter
              </button>
            </div>

            {messages.length === 0 ? (
              <div className="lens-welcome">
                <Sparkles aria-hidden size={32} />
                <h3>What would you like to understand?</h3>
                <div className="lens-starters">
                  {LENS_MODES.filter((m) => ['connect', 'learn', 'create'].includes(m.id)).map((m) => (
                    <button
                      className="btn btn-sm"
                      key={m.id}
                      disabled={busy}
                      onClick={() => {
                        setMode(m.id);
                        setPrompt(m.starter);
                        composer.current?.focus();
                      }}
                    >
                      {m.id === 'connect'
                        ? 'Connect ideas'
                        : m.id === 'learn'
                          ? 'Make study cards'
                          : 'Draft a brief'}{' '}
                      ↗
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div
                className="lens-turns"
                ref={transcript}
                role="region"
                aria-label="Conversation messages"
                tabIndex={0}
                onScroll={(e) => {
                  const node = e.currentTarget;
                  followStream.current = node.scrollHeight - node.scrollTop - node.clientHeight < 64;
                }}
              >
                {messages.map((msg, index) => {
                  const question = messages[index - 1];
                  return (
                    <article key={msg.id} className={'lens-message lens-' + msg.role}>
                      <div className="lens-byline">
                        {msg.role === 'user' ? 'You' : preferences.ai.assistantName || 'QUIVRA Intelligence'}
                        {msg.role === 'assistant' && msg.model && <small>{msg.model}</small>}
                      </div>
                      {msg.role === 'assistant' ? (
                        <LensAnswer message={msg} streaming={streaming && index === messages.length - 1} />
                      ) : (
                        <p>{msg.content}</p>
                      )}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="lens-controls lens-citations" aria-label="Verified sources">
                          <small>Verified Sources</small>
                          {msg.citations.map((cit) => {
                            const source = allowedByCloudId.get(cit.id);
                            return (
                              <button
                                key={cit.id}
                                type="button"
                                className="pill pill-btn"
                                disabled={!source}
                                onClick={() => source && selectItem(source.id, { openInStudio: true })}
                              >
                                {source?.title ?? 'Unavailable source'}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {msg.role === 'user' && !busy && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => {
                            setPrompt(msg.content);
                            composer.current?.focus();
                          }}
                        >
                          Edit and resend
                        </button>
                      )}
                      {msg.role === 'assistant' && msg.content && !streaming && (
                        <div className="lens-controls lens-actions">
                          <button
                            className="btn btn-sm btn-ghost"
                            onClick={() =>
                              void safeCopyToClipboard(msg.content).then((result) =>
                                pushToast({
                                  tone: result.ok ? 'info' : 'error',
                                  message: result.ok ? 'Copied AI response.' : 'Clipboard access unavailable.',
                                }),
                              )
                            }
                          >
                            <Copy size={13} /> Copy
                          </button>
                          {msg.id === messages.at(-1)?.id && question?.role === 'user' && (
                            <button
                              className="btn btn-sm btn-ghost"
                              disabled={!canSend}
                              onClick={() => void handleSend(question.content, true)}
                            >
                              Regenerate
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => void handleSaveAsNote(msg)}
                          >
                            <FilePlus2 size={13} /> Save Note
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => void handleSaveAsNote(msg, 'task')}
                          >
                            Save task
                          </button>
                          {question?.role === 'user' && (
                            <>
                              <button
                                className="btn btn-sm btn-ghost"
                                onClick={() =>
                                  void createFlashcard({
                                    front: question.content,
                                    back: msg.content,
                                    deck: 'Cognitive Lens',
                                  })
                                    .then(() => pushToast({ tone: 'success', message: 'Saved to Recall.' }))
                                    .catch(() => setErrorMsg('Flashcard could not be saved.'))
                                }
                              >
                                Make flashcard
                              </button>
                              <button
                                className="btn btn-sm btn-ghost"
                                disabled={busy}
                                onClick={() => startConversation(question.content)}
                              >
                                Branch question
                              </button>
                            </>
                          )}
                          <button
                            className="btn btn-sm btn-ghost"
                            onClick={() => shareSnapshot('Cognitive Lens response', msg.content)}
                          >
                            Share via Relay
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="lens-alert">
                <AlertCircle size={15} /> {errorMsg}
                {retryQuestion && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!canSend}
                    onClick={() => void handleSend(retryQuestion, retryRegeneration.current)}
                  >
                    <RefreshCw size={12} /> Retry
                  </button>
                )}
              </div>
            )}
            {pendingSave && (
              <div role="alert" className="lens-alert">
                This answer has not synced to history.
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => void persistTurn(pendingSave)}
                >
                  Retry save
                </button>
              </div>
            )}
            {sendingConsent && <small role="status">Syncing your consent…</small>}
            {saving && <small role="status">Saving conversation…</small>}
            {missingSource && (
              <small role="alert">
                One or more selected sources are unavailable. Clear the context to continue.
              </small>
            )}
            {selectedIds.length > contextLimit && (
              <small role="alert">Select up to {contextLimit} sources.</small>
            )}
            {(selectedIds.length > 0 || scopeCollectionId) && (
              <div className="lens-controls lens-attached" aria-label="Attached knowledge">
                {activeCollection && <small>{activeCollection.name}</small>}
                {attachedItems.map((item) => (
                  <button
                    key={item.id}
                    className="pill pill-btn"
                    disabled={busy}
                    aria-label={'Remove ' + item.title}
                    onClick={() => handleToggleItem(item.id)}
                  >
                    {item.title} <X size={12} />
                  </button>
                ))}
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={clearContext}>
                  Clear context
                </button>
              </div>
            )}
            <form
              className="lens-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
            >
              <textarea
                rows={2}
                className="input"
                ref={composer}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={`Ask QUIVRA (${currentModeDef.label} mode)…`}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setRetryQuestion('');
                }}
                aria-label="Cognitive Lens prompt"
                disabled={streaming || loadingHistory}
                aria-invalid={prompt.trim().length > promptLimit}
              />
              <div className="lens-controls">
                <button
                  className="btn btn-sm btn-ghost"
                  type="button"
                  aria-expanded={showContextInspector}
                  onClick={toggleSources}
                >
                  <Layers size={14} /> Sources
                </button>
                {prompt.length > 7000 && <small>{prompt.trim().length.toLocaleString()} / 8,000</small>}
                {streaming ? (
                  <button type="button" className="btn btn-danger" onClick={() => abortRef.current?.abort()}>
                    <Square size={14} /> Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!canSend || !prompt.trim() || prompt.trim().length > promptLimit}
                  >
                    <Send size={14} /> Send
                  </button>
                )}
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
