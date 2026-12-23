import { createVaultSignedUrl } from '../../services/vaultService';
import { PauseThread } from '../threads/Connections';
import { shareSnapshot } from '../relay/relay';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Columns,
  Download,
  Eye,
  FileText,
  History,
  ImagePlus,
  Italic,
  Link2,
  Maximize2,
  Minimize2,
  Plus,
  Redo2,
  Save,
  Sigma,
  Sparkles,
  Table,
  Undo2,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import type { EditorMode, KnowledgeItem, KnowledgeType } from '../../types/quivra';
import { BUILTIN_TYPE_META, resolveTypeMeta } from '../../utils/defaults';
import { estimateReadingTime, formatRelativeTime } from '../../utils/dates';
import { MarkdownView } from '../../components/MarkdownView';
import { extractWikilinkTargets } from '../../utils/markdown';
import { safeCopyToClipboard, validateAttachmentFile, validateExternalUrl } from '../../utils/security';
import { exportItemToMarkdown } from '../../storage/backup';
import { runQuivraAI } from '../../intelligence/quivraIntelligence';

const STUDIO_AI_ACTIONS = [
  { id: 'improve-writing', label: 'Improve writing' },
  { id: 'expand-idea', label: 'Expand idea' },
  { id: 'simplify', label: 'Simplify text' },
  { id: 'summarize', label: 'Summarize content' },
  { id: 'correct-grammar', label: 'Correct grammar' },
  { id: 'restructure', label: 'Restructure paragraphs' },
  { id: 'generate-headings', label: 'Generate headings' },
  { id: 'extract-actions', label: 'Extract action items' },
  { id: 'review-questions', label: 'Generate review questions' },
  { id: 'translate-spanish', label: 'Translate (Spanish)' },
  { id: 'suggest-titles', label: 'Suggest titles' },
  { id: 'suggest-tags', label: 'Suggest tags' },
  { id: 'explain-technical', label: 'Explain technical concepts' },
];

const DRAFT_PREFIX = 'quivra-studio-draft:';

export function ThoughtStudioView() {
  const {
    items,
    collections,
    links,
    revisions,
    attachments,
    templates,
    preferences,
    selectedItemId,
    selectItem,
    createItem,
    updateItem,
    createRevisionSnapshot,
    addAttachment,
    createTemplate,
    pushToast,
    workspaceId,
    authUser,
  } = useWorkspace();

  const activeItems = useMemo(
    () => items.filter((i) => i.status !== 'trashed').sort((a, b) => b.updatedAt - a.updatedAt),
    [items],
  );

  const selectedItem = useMemo(
    () => activeItems.find((i) => i.id === selectedItemId) ?? activeItems[0] ?? null,
    [activeItems, selectedItemId],
  );

  const [mode, setMode] = useState<EditorMode>(preferences.defaultEditorMode);
  const [fullscreen, setFullscreen] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [urlDraft, setUrlDraft] = useState('');
  const [sourceDraft, setSourceDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [draftBase, setDraftBase] = useState<KnowledgeItem | null>(null);
  const [recoveryCandidate, setRecoveryCandidate] = useState<string | null>(null);
  const [showRevisions, setShowRevisions] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiComparison, setAiComparison] = useState<{
    actionLabel: string; original: string; start: number; end: number; after: string;
  } | null>(null);
  const draftRef = useRef(contentDraft);
  draftRef.current = contentDraft;

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentIdRef = useRef<string | null>(null);

  // Sync draft when switching selected item
  useEffect(() => {
    if (!selectedItem) {
      currentIdRef.current = null;
      setDraftBase(null);
      return;
    }
    if (!selectedItemId) {
      selectItem(selectedItem.id,{openInStudio:true});
    }
    if (currentIdRef.current !== selectedItem.id) {
      currentIdRef.current = selectedItem.id;
      setDraftBase(selectedItem);
      setAiComparison(null);
      setTitleDraft(selectedItem.title);
      setContentDraft(selectedItem.content);
      setUrlDraft(selectedItem.url ?? '');
      setSourceDraft(selectedItem.source ?? '');
      setCategoryDraft(selectedItem.category ?? '');
      setUndoStack([]);
      setRedoStack([]);
      setSaveState('saved');

      try {
        const unsaved = localStorage.getItem(`${DRAFT_PREFIX}${authUser?.id ?? 'guest'}:${selectedItem.id}`);
        if (unsaved && unsaved !== selectedItem.content) {
          setRecoveryCandidate(unsaved);
        } else {
          setRecoveryCandidate(null);
        }
      } catch {
        setRecoveryCandidate(null);
      }
    }
  }, [selectedItem]);

  // Only save edits made after the corresponding draft has loaded.
  useEffect(() => {
    if (!selectedItem || !draftBase || draftBase.id !== selectedItem.id) return;
    const normalizedUrl = urlDraft.trim() ? validateExternalUrl(urlDraft) : null;
    const matches = (item: KnowledgeItem) =>
      (titleDraft === item.title || (titleDraft.trim() || 'Untitled Knowledge') === item.title) &&
      contentDraft === item.content &&
      (urlDraft === (item.url ?? '') || (normalizedUrl?.valid ? normalizedUrl.sanitizedUrl === item.url :
        normalizedUrl ? normalizedUrl.reason === item.unsafeUrlNotice : !item.url)) &&
      sourceDraft.trim() === (item.source ?? '').trim() &&
      categoryDraft.trim() === (item.category ?? '').trim();
    const key = `${DRAFT_PREFIX}${authUser?.id ?? 'guest'}:${selectedItem.id}`;
    if (matches(selectedItem)) {
      setDraftBase(selectedItem);
      setSaveState(normalizedUrl && !normalizedUrl.valid ? 'failed' : 'saved');
      if (!recoveryCandidate) {
        try { localStorage.removeItem(key); } catch { /* Local storage may be disabled. */ }
      }
      return;
    }
    if (matches(draftBase)) {
      // A cloud update arrived while the editor was clean. Adopt it without writing it back.
      setDraftBase(selectedItem);
      setTitleDraft(selectedItem.title);
      setContentDraft(selectedItem.content);
      setUrlDraft(selectedItem.url ?? '');
      setSourceDraft(selectedItem.source ?? '');
      setCategoryDraft(selectedItem.category ?? '');
      return;
    }

    setSaveState('saving');
    try {
      localStorage.setItem(key, contentDraft);
    } catch {
      // Ignore storage quota issues for transient draft cache
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void updateItem(selectedItem.id, {
        title: titleDraft.trim() || 'Untitled Knowledge',
        content: contentDraft,
        url: urlDraft,
        source: sourceDraft.trim() || undefined,
        category: categoryDraft.trim() || undefined,
      }).catch(() => {
        if (cancelled) return;
        setSaveState('failed');
        pushToast({tone: 'error', message: 'This edit could not be saved. Keep a copy and check device storage.'});
      });
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedItem, draftBase, titleDraft, contentDraft, urlDraft, sourceDraft, categoryDraft, updateItem, authUser?.id, recoveryCandidate, pushToast]);

  const metrics = useMemo(() => estimateReadingTime(contentDraft), [contentDraft]);

  const backlinks = useMemo(() => {
    if (!selectedItem) return [];
    const titleLower = selectedItem.title.toLowerCase();
    const explicitIds = new Set(
      links
        .filter((l) => l.sourceId === selectedItem.id || l.targetId === selectedItem.id)
        .map((l) => (l.sourceId === selectedItem.id ? l.targetId : l.sourceId)),
    );
    return activeItems.filter((other) => {
      if (other.id === selectedItem.id) return false;
      if (explicitIds.has(other.id)) return true;
      const targets = extractWikilinkTargets(other.content);
      return targets.some((t) => t.toLowerCase() === titleLower);
    });
  }, [selectedItem, activeItems, links]);

  const itemAttachments = useMemo(() => {
    if (!selectedItem) return [];
    return attachments.filter((a) => selectedItem.attachmentIds.includes(a.id) || a.itemId === selectedItem.id);
  }, [selectedItem, attachments]);

  const itemRevisions = useMemo(() => {
    if (!selectedItem) return [];
    return revisions.filter((r) => r.itemId === selectedItem.id).sort((a, b) => b.createdAt - a.createdAt);
  }, [selectedItem, revisions]);

  const pushContentEdit = (nextContent: string) => {
    setUndoStack((prev) => [...prev.slice(-39), contentDraft]);
    setRedoStack([]);
    setContentDraft(nextContent);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, contentDraft]);
    setContentDraft(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, contentDraft]);
    setContentDraft(next);
  };

  const insertSnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      pushContentEdit(`${contentDraft}\n${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = contentDraft.slice(start, end) || placeholder;
    const next = `${contentDraft.slice(0, start)}${before}${selected}${after}${contentDraft.slice(end)}`;
    pushContentEdit(next);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 10);
  };

  const handleEmbedFiles = async (files: FileList | null) => {
    if (!files || !selectedItem) return;
    const additions:string[]=[];
    const fileIds=new Set(selectedItem.attachmentIds);
    try {
    for (const file of Array.from(files)) {
      const check = validateAttachmentFile(file);
      if (!check.ok) {
        pushToast({ tone: 'warning', message: check.error });
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('File read error'));
        reader.readAsDataURL(file);
      });
      if (currentIdRef.current !== selectedItem.id) return;
      const rec = await addAttachment({
        itemId: selectedItem.id,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl,
      });
      fileIds.add(rec.id);
      await updateItem(selectedItem.id, {attachmentIds:Array.from(fileIds)});
      if (currentIdRef.current !== selectedItem.id) return;
      const name=file.name.replace(/[\[\]()\n]/g,'_');
      additions.push(file.type.startsWith('image/') ?
        '!['+name+']('+dataUrl+')' : '[Attached file: '+name+']');
      pushToast({tone:'success',message:'Attached “'+file.name+'” locally.'});
    }
    } catch {
      pushToast({tone:'error',message:'One or more files could not be attached. Check your available space.'});
    } finally {
      if (additions.length && currentIdRef.current===selectedItem.id) {
        pushContentEdit([draftRef.current,...additions].join('\n\n')+'\n');
      }
      if (fileInputRef.current) fileInputRef.current.value='';
    }
  };

  const handleExportSingleMarkdown = () => {
    if (!selectedItem) return;
    const md = exportItemToMarkdown({
      ...selectedItem,
      title: titleDraft,
      content: contentDraft,
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(titleDraft || 'quivra-note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunStudioAI = async (actionId: string) => {
    if (!selectedItem || !actionId) return;
    if (selectedItem.aiRestricted || collections.some(c => c.id === selectedItem.collectionId && c.aiExcluded)) {
      pushToast({ tone: 'warning', message: 'This note or its collection is excluded from AI.' });
      return;
    }
    const el = textareaRef.current;
    const range = el && el.selectionEnd > el.selectionStart;
    const start = range ? el.selectionStart : 0;
    const end = range ? el.selectionEnd : contentDraft.length;
    const selectedText = contentDraft.slice(start, end);
    if (!selectedText.trim() || selectedText.length > 6000) {
      pushToast({ tone: 'warning', message: 'Select a passage of up to 6,000 characters for an AI edit.' });
      return;
    }

    const actionDef = STUDIO_AI_ACTIONS.find((a) => a.id === actionId);
    setAiBusy(true);
    const res = await runQuivraAI({
      settings: preferences.ai,
      workspaceId,
      action: 'studio-edit',
      studioAction: actionDef?.label ?? actionId,
      selectionText: selectedText,
      prompt: `${actionDef?.label ?? actionId} for "${titleDraft}"`,
      selectedItemIds: [selectedItem.id],
    });
    setAiBusy(false);
    if (currentIdRef.current !== selectedItem.id) return;

    if (res.ok && res.output) {
      setAiComparison({
        actionLabel: actionDef?.label ?? actionId,
        original: contentDraft,
        start,
        end,
        after: res.output,
      });
    } else {
      pushToast({ tone: 'warning', message: res.error ?? 'QUIVRA AI request failed.' });
    }
  };

  if (!selectedItem) {
    return (
      <div className="atlas-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <FileText size={32} color="var(--accent-primary)" style={{ marginBottom: 8 }} />
        <h3>Thought Studio Ready</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', margin: '6px 0 16px' }}>
          Create a new note or select any item from your Library to begin writing and synthesizing.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            void createItem({
              type: 'note',
              title: 'Untitled Note',
              content: '',
              status: 'active',
            }).then((c) => selectItem(c.id,{openInStudio:true}))
          }
        >
          <Plus size={15} /> Create First Note
        </button>
      </div>
    );
  }

  const allTypes = [...Object.values(BUILTIN_TYPE_META), ...preferences.customTypes.map((c) => resolveTypeMeta(c.id, preferences.customTypes))];

  return (
    <div
      style={
        fullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 55,
              background: 'var(--bg-canvas)',
              padding: 20,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }
          : { display: 'flex', flexDirection: 'column', gap: 14 }
      }
    >
      {/* Top Studio Bar */}
      <div className="atlas-card studio-bar" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div className="studio-document">
          <select
            className="select"
            aria-label="Select item to edit"
            value={selectedItem.id}
            onChange={(e) => selectItem(e.target.value,{openInStudio:true})}
            style={{ maxWidth: 260 }}
          >
            {activeItems.filter((item,i)=>i<100 || item.id===selectedItem.id).map((it) => (
              <option key={it.id} value={it.id}>
                {it.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              void createItem({
                type: 'note',
                title: 'Untitled Note',
                content: '',
                status: 'active',
              }).then((c) => selectItem(c.id,{openInStudio:true}))
            }
          >
            <Plus size={13} /> New
          </button>

          {draftBase?.id === selectedItem.id && (
            <PauseThread key={selectedItem.id} mode={mode} setMode={setMode} textareaRef={textareaRef} />
          )}
          <span role="status" aria-label="Note save status" style={{ fontSize: '0.75rem', color: saveState !== 'saved' ? 'var(--accent-amber)' : 'var(--accent-primary)' }}>
            {saveState === 'saving' ? 'Autosaving…' : saveState === 'failed' ? 'Not saved' : 'Saved'}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className={`pill pill-btn${mode === 'edit' ? ' active' : ''}`}
            onClick={() => setMode('edit')}
          >
            Edit
          </button>
          <button
            type="button"
            className={`pill pill-btn${mode === 'split' ? ' active' : ''}`}
            onClick={() => setMode('split')}
          >
            <Columns size={12} /> Split
          </button>
          <button
            type="button"
            className={`pill pill-btn${mode === 'preview' ? ' active' : ''}`}
            onClick={() => setMode('preview')}
          >
            <Eye size={12} /> Read
          </button>

          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo"
            aria-label="Undo edit"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo"
            aria-label="Redo edit"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void createRevisionSnapshot(selectedItem.id, 'Studio checkpoint')}
          >
            <Save size={13} /> Checkpoint
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const editor = textareaRef.current;
              const selection = editor && contentDraft.slice(editor.selectionStart, editor.selectionEnd);
              shareSnapshot(titleDraft, selection || [contentDraft, urlDraft].filter(Boolean).join('\n'));
            }}
          >
            Share via Relay
          </button>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Revision history"
            aria-expanded={showRevisions}
            onClick={() => setShowRevisions((s) => !s)}
          >
            <History size={13} /> ({itemRevisions.length})
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportSingleMarkdown} title="Export Markdown" aria-label="Export Markdown">
            <Download size={13} /> .md
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? 'Exit distraction-free mode' : 'Full-screen distraction-free writing'}
            title={fullscreen ? 'Exit Full-Screen' : 'Full-Screen Writing'}
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Draft recovery prompt */}
      {recoveryCandidate && (
        <div className="atlas-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderColor: 'var(--accent-amber)' }}>
          <span style={{ fontSize: '0.84rem' }}>Recovered an unsaved local draft for this note.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                pushContentEdit(recoveryCandidate);
                setRecoveryCandidate(null);
              }}
            >
              Restore Draft
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                try {
                  localStorage.removeItem(`${DRAFT_PREFIX}${authUser?.id ?? 'guest'}:${selectedItem.id}`);
                } catch {
                  // ignore
                }
                setRecoveryCandidate(null);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Revisions Drawer */}
      {showRevisions && (
        <div className="atlas-card">
          <div className="section-heading">Local Revision History</div>
          {itemRevisions.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No recorded checkpoints yet. Click "Checkpoint" above to save a snapshot before major edits.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {itemRevisions.map((rev) => (
                <div
                  key={rev.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    fontSize: '0.82rem',
                  }}
                >
                  <div>
                    <strong>{rev.summary}</strong> · <span style={{ color: 'var(--text-muted)' }}>{formatRelativeTime(rev.createdAt)}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setTitleDraft(rev.title);
                      pushContentEdit(rev.content);
                      pushToast({ tone: 'info', message: 'Restored revision into editor.' });
                    }}
                  >
                    Restore Version
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Title & Metadata strip */}
      <div className="atlas-card studio-metadata" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          aria-label="Note title"
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            fontFamily: 'var(--font-display)',
            fontSize: '1.45rem',
            fontWeight: 700,
            color: 'var(--text-primary)',
          }}
        />

        <details className="studio-properties"><summary>Properties &amp; source</summary>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <select
            className="select"
            style={{ width: 'auto', fontSize: '0.78rem', padding: '5px 8px' }}
            value={selectedItem.type}
            onChange={(e) => void updateItem(selectedItem.id, { type: e.target.value as KnowledgeType })}
            aria-label="Knowledge type"
          >
            {allTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            className="select"
            style={{ width: 'auto', fontSize: '0.78rem', padding: '5px 8px' }}
            value={selectedItem.collectionId ?? ''}
            onChange={(e) => void updateItem(selectedItem.id, { collectionId: e.target.value || undefined })}
            aria-label="Collection"
          >
            <option value="">No Collection</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            className="input"
            placeholder="Category…"
            value={categoryDraft}
            onChange={(e) => setCategoryDraft(e.target.value)}
            style={{ width: 140, fontSize: '0.78rem', padding: '5px 8px' }}
            aria-label="Category"
          />

          <input
            type="text"
            className="input"
            placeholder="Source / Citation…"
            value={sourceDraft}
            onChange={(e) => setSourceDraft(e.target.value)}
            style={{ width: 170, fontSize: '0.78rem', padding: '5px 8px' }}
            aria-label="Source"
          />

          <input
            type="url"
            className="input"
            placeholder="External URL…"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            style={{ flex: '1 1 180px', fontSize: '0.78rem', padding: '5px 8px' }}
            aria-label="External URL"
          />
        </div>

        </details>
        {/* Formatting Toolbar + Template picker */}
        {mode !== 'preview' && (
          <div className="studio-format">
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => insertSnippet('**', '**', 'bold')} title="Bold">
              <Bold size={13} />
            </button>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => insertSnippet('*', '*', 'italic')} title="Italic">
              <Italic size={13} />
            </button>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => insertSnippet('\n```ts\n', '\n```\n', '// code')} title="Code block">
              <Code size={13} />
            </button>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => insertSnippet('\n- [ ] ', '', 'Action item')} title="Checklist">
              <CheckSquare size={13} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={() => insertSnippet('\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n')}
              title="Insert Table"
            >
              <Table size={13} />
            </button>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => insertSnippet('\n$$\n', '\n$$\n', 'f(x) = \\sum_{i=1}^n x_i')} title="Math expression">
              <Sigma size={13} />
            </button>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => insertSnippet('[[', ']]', 'Related Note')} title="Internal Wikilink">
              <Link2 size={13} />
            </button>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => fileInputRef.current?.click()} title="Embed Image or File">
              <ImagePlus size={13} />
            </button>
            <input ref={fileInputRef} type="file" multiple hidden onChange={(e) => void handleEmbedFiles(e.target.files)} />

            <select
              className="select"
              style={{ width: 'auto', fontSize: '0.76rem', padding: '4px 8px', marginLeft: 'auto' }}
              value=""
              onChange={(e) => {
                const tpl = templates.find((t) => t.id === e.target.value);
                if (tpl) pushContentEdit(`${contentDraft ? `${contentDraft}\n\n` : ''}${tpl.content}`);
              }}
              aria-label="Insert template"
            >
              <option value="">Insert Template…</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 'auto', fontSize: '0.76rem', padding: '4px 8px' }}
              value=""
              disabled={aiBusy || Boolean(selectedItem.aiRestricted)}
              onChange={(e) => void handleRunStudioAI(e.target.value)}
              aria-label="QUIVRA AI writing assistant"
            >
              <option value="">{aiBusy ? 'QUIVRA AI working…' : '✦ QUIVRA AI Edit…'}</option>
              {STUDIO_AI_ACTIONS.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void createTemplate({
                  name: `${titleDraft} Template`,
                  description: 'Saved custom Thought Studio template',
                  workflow: 'custom',
                  type: selectedItem.type,
                  titlePrefix: '',
                  content: contentDraft,
                  tags: selectedItem.tags,
                  category: categoryDraft || undefined,
                }).then(()=>pushToast({tone:'success',message:'Saved as a template.'}),
                  ()=>pushToast({tone:'error',message:'Could not save the template.'}));
              }}
            >
              Save as Template
            </button>
          </div>
        )}
      </div>

      {/* AI Before & After Comparison Panel */}
      {aiComparison && (
        <div className="atlas-card" style={{ borderColor: 'var(--accent-primary)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 650, fontSize: '0.9rem', color: 'var(--accent-primary)' }}>
              <Sparkles size={15} /> Before & After — {aiComparison.actionLabel}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={contentDraft !== aiComparison.original || saveState !== 'saved'}
                onClick={async () => {
                  await createRevisionSnapshot(selectedItem.id, `Pre-AI (${aiComparison.actionLabel})`);
                  if (draftRef.current !== aiComparison.original || currentIdRef.current !== selectedItem.id) return;
                  pushContentEdit(contentDraft.slice(0, aiComparison.start) + aiComparison.after + contentDraft.slice(aiComparison.end));
                  setAiComparison(null);
                }}
              >
                {aiComparison.start || aiComparison.end < aiComparison.original.length ? 'Replace Selection' : 'Replace Content'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  pushContentEdit(`${contentDraft}\n\n${aiComparison.after}`);
                  setAiComparison(null);
                }}
              >
                Insert Below
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void safeCopyToClipboard(aiComparison.after).then(({ok}) => pushToast(
                  ok ? {tone: 'info', message: 'Copied AI suggestion.'} : {tone: 'warning', message: 'Select the suggestion and copy it manually.'}
                ))}
              >
                Copy
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAiComparison(null)}>
                Discard
              </button>
            </div>
          </div>

          {contentDraft !== aiComparison.original && <p role="status">The note has changed. Run the edit again before replacing text.</p>}
          <div className="split-2">
            <div style={{ padding: 10, borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)', fontSize: '0.82rem', maxHeight: 220, overflowY: 'auto', whiteSpace: 'pre-wrap' }}>
              <div className="section-heading">Before</div>
              {aiComparison.original.slice(aiComparison.start, aiComparison.end)}
            </div>
            <div style={{ padding: 10, borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)', border: '1px solid color-mix(in srgb, var(--accent-primary) 35%, transparent)', fontSize: '0.82rem', maxHeight: 220, overflowY: 'auto', whiteSpace: 'pre-wrap' }}>
              <div className="section-heading" style={{ color: 'var(--accent-primary)' }}>After (Groq Draft)</div>
              {aiComparison.after}
            </div>
          </div>
        </div>
      )}

      {/^#{1,6}\s+\S/m.test(contentDraft) && <details className="paper-outline">
        <summary>Outline</summary>
        {Array.from(contentDraft.matchAll(/^(#{1,6})[ \t]+(.+)$/gm), match => {
          const start = match.index ?? 0;
          return <button key={start} type="button" style={{paddingInlineStart:match[1].length*12}} onClick={()=>{
            if (mode==='preview') setMode('edit');
            requestAnimationFrame(()=>{
              const el=textareaRef.current;
              if (!el) return;
              el.setSelectionRange(start,start+match[0].length);
              el.focus();
              el.scrollIntoView({block:'center'});
            });
          }}>{match[2]}</button>;
        })}
      </details>}
      {/* Editor & Preview Panes */}
      <div
        className={mode === 'split' ? 'split-2' : undefined}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleEmbedFiles(e.dataTransfer.files);
        }}
      >
        {mode !== 'preview' && (
          <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', minHeight: 420 }}>
            <textarea
              ref={textareaRef}
              className="textarea"
              value={contentDraft}
              onChange={(e) => pushContentEdit(e.target.value)}
              aria-label="Markdown editor"
              placeholder="Write in Markdown… Use [[Note Title]] for internal links, $math$ for KaTeX, or drop images directly."
              style={{
                flex: 1,
                minHeight: 380,
                background: 'var(--bg-canvas)',
                fontFamily: selectedItem.type === 'snippet' ? 'var(--font-mono)' : 'var(--font-sans)',
                border: '1px solid var(--border-subtle)',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              <span>
                {metrics.words} words · {metrics.chars} chars · ~{metrics.minutes} min read
              </span>
              <span>Drop images/files to attach</span>
            </div>
          </div>
        )}

        {mode !== 'edit' && (
          <div className="atlas-card" style={{ minHeight: 420, overflowY: 'auto' }}>
            <div className="section-heading">Reading view</div>
            {contentDraft.trim() ? (
              <MarkdownView content={contentDraft} />
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                Preview renders headings, GFM tables, checklists, syntax-highlighted code, KaTeX math, and internal wikilinks.
              </p>
            )}

            {itemAttachments.length > 0 && (
              <div style={{ marginTop: 18, borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                <div className="section-heading">Attachments ({itemAttachments.length})</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {itemAttachments.map(att=> /^data:[^,]*;base64,/i.test(att.dataUrl)
                    ? <a key={att.id} className="pill pill-btn" href={att.dataUrl} download={att.name}>{att.name}</a>
                    : <button key={att.id} className="btn btn-sm" disabled={!att.storagePath}
                        onClick={async()=>{
                          const url=att.storagePath && await createVaultSignedUrl(att.storagePath);
                          if(url) window.open(url,'_blank','noopener,noreferrer');
                          else pushToast({tone:'error',message:'Could not open this private file. Check your connection.'});
                        }}>{att.name}{!att.storagePath?' · Unavailable':''}</button>)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Backlinks Footer Panel */}
      <div className="atlas-card">
        <div className="section-heading">Backlinks & Referenced Knowledge ({backlinks.length})</div>
        {backlinks.length === 0 ? (
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            No incoming references yet. Link from other notes using <code style={{ fontFamily: 'var(--font-mono)' }}>[[{titleDraft}]]</code> or the Inspector.
          </p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {backlinks.map((bl) => (
              <button
                key={bl.id}
                type="button"
                className="pill pill-btn"
                onClick={() => selectItem(bl.id,{openInStudio:true})}
              >
                <Link2 size={12} /> {bl.title}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
