import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, CheckSquare, Copy, FilePlus2, Radio, X } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { safeCopyToClipboard } from '../../utils/security';
import { shareSnapshot } from '../relay/relay';
import type { LensMessage } from './conversationHistory';
import { formatReferences, taskDraft } from './lensTools';
import { generateId } from '../../utils/ids';

export function LensSheet({children, label, close, side = 'center', locked}: {
  children: ReactNode; label: string; close: () => void; side?: 'left'|'right'|'center'; locked?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    const original = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (original instanceof HTMLElement && original.isConnected) original.focus({preventScroll: true});
    };
  }, []);
  return (
    <dialog ref={dialog} className={'lens-sheet at-' + side} aria-label={label}
      onCancel={event => {event.preventDefault(); if (!locked) close();}}
      onClick={event => { if (event.target === event.currentTarget && !locked) close(); }}>
      <div className="lens-sheet-inside">
        <button type="button" className="lens-icon lens-close" disabled={locked} onClick={close} aria-label={'Close ' + label}>
          <X size={18} />
        </button>
        {children}
      </div>
    </dialog>
  );
}

type Action = 'note' | 'tasks' | 'cards' | 'relay';
const labels = {note: 'Save as note', tasks: 'Create tasks', cards: 'Draft review cards', relay: 'Share via Relay'};

export function LensActions({answer, question, sourceId, disabled}: {
  answer: LensMessage; question?: string; sourceId?: string; disabled: boolean;
}) {
  const {createItem, createFlashcard, pushToast, tTerm} = useWorkspace();
  const [action, setAction] = useState<Action>();
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const plain = formatReferences(answer.content, answer.citations, true);
  const source = 'Cognitive Lens · ' + (answer.model || 'Groq');
  const taskLines = body.split('\n').map(line => line.trim()).filter(Boolean);
  const saveLabel = 'Save as ' + tTerm('note').toLocaleLowerCase();

  function prepare(kind: Action) {
    setTitle(kind === 'cards' ? question || '' : (question || plain).replace(/[#*\n]/g, ' ').trim().slice(0, 80));
    setBody(kind === 'tasks' ? taskDraft(plain) : plain);
    setError('');
    setAction(kind);
  }

  async function confirm() {
    if (!action || saving || !body.trim()) return;
    setSaving(true);
    setError('');
    try {
      if (action === 'relay') {
        shareSnapshot('Cognitive Lens response', body);
        return;
      }
      if (action === 'cards') {
        await createFlashcard({front: title, back: body, deck: 'Cognitive Lens', itemId: sourceId});
      } else {
        const tasks = action === 'tasks';
        await createItem({
          type: tasks ? 'task' : 'note',
          content: tasks ? taskLines.map(t => '- [ ] ' + t).join('\n') : body,
          checklist: tasks ? taskLines.map(text => ({id: generateId(), text, done: false})) : undefined,
          source, title: title.trim(), tags: ['cognitive-lens'], status: 'active', aiRestricted: true,
        });
      }
      pushToast({tone:'success',message:action === 'cards' ? 'Card added to Recall.' :
        action === 'tasks' ? 'Task checklist saved.' : 'Saved in ' + tTerm('library') + '.'});
      setAction(undefined);
    } catch {
      setError('Could not save. Your draft is still here.');
    } finally { setSaving(false); }
  }

  return <>
    <button onClick={async () => {
      const copy = await safeCopyToClipboard(plain);
      pushToast(copy.ok ? { tone: 'success', message: 'Copied answer.' } :
        {tone: 'warning', message: 'Copy unavailable. Select the answer and copy manually.'});
    }}><Copy size={14} /> Copy</button>
    <button disabled={disabled} onClick={() => prepare('note')}><FilePlus2 size={14} /> {saveLabel}</button>
    <button disabled={disabled} onClick={() => prepare('tasks')}><CheckSquare size={14} /> Create tasks</button>
    <button disabled={disabled} onClick={() => prepare('cards')}><BookOpen size={14} /> Draft review cards</button>
    <button disabled={disabled} onClick={() => prepare('relay')}><Radio size={14} /> Share via Relay</button>
    {action && <LensSheet label={labels[action]} close={() => setAction(undefined)} locked={saving}>
      <form className="lens-write" onSubmit={e => {e.preventDefault(); void confirm();}}>
        <small className="lens-small">{source}</small>
        <h3>{action === 'note' ? saveLabel : labels[action]}</h3>
        {action !== 'relay' && <label>{action === 'cards' ? 'Front' : 'Title'}
          <input required value={title} onChange={e => setTitle(e.target.value)} />
        </label>}
        <label>{action === 'tasks' ? 'Checklist · one task per line' : action === 'cards' ? 'Back' : 'Text'}
          <textarea rows={7} value={body} required onChange={e => setBody(e.target.value)} />
        </label>
        <p>{action === 'relay' ? 'Only the text above will go to the Relay editor. You choose whether to publish it there.' :
          action === 'cards' ? 'Review both sides before adding this card to Recall.' :
          'This independent copy will be excluded from AI retrieval.'}</p>
        {error && <p role="alert">{error}</p>}
        <div className="lens-actions">
          <button className="lens-filled" type="submit" disabled={saving || !body.trim() || (action !== 'relay' && !title.trim())}>
            {saving ? 'Saving…' : action === 'relay' ? 'Continue to Relay' : action === 'cards' ? 'Add to Recall' :
              action === 'tasks' ? 'Save checklist (' + taskLines.length + ')' : 'Save'}
          </button>
          <button type="button" disabled={saving} onClick={() => setAction(undefined)}>Cancel</button>
        </div>
      </form>
    </LensSheet>}
  </>;
}
