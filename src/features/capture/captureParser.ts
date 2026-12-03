import type { ChecklistItem, KnowledgeType } from '../../types/quivra';
import { generateId } from '../../utils/ids';
import { validateExternalUrl } from '../../utils/security';

export interface ParsedCaptureInput {
  slashType?: KnowledgeType;
  suggestedType?: KnowledgeType;
  suggestionReason?: string;
  title: string;
  content: string;
  url?: string;
  tags: string[];
  collectionHint?: string;
  dateHint?: string;
  checklist?: ChecklistItem[];
}

const SLASH_COMMAND_MAP: Record<string, KnowledgeType> = {
  '/note': 'note',
  '/idea': 'idea',
  '/link': 'link',
  '/task': 'task',
  '/snippet': 'snippet',
  '/journal': 'journal',
  '/ref': 'reference',
  '/reference': 'reference',
  '/quote': 'quote',
  '/question': 'question',
  '/doc': 'document',
  '/document': 'document',
};

const CODE_HEURISTIC = /(```[\s\S]*```|^\s*(const|let|var|function|import|export|class|def|async|SELECT|CREATE|curl|git|npm)\b|=>|;\s*$|{\s*\n[\s\S]*\n\s*})/m;
const URL_ONLY_HEURISTIC = /^(https?:\/\/[^\s]+)$/i;
const CONTAINS_URL_HEURISTIC = /(https?:\/\/[^\s]+)/i;
const CHECKLIST_HEURISTIC = /^\s*[-*]\s+\[[ xX]\]\s+.+/m;

export function parseQuickCaptureInput(rawInput: string, manualTagsRaw = '', manualUrlRaw = ''): ParsedCaptureInput {
  let working = rawInput.trim();
  let slashType: KnowledgeType | undefined;

  const firstTokenMatch = working.match(/^(\/[a-zA-Z]+)\s*/);
  if (firstTokenMatch) {
    const cmd = firstTokenMatch[1].toLowerCase();
    if (cmd in SLASH_COMMAND_MAP) {
      slashType = SLASH_COMMAND_MAP[cmd];
      working = working.slice(firstTokenMatch[0].length).trim();
    }
  }

  // Extract inline #tags (not markdown headings like # Heading)
  const extractedTags = new Set<string>(
    manualTagsRaw
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  );
  working = working.replace(/(^|\s)#([a-zA-Z][a-zA-Z0-9_-]{1,30})/g, (_, lead: string, tag: string) => {
    extractedTags.add(tag.toLowerCase());
    return lead;
  });

  // Extract @collection hint (single token or quoted)
  let collectionHint: string | undefined;
  working = working.replace(/(^|\s)@"([^"]+)"|(^|\s)@([a-zA-Z0-9_-]{2,32})/g, (match, _l1, quoted, _l2, plain) => {
    if (!collectionHint) {
      collectionHint = (quoted ?? plain ?? '').trim();
      return ' ';
    }
    return match;
  });

  // Extract !YYYY-MM-DD date hint
  let dateHint: string | undefined;
  working = working.replace(/(^|\s)!(\d{4}-\d{2}-\d{2})\b/g, (match, lead: string, date: string) => {
    if (!dateHint) {
      dateHint = date;
      return lead;
    }
    return match;
  });

  working = working.replace(/[ \t]{2,}/g, ' ').trim();

  // Detect URL
  let detectedUrl: string | undefined;
  if (manualUrlRaw.trim()) {
    const check = validateExternalUrl(manualUrlRaw.trim());
    if (check.valid) detectedUrl = check.sanitizedUrl;
  } else {
    const urlMatch = working.match(CONTAINS_URL_HEURISTIC);
    if (urlMatch) {
      const check = validateExternalUrl(urlMatch[1]);
      if (check.valid) detectedUrl = check.sanitizedUrl;
    }
  }

  // Extract checklist lines if present
  const checklist: ChecklistItem[] = [];
  for (const line of working.split(/\r?\n/)) {
    const m = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (m) {
      checklist.push({
        id: generateId('chk'),
        done: m[1].toLowerCase() === 'x',
        text: m[2].trim(),
      });
    }
  }

  // Auto-suggest type
  let suggestedType: KnowledgeType | undefined;
  let suggestionReason: string | undefined;

  if (!slashType) {
    if (URL_ONLY_HEURISTIC.test(working) || (detectedUrl && working.length < 140 && !CODE_HEURISTIC.test(working))) {
      suggestedType = 'link';
      suggestionReason = 'Detected web URL';
    } else if (CHECKLIST_HEURISTIC.test(working)) {
      suggestedType = 'task';
      suggestionReason = 'Detected checklist items';
    } else if (CODE_HEURISTIC.test(working)) {
      suggestedType = 'snippet';
      suggestionReason = 'Detected code syntax';
    } else if (/^>\s+/.test(working) || /^["“].+["”]\s*[-—]/.test(working)) {
      suggestedType = 'quote';
      suggestionReason = 'Detected quotation pattern';
    } else if (working.endsWith('?') && working.split(/\r?\n/).length <= 2) {
      suggestedType = 'question';
      suggestionReason = 'Detected inquiry question';
    }
  }

  const lines = working.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let title = lines[0] ?? 'Untitled Capture';
  title = title.replace(/^#+\s*/, '').replace(/^[-*]\s+\[[ xX]\]\s*/, '');
  if (title.length > 76) {
    title = `${title.slice(0, 73)}…`;
  }
  if (!title && detectedUrl) {
    title = detectedUrl.replace(/^https?:\/\//, '').slice(0, 64);
  }

  return {
    slashType,
    suggestedType,
    suggestionReason,
    title: title || 'Quick Capture',
    content: working,
    url: detectedUrl,
    tags: Array.from(extractedTags),
    collectionHint,
    dateHint,
    checklist: checklist.length > 0 ? checklist : undefined,
  };
}
