import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import sql from 'highlight.js/lib/languages/sql';
import markdownLang from 'highlight.js/lib/languages/markdown';
import { validateExternalUrl } from './security';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('markdown', markdownLang);
hljs.registerLanguage('md', markdownLang);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMathExpressions(markdown: string): { text: string; blocks: Map<string, string> } {
  const blocks = new Map<string, string>();
  let idx = 0;

  // Preserve fenced code blocks so math inside code isn't transformed
  const codePlaceholders = new Map<string, string>();
  let codeIdx = 0;
  let working = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const key = `@@QUIVRA_CODE_${codeIdx++}@@`;
    codePlaceholders.set(key, match);
    return key;
  });

  // Display math $$ ... $$
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    const token = `@@QUIVRA_MATH_${idx++}@@`;
    try {
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
        strict: false,
        trust: false,
      });
      blocks.set(token, `<div class="quivra-math-block">${rendered}</div>`);
    } catch {
      blocks.set(token, `<pre class="quivra-math-fallback">${escapeHtml(expr)}</pre>`);
    }
    return token;
  });

  // Inline math $ ... $ (avoid currency like $100)
  working = working.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (full, prefix: string, expr: string) => {
    if (/^\d+([.,]\d+)?$/.test(expr.trim())) {
      return full;
    }
    const token = `@@QUIVRA_MATH_${idx++}@@`;
    try {
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
        strict: false,
        trust: false,
      });
      blocks.set(token, `<span class="quivra-math-inline">${rendered}</span>`);
    } catch {
      blocks.set(token, `<code>${escapeHtml(expr)}</code>`);
    }
    return `${prefix}${token}`;
  });

  // Restore code placeholders
  for (const [key, val] of codePlaceholders.entries()) {
    working = working.replace(key, val);
  }

  return { text: working, blocks };
}

function replaceWikilinks(markdown: string): string {
  return markdown.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, target: string, alias?: string) => {
    const cleanTarget = target.trim();
    const label = (alias ?? target).trim();
    return `<button type="button" class="quivra-wikilink" data-wikilink="${escapeHtml(cleanTarget)}">${escapeHtml(label)}</button>`;
  });
}

const renderer = new marked.Renderer();

renderer.code = ({ text, lang }) => {
  const language = lang?.trim().toLowerCase() ?? '';
  let highlighted = '';
  if (language && hljs.getLanguage(language)) {
    highlighted = hljs.highlight(text, { language }).value;
  } else {
    highlighted = escapeHtml(text);
  }
  const badge = language ? `<span class="quivra-code-lang">${escapeHtml(language)}</span>` : '';
  return `<div class="quivra-code-wrap">${badge}<pre class="quivra-code-block"><code class="hljs${language ? ` language-${escapeHtml(language)}` : ''}">${highlighted}</code></pre></div>`;
};

renderer.link = ({ href, title, text }) => {
  const check = validateExternalUrl(href ?? '');
  if (!check.valid || !check.sanitizedUrl) {
    return `<span class="quivra-blocked-link" title="${escapeHtml(check.reason ?? 'Unsafe link')}">${text}</span>`;
  }
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  return `<a href="${escapeHtml(check.sanitizedUrl)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${text}</a>`;
};

export function renderSafeMarkdown(markdown: string): string {
  if (!markdown.trim()) return '';

  const { text: mathPrepared, blocks } = renderMathExpressions(markdown);
  const withWikilinks = replaceWikilinks(mathPrepared);

  const rawHtml = marked.parse(withWikilinks, {
    renderer,
    gfm: true,
    breaks: true,
    async: false,
  }) as string;

  let restored = rawHtml;
  for (const [token, html] of blocks.entries()) {
    restored = restored.replace(token, html);
  }

  return DOMPurify.sanitize(restored, {
    USE_PROFILES: { html: true, mathMl: true, svg: false },
    ADD_TAGS: ['button', 'input', 'span', 'div', 'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt', 'mtext', 'annotation'],
    ADD_ATTR: ['data-wikilink', 'type', 'checked', 'disabled', 'target', 'rel', 'class', 'aria-hidden', 'style'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'style'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|data:image\/(?:png|jpeg|webp|gif))[^a-zA-Z0-9]|[^a-zA-Z0-9])/i,
  });
}

export function extractWikilinkTargets(markdown: string): string[] {
  const matches = new Set<string>();
  const regex = /\[\[([^\]|\n]+)(?:\|[^\]\n]+)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(markdown)) !== null) {
    const name = m[1].trim();
    if (name) matches.add(name);
  }
  return Array.from(matches);
}
