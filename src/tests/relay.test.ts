import { describe, it, expect } from 'vitest';
import {
  detect,
  formatCode,
  safeLink,
  validCode,
} from '../features/relay/relay';
describe('Relay content handling', () => {
  it('preserves format detection for each supported payload', () => {
    expect(
      [
        'hello',
        'https://example.org https://example.com',
        'def hello():',
        '## Field notes',
        '{"n":2}',
      ].map(detect),
    ).toEqual(['text', 'links', 'code', 'markdown', 'json']);
  });
  it('limits recipient links to http and https without credentials', () => {
    for (const s of [
      'file:///etc',
      'javascript:void(0)',
      'data:text/plain,hi',
      'https://user:password@example.org',
      '//example.org',
      'https:example.org',
      'https://example.org\\@example.com',
      'https://example.org/private text',
    ])
      expect(safeLink(s)).toBeNull();
  });
  it('normalizes formatted and compact codes', () => {
    expect(formatCode(' qvr-abcd-2345-efgh ')).toBe('QVR-ABCD-2345-EFGH');
    expect(formatCode('abcd2345efgh')).toBe('QVR-ABCD-2345-EFGH');
    expect(formatCode('https://example.org/relay#qvr-abcd-2345-efgh')).toBe(
      'QVR-ABCD-2345-EFGH',
    );
    expect(formatCode('qvrx2345efgh')).toBe('QVR-QVRX-2345-EFGH');
  });
  it('supports typing a full code one character at a time and deleting it again', () => {
    for (const value of [
      'qvr-abcd-2345-efgh',
      'qvrabcd2345efgh',
      'abcd2345efgh',
    ]) {
      let field = '';
      for (const key of value) field = formatCode(field + key);
      expect(field).toBe('QVR-ABCD-2345-EFGH');
      expect(validCode(field)).toBe(true);
      for (let i = 0; i < 18; i++) field = formatCode(field.slice(0, -1));
      expect(field).toBe('');
    }
  });
  it('rejects overlong or ambiguous codes instead of retrieving a different clipboard', () => {
    for (const input of [
      'QVR-ABCD-2345-EFGH9',
      'QVR-ABCD-0123-EFGH',
      'QVR-ABCD-2345-EFGI',
      'QVR-ABCD-2345-EFGO',
    ]) {
      expect(validCode(formatCode(input))).toBe(false);
    }
  });
});
