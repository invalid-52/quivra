import type { ThemePresetDefinition } from './defaults';
import type { WorkspacePreferences } from '../types/quivra';
import { THEME_PRESETS } from './defaults';

export function readPreset(id: string): ThemePresetDefinition {
  return Object.hasOwn(THEME_PRESETS, id)
    ? THEME_PRESETS[id as keyof typeof THEME_PRESETS]
    : THEME_PRESETS.daylight;
}

export const colorHex = /^#[0-9a-f]{6}$/i;

function channels(hex: string) {
  return [1, 3, 5].map((pos) => Number.parseInt(hex.slice(pos, pos + 2), 16));
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((n) => {
    const value = n / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(left: string, right: string) {
  const a = luminance(left);
  const b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Use the nearest shade of the chosen ink with readable text on every sheet.
export function readableAccent(preset: ThemePresetDefinition, requested?: string) {
  const colors = preset.vars;
  const source = requested && colorHex.test(requested) ? requested : colors['--accent-primary'];
  const limit = preset.mode === 'dark' ? 255 : 0;
  const backgrounds = ['--bg-canvas', '--bg-surface', '--bg-subtle', '--bg-elevated', '--accent-contrast'];
  const rgb = channels(source);
  for (let step = 0; step <= 100; step++) {
    const shade = '#' + rgb.map((n) =>
      Math.round(n + (limit - n) * step / 100).toString(16).padStart(2, '0'),
    ).join('');
    if (backgrounds.every((key) => contrastRatio(shade, colors[key]) >= 4.5)) return shade;
  }
  return colors['--accent-primary'];
}

export function applyThemeToDocument(prefs: WorkspacePreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const preset = readPreset(prefs.themePreset);
  const colors = preset.vars;
  const accent = readableAccent(preset, prefs.accentOverride);
  const palette = {
    ...colors,
    '--paper': colors['--bg-canvas'],
    '--leaf': colors['--bg-surface'],
    '--wash': colors['--bg-subtle'],
    '--ink': colors['--text-primary'],
    '--fade': colors['--text-muted'],
    '--rule': colors['--border-subtle'],
    '--sea': colors['--accent-secondary'],
    '--accent': accent,
    '--accent-primary': accent,
    '--on': colors['--accent-contrast'],
  };
  for (const [property, color] of Object.entries(palette)) {
    root.style.setProperty(property, color);
  }

  root.dataset.mode = preset.mode === 'dark' ? 'night' : 'day';
  root.dataset.themeMode = preset.mode;
  root.dataset.themePreset = preset.id;
  root.dataset.density = prefs.density;
  root.dataset.cardStyle = prefs.cardStyle;
  root.dataset.fontScale = prefs.fontScale;
  root.dataset.fontFamily = prefs.fontFamily;
  root.dataset.motion = prefs.motionIntensity;
  root.dataset.editorWidth = prefs.editorWidth ?? 'standard';

  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors['--bg-canvas']);
}
