export const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export interface UrlValidationResult {
  valid: boolean;
  sanitizedUrl?: string;
  reason?: string;
}

export function validateExternalUrl(raw: string): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Empty URL' };
  }

  // Reject control characters or whitespace-obfuscated schemes like "java\nscript:"
  // eslint-disable-next-line no-control-regex
  const cleaned = trimmed.replace(/[\u0000-\u001F\u007F]/g, '').trim();

  // If user omitted protocol on a plausible domain (e.g., "example.com/docs"), upgrade to https://
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned);
  const candidate = hasExplicitScheme ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(candidate);
    if (!ALLOWED_URL_PROTOCOLS.has(parsed.protocol)) {
      return {
        valid: false,
        reason: `Blocked unsafe URL protocol "${parsed.protocol}"`,
      };
    }
    return { valid: true, sanitizedUrl: parsed.href };
  } catch {
    return { valid: false, reason: 'Malformed URL' };
  }
}

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB per file
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB backup file cap

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/pdf',
]);

export function validateAttachmentFile(file: File): { ok: true } | { ok: false; error: string } {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" exceeds the ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB per-file limit.`,
    };
  }
  // Normalize markdown files that browsers sometimes report as empty or application/octet-stream
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isTextExt = ['md', 'markdown', 'txt', 'csv', 'json', 'ts', 'tsx', 'js', 'jsx', 'py', 'css'].includes(ext);
  if (ALLOWED_MIME_TYPES.has(file.type) || (isTextExt && (!file.type || file.type === 'application/octet-stream'))) {
    return { ok: true };
  }
  return {
    ok: false,
    error: `Unsupported or potentially unsafe file type "${file.type || ext || 'unknown'}" for "${file.name}".`,
  };
}

export async function safeCopyToClipboard(text: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    }
    // Fallback for non-secure contexts
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied ? { ok: true } : { ok: false, error: 'Clipboard access denied by browser.' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to copy to clipboard.',
    };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
