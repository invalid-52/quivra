import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowUpRight, Bookmark, Clock3, Network, X } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import type { ContextCapsule, EditorMode } from '../../types/quivra';
import {
  availableSource, clearPlace, pairId, pendingPlace, pickConnection, queuePlace,
  readPlace, resolveSources, savePlace, type Place,
} from './threadState';
import './threads.css';

const day = 86_400_000;

export function ResumeThread({capsule}: {capsule: ContextCapsule}) {
  const {items, authUser, activateCapsule, selectItem, setDestination, pushToast} = useWorkspace();
  const owner = authUser?.id ?? 'guest';
  const sources = resolveSources(capsule, items);
  const available = sources.filter(s => s !== null);
  const saved = readPlace(owner, capsule.id);
  const missing = available.length !== sources.length;
  async function resume() {
    if (!available.length) return;
    const place = saved ?? (capsule.icon === 'route' ? {
      view: 'atlas' as const, perspective: 'constellation' as const, suggestions: false, membership: false,
    } : null);
    try {
      await activateCapsule(capsule.id);
      if (place && (!missing || place.view === 'atlas')) {
        queuePlace(owner, available.map(i => i.id), place, capsule.id);
      }
      if (place?.view === 'atlas') setDestination('atlas');
      else selectItem(available[0].id, {openInStudio: true});
    } catch {
      pushToast({tone: 'error', message: 'Unable to open this thread. Please try again.'});
    }
  }
  return (
    <div className="thread-resume">
      {missing && <small>Source unavailable</small>}
      {!missing && saved?.next && <p>{saved.next}</p>}
      {!!available.length && (
        <button className="btn btn-sm" type="button" onClick={() => void resume()}>
          {capsule.icon === 'route' ? 'Resume trail' : 'Resume thread'} <ArrowUpRight size={14} />
        </button>
      )}
    </div>
  );
}

interface PauseProps {
  mode: EditorMode;
  setMode: (mode: EditorMode) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}

function scrollPanel() {
  return document.getElementById('main-content');
}

export function PauseThread({mode, setMode, textareaRef}: PauseProps) {
  const {authUser, selectedItemId, items, preferences, capsules, createCapsule, pushToast} = useWorkspace();
  const owner = authUser?.id ?? 'guest';
  const current = items.find(i => i.id === selectedItemId && availableSource(i));
  const active = capsules.find(c => c.id === preferences.activeCapsuleId);
  const [ids, setIds] = useState<string[]>([]);
  const [openDialog, setOpenDialog] = useState(false);
  const [next, setNext] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const marker = useRef<Place | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [resume] = useState(() => pendingPlace(owner, 'studio'));

  useEffect(() => {
    if (!resume || resume.owner !== owner || resume.itemIds[0] !== selectedItemId ||
        pendingPlace(owner, 'studio') !== resume) return;
    const place = resume.place;
    if (place.view !== 'studio') return;
    if (mode !== place.mode) { setMode(place.mode); return; }
    const frame = requestAnimationFrame(() => {
      const editor = textareaRef.current;
      if (editor) {
        editor.focus({preventScroll: true});
        editor.setSelectionRange(place.selectionStart, place.selectionEnd);
        editor.scrollTop = place.editorScroll;
      }
      window.scrollTo({top: place.windowScroll, behavior: 'instant'});
      const panel = scrollPanel();
      if (panel) panel.scrollTop = place.paneScroll;
      clearPlace(resume);
    });
    return () => cancelAnimationFrame(frame);
  }, [mode, owner, resume, selectedItemId, setMode, textareaRef]);

  if (!current) return null;
  function open() {
    if (!current) return;
    const editor = textareaRef.current;
    marker.current = {
      view: 'studio', mode, selectionStart: editor?.selectionStart ?? 0,
      selectionEnd: editor?.selectionEnd ?? 0, editorScroll: editor?.scrollTop ?? 0,
      windowScroll: Math.max(0, window.scrollY), paneScroll: Math.max(0, scrollPanel()?.scrollTop ?? 0),
    };
    setName('Reading thread · ' + new Date().toLocaleDateString());
    setIds([current.id, ...(active?.itemIds ?? []).filter(id => id !== current.id)]);
    setNext('');
    setError('');
    setOpenDialog(true);
    dialog.current?.showModal();
  }

  async function pause() {
    if (!marker.current || !name.trim() || !current || busy) return;
    const place = {...marker.current, next: next.trim()};
    setBusy(true);
    try {
      const itemIds = resolveSources({itemIds: ids}, items).flatMap(item => item ? [item.id] : []);
      if (itemIds[0] !== current.id) {
        setError('This note changed. Close the dialog and try again.');
        return;
      }
      const capsule = await createCapsule({name, description: '', icon: 'bookmark', color: '#194ca0', itemIds});
      const ok = savePlace(owner, capsule.id, place);
      dialog.current?.close();
      pushToast(ok ? {tone: 'success', message: 'Thread saved. Resume from Today or Context Capsules.'}
        : {tone: 'warning', message: 'Capsule saved. This device could not store your position or next step.'});
    } catch {
      setError('The thread could not be saved. Check device storage and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-sm" onClick={open}><Bookmark size={15} /> Pause here</button>
      <dialog className="thread-dialog" aria-label="Pause here" ref={dialog} onClose={() => setOpenDialog(false)}>
        <form onSubmit={e => {e.preventDefault(); void pause();}}>
          <div className="thread-row">
            <h3>Pause here</h3>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => dialog.current?.close()}><X size={18}/></button>
          </div>
          <p>Save references in a Context Capsule. Your reading position and next step stay on this device.</p>
          <label>Thread name<input className="input" required maxLength={100} value={name} onChange={e => setName(e.target.value)}/></label>
          <label>Next step (optional)<textarea className="textarea" rows={2} maxLength={500} value={next} onChange={e => setNext(e.target.value)}/></label>
          <fieldset>
            <legend>Sources</legend>
            <label><input type="checkbox" checked disabled />{current.title}</label>
            {openDialog && items.filter(i => availableSource(i) && i.id !== current.id).map(i =>
              <label key={i.id}>
                <input type="checkbox" checked={ids.includes(i.id)}
                  onChange={e => setIds(e.target.checked ? [...ids, i.id] : ids.filter(id => id !== i.id))}/>
                {i.title}
              </label>)}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>Save thread</button>
        </form>
      </dialog>
    </>
  );
}

interface Discovery {
  optOut: boolean;
  snoozeUntil: number;
  dismissed: string[];
}

function readDiscovery(key: string): Discovery {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (value && typeof value.optOut === 'boolean' && Number.isFinite(value.snoozeUntil) &&
        Array.isArray(value.dismissed) && value.dismissed.every((id: unknown) => typeof id === 'string')) return value;
  } catch { /* No local history yet. */ }
  return {optOut: false, snoozeUntil: 0, dismissed: []};
}

export function Connections() {
  const {authUser} = useWorkspace();
  const owner = authUser?.id ?? 'guest';
  return <ThreadList key={owner} owner={owner} />;
}

function ThreadList({owner}: {owner: string}) {
  const {capsules, items, links, preferences, createFlashcard, createLink, selectItem, setDestination, pushToast, tTerm} = useWorkspace();
  const key = 'quivra-rediscovery:' + owner;
  const [prefs, setPrefs] = useState(() => readDiscovery(key));
  const [ends, setEnds] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [working, setWorking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const recent = capsules.filter(c => c.icon === 'route' || c.icon === 'bookmark').sort((a,b) => b.updatedAt - a.updatedAt)[0];
  const dismissed = useMemo(() => new Set([...preferences.dismissedSuggestions, ...prefs.dismissed]),
    [preferences.dismissedSuggestions, prefs.dismissed]);
  const pair = useMemo(() => pickConnection(items, links, dismissed, preferences.synapseEnabled),
    [items, links, dismissed, preferences.synapseEnabled]);
  const inactive = prefs.optOut || prefs.snoozeUntil > now;
  const [cutoff] = useState(() => Date.now() - 7 * day);
  const old = useMemo(() => inactive ? null : pickConnection(items, links, dismissed, preferences.synapseEnabled, cutoff),
    [items, links, dismissed, preferences.synapseEnabled, inactive, cutoff]);

  useEffect(() => {
    if (!ends) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= ends) setEnds(0);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [ends]);

  function change(patch: Partial<Discovery>) {
    const updated = {...prefs, ...patch};
    setPrefs(updated);
    try { localStorage.setItem(key, JSON.stringify(updated)); }
    catch { pushToast({tone: 'warning', message: 'This choice lasts until you leave Today.'}); }
  }

  function dismiss(id: string) {
    change({dismissed: [...prefs.dismissed.slice(-199), id]});
  }

  function snooze() {
    dialog.current?.close();
    setEnds(0);
    change({snoozeUntil: Date.now() + day});
  }

  async function act() {
    if (working || !old) return;
    setWorking(true);
    try {
      if (old.saved) {
        await createFlashcard({front: old.anchor.title, back: old.anchor.content.slice(0, 1200) || old.other.title,
          itemId: old.anchor.id, deck: 'Rediscovery'});
      } else {
        await createLink(old.anchor.id, old.other.id, 'relates-to');
      }
      pushToast({tone: 'success', message: old.saved ? 'Card added to Recall.' : 'Connection saved.'});
      snooze();
    } catch {
      pushToast({tone: 'error', message: 'Unable to save. Check your device storage.'});
    } finally { setWorking(false); }
  }

  const seconds = Math.max(0, Math.ceil((ends - now) / 1000));
  return (
    <section className="paper-threads" aria-label="Connections and threads">
      <h2>One connection</h2>
      {pair ? <div className="thread-pair">
        <div className="thread-row">
          <span className="thread-eyebrow"><Network size={16}/> {pair.saved ? 'Saved link' : 'Shared thread'}</span>
          <button className="icon-btn" type="button" onClick={() => dismiss(pairId(pair.anchor.id, pair.other.id))}
            aria-label="Dismiss connection" title="Dismiss connection"><X size={16}/></button>
        </div>
        <div className="thread-trace">
          <button type="button" onClick={() => selectItem(pair.anchor.id, {openInStudio: true})}>{pair.anchor.title}</button>
          <span>{pair.reason}</span>
          <button type="button" onClick={() => selectItem(pair.other.id, {openInStudio: true})}>{pair.other.title}</button>
        </div>
        <button type="button" className="thread-action" onClick={() => {
          queuePlace(owner, [pair.anchor.id, pair.other.id], {view: 'atlas', perspective: 'constellation',
            membership: false, suggestions: !pair.saved});
          setDestination('atlas');
        }}>Trace in {tTerm('atlas')} <ArrowUpRight size={16}/></button>
      </div> : <p>{preferences.synapseEnabled ? 'Give two notes the same tag or save a link between them.' : 'Connect two notes in your atlas to see them here.'}</p>}
      {recent && <div className="thread-latest">
        <span className="thread-eyebrow"><Bookmark size={15}/> Pick up a thread</span>
        <strong>{recent.name}</strong>
        <ResumeThread capsule={recent}/>
      </div>}
      {!inactive && old && <div className="thread-row">
        <button type="button" className="thread-action" onClick={() => {
          setNow(Date.now()); setEnds(Date.now() + 300000); dialog.current?.showModal();
        }}><Clock3 size={16}/> Rediscover for 5 minutes</button>
        <button className="icon-btn" aria-label="Dismiss rediscovery" onClick={snooze}><X size={15}/></button>
      </div>}
      <details>
        <summary>Discovery preferences</summary>
        <label><input type="checkbox" checked={!prefs.optOut} onChange={e => change({optOut: !e.target.checked})}/> Suggest a five-minute session for notes untouched for a week.</label>
        {(prefs.dismissed.length > 0 || prefs.snoozeUntil > now) && (
          <button className="thread-action" onClick={() => change({snoozeUntil: 0, dismissed: []})}>Restore dismissed connections</button>
        )}
      </details>
      <dialog ref={dialog} className="thread-dialog" aria-label="Rediscover" onClose={() => setEnds(0)}>
        <div className="thread-row">
          <span className="thread-eyebrow"><Clock3 size={16}/> Rediscover · {ends ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0') : 'Time is up'}</span>
          <button className="icon-btn" aria-label="End session" onClick={() => dialog.current?.close()}><X size={18}/></button>
        </div>
        {old ? <>
          <p>Last opened {new Date(old.anchor.accessedAt).toLocaleDateString()}</p>
          <h3>{old.anchor.title}</h3><p>{old.anchor.content.slice(0, 600)}</p>
          <b>{old.reason}</b>
          <h3>{old.other.title}</h3><p>{old.other.content.slice(0, 400)}</p>
          <div className="thread-row">
            <button type="button" className="btn btn-primary" disabled={working} onClick={() => void act()}>
              {old.saved ? 'Add first note to Recall' : 'Link these notes'}
            </button>
            <button type="button" className="btn" onClick={snooze}>Snooze for a day</button>
          </div>
        </> : <p>Source unavailable</p>}
      </dialog>
    </section>
  );
}
