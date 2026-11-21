import { useEffect, useRef, useState } from 'react';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { hasSupabaseConfig, supabase } from './supabase';
import AdminPage from './AdminPage';
import { CodeStep, SetupStep, hasVerifiedFactor, needsCode } from './TwoStep';
import { createIdleWatch } from './security';

const SIGNED_OUT_IDLE = 'You were signed out after 30 minutes without activity.';
const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

function Login({ onSignedIn, notice }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) { setError(signInError.message); setBusy(false); return; }
    const refused = await onSignedIn();
    if (refused) { setError(refused); setBusy(false); }
  };

  return <main className="login-shell"><section className="login-card">
    <div className="brand-mark"><ShieldCheck size={27} /></div>
    <p className="eyebrow">Ujuzi Kidigitali</p><h1>Admin control centre</h1>
    <p className="login-copy">Sign in with an account listed in the protected administrators table.</p>
    {notice && !error && <div className="form-error">{notice}</div>}
    <form onSubmit={submit}>
      <label>Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <div className="form-error">{error}</div>}
      <button disabled={busy}><LockKeyhole size={17} />{busy ? 'Checking…' : 'Secure sign in'}</button>
    </form>
  </section></main>;
}

// What the screen shows: 'loading', 'login', 'code' (enter a code),
// 'setup' (set up an authenticator app first) or 'panel'.
export default function App() {
  const [view, setView] = useState('loading');
  const [notice, setNotice] = useState('');
  // Set when two-step setup could not start (Supabase TOTP off), so the
  // admin is not sent back to the setup screen in a loop.
  const setupSkipped = useRef(false);

  const signOut = async (message = '') => {
    await supabase.auth.signOut();
    setupSkipped.current = false;
    setNotice(message);
    setView('login');
  };

  // Decides where a signed-in session goes. Returns a message when the account
  // may not use the panel (and signs it out).
  const route = async (stillWanted = () => true) => {
    // Admin rights can depend on the code, so the code comes before the admin check.
    if (await needsCode()) { if (stillWanted()) setView('code'); return ''; }
    const { data: allowed, error } = await supabase.rpc('is_admin');
    if (!stillWanted()) return '';
    if (error || allowed !== true) {
      const message = 'This account has no admin access. If it is an admin account, two-step sign-in may need setting up first: ask another admin.';
      await signOut(message);
      return message;
    }
    let ready = setupSkipped.current;
    if (!ready) {
      try { ready = await hasVerifiedFactor(); } catch { ready = false; }
    }
    if (stillWanted()) { setNotice(''); setView(ready ? 'panel' : 'setup'); }
    return '';
  };

  useEffect(() => {
    let active = true;
    if (!hasSupabaseConfig) { setView('login'); return () => { active = false; }; }
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      if (!data.session) { setView('login'); return; }
      await route(() => active);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_, session) => {
      if (!session && active) setView('login');
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  // An open panel signs out after 30 quiet minutes. Checked every minute and
  // whenever the tab comes back into view (a sleeping laptop skips timers).
  useEffect(() => {
    if (view !== 'panel') return undefined;
    const watch = createIdleWatch({ onIdle: () => { signOut(SIGNED_OUT_IDLE); } });
    const touch = () => watch.touch();
    const check = () => watch.check();
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    ACTIVITY.forEach(name => window.addEventListener(name, touch, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(check, 60 * 1000);
    return () => {
      ACTIVITY.forEach(name => window.removeEventListener(name, touch));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [view]);

  if (!hasSupabaseConfig) return <main className="login-shell"><section className="login-card">
    <div className="brand-mark"><ShieldCheck size={27} /></div>
    <p className="eyebrow">Configuration needed</p><h1>Connect Supabase</h1>
    <p className="login-copy">Create <code>.env.local</code> in the Admin Panel folder and set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart the development server.</p>
  </section></main>;
  if (view === 'loading') return <main className="splash"><div className="spinner" />Checking secure session…</main>;
  if (view === 'code') return <CodeStep onDone={() => route()} onCancel={() => signOut()} />;
  if (view === 'setup') return <SetupStep
    onDone={(result) => { if (result?.skipped) setupSkipped.current = true; return route(); }}
    onCancel={() => signOut()} />;
  if (view === 'login') return <Login notice={notice} onSignedIn={() => route()} />;
  return <AdminPage onSignOut={() => signOut()} />;
}
