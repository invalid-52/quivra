import { Sparkles } from 'lucide-react';
import { QuickCaptureBar } from './QuickCaptureBar';
import { useWorkspace } from '../../app/WorkspaceContext';
import { KnowledgeCard } from '../../components/KnowledgeCard';

export function CaptureView() {
  const { items, templates, createItem, selectItem, pushToast } = useWorkspace();

  const recentCaptures = items
    .filter((i) => i.status !== 'trashed')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);

  const handleUseTemplate = async (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const item = await createItem({
      type: tpl.type,
      title: `${tpl.titlePrefix}Untitled`,
      content: tpl.content,
      tags: tpl.tags,
      category: tpl.category,
      status: 'active',
    });
    selectItem(item.id, { openInStudio: true });
    pushToast({ tone: 'success', message: `Created "${tpl.name}" in Thought Studio.` });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Universal Capture Engine</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 4 }}>
          Instant, frictionless intake. Use slash commands (<code style={{ fontFamily: 'var(--font-mono)' }}>/idea /task /snippet</code>),{' '}
          <code style={{ fontFamily: 'var(--font-mono)' }}>#tags</code>, <code style={{ fontFamily: 'var(--font-mono)' }}>@collection</code>, or drop files directly.
        </p>
      </div>

      <QuickCaptureBar defaultStatus="inbox" />

      <section>
        <div className="section-heading">Reality Integration Templates</div>
        <div className="split-3">
          {templates.slice(0, 6).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="atlas-card interactive"
              onClick={() => void handleUseTemplate(tpl.id)}
              style={{ textAlign: 'left', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Sparkles size={14} color="var(--accent-primary)" />
                <strong style={{ fontSize: '0.9rem' }}>{tpl.name}</strong>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{tpl.description}</p>
            </button>
          ))}
        </div>
      </section>

      {recentCaptures.length > 0 && (
        <section>
          <div className="section-heading">Latest Captures</div>
          <div className="masonry-grid">
            {recentCaptures.map((item) => (
              <div key={item.id} className="masonry-card-wrap">
                <KnowledgeCard item={item} compact />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
