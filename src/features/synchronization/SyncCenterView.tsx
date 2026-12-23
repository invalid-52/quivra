import { useState } from 'react';
import type { AttachmentRecord } from '../../types/quivra';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  ExternalLink,
  FileUp,
  Lock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { formatRelativeTime } from '../../utils/dates';
import { formatBytes } from '../../utils/security';
import { createVaultSignedUrl, deleteVaultAttachment, uploadAttachmentToVault } from '../../services/vaultService';
import { ProtectedCloudGate } from '../../components/ProtectedCloudGate';

export function SyncCenterView() {
  const {
    supabaseConfigured,
    authUser,
    workspaceId,
    syncState,
    syncQueue,
    syncConflicts,
    lastSyncedAt,
    lastSyncError,
    attachments,
    addAttachment,
    removeAttachment,
    syncNow,
    resolveSyncConflict,
    pushToast,
  } = useWorkspace();

  const [uploading, setUploading] = useState(false);

  const handleVaultUpload = async (files: FileList | null) => {
    if (!files || !authUser || !workspaceId) {
      pushToast({ tone: 'warning', message: 'Sign in with a cloud account to upload files to the Private Vault.' });
      return;
    }
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const rec = await uploadAttachmentToVault(file, {
          userId: authUser.id,
          workspaceId,
          aiApproved: false,
        });
        await addAttachment(rec);
        pushToast({ tone: 'success', message: `Uploaded "${file.name}" to Private Vault.` });
      }
    } catch (err) {
      pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Vault upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const uploadLocal = async (att: AttachmentRecord) => {
    if (!authUser || !workspaceId || uploading || !att.dataUrl.startsWith('data:')) return;
    setUploading(true);
    try {
      const data = atob(att.dataUrl.split(',')[1]);
      const bytes = Uint8Array.from(data, c=>c.charCodeAt(0));
      const file = new File([bytes],att.name,{type:att.mimeType});
      const saved = await uploadAttachmentToVault(file,{userId:authUser.id,workspaceId,itemId:att.itemId,attachmentId:att.id});
      await addAttachment({...saved, id:att.id, dataUrl:att.dataUrl});
      pushToast({tone:'success',message:'Uploaded to your private vault.'});
    } catch {
      pushToast({tone:'error',message:'Could not confirm the upload. Sync the note and check your connection before retrying.'});
    } finally {setUploading(false)}
  };

  const handleOpenSigned = async (storagePath?: string) => {
    if (!storagePath) return;
    const url = await createVaultSignedUrl(storagePath, 300);
    if (!url) {
      pushToast({ tone: 'error', message: 'Unable to generate short-lived signed URL.' });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <ProtectedCloudGate
      featureName="Cloud Sync & Private Vault"
      description="Sign in to sync notes, check for conflicts and open your private files."
      destinationId="sync"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Sync Center & Private Vault</h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Check which edits are saved on this device, resolve conflicts and manage your private files.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!authUser || !workspaceId || syncState === 'syncing'}
          onClick={() => void syncNow()}
        >
          <RefreshCw size={14} /> {syncState === 'syncing' ? 'Syncing…' : 'Sync Now'}
        </button>
      </div>

      {/* Sync Status Summary */}
      <div className="atlas-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <div>
          <div className="section-heading">Connection Mode</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 650 }}>
            {syncState === 'synced' ? (
              <CheckCircle2 size={16} color="var(--accent-primary)" />
            ) : syncState === 'offline' || syncState === 'local-only' ? (
              <CloudOff size={16} color="var(--accent-amber)" />
            ) : (
              <Cloud size={16} color="var(--accent-secondary)" />
            )}
            <span style={{ textTransform: 'capitalize' }}>
              {!supabaseConfigured ? 'Local Only' : !authUser ? 'Guest Mode (Local)' : syncState}
            </span>
          </div>
        </div>

        <div>
          <div className="section-heading">Pending Queue</div>
          <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '1.15rem' }}>{syncQueue.length}</strong>
        </div>

        <div>
          <div className="section-heading">Conflicts</div>
          <strong style={{ fontFamily: 'var(--font-mono)', fontSize: '1.15rem', color: syncConflicts.length > 0 ? 'var(--accent-amber)' : undefined }}>
            {syncConflicts.length}
          </strong>
        </div>

        <div>
          <div className="section-heading">Last Confirmed Cloud Sync</div>
          <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            {lastSyncedAt ? formatRelativeTime(lastSyncedAt) : 'Not synced yet'}
          </span>
        </div>
      </div>

      {lastSyncError && (
        <div className="atlas-card" style={{ borderColor: 'var(--accent-coral)', fontSize: '0.84rem', color: 'var(--accent-coral)' }}>
          Last sync error: {lastSyncError}
        </div>
      )}

      {/* Conflict Resolution */}
      {syncConflicts.length > 0 && (
        <section className="atlas-card" style={{ borderColor: 'var(--accent-amber)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, color: 'var(--accent-amber)' }}>
            <AlertTriangle size={16} />
            <strong>Revision Conflicts Detected ({syncConflicts.length})</strong>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {syncConflicts.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <strong>{c.title}</strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Local v{c.localVersion} vs Cloud v{c.remoteVersion}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => void resolveSyncConflict(c.id, 'keep-local')}>
                    Keep Local Version
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void resolveSyncConflict(c.id, 'keep-remote')}>
                    Accept Cloud Version
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void resolveSyncConflict(c.id, 'keep-both')}>
                    Keep Both as Copy
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Durable Sync Queue */}
      <section className="atlas-card">
        <div className="section-heading">Durable Mutation Queue ({syncQueue.length})</div>
        {syncQueue.length === 0 ? (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            {authUser ? 'All local edits are synchronized with Supabase.' : 'Queue activates automatically when signed in to a cloud account.'}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {syncQueue.map((q) => (
              <div
                key={q.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '7px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  fontSize: '0.82rem',
                }}
              >
                <span>
                  <strong>{q.entityType}</strong> · {q.operation} · <code style={{ fontFamily: 'var(--font-mono)' }}>{q.entityId.slice(0, 8)}</code>
                </span>
                <span className="pill">{q.status} (attempts: {q.attempts})</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Private Attachment Vault */}
      <section className="atlas-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={16} color="var(--accent-primary)" />
            <strong>Private files</strong>
          </div>
          <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
            <FileUp size={13} /> {uploading ? 'Uploading…' : 'Upload to Private Vault'}
            <input type="file" multiple hidden disabled={uploading} onChange={(e) => void handleVaultUpload(e.target.files)} />
          </label>
        </div>

        {attachments.length === 0 ? (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            No vault attachments stored yet. You can open uploaded files with a temporary private link.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {attachments.map((att) => (
              <div
                key={att.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  fontSize: '0.82rem',
                }}
              >
                <div>
                  <strong>{att.name}</strong> · <span style={{ color: 'var(--text-muted)' }}>{att.mimeType} · {formatBytes(att.size)}</span>
                  {!att.storagePath && <span> · On this device</span>}
                  {att.extractedText && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--accent-primary)', marginTop: 2 }}>
                      Extracted text ready ({att.extractedText.length} chars)
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  {!att.storagePath && att.dataUrl && <button className="btn btn-sm" disabled={uploading} onClick={()=>void uploadLocal(att)}>Upload to vault</button>}
                  {att.storagePath && (
                    <button type="button" className="btn btn-sm" onClick={() => void handleOpenSigned(att.storagePath)}>
                      <ExternalLink size={12} /> Open file
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={async () => {
                      if (!confirm('Delete “'+att.name+'” from '+(att.storagePath?'your private vault and this device':'this device')+'? This cannot be undone.')) return;
                      try {
                        await deleteVaultAttachment(att.id,att.storagePath);
                        await removeAttachment(att.id);
                      } catch {
                        pushToast({tone:'error',message:'Could not confirm deletion. Refresh your vault to check the file.'});
                      }
                    }}
                    aria-label={`Delete ${att.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      </div>
    </ProtectedCloudGate>
  );
}
