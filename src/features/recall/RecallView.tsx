import React, { useMemo, useState } from 'react';
import { Brain, CheckCircle2, Plus, RotateCw, Sparkles, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import type { ReviewLog } from '../../types/quivra';
import { formatRelativeTime } from '../../utils/dates';
import { runQuivraAI } from '../../intelligence/quivraIntelligence';

export function RecallView() {
  const { items, flashcards, reviewLogs, preferences, workspaceId, createFlashcard, reviewFlashcard, deleteFlashcard, pushToast } = useWorkspace();

  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [deck, setDeck] = useState('General Recall');
  const [linkedItemId, setLinkedItemId] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [customDays, setCustomDays] = useState('');
  const [aiStudyBusy, setAiStudyBusy] = useState(false);
  const [aiStudySet, setAiStudySet] = useState<string | null>(null);

  const now = Date.now();
  const dueCards = useMemo(() => flashcards.filter((f) => f.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt), [flashcards, now]);
  const currentCard = dueCards[0] ?? null;

  const activeItems = useMemo(() => items.filter((i) => i.status !== 'trashed').slice(0, 60), [items]);

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    await createFlashcard({
      front,
      back,
      deck,
      itemId: linkedItemId || undefined,
    });
    setFront('');
    setBack('');
    pushToast({ tone: 'success', message: 'Flashcard added to Recall queue.' });
  };

  const handleDraftFromItem = (itemId: string) => {
    setLinkedItemId(itemId);
    const it = items.find((i) => i.id === itemId);
    if (!it) return;
    setFront(`Key concept from "${it.title}"?`);
    setBack(it.content.slice(0, 260));
  };

  const handleRate = async (rating: ReviewLog['rating']) => {
    if (!currentCard) return;
    const override = customDays.trim() ? Number(customDays) : undefined;
    await reviewFlashcard(currentCard.id, rating, Number.isFinite(override) ? override : undefined);
    setRevealed(false);
    setCustomDays('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Brain size={19} color="var(--accent-primary)" />
            Recall Engine
          </h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Transparent spaced-review flashcards and active recall without manipulative streaks.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <span className="pill">{dueCards.length} due now</span>
          <span className="pill">{flashcards.length} total cards</span>
          <span className="pill">{reviewLogs.length} completed reviews</span>
        </div>
      </div>

      {/* Active Review Session */}
      {flashcards.length === 0 ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <img src="/assets/illustrations/recall-empty.svg" alt="" style={{ width: 210, margin: '0 auto 12px', display: 'block' }} />
          <h3>No Revision Cards Yet</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginTop: 4 }}>
            Convert any note into a flashcard or Q&A pair below to schedule calm, spaced review.
          </p>
        </div>
      ) : currentCard ? (
        <div className="atlas-card" style={{ borderTop: '3px solid var(--accent-primary)', padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span className="pill" style={{ color: 'var(--accent-primary)' }}>{currentCard.deck}</span>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              Interval: {currentCard.intervalDays}d · Ease: {currentCard.ease.toFixed(2)} · Reps: {currentCard.repetitions}
            </span>
          </div>

          <h3 style={{ fontSize: '1.15rem', marginBottom: 14 }}>{currentCard.front}</h3>

          {!revealed ? (
            <button type="button" className="btn btn-primary" onClick={() => setRevealed(true)}>
              <RotateCw size={14} /> Reveal Answer
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {currentCard.back}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleRate('again')}>
                  Again (1d)
                </button>
                <button type="button" className="btn btn-sm" onClick={() => void handleRate('hard')}>
                  Hard (~{Math.max(1, Math.round(currentCard.intervalDays * 1.2))}d)
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleRate('good')}>
                  Good (~{currentCard.repetitions === 0 ? 1 : currentCard.repetitions === 1 ? 3 : Math.round(currentCard.intervalDays * currentCard.ease)}d)
                </button>
                <button type="button" className="btn btn-sm" onClick={() => void handleRate('easy')}>
                  Easy (~{Math.max(2, Math.round((currentCard.repetitions === 0 ? 2 : currentCard.intervalDays * currentCard.ease) * 1.3))}d)
                </button>
                <input
                  type="number"
                  min={0}
                  max={365}
                  className="input"
                  placeholder="Custom days…"
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  style={{ width: 120, fontSize: '0.78rem', padding: '5px 8px' }}
                  aria-label="Custom next review interval in days"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="atlas-card" style={{ display: 'flex', alignItems: 'center', gap: 12, borderLeft: '3px solid var(--accent-primary)' }}>
          <CheckCircle2 size={22} color="var(--accent-primary)" />
          <div>
            <strong>All scheduled reviews complete</strong>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {flashcards.length} cards scheduled across upcoming days.
            </p>
          </div>
        </div>
      )}

      {/* Create Flashcard */}
      <form onSubmit={handleCreateCard} className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <strong>Create Flashcard / Q&A Pair</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <select
              className="select"
              style={{ width: 'auto', fontSize: '0.8rem' }}
              value={linkedItemId}
              onChange={(e) => handleDraftFromItem(e.target.value)}
              aria-label="Draft card from knowledge item"
            >
              <option value="">Draft from knowledge item…</option>
              {activeItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!linkedItemId || aiStudyBusy}
              onClick={async () => {
                const chosen = items.find((i) => i.id === linkedItemId);
                if (!chosen) return;
                setAiStudyBusy(true);
                const res = await runQuivraAI({
                  settings: preferences.ai,
                  workspaceId,
                  action: 'recall-draft',
                  prompt: `Generate 2 Q&A flashcards and 1 multiple-choice check from "${chosen.title}".`,
                  selectedItemIds: [chosen.id],
                });
                setAiStudyBusy(false);
                if (res.ok && res.output) {
                  setAiStudySet(res.output);
                } else {
                  pushToast({ tone: 'warning', message: res.error ?? 'AI Recall Studio unavailable.' });
                }
              }}
            >
              <Sparkles size={13} /> {aiStudyBusy ? 'Generating…' : 'AI Study Set'}
            </button>
          </div>
        </div>

        {aiStudySet && (
          <div style={{ padding: 10, borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)', border: '1px solid var(--accent-primary)', fontSize: '0.8rem', whiteSpace: 'pre-wrap' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <strong style={{ color: 'var(--accent-primary)' }}>QUIVRA AI Recall Study Set</strong>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAiStudySet(null)}>
                Dismiss
              </button>
            </div>
            {aiStudySet}
          </div>
        )}

        <div className="split-2">
          <textarea
            className="textarea"
            rows={3}
            placeholder="Question / Prompt…"
            value={front}
            onChange={(e) => setFront(e.target.value)}
            aria-label="Flashcard question"
          />
          <textarea
            className="textarea"
            rows={3}
            placeholder="Answer / Concept Summary…"
            value={back}
            onChange={(e) => setBack(e.target.value)}
            aria-label="Flashcard answer"
          />
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="text"
            className="input"
            placeholder="Revision Set / Deck…"
            value={deck}
            onChange={(e) => setDeck(e.target.value)}
            style={{ maxWidth: 240 }}
            aria-label="Revision deck"
          />
          <button type="submit" className="btn btn-primary" disabled={!front.trim() || !back.trim()}>
            <Plus size={14} /> Add Card
          </button>
        </div>
      </form>

      {/* Deck List & Honest History */}
      {flashcards.length > 0 && (
        <div className="split-2">
          <div className="atlas-card">
            <div className="section-heading">All Revision Cards ({flashcards.length})</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
              {flashcards.map((fc) => (
                <div
                  key={fc.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    fontSize: '0.82rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{fc.front}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {fc.deck} · Interval {fc.intervalDays}d · {fc.dueAt <= now ? 'Due now' : `Due ${formatRelativeTime(fc.dueAt)}`}
                    </div>
                  </div>
                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => void deleteFlashcard(fc.id)} aria-label="Delete flashcard">
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="atlas-card">
            <div className="section-heading">Recent Review History ({reviewLogs.length})</div>
            {reviewLogs.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No completed reviews recorded yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {reviewLogs.slice(0, 15).map((log) => (
                  <div key={log.id} style={{ fontSize: '0.8rem', padding: '6px 9px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)' }}>
                    Rated <strong style={{ textTransform: 'capitalize' }}>{log.rating}</strong> · Interval {log.previousInterval}d → {log.newInterval}d ·{' '}
                    <span style={{ color: 'var(--text-muted)' }}>{formatRelativeTime(log.reviewedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
