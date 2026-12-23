import { shareSnapshot } from '../features/relay/relay';
import React, { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FolderOpen,
  Pin,
  Trash2,
  AlertTriangle,
  Crosshair,
  Send,
} from 'lucide-react';
import type { KnowledgeItem } from '../types/quivra';
import { useWorkspace } from '../app/WorkspaceContext';
import { resolveTypeMeta } from '../utils/defaults';
import { formatRelativeTime } from '../utils/dates';
import { safeCopyToClipboard } from '../utils/security';

interface KnowledgeCardProps {
  item: KnowledgeItem;
  compact?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  onTagClick?: (tag: string) => void;
}

export function KnowledgeCard({
  item,
  compact = false,
  selectable = false,
  selected = false,
  onToggleSelect,
  onTagClick,
}: KnowledgeCardProps) {
  const {
    collections,
    preferences,
    selectedItemId,
    selectItem,
    updateItem,
    trashItem,
    pushToast,
    setDestination,
  } = useWorkspace();
  const [copied, setCopied] = useState(false);

  const meta = resolveTypeMeta(item.type, preferences.customTypes);
  const collection = item.collectionId ? collections.find((c) => c.id === item.collectionId) : undefined;
  const isSelected = selectedItemId === item.id;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const payload = item.url ? `${item.title}\n${item.content}\n${item.url}` : `${item.title}\n${item.content}`;
    const res = await safeCopyToClipboard(payload);
    if (res.ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } else {
      pushToast({ tone: 'error', message: res.error ?? 'Copy failed.' });
    }
  };

  const handlePin = (e: React.MouseEvent) => {
    e.stopPropagation();
    void updateItem(item.id, { pinned: !item.pinned });
  };

  const handleTrash = (e: React.MouseEvent) => {
    e.stopPropagation();
    void trashItem(item.id);
  };

  const handleOpenStudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    selectItem(item.id, { openInStudio: true });
  };

  const handleFocus = (e: React.MouseEvent) => {
    e.stopPropagation();
    selectItem(item.id);
    setDestination('focus');
  };

  const previewText = item.content.replace(/```[\s\S]*?```/g, '[code block]').trim();
  const displayBody = compact ? previewText.slice(0, 120) : previewText.slice(0, 320);

  return (
    <article
      className="atlas-card interactive"
      onClick={() => selectItem(item.id)}
      style={{
        cursor: 'pointer',
        borderColor: isSelected ? meta.color : undefined,
        borderTop: `3px solid ${meta.color}`,
        padding: compact ? '12px' : undefined,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {selectable && (
            <input
              type="checkbox"
              checked={selected}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleSelect?.(item.id)}
              aria-label={`Select ${item.title}`}
            />
          )}
          <span
            className="pill"
            style={{
              background: meta.dim,
              borderColor: meta.border,
              color: meta.color,
              fontSize: '0.7rem',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: meta.shape === 'square' ? 1 : meta.shape === 'diamond' ? 1 : '50%',
                transform: meta.shape === 'diamond' ? 'rotate(45deg)' : undefined,
                background: meta.color,
                display: 'inline-block',
              }}
            />
            {meta.label}
          </span>
          {item.status === 'inbox' && (
            <span className="pill" style={{ fontSize: '0.68rem', color: 'var(--accent-amber)' }}>
              Inbox
            </span>
          )}
        </div>

        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {formatRelativeTime(item.updatedAt)}
        </span>
      </div>

      <h3
        style={{
          fontSize: compact ? '0.93rem' : '1rem',
          fontWeight: 650,
          color: 'var(--text-primary)',
          marginBottom: 6,
          lineHeight: 1.35,
        }}
      >
        {item.title}
      </h3>

      {displayBody && (
        <p
          style={{
            fontSize: '0.84rem',
            color: 'var(--text-secondary)',
            fontFamily: item.type === 'snippet' ? 'var(--font-mono)' : undefined,
            background: item.type === 'snippet' ? 'var(--bg-subtle)' : undefined,
            padding: item.type === 'snippet' ? '8px 10px' : undefined,
            borderRadius: item.type === 'snippet' ? 'var(--radius-sm)' : undefined,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            marginBottom: 10,
          }}
        >
          {displayBody}
          {previewText.length > displayBody.length ? '…' : ''}
        </p>
      )}

      {item.checklist && item.checklist.length > 0 && (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 8 }}>
          Checklist: {item.checklist.filter((c) => c.done).length}/{item.checklist.length} completed
        </div>
      )}

      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.78rem',
            color: 'var(--accent-primary)',
            textDecoration: 'none',
            marginBottom: 8,
            maxWidth: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          <ExternalLink size={12} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.url}</span>
        </a>
      )}

      {item.unsafeUrlNotice && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.74rem', color: 'var(--accent-amber)', marginBottom: 8 }}>
          <AlertTriangle size={12} />
          <span>{item.unsafeUrlNotice}</span>
        </div>
      )}

      {(collection || item.tags.length > 0) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
          {collection && (
            <span className="pill" style={{ borderColor: collection.color, color: collection.color, fontSize: '0.7rem' }}>
              <FolderOpen size={11} />
              {collection.name}
            </span>
          )}
          {item.tags.slice(0, 5).map((tag) => (
            <button
              key={tag}
              type="button"
              className="pill pill-btn"
              style={{ fontSize: '0.7rem' }}
              onClick={(e) => {
                e.stopPropagation();
                onTagClick?.(tag);
              }}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: 8,
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          <span style={{ textTransform: 'capitalize' }}>{item.priority}</span>
          {item.reviewDate && <span>· Review {item.reviewDate}</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={handleOpenStudio}
            aria-label="Edit in Thought Studio"
            title="Edit in Thought Studio"
          >
            <Edit3 size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={handleFocus}
            aria-label="Open in Focus Mode"
            title="Focus Mode"
          >
            <Crosshair size={13} />
          </button>
          <button type="button" className="icon-btn" title="Share via Relay" aria-label="Share via Relay"
            onClick={e => {
              e.stopPropagation();
              shareSnapshot(item.title, [item.content, item.url].filter(Boolean).join('\n'));
            }}
          >
            <Send size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28, color: copied ? 'var(--accent-primary)' : undefined }}
            onClick={handleCopy}
            aria-label={copied ? 'Copied' : 'Copy item'}
            title="Copy"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{
              width: 28,
              height: 28,
              color: item.pinned ? 'var(--accent-amber)' : undefined,
              borderColor: item.pinned ? 'var(--accent-amber)' : undefined,
            }}
            onClick={handlePin}
            aria-label={item.pinned ? 'Unpin' : 'Pin'}
            title={item.pinned ? 'Unpin' : 'Pin'}
          >
            <Pin size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={handleTrash}
            aria-label="Move to Trash"
            title="Move to Trash"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </article>
  );
}
