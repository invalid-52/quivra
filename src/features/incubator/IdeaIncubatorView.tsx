import React, { useMemo, useState } from 'react';
import { ArrowRight, FolderGit2, Lightbulb, Plus, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import type { IncubatorData, IncubatorStage } from '../../types/quivra';
import { filterAuthorizedKnowledge, runQuivraAI } from '../../intelligence/quivraIntelligence';

const STAGES: { id: IncubatorStage; label: string }[] = [
  { id: 'capture', label: 'Capture' },
  { id: 'explore', label: 'Explore' },
  { id: 'research', label: 'Research' },
  { id: 'refine', label: 'Refine' },
  { id: 'validate', label: 'Validate' },
  { id: 'plan', label: 'Plan' },
  { id: 'execute', label: 'Execute' },
  { id: 'archive', label: 'Archive' },
];

const IDEA_TEMPLATES: { name: string; problem: string; solution: string; criteria: string }[] = [
  {
    name: 'Software Project',
    problem: 'What friction or bottleneck does this tool eliminate?',
    solution: 'Core architecture, stack, and smallest usable release.',
    criteria: 'Latency < 50ms, zero data loss, intuitive onboarding.',
  },
  {
    name: 'Academic Research',
    problem: 'What research gap or open question motivates this inquiry?',
    solution: 'Hypothesis, experimental design, and baseline comparisons.',
    criteria: 'Reproducible methodology, statistical validity.',
  },
  {
    name: 'Business Concept',
    problem: 'Who experiences this pain point and how costly is it today?',
    solution: 'Value proposition, delivery channel, and sustainability model.',
    criteria: 'Clear demand validation with real target users.',
  },
  {
    name: 'Creative Work',
    problem: 'What theme, narrative tension, or aesthetic question drives this piece?',
    solution: 'Medium, structure, and prototype milestones.',
    criteria: 'Cohesive voice and emotional resonance.',
  },
];

function emptyIncubator(content: string): IncubatorData {
  return {
    stage: 'capture',
    originalThought: content,
    problemStatement: '',
    proposedSolution: '',
    evidence: '',
    researchQuestions: '',
    constraints: '',
    nextSteps: '',
    evaluationCriteria: '',
  };
}

export function IdeaIncubatorView() {
  const { items, collections, preferences, workspaceId, createItem, updateItem, promoteIdeaToCollection, selectItem, pushToast } = useWorkspace();
  const [viewMode, setViewMode] = useState<'board' | 'detail'>('board');
  const [newIdeaTitle, setNewIdeaTitle] = useState('');
  const [selectedTemplateIdx, setSelectedTemplateIdx] = useState(0);
  const [aiEvolving, setAiEvolving] = useState(false);
  const [aiEvolutionDraft, setAiEvolutionDraft] = useState<string | null>(null);

  const ideas = useMemo(
    () => items.filter((i) => i.type === 'idea' && i.status !== 'trashed').sort((a, b) => b.updatedAt - a.updatedAt),
    [items],
  );

  const [focusedIdeaId, setFocusedIdeaId] = useState<string | null>(null);
  const activeIdea = ideas.find((i) => i.id === focusedIdeaId) ?? ideas[0] ?? null;

  const handleCreateIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIdeaTitle.trim()) return;
    const tpl = IDEA_TEMPLATES[selectedTemplateIdx];
    const created = await createItem({
      type: 'idea',
      title: newIdeaTitle.trim(),
      content: tpl.problem,
      status: 'active',
      incubator: {
        stage: 'capture',
        originalThought: newIdeaTitle.trim(),
        problemStatement: tpl.problem,
        proposedSolution: tpl.solution,
        evidence: '',
        researchQuestions: '',
        constraints: '',
        nextSteps: '',
        evaluationCriteria: tpl.criteria,
      },
    });
    setNewIdeaTitle('');
    setFocusedIdeaId(created.id);
    setViewMode('detail');
  };

  const updateIncubatorField = (field: keyof IncubatorData, value: string) => {
    if (!activeIdea) return;
    const base = activeIdea.incubator ?? emptyIncubator(activeIdea.content);
    void updateItem(activeIdea.id, {
      incubator: { ...base, [field]: value },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lightbulb size={19} color="var(--accent-amber)" />
            Idea Incubator ({ideas.length})
          </h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Test an idea, collect evidence and turn it into a project.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`pill pill-btn${viewMode === 'board' ? ' active' : ''}`} onClick={() => setViewMode('board')}>
            Pipeline Board
          </button>
          <button type="button" className={`pill pill-btn${viewMode === 'detail' ? ' active' : ''}`} onClick={() => setViewMode('detail')}>
            Structured Studio
          </button>
        </div>
      </div>

      {/* Create Idea */}
      <form onSubmit={handleCreateIdea} className="atlas-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <input
          type="text"
          className="input"
          placeholder="Name a new idea spark…"
          value={newIdeaTitle}
          onChange={(e) => setNewIdeaTitle(e.target.value)}
          style={{ flex: '2 1 220px' }}
          aria-label="New idea title"
        />
        <select
          className="select"
          style={{ flex: '1 1 170px' }}
          value={selectedTemplateIdx}
          onChange={(e) => setSelectedTemplateIdx(Number(e.target.value))}
          aria-label="Idea template"
        >
          {IDEA_TEMPLATES.map((t, idx) => (
            <option key={t.name} value={idx}>
              Template: {t.name}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary" disabled={!newIdeaTitle.trim()}>
          <Plus size={14} /> Incubate
        </button>
      </form>

      {ideas.length === 0 ? (
        <div className="atlas-card" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
          No ideas in the incubator yet. Capture an idea above to start mapping it through the pipeline.
        </div>
      ) : viewMode === 'board' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          {STAGES.map((stage) => {
            const stageIdeas = ideas.filter((i) => (i.incubator?.stage ?? 'capture') === stage.id);
            return (
              <div key={stage.id} className="atlas-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.84rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--accent-amber)' }}>
                    {stage.label}
                  </strong>
                  <span className="pill">{stageIdeas.length}</span>
                </div>

                {stageIdeas.map((idea) => (
                  <div
                    key={idea.id}
                    onClick={() => {
                      setFocusedIdeaId(idea.id);
                      selectItem(idea.id);
                      setViewMode('detail');
                    }}
                    style={{
                      padding: '9px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '0.86rem', marginBottom: 4 }}>{idea.title}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {(idea.incubator?.problemStatement || idea.content).slice(0, 75)}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        activeIdea && (
          <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 240px' }}>
                <select
                  className="select"
                  value={activeIdea.id}
                  onChange={(e) => setFocusedIdeaId(e.target.value)}
                  style={{ maxWidth: 280 }}
                >
                  {ideas.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  value={activeIdea.incubator?.stage ?? 'capture'}
                  onChange={(e) => updateIncubatorField('stage', e.target.value)}
                  style={{ width: 'auto' }}
                  aria-label="Incubator stage"
                >
                  {STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      Stage: {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={aiEvolving}
                  onClick={async () => {
                    if (!filterAuthorizedKnowledge([activeIdea], collections).length) {
                      pushToast({tone:'warning',message:'This idea is excluded from AI.'});
                      return;
                    }
                    setAiEvolving(true);
                    const res = await runQuivraAI({
                      settings: preferences.ai,
                      workspaceId,
                      action: 'idea-evolve',
                      prompt: `Idea: ${activeIdea.title}\nOriginal Thought: ${activeIdea.incubator?.originalThought || activeIdea.content}`,
                      selectedItemIds: [activeIdea.id],
                    });
                    setAiEvolving(false);
                    if (res.ok && res.output) {
                      setAiEvolutionDraft(res.output);
                    } else {
                      pushToast({ tone: 'warning', message: res.error ?? 'Idea Evolution failed.' });
                    }
                  }}
                >
                  <Sparkles size={13} /> {aiEvolving ? 'Evolving…' : 'Evolve with QUIVRA AI'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void promoteIdeaToCollection(activeIdea.id)}
                >
                  <FolderGit2 size={14} /> Promote to Collection <ArrowRight size={13} />
                </button>
              </div>
            </div>

            {aiEvolutionDraft && (
              <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', border: '1px solid var(--accent-primary)', fontSize: '0.82rem', whiteSpace: 'pre-wrap' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <strong style={{ color: 'var(--accent-primary)' }}>QUIVRA Idea Evolution Proposal</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        updateIncubatorField('proposedSolution', aiEvolutionDraft);
                        setAiEvolutionDraft(null);
                        pushToast({ tone: 'success', message: 'Saved proposal into Proposed Solution field.' });
                      }}
                    >
                      Save to Proposed Solution
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAiEvolutionDraft(null)}>
                      Dismiss
                    </button>
                  </div>
                </div>
                {aiEvolutionDraft}
              </div>
            )}

            <div className="split-2">
              {(
                [
                  ['originalThought', 'Original Thought'],
                  ['problemStatement', 'Problem Statement'],
                  ['proposedSolution', 'Proposed Solution'],
                  ['evidence', 'Relevant Evidence'],
                  ['researchQuestions', 'Research Questions'],
                  ['constraints', 'Potential Constraints'],
                  ['nextSteps', 'Next Steps'],
                  ['evaluationCriteria', 'Evaluation Criteria'],
                ] as [keyof IncubatorData, string][]
              ).map(([field, label]) => (
                <label key={field} style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {label}
                  <textarea
                    className="textarea"
                    rows={3}
                    value={String(activeIdea.incubator?.[field] ?? (field === 'originalThought' ? activeIdea.content : ''))}
                    onChange={(e) => updateIncubatorField(field, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}
