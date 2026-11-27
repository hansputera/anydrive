'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { User } from 'firebase/auth';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
} from 'firebase/auth';
import { Eye, EyeOff, Loader2, LockKeyhole, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AnyDriveMark } from '@/components/brand/logo';
import { ProviderConvergence } from '@/components/brand/provider-convergence';
import { SiteFooter } from '@/components/layout/site-footer';
import { firebaseConfigured, getFirebaseAuth } from '@/lib/firebase/client';
import { safeNext } from '@/lib/utils';

function googleErrorMessage(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect.';
    case 'auth/email-already-in-use':
      return 'An account with that email already exists.';
    case 'auth/weak-password':
      return 'Use a password with at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const createSession = useCallback(
    async (user: User) => {
      const idToken = await user.getIdToken(true);
      const response = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? 'Could not create a session.');
      }
      const params = new URLSearchParams(window.location.search);
      router.replace(safeNext(params.get('next')));
    },
    [router],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('expired')) setError('Your session expired. Sign in again.');
    if (!firebaseConfigured) {
      setError(
        'Firebase Auth is not configured. Add NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, and NEXT_PUBLIC_FIREBASE_PROJECT_ID to .env.local.',
      );
      setReady(true);
      return;
    }
    try {
      const auth = getFirebaseAuth();
      const unsubscribe = onAuthStateChanged(auth, async (user) => {
        setReady(true);
        if (!user) return;
        try {
          await createSession(user);
        } catch {
          // A signed-in Firebase user without a valid app session can still sign in manually.
        }
      });
      return unsubscribe;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Firebase Auth could not start.');
      setReady(true);
    }
  }, [createSession]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      const credential =
        mode === 'signin'
          ? await signInWithEmailAndPassword(auth, email.trim(), password)
          : await createUserWithEmailAndPassword(auth, email.trim(), password);
      await createSession(credential.user);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setError(err instanceof Error && !code ? err.message : googleErrorMessage(code));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(getFirebaseAuth(), provider);
      await createSession(credential.user);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setError(googleErrorMessage(code));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      toast.success('Password reset email sent.');
      setError(null);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setError(googleErrorMessage(code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden bg-surface">
      <div className="pointer-events-none absolute -left-32 -top-40 h-[420px] w-[420px] rounded-full bg-[#c2e7ff]/45 blur-3xl dark:bg-[#004a77]/25" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[460px] w-[460px] rounded-full bg-[#d3e3fd]/60 blur-3xl dark:bg-[#0b57d0]/10" />

      <div className="relative flex w-full flex-1 items-center justify-center px-4 py-10">
        <div className="relative grid w-full max-w-4xl overflow-hidden rounded-[28px] border border-border/70 bg-background shadow-[0_24px_80px_rgba(31,31,31,0.12)] md:grid-cols-[1.05fr_1fr]">
        <section className="hidden flex-col justify-between bg-[#0b57d0] p-10 text-white md:flex">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-white/15 p-2">
              <AnyDriveMark size={30} />
            </div>
            <span className="text-xl font-medium tracking-tight">AnyDrive</span>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-white/70">One drive. Every bucket.</p>
            <h1 className="mt-4 max-w-sm text-4xl font-normal leading-[1.15] tracking-tight text-balance">
              Your files, across every S3 provider.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-white/75">
              Connect AWS S3, Cloudflare R2, MinIO, Wasabi, or a custom endpoint. AnyDrive merges them into one
              familiar drive.
            </p>
            <ProviderConvergence className="mt-7 max-w-[340px]" />
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px] text-white/70">
            {['Encrypted keys', 'Direct uploads', 'R2-aware'].map((item) => (
              <div key={item} className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-2">
                {item}
              </div>
            ))}
          </div>
        </section>

        <section className="p-6 sm:p-10">
          <div className="mb-7 flex items-center gap-2 md:invisible">
            <AnyDriveMark size={26} />
            <span className="text-lg font-medium">AnyDrive</span>
          </div>
          <h2 className="text-2xl font-normal tracking-tight text-foreground">
            {mode === 'signin' ? 'Sign in' : 'Create your account'}
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {mode === 'signin' ? 'Continue to your unified drive.' : 'Start with one bucket, add more later.'}
          </p>

          {error && (
            <div className="mt-5 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="pl-9"
                  required
                  disabled={!ready || !firebaseConfigured}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={handleReset}
                    disabled={busy}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  className="pl-9 pr-10"
                  required
                  minLength={6}
                  disabled={!ready || !firebaseConfigured}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-hover"
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={busy || !firebaseConfigured}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full bg-background"
            onClick={handleGoogle}
            disabled={busy || !firebaseConfigured}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
              <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4Z" />
              <path fill="#34A853" d="M12 22c2.7 0 4.9-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1a5.8 5.8 0 0 1-5.5-4H3.2v2.5A10 10 0 0 0 12 22Z" />
              <path fill="#FBBC05" d="M6.5 14a6 6 0 0 1 0-3.9V7.6H3.2a10 10 0 0 0 0 9l3.3-2.6Z" />
              <path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.8-2.8A9.5 9.5 0 0 0 12 2a10 10 0 0 0-8.8 5.6l3.3 2.5A5.8 5.8 0 0 1 12 5.9Z" />
            </svg>
            Continue with Google
          </Button>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === 'signin' ? 'New to AnyDrive?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => {
                setMode((value) => (value === 'signin' ? 'signup' : 'signin'));
                setError(null);
              }}
            >
              {mode === 'signin' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </section>
        </div>
      </div>
      <SiteFooter className="relative z-10 shrink-0 border-t border-border/40 bg-surface/80 backdrop-blur" />
    </main>
  );
}
