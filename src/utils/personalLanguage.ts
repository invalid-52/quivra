import type { DestinationId, TerminologyMap, WorkspacePreferences } from '../types/quivra';
import { DEFAULT_PREFERENCES } from './defaults';
import { colorHex, readPreset } from './theme';

type Term = keyof TerminologyMap;
export const termNames: Record<Term, string> = {
  library: 'Library',
  atlas: 'Atlas',
  inbox: 'Inbox',
  assistant: 'Assistant',
  note: 'Note',
  notes: 'Notes',
  idea: 'Idea',
  ideas: 'Ideas',
  collection: 'Collection',
  collections: 'Collections',
};
export const terms = Object.keys(termNames) as Term[];

export const languagePresets: Record<string, TerminologyMap> = {
  Study: {
    note: 'Lesson', notes: 'Lessons', idea: 'Question', ideas: 'Questions',
    collection: 'Subject', collections: 'Subjects', inbox: 'To study', library: 'Study hall',
    atlas: 'Concept map', assistant: 'Tutor',
  },
  Research: {
    note: 'Observation', notes: 'Observations', idea: 'Hypothesis', ideas: 'Hypotheses',
    collection: 'Project', collections: 'Projects', inbox: 'Reading list', library: 'Archive',
    atlas: 'Evidence map', assistant: 'Research partner',
  },
  Developer: {
    note: 'Entry', notes: 'Entries', idea: 'Proposal', ideas: 'Proposals',
    collection: 'Repository', collections: 'Repositories', inbox: 'Backlog', library: 'Reference',
    atlas: 'Dependencies', assistant: 'Pair programmer',
  },
  Personal: {
    note: 'Thought', notes: 'Thoughts', idea: 'Spark', ideas: 'Sparks',
    collection: 'Folder', collections: 'Folders', inbox: 'Later', library: 'Journal',
    atlas: 'Constellations', assistant: 'Companion',
  },
};

export function destinationLabels(labels: TerminologyMap): Record<DestinationId, string> {
  return {
    today: 'Today', capture: 'Capture', library: labels.library, atlas: labels.atlas,
    inbox: labels.inbox, collections: labels.collections, studio: 'Thought Studio',
    lens: 'Cognitive Lens', chronicle: 'Chronicle', incubator: labels.ideas === 'Ideas' ? 'Idea Incubator' : labels.ideas,
    recall: 'Recall', focus: 'Focus', identity: 'Identity Studio', sync: 'Sync Center',
    account: 'Account', settings: 'Settings',
  };
}

export function validLabel(value: unknown, length = 64): value is string {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= length &&
    !/[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value);
}

export function validateTerms(labels: TerminologyMap) {
  const errors: string[] = [];
  for (const key of terms) {
    if (!validLabel(labels[key])) errors.push(`${termNames[key]} needs a plain text name of 1–64 characters.`);
  }
  const names = new Set<string>();
  for (const key of ['library', 'atlas', 'inbox', 'collections', 'ideas'] as const) {
    const value = labels[key]?.trim().normalize().toLowerCase();
    if (value && names.has(value)) errors.push(`Choose a distinct name for ${termNames[key]}.`);
    names.add(value);
  }
  return errors;
}

export function parseLabelChanges(line: string, current: TerminologyMap) {
  const changes: { key: Term; before: string; after: string }[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const next = { ...current };
  if (!line.trim()) return { changes, errors, next };
  const entries = line.split(',');
  for (const entry of entries) {
    const [rawKey, rawValue, ...extra] = entry.split('=');
    const key = rawKey.trim().toLowerCase() as Term;
    if (!Object.hasOwn(termNames, key)) {
      errors.push(key ? `Unknown label “${rawKey.trim()}”.` : 'Give each assignment a label.');
      continue;
    }
    if (seen.has(key)) errors.push(`${termNames[key]} appears more than once.`);
    seen.add(key);
    const after = rawValue?.trim();
    if (extra.length || !validLabel(after)) {
      errors.push(`Use ${termNames[key]} = name with one plain text value.`);
      continue;
    }
    if (after !== current[key]) {
      changes.push({ key, before: current[key], after });
      next[key] = after;
    }
  }
  errors.push(...validateTerms(next));
  return { changes, errors, next };
}

const styleOptions = {
  scene: ['tide', 'ridge', 'bloom'],
  fontFamily: ['atlas', 'editorial', 'mono'],
  fontScale: ['sm', 'md', 'lg'],
  density: ['compact', 'balanced', 'spacious'],
  cardStyle: ['topographic', 'editorial', 'minimal'],
  defaultEditorMode: ['split', 'edit', 'preview'],
  motionIntensity: ['full', 'subtle', 'reduced'],
  editorWidth: ['narrow', 'standard', 'wide'],
};
const optionKeys = Object.keys(styleOptions) as (keyof typeof styleOptions)[];
const themeFields = ['themePreset', 'accentOverride', 'showTopographicBg', ...optionKeys] as const;
const identityFields = [...themeFields, 'workspaceName', 'welcomeMessage', 'navOrder', 'customTypes'] as const;

export function exportTheme(prefs: WorkspacePreferences) {
  return {
    format: 'quivra-theme-preset',
    ...Object.fromEntries(themeFields.map((field) => [field, prefs[field]])),
    terminology: prefs.terminology,
  };
}

export function readTheme(payload: unknown, current: WorkspacePreferences) {
  if (typeof payload !== 'object' || !payload || Array.isArray(payload)) throw Error('Choose a QUIVRA theme file.');
  const data = payload as Record<string, unknown>;
  if (data.format !== 'quivra-theme-preset') throw Error('Choose a QUIVRA theme file.');
  const result = { ...current };
  for (const key of optionKeys) {
    if (data[key] === undefined) continue;
    if (typeof data[key] !== 'string' || !styleOptions[key].includes(data[key])) throw Error(`Unsupported ${key} in this theme.`);
    Object.assign(result, { [key]: data[key] });
  }
  if (data.themePreset !== undefined) {
    const preset = readPreset(String(data.themePreset));
    if (data.themePreset !== preset.id) throw Error('Unknown palette in theme.');
    result.themePreset = preset.id;
  }
  if (data.accentOverride !== undefined && (typeof data.accentOverride !== 'string' || !colorHex.test(data.accentOverride))) {
    throw Error('Unsupported accent color.');
  }
  result.accentOverride = data.accentOverride as string | undefined;
  if (typeof data.showTopographicBg === 'boolean') result.showTopographicBg = data.showTopographicBg;
  const labels = data.terminology;
  if (labels !== undefined) {
    if (!labels || typeof labels !== 'object' || Array.isArray(labels)) throw Error('Invalid theme labels.');
    result.terminology = { ...current.terminology };
    for (const [key, value] of Object.entries(labels)) {
      if (!Object.hasOwn(termNames, key) || !validLabel(value)) throw Error('Unrecognized or unsafe label.');
      result.terminology[key as Term] = value.trim();
    }
    const [error] = validateTerms(result.terminology);
    if (error) throw Error(error);
  }
  return result;
}

// Reconcile edits at field granularity so cloud updates outside the form survive a save.
export function mergeIdentity(base: WorkspacePreferences, draft: WorkspacePreferences, latest: WorkspacePreferences) {
  const merged = { ...latest, terminology: { ...DEFAULT_PREFERENCES.terminology, ...latest.terminology } };
  const conflicts: string[] = [];
  const patch: Partial<WorkspacePreferences> = {};
  const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
  for (const key of identityFields) {
    if (equal(base[key], draft[key])) continue;
    if (!equal(base[key], latest[key]) && !equal(draft[key], latest[key])) conflicts.push(key);
    Object.assign(merged, { [key]: draft[key] });
    Object.assign(patch, { [key]: draft[key] });
  }
  for (const key of terms) {
    const next = draft.terminology[key];
    if (next === base.terminology[key]) continue;
    const live = latest.terminology[key];
    if (live !== base.terminology[key] && live !== next) conflicts.push(termNames[key]);
    merged.terminology[key] = next;
    patch.terminology = merged.terminology;
  }
  return { merged, patch, conflicts };
}
