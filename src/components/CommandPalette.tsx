import {shareSnapshot} from '../features/relay/relay';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Command, CornerDownLeft, Search, Sparkles, X } from 'lucide-react';
import { useWorkspace } from '../app/WorkspaceContext';
import { searchKnowledgeItems } from '../features/search/searchEngine';
import type { DestinationId } from '../types/quivra';
import { resolveTypeMeta } from '../utils/defaults';

interface QuickCommand {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

export function CommandPalette() {
  const {
    items,
    collections,
    savedSearches,
    preferences,
    commandPaletteOpen,
    setCommandPaletteOpen,
    selectItem,
    selectedItemId,
    setDestination,
    updatePreferences,
    saveSearchQuery,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      setActiveIndex(0);
      const previous = document.activeElement;
      inputRef.current?.focus();
      return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
    }
  }, [commandPaletteOpen]);

  const commands: QuickCommand[] = useMemo(() => {
    const dests: { id: DestinationId; label: string }[] = [
      { id: 'today', label: 'Go to Today Dashboard' },
      { id: 'capture', label: 'Go to Universal Capture' },
      { id: 'inbox', label: 'Go to Inbox Triage' },
      { id: 'library', label: 'Go to Knowledge Library' },
      { id: 'collections', label: 'Go to Collections & Capsules' },
      { id: 'studio', label: 'Go to Thought Studio Editor' },
      { id: 'atlas', label: 'Go to Cognitive Atlas Graph' },
      { id: 'lens', label: 'Open Cognitive Lens (QUIVRA AI)' },
      { id: 'chronicle', label: 'Go to Chronicle Timeline' },
      { id: 'incubator', label: 'Go to Idea Incubator' },
      { id: 'recall', label: 'Go to Recall Flashcards' },
      { id: 'focus', label: 'Enter Focus Mode' },
      { id: 'identity', label: 'Open Identity Studio' },
      { id: 'sync', label: 'Open Sync Center & Private Vault' },
      { id: 'account', label: 'Open Account & Cloud Auth' },
      { id: 'settings', label: 'Open Settings & Backups' },
    ];
    const selected=items.find(item=>item.id===selectedItemId);
    const shareCommand:QuickCommand[] = selected?[{id:"relay_share",label:"Share selected knowledge via Relay",hint:"Preview snapshot",run:()=>{setCommandPaletteOpen(false);shareSnapshot(selected.title,[selected.content,selected.url].filter(Boolean).join("\n"));}}]:[];
    return dests.map((d) => ({
      id: `cmd_${d.id}`,
      label: d.label,
      hint: 'Navigate',
      run: () => {
        setDestination(d.id);
        setCommandPaletteOpen(false);
      },
    })).concat([["create","Create Relay"],["retrieve","Retrieve Relay"],["manage","Manage my Relays"]].map(([id,label])=>({id:"relay_"+id,label,hint:"Relay",run:()=>location.assign("/relay?"+id)}))).concat(shareCommand);
  }, [setCommandPaletteOpen, setDestination,items,selectedItemId]);

  const results = useMemo(() => {
    if (!query.trim()) {
      return searchKnowledgeItems(items, collections, '', { limit: 8 });
    }
    return searchKnowledgeItems(items, collections, query, { limit: 15 });
  }, [items, collections, query]);

  const matchingCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 5);
    return commands.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 5);
  }, [commands, query]);

  const totalOptions = results.length + matchingCommands.length;

  const commitQueryHistory = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    const next = [clean, ...preferences.recentSearches.filter((s) => s !== clean)].slice(0, 8);
    void updatePreferences({ recentSearches: next });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') {
      const controls = e.currentTarget.querySelectorAll<HTMLElement>('input,button:not(:disabled)');
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && first === document.activeElement) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && last === document.activeElement) { e.preventDefault(); first?.focus(); }
    }
    if (e.key === 'Escape') {
      setCommandPaletteOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (totalOptions > 0 ? (prev + 1) % totalOptions : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (totalOptions > 0 ? (prev - 1 + totalOptions) % totalOptions : 0));
    } else if (e.key === 'Enter' && totalOptions > 0) {
      e.preventDefault();
      if (activeIndex < results.length) {
        const chosen = results[activeIndex];
        commitQueryHistory(query);
        selectItem(chosen.item.id, { openInStudio: true });
        setCommandPaletteOpen(false);
      } else {
        const cmd = matchingCommands[activeIndex - results.length];
        cmd?.run();
      }
    }
  };

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Universal Search and Command Palette"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={18} color="var(--accent-primary)" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search knowledge or type command… (try type:note tag:research is:pinned after:2026-01-01)"
            aria-label="Command palette search"
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '0.94rem',
              color: 'var(--text-primary)',
            }}
          />
          {query.trim() && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void saveSearchQuery(query.trim(), query.trim())}
              title="Save this search query"
            >
              <Bookmark size={13} /> Save
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={() => setCommandPaletteOpen(false)}
            aria-label="Close search palette"
          >
            <X size={14} />
          </button>
        </div>

        {/* Query syntax chips + saved/recent */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: '8px 16px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-subtle)',
            fontSize: '0.73rem',
          }}
        >
          {['type:note', 'type:idea', 'is:pinned', 'is:inbox', 'tag:'].map((chip) => (
            <button
              key={chip}
              type="button"
              className="pill pill-btn"
              onClick={() => setQuery((prev) => `${prev ? `${prev} ` : ''}${chip}`)}
            >
              {chip}
            </button>
          ))}
          {savedSearches.slice(0, 3).map((s) => (
            <button
              key={s.id}
              type="button"
              className="pill pill-btn"
              style={{ borderColor: 'var(--accent-secondary)', color: 'var(--accent-secondary)' }}
              onClick={() => setQuery(s.query)}
            >
              <Bookmark size={10} /> {s.name}
            </button>
          ))}
          {!query &&
            preferences.recentSearches.slice(0, 3).map((rs) => (
              <button key={rs} type="button" className="pill pill-btn" onClick={() => setQuery(rs)}>
                Recent: {rs}
              </button>
            ))}
        </div>

        {/* Results */}
        <div style={{ maxHeight: '56vh', overflowY: 'auto', padding: 10 }}>
          {results.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div className="section-heading" style={{ paddingLeft: 8 }}>
                Knowledge Matches ({results.length})
              </div>
              {results.map((hit, idx) => {
                const meta = resolveTypeMeta(hit.item.type, preferences.customTypes);
                const active = idx === activeIndex;
                return (
                  <button
                    key={hit.item.id}
                    type="button"
                    onClick={() => {
                      commitQueryHistory(query);
                      selectItem(hit.item.id, { openInStudio: true });
                      setCommandPaletteOpen(false);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '9px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: 'none',
                      textAlign: 'left',
                      cursor: 'pointer',
                      background: active ? 'var(--bg-elevated)' : 'transparent',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <span className="pill" style={{ color: meta.color, fontSize: '0.68rem' }}>
                          {meta.label}
                        </span>
                        <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                          {hit.item.title}
                        </strong>
                      </div>
                      <p
                        style={{
                          fontSize: '0.76rem',
                          color: 'var(--text-muted)',
                          marginTop: 2,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {hit.excerpt}
                      </p>
                    </div>
                    <CornerDownLeft size={13} color="var(--text-muted)" />
                  </button>
                );
              })}
            </div>
          )}

          {matchingCommands.length > 0 && (
            <div>
              <div className="section-heading" style={{ paddingLeft: 8 }}>
                Workspace Commands
              </div>
              {matchingCommands.map((cmd, idx) => {
                const overallIdx = results.length + idx;
                const active = overallIdx === activeIndex;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    onClick={cmd.run}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: 'none',
                      textAlign: 'left',
                      cursor: 'pointer',
                      background: active ? 'var(--bg-elevated)' : 'transparent',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem' }}>
                      <Command size={14} color="var(--accent-secondary)" />
                      {cmd.label}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{cmd.hint}</span>
                  </button>
                );
              })}
            </div>
          )}

          {results.length === 0 && matchingCommands.length === 0 && (
            <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--text-muted)' }}>
              <Sparkles size={22} style={{ marginBottom: 6, opacity: 0.7 }} />
              <p>No matching knowledge or commands for "{query}".</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
