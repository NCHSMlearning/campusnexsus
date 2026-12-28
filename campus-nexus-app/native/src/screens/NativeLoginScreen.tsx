import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { hmac } from '@noble/hashes/hmac';
import { sha1 } from '@noble/hashes/sha1';

/** RFC 4226/6238 TOTP verification using a React Native-safe SHA-1 HMAC. */
function decodeBase32Secret(value: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = value.toUpperCase().replace(/[=\\s-]/g, '');
  let bits = 0;
  let buffer = 0;
  const bytes: number[] = [];
  for (const character of normalized) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) throw new Error('The saved authenticator secret is invalid.');
    buffer = (buffer << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  if (!bytes.length) throw new Error('The saved authenticator secret is empty.');
  return new Uint8Array(bytes);
}

function verifyTotp(token: string, secret: string): boolean {
  if (!/^\\d{6}$/.test(token)) return false;
  const key = decodeBase32Secret(secret);
  const now = Math.floor(Date.now() / 1000);
  for (const drift of [-1, 0, 1]) {
    const counter = BigInt(Math.floor(now / 30) + drift);
    const message = new Uint8Array(8);
    let value = counter;
    for (let index = 7; index >= 0; index -= 1) {
      message[index] = Number(value & 0xffn);
      value >>= 8n;
    }
    const digest = hmac(sha1, key, message);
    const offset = digest[digest.length - 1] & 0x0f;
    const binary = ((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff);
    const expected = String(binary % 1_000_000).padStart(6, '0');
    let difference = 0;
    for (let i = 0; i < 6; i += 1) difference |= expected.charCodeAt(i) ^ token.charCodeAt(i);
    if (difference === 0) return true;
  }
  return false;
}

import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type NativeInstitution = {
  institution_id: string;
  institution_name?: string | null;
  school_code: string | number;
  logo_url?: string | null;
};

export type NativeProfile = {
  user_id: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
  status?: string | null;
  login_enabled?: boolean | null;
  institution_id?: string | null;
  program?: string | null;
  department?: string | null;
  student_id?: string | null;
  intake_year?: string | null;
  intake_month?: string | null;
  admission_year?: string | null;
  academic_year?: string | null;
  current_academic_year?: string | null;
  admission_number?: string | null;
  current_block?: string | null;
  block?: string | null;
  current_semester?: string | null;
  semester?: string | null;
  current_term?: string | null;
  term?: string | null;
  year_of_study?: string | number | null;
  current_year_of_study?: string | number | null;
  current_year?: string | number | null;
  year_of_intake?: string | number | null;
  year?: string | number | null;
  two_factor_enabled?: boolean | null;
  two_factor_secret?: string | null;
};

type AuthenticatedAccount = { user: User; profile: NativeProfile };
type Props = {
  institution: NativeInstitution;
  onAuthenticated: (account: AuthenticatedAccount) => void;
  onBack: () => void;
};

type Challenge = { challenge: string; signature: string; a: number; b: number };

export default function NativeLoginScreen({ institution, onAuthenticated, onBack }: Props) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [answer, setAnswer] = useState('');
  const [pending, setPending] = useState<AuthenticatedAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const loadChallenge = useCallback(async () => {
    setChallenge(null);
    setAnswer('');
    try {
      const { data, error: challengeError } = await supabase.functions.invoke(
        'login-arithmetic-challenge',
        { body: { action: 'challenge' } },
      );
      if (challengeError) throw challengeError;
      if (!data?.success || !data.challenge || !data.signature ||
          !Number.isFinite(Number(data.a)) || !Number.isFinite(Number(data.b))) {
        throw new Error('Security verification is temporarily unavailable.');
      }
      setChallenge({
        challenge: String(data.challenge),
        signature: String(data.signature),
        a: Number(data.a),
        b: Number(data.b),
      });
      setMessage('');
      setError(false);
    } catch {
      setError(true);
      setMessage('Could not load the security check. Check your connection and retry.');
    }
  }, []);

  useEffect(() => { void loadChallenge(); }, [loadChallenge]);

  async function verifyChallenge(): Promise<void> {
    if (!challenge || !/^\d{1,4}$/.test(answer.trim())) {
      throw new Error('Complete the security check before signing in.');
    }
    const { data, error: verifyError } = await supabase.functions.invoke(
      'login-arithmetic-challenge',
      { body: {
        action: 'verify',
        challenge: challenge.challenge,
        signature: challenge.signature,
        answer: answer.trim(),
      } },
    );
    if (verifyError || data?.success !== true || data?.verified !== true) {
      await loadChallenge();
      throw new Error(data?.error || 'Security answer was not accepted. Try the new question.');
    }
  }

  async function authenticate(): Promise<AuthenticatedAccount> {
    const cleanIdentifier = identifier.trim();
    if (cleanIdentifier.includes('@')) {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanIdentifier,
        password,
      });
      if (authError) throw authError;
      if (!data.user || !data.session?.refresh_token) {
        throw new Error('Campus Nexus did not establish a complete secure session.');
      }
    } else {
      const { data, error: resolverError } = await supabase.functions.invoke('username-login', {
        body: { username: cleanIdentifier, password },
      });
      if (resolverError || !data?.access_token || !data?.refresh_token) {
        throw new Error(resolverError?.message || 'Invalid username or password, or this account cannot use username sign-in.');
      }
      const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (sessionError) throw sessionError;
      if (!sessionData.user || !sessionData.session?.refresh_token) {
        throw new Error('Username sign-in did not establish a complete secure session.');
      }
    }

    const { data: userResult, error: userError } = await supabase.auth.getUser();
    if (userError || !userResult.user) throw new Error('Your authenticated account could not be confirmed.');

    const { data: profileData, error: profileError } = await supabase.rpc('get_my_login_profile');
    if (profileError) throw new Error('Could not load your Campus Nexus account profile.');
    const profile = profileData as NativeProfile | null;
    if (!profile?.user_id || profile.user_id !== userResult.user.id) {
      throw new Error('Your account profile does not match the authenticated account.');
    }

    const [membershipResult, superadminResult] = await Promise.all([
      supabase.from('institution_users')
        .select('institution_id, role, status')
        .eq('user_id', userResult.user.id)
        .eq('role', 'institution_admin')
        .eq('status', 'active'),
      supabase.rpc('is_current_user_superadmin'),
    ]);

    if (!superadminResult.error &&
        (superadminResult.data === true || superadminResult.data?.is_superadmin === true)) {
      profile.role = 'superadmin';
    } else if (!membershipResult.error && Array.isArray(membershipResult.data) && membershipResult.data.length) {
      profile.role = 'institution_admin';
      profile.institution_id = membershipResult.data[0].institution_id;
    }

    const normalizedRole = String(profile.role || '').toLowerCase();
    if (!['superadmin', 'super_admin'].includes(normalizedRole) &&
        profile.institution_id !== institution.institution_id) {
      throw new Error('This account does not belong to the selected institution. Check the institution code.');
    }
    if (!['approved', 'active'].includes(String(profile.status || '').toLowerCase()) ||
        profile.login_enabled === false) {
      throw new Error('Your account is awaiting institution administrator approval.');
    }

    return { user: userResult.user, profile };
  }

  async function signIn() {
    if (busy) return;
    if (!identifier.trim() || !password) {
      setError(true);
      setMessage('Enter your username or email and password.');
      return;
    }
    if (!challenge) {
      setError(true);
      setMessage('Security verification is not ready. Tap refresh and try again.');
      return;
    }
    setBusy(true);
    setMessage('Verifying security check…');
    setError(false);
    try {
      await verifyChallenge();
      setMessage('Signing in securely…');
      const account = await authenticate();
      setPassword('');
      if (account.profile.two_factor_enabled && account.profile.two_factor_secret) {
        setPending(account);
        setMessage('Enter the six-digit code from your authenticator app.');
        setError(false);
      } else {
        onAuthenticated(account);
      }
    } catch (cause) {
      try { await supabase.auth.signOut({ scope: 'local' }); } catch {}
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'Sign-in failed. Please try again.');
      await loadChallenge();
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    if (busy || !pending) return;
    const token = otp.replace(/\D/g, '');
    if (!/^\d{6}$/.test(token)) {
      setError(true);
      setMessage('Enter the six-digit authenticator code.');
      return;
    }
    setBusy(true);
    try {
      const secret = pending.profile.two_factor_secret || '';
      if (!verifyTotp(token, secret)) {
        throw new Error('The authenticator code is incorrect or expired. Try the latest code.');
      }
      const account = {
        user: pending.user,
        profile: { ...pending.profile, two_factor_secret: undefined },
      };
      setOtp('');
      setPending(null);
      onAuthenticated(account);
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'Two-factor verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelOtp() {
    setPending(null);
    setOtp('');
    try { await supabase.auth.signOut({ scope: 'local' }); } catch {}
    setMessage('Sign-in cancelled. Enter your credentials to try again.');
    setError(false);
    await loadChallenge();
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <Pressable onPress={onBack} accessibilityRole="button" style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>
          <Text style={styles.topLabel}>SECURE CAMPUS ACCESS</Text>
        </View>
        <Text style={styles.brand}>Campus <Text style={styles.accent}>Nexus</Text></Text>
        <Text style={styles.institution}>{institution.institution_name || 'Your institution'} · Code {institution.school_code}</Text>
        <View style={styles.card}>
          {pending ? (
            <>
              <Text style={styles.heading}>Two-factor verification</Text>
              <Text style={styles.copy}>Open Google Authenticator, Microsoft Authenticator or Authy and enter the current six-digit code.</Text>
              <Text style={styles.label}>Authenticator code</Text>
              <TextInput value={otp} onChangeText={v => setOtp(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor="#7892A9"
                style={styles.input} accessibilityLabel="Six-digit authenticator code"/>
              <Pressable disabled={busy} onPress={verifyOtp} style={[styles.button,busy&&styles.disabled]}>
                {busy ? <ActivityIndicator color="#fff"/> : <Text style={styles.buttonText}>Verify and continue</Text>}
              </Pressable>
              <Pressable disabled={busy} onPress={cancelOtp} style={styles.secondary}><Text style={styles.secondaryText}>Cancel sign-in</Text></Pressable>
            </>
          ) : (
            <>
              <Text style={styles.heading}>Sign in to your campus</Text>
              <Text style={styles.copy}>Use your existing Campus Nexus username, email address or supported staff login.</Text>
              <Text style={styles.label}>Username or email</Text>
              <TextInput value={identifier} onChangeText={setIdentifier} autoCapitalize="none"
                autoCorrect={false} keyboardType="email-address" textContentType="username"
                placeholder="Username or email address" placeholderTextColor="#7892A9" style={styles.input}
                returnKeyType="next" accessibilityLabel="Username or email address"/>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput value={password} onChangeText={setPassword} secureTextEntry={!showPassword}
                  autoCapitalize="none" textContentType="password" placeholder="Your password"
                  placeholderTextColor="#7892A9" style={[styles.input,styles.passwordInput]}
                  onSubmitEditing={signIn} returnKeyType="go" accessibilityLabel="Password"/>
                <Pressable onPress={() => setShowPassword(v => !v)} style={styles.showPassword}>
                  <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
                </Pressable>
              </View>
              <View style={styles.challenge}>
                <View style={styles.challengeHead}><Text style={styles.label}>Security check</Text>
                  <Pressable onPress={loadChallenge} disabled={busy}><Text style={styles.refresh}>Refresh</Text></Pressable></View>
                {challenge ? <Text style={styles.question}>{challenge.a} + {challenge.b} = ?</Text> :
                  <Text style={styles.question}>Loading security check…</Text>}
                <TextInput value={answer} onChangeText={setAnswer} keyboardType="number-pad"
                  maxLength={4} placeholder="Answer" placeholderTextColor="#7892A9" style={styles.input}
                  accessibilityLabel="Security check answer"/>
              </View>
              <Pressable disabled={busy || !challenge} onPress={signIn} style={[styles.button,(busy||!challenge)&&styles.disabled]}>
                {busy ? <ActivityIndicator color="#fff"/> : <Text style={styles.buttonText}>Sign in securely  →</Text>}
              </Pressable>
            </>
          )}
          {!!message && <Text accessibilityLiveRegion="polite" style={[styles.message,error&&styles.error]}>{message}</Text>}
        </View>
        <Text style={styles.footer}>Protected by Campus Nexus authentication and institution access controls.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles=StyleSheet.create({
  flex:{flex:1},
  screen:{flexGrow:1,justifyContent:'center',paddingHorizontal:22,paddingVertical:28,backgroundColor:'#061A30'},
  topRow:{flexDirection:'row',alignItems:'center',gap:12,marginBottom:26},
  back:{width:40,height:40,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:'#123B5C'},
  backText:{fontSize:32,color:'#fff',lineHeight:35},
  topLabel:{fontSize:10,fontWeight: '800',letterSpacing:1.4,color:'#83D8E9'},
  brand:{textAlign:'center',fontSize:30,fontWeight:'900',letterSpacing:-1,color:'#fff'},
  accent:{color:'#62C4EF'},
  institution:{textAlign:'center',fontSize:12,color:'#B9D1E4',marginTop:8,marginBottom:25},
  card:{padding:22,borderRadius:25,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033'},
  heading:{fontSize:23,fontWeight:'900',color:'#fff',letterSpacing:-.5},
  copy:{fontSize:13,lineHeight:20,color:'#C0D5E7',marginTop:8,marginBottom:22},
  label:{fontSize:12,fontWeight: '700',color:'#E2EFF9',marginBottom:9},
  input:{height:54,borderRadius:14,borderWidth:1,borderColor:'#9BC8E566',backgroundColor:'#061C32',paddingHorizontal:15,color:'#fff',fontSize:15},
  passwordWrap:{position:'relative',justifyContent:'center',marginBottom:16},
  passwordInput:{paddingRight:68},
  showPassword:{position:'absolute',right:13,padding:8},
  showText:{fontSize:12,fontWeight:'800',color:'#72CFF3'},
  challenge:{padding:13,borderRadius:15,backgroundColor:'#061F37',borderWidth:1,borderColor:'#9BC8E544',marginBottom:18},
  challengeHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  refresh:{fontSize:12,fontWeight:'800',color:'#72CFF3'},
  question:{fontSize:19,fontWeight:'900',letterSpacing:1,color:'#fff',marginBottom:10},
  button:{height:54,borderRadius:14,backgroundColor:'#128DBB',alignItems:'center',justifyContent:'center',marginTop:4},
  buttonText:{fontSize:14,fontWeight: '800',color:'#fff'},
  secondary:{alignItems:'center',padding:14},
  secondaryText:{fontSize:13,fontWeight: '700',color:'#9FC8E2'},
  disabled:{opacity:.6},
  message:{fontSize:12,lineHeight:18,color:'#9EE8D8',marginTop:14},
  error:{color:'#FFB5B5'},
  footer:{textAlign:'center',fontSize:10,lineHeight:16,color:'#91ABC2',marginTop:20},
});
