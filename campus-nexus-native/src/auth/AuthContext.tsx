import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { SESSION_KEY, supabase } from '../lib/supabase';
import { secureStorage } from '../lib/secureStorage';
import { clearCache } from '../lib/cache';
import { UserError } from '../lib/errors';
import { verifyTotp } from '../lib/totp';
import { Institution, passwordSignIn, Profile, Verified, verifyAccount } from './account';

/** What this phone remembers about the last completed sign-in. Two-factor secrets are never stored. */
type Saved = { institution: Institution; profile: Profile; lock: boolean };
const SAVED_KEY = 'cn.auth.account';
const INSTITUTION_KEY = 'cn.auth.institution';
const RELOCK_AFTER_MS = 2 * 60 * 1000;

type State =
  | { status: 'booting' }
  | { status: 'signedOut' }
  | { status: 'otp' }
  | { status: 'locked'; saved: Saved }
  | { status: 'signedIn'; saved: Saved };

type Auth = {
  state: State;
  institution: Institution | null;
  notice: string;
  chooseInstitution: (value: Institution | null) => void;
  signIn: (identifier: string, password: string) => Promise<void>;
  submitOtp: (code: string) => Promise<void>;
  unlock: () => Promise<void>;
  setLock: (enabled: boolean) => Promise<boolean>;
  signOut: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);
export const useAuth = () => useContext(Context) as Auth;
export function useAccount(): Saved {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('useAccount requires a signed-in account');
  return state.saved;
}

async function readJson<T>(key: string): Promise<T | null> {
  try { const raw = await secureStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; }
  catch { return null; }
}

/** Ends the session on this phone only, even when the server cannot be reached. */
async function endSession() {
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* removed below */ }
  await secureStorage.removeItem(SESSION_KEY);
  await secureStorage.removeItem(SAVED_KEY);
  await clearCache();
}

const askDevice = async () =>
  (await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Campus Nexus' })).success;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: 'booting' });
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [notice, setNotice] = useState('');
  const pending = useRef<(Verified & { institution: Institution }) | null>(null);
  const current = useRef(state);
  current.current = state;

  const finish = useCallback(async (profile: Profile, place: Institution) => {
    const saved: Saved = { institution: place, profile, lock: false };
    // Writing this record is what marks the sign-in, including two-factor, as complete.
    await secureStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    setNotice('');
    setState({ status: 'signedIn', saved });
  }, []);

  const revalidate = useCallback(async (saved: Saved) => {
    try {
      const { profile } = await verifyAccount(saved.profile.user_id, saved.institution);
      if (profile.twoFactor && !saved.profile.twoFactor) throw new UserError('Two-factor sign-in was turned on. Please sign in again.');
      const previous = current.current;
      if (previous.status !== 'signedIn' || previous.saved.profile.user_id !== profile.user_id) return;
      const next = { ...previous.saved, profile };
      await secureStorage.setItem(SAVED_KEY, JSON.stringify(next));
      setState({ status: 'signedIn', saved: next });
    } catch (cause) {
      // Offline or a server fault: keep showing saved data. Only a definite refusal signs out.
      if (!(cause instanceof UserError)) return;
      await endSession();
      setNotice(cause.message);
      setState({ status: 'signedOut' });
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const [saved, place] = await Promise.all([readJson<Saved>(SAVED_KEY), readJson<Institution>(INSTITUTION_KEY)]);
      setInstitution(place);
      const stored = await secureStorage.getItem(SESSION_KEY).catch(() => null);
      if (!saved || !stored) {
        // A session without a completed sign-in was abandoned at the two-factor step.
        if (stored) await endSession();
        setState({ status: 'signedOut' });
        return;
      }
      if (saved.lock) { setState({ status: 'locked', saved }); return; }
      setState({ status: 'signedIn', saved });
      void revalidate(saved);
    })();
  }, [revalidate]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => {
      if (event !== 'SIGNED_OUT') return;
      const status = current.current.status;
      if (status !== 'signedIn' && status !== 'locked') return;
      // Deferred: auth calls made inside this callback would deadlock the client.
      setTimeout(() => {
        void endSession();
        setNotice('Your session ended. Please sign in again.');
        setState({ status: 'signedOut' });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let left: number | null = null;
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'background') { left = Date.now(); return; }
      if (next !== 'active' || left === null) return;
      const away = Date.now() - left;
      left = null;
      const now = current.current;
      if (now.status === 'signedIn' && now.saved.lock && away > RELOCK_AFTER_MS) {
        setState({ status: 'locked', saved: now.saved });
      }
    });
    return () => subscription.remove();
  }, []);

  const chooseInstitution = useCallback((value: Institution | null) => {
    setNotice('');
    setInstitution(value);
    void (value ? secureStorage.setItem(INSTITUTION_KEY, JSON.stringify(value)) : secureStorage.removeItem(INSTITUTION_KEY));
  }, []);

  const signIn = useCallback(async (identifier: string, password: string) => {
    if (!institution) throw new UserError('Choose your institution first.');
    setNotice('');
    await passwordSignIn(identifier, password);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new UserError('Sign-in could not be completed. Please try again.');
      const verified = await verifyAccount(data.user.id, institution);
      if (!verified.profile.twoFactor) { await finish(verified.profile, institution); return; }
      if (!verified.twoFactorSecret) {
        throw new UserError('Two-factor sign-in is on, but no authenticator is set up. Contact your institution administrator.');
      }
      pending.current = { ...verified, institution };
      setState({ status: 'otp' });
    } catch (cause) {
      await endSession();
      throw cause;
    }
  }, [institution, finish]);

  const submitOtp = useCallback(async (code: string) => {
    const waiting = pending.current;
    if (!waiting?.twoFactorSecret) throw new UserError('Please sign in again.');
    if (!verifyTotp(code, waiting.twoFactorSecret)) throw new UserError('That code is not correct or has expired. Use the newest one.');
    pending.current = null;
    await finish(waiting.profile, waiting.institution);
  }, [finish]);

  const unlock = useCallback(async () => {
    const now = current.current;
    if (now.status !== 'locked' || !(await askDevice())) return;
    setState({ status: 'signedIn', saved: now.saved });
    void revalidate(now.saved);
  }, [revalidate]);

  const setLock = useCallback(async (enabled: boolean) => {
    const now = current.current;
    if (now.status !== 'signedIn') return false;
    if (enabled && (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) {
      throw new UserError('Set up a fingerprint, face or screen lock in your phone settings first.');
    }
    if (!(await askDevice())) return false;
    const saved = { ...now.saved, lock: enabled };
    await secureStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    setState({ status: 'signedIn', saved });
    return true;
  }, []);

  const signOut = useCallback(async () => {
    pending.current = null;
    setState({ status: 'signedOut' });
    await endSession();
  }, []);

  const value = useMemo(
    () => ({ state, institution, notice, chooseInstitution, signIn, submitOtp, unlock, setLock, signOut }),
    [state, institution, notice, chooseInstitution, signIn, submitOtp, unlock, setLock, signOut],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
