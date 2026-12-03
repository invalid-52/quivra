import { describe, expect, it } from 'vitest';
import { validateAttachmentFile, validateExternalUrl } from '../utils/security';
import { extractWikilinkTargets, renderSafeMarkdown } from '../utils/markdown';

describe('Security & Safe Markdown Rendering', () => {
  it('blocks unsafe URL protocols and allows safe ones', () => {
    expect(validateExternalUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateExternalUrl('data:text/html,<script>alert(1)</script>').valid).toBe(false);
    expect(validateExternalUrl('vbscript:msgbox(1)').valid).toBe(false);

    const safe = validateExternalUrl('https://example.com/path?a=1');
    expect(safe.valid).toBe(true);
    expect(safe.sanitizedUrl).toBe('https://example.com/path?a=1');

    const upgraded = validateExternalUrl('docs.example.org/guide');
    expect(upgraded.valid).toBe(true);
    expect(upgraded.sanitizedUrl).toBe('https://docs.example.org/guide');
  });

  it('validates attachment size and MIME types', () => {
    const validFile = new File(['hello'], 'notes.md', { type: 'text/markdown' });
    expect(validateAttachmentFile(validFile).ok).toBe(true);

    const unsafeExe = new File(['MZ'], 'payload.exe', { type: 'application/x-msdownload' });
    expect(validateAttachmentFile(unsafeExe).ok).toBe(false);

    const huge = new File([new Uint8Array(5 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    expect(validateAttachmentFile(huge).ok).toBe(false);
  });

  it('sanitizes XSS vectors in Markdown while keeping tables, math, and wikilinks', () => {
    const dirty = [
      '# Safe Title',
      '<script>window.__xss = 1</script>',
      '<img src="x" onerror="alert(1)" />',
      '[Click](javascript:alert(1))',
      'See [[Cognitive Cartography]] for context.',
      '| Col | Val |\n| --- | --- |\n| A | 42 |',
      'Inline math $a^2 + b^2 = c^2$',
    ].join('\n\n');

    const html = renderSafeMarkdown(dirty);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('quivra-blocked-link');
    expect(html).toContain('data-wikilink="Cognitive Cartography"');
    expect(html).toContain('<table>');
    expect(html).toContain('katex');

    expect(extractWikilinkTargets('Link [[Alpha]] and [[Beta|Display]]')).toEqual(['Alpha', 'Beta']);
  });
});
