import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { SESSION_KEY, supabase } from '../lib/supabase';
import { secureStorage } from '../lib/secureStorage';
import { clearCache } from '../lib/cache';
import { UserError } from '../lib/errors';
import { verifyTotp } from '../lib/totp';
import { stopNotifications } from '../notify/notify';
import { Institution, passwordSignIn, Profile, Verified, verifyAccount, findInstitution } from './account';
import { useTheme } from '../ui/theme';
import { readJson, Saved, SAVED_KEY } from './saved';

const INSTITUTION_KEY = 'cn.auth.institution';
const LEARNER_KEY = 'cn.auth.learner';
const SIGNED_OUT_KEY = 'cn.auth.signedout';
const RELOCK_AFTER_MS = 2 * 60 * 1000;

type State =
  | { status: 'booting' }
  | { status: 'signedOut' }
  | { status: 'otp' }
  | { status: 'locked'; saved: Saved; signedOut?: boolean }
  | { status: 'learner'; userId: string; email: string }
  | { status: 'signedIn'; saved: Saved };

type Auth = {
  state: State;
  institution: Institution | null;
  notice: string;
  chooseInstitution: (value: Institution | null) => void;
  signIn: (identifier: string, password: string) => Promise<void>;
  submitOtp: (code: string) => Promise<void>;
  learnerSignIn: (email: string, password: string) => Promise<void>;
  learnerRegister: (name: string, email: string, password: string) => Promise<boolean>;
  unlock: () => Promise<void>;
  setLock: (enabled: boolean) => Promise<boolean>;
  signOut: () => Promise<void>;
  lockOut: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);

/**
 * The app lock belongs to the account, not to one sign-in: it is kept on this phone after signing out,
 * and on the account itself so that a reinstalled or second phone has it too.
 */
const lockKey = (userId: string) => `cn.lock.${userId}`;
const canLock = async () => (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
async function wantsLock(userId: string): Promise<boolean> {
  try {
    let choice = await AsyncStorage.getItem(lockKey(userId));
    if (choice === null) {
      const { data } = await supabase.auth.getSession();
      choice = data.session?.user.user_metadata?.app_lock === true ? 'on' : 'off';
    }
    return choice === 'on' && await canLock();
  } catch { return false; }
}
export const useAuth = () => useContext(Context) as Auth;
export function useAccount(): Saved {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('useAccount requires a signed-in account');
  return state.saved;
}

/** Ends the session on this phone only, even when the server cannot be reached. */
async function endSession() {
  await secureStorage.removeItem(LEARNER_KEY);
  await AsyncStorage.removeItem(SIGNED_OUT_KEY);
  await stopNotifications();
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
    const saved: Saved = { institution: place, profile, lock: await wantsLock(profile.user_id) };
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
      // The college may have changed its colours or logo since this phone first signed in.
      const place = await findInstitution(previous.saved.institution.school_code).catch(() => null);
      // Read again: the person may have changed app lock while the college was being looked up.
      const latest = current.current;
      if (latest.status !== 'signedIn' || latest.saved.profile.user_id !== profile.user_id) return;
      const next = { ...latest.saved, profile, institution: place?.institution_id === latest.saved.institution.institution_id ? place : latest.saved.institution };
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
      const learner = await readJson<{ userId: string; email: string }>(LEARNER_KEY);
      if (learner && stored && !saved) { setState({ status: 'learner', ...learner }); return; }
      if (!saved || !stored) {
        // A session without a completed sign-in was abandoned at the two-factor step.
        if (stored) await endSession();
        setState({ status: 'signedOut' });
        return;
      }
      // The account's own choice wins over the copy saved with the last sign-in.
      const lock = saved.lock || await wantsLock(saved.profile.user_id);
      if (lock) {
        setState({ status: 'locked', saved: { ...saved, lock }, signedOut: await AsyncStorage.getItem(SIGNED_OUT_KEY) === 'yes' });
        return;
      }
      setState({ status: 'signedIn', saved });
      void revalidate(saved);
    })();
  }, [revalidate]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => {
      if (event !== 'SIGNED_OUT') return;
      const status = current.current.status;
      if (status !== 'signedIn' && status !== 'locked' && status !== 'learner') return;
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

  /** A NurseIQ learner is not a college account, so no institution profile is checked. */
  const openLearner = useCallback(async (user: { id: string; email?: string }) => {
    const learner = { userId: user.id, email: user.email ?? '' };
    await secureStorage.setItem(LEARNER_KEY, JSON.stringify(learner));
    setNotice('');
    setState({ status: 'learner', ...learner });
  }, []);
  const learnerSignIn = useCallback(async (email: string, password: string) => {
    await passwordSignIn(email, password);
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new UserError('Sign-in could not be completed. Please try again.');
    await openLearner(data.user);
  }, [openLearner]);
  /** Returns false when the email address has to be confirmed before signing in. */
  const learnerRegister = useCallback(async (name: string, email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, registration_source: 'nurseiq' } } });
    if (error) throw new UserError(error.message);
    if (!data.session || !data.user) return false;
    await openLearner(data.user);
    return true;
  }, [openLearner]);

  const unlock = useCallback(async () => {
    const now = current.current;
    if (now.status !== 'locked' || !(await askDevice())) return;
    await AsyncStorage.removeItem(SIGNED_OUT_KEY);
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
    await AsyncStorage.setItem(lockKey(now.saved.profile.user_id), enabled ? 'on' : 'off');
    // Best effort: without a connection the choice still holds on this phone.
    void supabase.auth.updateUser({ data: { app_lock: enabled } }).catch(() => undefined);
    const saved = { ...now.saved, lock: enabled };
    await secureStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    setState({ status: 'signedIn', saved });
    return true;
  }, []);

  /**
   * With app lock on, signing out keeps the session behind the fingerprint or screen lock, so the next
   * sign-in can use it. Alerts stop until then.
   */
  const lockOut = useCallback(async () => {
    const now = current.current;
    if (now.status !== 'signedIn' || !now.saved.lock) return;
    await AsyncStorage.setItem(SIGNED_OUT_KEY, 'yes');
    setState({ status: 'locked', saved: now.saved, signedOut: true });
    await stopNotifications();
  }, []);

  const signOut = useCallback(async () => {
    pending.current = null;
    setState({ status: 'signedOut' });
    await endSession();
  }, []);

  const { setCollege } = useTheme();
  const college = state.status === 'signedIn' || state.status === 'locked' ? state.saved.institution : state.status === 'learner' ? null : institution;
  useEffect(() => { setCollege(college ? { primary: college.primary, accent: college.accent } : null); }, [college, setCollege]);

  const value = useMemo(
    () => ({ state, institution, notice, chooseInstitution, signIn, submitOtp, learnerSignIn, learnerRegister, unlock, setLock, signOut, lockOut }),
    [state, institution, notice, chooseInstitution, signIn, submitOtp, learnerSignIn, learnerRegister, unlock, setLock, signOut, lockOut],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
