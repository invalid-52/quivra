import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, UserRound } from 'lucide-react';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { useWorkspace } from '../../app/WorkspaceContext';
import { AuthFrame } from './AuthFrame';

type Mode = 'signin' | 'signup' | 'reset';

export function LoginPage() {
  const {signInWithEmail,signUpWithEmail,sendPasswordReset,setDestination,supabaseConfigured} = useWorkspace();
  const [mode, setMode] = useState<Mode>(()=>new URLSearchParams(location.search).has('recovery')?'reset':'signin');
  const [emailInput,setEmailInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [notice, setNotice] = useState(mode==='reset'?'Open a fresh recovery link in this browser to set a new password.':'');
  const signup = mode === 'signup';
  const reset = mode === 'reset';
  const heading = useRef<HTMLHeadingElement>(null);
  const previousMode = useRef(mode);
  useLayoutEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    window.scrollTo({top: 0, behavior: 'instant'});
    heading.current?.focus({preventScroll:true});
  }, [mode]);
  function change(next: Mode) {
    setMode(next);
    setShow(false);
    setNotice('');
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !supabaseConfigured) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password') ?? '');
    setBusy(true);
    setNotice('');
    try {
      if (reset) {
        const result = await sendPasswordReset(email);
        setNotice(result.ok ? 'Check your inbox for password recovery instructions.' : result.error || 'Could not send recovery email.');
      } else if (signup) {
        const result = await signUpWithEmail(email,password,[data.get('first'),data.get('last')].join(' ').trim());
        if (!result.ok) setNotice(result.error || 'Registration failed.');
        else if (result.needsConfirmation) {
          change('signin');
          setNotice('Check your inbox to confirm your email, then sign in.');
        }
      } else {
        const result = await signInWithEmail(email,password);
        if (!result.ok) setNotice(result.error || 'Sign in failed.');
      }
    } catch {
      setNotice('Unable to reach your account. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return <AuthFrame>
      <header><h1 ref={heading} tabIndex={-1}>{signup ? 'Create your workspace' : reset ? 'Reset your password' : 'Welcome to QUIVRA'}</h1>
      <p>{reset ? 'Enter the email you use for QUIVRA.' : signup ? 'Start your personal knowledge atlas.' : 'Sign in to continue to your private workspace.'}</p></header>
      {!reset && <><div className="login-options">
        <GoogleSignInButton returnTo="account" onError={setNotice}/>
        <button type="button" onClick={()=>setDestination('today')}><UserRound size={16}/>Continue as guest</button>
      </div><div className="login-divider">OR</div></>}
      {!supabaseConfigured && <p role="status">Cloud sign-in is unavailable in this installation. Guest notes stay on this device.</p>}
      {notice && <p role="alert">{notice}</p>}
      <form key={mode} onSubmit={submit}>
        {signup && <div className="login-options">
          <label>First name<input name="first" autoComplete="given-name" maxLength={50} required/></label>
          <label>Last name<input name="last" autoComplete="family-name" maxLength={50}/></label>
        </div>}
        <label>Email Address<input name="email" value={emailInput} onChange={e=>setEmailInput(e.target.value)} type="email" placeholder="you@example.com" autoComplete="email" required/></label>
        {!reset && <div className="login-password">
          <label>Password<input name="password" type={show?'text':'password'} placeholder={signup?'At least 8 characters':'Enter your password'} autoComplete={signup?'new-password':'current-password'} minLength={signup?8:undefined} required/></label>
          <button type="button" onClick={()=>setShow(!show)} aria-label={show?'Hide password':'Show password'}>{show?<EyeOff size={16}/>:<Eye size={16}/>}</button>
        </div>}
        {mode==='signin' && <button type="button" disabled={busy} onClick={()=>change('reset')}>Forgot password?</button>}
        {signup && <p className="login-privacy">Guest notes stay on this device until you choose to import them. You control which notes Cognitive Lens can use.</p>}
        <button type="submit" disabled={busy || !supabaseConfigured}>{busy?'Please wait…':signup?'Create Private Workspace':reset?'Send Recovery Email':'Sign In to QUIVRA'}<ArrowRight size={15}/></button>
      </form>
      <p>{signup?'Already have an account? ':reset?'':'New to QUIVRA? '}<button disabled={busy} onClick={()=>change(mode==='signin'?'signup':'signin')}>{mode==='signin'?'Create Account':'Sign In'}</button></p>
  </AuthFrame>;
}
