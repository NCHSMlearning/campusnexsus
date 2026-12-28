import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import { useAccount, useAuth } from '../auth/AuthContext';
import {
  fetchAnnouncements, fetchAttendance, fetchFinance, fetchStudent, fetchTeachingUnits, fetchTickets, markAnnouncementsRead, submitTicket,
} from '../data/api';
import { clock, dateKey, money, Payment, relativeDay, roleLabel, shortDate } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Bar, Button, Card, Empty, Field, Loaded, Notice, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { UpdateCard } from '../ui/UpdateCard';
import { notificationsOn, startNotifications, stopNotifications } from '../notify/notify';
import { ThemeChoice, useTheme } from '../ui/theme';

export function FeesScreen() {
  const nav = useNavigation<any>();
  const { profile } = useAccount();
  const { c } = useTheme();
  const fees = useResource(`${profile.user_id}.finance`, () => fetchFinance(profile), 'Your fees could not be loaded.');
  const tone: Record<Payment['status'], Tone> = { paid: 'good', pending: 'warn', failed: 'bad' };
  return (
    <Page refresh={fees}>
      <Loaded from={fees}>{f => (
        <>
          {f.hasAccount ? (
            <Card style={{ gap: 12 }}>
              <View><Text variant="small" color={c.soft}>Balance to pay</Text><Text variant="display" color={f.outstanding > 0 ? c.text : c.good}>{money(f.outstanding)}</Text></View>
              <Bar value={f.progress} color={c.good} />
              <View style={s.between}><Text variant="small" color={c.soft}>Paid {money(f.paid)}</Text><Text variant="small" color={c.soft}>Billed {money(f.due)}</Text></View>
              {f.outstanding > 0 && <Button icon="phone-portrait" label="Pay with M-Pesa" onPress={() => nav.navigate('Pay')} />}
            </Card>
          ) : <Empty icon="wallet" title="No fee account yet" detail="Your finance office has not opened a fee account for you." />}
          <Section title="Payments">
            {f.payments.length ? <Card style={s.list}>{f.payments.map((p, i) => (
              <Row key={p.id} last={i === f.payments.length - 1} title={money(p.amount)} detail={[shortDate(p.date), p.method, p.reference].filter(Boolean).join(' · ')}
                right={<Pill tone={tone[p.status]} label={p.status === 'paid' ? 'Paid' : p.status === 'pending' ? 'Pending' : 'Failed'} />} />
            ))}</Card> : <Empty icon="receipt" title="No payments" detail="Payments you make will be listed here." />}
          </Section>
        </>
      )}</Loaded>
    </Page>
  );
}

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

/** Account, settings and the way to everything without its own tab. */
export function ProfileScreen() {
  const { profile, institution, lock } = useAccount();
  const { setLock, signOut } = useAuth();
  const { c, choice, setChoice } = useTheme();
  const nav = useNavigation<any>();
  const student = profile.role === 'student';
  const details = useResource(`${profile.user_id}.profile`, () => fetchStudent(profile), 'Your details could not be loaded.');
  const d = details.data;
  const facts = ([
    ['Admission number', student && (d?.admission_number || d?.student_id)], ['Staff number', !student && profile.staff_id],
    ['Programme', profile.program], ['Department', !student && profile.department],
    ['Intake', student && d?.intake_year], ['Current period', student && (d?.current_block || d?.block)], ['Email', profile.email],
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
  const confirmSignOut = () => Alert.alert('Sign out?', 'Saved timetable and results will be removed from this phone.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
  ]);
  return (
    <Page refresh={details}>
      <UpdateCard />
      <Card style={m.who}>
        <View style={[m.avatar, { backgroundColor: c.brand }]}><Text variant="title" color={c.onBrand}>{initials}</Text></View>
        <View style={[s.grow, { gap: 4 }]}>
          <Text variant="heading">{profile.full_name || 'Campus Nexus user'}</Text>
          <Text variant="small" color={c.soft}>{institution.institution_name}</Text>
          <Pill tone="brand" label={roleLabel(profile.role)} />
        </View>
      </Card>
      {student && (
        <Card style={s.list}>
          <Row icon="wallet" title="Fees and payments" onPress={() => nav.navigate('Fees')} />
          <Row icon="checkmark-circle" tone="good" title="Attendance" onPress={() => nav.navigate('Attendance')} />
          <Row icon="megaphone" tone="warn" title="Announcements" onPress={() => nav.navigate('Announcements')} />
          <Row icon="mail" title="Messages" onPress={() => nav.navigate('Messages')} />
          <Row icon="chatbubbles" title="Help and support" onPress={() => nav.navigate('Support')} />
          <Row last icon="globe" tone="neutral" title="Open the student portal" onPress={() => void openLink(portalUrl(profile.role))} />
        </Card>
      )}
      {!student && <Card style={s.list}><Row icon="mail" title="Messages" onPress={() => nav.navigate('Messages')} /><Row last icon="globe" title="Open your web workspace" detail="Marks entry, reports and administration" onPress={() => void openLink(portalUrl(profile.role))} /></Card>}
      <Section title="Your details">
        <Card style={s.list}>{facts.map(([label, value], i) => (
          <View key={label} style={[m.fact, i < facts.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
            <Text variant="small" color={c.soft}>{label}</Text><Text variant="strong" selectable>{String(value)}</Text>
          </View>
        ))}</Card>
      </Section>
      <Section title="Settings">
        <Card style={{ gap: 14 }}>
          <View style={s.between}>
            <View style={s.grow}><Text variant="strong">App lock</Text><Text variant="small" color={c.soft}>Ask for your fingerprint, face or screen lock</Text></View>
            <Switch accessibilityLabel="App lock" value={lock} onValueChange={v => void toggleLock(v)} trackColor={{ true: c.brand, false: c.line }} />
          </View>
          <View style={s.between}>
            <View style={s.grow}><Text variant="strong">Notifications</Text><Text variant="small" color={c.soft}>{student ? 'Announcements, results, assignments, payments and class reminders' : 'Messages and class reminders'}</Text></View>
            <Switch accessibilityLabel="Notifications" value={notify} onValueChange={v => void toggleNotify(v)} trackColor={{ true: c.brand, false: c.line }} />
          </View>
          <Text variant="strong">Appearance</Text>
          <Segments<ThemeChoice> value={choice} onChange={setChoice} options={[
            { value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </Card>
      </Section>
      <Button kind="danger" icon="log-out" label="Sign out" onPress={confirmSignOut} />
      <Text variant="small" color={c.faint} style={s.center}>Campus Nexus {Constants.expoConfig?.version}</Text>
    </Page>
  );
}

const m = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  avatar: { width: 66, height: 66, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  fact: { paddingVertical: 11, gap: 1 },
  area: { minHeight: 110, paddingTop: 14, textAlignVertical: 'top' },
});
