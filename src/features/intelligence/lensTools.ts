import type { KnowledgeItem } from '../../types/quivra';
import type { VerifiedCitation } from '../../intelligence/quivraIntelligence';
import type { LensMessage } from './conversationHistory';
import { generateId } from '../../utils/ids';

export type Scope = 'chat' | 'workspace' | 'collection' | 'selected';

export function searchPassages(pool: KnowledgeItem[], query: string, limit = 24) {
  const term = query.toLocaleLowerCase().trim();
  if (!term) return [];
  const matches: {id: string; passage: string; title: string}[] = [];
  for (const item of pool) {
    const i = item.content.toLocaleLowerCase().indexOf(term);
    if (i < 0 && !item.title.toLocaleLowerCase().includes(term) &&
        !item.tags.some(t => t.toLocaleLowerCase().includes(term.replace(/^#/, '')) && term !== '#')) continue;
    const start = Math.max(0, i - 75);
    const end = start + 285;
    matches.push({
      id: item.id, title: item.title,
      passage: (start ? '…' : '') + item.content.slice(start, end) + (item.content.length > end ? '…' : ''),
    });
    if (matches.length === limit) break;
  }
  return matches;
}

export function formatReferences(text: string, citations: VerifiedCitation[] = [], sharing = false) {
  return text.replace(/\[id:([^\]\r\n]+)\]/gi, (_, id: string) => {
    if (sharing) return '';
    const index = citations.findIndex(c => c.id === id);
    return index < 0 ? '[unverified]' : '[' + (index + 1) + ']';
  });
}

export function prepareTurn(messages: LensMessage[], content: string, replaceLast: boolean) {
  const last = messages.at(-1);
  const previous = messages.at(-2);
  const replacing = replaceLast && last?.role === 'assistant' && previous?.role === 'user';
  const question: LensMessage = { id: replacing ? previous.id : generateId(), role: 'user', content };
  const answer: LensMessage = { id: replacing ? last.id : generateId(), role: 'assistant', content: '' };
  return { previous: replacing ? messages.slice(0, -2) : messages, question, answer };
}

// Never carry an old answer (or its paired question) into a narrower source scope.
export function safeHistory(messages: LensMessage[], allowed: Set<string>) {
  const history: Array<{role: LensMessage['role']; content: string}> = [];
  for (let i = 1; i < messages.length; i++) {
    const q = messages[i - 1], a = messages[i];
    if (q.role !== 'user' || a.role !== 'assistant' || a.citations?.some(c => !allowed.has(c.id))) continue;
    history.push({role: q.role, content: q.content}, {role: a.role, content: a.content});
  }
  return history.slice(-6);
}

export function taskDraft(text: string) {
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const bullets = lines.filter(line => /^(?:[-*+]|\d+[.)])\s+/.test(line));
  return (bullets.length ? bullets : lines.slice(0, 1))
    .map(line => line.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/, '').replaceAll('**', '').trim())
    .filter(Boolean).join('\n');
}
