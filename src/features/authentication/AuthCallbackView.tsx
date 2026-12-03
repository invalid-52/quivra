import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../../app/WorkspaceContext';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';

export function AuthCallbackView() {
  const { authCallback, dismissAuthCallback, setDestination } = useWorkspace();

  if (!authCallback.active) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Authentication Callback"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'var(--bg-canvas)',
        backgroundImage: 'url("/assets/backgrounds/contours-dark.svg")',
        backgroundSize: 'cover',
      }}
    >
      <div
        className="atlas-card"
        style={{
          width: '100%',
          maxWidth: 440,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          textAlign: 'center',
        }}
      >
        <img
          src="/assets/brand/quivra-mark.svg"
          alt="QUIVRA"
          width={44}
          height={44}
          style={{ margin: '0 auto' }}
        />

        {authCallback.error ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--accent-coral)' }}>
              <AlertTriangle size={20} />
              <h2 style={{ fontSize: '1.2rem' }}>Google Sign-In Failed</h2>
            </div>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>{authCallback.error}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <GoogleSignInButton label="Retry Google Sign-In" />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  dismissAuthCallback();
                  setDestination('account');
                }}
              >
                Return to Account & Guest Workspace
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--accent-primary)' }}>
              <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} />
              <h2 style={{ fontSize: '1.2rem' }}>Completing Secure Sign-In</h2>
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              Verifying PKCE OAuth authorization code with Supabase and initializing your isolated QUIVRA Cognitive Atlas workspace…
            </p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              <ShieldCheck size={14} color="var(--accent-primary)" />
              <span>OAuth 2.0 PKCE · Account-Isolated Storage</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
