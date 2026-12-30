import React, { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { useBack } from '../lib/useBack';
import { StatusBar } from 'expo-status-bar';
import { AppearanceButton } from '../ui/Appearance';
import { FirstRunGuide } from '../ui/Guide';
import { PreviewNotice } from '../ui/UpdateCard';
import { Enter, LoadingOverlay } from '../ui/motion';
import { LinearGradient } from 'expo-linear-gradient';
import { findInstitution } from '../auth/account';
import { describeError, UserError } from '../lib/errors';
import { Button, Card, Field, Icon, Notice, s, Segments, Text } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';
import { Chip, faded, Feature, Glass, LOOKS, white } from '../ui/art';

const emblem = require('../../assets/emblem.png');

/** A coloured header with the logo, and the form on a raised card under it. */
function Frame({ title, detail, logo, extra, children }: { title: string; detail: string; logo?: string | null; extra?: React.ReactNode; children: React.ReactNode }) {
  const { c } = useTheme();
  const { notice } = useAuth();
  const [failed, setFailed] = useState(false);
  const own = !!logo && /^https:/.test(logo) && !failed;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={a.welcome} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={a.banner}>
          <View style={[a.orb, a.orbTop]} />
          <View style={[a.orb, a.orbLow]} />
          <SafeAreaView edges={['top']} style={a.bannerInner}>
            <View style={a.themeButton}><AppearanceButton color={c.onHero} /></View>
            <View style={a.brandBlock}>
              <View style={a.plate}>
                <Image source={own ? { uri: logo! } : emblem} onError={() => setFailed(true)} style={a.emblem} resizeMode="contain" accessibilityLabel="Logo" />
              </View>
              <Text variant="title" color={c.onHero} style={s.center} accessibilityRole="header">{title}</Text>
              <Text variant="small" color={c.onHeroSoft} style={s.center}>{detail}</Text>
              {extra}
            </View>
          </SafeAreaView>
        </LinearGradient>
        <View style={a.choices}>
          <Enter>
            <Card style={a.form}>
              {!!notice && <Notice tone="warn" icon="information-circle">{notice}</Notice>}
              {children}
            </Card>
          </Enter>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
    <Frame title="NurseIQ" detail="Practise questions, see why each answer is right, and track your progress." extra={(
      <View style={a.programmes}>{(['nclex', 'fqe', 'nck'] as const).map(id => (
        <View key={id} style={s.grow}><Feature look={LOOKS[id]} style={a.programme}><Icon name={LOOKS[id].icon} size={24} color={white} /><Text variant="strong" color={white}>{id.toUpperCase()}</Text></Feature></View>
      ))}</View>
    )}>
      <Segments<Mode> value={mode} onChange={v => { setMode(v); clear(); }} options={[{ value: 'register', label: 'New account' }, { value: 'signin', label: 'Sign in' }]} />
      <LoadingOverlay visible={busy} title={joining ? 'Creating your account' : 'Signing you in'} detail="NurseIQ" />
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
      <StatusBar style="light" />
      <FirstRunGuide />
      <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={a.banner}>
        <View style={[a.orb, a.orbTop]} />
        <View style={[a.orb, a.orbLow]} />
        <SafeAreaView edges={['top']} style={a.bannerInner}>
          <View style={a.themeButton}><AppearanceButton color={c.onHero} /></View>
          <Enter>
            <View style={a.brandBlock}>
              <View style={a.plate}><Image source={emblem} style={a.emblem} resizeMode="contain" accessibilityLabel="Campus Nexus" /></View>
              <Text variant="display" color={c.onHero} style={s.center} accessibilityRole="header">Welcome to Campus Nexus</Text>
              <Text color={c.onHeroSoft} style={s.center}>Learn, revise and pass. Where to today?</Text>
            </View>
          </Enter>
        </SafeAreaView>
      </LinearGradient>
      <View style={a.choices}>
        <PreviewNotice />
        {!!notice && <Notice tone="warn" icon="information-circle">{notice}</Notice>}
        <Enter order={1}>
          <Feature look={LOOKS.iq} label="NurseIQ" onPress={() => setArea('nurseiq')} style={a.featured}>
            <View style={s.between}><Glass icon="bulb" size={58} /><Chip label="Free trial" /></View>
            <Text variant="title" color={white}>NurseIQ</Text>
            <Text color={faded}>Revise smarter and walk into your licensing exam ready.</Text>
            <View style={a.chipRow}><Chip label="NCLEX" /><Chip label="FQE" /><Chip label="NCK" /><View style={s.grow} /><Icon name="arrow-forward-circle" size={34} color={white} /></View>
          </Feature>
        </Enter>
        <Enter order={2}>
          <View style={a.pair}>
            <View style={s.grow}><Feature look={LOOKS.school} label="School LMS" onPress={() => setArea('school')}>
              <Glass icon="school" />
              <Text variant="heading" color={white}>School LMS</Text>
              <Text variant="small" color={faded}>Students and staff of a college</Text>
            </Feature></View>
            <View style={s.grow}><Feature look={LOOKS.exams} label="Examination module" onPress={() => setArea('exams')}>
              <Glass icon="create" />
              <Text variant="heading" color={white}>Exams</Text>
              <Text variant="small" color={faded}>Sit an online examination</Text>
            </Feature></View>
          </View>
        </Enter>
      </View>
    </ScrollView>
  );
}

/** What signing in to the school gives you, shown under the heading. */
const Offers = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 6 }}>
    {['Timetable', 'Attendance', 'Results', 'Fees'].map(x => <Chip key={x} label={x} />)}
  </View>
);

export function InstitutionScreen({ back }: { back?: React.ReactNode }) {
  const { chooseInstitution } = useAuth();
  const [code, setCode] = useState('');
  const { busy, error, submit, clear } = useSubmit(async () => chooseInstitution(await findInstitution(code)));
  return (
    <Frame title="Find your campus" detail="Enter the 3-digit code your institution gave you." extra={<Offers />}>
      <Field label="Institution code" value={code} onChangeText={v => { setCode(v.replace(/\D/g, '').slice(0, 3)); clear(); }}
        keyboardType="number-pad" maxLength={3} placeholder="000" style={a.code} onSubmitEditing={() => code.length === 3 && void submit()} />
      {!!error && <Notice tone="bad" icon="alert-circle">{error}</Notice>}
      <Button label="Continue" busy={busy} disabled={code.length !== 3} onPress={() => void submit()} />
      {back}
    </Frame>
  );
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export function SignInScreen() {
  const { c } = useTheme();
  const { institution, chooseInstitution, signIn, notice } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [noLogo, setNoLogo] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  const ready = !!identifier.trim() && !!password;
  const { busy, error, submit, clear } = useSubmit(() => signIn(identifier.trim(), password));
  const logo = institution?.logo_url;
  const own = !!logo && /^https:/.test(logo) && !noLogo;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <LoadingOverlay visible={busy} title="Signing you in" detail={institution?.institution_name} />
      <ScrollView contentContainerStyle={a.welcome} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={a.banner}>
          <View style={[a.orb, a.orbTop]} />
          <View style={[a.orb, a.orbLow]} />
          <SafeAreaView edges={['top']} style={a.bannerInner}>
            <View style={a.top}>
              <Pressable accessibilityRole="button" accessibilityLabel="Change institution" hitSlop={8} disabled={busy} onPress={() => chooseInstitution(null)} style={a.back}>
                <Icon name="arrow-back" size={20} color={c.onHero} /><Text variant="small" color={c.onHero} style={s.bold}>Change school</Text>
              </Pressable>
              <AppearanceButton color={c.onHero} />
            </View>
            <Enter>
              <View style={a.brandBlock}>
                <View style={a.seal}>
                  <View style={a.sealPlate}><Image source={own ? { uri: logo! } : emblem} onError={() => setNoLogo(true)} style={a.emblem} resizeMode="contain" accessibilityLabel="Logo" /></View>
                </View>
                <Text color={c.onHeroSoft} style={s.center}>{`${greeting()}. Welcome to`}</Text>
                <Text variant="title" color={c.onHero} style={s.center} accessibilityRole="header">{institution?.institution_name}</Text>
                <Offers />
              </View>
            </Enter>
          </SafeAreaView>
        </LinearGradient>
        <View style={a.choices}>
          <Enter order={1}>
            <Card style={a.form}>
              <View>
                <Text variant="title">Sign in</Text>
                <Text variant="small" color={c.soft}>Use the same details as the Campus Nexus website.</Text>
              </View>
              {!!notice && <Notice tone="warn" icon="information-circle">{notice}</Notice>}
              <Field label="Email or username" value={identifier} onChangeText={v => { setIdentifier(v); clear(); }} autoCapitalize="none"
                autoCorrect={false} autoComplete="username" keyboardType="email-address" returnKeyType="next" placeholder="you@college.ac.ke"
                onSubmitEditing={() => passwordRef.current?.focus()} submitBehavior="submit" />
              <Field ref={passwordRef} label="Password" value={password} onChangeText={v => { setPassword(v); clear(); }} secureTextEntry={!visible}
                autoCapitalize="none" autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => ready && void submit()} placeholder="Your password"
                trailing={<Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} hitSlop={12}
                  onPress={() => setVisible(v => !v)}><Icon name={visible ? 'eye-off' : 'eye'} size={21} color={c.soft} /></Pressable>} />
              {!!error && <Notice tone="bad" icon="alert-circle">{error}</Notice>}
              <Button label="Sign in" icon="log-in" disabled={!ready || busy} onPress={() => void submit()} />
              <Pressable accessibilityRole="link" hitSlop={8} style={a.link} onPress={() => void openLink('https://campusnexus.co.ke/forgot-password.html')}>
                <Text variant="strong" color={c.brand}>Forgot your password?</Text>
              </Pressable>
            </Card>
          </Enter>
          <Button kind="quiet" icon="globe-outline" label="Use the web portal instead" onPress={() => void openLink('https://campusnexus.co.ke/platform/login.html')} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
  const { state, unlock, signOut } = useAuth();
  const signedOut = state.status === 'locked' && !!state.signedOut;
  React.useEffect(() => { void unlock(); }, [unlock]);
  const name = state.status === 'locked' ? state.saved.profile.full_name.split(' ')[0] : '';
  return (
    <Frame title={signedOut ? `Welcome back${name ? `, ${name}` : ''}` : 'App locked'}
      detail={signedOut ? 'Sign in with your fingerprint, face or screen lock, or use your password.' : 'Unlock with your fingerprint, face or screen lock.'}>
      <Button label={signedOut ? 'Sign in with fingerprint or screen lock' : 'Unlock'} icon="finger-print" onPress={() => void unlock()} />
      <Button label={signedOut ? 'Use email and password' : 'Sign out'} kind="quiet" onPress={() => void signOut()} />
    </Frame>
  );
}

const a = StyleSheet.create({
  welcome: { flexGrow: 1, paddingBottom: 32 },
  banner: { borderBottomLeftRadius: 36, borderBottomRightRadius: 36, paddingBottom: 56 },
  bannerInner: { gap: 4, paddingHorizontal: 24, paddingTop: 10, width: '100%', maxWidth: 480, alignSelf: 'center' },
  choices: { gap: 14, paddingHorizontal: 18, marginTop: -32, width: '100%', maxWidth: 480, alignSelf: 'center' },
  featured: { paddingVertical: 22, paddingHorizontal: 20 },
  pair: { flexDirection: 'row', gap: 14, alignItems: 'stretch' },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  programmes: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 8 },
  programme: { alignItems: 'center', gap: 4, padding: 12, borderRadius: 18 },
  orb: { position: 'absolute', backgroundColor: '#FFFFFF12' },
  orbTop: { width: 220, height: 220, borderRadius: 110, right: -70, top: -60 },
  orbLow: { width: 160, height: 160, borderRadius: 80, left: -60, bottom: -30 },
  themeButton: { alignSelf: 'flex-end' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  seal: { padding: 8, borderRadius: 72, backgroundColor: '#FFFFFF2E' },
  sealPlate: { width: 108, height: 108, borderRadius: 54, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  brandBlock: { alignItems: 'center', gap: 10 },
  form: { gap: 16, padding: 20, borderRadius: 28 },
  // The emblem has navy artwork, so it always sits on white.
  plate: { width: 104, height: 104, borderRadius: 28, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  emblem: { width: 82, height: 82 },
  code: { fontSize: 24, fontWeight: '700', letterSpacing: 8 },
  campus: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 15, paddingHorizontal: 15, paddingVertical: 13 },
  link: { alignSelf: 'center', paddingVertical: 8 },
});
