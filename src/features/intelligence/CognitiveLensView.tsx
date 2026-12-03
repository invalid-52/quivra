import { useEffect, useMemo, useRef, useState } from 'react';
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
  Trash2,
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

import { listConversations, readConversation, saveConversationTurn, type LensMessage } from './conversationHistory';
import { generateId, toCloudUuid } from '../../utils/ids';

const LENS_MODES: Array<{ id: LensMode; label: string; description: string; starter: string; action: QuivraAIAction }> = [
  { id: 'ask', label: 'Ask', description: 'Converse with retrieved notes & get grounded citations', starter: 'What are the key themes and decisions across my notes?', action: 'lens' },
  { id: 'research', label: 'Research', description: 'Detect knowledge gaps, contradictions & next inquiries', starter: 'Analyze my selected notes for unanswered questions and research gaps.', action: 'gaps' },
  { id: 'connect', label: 'Connect', description: 'Interpret non-obvious relationships across concepts', starter: 'Explain meaningful potential connections between these items.', action: 'synapse-interpret' },
  { id: 'create', label: 'Create', description: 'Synthesize multiple notes into briefs, reports & overviews', starter: 'Synthesize selected notes into a structured architecture briefing.', action: 'synthesize' },
  { id: 'learn', label: 'Learn', description: 'Generate flashcards, practice quizzes & study explanations', starter: 'Create active recall flashcards and short-answer questions from these notes.', action: 'recall-draft' },
  { id: 'organize', label: 'Organize', description: 'Extract reviewable action items & triage structure', starter: 'Extract actionable next steps and unresolved decisions for review.', action: 'action-extract' },
  { id: 'reflect', label: 'Reflect', description: 'Summarize recent capture momentum & emerging themes', starter: 'Reflect on recent notes, open questions, and older ideas worth revisiting.', action: 'reflect' },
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
    updatePreferences,
    pushToast,
    setDestination,
  } = useWorkspace();

  const [threadId, setThreadId] = useState(() => generateId());
  const [threads, setThreads] = useState<Awaited<ReturnType<typeof listConversations>>>([]);
  const [historyQuery, setHistoryQuery] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    listConversations(workspaceId).then(rows => { if (active) setThreads(rows); })
      .catch(() => { if (active) setErrorMsg('Conversation history could not be loaded.'); });
    return () => { active = false; };
  }, [workspaceId, historyVersion]);

  const [mode, setMode] = useState<LensMode>('ask');
  const [scopeCollectionId, setScopeCollectionId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => (selectedItemId ? [selectedItemId] : []));
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<LensMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showContextInspector, setShowContextInspector] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const authorizedPool = useMemo(
    () => filterAuthorizedKnowledge(items, collections),
    [items, collections],
  );

  const restrictedCount = useMemo(
    () => items.filter((i) => i.status !== 'trashed').length - authorizedPool.length,
    [items, authorizedPool],
  );

  const currentModeDef = LENS_MODES.find((m) => m.id === mode) ?? LENS_MODES[0];

  const handleToggleItem = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSend = async (overridePrompt?: string, retry = false) => {
    const q = (overridePrompt ?? prompt).trim();
    if (!q || streaming || abortRef.current || loadingHistory) return;

    setErrorMsg(null);
    const previous = retry ? messages.slice(0, messages.map(m => m.role).lastIndexOf('user')) : messages;
    const userMsg: LensMessage = {id: generateId(), role: 'user', content: q};
    const assistantId = generateId();
    const historyPayload = previous.filter(m => !m.citations?.some(c => !authorizedPool.some(item => toCloudUuid(item.id) === c.id))).slice(-6).map((m) => ({ role: m.role, content: m.content }));

    setMessages([...previous, userMsg, { id: assistantId, role: 'assistant', content: '' }]);
    if (!overridePrompt) setPrompt('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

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


    if (!res.ok) {
      setErrorMsg(res.error ?? 'QUIVRA Intelligence request failed.');
      setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content.trim().length > 0));
    } else if (res.output) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: res.output!, citations: res.citations, model: res.model }
            : m,
        ),
      );
      if (workspaceId && authUser) {
        try {
          await saveConversationTurn({workspaceId, ownerId:authUser.id, id:threadId, title:previous[0]?.content ?? q,
            mode, contextIds:selectedIds.map(toCloudUuid), question:userMsg,
            answer:{id:assistantId, role:'assistant', content:res.output, model:res.model, citations:res.citations}});
          setHistoryVersion(v => v + 1);
        } catch { setErrorMsg('Your answer is visible here. Saving this turn to history failed.'); }
      }
    }
    abortRef.current = null;
    setStreaming(false);
  };

  const handleSaveAsNote = async (msg: LensMessage, type: 'note' | 'task' = 'note') => {
    const note = await createItem({
      type,
      title: `Lens ${currentModeDef.label}: ${msg.content.slice(0, 48).replace(/[#*\n]/g, '')}`,
      content: `${msg.content}\n\n---\n*Generated via QUIVRA Cognitive Lens (${msg.model ?? 'Groq'})*`,
      tags: ['cognitive-lens', mode],
      status: 'active',
    });
    selectItem(note.id, { openInStudio: true });
    pushToast({ tone: 'success', message: `Saved the answer as a ${type}.` });
  };

  const needsConsent = !preferences.ai.enabled || !preferences.ai.consentGranted;
  const needsAuth = !authUser || !workspaceId;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={19} color="var(--accent-primary)" />
            Cognitive Lens — QUIVRA Intelligence
          </h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Ask a question, choose your sources and follow the answer back to your notes.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => setShowContextInspector((s) => !s)}>
            <Layers size={13} /> Inspect Scope ({selectedIds.length || 'Auto FTS'})
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={streaming || loadingHistory}
            onClick={() => {
              setThreadId(generateId());
              setMessages([]);
              setErrorMsg(null);
            }}
          >
            <Trash2 size={13} /> New conversation
          </button>
        </div>
      </div>

      {authUser && workspaceId && <details className="lens-history">
        <summary>Recent conversations ({threads.length})</summary>
        <input className="input" type="search" aria-label="Search recent conversations" placeholder="Search conversations" value={historyQuery} onChange={e => setHistoryQuery(e.target.value)} />
        <nav aria-label="Conversation history">{threads.filter(t => t.title.toLowerCase().includes(historyQuery.toLowerCase())).map(t => <button
          key={t.id} className="btn" disabled={streaming || loadingHistory} onClick={async () => {
            setLoadingHistory(true);
            try {
              const transcript = await readConversation(workspaceId, t.id);
              setThreadId(t.id); setMode(LENS_MODES.find(m => m.id === t.mode)?.id ?? 'ask'); setMessages(transcript); setErrorMsg(null); setPrompt('');
              setScopeCollectionId(''); setSelectedIds(authorizedPool.filter(i => t.context_item_ids.includes(toCloudUuid(i.id))).map(i => i.id));
            } catch { setErrorMsg('This conversation could not be opened.'); }
            finally { setLoadingHistory(false); }
          }}>{t.title}</button>)}</nav>
      </details>}
      {/* Mode Switcher (7 differentiated modes) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {LENS_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`pill pill-btn${mode === m.id ? ' active' : ''}`}
            onClick={() => setMode(m.id)}
            title={m.description}
          >
            {m.id === 'ask' && <HelpCircle size={12} />}
            {m.id === 'research' && <BookOpen size={12} />}
            {m.id === 'connect' && <GitCompare size={12} />}
            {m.id === 'create' && <Sparkles size={12} />}
            {m.id === 'learn' && <Lightbulb size={12} />}
            {m.id === 'organize' && <Layers size={12} />}
            {m.id === 'reflect' && <Compass size={12} />}
            {m.label}
          </button>
        ))}
      </div>

      {/* Consent & Auth Gate Cards */}
      {needsAuth && (
        <div className="atlas-card" style={{ borderLeft: '3px solid var(--accent-amber)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <strong>Cloud Sign-In Required for Groq AI</strong>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)' }}>
              External AI requests authenticate through your Supabase session so private keys never touch the browser. Local deterministic Synapse remains available without signing in.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div style={{ minWidth: 220 }}>
              <GoogleSignInButton label="Continue with Google" returnTo="lens" onError={setErrorMsg} />
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setDestination('account')}>
              Email Sign-In
            </button>
          </div>
        </div>
      )}

      {needsConsent && (
        <div className="atlas-card" style={{ borderLeft: '3px solid var(--accent-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={16} color="var(--accent-secondary)" />
              <strong>External Processing Disclosure & Consent</strong>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 3 }}>
              Selected non-restricted notes will be transmitted to Groq via your Supabase Edge Function. Notes marked <strong>AI-Restricted</strong> and excluded collections are never transmitted.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void updatePreferences({ ai: { ...preferences.ai, enabled: true, consentGranted: true } })}
          >
            Approve & Enable
          </button>
        </div>
      )}

      {/* Context Selector & Privacy Audit */}
      {showContextInspector && (
        <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <strong style={{ fontSize: '0.9rem' }}>Context Scope & Source Selection</strong>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {authorizedPool.length} authorized · {restrictedCount} AI-restricted/excluded
            </span>
          </div>

          <select
            className="select"
            value={scopeCollectionId}
            onChange={(e) => { setScopeCollectionId(e.target.value); setSelectedIds([]); }}
            aria-label="Filter AI scope by collection"
            style={{ maxWidth: 280 }}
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
            {authorizedPool.filter(i => !scopeCollectionId || i.collectionId === scopeCollectionId).slice(0, 40).map((it) => {
              const active = selectedIds.includes(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  className={`pill pill-btn${active ? ' active' : ''}`}
                  onClick={() => handleToggleItem(it.id)}
                >
                  {it.title}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Conversation Transcript */}
      <div className="atlas-card" style={{ minHeight: 320, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 8 }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            <strong>{currentModeDef.label}:</strong> {currentModeDef.description}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={streaming || needsAuth || needsConsent}
            onClick={() => void handleSend(currentModeDef.starter)}
          >
            Run Mode Starter
          </button>
        </div>

        {messages.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Sparkles size={26} color="var(--accent-primary)" style={{ marginBottom: 8 }} />
            <p style={{ color: 'var(--text-secondary)', fontWeight: 550 }}>
              {preferences.ai.assistantName || 'QUIVRA Intelligence'} is ready in {currentModeDef.label} mode
            </p>
            <p style={{ fontSize: '0.84rem', maxWidth: 460, marginTop: 4 }}>
              Ask about your notes, synthesize multiple items, uncover knowledge gaps, or click "Run Mode Starter" above.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-md)',
                  background: msg.role === 'user' ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: '0.73rem', fontWeight: 600, color: msg.role === 'user' ? 'var(--accent-secondary)' : 'var(--accent-primary)' }}>
                    {msg.role === 'user' ? 'You' : `${preferences.ai.assistantName || 'QUIVRA Intelligence'} (${msg.model ?? preferences.ai.modelName})`}
                  </span>
                  {msg.role === 'user' && !streaming && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPrompt(msg.content)}>Edit and resend</button>}
                  {msg.role === 'assistant' && msg.content && !streaming && (
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => void safeCopyToClipboard(msg.content).then(() => pushToast({ tone: 'info', message: 'Copied AI response.' }))}
                      >
                        <Copy size={12} /> Copy
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleSaveAsNote(msg)}>
                        <FilePlus2 size={12} /> Save Note
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleSaveAsNote(msg, 'task')}>Save task</button>
                    </div>
                  )}
                </div>

                {msg.role === 'assistant' ? (
                  msg.content ? (
                    <MarkdownView content={msg.content} />
                  ) : (
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Retrieving authorized context & streaming from Groq…</span>
                  )
                ) : (
                  <p style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</p>
                )}

                {msg.citations && msg.citations.length > 0 && (
                  <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', alignSelf: 'center' }}>Verified Sources:</span>
                    {msg.citations.map((cit) => (
                      <button
                        key={cit.id}
                        type="button"
                        className="pill pill-btn"
                        style={{ borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)', fontSize: '0.72rem' }}
                        disabled={!authorizedPool.some(i => toCloudUuid(i.id) === cit.id)}
                        onClick={() => { const item = authorizedPool.find(i => toCloudUuid(i.id) === cit.id); if (item) selectItem(item.id, {openInStudio:true}); }}
                      >
                        {cit.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10, borderRadius: 'var(--radius-sm)', background: 'color-mix(in srgb, var(--accent-coral) 14%, transparent)', color: 'var(--accent-coral)', fontSize: '0.83rem' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertCircle size={15} /> {errorMsg}
            </span>
            {messages.some((m) => m.role === 'user') && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                  if (lastUser) void handleSend(lastUser.content, true);
                }}
              >
                <RefreshCw size={12} /> Retry
              </button>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          style={{ display: 'flex', gap: 8, marginTop: 'auto' }}
        >
          <input
            type="text"
            className="input"
            placeholder={`Ask QUIVRA (${currentModeDef.label} mode)…`}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            aria-label="Cognitive Lens prompt"
            disabled={streaming}
          />
          {streaming ? (
            <button type="button" className="btn btn-danger" onClick={() => abortRef.current?.abort()}>
              <Square size={14} /> Stop
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!prompt.trim() || needsAuth || needsConsent}>
              <Send size={14} /> Send
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
