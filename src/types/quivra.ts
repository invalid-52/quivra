export type BuiltInKnowledgeType =
  | 'note'
  | 'idea'
  | 'link'
  | 'snippet'
  | 'task'
  | 'reference'
  | 'journal'
  | 'quote'
  | 'question'
  | 'document';

export type KnowledgeType = BuiltInKnowledgeType | (string & {});

export type ItemStatus = 'inbox' | 'active' | 'archived' | 'trashed';

export type ItemPriority = 'low' | 'medium' | 'high' | 'critical';

export type IncubatorStage =
  | 'capture'
  | 'explore'
  | 'research'
  | 'refine'
  | 'validate'
  | 'plan'
  | 'execute'
  | 'archive';

export type DestinationId =
  | 'today'
  | 'capture'
  | 'inbox'
  | 'library'
  | 'collections'
  | 'studio'
  | 'atlas'
  | 'chronicle'
  | 'incubator'
  | 'recall'
  | 'focus'
  | 'identity'
  | 'settings'
  | 'lens'
  | 'sync'
  | 'account';

export type ThemePresetId =
  | 'daylight'
  | 'midnight'
  | 'obsidian-atlas'
  | 'aurora-meridian'
  | 'ivory-archive'
  | 'midnight-observatory'
  | 'botanical-intelligence'
  | 'monochrome-architecture'
  | 'solar-dusk';

export type DensityMode = 'compact' | 'balanced' | 'spacious';
export type CardStyle = 'topographic' | 'editorial' | 'minimal';
export type EditorMode = 'split' | 'edit' | 'preview';
export type MotionIntensity = 'full' | 'subtle' | 'reduced';
export type FontScale = 'sm' | 'md' | 'lg';
export type FontFamilyChoice = 'atlas' | 'editorial' | 'mono';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface IncubatorData {
  stage: IncubatorStage;
  originalThought: string;
  problemStatement: string;
  proposedSolution: string;
  evidence: string;
  researchQuestions: string;
  constraints: string;
  nextSteps: string;
  evaluationCriteria: string;
  promotedCollectionId?: string;
}

export interface KnowledgeItem {
  id: string;
  type: KnowledgeType;
  title: string;
  content: string;
  url?: string;
  unsafeUrlNotice?: string;
  language?: string;
  tags: string[];
  collectionId?: string;
  status: ItemStatus;
  priority: ItemPriority;
  category?: string;
  source?: string;
  reviewDate?: string; // ISO YYYY-MM-DD
  eventDate?: string; // ISO YYYY-MM-DD
  pinned: boolean;
  aiRestricted?: boolean;
  version?: number;
  deletedAt?: number;
  checklist?: ChecklistItem[];
  incubator?: IncubatorData;
  attachmentIds: string[];
  customProps?: Record<string, string>;
  legacyId?: string;
  createdAt: number;
  updatedAt: number;
  accessedAt: number;
  completedAt?: number;
  trashedAt?: number;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  workflow?: string;
  parentId?: string;
  aiExcluded?: boolean;
  version?: number;
  createdAt: number;
  updatedAt: number;
}

export type RelationType =
  | 'relates-to'
  | 'supports'
  | 'contradicts'
  | 'expands'
  | 'implements'
  | 'references'
  | 'inspired-by';

export interface KnowledgeLink {
  id: string;
  sourceId: string;
  targetId: string;
  relationType: RelationType;
  note?: string;
  createdAt: number;
}

export interface ItemRevision {
  id: string;
  itemId: string;
  title: string;
  content: string;
  summary: string;
  createdAt: number;
}

export interface AttachmentRecord {
  id: string;
  itemId?: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  textPreview?: string;
  storagePath?: string;
  extractedText?: string;
  aiApproved?: boolean;
  createdAt: number;
}

export interface Flashcard {
  id: string;
  itemId?: string;
  front: string;
  back: string;
  deck: string;
  intervalDays: number;
  ease: number;
  repetitions: number;
  dueAt: number;
  lastReviewedAt?: number;
  createdAt: number;
}

export interface ReviewLog {
  id: string;
  cardId: string;
  rating: 'again' | 'hard' | 'good' | 'easy';
  previousInterval: number;
  newInterval: number;
  reviewedAt: number;
}

export interface ContextCapsule {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  itemIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  createdAt: number;
}

export interface KnowledgeTemplate {
  id: string;
  name: string;
  description: string;
  workflow:
    | 'academic'
    | 'developer'
    | 'research'
    | 'life-admin'
    | 'decision'
    | 'learning'
    | 'creative'
    | 'meeting'
    | 'custom';
  type: KnowledgeType;
  titlePrefix: string;
  content: string;
  tags: string[];
  category?: string;
  isBuiltIn?: boolean;
}

export interface CustomKnowledgeTypeDef {
  id: string;
  label: string;
  pluralLabel: string;
  color: string;
  icon: string;
  placeholder: string;
}

export interface DashboardWidgetConfig {
  id:
    | 'quick-capture'
    | 'continue-working'
    | 'pinned'
    | 'upcoming-reviews'
    | 'active-collections'
    | 'inbox-triage'
    | 'synapse-rediscovery'
    | 'atlas-preview'
    | 'workspace-stats'
    | 'context-capsules';
  label: string;
  visible: boolean;
  size: 'compact' | 'wide';
}

export interface TerminologyMap {
  note: string;
  notes: string;
  idea: string;
  ideas: string;
  collection: string;
  collections: string;
  inbox: string;
  library: string;
  atlas: string;
  assistant: string;
}

export interface AISettings {
  enabled: boolean;
  consentGranted: boolean;
  endpointUrl: string;
  modelName: string;
  assistantName?: string;
  tone?: 'concise' | 'professional' | 'academic' | 'technical' | 'creative' | 'beginner-friendly' | 'research-oriented';
  length?: 'concise' | 'balanced' | 'detailed';
  depth?: 'overview' | 'thorough' | 'deep-dive';
  formatting?: 'structured-markdown' | 'bullet-brief' | 'narrative';
  technicalComplexity?: 'accessible' | 'intermediate' | 'expert';
  defaultScope?: 'selected' | 'collection' | 'workspace';
  autoSuggestions?: boolean;
  maxContextItems?: number;
  maxOutputTokens?: number;
}

export interface WorkspacePreferences {
  schemaVersion: number;
  workspaceName: string;
  welcomeMessage: string;
  scene: 'tide' | 'ridge' | 'bloom';
  editorWidth: 'narrow' | 'standard' | 'wide';
  themePreset: ThemePresetId;
  accentOverride?: string;
  fontFamily: FontFamilyChoice;
  fontScale: FontScale;
  density: DensityMode;
  cardStyle: CardStyle;
  showTopographicBg: boolean;
  defaultEditorMode: EditorMode;
  motionIntensity: MotionIntensity;
  navOrder: DestinationId[];
  dashboardWidgets: DashboardWidgetConfig[];
  terminology: TerminologyMap;
  customTypes: CustomKnowledgeTypeDef[];
  categoryColors: Record<string, string>;
  synapseEnabled: boolean;
  dismissedSuggestions: string[];
  recentSearches: string[];
  activeCapsuleId?: string;
  ai: AISettings;
  legacyMigratedAt?: number;
  legacyItemCount?: number;
  demoLoaded?: boolean;
}

export interface QuivraBackupBundle {
  format: 'quivra-atlas-backup';
  schemaVersion: number;
  exportedAt: number;
  appVersion: string;
  data: {
    items: KnowledgeItem[];
    collections: Collection[];
    links: KnowledgeLink[];
    revisions: ItemRevision[];
    attachments: AttachmentRecord[];
    flashcards: Flashcard[];
    reviewLogs: ReviewLog[];
    capsules: ContextCapsule[];
    savedSearches: SavedSearch[];
    templates: KnowledgeTemplate[];
    preferences: WorkspacePreferences;
  };
}
