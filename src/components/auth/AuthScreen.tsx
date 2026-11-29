import React, { useEffect, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, BookOpen, KeyRound, LockKeyhole, Mail, ShieldCheck, UserRound, AlertTriangle, ExternalLink } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  updateAccountPassword
} from '../../services/auth';

interface AuthScreenProps {
  recoveryMode?: boolean;
  isGuestSession?: boolean;
  onPasswordUpdated?: () => void;
}

type AuthMode = 'login' | 'signup' | 'forgot' | 'recovery';

export const AuthScreen: React.FC<AuthScreenProps> = ({ recoveryMode = false, isGuestSession = false, onPasswordUpdated }) => {
  const [mode, setMode] = useState<AuthMode>(recoveryMode ? 'recovery' : isGuestSession ? 'signup' : 'login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [manualLinkingRequired, setManualLinkingRequired] = useState(false);
  const [confirmGuestSwitch, setConfirmGuestSwitch] = useState(false);
  const supabaseConfigured = isSupabaseConfigured();

  useEffect(() => {
    if (recoveryMode) setMode('recovery');
  }, [recoveryMode]);

  const clearFeedback = () => {
    setErrorMessage('');
    setSuccessMessage('');
    setManualLinkingRequired(false);
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    if (isGuestSession && !confirmGuestSwitch) {
      setErrorMessage('You have progress in this temporary guest session. To keep it, use Create account and preserve progress. To sign in to a different existing account, confirm below; guest progress will not be merged automatically.');
      return;
    }
    setBusy(true);
    try {
      await signInWithEmail(email, password);
    } catch (error: any) {
      setErrorMessage(error.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    if (!isGuestSession && password !== confirmPassword) {
      setErrorMessage('Your passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const result = await signUpWithEmail({ email, password, displayName, username });
      if (result.confirmationRequired) {
        setSuccessMessage(isGuestSession
          ? 'Verification email sent. Open it in this browser to keep the same student ID and preserve this guest session’s study progress. After verification, set your password to finish account setup.'
          : 'Check your inbox for the verification email. Your account will be ready after you confirm your address.');
      }
    } catch (error: any) {
      const message = error.message || 'Could not create your account.';
      setErrorMessage(message);
      setManualLinkingRequired(isGuestSession && /manual.*link|identity link|linking must be enabled/i.test(message));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setSuccessMessage('Password reset instructions have been sent if this email is registered.');
    } catch (error: any) {
      setErrorMessage(error.message || 'Could not send the reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecovery = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    if (password !== confirmPassword) {
      setErrorMessage('Your passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await updateAccountPassword(password);
      setSuccessMessage('Password updated. You can continue to your study space.');
      onPasswordUpdated?.();
    } catch (error: any) {
      setErrorMessage(error.message || 'Could not update your password.');
    } finally {
      setBusy(false);
    }
  };


  const title = mode === 'login' ? 'Welcome back.' : mode === 'signup' ? 'Create your account.' : mode === 'forgot' ? 'Reset your password.' : 'Choose a new password.';
  const subtitle = mode === 'login'
    ? (isGuestSession ? 'Sign in to an existing account. Your current guest progress will remain separate unless you first preserve it.' : 'Sign in to continue your preparation.')
    : mode === 'signup'
      ? 'Create a secure Zenneet account and keep your progress across devices.'
      : mode === 'forgot'
        ? 'We’ll send you a secure password reset link.'
        : 'Choose a strong password for your Zenneet account.';

  return (
    <div className="min-h-screen bg-[#f7f8f2] px-4 py-8 text-slate-950 sm:px-6 lg:px-8">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden space-y-8 lg:block">
          <div className="inline-flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-lime-300 shadow-lg"><BookOpen className="h-5 w-5" /></span>
            <span className="text-2xl font-black tracking-[-0.07em]">zenneet<span className="text-lime-600">.</span></span>
          </div>
          <div className="max-w-xl space-y-5">
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-lime-700">A smarter way to prepare</p>
            <h1 className="font-editorial-serif text-6xl font-bold leading-[1.04] tracking-[-0.045em]">Your preparation.<br /><span className="text-lime-700">Your data.</span><br />Your progress.</h1>
            <p className="max-w-lg text-base leading-7 text-slate-500">Keep your tests, practice history, mistakes and performance analysis connected to one secure student account.</p>
          </div>
          <div className="grid max-w-xl grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><ShieldCheck className="mb-4 h-5 w-5 text-lime-700" /><p className="text-sm font-bold">Private progress</p><p className="mt-1 text-xs leading-5 text-slate-500">Your personal records stay tied to your own account.</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><Activity className="mb-4 h-5 w-5 text-lime-700" /><p className="text-sm font-bold">Real performance</p><p className="mt-1 text-xs leading-5 text-slate-500">Analysis generated from actual quiz and CBT attempts.</p></div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          <div className="mb-7 flex items-center justify-between lg:hidden">
            <div className="inline-flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-950 text-lime-300"><BookOpen className="h-4 w-4" /></span><span className="text-xl font-black tracking-[-0.07em]">zenneet<span className="text-lime-600">.</span></span></div>
            <span className="rounded-full bg-lime-100 px-3 py-1 text-[10px] font-bold text-lime-900">Student workspace</span>
          </div>

          {!supabaseConfigured && (
            <div role="alert" className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-950">
              <p className="text-xs font-black">Authentication is not configured</p>
              <p className="mt-1 text-[11px] leading-5 text-rose-800">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your deployment environment, then rebuild the app. Zenneet will not open student features without a verified account session.</p>
            </div>
          )}

          {isGuestSession && (
            <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div><p className="text-xs font-black">Temporary guest session detected</p><p className="mt-1 text-[11px] leading-5 text-amber-900">Create an account from this session to preserve its quiz, CBT and mistake history. Avoid signing into a different account until you have saved this progress.</p></div>
            </div>
          )}

          <div className="rounded-[28px] border border-slate-200/90 bg-white p-6 shadow-[0_24px_80px_rgba(15,23,42,0.08)] sm:p-8">
            <div className="mb-7">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-lime-100 text-lime-800">
                {mode === 'recovery' ? <KeyRound className="h-5 w-5" /> : mode === 'forgot' ? <Mail className="h-5 w-5" /> : mode === 'signup' ? <UserRound className="h-5 w-5" /> : <LockKeyhole className="h-5 w-5" />}
              </div>
              <h2 className="font-editorial-serif text-3xl font-bold tracking-[-0.04em]">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">{subtitle}</p>
            </div>

            {(mode === 'login' || mode === 'signup') && !recoveryMode && (
              <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button type="button" onClick={() => { setMode('login'); setConfirmGuestSwitch(false); clearFeedback(); }} className={`rounded-lg py-2.5 text-xs font-bold transition ${mode === 'login' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500'}`}>Log in</button>
                <button type="button" onClick={() => { setMode('signup'); setConfirmGuestSwitch(false); clearFeedback(); }} className={`rounded-lg py-2.5 text-xs font-bold transition ${mode === 'signup' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500'}`}>Create account</button>
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <Field label="Email address" type="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="email" />
                <div>
                  <Field label="Password" type='password' value={password} onChange={setPassword} placeholder="Your password" autoComplete="current-password" />
                  <div className="mt-2 flex justify-end"><button type="button" onClick={() => { setMode('forgot'); clearFeedback(); }} className="text-xs font-bold text-lime-800 hover:text-lime-950">Forgot password?</button></div>
                </div>
                {isGuestSession && <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900"><input type="checkbox" checked={confirmGuestSwitch} onChange={(event) => setConfirmGuestSwitch(event.target.checked)} className="mt-1" /><span>I understand that signing into a different existing account will not automatically merge this guest session’s progress.</span></label>}
                <button disabled={busy || !supabaseConfigured} className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-lime-800 disabled:cursor-not-allowed disabled:opacity-60">{busy ? 'Signing in…' : 'Log in'} <ArrowRight className="h-4 w-4" /></button>
              </form>
            )}

            {mode === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-4">
                <Field label="Display name" value={displayName} onChange={setDisplayName} placeholder="How should we call you?" autoComplete="name" />
                <Field label="Username" value={username} onChange={(value) => setUsername(value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24))} placeholder="your_username" autoComplete="username" />
                <Field label="Email address" type="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="email" />
                {!isGuestSession && <>
                  <Field label="Password (8+ characters)" type='password' value={password} onChange={setPassword} placeholder="Create a strong password" autoComplete="new-password" />
                  <Field label="Confirm password" type="password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Enter it again" autoComplete="new-password" />
                </>}
                {isGuestSession && <div className="space-y-2"><p className="rounded-xl border border-lime-200 bg-lime-50 px-3 py-2.5 text-[11px] leading-5 text-lime-900">After you verify this email, Zenneet will ask you to create a password. Your existing guest progress stays attached to this same account.</p><p className="px-1 text-[10px] leading-5 text-slate-500">Already have a Zenneet account with this email? Use Log in instead. Signing into another account does not automatically merge this guest session’s history.</p></div>}
                <button disabled={busy || !supabaseConfigured} className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-lime-800 disabled:cursor-not-allowed disabled:opacity-60">{busy ? 'Creating account…' : 'Create account'} <ArrowRight className="h-4 w-4" /></button>
                <p className="text-center text-[11px] leading-5 text-slate-400">You may need to verify your email before signing in.</p>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <Field label="Email address" type="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="email" />
                <button disabled={busy || !supabaseConfigured} className="w-full rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-lime-800 disabled:opacity-60">{busy ? 'Sending…' : 'Send reset link'}</button>
                <button type="button" onClick={() => { setMode('login'); setConfirmGuestSwitch(false); clearFeedback(); }} className="flex w-full items-center justify-center gap-2 py-2 text-xs font-bold text-slate-500 hover:text-slate-900"><ArrowLeft className="h-3.5 w-3.5" /> Back to login</button>
              </form>
            )}

            {mode === 'recovery' && (
              <form onSubmit={handleRecovery} className="space-y-4">
                <Field label="New password" type="password" value={password} onChange={setPassword} placeholder="At least 8 characters" autoComplete="new-password" />
                <Field label="Confirm new password" type="password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Enter it again" autoComplete="new-password" />
                <button disabled={busy || !supabaseConfigured} className="w-full rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-lime-800 disabled:opacity-60">{busy ? 'Updating…' : 'Update password'}</button>
              </form>
            )}

            {errorMessage && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-800">{errorMessage}</div>}
            {manualLinkingRequired && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-black text-amber-950">One-time Supabase setting required</p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-5 text-amber-900"><li>Open Authentication → Sign In / Providers.</li><li>Find User Sessions / Identity Linking.</li><li>Enable <strong>Manual Linking</strong>, save, then retry Create account.</li></ol>
                <a href="https://supabase.com/dashboard/project/pgesdqfpaujhalithcfw/auth/providers" target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-2 text-[11px] font-bold text-amber-950 hover:bg-amber-100">Open Supabase Auth Settings <ExternalLink className="h-3 w-3" /></a>
              </div>
            )}
            {successMessage && <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">{successMessage}</div>}

            <div className="mt-7 border-t border-slate-100 pt-5 text-center text-[10px] leading-5 text-slate-400">A verified Zenneet account is required for mock generation, Chapter Quiz, Mistake Revision and Study Rooms.</div>
          </div>
          <p className="mt-5 text-center text-[10px] leading-5 text-slate-400">By continuing, you agree to use Zenneet respectfully and keep your account credentials private.</p>
        </section>
      </div>
    </div>
  );
};

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}

const Field: React.FC<FieldProps> = ({ label, value, onChange, type = 'text', placeholder, autoComplete }) => (
  <label className="block space-y-1.5">
    <span className="text-[11px] font-bold text-slate-700">{label}</span>
    <input
      type={type}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      autoComplete={autoComplete}
      required
      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-lime-400 focus:bg-white focus:ring-4 focus:ring-lime-100"
    />
  </label>
);
