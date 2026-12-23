import { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { requireSupabase } from '../../lib/supabase';
import { AuthFrame } from './AuthFrame';

export function NewPasswordPage() {
  const [shown,setShown] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [done,setDone] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const password = String(data.get('password') || '');
    if(password!==data.get('confirmation')) {
      setNotice('Passwords don’t match. Try again.');
      return;
    }
    setNotice('');
    setBusy(true);
    try {
      const client = requireSupabase();
      const {data: session, error: sessionError} = await client.auth.getSession();
      if (sessionError || !session.session || session.session.user.id !== history.state?.recoveryUser) {
        setNotice('Your recovery session changed. Request a new recovery link.');
        return;
      }
      const {error} = await client.auth.updateUser({password});
      if (error) setNotice(error.message);
      else {
        window.history.replaceState({}, '', '/account');
        setDone(true);
      }
    } catch {
      setNotice('Could not confirm the update. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  return <AuthFrame>
    <header><h1>{done?'Password updated':'Set a new password'}</h1>
      <p>{done?'Your new password is ready to use.':'Choose at least 8 characters for your QUIVRA account.'}</p>
    </header>
    {notice && <p role="alert">{notice}</p>}
    {!done && <form onSubmit={submit}>
      <div className="login-password">
        <label>New password<input name="password" type={shown?'text':'password'} autoComplete="new-password" minLength={8} required/></label>
        <button type="button" onClick={()=>setShown(!shown)} aria-label={shown?'Hide passwords':'Show passwords'}>{shown?<EyeOff size={16}/>:<Eye size={16}/>}</button>
      </div>
      <label>Confirm password<input name="confirmation" type={shown?'text':'password'} autoComplete="new-password" minLength={8} required/></label>
      <button type="submit" disabled={busy}>{busy?'Updating…':'Update password'}<ArrowRight size={15}/></button>
    </form>}
    <p><a href="/account">Return to account</a></p>
  </AuthFrame>;
}
