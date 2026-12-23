import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Database,
  Download,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { estimateStorageUsage, getActiveAccountScope } from '../../storage/db';
import {
  applyBackupRestore,
  buildBackupBundle,
  exportWorkspaceToMarkdown,
  inspectBackupFileContent,
  type DuplicatePolicy,
  type ImportPreviewReport,
} from '../../storage/backup';
import { formatBytes, MAX_IMPORT_BYTES } from '../../utils/security';
import { hasLegacyData } from '../../storage/migration';
import { checkGroqEdgeHealth, fetchUsageTelemetry, type GroqHealthReport } from '../../intelligence/quivraIntelligence';

export function SettingsView() {
  const {
    items,
    collections,
    links,
    revisions,
    attachments,
    flashcards,
    reviewLogs,
    capsules,
    savedSearches,
    templates,
    preferences,
    workspaceId,
    authUser,
    restoreItem,
    permanentlyDeleteItem,
    updateItem,
    updateCollection,
    updatePreferences,
    runLegacyMigrationCheck,
    reloadFromDatabase,
    pushToast,
  } = useWorkspace();

  const [quota, setQuota] = useState<{ usageBytes: number; quotaBytes: number }>({ usageBytes: 0, quotaBytes: 0 });
  const [importPreview, setImportPreview] = useState<ImportPreviewReport | null>(null);
  const [dupPolicy, setDupPolicy] = useState<DuplicatePolicy>('skip');
  const [restorePrefs, setRestorePrefs] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [groqHealth, setGroqHealth] = useState<GroqHealthReport | null>(null);
  const [usageStats, setUsageStats] = useState<{
    totalRequests: number;
    successCount: number;
    failedCount: number;
    totalTokens: number;
    recent: Array<{ id: string; mode: string; model: string; status: string; total_tokens: number; created_at: string }>;
  } | null>(null);

  useEffect(() => {
    void estimateStorageUsage().then(setQuota);
  }, [items.length, attachments.length]);

  useEffect(() => {
    if (authUser && workspaceId) {
      void fetchUsageTelemetry(workspaceId).then(setUsageStats);
    }
  }, [authUser, workspaceId]);

  const trashedItems = useMemo(() => items.filter((i) => i.status === 'trashed'), [items]);
  const legacyExists = useMemo(() => hasLegacyData(), []);

  const handleExportJson = () => {
    const bundle = buildBackupBundle({
      items,
      collections,
      links,
      revisions,
      attachments,
      flashcards,
      reviewLogs,
      capsules,
      savedSearches,
      templates,
      preferences,
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quivra-atlas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', message: 'Exported workspace data. Cloud-only files stay in your vault.' });
  };

  const handleExportMarkdown = () => {
    const active = items.filter((i) => i.status !== 'trashed');
    const md = exportWorkspaceToMarkdown(active);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quivra-workspace-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', message: `Exported ${active.length} items as Markdown.` });
  };

  const handleSelectBackupFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      pushToast({ tone: 'error', message: `Backup exceeds ${formatBytes(MAX_IMPORT_BYTES)} import limit.` });
      return;
    }
    try {
      const text = await file.text();
      setDupPolicy('skip');
      setRestorePrefs(false);
      setImportPreview(inspectBackupFileContent(text, file.size, items));
    } catch {
      setImportPreview(null);
      pushToast({tone:'error', message:'Could not read this backup. Choose a valid QUIVRA JSON file.'});
    }
  };

  const handleCommitRestore = async () => {
    if (restoring || !importPreview?.valid || !importPreview.bundle) return;
    const owner = authUser?.id ?? 'guest';
    if (getActiveAccountScope() !== owner) return;
    if (dupPolicy === 'overwrite' && !confirm('Replace matching notes and related records in this workspace? This cannot be undone.')) return;
    setRestoring(true);
    let committed = false;
    try {
      const res = await applyBackupRestore(importPreview.bundle, dupPolicy, items, restorePrefs);
      committed = true;
      if (getActiveAccountScope() !== owner) return;
      setImportPreview(null);
      await reloadFromDatabase();
      pushToast({ tone:'success', message:`Restored ${res.importedItems} items (${res.skippedItems} duplicates skipped).` });
    } catch {
      pushToast({tone:'error', message: committed ? 'Backup restored. Refresh to see your changes.' : 'Nothing was imported. Check the backup and available device space.'});
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Settings, Backups & Privacy</h2>
        <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
          Manage your browser storage, backups and AI permissions.
        </p>
      </div>

      {/* Warning Notice */}
      <div className="atlas-card" style={{ borderLeft: '3px solid var(--accent-amber)', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <AlertTriangle size={20} color="var(--accent-amber)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: '0.84rem' }}>
          <strong>Keep a backup</strong>
          <p style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
            Clearing your browser data can erase local notes. Export a backup before clearing site data or switching devices.
          </p>
        </div>
      </div>

      {/* Backups & Export */}
      <div className="atlas-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, alignItems: 'center' }}>
        <div>
          <div className="section-heading">Backup & Portability</div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 12 }}>
            Export JSON backups with local files or portable Markdown bundles. Imports always preview counts and duplicate handling before applying changes.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={handleExportJson}>
              <Download size={14} /> Export JSON Backup
            </button>
            <button type="button" className="btn" onClick={handleExportMarkdown}>
              <Download size={14} /> Export Markdown
            </button>
            <label className="btn" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Restore Backup
              <input
                type="file"
                accept="application/json"
                hidden
                onChange={(e) => void handleSelectBackupFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </div>
        <img
          className="paper-empty" src="/assets/art/tide-960.webp"
          alt=""
          style={{ width: 200, maxWidth: '100%', justifySelf: 'center' }}
        />
      </div>

      {/* Import Restoration Preview */}
      {importPreview && (
        <div className="atlas-card" style={{ borderColor: importPreview.valid ? 'var(--accent-primary)' : 'var(--accent-coral)' }}>
          <div className="section-heading">Backup Restoration Preview</div>
          {!importPreview.valid ? (
            <div style={{ color: 'var(--accent-coral)', fontSize: '0.85rem' }}>
              {importPreview.errors.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <span className="pill">Items: {importPreview.counts.items}</span>
                <span className="pill" style={{ color: 'var(--accent-primary)' }}>New: {importPreview.counts.newItems}</span>
                <span className="pill" style={{ color: 'var(--accent-amber)' }}>Duplicates: {importPreview.counts.duplicateItems}</span>
                <span className="pill">Collections: {importPreview.counts.collections}</span>
                <span className="pill">Links: {importPreview.counts.links}</span>
                <span className="pill">Flashcards: {importPreview.counts.flashcards}</span>
              </div>

              {importPreview.warnings.length > 0 && (
                <div style={{ color: 'var(--accent-amber)', fontSize: '0.78rem' }}>
                  {importPreview.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  Duplicate policy:
                  <select className="select" style={{ width: 'auto' }} value={dupPolicy} onChange={(e) => setDupPolicy(e.target.value as DuplicatePolicy)}>
                    <option value="skip">Skip duplicates (keep existing)</option>
                    <option value="keep-both">Keep both (assign new IDs)</option>
                    <option value="overwrite">Overwrite matching IDs</option>
                  </select>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={restorePrefs} onChange={(e) => setRestorePrefs(e.target.checked)} />
                  Also restore theme & workspace preferences
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary" disabled={restoring} onClick={() => void handleCommitRestore()}>
                  {restoring ? 'Restoring…' : 'Confirm Restore'}
                </button>
                <button type="button" className="btn btn-ghost" disabled={restoring} onClick={() => setImportPreview(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Storage & Legacy Migration */}
      <div className="split-2">
        <div className="atlas-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Database size={16} color="var(--accent-primary)" />
            <strong>Device storage and older data</strong>
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            IndexedDB usage: <strong>{formatBytes(quota.usageBytes)}</strong>
            {quota.quotaBytes > 0 ? ` of ${formatBytes(quota.quotaBytes)}` : ''} · Attachments stored: {attachments.length}
          </p>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 10 }}>
            Legacy <code style={{ fontFamily: 'var(--font-mono)' }}>second-brain-v1</code> key:{' '}
            {legacyExists ? 'Detected in localStorage (preserved safely).' : 'Not present.'}{' '}
            {preferences.legacyMigratedAt
              ? `Last migrated ${new Date(preferences.legacyMigratedAt).toLocaleString()} (${preferences.legacyItemCount ?? 0} items).`
              : ''}
          </p>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              void runLegacyMigrationCheck().then((res) =>
                pushToast({
                  tone: res.migratedCount > 0 ? 'success' : 'info',
                  message:
                    res.migratedCount > 0
                      ? `Migrated ${res.migratedCount} new legacy items.`
                      : 'No unmigrated legacy items found in second-brain-v1.',
                }),
              )
            }
          >
            <RefreshCw size={13} /> Check Legacy Migration
          </button>
        </div>

        {/* Synapse & Groq Intelligence Governance */}
        <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={16} color="var(--accent-secondary)" />
              <strong>Intelligence & Privacy Controls</strong>
            </div>
            {authUser && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void checkGroqEdgeHealth().then(setGroqHealth)}
              >
                <Activity size={12} /> Check Groq Health
              </button>
            )}
          </div>

          {groqHealth && (
            <div style={{ padding: 8, borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)', fontSize: '0.78rem' }}>
              Groq Edge Status: <strong>{groqHealth.available ? 'Connected & Ready' : 'Unavailable'}</strong> · Model: <code style={{ fontFamily: 'var(--font-mono)' }}>{groqHealth.model}</code>
              {groqHealth.reason ? <div style={{ color: 'var(--accent-amber)', marginTop: 2 }}>{groqHealth.reason}</div> : null}
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
            <input
              type="checkbox"
              checked={preferences.synapseEnabled}
              onChange={(e) => void updatePreferences({ synapseEnabled: e.target.checked })}
            />
            Enable local deterministic Synapse discovery engine (offline, zero external calls)
          </label>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', marginBottom: 6 }}>
              <input
                type="checkbox"
                checked={preferences.ai.enabled}
                onChange={(e) => void updatePreferences({ ai: { ...preferences.ai, enabled: e.target.checked } })}
              />
              <Bot size={14} /> Enable QUIVRA Intelligence (Groq via Authenticated Edge Function)
            </label>

            {preferences.ai.enabled && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', color: 'var(--accent-amber)' }}>
                  <input
                    type="checkbox"
                    checked={preferences.ai.consentGranted}
                    onChange={(e) =>
                      void updatePreferences({ ai: { ...preferences.ai, consentGranted: e.target.checked } })
                    }
                  />
                  I consent to sending authorized, non-restricted note excerpts to Groq via Supabase Edge Functions.
                </label>

                <div className="split-2">
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Assistant Name
                    <input
                      type="text"
                      className="input"
                      style={{ marginTop: 2, padding: '5px 8px' }}
                      value={preferences.ai.assistantName ?? 'QUIVRA Intelligence'}
                      onChange={(e) =>
                        void updatePreferences({ ai: { ...preferences.ai, assistantName: e.target.value } })
                      }
                    />
                  </label>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Style / Tone
                    <select
                      className="select"
                      style={{ marginTop: 2, padding: '5px 8px' }}
                      value={preferences.ai.tone ?? 'professional'}
                      onChange={(e) =>
                        void updatePreferences({
                          ai: { ...preferences.ai, tone: e.target.value as typeof preferences.ai.tone },
                        })
                      }
                    >
                      <option value="concise">Concise</option>
                      <option value="professional">Professional</option>
                      <option value="academic">Academic</option>
                      <option value="technical">Technical</option>
                      <option value="creative">Creative</option>
                      <option value="beginner-friendly">Beginner-friendly</option>
                      <option value="research-oriented">Research-oriented</option>
                    </select>
                  </label>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Max Context Excerpts
                    <input
                      type="number"
                      min={1}
                      max={14}
                      className="input"
                      style={{ marginTop: 2, padding: '5px 8px' }}
                      value={preferences.ai.maxContextItems ?? 8}
                      onChange={(e) =>
                        void updatePreferences({ ai: { ...preferences.ai, maxContextItems: Number(e.target.value) || 8 } })
                      }
                    />
                  </label>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Max Output Tokens
                    <input
                      type="number"
                      min={128}
                      max={2048}
                      className="input"
                      style={{ marginTop: 2, padding: '5px 8px' }}
                      value={preferences.ai.maxOutputTokens ?? 1100}
                      onChange={(e) =>
                        void updatePreferences({ ai: { ...preferences.ai, maxOutputTokens: Number(e.target.value) || 1100 } })
                      }
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AI Usage Telemetry & Privacy Exclusions */}
      <div className="split-2">
        <div className="atlas-card">
          <div className="section-heading">QUIVRA Intelligence Usage Telemetry</div>
          {!authUser ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Sign in with a cloud account to view authenticated Groq request telemetry and token usage.
            </p>
          ) : !usageStats ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Loading usage telemetry…</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <span className="pill">Requests: {usageStats.totalRequests}</span>
                <span className="pill" style={{ color: 'var(--accent-primary)' }}>Succeeded: {usageStats.successCount}</span>
                <span className="pill" style={{ color: 'var(--accent-coral)' }}>Failed/Limited: {usageStats.failedCount}</span>
                <span className="pill">Tokens Reported: {usageStats.totalTokens}</span>
              </div>
            </div>
          )}
        </div>

        <div className="atlas-card">
          <div className="section-heading">AI Privacy Exclusions</div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 8 }}>
            Collections excluded here or notes marked AI-Restricted in the Inspector are blocked both locally and inside PostgreSQL retrieval.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {collections.map((col) => (
              <button
                key={col.id}
                type="button"
                className={`pill pill-btn${col.aiExcluded ? ' active' : ''}`}
                onClick={() => void updateCollection(col.id, { aiExcluded: !col.aiExcluded })}
              >
                {col.aiExcluded ? 'Excluded: ' : 'Include: '}
                {col.name}
              </button>
            ))}
            {items
              .filter((i) => i.aiRestricted && i.status !== 'trashed')
              .map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className="pill pill-btn"
                  style={{ borderColor: 'var(--accent-amber)', color: 'var(--accent-amber)' }}
                  onClick={() => void updateItem(it.id, { aiRestricted: false })}
                >
                  Restricted Note: {it.title} (click to unrestrict)
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* Trash Bin */}
      <div className="atlas-card">
        <div className="section-heading">Trash Bin ({trashedItems.length})</div>
        {trashedItems.length === 0 ? (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Trash is empty.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {trashedItems.map((it) => (
              <div
                key={it.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div>
                  <strong>{it.title}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {it.type} · Trashed {it.trashedAt ? new Date(it.trashedAt).toLocaleString() : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => void restoreItem(it.id)}>
                    <RotateCcw size={13} /> Restore
                  </button>
                  {confirmDeleteId === it.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => {
                          void permanentlyDeleteItem(it.id);
                          setConfirmDeleteId(null);
                        }}
                      >
                        Confirm Permanent Delete
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmDeleteId(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => setConfirmDeleteId(it.id)}
                    >
                      <Trash2 size={13} /> Delete Permanently
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
