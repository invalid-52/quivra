import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Download, Palette, Plus, RotateCcw, Upload } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { applyThemeToDocument } from '../../utils/theme';
import { DEFAULT_PREFERENCES, THEME_PRESETS } from '../../utils/defaults';
import type {
  CardStyle,
  DensityMode,
  EditorMode,
  FontFamilyChoice,
  FontScale,
  MotionIntensity,
  ThemePresetId,
  WorkspacePreferences,
} from '../../types/quivra';

export function IdentityStudioView() {
  const { preferences, updatePreferences, pushToast } = useWorkspace();
  const [draft, setDraft] = useState<WorkspacePreferences>(preferences);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeColor, setNewTypeColor] = useState('#69E6CF');

  useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  // Live preview without committing until user saves (or restores on unmount)
  useEffect(() => {
    applyThemeToDocument(draft);
    return () => {
      applyThemeToDocument(preferences);
    };
  }, [draft, preferences]);

  const handleApply = async () => {
    await updatePreferences(draft);
    pushToast({ tone: 'success', message: 'Identity & appearance settings saved.' });
  };

  const handleExportTheme = () => {
    const payload = {
      format: 'quivra-theme-preset',
      themePreset: draft.themePreset,
      accentOverride: draft.accentOverride,
      fontFamily: draft.fontFamily,
      fontScale: draft.fontScale,
      density: draft.density,
      cardStyle: draft.cardStyle,
      showTopographicBg: draft.showTopographicBg,
      terminology: draft.terminology,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quivra-identity-${draft.themePreset}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportTheme = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<WorkspacePreferences> & { format?: string };
      if (parsed.format !== 'quivra-theme-preset') {
        pushToast({ tone: 'error', message: 'Invalid theme configuration file.' });
        return;
      }
      setDraft((prev) => ({
        ...prev,
        themePreset: parsed.themePreset ?? prev.themePreset,
        accentOverride: parsed.accentOverride,
        fontFamily: parsed.fontFamily ?? prev.fontFamily,
        fontScale: parsed.fontScale ?? prev.fontScale,
        density: parsed.density ?? prev.density,
        cardStyle: parsed.cardStyle ?? prev.cardStyle,
        showTopographicBg: parsed.showTopographicBg ?? prev.showTopographicBg,
        terminology: parsed.terminology ? { ...prev.terminology, ...parsed.terminology } : prev.terminology,
      }));
      pushToast({ tone: 'info', message: 'Theme preview loaded. Click Apply Changes to save.' });
    } catch {
      pushToast({ tone: 'error', message: 'Unable to parse theme JSON.' });
    }
  };

  const moveNav = (idx: number, dir: -1 | 1) => {
    const next = [...draft.navOrder];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft((p) => ({ ...p, navOrder: next }));
  };

  const handleAddCustomType = () => {
    if (!newTypeName.trim()) return;
    const id = newTypeName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (draft.customTypes.some((c) => c.id === id)) return;
    setDraft((p) => ({
      ...p,
      customTypes: [
        ...p.customTypes,
        {
          id,
          label: newTypeName.trim(),
          pluralLabel: `${newTypeName.trim()}s`,
          color: newTypeColor,
          icon: 'note',
          placeholder: `Capture ${newTypeName.trim().toLowerCase()}…`,
        },
      ],
    }));
    setNewTypeName('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Palette size={19} color="var(--accent-primary)" />
            Identity Studio
          </h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Personalize workspace identity, 7 curated themes, typography, terminology, and custom knowledge types with live preview.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={handleExportTheme}>
            <Download size={13} /> Export Theme
          </button>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={13} /> Import Theme
            <input type="file" accept="application/json" hidden onChange={(e) => void handleImportTheme(e.target.files?.[0] ?? null)} />
          </label>
          <button type="button" className="btn btn-sm" onClick={() => setDraft(preferences)}>
            <RotateCcw size={13} /> Revert Preview
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleApply()}>
            <Check size={14} /> Apply Changes
          </button>
        </div>
      </div>

      {/* Live Preview Banner */}
      <div
        className="atlas-card"
        style={{
          borderColor: 'var(--accent-primary)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <span className="pill" style={{ color: 'var(--accent-primary)', marginBottom: 4 }}>Live Appearance Preview</span>
          <h3 style={{ fontSize: '1.15rem' }}>{draft.workspaceName}</h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{draft.welcomeMessage}</p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <span className="pill" style={{ color: 'var(--accent-primary)' }}>{THEME_PRESETS[draft.themePreset].name}</span>
          <span className="pill">{draft.density}</span>
          <span className="pill">{draft.cardStyle}</span>
        </div>
      </div>

      {/* Workspace Identity */}
      <div className="atlas-card split-2">
        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Workspace Name
          <input
            type="text"
            className="input"
            style={{ marginTop: 4 }}
            value={draft.workspaceName}
            onChange={(e) => setDraft((p) => ({ ...p, workspaceName: e.target.value }))}
          />
        </label>
        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Welcome Tagline
          <input
            type="text"
            className="input"
            style={{ marginTop: 4 }}
            value={draft.welcomeMessage}
            onChange={(e) => setDraft((p) => ({ ...p, welcomeMessage: e.target.value }))}
          />
        </label>
      </div>

      {/* 7 Theme Presets */}
      <section className="atlas-card">
        <div className="section-heading">Cognitive Atlas Theme Presets (7 Curated Palettes)</div>
        <div className="split-3">
          {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((presetId) => {
            const preset = THEME_PRESETS[presetId];
            const active = draft.themePreset === presetId;
            return (
              <button
                key={presetId}
                type="button"
                className="atlas-card interactive"
                onClick={() => setDraft((p) => ({ ...p, themePreset: presetId, accentOverride: undefined }))}
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? 'var(--accent-primary)' : undefined,
                  padding: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: '0.92rem' }}>{preset.name}</strong>
                  <span className="pill" style={{ fontSize: '0.68rem' }}>{preset.mode}</span>
                </div>
                <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
                  {preset.swatch.map((hex) => (
                    <span
                      key={hex}
                      style={{ width: 20, height: 14, borderRadius: 4, background: hex, border: '1px solid rgba(255,255,255,0.2)' }}
                    />
                  ))}
                </div>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{preset.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Typography, Density & Visual Controls */}
      <div className="atlas-card split-3">
        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Accent Color Override
          <div style={{ display: 'flex', gap: 8, marginTop: 4, alignItems: 'center' }}>
            <input
              type="color"
              value={draft.accentOverride || THEME_PRESETS[draft.themePreset].vars['--accent-primary']}
              onChange={(e) => setDraft((p) => ({ ...p, accentOverride: e.target.value }))}
              style={{ width: 42, height: 36, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'transparent' }}
            />
            <button type="button" className="btn btn-sm" onClick={() => setDraft((p) => ({ ...p, accentOverride: undefined }))}>
              Preset Default
            </button>
          </div>
        </label>

        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Font Family
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={draft.fontFamily}
            onChange={(e) => setDraft((p) => ({ ...p, fontFamily: e.target.value as FontFamilyChoice }))}
          >
            <option value="atlas">Manrope + Inter (Atlas Default)</option>
            <option value="editorial">Editorial Serif + Inter</option>
            <option value="mono">JetBrains Mono Technical</option>
          </select>
        </label>

        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Font Scale
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={draft.fontScale}
            onChange={(e) => setDraft((p) => ({ ...p, fontScale: e.target.value as FontScale }))}
          >
            <option value="sm">Compact (14px)</option>
            <option value="md">Standard (15px)</option>
            <option value="lg">Comfortable (16.5px)</option>
          </select>
        </label>

        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Content Density
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={draft.density}
            onChange={(e) => setDraft((p) => ({ ...p, density: e.target.value as DensityMode }))}
          >
            <option value="compact">Compact</option>
            <option value="balanced">Balanced</option>
            <option value="spacious">Spacious</option>
          </select>
        </label>

        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Card Surface Style
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={draft.cardStyle}
            onChange={(e) => setDraft((p) => ({ ...p, cardStyle: e.target.value as CardStyle }))}
          >
            <option value="topographic">Topographic Layered</option>
            <option value="editorial">Editorial Flat</option>
            <option value="minimal">Minimal Blueprint</option>
          </select>
        </label>

        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Animation Intensity
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={draft.motionIntensity}
            onChange={(e) => setDraft((p) => ({ ...p, motionIntensity: e.target.value as MotionIntensity }))}
          >
            <option value="full">Expressive (200–340ms)</option>
            <option value="subtle">Subtle (150–240ms)</option>
            <option value="reduced">Reduced Motion (0ms)</option>
          </select>
        </label>

        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Default Thought Studio Mode
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={draft.defaultEditorMode}
            onChange={(e) => setDraft((p) => ({ ...p, defaultEditorMode: e.target.value as EditorMode }))}
          >
            <option value="split">Split Edit & Preview</option>
            <option value="edit">Editor Focus</option>
            <option value="preview">Reading View</option>
          </select>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', paddingTop: 18 }}>
          <input
            type="checkbox"
            checked={draft.showTopographicBg}
            onChange={(e) => setDraft((p) => ({ ...p, showTopographicBg: e.target.checked }))}
          />
          Subtle Topographic Contours
        </label>
      </div>

      {/* Custom Terminology */}
      <div className="atlas-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span className="section-heading" style={{ margin: 0 }}>Custom Terminology & Labels</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setDraft((p) => ({ ...p, terminology: DEFAULT_PREFERENCES.terminology }))}
          >
            Reset Labels
          </button>
        </div>
        <div className="split-3">
          {(Object.keys(draft.terminology) as (keyof WorkspacePreferences['terminology'])[]).map((key) => (
            <label key={key} style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
              {key}
              <input
                type="text"
                className="input"
                style={{ marginTop: 3 }}
                value={draft.terminology[key]}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    terminology: { ...p.terminology, [key]: e.target.value },
                  }))
                }
              />
            </label>
          ))}
        </div>
      </div>

      {/* Custom Knowledge Types + Navigation Order */}
      <div className="split-2">
        <div className="atlas-card">
          <div className="section-heading">Custom Knowledge Types</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input
              type="text"
              className="input"
              placeholder="e.g., Experiment, Recipe, Contact…"
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
            />
            <input
              type="color"
              value={newTypeColor}
              onChange={(e) => setNewTypeColor(e.target.value)}
              style={{ width: 38, height: 36, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'transparent' }}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAddCustomType}>
              <Plus size={14} /> Add
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {draft.customTypes.map((ct) => (
              <span key={ct.id} className="pill" style={{ borderColor: ct.color, color: ct.color }}>
                {ct.label}
              </span>
            ))}
          </div>
        </div>

        <div className="atlas-card">
          <div className="section-heading">Navigation Rail Order</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto' }}>
            {draft.navOrder.map((dest, idx) => (
              <div
                key={dest}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '4px 8px',
                  borderRadius: 6,
                  background: 'var(--bg-subtle)',
                  fontSize: '0.82rem',
                  textTransform: 'capitalize',
                }}
              >
                <span>{dest}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => moveNav(idx, -1)} aria-label={`Move ${dest} up`}>
                    <ArrowUp size={11} />
                  </button>
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => moveNav(idx, 1)} aria-label={`Move ${dest} down`}>
                    <ArrowDown size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
