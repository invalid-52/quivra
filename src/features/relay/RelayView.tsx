import { useEffect, useMemo, useRef, useState } from 'react';
import qr from 'qrcode-generator';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import { ArrowUpRight, Radio, Send, Inbox, Clock3 } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { renderSafeMarkdown } from '../../utils/markdown';
import { safeCopyToClipboard } from '../../utils/security';
import {
  currentDraft,
  clearDraft,
  detect,
  downloadText,
  emptyEntry,
  formatCode,
  relayRequest,
  safeLink,
  type Entry,
  type Kind,
  type RecordInfo,
} from './relay';
import './relay.css';

function Preview({ entry }: { entry: Entry }) {
  const { content, kind, language } = entry;
  if (kind === 'links')
    return (
      <div className="relay-links">
        {content
          .trim()
          .split(/\s+/)
          .map((s, i) =>
            safeLink(s) ? (
              <a
                key={i}
                href={safeLink(s)!}
                rel="noreferrer noopener"
                target="_blank"
              >
                {s} ↗
              </a>
            ) : (
              <span key={i}>{s}</span>
            ),
          )}
      </div>
    );
  if (kind === 'markdown')
    return (
      <>
        <article
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(renderSafeMarkdown(content), {
              FORBID_TAGS: ['img', 'svg', 'math', 'style', 'video', 'audio'],
              FORBID_ATTR: ['style', 'src', 'srcset'],
              ALLOWED_URI_REGEXP: /^https?:\/\//i,
            }),
          }}
        />
        <details>
          <summary>Raw Markdown</summary>
          <pre>{content}</pre>
        </details>
      </>
    );
  if (kind === 'json')
    try {
      return (
        <details open>
          <summary>JSON</summary>
          <pre>{JSON.stringify(JSON.parse(content), null, 2)}</pre>
        </details>
      );
    } catch {
      /* Show original input. */
    }
  if (kind === 'code')
    return (
      <div className="relay-source">
        <pre aria-hidden="true">
          {content
            .split('\n')
            .map((_, i) => i + 1)
            .join('\n')}
        </pre>
        <pre>
          <code
            dangerouslySetInnerHTML={{
              __html:
                language && hljs.getLanguage(language)
                  ? hljs.highlight(content, { language }).value
                  : hljs.highlightAuto(content).value,
            }}
          />
        </pre>
      </div>
    );
  return <pre>{content}</pre>;
}
type Mode = 'create' | 'retrieve' | 'manage';
const types: Kind[] = ['text', 'links', 'code', 'markdown', 'json'];
const linkFor = (code: string) => location.origin + '/relay#' + code;
export default function RelayView() {
  const { authUser, ready, createItem, preferences } = useWorkspace();
  const [mode, setMode] = useState<Mode>(() =>
    location.hash
      ? 'retrieve'
      : location.search.includes('manage')
        ? 'manage'
        : location.search.includes('create')
          ? 'create'
          : 'retrieve',
  );
  const [title, setTitle] = useState(currentDraft()?.title || '');
  const [items, setItems] = useState<Entry[]>(() => {
    const s = currentDraft();
    return s
      ? [{ ...emptyEntry, kind: detect(s.content), content: s.content }]
      : [{ ...emptyEntry }];
  });
  const [code, setCode] = useState(() => formatCode(location.hash.slice(1)));
  const [password, setPassword] = useState(''),
    [unlock, setUnlock] = useState('');
  const [minutes, setMinutes] = useState(1440),
    [maximum, setMaximum] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [shared, setShared] = useState(''),
    [received, setReceived] = useState<{
      title: string;
      items: Entry[];
    } | null>(null);
  const [records, setRecords] = useState<RecordInfo[]>([]),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const codes = useRef(new Map<string, string>());
  const lock = useRef(false);
  const bytes = items.reduce(
    (n, e) => n + new TextEncoder().encode(e.content).length,
    0,
  );
  const image = useMemo(() => {
    if (!shared) return '';
    const q = qr(0, 'M');
    q.addData(linkFor(shared));
    q.make();
    return q.createDataURL(6, 24);
  }, [shared]);
  useEffect(() => {
    clearDraft();
    if (location.hash)
      history.replaceState(null, '', location.pathname + location.search);
  }, []);
  useEffect(() => {
    codes.current.clear();
    setRecords([]);
    setShared('');
  }, [authUser?.id]);
  async function act(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Relay unavailable.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function load() {
    setRecords((await relayRequest<{ records: RecordInfo[] }>('list')).records);
  }
  useEffect(() => {
    if (mode === 'manage' && authUser) void act(load);
  }, [mode, authUser?.id]);
  function edit(i: number, patch: Partial<Entry>) {
    setConfirmed(false);
    setShared('');
    setItems((prev) => prev.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  }
  async function copy(value: string) {
    const result = await safeCopyToClipboard(value);
    setNotice(
      result.ok
        ? 'Copied.'
        : 'Clipboard unavailable. Select the text and copy manually.',
    );
  }
  async function generate() {
    const result = await relayRequest<{ id: string; code: string }>('create', {
      title,
      items,
      minutes,
      maximum: maximum ? Number(maximum) : null,
      password,
    });
    codes.current.set(result.id, result.code);
    setShared(result.code);
    setPassword('');
    setConfirmed(false);
    setNotice('Relay created.');
  }
  function changeMode(next: Mode) {
    setMode(next);
    setNotice('');
    setShared('');
  }
  const access = (
    <aside className="relay-access">
      <Radio />
      <h2>Access settings</h2>
      <label>
        Expires after
        <select value={minutes} onChange={(e) => setMinutes(+e.target.value)}>
          {[
            [5, '5 minutes'],
            [15, '15 minutes'],
            [60, '1 hour'],
            [1440, '24 hours'],
            [10080, '7 days'],
          ].map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        Successful retrieval limit
        <input
          type="number"
          min="1"
          max="1000"
          placeholder="Unlimited"
          value={maximum}
          onChange={(e) => setMaximum(e.target.value)}
        />
      </label>
      <label className="relay-check">
        <input
          type="checkbox"
          checked={maximum === '1'}
          onChange={(e) => setMaximum(e.target.checked ? '1' : '')}
        />
        One-time Relay
      </label>
      <label>
        Protection password (optional)
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <small>
        Anyone with the code and any required password can save a copy. Keep
        credentials and sensitive personal information out of a Relay.
      </small>
    </aside>
  );
  return (
    <main className="relay-page">
      <header>
        <a href="/" className="relay-brand">
          <img src="/assets/brand/quivra-mark.svg" alt="" />
          QUIVRA
        </a>
        <a href="/today">
          Workspace <ArrowUpRight size={15} />
        </a>
      </header>
      <section className="relay-intro">
        <Radio size={34} />
        <div>
          <h1>QUIVRA Relay</h1>
          <p>Capture here. Retrieve anywhere.</p>
        </div>
      </section>
      <nav aria-label="Relay modes">
        {(['create', 'retrieve', 'manage'] as const).map((m, i) => {
          const Icon = [Send, Inbox, Clock3][i];
          return (
            <button
              key={m}
              disabled={busy}
              aria-pressed={mode === m}
              onClick={() => changeMode(m)}
            >
              <Icon size={16} />
              {['Create Relay', 'Retrieve Relay', 'My Relays'][i]}
            </button>
          );
        })}
      </nav>
      <div className="relay-surface" key={mode}>
        {mode === 'create' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(generate);
            }}
          >
            <div className="relay-columns">
              <section>
                <label>
                  Clipboard title
                  <input
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setConfirmed(false);
                    }}
                    placeholder="Name this transfer"
                  />
                </label>
                {items.map((item, i) => (
                  <fieldset key={i}>
                    <legend>Entry {i + 1}</legend>
                    <div className="relay-row">
                      <select
                        aria-label={'Entry ' + (i + 1) + ' format'}
                        value={item.kind}
                        onChange={(e) =>
                          edit(i, { kind: e.target.value as Kind })
                        }
                      >
                        {types.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      {item.kind === 'code' && (
                        <select
                          aria-label="Code language"
                          value={item.language}
                          onChange={(e) =>
                            edit(i, { language: e.target.value })
                          }
                        >
                          {[
                            '',
                            'javascript',
                            'typescript',
                            'python',
                            'bash',
                            'sql',
                            'css',
                          ].map((l) => (
                            <option key={l} value={l}>
                              {l || 'Plain code'}
                            </option>
                          ))}
                        </select>
                      )}
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setItems(items.filter((_, j) => j !== i));
                            setConfirmed(false);
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <textarea
                      required
                      aria-label={'Entry ' + (i + 1) + ' content'}
                      value={item.content}
                      onChange={(e) =>
                        edit(i, {
                          content: e.target.value,
                          kind:
                            item.kind === 'text' ||
                            item.kind === detect(item.content)
                              ? detect(e.target.value)
                              : item.kind,
                        })
                      }
                      placeholder="Paste text, links or code…"
                    />
                    <small>{item.content.length} characters</small>
                    <details>
                      <summary>Preview entry</summary>
                      <Preview entry={item} />
                    </details>
                  </fieldset>
                ))}
                <button
                  type="button"
                  disabled={items.length >= 20}
                  onClick={() => {
                    setItems([...items, { ...emptyEntry }]);
                    setConfirmed(false);
                  }}
                >
                  + Add entry
                </button>{' '}
                <small>{bytes.toLocaleString()} / 65,536 bytes</small>
              </section>
              {access}
            </div>
            <label className="relay-check">
              <input
                type="checkbox"
                required
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I approve sharing the entries shown above.
            </label>
            {authUser ? (
              <button
                className="relay-primary"
                disabled={busy || !confirmed || bytes > 65536}
              >
                Generate Relay Code
              </button>
            ) : (
              <a href="/account">Sign in to generate a code ↗</a>
            )}
          </form>
        )}
        {mode === 'retrieve' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setReceived(null);
              void act(async () => {
                setReceived(
                  await relayRequest('retrieve', { code, password: unlock }),
                );
                setUnlock('');
                setNotice('Clipboard retrieved.');
              });
            }}
          >
            <h2>Retrieve a clipboard</h2>
            <label>
              Access code
              <input
                className="relay-code"
                required
                value={code}
                onChange={(e) => {
                  setCode(formatCode(e.target.value));
                  setReceived(null);
                }}
                placeholder="QVR-XXXX-XXXX-XXXX"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                void act(async () => {
                  const value = await navigator.clipboard.readText();
                  setCode(
                    formatCode(
                      value.includes('#') ? value.split('#').pop()! : value,
                    ),
                  );
                })
              }
            >
              Paste access code
            </button>
            <label>
              Relay password (if required)
              <input
                type="password"
                autoComplete="off"
                value={unlock}
                onChange={(e) => setUnlock(e.target.value)}
              />
            </label>
            <button
              className="relay-primary"
              disabled={busy || code.length !== 18}
            >
              Retrieve Clipboard
            </button>
          </form>
        )}
        {mode === 'retrieve' && received && (
          <section>
            <h2>{received.title}</h2>
            {received.items.map((e, i) => (
              <fieldset key={i}>
                <legend>
                  {e.kind} · {i + 1}
                </legend>
                <Preview entry={e} />
                <div className="relay-row">
                  <button onClick={() => void copy(e.content)}>
                    Copy entry
                  </button>
                  <button
                    onClick={() =>
                      downloadText(e.content, 'entry-' + (i + 1) + '.txt')
                    }
                  >
                    Download entry
                  </button>
                  <button
                    disabled={busy || !ready}
                    onClick={() =>
                      void act(async () => {
                        await createItem({
                          title:
                            received.title +
                            (received.items.length > 1 ? ' · ' + (i + 1) : ''),
                          content: e.content,
                          type: e.kind === 'code' ? 'snippet' : 'note',
                        });
                        setNotice('Saved to your QUIVRA workspace.');
                      })
                    }
                  >
                    Save to My QUIVRA
                  </button>
                  {authUser &&
                    preferences.ai.enabled &&
                    preferences.ai.consentGranted && (
                      <button
                        onClick={() => {
                          sessionStorage.setItem(
                            'quivra-lens-draft:' + authUser.id,
                            'Help me understand this shared entry:\n\n' +
                              e.content,
                          );
                          location.assign('/lens');
                        }}
                      >
                        Explore in Cognitive Lens
                      </button>
                    )}
                </div>
              </fieldset>
            ))}
            <button
              onClick={() =>
                void copy(received.items.map((e) => e.content).join('\n\n'))
              }
            >
              Copy all
            </button>{' '}
            <button
              onClick={() =>
                downloadText(
                  received.items.map((e) => e.content).join('\n\n'),
                  'relay.txt',
                )
              }
            >
              Download clipboard
            </button>
          </section>
        )}
        {mode === 'manage' && (
          <section>
            <h2>My Relays</h2>
            {!authUser ? (
              <a href="/account">Sign in to manage your Relays ↗</a>
            ) : (
              <>
                {!records.length && !busy && <p>No Relays to display.</p>}
                {records.map((r) => {
                  const state = r.revoked
                    ? 'Revoked'
                    : Date.parse(r.expires_at) <= Date.now()
                      ? 'Expired'
                      : r.maximum !== null && r.used >= r.maximum
                        ? 'Consumed'
                        : 'Active';
                  return (
                    <fieldset key={r.id}>
                      <legend>{r.title}</legend>
                      <p>
                        {state} · {r.kinds.join(', ')} ·{' '}
                        {r.protected ? 'Password protected' : 'Bearer code'}
                      </p>
                      <small>
                        Created {new Date(r.created_at).toLocaleString()} ·
                        Expires {new Date(r.expires_at).toLocaleString()} ·
                        Retrieved {r.used}
                        {r.maximum ? ' / ' + r.maximum : ''}
                      </small>
                      <div className="relay-row">
                        {state === 'Active' && codes.current.has(r.id) && (
                          <button
                            onClick={() =>
                              void copy(linkFor(codes.current.get(r.id)!))
                            }
                          >
                            Copy link
                          </button>
                        )}
                        {(state === 'Active'
                          ? ['rotate', 'revoke', 'delete']
                          : ['delete']
                        ).map((op) => (
                          <button
                            key={op}
                            disabled={busy}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  op === 'rotate'
                                    ? 'Replace the code and invalidate the old link?'
                                    : op === 'delete'
                                      ? 'Permanently delete this Relay?'
                                      : 'Revoke access to this Relay?',
                                )
                              )
                                return;
                              void act(async () => {
                                const result = await relayRequest<{
                                  code?: string;
                                }>(op, { id: r.id });
                                codes.current.delete(r.id);
                                setShared(result.code || '');
                                if (result.code)
                                  codes.current.set(r.id, result.code);
                                await load();
                              });
                            }}
                          >
                            {op === 'rotate'
                              ? 'Replace access code'
                              : op === 'delete'
                                ? 'Delete Relay'
                                : 'Revoke access'}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  );
                })}
              </>
            )}
          </section>
        )}
        {shared && (
          <section className="relay-result">
            <h2>Ready to share</h2>
            <output className="relay-code">{shared}</output>
            <div className="relay-row">
              <button onClick={() => void copy(shared)}>Copy code</button>
              <button onClick={() => void copy(linkFor(shared))}>
                Copy link
              </button>
            </div>
            <img
              src={image}
              width="180"
              height="180"
              alt="QR code for this Relay"
            />
            <a href={image} download="quivra-relay.gif">
              Save QR image
            </a>
          </section>
        )}
        <p role="status" aria-live="polite">
          {busy ? 'Contacting Relay…' : notice}
        </p>
      </div>
      <footer>Crafted by RHLIVERSE</footer>
    </main>
  );
}
