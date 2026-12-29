import React, { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { useBack } from '../lib/useBack';
import { LinearGradient } from 'expo-linear-gradient';
import { findInstitution } from '../auth/account';
import { describeError, UserError } from '../lib/errors';
import { Button, Card, Field, Icon, IconBadge, Notice, s, Segments, Text } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';

const emblem = require('../../assets/emblem.png');

function Frame({ title, detail, children }: { title: string; detail: string; children: React.ReactNode }) {
  const { c } = useTheme();
  const { notice } = useAuth();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={a.frame} keyboardShouldPersistTaps="handled">
          <View style={a.plate}><Image source={emblem} style={a.emblem} resizeMode="contain" accessibilityLabel="Campus Nexus" /></View>
          <View style={{ gap: 6 }}>
            <Text variant="display" accessibilityRole="header">{title}</Text>
            <Text color={c.soft}>{detail}</Text>
          </View>
          {!!notice && <Notice tone="warn" icon="information-circle">{notice}</Notice>}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Runs one submission at a time and turns failures into a message for the person. */
function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (cause) {
      setError(cause instanceof UserError ? cause.message : describeError(cause, 'Something went wrong. Please try again.'));
    } finally { setBusy(false); }
  };
  return { busy, error, submit, clear: () => setError('') };
}

type Area = 'start' | 'school' | 'nurseiq' | 'exams';
const AREAS: { area: Area; title: string; detail: string; icon: React.ComponentProps<typeof Icon>['name'] }[] = [
  { area: 'school', title: 'School LMS', detail: 'Students and staff of a college', icon: 'school' },
  { area: 'nurseiq', title: 'NurseIQ', detail: 'NCLEX, FQE and NCK revision', icon: 'bulb' },
  { area: 'exams', title: 'Examination module', detail: 'Sit an online exam', icon: 'create' },
];
type Mode = 'register' | 'signin';
/** NurseIQ learners have their own accounts; no college code is needed. */
function LearnerScreen({ back }: { back: React.ReactNode }) {
  const { learnerSignIn, learnerRegister } = useAuth();
  const [mode, setMode] = useState<Mode>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const joining = mode === 'register';
  const ready = /^\S+@\S+\.\S+$/.test(email.trim()) && password.length >= (joining ? 8 : 1) && (!joining || name.trim().length > 2);
  const { busy, error, submit, clear } = useSubmit(async () => {
    if (!joining) return learnerSignIn(email.trim(), password);
    if (!(await learnerRegister(name.trim(), email.trim().toLowerCase(), password))) { setSent(true); setMode('signin'); }
  });
  return (
    <Frame title="NurseIQ" detail="NCLEX, FQE and NCK revision. Create a free account to start.">
      <Segments<Mode> value={mode} onChange={v => { setMode(v); clear(); }} options={[{ value: 'register', label: 'New account' }, { value: 'signin', label: 'Sign in' }]} />
      {sent && <Notice tone="good" icon="mail">Open the confirmation link we emailed you, then sign in here.</Notice>}
      {joining && <Field label="Full name" value={name} onChangeText={v => { setName(v); clear(); }} autoComplete="name" />}
      <Field label="Email" value={email} onChangeText={v => { setEmail(v); clear(); }} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      <Field label={joining ? 'Password (8 or more characters)' : 'Password'} value={password} onChangeText={v => { setPassword(v); clear(); }} secureTextEntry autoCapitalize="none"
        onSubmitEditing={() => ready && void submit()} />
      {!!error && <Notice tone="bad" icon="alert-circle">{error}</Notice>}
      <Button label={joining ? 'Create account' : 'Sign in'} busy={busy} disabled={!ready} onPress={() => void submit()} />
      {back}
    </Frame>
  );
}

/** The first page: which part of Campus Nexus the person wants. */
export function WelcomeScreen() {
  const [area, setArea] = useState<Area>('start');
  const { c } = useTheme();
  const { notice } = useAuth();
  useBack(area === 'start' ? null : () => setArea('start'));
  const back = <Button kind="quiet" icon="arrow-back" label="Back" onPress={() => setArea('start')} />;
  if (area === 'school') return <InstitutionScreen back={back} />;
  if (area === 'nurseiq') return <LearnerScreen back={back} />;
  if (area === 'exams') {
    return (
      <Frame title="Examination module" detail="Online examinations run in the secure exam page, not inside this app.">
        <Button icon="open" label="Open exam sign-in" onPress={() => void openLink('https://campusnexus.co.ke/examlogin')} />
        <Notice tone="neutral" icon="information-circle">Your institution may require the secure exam browser on a computer. Exam dates and released results are in School LMS.</Notice>
        {back}
      </Frame>
    );
  }
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={a.welcome}>
      <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={a.banner}>
        <SafeAreaView edges={['top']} style={a.bannerInner}>
          <View style={a.plate}><Image source={emblem} style={a.emblem} resizeMode="contain" accessibilityLabel="Campus Nexus" /></View>
          <Text variant="display" color="#FFFFFF" accessibilityRole="header">Welcome to Campus Nexus</Text>
          <Text color="#F6DCE3">What would you like to open?</Text>
        </SafeAreaView>
      </LinearGradient>
      <View style={a.choices}>
        {!!notice && <Notice tone="warn" icon="information-circle">{notice}</Notice>}
        {AREAS.map(x => (
          <Card key={x.area} label={x.title} onPress={() => setArea(x.area)} style={a.choice}>
            <IconBadge name={x.icon} size={52} />
            <View style={s.grow}><Text variant="heading">{x.title}</Text><Text variant="small" color={c.soft}>{x.detail}</Text></View>
            <Icon name="arrow-forward-circle" size={28} color={c.brand} />
          </Card>
        ))}
      </View>
    </ScrollView>
  );
}

export function InstitutionScreen({ back }: { back?: React.ReactNode }) {
  const { chooseInstitution } = useAuth();
  const [code, setCode] = useState('');
  const { busy, error, submit, clear } = useSubmit(async () => chooseInstitution(await findInstitution(code)));
  return (
    <Frame title="Find your campus" detail="Enter the 3-digit code your institution gave you.">
      <Field label="Institution code" value={code} onChangeText={v => { setCode(v.replace(/\D/g, '').slice(0, 3)); clear(); }}
        keyboardType="number-pad" maxLength={3} placeholder="000" style={a.code} onSubmitEditing={() => code.length === 3 && void submit()} />
      {!!error && <Notice tone="bad" icon="alert-circle">{error}</Notice>}
      <Button label="Continue" busy={busy} disabled={code.length !== 3} onPress={() => void submit()} />
      {back}
    </Frame>
  );
}

export function SignInScreen() {
  const { c } = useTheme();
  const { institution, chooseInstitution, signIn } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  const ready = !!identifier.trim() && !!password;
  const { busy, error, submit, clear } = useSubmit(() => signIn(identifier.trim(), password));
  return (
    <Frame title="Welcome back" detail="Use the same details as the Campus Nexus website.">
      <Pressable accessibilityRole="button" accessibilityLabel={`${institution?.institution_name}. Change institution`}
        disabled={busy} onPress={() => chooseInstitution(null)} style={[a.campus, { backgroundColor: c.brandSoft }]}>
        <Icon name="school" size={20} color={c.brand} />
        <Text variant="strong" color={c.brand} style={s.grow}>{institution?.institution_name}</Text>
        <Text variant="small" color={c.brand} style={s.bold}>Change</Text>
      </Pressable>
      <Field label="Email or username" value={identifier} onChangeText={v => { setIdentifier(v); clear(); }} autoCapitalize="none"
        autoCorrect={false} autoComplete="username" keyboardType="email-address" returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()} submitBehavior="submit" />
      <Field ref={passwordRef} label="Password" value={password} onChangeText={v => { setPassword(v); clear(); }} secureTextEntry={!visible}
        autoCapitalize="none" autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => ready && void submit()}
        trailing={<Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} hitSlop={12}
          onPress={() => setVisible(v => !v)}><Icon name={visible ? 'eye-off' : 'eye'} size={21} color={c.soft} /></Pressable>} />
      {!!error && <Notice tone="bad" icon="alert-circle">{error}</Notice>}
      <Button label="Sign in" busy={busy} disabled={!ready} onPress={() => void submit()} />
      <Pressable accessibilityRole="link" hitSlop={8} style={a.link} onPress={() => void openLink('https://campusnexus.co.ke/forgot-password.html')}>
        <Text variant="strong" color={c.brand}>Forgot your password?</Text>
      </Pressable>
    </Frame>
  );
}

export function OtpScreen() {
  const { submitOtp, signOut } = useAuth();
  const [code, setCode] = useState('');
  const { busy, error, submit, clear } = useSubmit(() => submitOtp(code));
  return (
    <Frame title="Verify it’s you" detail="Enter the 6-digit code from your authenticator app.">
      <Field label="Authenticator code" value={code} onChangeText={v => { setCode(v.replace(/\D/g, '').slice(0, 6)); clear(); }}
        keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" placeholder="000000" style={a.code}
        onSubmitEditing={() => code.length === 6 && void submit()} />
      {!!error && <Notice tone="bad" icon="alert-circle">{error}</Notice>}
      <Button label="Verify" busy={busy} disabled={code.length !== 6} onPress={() => void submit()} />
      <Button label="Cancel sign-in" kind="quiet" onPress={() => void signOut()} />
    </Frame>
  );
}

export function LockScreen() {
  const { unlock, signOut } = useAuth();
  React.useEffect(() => { void unlock(); }, [unlock]);
  return (
    <Frame title="App locked" detail="Unlock with your fingerprint, face or screen lock.">
      <Button label="Unlock" icon="lock-open" onPress={() => void unlock()} />
      <Button label="Sign out" kind="quiet" onPress={() => void signOut()} />
    </Frame>
  );
}

const a = StyleSheet.create({
  welcome: { flexGrow: 1, paddingBottom: 32 },
  banner: { borderBottomLeftRadius: 36, borderBottomRightRadius: 36, paddingBottom: 56 },
  bannerInner: { gap: 12, padding: 24, paddingTop: 36, width: '100%', maxWidth: 480, alignSelf: 'center' },
  choices: { gap: 14, paddingHorizontal: 18, marginTop: -32, width: '100%', maxWidth: 480, alignSelf: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 20 },
  frame: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
  // The emblem has navy artwork, so it always sits on white.
  plate: { width: 104, height: 104, borderRadius: 28, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  emblem: { width: 82, height: 82 },
  code: { fontSize: 24, fontWeight: '700', letterSpacing: 8 },
  campus: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 15, paddingHorizontal: 15, paddingVertical: 13 },
  link: { alignSelf: 'center', paddingVertical: 8 },
});
