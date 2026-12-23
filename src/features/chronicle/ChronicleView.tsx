import { useMemo, useState } from 'react';
import { Calendar, Clock, GitCommit, Link2, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { formatDateISO, formatReadableDate } from '../../utils/dates';
import { filterAuthorizedKnowledge, runQuivraAI } from '../../intelligence/quivraIntelligence';
import { MarkdownView } from '../../components/MarkdownView';

type TimeScale = 'day' | 'week' | 'month' | 'year';
type EventKind = 'all' | 'created' | 'revision' | 'connection' | 'journal' | 'event-date' | 'collection';

interface TimelineEvent {
  id: string;
  timestamp: number;
  dateOrigin: 'Creation Date' | 'Recorded Revision' | 'Connection Created' | 'Collection Created' | 'User Event Date';
  kind: Exclude<EventKind, 'all'>;
  title: string;
  detail: string;
  itemId?: string;
  collectionId?: string;
}

function getBucketKey(ts: number, scale: TimeScale): string {
  const d = new Date(ts);
  if (scale === 'day') return formatDateISO(ts);
  if (scale === 'month') return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  if (scale === 'year') return String(d.getFullYear());
  // Week bucket: Monday start
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  copy.setDate(diff);
  return `Week of ${formatDateISO(copy.getTime())}`;
}

export function ChronicleView() {
  const { items, collections, links, revisions, preferences, workspaceId, selectItem, setDestination, setSelectedCollectionId, pushToast } = useWorkspace();
  const [scale, setScale] = useState<TimeScale>('day');
  const [kindFilter, setKindFilter] = useState<EventKind>('all');
  const [reflectBusy, setReflectBusy] = useState(false);
  const [reflectionText, setReflectionText] = useState<string | null>(null);

  const events = useMemo<TimelineEvent[]>(() => {
    const list: TimelineEvent[] = [];
    const itemMap = new Map(items.map((i) => [i.id, i]));

    for (const item of items) {
      if (item.status === 'trashed') continue;
      list.push({
        id: `crt_${item.id}`,
        timestamp: item.createdAt,
        dateOrigin: 'Creation Date',
        kind: item.type === 'journal' ? 'journal' : 'created',
        title: item.title,
        detail: `Captured ${item.type} (${item.status})`,
        itemId: item.id,
      });

      if (item.eventDate) {
        const parsed = Date.parse(item.eventDate);
        if (!Number.isNaN(parsed)) {
          list.push({
            id: `evt_${item.id}`,
            timestamp: parsed,
            dateOrigin: 'User Event Date',
            kind: 'event-date',
            title: item.title,
            detail: `Scheduled / recorded event date (${item.eventDate})`,
            itemId: item.id,
          });
        }
      }
    }

    for (const rev of revisions) {
      const parent = itemMap.get(rev.itemId);
      if (!parent || parent.status === 'trashed') continue;
      list.push({
        id: `rev_${rev.id}`,
        timestamp: rev.createdAt,
        dateOrigin: 'Recorded Revision',
        kind: 'revision',
        title: parent.title,
        detail: `Revision snapshot: ${rev.summary}`,
        itemId: parent.id,
      });
    }

    for (const lnk of links) {
      const a = itemMap.get(lnk.sourceId);
      const b = itemMap.get(lnk.targetId);
      if (!a || !b) continue;
      list.push({
        id: `lnk_${lnk.id}`,
        timestamp: lnk.createdAt,
        dateOrigin: 'Connection Created',
        kind: 'connection',
        title: `${a.title} → ${b.title}`,
        detail: `Connected (${lnk.relationType})`,
        itemId: a.id,
      });
    }

    for (const col of collections) {
      list.push({
        id: `col_${col.id}`,
        collectionId: col.id,
        timestamp: col.createdAt,
        dateOrigin: 'Collection Created',
        kind: 'collection',
        title: `Collection: ${col.name}`,
        detail: col.description || 'Created collection milestone',
      });
    }

    return list
      .filter((e) => kindFilter === 'all' || e.kind === kindFilter)
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [items, collections, links, revisions, kindFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, TimelineEvent[]>();
    for (const ev of events) {
      const key = getBucketKey(ev.timestamp, scale);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(ev);
    }
    return Array.from(map.entries());
  }, [events, scale]);

  const onThisDayItems = useMemo(() => {
    const now = new Date();
    const m = now.getMonth();
    const d = now.getDate();
    const y = now.getFullYear();
    return items.filter((item) => {
      if (item.status === 'trashed') return false;
      const dt = new Date(item.createdAt);
      return dt.getMonth() === m && dt.getDate() === d && dt.getFullYear() < y;
    });
  }, [items]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Chronicle — Knowledge Timeline</h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Follow a note from its first draft through edits, links and events.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {(['day', 'week', 'month', 'year'] as TimeScale[]).map((s) => (
            <button
              key={s}
              type="button"
              className={`pill pill-btn${scale === s ? ' active' : ''}`}
              style={{ textTransform: 'capitalize' }}
              onClick={() => setScale(s)}
            >
              {s}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            disabled={reflectBusy}
            onClick={async () => {
              const recent=filterAuthorizedKnowledge(items,collections).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,Math.min(8,preferences.ai.maxContextItems || 8));
              if (!recent.length) {
                pushToast({tone:'warning',message:'No eligible notes to reflect on.'});
                return;
              }
              setReflectBusy(true);
              const res = await runQuivraAI({
                settings: preferences.ai,
                workspaceId,
                action: 'reflect',
                selectedItemIds: recent.map(item=>item.id),
                prompt: 'Reflect on the most recently edited notes at the '+scale+' scale. Use only these sources.',
              });
              setReflectBusy(false);
              if (res.ok && res.output) {
                setReflectionText(res.output);
              } else {
                pushToast({ tone: 'warning', message: res.error ?? 'AI Reflection unavailable.' });
              }
            }}
          >
            <Sparkles size={13} /> {reflectBusy ? 'Reflecting…' : 'AI Reflection'}
          </button>
        </div>
      </div>

      {reflectionText && (
        <div className="atlas-card" style={{ borderColor: 'var(--accent-primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ color: 'var(--accent-primary)' }}>QUIVRA Knowledge Reflection ({scale})</strong>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setReflectionText(null)}>
              Dismiss
            </button>
          </div>
          <MarkdownView content={reflectionText} />
        </div>
      )}

      {/* Filters */}
      <div className="atlas-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(
          [
            ['all', 'All Events'],
            ['created', 'Captures'],
            ['revision', 'Recorded Revisions'],
            ['connection', 'Connections'],
            ['journal', 'Journal'],
            ['event-date', 'Event Dates'],
            ['collection', 'Collections'],
          ] as [EventKind, string][]
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={`pill pill-btn${kindFilter === val ? ' active' : ''}`}
            onClick={() => setKindFilter(val)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* On This Day */}
      {onThisDayItems.length > 0 && (
        <div className="atlas-card" style={{ borderLeft: '3px solid var(--accent-amber)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Sparkles size={15} color="var(--accent-amber)" />
            <strong>On This Day in Prior Years</strong>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {onThisDayItems.map((it) => (
              <button key={it.id} type="button" className="pill pill-btn" onClick={() => selectItem(it.id, { openInStudio: true })}>
                {new Date(it.createdAt).getFullYear()} · {it.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Timeline Groups */}
      {grouped.length === 0 ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
          <Calendar size={28} style={{ marginBottom: 8 }} />
          <p>No timeline events recorded for this filter.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {grouped.map(([bucket, bucketEvents]) => (
            <section key={bucket} className="atlas-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong style={{ fontSize: '0.96rem', color: 'var(--accent-primary)' }}>{bucket}</strong>
                <span className="pill">{bucketEvents.length} events</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderLeft: '2px solid var(--border-subtle)', paddingLeft: 14 }}>
                {bucketEvents.map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        {ev.kind === 'connection' ? (
                          <Link2 size={13} color="var(--accent-secondary)" />
                        ) : ev.kind === 'revision' ? (
                          <GitCommit size={13} color="var(--accent-amber)" />
                        ) : (
                          <Clock size={13} color="var(--accent-primary)" />
                        )}
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{ev.dateOrigin}</span>
                      </div>
                      {ev.itemId ? (
                        <button
                          type="button"
                          onClick={() => selectItem(ev.itemId!, { openInStudio: true })}
                          style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', color: 'var(--text-primary)', fontWeight: 600, cursor: 'pointer' }}
                        >
                          {ev.title}
                        </button>
                      ) : (
                        <button type="button" className="table-title" onClick={()=>{
                          setSelectedCollectionId(ev.collectionId ?? null);
                          setDestination('collections');
                        }}>{ev.title}</button>
                      )}
                      <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{ev.detail}</p>
                    </div>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {formatReadableDate(ev.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
