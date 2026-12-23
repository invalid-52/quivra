import { useWorkspace } from '../../app/WorkspaceContext';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { AuthFrame } from './AuthFrame';

export function AuthCallbackView() {
  const { authCallback, dismissAuthCallback, setDestination } = useWorkspace();
  if (!authCallback.active) return null;
  return <AuthFrame>
    {authCallback.error ? <>
      <h1>Sign-in link failed</h1>
      <p role="alert">{authCallback.error}</p>
      <div className="login-options">
        <GoogleSignInButton label="Retry Google Sign-In" />
        <button type="button" onClick={()=>{dismissAuthCallback();setDestination('account')}}>Return to Account &amp; Guest Workspace</button>
      </div>
    </> : <h1 role="status">Opening your workspace…</h1>}
  </AuthFrame>;
}
