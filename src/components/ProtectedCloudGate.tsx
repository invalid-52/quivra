import React, { useState } from 'react';
import { Lock, LogIn } from 'lucide-react';
import { useWorkspace } from '../app/WorkspaceContext';
import type { DestinationId } from '../types/quivra';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ProtectedCloudGateProps {
  featureName: string;
  description: string;
  destinationId: DestinationId;
  children: React.ReactNode;
}

export function ProtectedCloudGate({
  featureName,
  description,
  destinationId,
  children,
}: ProtectedCloudGateProps) {
  const { authUser, supabaseConfigured, setDestination } = useWorkspace();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (authUser) {
    return <>{children}</>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="atlas-card"
        style={{
          borderColor: 'var(--accent-secondary)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 18,
          alignItems: 'center',
        }}
      >
        <div>
          <span className="pill" style={{ color: 'var(--accent-secondary)', marginBottom: 8 }}>
            <Lock size={12} /> Protected Cloud Route
          </span>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: 6 }}>
            Sign In to Unlock {featureName}
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
            {description} Your local Guest workspace remains 100% accessible offline without signing in.
          </p>

          {errorMsg && (
            <p style={{ fontSize: '0.82rem', color: 'var(--accent-coral)', marginBottom: 10 }}>{errorMsg}</p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 320 }}>
            {supabaseConfigured && (
              <GoogleSignInButton
                label="Continue with Google"
                returnTo={destinationId}
                onError={setErrorMsg}
              />
            )}
            <button
              type="button"
              className="btn"
              onClick={() => setDestination('account')}
            >
              <LogIn size={14} /> Sign In with Email & Password
            </button>
          </div>
        </div>

        <img
          className="paper-empty" src="/assets/art/ridge-960.webp"
          alt=""
          style={{ width: 210, maxWidth: '100%', justifySelf: 'center' }}
        />
      </div>
    </div>
  );
}
