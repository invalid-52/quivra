import { describe, it, expect } from 'vitest';
import { detect, formatCode, safeLink } from '../features/relay/relay';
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
    ])
      expect(safeLink(s)).toBeNull();
  });
  it('normalizes formatted and compact codes', () => {
    expect(formatCode(' qvr-abcd-2345-efgh ')).toBe('QVR-ABCD-2345-EFGH');
    expect(formatCode('abcd2345efgh')).toBe('QVR-ABCD-2345-EFGH');
  });
});
