import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  LogOut,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { buildBackupBundle } from '../../storage/backup';
import { createVaultSignedUrl, uploadAttachmentToVault } from '../../services/vaultService';
import { LoginPage } from './LoginPage';
import { NewPasswordPage } from './NewPasswordPage';

export function AccountView() {
  const {
    supabaseConfigured,
    authUser,
    profile,
    workspaceId,
    guestItemCount,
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
    signOutAccount,
    updateUserProfile,
    migrateGuestToAccount,
    deleteAccountCloudData,
    pushToast,
  } = useWorkspace();


  const [migrating,setMigrating] = useState(false);
  const [editName, setEditName] = useState(profile.displayName);
  const [editBio, setEditBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setEditName(profile.displayName);
    setEditBio(profile.bio);
    if (profile.avatarPath) {
      void createVaultSignedUrl(profile.avatarPath, 600).then(setAvatarUrl);
    } else {
      const googleAvatar = (authUser?.user_metadata as { avatar_url?: string } | undefined)?.avatar_url ?? null;
      setAvatarUrl(googleAvatar);
    }
  }, [profile, authUser]);

  const handleAvatarUpload = async (file: File | null) => {
    if (!file || !authUser || !workspaceId) return;
    try {
      const rec = await uploadAttachmentToVault(file, {
        userId: authUser.id,
        workspaceId,
      });
      await updateUserProfile({ avatarPath: rec.storagePath ?? null });
    } catch (err) {
      pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Avatar upload failed.' });
    }
  };

  const handleExportAccountData = () => {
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
    a.download = `quivra-account-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authUser) return <LoginPage />;
  if (new URLSearchParams(location.search).has('recovery') && history.state?.recoveryUser === authUser.id) {
    return <NewPasswordPage key={authUser.id} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Account & Cloud Identity</h2>
        <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
          QUIVRA works completely in Guest mode offline, or connects to your private Supabase workspace for multi-device sync and Groq-powered QUIVRA Intelligence.
        </p>
      </div>

      {!supabaseConfigured ? (
        <div className="atlas-card" style={{ borderLeft: '3px solid var(--accent-amber)' }}>
          <strong>Supabase Cloud Not Configured</strong>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 4 }}>
            Add <code style={{ fontFamily: 'var(--font-mono)' }}>VITE_SUPABASE_URL</code> and{' '}
            <code style={{ fontFamily: 'var(--font-mono)' }}>VITE_SUPABASE_PUBLISHABLE_KEY</code> to{' '}
            <code style={{ fontFamily: 'var(--font-mono)' }}>.env.local</code> to enable cloud authentication, private storage, and Edge Function AI. Local Guest mode remains fully operational.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Signed-in Profile Card */}
          <div className="atlas-card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profile avatar"
                  style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--accent-primary)' }}
                />
              ) : (
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    background: 'var(--bg-elevated)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <UserCheck size={22} color="var(--accent-primary)" />
                </div>
              )}
              <div>
                <strong style={{ fontSize: '1.05rem' }}>{profile.displayName}</strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {authUser.email} · Workspace <code style={{ fontFamily: 'var(--font-mono)' }}>{workspaceId?.slice(0, 8) ?? '…'}</code>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                Upload Avatar
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void handleAvatarUpload(e.target.files?.[0] ?? null)} />
              </label>
              <button type="button" className="btn btn-sm" onClick={handleExportAccountData}>
                <Download size={13} /> Export Data
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => void signOutAccount()}>
                <LogOut size={13} /> Sign Out
              </button>
            </div>
          </div>

          {/* Guest-to-Account Migration */}
          {guestItemCount > 0 && (
            <div className="atlas-card" style={{ borderColor: 'var(--accent-primary)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <strong>Guest Workspace Data Available ({guestItemCount} items)</strong>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  Copy guest notes, collections, cards and their links to this account. Existing records stay intact. Local file attachments stay on this device unless you upload them to the vault.
                </p>
              </div>
              <button type="button" className="btn btn-primary btn-sm" disabled={migrating} onClick={async()=>{
                setMigrating(true);
                try {await migrateGuestToAccount()}
                catch {pushToast({tone:'error',message:'Could not finish importing guest data. The guest copy is still available.'})}
                finally {setMigrating(false)}
              }}>
                <ArrowRightLeft size={14} /> {migrating?'Importing…':'Import guest items'}
              </button>
            </div>
          )}

          {/* Profile Editor */}
          <div className="atlas-card split-2">
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Display Name
              <input
                type="text"
                className="input"
                style={{ marginTop: 4 }}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </label>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Research / Workspace Bio
              <input
                type="text"
                className="input"
                style={{ marginTop: 4 }}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
              />
            </label>
            <div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void updateUserProfile({ displayName: editName, bio: editBio })}
              >
                Save Profile
              </button>
            </div>
          </div>

          {/* Danger Zone: Purge Account Workspace */}
          <div className="atlas-card" style={{ borderColor: 'color-mix(in srgb, var(--accent-coral) 45%, transparent)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, color: 'var(--accent-coral)' }}>
              <ShieldAlert size={16} />
              <strong>Delete Cloud Workspace Data</strong>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 10 }}>
              Permanently deletes your cloud workspace, notes, connections, and AI conversation history from Supabase and signs out. Export a backup first if needed.
            </p>
            {!confirmDelete ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(true)}>
                Delete Cloud Workspace
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void deleteAccountCloudData().then(() => setConfirmDelete(false))}
                >
                  Confirm Permanent Purge
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
