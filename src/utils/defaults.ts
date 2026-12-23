import type {
  BuiltInKnowledgeType,
  DestinationId,
  KnowledgeTemplate,
  KnowledgeType,
  ThemePresetId,
  WorkspacePreferences,
} from '../types/quivra';

export interface KnowledgeTypeMeta {
  id: BuiltInKnowledgeType;
  label: string;
  pluralLabel: string;
  color: string;
  dim: string;
  border: string;
  placeholder: string;
  shape: 'circle' | 'diamond' | 'hexagon' | 'square' | 'triangle' | 'ring' | 'pentagon' | 'star' | 'octagon' | 'rect';
  iconAsset: string;
}

export const BUILTIN_TYPE_META: Record<BuiltInKnowledgeType, KnowledgeTypeMeta> = {
  note: {
    id: 'note',
    label: 'Note',
    pluralLabel: 'Notes',
    color: '#69E6CF',
    dim: 'rgba(105, 230, 207, 0.12)',
    border: 'rgba(105, 230, 207, 0.34)',
    placeholder: 'Write a structured note or observation…',
    shape: 'circle',
    iconAsset: '/assets/icons/note.svg',
  },
  idea: {
    id: 'idea',
    label: 'Idea',
    pluralLabel: 'Ideas',
    color: '#E8BB75',
    dim: 'rgba(232, 187, 117, 0.13)',
    border: 'rgba(232, 187, 117, 0.36)',
    placeholder: 'Capture a spark, hypothesis, or concept…',
    shape: 'diamond',
    iconAsset: '/assets/icons/idea.svg',
  },
  link: {
    id: 'link',
    label: 'Link',
    pluralLabel: 'Links',
    color: '#7CB8FF',
    dim: 'rgba(124, 184, 255, 0.12)',
    border: 'rgba(124, 184, 255, 0.34)',
    placeholder: 'Describe why this web link matters…',
    shape: 'hexagon',
    iconAsset: '/assets/icons/link.svg',
  },
  snippet: {
    id: 'snippet',
    label: 'Snippet',
    pluralLabel: 'Snippets',
    color: '#A3A2FF',
    dim: 'rgba(163, 162, 255, 0.13)',
    border: 'rgba(163, 162, 255, 0.35)',
    placeholder: 'Paste code, commands, or reusable patterns…',
    shape: 'square',
    iconAsset: '/assets/icons/snippet.svg',
  },
  task: {
    id: 'task',
    label: 'Task',
    pluralLabel: 'Tasks',
    color: '#6EE7B7',
    dim: 'rgba(110, 231, 183, 0.12)',
    border: 'rgba(110, 231, 183, 0.34)',
    placeholder: 'Define an actionable task or checklist…',
    shape: 'triangle',
    iconAsset: '/assets/icons/task.svg',
  },
  reference: {
    id: 'reference',
    label: 'Reference',
    pluralLabel: 'References',
    color: '#93C5FD',
    dim: 'rgba(147, 197, 253, 0.12)',
    border: 'rgba(147, 197, 253, 0.34)',
    placeholder: 'Record a paper, book, citation, or source…',
    shape: 'octagon',
    iconAsset: '/assets/icons/collection.svg',
  },
  journal: {
    id: 'journal',
    label: 'Journal',
    pluralLabel: 'Journal',
    color: '#F2A7C6',
    dim: 'rgba(242, 167, 198, 0.12)',
    border: 'rgba(242, 167, 198, 0.34)',
    placeholder: 'Reflect on decisions, progress, or daily thoughts…',
    shape: 'ring',
    iconAsset: '/assets/icons/journal.svg',
  },
  quote: {
    id: 'quote',
    label: 'Quote',
    pluralLabel: 'Quotes',
    color: '#D8B4FE',
    dim: 'rgba(216, 180, 254, 0.12)',
    border: 'rgba(216, 180, 254, 0.34)',
    placeholder: 'Preserve a passage or quote with attribution…',
    shape: 'pentagon',
    iconAsset: '/assets/icons/note.svg',
  },
  question: {
    id: 'question',
    label: 'Question',
    pluralLabel: 'Questions',
    color: '#F59E7A',
    dim: 'rgba(245, 158, 122, 0.12)',
    border: 'rgba(245, 158, 122, 0.34)',
    placeholder: 'Articulate an open research or inquiry question…',
    shape: 'star',
    iconAsset: '/assets/icons/search.svg',
  },
  document: {
    id: 'document',
    label: 'Document',
    pluralLabel: 'Documents',
    color: '#8FA4B7',
    dim: 'rgba(143, 164, 183, 0.14)',
    border: 'rgba(143, 164, 183, 0.36)',
    placeholder: 'Summarize or attach a local document or image…',
    shape: 'rect',
    iconAsset: '/assets/icons/capture.svg',
  },
};

export interface ThemePresetDefinition {
  id: ThemePresetId;
  name: string;
  mode: 'dark' | 'light';
  description: string;
  swatch: [string, string, string, string];
  vars: Record<string, string>;
}

export const THEME_PRESETS: Record<ThemePresetId, ThemePresetDefinition> = {
  daylight: {
    id: 'daylight',
    name: 'Daylight',
    mode: 'light',
    description: 'Warm paper with navy type and vermilion ink.',
    swatch: ['#FAF7EE', '#102848', '#B7391E', '#194CA0'],
    vars: {
      '--bg-canvas': '#FAF7EE',
      '--bg-surface': '#FFFDF7',
      '--bg-elevated': '#F0ECDE',
      '--bg-subtle': '#F0ECDE',
      '--text-primary': '#102848',
      '--text-secondary': '#536176',
      '--text-muted': '#536176',
      '--accent-primary': '#B7391E',
      '--accent-secondary': '#194CA0',
      '--accent-amber': '#895316',
      '--accent-coral': '#B7391E',
      '--accent-contrast': '#FFFAF0',
      '--border-subtle': '#DCD9CD',
      '--border-strong': '#818578',
      '--glass-bg': '#FFFDF7',
    },
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    mode: 'dark',
    description: 'Cream type with coral accents on deep navy.',
    swatch: ['#0E1C30', '#FFF3DD', '#FF9674', '#A6C9FF'],
    vars: {
      '--bg-canvas': '#0E1C30',
      '--bg-surface': '#13263F',
      '--bg-elevated': '#1C3553',
      '--bg-subtle': '#1C3553',
      '--text-primary': '#FFF3DD',
      '--text-secondary': '#B9C8DA',
      '--text-muted': '#B9C8DA',
      '--accent-primary': '#FF9674',
      '--accent-secondary': '#A6C9FF',
      '--accent-amber': '#FFD293',
      '--accent-coral': '#FF9674',
      '--accent-contrast': '#0E1C30',
      '--border-subtle': '#354963',
      '--border-strong': '#7F96B2',
      '--glass-bg': '#13263F',
    },
  },
  'obsidian-atlas': {
    id: 'obsidian-atlas',
    name: 'Obsidian Atlas',
    mode: 'dark',
    description: 'Signature Cognitive Atlas cartography with Obsidian depth, Aurora Mint & Iris Violet.',
    swatch: ['#0C1119', '#151F2B', '#69E6CF', '#A3A2FF'],
    vars: {
      '--bg-canvas': '#0C1119',
      '--bg-surface': '#151F2B',
      '--bg-elevated': '#1C2937',
      '--bg-subtle': '#111A24',
      '--text-primary': '#EAF0E9',
      '--text-secondary': '#C1CED8',
      '--text-muted': '#8FA4B7',
      '--accent-primary': '#69E6CF',
      '--accent-secondary': '#A3A2FF',
      '--accent-amber': '#E8BB75',
      '--accent-coral': '#F08080',
      '--accent-contrast': '#081316',
      '--border-subtle': 'rgba(234, 240, 233, 0.09)',
      '--border-strong': 'rgba(234, 240, 233, 0.18)',
      '--glass-bg': 'rgba(12, 17, 25, 0.86)',
    },
  },
  'aurora-meridian': {
    id: 'aurora-meridian',
    name: 'Aurora Meridian',
    mode: 'dark',
    description: 'Deep polar teal slate with luminous cyan contours and crisp frost typography.',
    swatch: ['#071318', '#0F2229', '#4FE3C1', '#69B4FF'],
    vars: {
      '--bg-canvas': '#071318',
      '--bg-surface': '#0F2229',
      '--bg-elevated': '#15303A',
      '--bg-subtle': '#0B1A20',
      '--text-primary': '#ECF7F4',
      '--text-secondary': '#BDDBD5',
      '--text-muted': '#83A9A3',
      '--accent-primary': '#4FE3C1',
      '--accent-secondary': '#69B4FF',
      '--accent-amber': '#F1C678',
      '--accent-coral': '#F48A8A',
      '--accent-contrast': '#051513',
      '--border-subtle': 'rgba(236, 247, 244, 0.09)',
      '--border-strong': 'rgba(236, 247, 244, 0.19)',
      '--glass-bg': 'rgba(7, 19, 24, 0.86)',
    },
  },
  'ivory-archive': {
    id: 'ivory-archive',
    name: 'Ivory Archive',
    mode: 'light',
    description: 'Editorial light library inspired by archival paper, deep slate ink & verdigris.',
    swatch: ['#F5F4EE', '#FFFFFF', '#0E7B6E', '#4F4AB8'],
    vars: {
      '--bg-canvas': '#F5F4EE',
      '--bg-surface': '#FFFFFF',
      '--bg-elevated': '#ECEAE0',
      '--bg-subtle': '#FAF9F5',
      '--text-primary': '#14222A',
      '--text-secondary': '#344754',
      '--text-muted': '#586B78',
      '--accent-primary': '#0E7B6E',
      '--accent-secondary': '#4F4AB8',
      '--accent-amber': '#A86714',
      '--accent-coral': '#C23D3D',
      '--accent-contrast': '#FFFFFF',
      '--border-subtle': 'rgba(20, 34, 42, 0.11)',
      '--border-strong': 'rgba(20, 34, 42, 0.22)',
      '--glass-bg': 'rgba(245, 244, 238, 0.90)',
    },
  },
  'midnight-observatory': {
    id: 'midnight-observatory',
    name: 'Midnight Observatory',
    mode: 'dark',
    description: 'Astronomical indigo night with starlight gold and celestial violet.',
    swatch: ['#090D1C', '#121831', '#E8C170', '#9F9BFF'],
    vars: {
      '--bg-canvas': '#090D1C',
      '--bg-surface': '#121831',
      '--bg-elevated': '#1A2342',
      '--bg-subtle': '#0D1226',
      '--text-primary': '#EEF1FA',
      '--text-secondary': '#C5CBE3',
      '--text-muted': '#8E97BA',
      '--accent-primary': '#E8C170',
      '--accent-secondary': '#9F9BFF',
      '--accent-amber': '#F0B665',
      '--accent-coral': '#F28585',
      '--accent-contrast': '#171204',
      '--border-subtle': 'rgba(238, 241, 250, 0.10)',
      '--border-strong': 'rgba(238, 241, 250, 0.20)',
      '--glass-bg': 'rgba(9, 13, 28, 0.88)',
    },
  },
  'botanical-intelligence': {
    id: 'botanical-intelligence',
    name: 'Botanical Intelligence',
    mode: 'dark',
    description: 'Deep forest charcoal paired with chlorophyll sage and warm parchment.',
    swatch: ['#0B1410', '#13211B', '#7CE0A6', '#D5C07D'],
    vars: {
      '--bg-canvas': '#0B1410',
      '--bg-surface': '#13211B',
      '--bg-elevated': '#1B2D25',
      '--bg-subtle': '#0F1A15',
      '--text-primary': '#ECF3EE',
      '--text-secondary': '#C0D1C6',
      '--text-muted': '#8BA394',
      '--accent-primary': '#7CE0A6',
      '--accent-secondary': '#D5C07D',
      '--accent-amber': '#E5B96F',
      '--accent-coral': '#EF8585',
      '--accent-contrast': '#07170E',
      '--border-subtle': 'rgba(236, 243, 238, 0.10)',
      '--border-strong': 'rgba(236, 243, 238, 0.20)',
      '--glass-bg': 'rgba(11, 20, 16, 0.88)',
    },
  },
  'monochrome-architecture': {
    id: 'monochrome-architecture',
    name: 'Monochrome Architecture',
    mode: 'light',
    description: 'High-precision architectural drafting paper with graphite lines and cobalt accent.',
    swatch: ['#F3F4F6', '#FFFFFF', '#1F4E79', '#4B5563'],
    vars: {
      '--bg-canvas': '#F3F4F6',
      '--bg-surface': '#FFFFFF',
      '--bg-elevated': '#E5E7EB',
      '--bg-subtle': '#F9FAFB',
      '--text-primary': '#111827',
      '--text-secondary': '#374151',
      '--text-muted': '#5B6472',
      '--accent-primary': '#1F4E79',
      '--accent-secondary': '#4B5563',
      '--accent-amber': '#9A5B13',
      '--accent-coral': '#B91C1C',
      '--accent-contrast': '#FFFFFF',
      '--border-subtle': 'rgba(17, 24, 39, 0.11)',
      '--border-strong': 'rgba(17, 24, 39, 0.24)',
      '--glass-bg': 'rgba(243, 244, 246, 0.90)',
    },
  },
  'solar-dusk': {
    id: 'solar-dusk',
    name: 'Solar Dusk',
    mode: 'dark',
    description: 'Warm obsidian plum with amber horizon highlights and lavender-iris links.',
    swatch: ['#140F17', '#201826', '#F2AD6B', '#B89EFF'],
    vars: {
      '--bg-canvas': '#140F17',
      '--bg-surface': '#201826',
      '--bg-elevated': '#2B2133',
      '--bg-subtle': '#19131E',
      '--text-primary': '#F5EEF2',
      '--text-secondary': '#D4C5CF',
      '--text-muted': '#A3909E',
      '--accent-primary': '#F2AD6B',
      '--accent-secondary': '#B89EFF',
      '--accent-amber': '#F6C077',
      '--accent-coral': '#F27E8A',
      '--accent-contrast': '#1D1004',
      '--border-subtle': 'rgba(245, 238, 242, 0.10)',
      '--border-strong': 'rgba(245, 238, 242, 0.21)',
      '--glass-bg': 'rgba(20, 15, 23, 0.88)',
    },
  },
};

export const DEFAULT_NAV_ORDER: DestinationId[] = [
  'today',
  'capture',
  'inbox',
  'library',
  'collections',
  'studio',
  'atlas',
  'lens',
  'chronicle',
  'incubator',
  'recall',
  'focus',
  'identity',
  'sync',
  'account',
  'settings',
];

export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  schemaVersion: 1,
  workspaceName: 'Field notes',
  welcomeMessage: 'Your ideas, in motion.',
  scene: 'ridge',
  editorWidth: 'standard',
  themePreset: 'daylight',
  fontFamily: 'atlas',
  fontScale: 'md',
  density: 'balanced',
  cardStyle: 'editorial',
  showTopographicBg: false,
  defaultEditorMode: 'split',
  motionIntensity: 'subtle',
  navOrder: DEFAULT_NAV_ORDER,
  dashboardWidgets: [
    { id: 'quick-capture', label: 'Quick Capture', visible: true, size: 'wide' },
    { id: 'continue-working', label: 'Continue Where You Left Off', visible: true, size: 'compact' },
    { id: 'pinned', label: 'Pinned Knowledge', visible: true, size: 'compact' },
    { id: 'workspace-stats', label: 'Workspace Telemetry', visible: true, size: 'wide' },
    { id: 'atlas-preview', label: 'Atlas Constellation Preview', visible: true, size: 'compact' },
    { id: 'synapse-rediscovery', label: 'Synapse Rediscovery', visible: true, size: 'compact' },
    { id: 'inbox-triage', label: 'Inbox Awaiting Processing', visible: true, size: 'compact' },
    { id: 'upcoming-reviews', label: 'Upcoming Reviews & Recall', visible: true, size: 'compact' },
    { id: 'active-collections', label: 'Active Collections', visible: true, size: 'compact' },
    { id: 'context-capsules', label: 'Context Capsules', visible: true, size: 'compact' },
  ],
  terminology: {
    note: 'Note',
    notes: 'Notes',
    idea: 'Idea',
    ideas: 'Ideas',
    collection: 'Collection',
    collections: 'Collections',
    inbox: 'Inbox',
    library: 'Library',
    atlas: 'Cognitive Atlas',
    assistant: 'QUIVRA Intelligence',
  },
  customTypes: [],
  categoryColors: {
    Architecture: '#69E6CF',
    Research: '#A3A2FF',
    Engineering: '#7CB8FF',
    Strategy: '#E8BB75',
    Personal: '#F2A7C6',
  },
  synapseEnabled: true,
  dismissedSuggestions: [],
  recentSearches: [],
  ai: {
    enabled: true,
    consentGranted: false,
    endpointUrl: '',
    modelName: 'openai/gpt-oss-20b',
    assistantName: 'QUIVRA Intelligence',
    tone: 'professional',
    length: 'balanced',
    depth: 'thorough',
    formatting: 'structured-markdown',
    technicalComplexity: 'intermediate',
    defaultScope: 'selected',
    autoSuggestions: false,
    maxContextItems: 8,
    maxOutputTokens: 1100,
  },
};

export const BUILTIN_TEMPLATES: KnowledgeTemplate[] = [
  {
    id: 'tpl_academic',
    name: 'Academic Lecture Synthesis',
    description: 'Structure course lectures, key theorems, open doubts, and exam review cues.',
    workflow: 'academic',
    type: 'note',
    titlePrefix: 'Lecture: ',
    tags: ['academic', 'lecture'],
    category: 'Academic Intelligence',
    isBuiltIn: true,
    content: `## Core Thesis & Concepts
- 

## Key Equations or Models
$$
E = mc^2
$$

## Open Questions & Doubts
- [ ] Verify proof step in section 2
- [ ] Cross-check reading reference

## Recall Summary
> `,
  },
  {
    id: 'tpl_developer',
    name: 'Architecture Decision Record (ADR)',
    description: 'Document technical context, trade-offs, code snippets, and consequences.',
    workflow: 'developer',
    type: 'snippet',
    titlePrefix: 'ADR: ',
    tags: ['architecture', 'engineering'],
    category: 'Developer Knowledge',
    isBuiltIn: true,
    content: `## Context & Constraints
Describe the engineering problem and boundary conditions.

## Decision
State the chosen approach clearly.

\`\`\`ts
// Reference pattern
export interface BoundaryContract {
  id: string;
}
\`\`\`

## Trade-offs & Follow-ups
- [ ] Benchmark under realistic load
- [ ] Document migration path`,
  },
  {
    id: 'tpl_research',
    name: 'Literature & Hypothesis Brief',
    description: 'Capture methodology, evidence quality, research gaps, and citations.',
    workflow: 'research',
    type: 'reference',
    titlePrefix: 'Paper: ',
    tags: ['research', 'literature'],
    category: 'Research Workspace',
    isBuiltIn: true,
    content: `## Citation & Source
Authors, Year, Venue.

## Hypothesis & Methodology
- Sample / Dataset:
- Method:

## Evidence & Findings
| Metric | Result | Notes |
| --- | --- | --- |
| Baseline | - | - |

## Research Gaps Identified
- `,
  },
  {
    id: 'tpl_life',
    name: 'Life Administration Checklist',
    description: 'Organize household plans, contacts, warranties, and recurring checklists.',
    workflow: 'life-admin',
    type: 'task',
    titlePrefix: 'Plan: ',
    tags: ['life-admin', 'checklist'],
    category: 'Life Administration',
    isBuiltIn: true,
    content: `## Objective
Clear outcome for this administrative task.

## Action Checklist
- [ ] Gather required documents
- [ ] Confirm deadlines and contacts
- [ ] Archive confirmation receipt

## Useful Contacts & Notes
- `,
  },
  {
    id: 'tpl_decision',
    name: 'Decision Journal Entry',
    description: 'Record alternatives considered, reasoning, expected outcomes, and review date.',
    workflow: 'decision',
    type: 'journal',
    titlePrefix: 'Decision: ',
    tags: ['decision-journal', 'reflection'],
    category: 'Decision Journal',
    isBuiltIn: true,
    content: `## Decision Context
What decision is being made and why now?

## Alternatives Considered
1. Option A — 
2. Option B — 

## Chosen Path & Reasoning
Explain the core assumptions.

## Expected Outcomes (Review in 30–90 days)
- 

## Post-Decision Reflection
_To be completed on review date._`,
  },
  {
    id: 'tpl_learning',
    name: 'Learning Synthesis & Recall',
    description: 'Connect a new concept to existing mental models and draft review prompts.',
    workflow: 'learning',
    type: 'note',
    titlePrefix: 'Concept: ',
    tags: ['learning', 'mental-model'],
    category: 'Learning Journal',
    isBuiltIn: true,
    content: `## Concept in Plain Language
Explain this as if teaching someone seeing it for the first time.

## Connections to Known Knowledge
- Related to: 

## Edge Cases & Misconceptions
- 

## Review Prompt
**Q:** 
**A:** `,
  },
  {
    id: 'tpl_creative',
    name: 'Creative Studio Concept',
    description: 'Develop moodboards, narrative angles, visual references, and experiments.',
    workflow: 'creative',
    type: 'idea',
    titlePrefix: 'Studio: ',
    tags: ['creative', 'concept'],
    category: 'Creative Studio',
    isBuiltIn: true,
    content: `## Aesthetic & Core Direction
What feeling, tension, or story drives this piece?

## Visual & Structural References
- 

## Experiments to Try
- [ ] Prototype first composition
- [ ] Test typography & palette contrast`,
  },
  {
    id: 'tpl_meeting',
    name: 'Meeting Intelligence Log',
    description: 'Capture agenda, decisions made, owners, and linked project context.',
    workflow: 'meeting',
    type: 'journal',
    titlePrefix: 'Meeting: ',
    tags: ['meeting', 'decisions'],
    category: 'Meeting Workspace',
    isBuiltIn: true,
    content: `## Participants & Context
- Date:
- Topic:

## Key Discussion Points
- 

## Decisions Made
- 

## Action Items
- [ ] Owner — Action — Target date`,
  },
];

export function resolveTypeMeta(type: KnowledgeType, customTypes: WorkspacePreferences['customTypes']) {
  if (type in BUILTIN_TYPE_META) {
    return BUILTIN_TYPE_META[type as BuiltInKnowledgeType];
  }
  const custom = customTypes.find((c) => c.id === type);
  if (custom) {
    return {
      id: custom.id as BuiltInKnowledgeType,
      label: custom.label,
      pluralLabel: custom.pluralLabel,
      color: custom.color,
      dim: `${custom.color}22`,
      border: `${custom.color}59`,
      placeholder: custom.placeholder,
      shape: 'circle' as const,
      iconAsset: '/assets/icons/note.svg',
    };
  }
  return BUILTIN_TYPE_META.note;
}
