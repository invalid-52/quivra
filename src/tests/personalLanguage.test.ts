import { describe, expect, it } from 'vitest';
import { parseLabelChanges, languagePresets, validateTerms, readTheme, exportTheme, mergeIdentity } from '../utils/personalLanguage';
import { DEFAULT_PREFERENCES as prefs, THEME_PRESETS } from '../utils/defaults';
import { applyThemeToDocument, contrastRatio, readableAccent } from '../utils/theme';
import { loadWorkspaceSnapshot, savePreferences } from '../storage/db';
import { buildBackupBundle, inspectBackupFileContent } from '../storage/backup';

describe('Paper Atlas language', () => {
  it('previews known assignments without changing the saved labels or route IDs', () => {
    const preview = parseLabelChanges('Library = Vault, ATLAS = Constellations, Ideas = Sparks', prefs.terminology);
    expect(preview.errors).toEqual([]);
    expect(preview.changes).toEqual([
      {key:'library', before:'Library', after:'Vault'},
      {key:'atlas', before:'Cognitive Atlas', after:'Constellations'},
      {key:'ideas', before:'Ideas', after:'Sparks'},
    ]);
    expect(prefs.terminology.library).toBe('Library');
    expect(prefs.navOrder).toContain('library');
    expect(preview.next.idea).toBe(prefs.terminology.idea);
  });

  it('flags malformed, empty, unknown, duplicate and unsafe assignments', () => {
    for (const line of [
      'Library =   ', 'Library = Vault, library = Shelf', 'AI access = on', 'Atlas = <img>', 'library=one=two',
      'Atlas = Library', 'ATLAS=Map, Library=map', '__proto__ = admin', 'constructor = hidden',
      'Notes = ' + 'a'.repeat(65), 'Atlas = \u202Edeceptive', 'Inbox = <style>body{}</style>',
    ]) expect(parseLabelChanges(line, prefs.terminology).errors.length, line).toBeGreaterThan(0);
  });

  it('accepts mixed-script labels, explicit plurals, and all four vocabularies', () => {
    const preview = parseLabelChanges('Notes = నోట్స్, Note = నోట్, Atlas = జ్ఞాన పటం Map', prefs.terminology);
    expect(preview.errors).toEqual([]);
    expect(preview.next.atlas).toBe('జ్ఞాన పటం Map');
    expect(Object.keys(languagePresets)).toEqual(['Study','Research','Developer','Personal']);
    for (const labels of Object.values(languagePresets)) expect(validateTerms(labels)).toEqual([]);
    expect(languagePresets.Research.ideas).toBe('Hypotheses');
  });

  it('preserves unrelated cloud edits and flags competing changes to the same field', () => {
    const local = {...prefs, terminology: {...prefs.terminology, atlas:'Paths'}, workspaceName:'Local'};
    const remote = {...prefs, terminology: {...prefs.terminology, atlas:'Cloud', library:'Vault'}, workspaceName:'Server',
      ai: {...prefs.ai, enabled:false}};
    const {merged, conflicts, patch} = mergeIdentity(prefs, local, remote);
    expect(conflicts).toEqual(['workspaceName','Atlas']);
    expect(merged.terminology).toMatchObject({atlas:'Paths',library:'Vault'});
    expect(merged.ai.enabled).toBe(false);
    expect(patch).not.toHaveProperty('ai');
    expect(patch).not.toHaveProperty('navOrder');
    expect(mergeIdentity(remote, merged, remote).conflicts).toEqual([]);
  });

  it('filters theme imports without allowing permission, route, content or CSS changes', () => {
    const theme = exportTheme({...prefs, scene:'bloom', editorWidth:'wide', terminology:languagePresets.Research});
    const preview = readTheme({...theme, ai:{consentGranted:true}, navOrder:[]}, prefs);
    expect(preview.terminology).toEqual(languagePresets.Research);
    expect(preview.editorWidth).toBe('wide');
    expect(preview.ai).toEqual(prefs.ai);
    expect(preview.navOrder).toEqual(prefs.navOrder);
    for (const change of [{themePreset:'constructor'}, {accentOverride:'url(https://example.com)'}, {scene:'../private'}, {terminology:{library:'<script>'}}]) {
      expect(() => readTheme({...theme, ...change}, prefs)).toThrow();
    }
  });

  it('keeps guest, separate accounts and exported backups independent', async () => {
    const account = 'identity-scope-a';
    const saved = {...prefs, themePreset:'midnight' as const, scene:'bloom' as const, terminology:languagePresets.Developer};
    await savePreferences(saved, {scope:account,skipQueue:true});
    const snap = await loadWorkspaceSnapshot(account);
    const raw = JSON.stringify(buildBackupBundle(snap));
    const backup = inspectBackupFileContent(raw, new TextEncoder().encode(raw).length, []);
    expect(backup.bundle?.data.preferences).toMatchObject({themePreset:'midnight',scene:'bloom',terminology:languagePresets.Developer});
    for (const scope of ['identity-scope-b', 'guest']) {
      expect((await loadWorkspaceSnapshot(scope)).preferences.terminology.library).toBe('Library');
    }
  });

  it('applies both Paper Atlas palettes and clears prior custom accents', () => {
    applyThemeToDocument({...prefs, themePreset:'midnight', editorWidth:'wide', accentOverride:'#85ddc1'});
    const root = document.documentElement;
    expect(root.dataset.mode).toBe('night');
    expect(root.dataset.editorWidth).toBe('wide');
    expect(root.style.getPropertyValue('--accent')).toBe('#85ddc1');
    applyThemeToDocument(prefs);
    expect(root.dataset.mode).toBe('day');
    expect(root.style.getPropertyValue('--accent')).toBe('#b7391e');
    expect(root.style.getPropertyValue('--paper').toLowerCase()).toBe('#faf7ee');
  });

  it('keeps ink legible on the sheet and preserves the original presets', () => {
    expect(Object.keys(THEME_PRESETS)).toHaveLength(9);
    for (const preset of Object.values(THEME_PRESETS)) {
      for (const color of ['#000000', '#ffffff', '#777777', undefined]) {
        const accent = readableAccent(preset, color);
        for (const key of ['--bg-canvas','--bg-surface','--bg-subtle','--accent-contrast']) {
          expect(contrastRatio(accent, preset.vars[key])).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    for (const preset of [THEME_PRESETS.daylight, THEME_PRESETS.midnight]) {
      expect(readableAccent(preset)).toBe(preset.vars['--accent-primary'].toLowerCase());
      for (const key of ['--bg-canvas','--bg-surface','--bg-subtle']) {
        expect(contrastRatio(preset.vars['--text-muted'], preset.vars[key])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(preset.vars['--border-strong'], preset.vars[key])).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
