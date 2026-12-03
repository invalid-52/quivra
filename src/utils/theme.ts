import type { WorkspacePreferences } from '../types/quivra';
import { THEME_PRESETS } from './defaults';

/**
 * Applies the selected Cognitive Atlas theme preset and typography/motion preferences
 * directly onto the root document element.
 */
export function applyThemeToDocument(prefs: WorkspacePreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const preset = THEME_PRESETS[prefs.themePreset] ?? THEME_PRESETS['obsidian-atlas'];

  for (const [varName, value] of Object.entries(preset.vars)) {
    root.style.setProperty(varName, value);
  }
  if (prefs.accentOverride && /^#[0-9a-fA-F]{6}$/.test(prefs.accentOverride)) {
    root.style.setProperty('--accent-primary', prefs.accentOverride);
  }

  root.dataset.themeMode = preset.mode;
  root.dataset.themePreset = preset.id;
  root.dataset.density = prefs.density;
  root.dataset.cardStyle = prefs.cardStyle;
  root.dataset.fontScale = prefs.fontScale;
  root.dataset.fontFamily = prefs.fontFamily;
  root.dataset.motion = prefs.motionIntensity;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', preset.vars['--bg-canvas']);
  }
}
