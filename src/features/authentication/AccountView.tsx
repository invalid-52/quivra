import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  ShieldAlert,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { buildBackupBundle } from '../../storage/backup';
import { createVaultSignedUrl, uploadAttachmentToVault } from '../../services/vaultService';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { requireSupabase } from '../../lib/supabase';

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
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOutAccount,
    updateUserProfile,
    migrateGuestToAccount,
    deleteAccountCloudData,
    pushToast,
  } = useWorkspace();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [editName, setEditName] = useState(profile.displayName);
  const [editBio, setEditBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [recovering, setRecovering] = useState(() => new URLSearchParams(location.search).has('recovery'));
  const [newPassword, setNewPassword] = useState('');

  async function finishRecovery(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const {error} = await requireSupabase().auth.updateUser({password:newPassword});
      if (error) {
        pushToast({tone:'error', message:error.message});
        return;
      }
      setNewPassword('');
      setRecovering(false);
      history.replaceState({}, '', '/account');
      pushToast({tone:'success',message:'Your password has been updated.'});
    } finally {
      setBusy(false);
    }
  }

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

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    if (mode === 'signin') {
      const res = await signInWithEmail(email, password);
      if (!res.ok) setStatusMsg(res.error ?? 'Sign in failed.');
    } else if (mode === 'signup') {
      const res = await signUpWithEmail(email, password, displayName);
      if (!res.ok) setStatusMsg(res.error ?? 'Registration failed.');
      else if (res.needsConfirmation) {
        setStatusMsg('Verification email sent. Please confirm your email address, then sign in.');
      }
    } else {
      const res = await sendPasswordReset(email);
      if (!res.ok) setStatusMsg(res.error ?? 'Password recovery failed.');
      else setStatusMsg('Password recovery instructions sent to your email.');
    }
    setBusy(false);
  };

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
      ) : !authUser ? (
        <div className="split-2" style={{ alignItems: 'stretch' }}>
          {/* Auth Form */}
          <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`pill pill-btn${mode === 'signin' ? ' active' : ''}`}
                onClick={() => {
                  setMode('signin');
                  setStatusMsg(null);
                }}
              >
                <LogIn size={12} /> Sign In
              </button>
              <button
                type="button"
                className={`pill pill-btn${mode === 'signup' ? ' active' : ''}`}
                onClick={() => {
                  setMode('signup');
                  setStatusMsg(null);
                }}
              >
                <UserPlus size={12} /> Create Account
              </button>
              <button
                type="button"
                className={`pill pill-btn${mode === 'reset' ? ' active' : ''}`}
                onClick={() => {
                  setMode('reset');
                  setStatusMsg(null);
                }}
              >
                <KeyRound size={12} /> Recover
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {mode === 'signup' && (
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Display Name
                  <input
                    type="text"
                    className="input"
                    style={{ marginTop: 3 }}
                    placeholder="Your name…"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </label>
              )}

              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Email Address
                <input
                  type="email"
                  required
                  className="input"
                  style={{ marginTop: 3 }}
                  placeholder="you@domain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>

              {mode !== 'reset' && (
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Password
                  <input
                    type="password"
                    required
                    minLength={8}
                    className="input"
                    style={{ marginTop: 3 }}
                    placeholder="Minimum 8 characters…"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              )}

              {statusMsg && (
                <p role="status" style={{ fontSize: '0.82rem', color: 'var(--accent-amber)' }}>{statusMsg}</p>
              )}

              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy
                  ? 'Processing…'
                  : mode === 'signin'
                    ? 'Sign In to QUIVRA'
                    : mode === 'signup'
                      ? 'Create Private Workspace'
                      : 'Send Recovery Email'}
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
              <GoogleSignInButton
                label="Continue with Google"
                returnTo="account"
                onError={(msg) => setStatusMsg(msg)}
              />
              <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', margin: 0 }}>
                <strong>Guest Mode</strong> · {items.length} local {items.length === 1 ? 'item' : 'items'}. Sign in to sync across devices.
              </p>
            </div>
          </div>

          {/* Cognitive Atlas Onboarding Card */}
          <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <img
                src="/assets/artwork/atlas-hero.webp"
                alt="QUIVRA Cognitive Atlas"
                style={{ width: '100%', height: 170, objectFit: 'cover', borderRadius: 'var(--radius-md)', marginBottom: 12 }}
              />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 6 }}>
                Your notes stay on this device
              </h3>
              <ul style={{ margin: '0 0 0 18px', fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                <li>Keep writing offline, even without an account.</li>
                <li>After signing in, choose whether to copy guest notes into your private workspace.</li>
                <li>Before resetting this device, export a backup or check that your changes have synced.</li>
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {recovering && (
            <form className="atlas-card" onSubmit={finishRecovery}>
              <label>New password
                <input className="input" type="password" autoComplete="new-password" required minLength={8}
                  value={newPassword} onChange={e => setNewPassword(e.target.value)} />
              </label>
              <button className="btn btn-primary" type="submit" disabled={busy}>Update password</button>
            </form>
          )}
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
                  Import items captured while in Guest Mode into this authenticated cloud workspace without overwriting existing records.
                </p>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void migrateGuestToAccount()}>
                <ArrowRightLeft size={14} /> Migrate Guest Items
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
