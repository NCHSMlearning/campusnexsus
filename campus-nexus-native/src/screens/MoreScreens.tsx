import React, { useEffect, useState } from 'react';
import { Alert, Image, StyleSheet, Switch, View } from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import { useAccount, useAuth } from '../auth/AuthContext';
import {
  fetchAnnouncements, fetchAttendance, fetchStudent, fetchTeachingUnits, fetchTickets, markAnnouncementsRead, submitTicket,
} from '../data/api';
import { clock, dateKey, relativeDay, roleLabel } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Button, Card, Empty, Field, Hero, Loaded, Notice, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { UpdateCard } from '../ui/UpdateCard';
import { notificationsOn, startNotifications, stopNotifications } from '../notify/notify';
import { useTheme } from '../ui/theme';
import { AppearanceControls } from '../ui/Appearance';
import { supabase } from '../lib/supabase';
import { profileProblem } from '../data/profile';

export function AttendanceScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const log = useResource(`${profile.user_id}.attendance`, () => fetchAttendance(profile), 'Your attendance could not be loaded.');
  const look: Record<string, { label: string; tone: Tone }> = {
    present: { label: 'Present', tone: 'good' }, pending: { label: 'Pending', tone: 'warn' }, absent: { label: 'Absent', tone: 'bad' },
  };
  return (
    <Page refresh={log}>
      <Card style={{ gap: 12 }}>
        <Text variant="heading">Check in to a class</Text>
        <Text variant="small" color={c.soft}>Check-in needs your camera and location, and opens on the student portal.</Text>
        <Button icon="open-outline" label="Check in on the portal" onPress={() => void openLink(portalUrl(profile.role))} />
      </Card>
      <Loaded from={log}>{list => list.length ? (
        <Section title="History">
          <Card style={s.list}>{list.map((a, i) => (
            <Row key={a.id} last={i === list.length - 1} title={a.title}
              detail={[Number.isFinite(a.at) && `${relativeDay(dateKey(a.at), Date.now())} at ${clock(a.at)}`, a.place !== a.title && a.place].filter(Boolean).join(' · ')}
              right={<Pill {...look[a.status]} />} />
          ))}</Card>
        </Section>
      ) : <Empty icon="checkmark-circle" title="No check-ins yet" detail="Your class and clinical attendance will be listed here." />}</Loaded>
    </Page>
  );
}

export function AnnouncementsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const news = useResource(`${profile.user_id}.announcements`, () => fetchAnnouncements(profile), 'Announcements could not be loaded.');
  useEffect(() => {
    // Receipts are best effort: a failure only means the "new" label shows again.
    if (news.data && news.staleSince === null) void markAnnouncementsRead(profile, news.data.filter(n => !n.read).map(n => n.id)).catch(() => undefined);
  }, [news.data, news.staleSince, profile]);
  return (
    <Page refresh={news}>
      <Loaded from={news}>{list => list.length ? list.map(n => (
        <Card key={n.id} style={{ gap: 7 }}>
          <View style={s.between}>
            <Text variant="heading" style={s.grow}>{n.title}</Text>
            {['high', 'urgent', 'critical'].includes(n.priority) ? <Pill tone="bad" label="Important" /> : !n.read && <Pill tone="brand" label="New" />}
          </View>
          <Text selectable>{n.body}</Text>
          <Text variant="small" color={c.faint}>{relativeDay(dateKey(Date.parse(n.at)), Date.now())}</Text>
        </Card>
      )) : <Empty icon="megaphone" title="No announcements" detail="News from your institution will appear here." />}</Loaded>
    </Page>
  );
}

const CATEGORIES = ['Examination', 'Finance', 'Technical'] as const;
export function SupportScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const tickets = useResource(`${profile.user_id}.tickets`, () => fetchTickets(profile), 'Your requests could not be loaded.');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Technical');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string } | null>(null);
  const ready = subject.trim().length >= 5 && details.trim().length >= 10;
  async function send() {
    setBusy(true);
    setMessage(null);
    try {
      const number = await submitTicket(subject.trim(), details.trim(), category);
      setSubject('');
      setDetails('');
      setMessage({ tone: 'good', text: number ? `Request ${number} sent.` : 'Request sent.' });
      void tickets.refresh();
    } catch (cause) {
      setMessage({ tone: 'bad', text: describeError(cause, 'Your request was not sent. Please try again.') });
    } finally { setBusy(false); }
  }
  return (
    <Page refresh={tickets}>
      <Card style={{ gap: 14 }}>
        <Text variant="heading">Ask for help</Text>
        <Segments value={category} onChange={setCategory} options={CATEGORIES.map(v => ({ value: v, label: v }))} />
        <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={150} />
        <Field label="What happened? (at least 10 characters)" value={details} onChangeText={setDetails} multiline maxLength={5000} style={m.area} />
        {message && <Notice tone={message.tone} icon={message.tone === 'good' ? 'checkmark-circle' : 'alert-circle'}>{message.text}</Notice>}
        <Button label="Send request" busy={busy} disabled={!ready} onPress={() => void send()} />
      </Card>
      <Loaded from={tickets}>{list => list.length ? (
        <Section title="Your requests">{list.map(t => (
          <Card key={t.id} style={{ gap: 6 }}>
            <View style={s.between}><Text variant="strong" style={s.grow}>{t.subject}</Text>
              <Pill tone={['resolved', 'closed'].includes(t.status) ? 'good' : 'warn'} label={t.status.replace(/^\w/, x => x.toUpperCase())} /></View>
            <Text variant="small" color={c.soft}>{t.description}</Text>
            {!!t.resolution && <Text variant="small">Reply: {t.resolution}</Text>}
            <Text variant="small" color={c.faint}>{[t.number, relativeDay(dateKey(Date.parse(t.at)), Date.now())].filter(Boolean).join(' · ')}</Text>
          </Card>
        ))}</Section>
      ) : null}</Loaded>
    </Page>
  );
}

export function TeachingScreen() {
  const { profile } = useAccount();
  const units = useResource(`${profile.user_id}.teaching`, () => fetchTeachingUnits(profile), 'Your units could not be loaded.');
  return (
    <Page refresh={units}>
      <Loaded from={units}>{list => list.length ? (
        <Card style={s.list}>{list.map((u, i) => (
          <Row key={u.id} last={i === list.length - 1} icon="book" title={u.name} detail={[u.code, u.program, u.block, u.year].filter(Boolean).join(' · ')} />
        ))}</Card>
      ) : <Empty icon="library" title="No units assigned" detail="Units assigned to you by your department will appear here." />}</Loaded>
    </Page>
  );
}

/** The same fields the website lets a student change; the college keeps the rest. */
const EDITABLE: [string, string, object?][] = [
  ['full_name', 'Full name'], ['phone', 'Phone', { keyboardType: 'phone-pad' }], ['alt_phone', 'Other phone', { keyboardType: 'phone-pad' }],
  ['date_of_birth', 'Date of birth (year-month-day)', { keyboardType: 'numbers-and-punctuation', placeholder: '2004-05-31' }],
  ['gender', 'Gender'], ['national_id', 'National ID'], ['address', 'Address'],
  ['guardian_name', 'Guardian name'], ['guardian_phone', 'Guardian phone', { keyboardType: 'phone-pad' }],
];
function EditDetails({ details, onSaved }: { details: Record<string, any>; onSaved: () => void }) {
  const { profile } = useAccount();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: Tone; text: string } | null>(null);
  async function start() {
    setResult(null); setBusy(true);
    const { data, error } = await supabase.from('consolidated_user_profiles_table')
      .select(EDITABLE.map(([k]) => k).join(',')).eq('user_id', profile.user_id).maybeSingle();
    setBusy(false);
    if (error || !data) { setResult({ tone: 'bad', text: 'Your details could not be loaded. Check your connection.' }); return; }
    setForm(Object.fromEntries(EDITABLE.map(([k]) => [k, String((data as Record<string, any>)[k] ?? details[k] ?? '')])));
  }
  async function save() {
    if (!form) return;
    const problem = profileProblem(form);
    if (problem) { setResult({ tone: 'bad', text: problem }); return; }
    setBusy(true); setResult(null);
    const changes = Object.fromEntries(EDITABLE.map(([k]) => [k, form[k].trim() || null]));
    const { data, error } = await supabase.from('consolidated_user_profiles_table')
      .update({ ...changes, updated_at: new Date().toISOString() }).eq('user_id', profile.user_id).select('user_id');
    setBusy(false);
    if (error || !data?.length) { setResult({ tone: 'bad', text: 'Your changes were not saved. Please try again.' }); return; }
    setForm(null); setResult({ tone: 'good', text: 'Your details were saved.' }); onSaved();
  }
  return (
    <Section title="Edit profile">
      <Card style={{ gap: 12 }}>
        {form ? (
          <>
            {EDITABLE.map(([key, label, extra]) => <Field key={key} label={label} value={form[key]} onChangeText={v => setForm({ ...form, [key]: v })} {...extra} />)}
            <Button label="Save changes" busy={busy} onPress={() => void save()} />
            <Button kind="quiet" label="Cancel" onPress={() => { setForm(null); setResult(null); }} />
          </>
        ) : <Button kind="quiet" icon="create" label="Edit my details" busy={busy} onPress={() => void start()} />}
        {result && <Notice tone={result.tone} icon={result.tone === 'good' ? 'checkmark-circle' : 'alert-circle'}>{result.text}</Notice>}
      </Card>
    </Section>
  );
}

/** Only about the person: who they are, their security and how the app looks. */
export function ProfileScreen() {
  const { profile, institution, lock } = useAccount();
  const { setLock, signOut, lockOut } = useAuth();
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const student = profile.role === 'student';
  const details = useResource(`${profile.user_id}.profile`, () => fetchStudent(profile), 'Your details could not be loaded.');
  const d = details.data;
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = d?.profile_photo_display_url;
  const facts = ([
    ['Admission number', student && (d?.admission_number || d?.student_id)], ['Staff number', !student && profile.staff_id],
    ['Programme', profile.program], ['Department', !student && profile.department],
    ['Intake', student && d?.intake_year], ['Current period', student && (d?.current_block || d?.block)],
    ['Phone', d?.phone], ['Email', profile.email],
  ] as [string, unknown][]).filter(([, v]) => !!v);
  const initials = profile.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('') || 'CN';
  async function toggleLock(value: boolean) {
    try { await setLock(value); }
    catch (cause) { Alert.alert('App lock', cause instanceof UserError ? cause.message : 'App lock could not be changed.'); }
  }
  const [notify, setNotify] = useState(false);
  useEffect(() => { void notificationsOn().then(setNotify); }, []);
  async function toggleNotify(value: boolean) {
    if (!value) { setNotify(false); await stopNotifications(true); return; }
    const on = await startNotifications(profile).catch(() => false);
    setNotify(on);
    if (!on) Alert.alert('Notifications', 'Allow notifications for Campus Nexus in your phone settings first.');
  }
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ tone: Tone; text: string } | null>(null);
  async function changePassword() {
    setSaving(true); setResult(null);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) { setResult({ tone: 'bad', text: describeError(error, error.message) }); return; }
    setPassword(''); setAgain(''); setChanging(false);
    setResult({ tone: 'good', text: 'Your password was changed.' });
  }
  const confirmSignOut = () => lock
    ? Alert.alert('Sign out?', 'You can sign back in with your fingerprint or screen lock. Choose "Remove from phone" if this phone is not yours.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Remove from phone', style: 'destructive', onPress: () => void signOut() },
      { text: 'Sign out', onPress: () => void lockOut() },
    ])
    : Alert.alert('Sign out?', 'Saved timetable and results will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  return (
    <Page refresh={details}>
      <Hero title={profile.full_name || 'Campus Nexus user'} detail={institution.institution_name} eyebrow={roleLabel(profile.role)}>
        <View style={m.avatar}>
          {photo && !photoFailed ? <Image source={{ uri: photo }} style={m.photo} onError={() => setPhotoFailed(true)} />
            : <Text variant="title" color={c.onHero}>{initials}</Text>}
        </View>
      </Hero>
      <UpdateCard />
      <Section title="My details">
        <Card style={s.list}>{facts.map(([label, value], i) => (
          <View key={label} style={[m.fact, i < facts.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
            <Text variant="small" color={c.soft}>{label}</Text><Text variant="strong" selectable>{String(value)}</Text>
          </View>
        ))}</Card>
      </Section>
      {student && !!d && <EditDetails details={d} onSaved={() => void details.refresh()} />}
      <Section title="Security">
        <Card style={{ gap: 14 }}>
          <View style={s.between}>
            <View style={s.grow}><Text variant="strong">App lock</Text><Text variant="small" color={c.soft}>Ask for your fingerprint, face or screen lock. Stays on for your account.</Text></View>
            <Switch accessibilityLabel="App lock" value={lock} onValueChange={v => void toggleLock(v)} trackColor={{ true: c.brand, false: c.line }} />
          </View>
          {changing ? (
            <>
              <Field label="New password (8 or more characters)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
              <Field label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" />
              {!!again && again !== password && <Text variant="small" color={c.bad}>The two passwords are different.</Text>}
              <Button label="Save new password" busy={saving} disabled={password.length < 8 || password !== again} onPress={() => void changePassword()} />
              <Button kind="quiet" label="Cancel" onPress={() => setChanging(false)} />
            </>
          ) : <Button kind="quiet" icon="key" label="Change password" onPress={() => { setResult(null); setChanging(true); }} />}
          {result && <Notice tone={result.tone} icon={result.tone === 'good' ? 'checkmark-circle' : 'alert-circle'}>{result.text}</Notice>}
        </Card>
      </Section>
      <Section title="Notifications">
        <Card style={s.between}>
          <View style={s.grow}><Text variant="strong">Phone notifications</Text><Text variant="small" color={c.soft}>{student ? 'Announcements, results, assignments, payments and class reminders' : 'Messages and class reminders'}</Text></View>
          <Switch accessibilityLabel="Notifications" value={notify} onValueChange={v => void toggleNotify(v)} trackColor={{ true: c.brand, false: c.line }} />
        </Card>
      </Section>
      <Section title="Appearance"><Card><AppearanceControls /></Card></Section>
      <Card style={s.list}>
        {!student && <Row icon="mail" title="Messages" onPress={() => nav.navigate('Messages')} />}
        {!student && <Row icon="globe" title="Open your web workspace" detail="Marks entry, reports and administration" onPress={() => void openLink(portalUrl(profile.role))} />}
        <Row last icon="chatbubbles" title="Help and support" onPress={() => nav.navigate('Support')} />
      </Card>
      <Button kind="danger" icon="log-out" label="Sign out" onPress={confirmSignOut} />
      <Text variant="small" color={c.faint} style={s.center}>Campus Nexus {Constants.expoConfig?.version}</Text>
    </Page>
  );
}

const m = StyleSheet.create({
  avatar: { width: 76, height: 76, borderRadius: 38, marginTop: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26', borderWidth: 2, borderColor: '#FFFFFF66' },
  photo: { width: '100%', height: '100%' },
  fact: { paddingVertical: 11, gap: 1 },
  area: { minHeight: 110, paddingTop: 14, textAlignVertical: 'top' },
});
