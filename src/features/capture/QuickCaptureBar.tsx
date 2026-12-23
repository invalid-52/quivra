import { useMemo, useRef, useState } from 'react';
import { PenLine, ArrowRight, Check, Clipboard, FileUp, Plus, Sparkles, X } from 'lucide-react';
import type { AttachmentRecord, KnowledgeType } from '../../types/quivra';
import { useWorkspace } from '../../app/WorkspaceContext';
import { BUILTIN_TYPE_META, resolveTypeMeta } from '../../utils/defaults';
import { parseQuickCaptureInput } from './captureParser';
import { formatBytes, validateAttachmentFile } from '../../utils/security';

interface QuickCaptureBarProps {
  compact?: boolean;
  defaultStatus?: 'inbox' | 'active';
  defaultCollectionId?: string;
  onCaptured?: (itemId: string) => void;
}

export function QuickCaptureBar({
  compact = false,
  defaultStatus = 'inbox',
  defaultCollectionId,
  onCaptured,
}: QuickCaptureBarProps) {
  const { collections, preferences, createItem, addAttachment, pushToast, selectItem } = useWorkspace();

  const [selectedType, setSelectedType] = useState<KnowledgeType>('note');
  const [userLockedType, setUserLockedType] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [collectionId, setCollectionId] = useState(defaultCollectionId ?? '');
  const [statusChoice, setStatusChoice] = useState<'inbox' | 'active'>(defaultStatus);
  const [stagedAttachments, setStagedAttachments] = useState<AttachmentRecord[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allTypes = useMemo(() => {
    const builtins = Object.values(BUILTIN_TYPE_META);
    const customs = preferences.customTypes.map((c) => resolveTypeMeta(c.id, preferences.customTypes));
    return [...builtins, ...customs];
  }, [preferences.customTypes]);

  const parsed = useMemo(
    () => parseQuickCaptureInput(content, tagsInput, urlInput),
    [content, tagsInput, urlInput],
  );

  const effectiveType: KnowledgeType = parsed.slashType ?? (userLockedType ? selectedType : parsed.suggestedType ?? selectedType);
  const effectiveMeta = resolveTypeMeta(effectiveType, preferences.customTypes);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const check = validateAttachmentFile(file);
      if (!check.ok) {
        pushToast({ tone: 'warning', message: check.error });
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const rec = await addAttachment({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl,
      });
      setStagedAttachments((prev) => [...prev, rec]);
      if (!userLockedType && !parsed.slashType) {
        setSelectedType('document');
      }
      pushToast({ tone: 'success', message: `Attached "${file.name}" (${formatBytes(file.size)}).` });
    }
  };

  const handlePasteClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        pushToast({ tone: 'warning', message: 'Clipboard read is unavailable in this browser context. Paste with Ctrl/Cmd+V.' });
        return;
      }
      const text = await navigator.clipboard.readText();
      if (text) {
        setContent((prev) => (prev ? `${prev}\n${text}` : text));
      }
    } catch {
      pushToast({ tone: 'warning', message: 'Clipboard permission denied. Use Ctrl/Cmd+V inside the editor.' });
    }
  };

  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  const handleSubmit = async (openInStudio = false) => {
    if(saving)return;
    if (!content.trim() && stagedAttachments.length === 0 && !urlInput.trim()) return;

    let resolvedColId = collectionId || undefined;
    if (!resolvedColId && parsed.collectionHint) {
      const colMatch = collections.find((c) => c.name.toLowerCase().includes(parsed.collectionHint!.toLowerCase()));
      if (colMatch) resolvedColId = colMatch.id;
    }

    const attachmentNote =
      stagedAttachments.length > 0 && !parsed.content
        ? `Attached ${stagedAttachments.map((a) => a.name).join(', ')}`
        : parsed.content;

    setSaving(true);
    const created = await createItem({
      type: effectiveType,
      title: title.trim() || parsed.title,
      content: attachmentNote,
      url: parsed.url,
      tags: parsed.tags,
      collectionId: resolvedColId,
      status: statusChoice,
      reviewDate: parsed.dateHint,
      checklist: parsed.checklist,
      attachmentIds: stagedAttachments.map((a) => a.id),
    }).catch(()=>null).finally(()=>setSaving(false));
    if(!created)return;
    setSaved(true);

    setTitle('');
    setContent('');
    setUrlInput('');
    setTagsInput('');
    setStagedAttachments([]);
    setUserLockedType(false);
    pushToast({ tone: 'success', message: `Captured ${effectiveMeta.label}: "${created.title}"` });
    onCaptured?.(created.id);
    if (openInStudio) {
      selectItem(created.id, { openInStudio: true });
    }
  };

  if(compact)return <section className="paper-capture" aria-label="Universal Capture Composer" data-saved={saved}>
    <PenLine size={20} aria-hidden="true"/>
    <textarea aria-label="Capture content" value={content} readOnly={saving} rows={1}
      placeholder="Catch a thought…"
      onChange={e=>{setContent(e.target.value);setSaved(false)}}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void handleSubmit(false)}}}/>
    <button type="button" className="btn btn-primary" disabled={saving||!content.trim()} onClick={()=>void handleSubmit(false)}>
      {saved?<><Check size={16}/>Saved</>:<>{saving?'Saving…':'Save'}<ArrowRight size={16}/></>}
    </button>
  </section>;

  return (
    <section
      className="atlas-card"
      aria-label="Universal Capture Composer"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void handleFiles(e.dataTransfer.files);
      }}
      style={{
        borderColor: dragOver ? 'var(--accent-primary)' : undefined,
        borderTop: `3px solid ${effectiveMeta.color}`,
      }}
    >
      {/* Type pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {(compact ? allTypes.slice(0, 6) : allTypes).map((t) => {
          const active = effectiveType === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`pill pill-btn${active ? ' active' : ''}`}
              style={
                active
                  ? { background: t.dim, borderColor: t.border, color: t.color }
                  : undefined
              }
              onClick={() => {
                setSelectedType(t.id);
                setUserLockedType(true);
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Auto-suggestion banner */}
      {parsed.suggestedType && parsed.suggestedType !== selectedType && !parsed.slashType && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 10px',
            marginBottom: 8,
            borderRadius: 'var(--radius-sm)',
            background: 'color-mix(in srgb, var(--accent-secondary) 12%, transparent)',
            fontSize: '0.78rem',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={13} color="var(--accent-secondary)" />
            {parsed.suggestionReason} — capturing as <strong>{effectiveMeta.label}</strong>
          </span>
          {userLockedType ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setUserLockedType(false)}>
              Use suggestion
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setUserLockedType(true)}
            >
              Keep as {resolveTypeMeta(selectedType, preferences.customTypes).label}
            </button>
          )}
        </div>
      )}

      {!compact && (
        <input
          type="text"
          className="input"
          placeholder="Optional title (auto-derived if blank)…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Capture title"
          style={{ marginBottom: 8 }}
        />
      )}

      <textarea
        className="textarea"
        rows={compact ? 3 : 5}
        placeholder={`${effectiveMeta.placeholder} (Tip: /idea /task /snippet, #tag, @collection, !YYYY-MM-DD)`}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            void handleSubmit(false);
          }
        }}
        aria-label="Capture content"
        style={{
          fontFamily: effectiveType === 'snippet' ? 'var(--font-mono)' : undefined,
        }}
      />

      {(effectiveType === 'link' || urlInput) && (
        <input
          type="url"
          className="input"
          placeholder="https://…"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          aria-label="Capture URL"
          style={{ marginTop: 8 }}
        />
      )}

      {stagedAttachments.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {stagedAttachments.map((att) => (
            <span key={att.id} className="pill">
              {att.name} ({formatBytes(att.size)})
              <button
                type="button"
                aria-label={`Remove ${att.name}`}
                onClick={() => setStagedAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          marginTop: 10,
        }}
      >
        <input
          type="text"
          className="input"
          placeholder="Tags (comma-separated)…"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          aria-label="Capture tags"
          style={{ flex: '1 1 160px' }}
        />

        {!compact && (
          <>
            <select
              className="select"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              aria-label="Target collection"
              style={{ flex: '0 1 180px' }}
            >
              <option value="">No Collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              value={statusChoice}
              onChange={(e) => setStatusChoice(e.target.value as 'inbox' | 'active')}
              aria-label="Destination status"
              style={{ flex: '0 1 120px' }}
            >
              <option value="inbox">Inbox</option>
              <option value="active">Library</option>
            </select>
          </>
        )}

        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => void handleFiles(e.target.files)}
        />

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void handlePasteClipboard()}
          title="Paste from clipboard"
        >
          <Clipboard size={14} />
          <span className="desktop-only">Clipboard</span>
        </button>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => fileInputRef.current?.click()}
          title="Attach image or document"
        >
          <FileUp size={14} />
          <span className="desktop-only">Attach</span>
        </button>

        {!compact && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={!content.trim() && stagedAttachments.length === 0}
            onClick={() => void handleSubmit(true)}
          >
            Capture & Edit
          </button>
        )}

        <button
          type="button"
          className="btn btn-primary"
          disabled={saving || (!content.trim() && stagedAttachments.length === 0 && !urlInput.trim())}
          onClick={() => void handleSubmit(false)}
        >
          <Plus size={15} />
          Capture
          <span className="kbd-hint" style={{ background: 'rgba(0,0,0,0.2)', color: 'inherit', borderColor: 'transparent' }}>
            ⌘↵
          </span>
        </button>
      </div>
    </section>
  );
}
