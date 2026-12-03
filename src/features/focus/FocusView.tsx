import { useEffect, useMemo, useState } from 'react';
import { Crosshair, Pause, Play, RotateCcw } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { MarkdownView } from '../../components/MarkdownView';

export function FocusView() {
  const { items, capsules, preferences, selectedItemId, selectItem, updateItem } = useWorkspace();

  const activeItems = useMemo(() => items.filter((i) => i.status !== 'trashed'), [items]);
  const activeCapsule = capsules.find((c) => c.id === preferences.activeCapsuleId) ?? null;

  const focusedItem = useMemo(
    () => activeItems.find((i) => i.id === selectedItemId) ?? activeItems[0] ?? null,
    [activeItems, selectedItemId],
  );

  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="atlas-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Crosshair size={18} color="var(--accent-primary)" />
          <strong>Focus Environment</strong>
          {activeCapsule && <span className="pill" style={{ color: activeCapsule.color }}>Capsule: {activeCapsule.name}</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '1.05rem', fontWeight: 600 }}>
            {mins}:{secs}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setRunning((r) => !r)}>
            {running ? <Pause size={13} /> : <Play size={13} />} {running ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => {
              setRunning(false);
              setSecondsLeft(25 * 60);
            }}
            aria-label="Reset focus timer"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {activeCapsule && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {activeCapsule.itemIds.map((id) => {
            const it = activeItems.find((i) => i.id === id);
            if (!it) return null;
            return (
              <button
                key={id}
                type="button"
                className={`pill pill-btn${focusedItem?.id === id ? ' active' : ''}`}
                onClick={() => selectItem(id)}
              >
                {it.title}
              </button>
            );
          })}
        </div>
      )}

      {!focusedItem ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
          Select or capture a note to enter calm single-item Focus mode.
        </div>
      ) : (
        <div className="atlas-card" style={{ padding: 26 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <h2 style={{ fontSize: '1.45rem', fontWeight: 700 }}>{focusedItem.title}</h2>
            <button type="button" className="btn btn-sm" onClick={() => selectItem(focusedItem.id, { openInStudio: true })}>
              Edit in Studio
            </button>
          </div>

          {focusedItem.checklist && focusedItem.checklist.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
              {focusedItem.checklist.map((chk) => (
                <label key={chk.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={chk.done}
                    onChange={() => {
                      const nextList = focusedItem.checklist!.map((c) => (c.id === chk.id ? { ...c, done: !c.done } : c));
                      void updateItem(focusedItem.id, { checklist: nextList });
                    }}
                  />
                  <span style={{ textDecoration: chk.done ? 'line-through' : undefined, color: chk.done ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                    {chk.text}
                  </span>
                </label>
              ))}
            </div>
          )}

          <MarkdownView content={focusedItem.content} />
        </div>
      )}
    </div>
  );
}
