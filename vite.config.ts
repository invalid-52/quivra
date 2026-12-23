import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

export default defineConfig(({ command }) => {
  const devNonce = command === 'serve' ? randomBytes(18).toString('base64') : null;
  return {
  plugins: [react(), {
    name: 'local-react-refresh-csp',
    apply: 'serve',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace("script-src 'self'", `script-src 'self' 'nonce-${devNonce}'`)
          .replace(/<script\b/g, `<script nonce="${devNonce}"`);
      },
    },
  }, {
    name: 'offline-workspace-shell',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = new Set<string>();
      const visit = (file: string) => {
        if (files.has(file)) return;
        files.add(file);
        const chunk = bundle[file];
        if (chunk?.type === 'chunk') {
          chunk.imports.forEach(visit);
          chunk.viteMetadata?.importedCss.forEach(css => files.add(css));
        }
      };
      for (const entry of Object.values(bundle)) {
        if (entry.type === 'chunk' && (entry.isEntry || ['App', 'CaptureView', 'LibraryView', 'ThoughtStudioView'].includes(entry.name))) visit(entry.fileName);
      }
      const template = readFileSync('public/sw.js', 'utf8');
      const hash = createHash('sha256').update([...files].sort().join('\n'))
        .update(template).update(readFileSync('index.html'));
      for (const [, asset] of template.matchAll(/^\s*'(\/(?:assets\/[^']+|manifest\.webmanifest))',?$/gm)) {
        hash.update(readFileSync('public' + asset));
      }
      const version = hash.digest('hex').slice(0, 12);
      const worker = template
        .replace('quivra-atlas-shell-v2', 'quivra-atlas-shell-' + version)
        .replace('/* built shell assets */', [...files].map(file => JSON.stringify('/' + file) + ',').join('\n'));
      this.emitFile({type:'asset', fileName:'sw.js', source:worker});
    },
  }],
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          markdown: ['marked', 'dompurify', 'katex', 'highlight.js'],
          storage: ['dexie', 'idb'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    globals: true,
    include: ['src/tests/**/*.test.ts', 'src/tests/**/*.test.tsx'],
  },
  };
});
