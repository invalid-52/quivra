import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, Download, Folder, Inbox, Network, Plus, RotateCcw, Undo2, Upload } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { applyThemeToDocument, readableAccent, readPreset } from '../../utils/theme';
import { BUILTIN_TYPE_META, DEFAULT_PREFERENCES, THEME_PRESETS } from '../../utils/defaults';
import { destinationLabels, exportTheme, languagePresets, mergeIdentity, parseLabelChanges, readTheme, termNames, terms, validLabel, validateTerms } from '../../utils/personalLanguage';
import type { TerminologyMap, WorkspacePreferences } from '../../types/quivra';
import './identity.css';

const scenes = { tide: 'Paper tide', ridge: 'The ascent', bloom: 'In bloom' };
const controls = [
  ['density', 'Spacing', {compact: 'Compact', balanced: 'Balanced', spacious: 'Spacious'}],
  ['fontScale', 'Font scale', {sm: 'Small', md: 'Standard', lg: 'Large'}],
  ['editorWidth', 'Editor width', {narrow: 'Narrow', standard: 'Standard', wide: 'Wide'}],
  ['motionIntensity', 'Motion', {full: 'Full', subtle: 'Subtle', reduced: 'Reduced'}],
  ['defaultEditorMode', 'Open editor in', {edit: 'Edit', split: 'Split view', preview: 'Read'}],
  ['fontFamily', 'Typography', {atlas: 'Playfair & DM Sans', editorial: 'Editorial serif', mono: 'JetBrains Mono'}],
  ['cardStyle', 'Surfaces', {editorial: 'Editorial', minimal: 'Minimal', topographic: 'Topographic'}],
] as const;

function Preview({ draft }: {draft: WorkspacePreferences}) {
  const names = draft.terminology;
  return (
    <aside className="identity-proof" aria-label="Live preview">
      <div className="identity-caption">Live preview</div>
      <div className="identity-print">
        <img src={`/assets/art/${draft.scene}-960.webp`} alt="" />
        <div><strong>{draft.workspaceName}<i>.</i></strong><p>{draft.welcomeMessage}</p></div>
      </div>
      <div className="identity-sample">
        <div>
          <span><Inbox size={15}/>{names.inbox}</span>
          <span><Folder size={15}/>{names.library}</span>
          <span><Network size={15}/>{names.atlas}</span>
          <span>{names.collections}</span>
          <span>{names.ideas}</span>
        </div>
        <div>
          <strong>{names.library}</strong>
          <span>No {names.notes} yet.</span>
          <span className="identity-example-action">New {names.note}</span>
          <small>{names.assistant} · Cognitive Lens</small>
        </div>
      </div>
    </aside>
  );
}

export function IdentityStudioView() {
  const { authUser } = useWorkspace();
  return <IdentityForm key={authUser?.id ?? 'guest'} />;
}

function IdentityForm() {
  const { preferences, updatePreferences, pushToast } = useWorkspace();
  const [base, setBase] = useState(preferences);
  const [edits, setEdits] = useState(preferences);
  const [rename, setRename] = useState('');
  const [undo, setUndo] = useState<TerminologyMap[]>([]);
  const [saving, setSaving] = useState(false);
  const [typeName, setTypeName] = useState('');
  const [typePlural, setTypePlural] = useState('');
  const [typeColor, setTypeColor] = useState('#194ca0');
  const importField = useRef<HTMLInputElement>(null);
  const lastInput = useRef<string | null>(null);
  const { merged: draft, conflicts, patch } = useMemo(() => mergeIdentity(base, edits, preferences), [base, edits, preferences]);
  const dirty = Object.keys(patch).length > 0;
  const preview = parseLabelChanges(rename, draft.terminology);
  const preset = readPreset(draft.themePreset);
  const ink = readableAccent(preset, draft.accentOverride);
  const dark = preset.mode === 'dark';
  const names = destinationLabels(draft.terminology);
  const errors = validateTerms(draft.terminology);
  if (!validLabel(draft.workspaceName, 90)) errors.push('Give your workspace a plain text name.');
  if (!validLabel(draft.welcomeMessage, 200)) errors.push('Write a welcome phrase in plain text.');

  useEffect(() => {
    if (!dirty) {
      setBase(preferences);
      setEdits(preferences);
    }
  }, [dirty, preferences]);

  useEffect(() => {
    applyThemeToDocument(draft);
    return () => applyThemeToDocument(preferences);
  }, [draft, preferences]);

  const change = (fields: Partial<WorkspacePreferences>) => {
    const next = { ...edits, ...fields };
    if (fields.terminology) {
      next.terminology = { ...edits.terminology };
      for (const key of terms) {
        if (draft.terminology[key] !== fields.terminology[key]) next.terminology[key] = fields.terminology[key];
      }
    }
    setEdits(next);
  };

  const remember = (key?: string) => {
    if (!key || key !== lastInput.current) setUndo((list) => [...list.slice(-19), draft.terminology]);
    lastInput.current = key ?? null;
  };

  const setLabels = (labels: TerminologyMap, key?: string) => {
    remember(key);
    change({ terminology: labels });
  };

  const cancel = () => {
    setBase(preferences);
    setEdits(preferences);
    setUndo([]);
    setRename('');
    setTypeName('');
    setTypePlural('');
    setTypeColor('#194ca0');
    lastInput.current = null;
    applyThemeToDocument(preferences);
  };

  const apply = async () => {
    if (!dirty || saving || errors.length || conflicts.length || rename.trim()) return;
    const clean = { ...patch };
    if (clean.workspaceName) clean.workspaceName = clean.workspaceName.trim();
    if (clean.welcomeMessage) clean.welcomeMessage = clean.welcomeMessage.trim();
    if (clean.terminology) {
      clean.terminology = { ...clean.terminology };
      for (const key of terms) clean.terminology[key] = clean.terminology[key].trim();
    }
    setSaving(true);
    try {
      const saved = await updatePreferences(clean);
      if (!saved) return;
      if (clean.scene) {
        try { localStorage.setItem('quivra-print', clean.scene); } catch { /* The workspace preference is still saved. */ }
      }
      const committed = { ...draft, ...clean };
      setBase(committed);
      setEdits(committed);
      setUndo(clean.terminology ? [preferences.terminology] : []);
      lastInput.current = null;
      pushToast({tone: 'success', message: 'Preferences saved on this device.'});
    } catch {
      pushToast({tone: 'error', message: 'Your changes could not be saved. Try again.'});
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const file = new Blob([JSON.stringify(exportTheme(draft), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quivra-identity-${preset.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 64 * 1024) throw Error('Choose a theme smaller than 64 KiB.');
      const next = readTheme(JSON.parse(await file.text()), draft);
      remember();
      setEdits({ ...edits, ...mergeIdentity(draft, next, draft).patch });
      pushToast({tone: 'info', message: 'Preview loaded. Apply Changes to keep this theme.'});
    } catch (error) {
      pushToast({tone: 'error', message: error instanceof Error && !(error instanceof SyntaxError) ? error.message : 'Unable to read this theme file.'});
    }
  };

  const move = (i: number, by: -1 | 1) => {
    const navOrder = [...draft.navOrder];
    const other = i + by;
    if (other < 0 || other >= navOrder.length) return;
    [navOrder[i], navOrder[other]] = [navOrder[other], navOrder[i]];
    change({ navOrder });
  };

  const addType = () => {
    const label = typeName.trim();
    const plural = typePlural.trim();
    const id = label.normalize().toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    if (!validLabel(label) || !validLabel(plural) || !id || id in BUILTIN_TYPE_META || draft.customTypes.some(t => t.id === id)) {
      pushToast({ tone: 'warning', message: 'Enter a unique type name and its plural in plain text.' });
      return;
    }
    change({customTypes: [...draft.customTypes, { id, label, pluralLabel: plural, color: typeColor, icon: 'note', placeholder: `Capture ${label}…` }]});
    setTypeName('');
    setTypePlural('');
  };

  return (
    <div className="identity">
      <div className="identity-title">
        <div><div className="identity-caption">Personalize</div><h2>Identity Studio<span>.</span></h2></div>
        <div className="identity-tools">
          <button type="button" onClick={() => importField.current?.click()}><Upload size={15}/>Import theme</button>
          <input hidden ref={importField} type="file" accept="application/json,.json" aria-label="Theme file" onChange={(event) => {
            void handleImport(event.target.files?.[0]);
            event.target.value = '';
          }} />
          <button type="button" onClick={handleExport} disabled={Boolean(errors.length)}><Download size={15}/>Export theme</button>
        </div>
      </div>

      <div className="identity-actions">
        <small role="status">{saving ? 'Saving…' : rename.trim() ? 'Review the rename below' : dirty ? 'Unsaved preview' : 'Current preferences'}</small>
        <button type="button" className="btn" disabled={saving} onClick={cancel}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={!dirty || saving || !!errors.length || !!conflicts.length || !!rename.trim()} onClick={() => void apply()}>
          <Check size={15}/> Apply Changes
        </button>
      </div>

      {conflicts.length > 0 && <div role="alert" className="identity-warning">
        <p>A different version arrived while you were editing {conflicts.join(', ')}. Choose which changes to preview.</p>
        <button type="button" className="btn" onClick={() => { setBase(preferences); setEdits(draft); }}>Keep my edits</button>
        <button type="button" className="btn" onClick={cancel}>Load latest settings</button>
      </div>}

      <div className="identity-body">
        <div className="identity-fields">
          <section aria-labelledby="workspace-personalization">
            <h3 id="workspace-personalization"><small>01</small> Your workspace</h3>
            <div className="identity-pair">
              <label>Workspace name<input value={draft.workspaceName} maxLength={90} onChange={e => change({ workspaceName: e.target.value })}/></label>
              <label>Welcome phrase<input value={draft.welcomeMessage} maxLength={200} onChange={e => change({ welcomeMessage: e.target.value })}/></label>
            </div>
            <fieldset><legend>Illustration</legend>
              <div className="identity-scenes">
                {(Object.keys(scenes) as WorkspacePreferences['scene'][]).map(scene => (
                  <button key={scene} type="button" aria-pressed={draft.scene === scene} onClick={() => change({ scene })}>
                    <img src={`/assets/art/${scene}-portrait.webp`} alt="" loading="lazy" />
                    <span>{scenes[scene]}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset><legend>Workspace palette</legend>
              <div className="identity-palettes">
                {Object.values(THEME_PRESETS).map(p => <button key={p.id} type="button" title={p.description}
                  aria-pressed={p.id === draft.themePreset} onClick={() => change({themePreset: p.id, accentOverride: undefined})}>
                  <span>{p.swatch.map(s => <i key={s} style={{backgroundColor:s}} />)}</span>{p.name}
                </button>)}
              </div>
            </fieldset>
            <fieldset><legend>Accent ink</legend>
              <div className="identity-inks">
                {([['Default', undefined], ['Vermilion', dark ? '#ff9674' : '#b7391e'], ['Cobalt', dark ? '#91c2ff' : '#134baf'], ['Pine', dark ? '#85ddc1' : '#00654f']] as const).map(([name, color]) =>
                  <button key={name} type="button" aria-pressed={draft.accentOverride === color} onClick={() => change({accentOverride: color})}>
                    <i style={{backgroundColor:color ?? preset.vars['--accent-primary']}}/>{name}
                  </button>
                )}
                <label>Custom<input type="color" value={draft.accentOverride ?? ink} onChange={e => change({accentOverride:e.target.value})}/></label>
              </div>
              {draft.accentOverride && draft.accentOverride.toLowerCase() !== ink && <p>Using {ink} for accessible contrast.</p>}
            </fieldset>
          </section>

          <section aria-labelledby="personal-language">
            <h3 id="personal-language"><small>02</small> Personal language</h3>
            <p>Start with a vocabulary, then edit any label. Your notes and saved links stay the same.</p>
            <div className="identity-presets">
              {Object.entries(languagePresets).map(([key, labels]) => (
                <button type="button" key={key} className="btn" aria-pressed={terms.every(k => labels[k] === draft.terminology[k])}
                  onClick={() => setLabels(labels)}>{key}</button>
              ))}
            </div>
            <div className="identity-rename">
              <label>Quick rename<input maxLength={800} value={rename} onChange={e => setRename(e.target.value)}
                placeholder="Library = Vault, Atlas = Constellations, Ideas = Sparks" /></label>
              {rename.trim() && <>
                <div aria-live="polite">
                  {preview.errors.map((error,i) => <p key={i} className="identity-warning">{error}</p>)}
                  {preview.changes.map(c => <div className="identity-diff" key={c.key + c.after}>
                    <span>{termNames[c.key]}</span><del>{c.before}</del><ArrowRight size={14}/><strong>{c.after}</strong>
                  </div>)}
                </div>
                <div className="identity-tools">
                  <button type="button" disabled={!!preview.errors.length || !preview.changes.length}
                    onClick={() => { setLabels(preview.next); setRename(''); }}><Check size={15}/>Use these labels</button>
                  <button type="button" onClick={() => setRename('')}>Clear</button>
                </div>
              </>}
            </div>
            <div className="identity-pair">
              {terms.map(key => <label key={key}>{termNames[key]}<input maxLength={64}
                value={draft.terminology[key]} onBlur={() => { lastInput.current = null; }}
                onChange={e => setLabels({ ...draft.terminology, [key]:e.target.value }, key)} /></label>)}
            </div>
            <div className="identity-tools">
              <button type="button" disabled={!undo.length} onClick={() => {
                const last = undo[undo.length-1];
                if (last) change({ terminology:last });
                setUndo(undo.slice(0,-1));
              }}><Undo2 size={15}/>Undo labels</button>
              <button type="button" onClick={() => setLabels(DEFAULT_PREFERENCES.terminology)}><RotateCcw size={15}/>Reset labels</button>
            </div>
          </section>

          <section aria-labelledby="reading-preferences">
            <h3 id="reading-preferences"><small>03</small> Reading &amp; writing</h3>
            <div className="identity-pair">
              {controls.map(([key, label, options]) => <label key={key}>{label}
                <select value={draft[key]} onChange={e => change({[key]:e.target.value})}>
                  {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>)}
              <label className="identity-check"><input type="checkbox" checked={draft.showTopographicBg}
                onChange={e => change({ showTopographicBg:e.target.checked })}/>Topographic contours</label>
            </div>
          </section>

          <section aria-labelledby="knowledge-types">
            <h3 id="knowledge-types"><small>04</small> Custom types</h3>
            <div className="identity-pair">
              <label>Singular name<input maxLength={64} value={typeName} placeholder="Experiment" onChange={e => setTypeName(e.target.value)} /></label>
              <label>Plural name<input maxLength={64} value={typePlural} placeholder="Experiments" onChange={e => setTypePlural(e.target.value)} /></label>
            </div>
            <div className="identity-tools">
              <label>Color<input type="color" value={typeColor} onChange={e => setTypeColor(e.target.value)}/></label>
              <button type="button" onClick={addType} disabled={!typeName.trim() || !typePlural.trim()}><Plus size={15}/>Add type</button>
            </div>
            {draft.customTypes.map(type => <div key={type.id} className="identity-kind"><i style={{backgroundColor:type.color}}/>{type.label} · {type.pluralLabel}</div>)}
          </section>

          <section aria-labelledby="navigation-order">
            <h3 id="navigation-order"><small>05</small> Navigation order</h3>
            <ol>{draft.navOrder.map((id, index) => <li key={id}>
              <span>{names[id]}</span>
              <button type="button" aria-label={`Move ${names[id]} up`} disabled={index === 0} onClick={() => move(index,-1)}><ArrowUp size={16}/></button>
              <button type="button" aria-label={`Move ${names[id]} down`} disabled={index === draft.navOrder.length-1} onClick={() => move(index,1)}><ArrowDown size={16}/></button>
            </li>)}</ol>
          </section>
          {errors.length > 0 && <div className="identity-warning" role="alert">{errors.map((error,i) => <p key={i}>{error}</p>)}</div>}
        </div>
        <Preview draft={draft} />
      </div>
    </div>
  );
}
