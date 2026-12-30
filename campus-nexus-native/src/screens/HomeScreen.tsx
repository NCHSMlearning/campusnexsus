import React from 'react';
import { openLink, portalUrl } from '../ui/links';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useAccount } from '../auth/AuthContext';
import { fetchAnnouncements, fetchDashboard, fetchExams, fetchFinance, fetchStudent, fetchTimetable } from '../data/api';
import { ClassSession, clock, dateKey, duration, hourOf, money, nextSession, relativeDay, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { useNow } from '../lib/useNow';
import { Card, Icon, IconBadge, IconName, Loaded, Pill, Ring, s, Section, Text, Tone } from '../ui/kit';
import { UpdateCard } from '../ui/UpdateCard';
import { useTheme } from '../ui/theme';
import { Enter } from '../ui/motion';
import { useInbox } from '../notify/InboxContext';

export function Greeting() {
  const { profile, institution } = useAccount();
  const { c } = useTheme();
  const hour = hourOf(useNow());
  const first = profile.full_name.trim().split(/\s+/)[0];
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <View>
      <Text variant="small" color={c.soft}>{institution.institution_name}</Text>
      <Text variant="title" accessibilityRole="header">{first ? `${part}, ${first}` : part}</Text>
    </View>
  );
}

export function NextClass({ sessions, onPress }: { sessions: ClassSession[]; onPress: () => void }) {
  const { c } = useTheme();
  const now = useNow();
  const { session, live } = nextSession(sessions, now);
  const white = c.onHero;
  const pale = c.onHeroSoft;
  return (
    <Card onPress={onPress} label="Open timetable" style={h.heroCard}>
      <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={h.hero}>
        {!session ? (
          <>
            <Text variant="title" color={white}>No classes coming up</Text>
            <Text color={pale}>New classes appear here as soon as your institution publishes them.</Text>
          </>
        ) : (
          <>
            <View style={s.between}>
              <Text variant="strong" color={c.heroAccent}>{live ? 'Happening now' : 'Next class'}</Text>
              <Text variant="small" color={pale}>{live ? `${duration(session.end - now)} left` : `in ${duration(session.start - now)}`}</Text>
            </View>
            <Text variant="title" color={white}>{session.title}</Text>
            <View style={h.meta}>
              <HeroLine icon="time-outline" text={`${relativeDay(session.date, now)}, ${clock(session.start)} to ${clock(session.end)}`} />
              <HeroLine icon="location-outline" text={session.venue} />
            </View>
            {live && <View style={h.track}><View style={[h.fill, { backgroundColor: c.heroAccent, width: `${((now - session.start) / (session.end - session.start)) * 100}%` }]} /></View>}
          </>
        )}
      </LinearGradient>
    </Card>
  );
}
const HeroLine = ({ icon, text }: { icon: IconName; text: string }) => {
  const { c } = useTheme();
  return <View style={s.inline}><Icon name={icon} size={16} color={c.onHeroSoft} /><Text variant="small" color={c.onHero} style={s.grow}>{text}</Text></View>;
};

export const Metrics = ({ children }: { children: React.ReactNode }) => <View style={h.metrics}>{children}</View>;
export function Metric({ icon, tone, value, label, onPress }: { icon: IconName; tone: Tone; value: string; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Card onPress={onPress} label={`${label}: ${value}`} style={h.metric}>
      <IconBadge name={icon} tone={tone} size={36} />
      <Text variant={value.length > 8 ? 'heading' : 'title'} style={h.value} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text variant="small" color={c.soft}>{label}</Text>
    </Card>
  );
}

const QUICK: { icon: IconName; label: string; route: string; params?: object; tone: Tone }[] = [
  { icon: 'book', label: 'Units', route: 'Learn', params: { tab: 'units' }, tone: 'brand' },
  { icon: 'document-text', label: 'Assignments', route: 'Learn', params: { tab: 'assignments' }, tone: 'bad' },
  { icon: 'folder-open', label: 'Resources', route: 'Learn', params: { tab: 'resources' }, tone: 'good' },
  { icon: 'bulb', label: 'NurseIQ', route: 'Practice', tone: 'warn' },
  { icon: 'wallet', label: 'Fees', route: 'Fees', tone: 'good' },
  { icon: 'card', label: 'Exam card', route: 'Cards', tone: 'brand' },
  { icon: 'checkmark-circle', label: 'Attendance', route: 'Attendance', tone: 'warn' },
  { icon: 'apps', label: 'All services', route: 'Services', tone: 'neutral' },
];

export default function HomeScreen() {
  const { profile, institution } = useAccount();
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const inbox = useInbox();
  const now = useNow();
  const focused = useIsFocused();
  const { check } = inbox;
  // Coming back to the dashboard (after paying, registering or sending work) looks for news at once.
  const [photoFailed, setPhotoFailed] = React.useState(false);
  const id = profile.user_id;
  const student = useResource(`${id}.profile-photo`, () => fetchStudent(profile), '');
  const dash = useResource(`${id}.dashboard`, () => fetchDashboard(profile), 'Your overview could not be loaded.');
  const classes = useResource(`${id}.timetable`, () => fetchTimetable(profile), 'Your timetable could not be loaded.');
  const news = useResource(`${id}.announcements`, () => fetchAnnouncements(profile), 'Announcements could not be loaded.');
  const fees = useResource(`${id}.finance`, () => fetchFinance(profile), 'Your fees could not be loaded.');
  const exams = useResource(`${id}.exams`, () => fetchExams(profile), 'Your exams could not be loaded.');
  React.useEffect(() => { if (focused) check(); }, [focused, check]);
  const returning = React.useRef(false);
  const refreshDash = dash.refresh;
  React.useEffect(() => {
    // New points, fees or units should show as soon as the student is back.
    if (!focused) return;
    if (returning.current) void refreshDash();
    returning.current = true;
  }, [focused, refreshDash]);
  const all = [dash, classes, news, fees, exams];
  const [refreshing, setRefreshing] = React.useState(false);
  const refresh = async () => {
    setRefreshing(true);
    inbox.check();
    await Promise.all(all.map(r => r.refresh()));
    setRefreshing(false);
  };
  const unread = news.data?.filter(n => !n.read).length ?? 0;
  const latest = news.data?.[0];
  const finance = fees.data;
  const studentName = student.data?.full_name || profile.full_name;
  const first = studentName.trim().split(/\s+/)[0];
  const hour = hourOf(now);
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const programName = student.data?.program || student.data?.course || profile.program || '';
  // The exam list carries the id needed to open one; the dashboard summary does not.
  const nextExam = (exams.data ?? []).filter(e => (e.state === 'upcoming' || e.state === 'live') && e.end !== null && e.end > now)
    .sort((a, b) => (a.end as number) - (b.end as number))[0];
  const attendance = dash.data?.attendance;
  const gpa = dash.data?.academic?.cumulative_gpa;
  const figures = [
    { label: 'Attendance', value: attendance?.total ? `${attendance.rate}%` : '—', go: () => nav.navigate('Attendance') },
    { label: 'GPA', value: gpa == null ? '—' : Number(gpa).toFixed(2), go: () => nav.navigate('Results') },
    { label: 'Units', value: dash.data ? String(dash.data.courses ?? 0) : '—', go: () => nav.navigate('Learn', { tab: 'units' }) },
    { label: 'IQ points', value: dash.data ? String(dash.data.total_points ?? 0) : '—', go: () => nav.navigate('Practice') },
  ];
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={h.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={c.brand} colors={[c.brand]} progressViewOffset={insets.top} />}>
      {focused && <StatusBar style="light" />}
      <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[h.top, { paddingTop: insets.top + 14 }]}>
        <View style={h.orb} />
        <View style={h.identity}>
          <Pressable accessibilityRole="button" accessibilityLabel="My profile" onPress={() => nav.navigate('Me')} style={h.avatar}>
            {student.data?.profile_photo_display_url && !photoFailed ? (
              <Image source={{ uri: student.data.profile_photo_display_url }} style={h.avatarImage} resizeMode="cover" onError={() => setPhotoFailed(true)} />
            ) : (
              <Text variant="heading" color={c.onHero}>{studentName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x: string) => x[0].toUpperCase()).join('') || 'CN'}</Text>
            )}
          </Pressable>
          <View style={s.grow}>
            <Text variant="small" color={c.onHeroSoft}>{greeting}</Text>
            <Text variant="title" color={c.onHero} numberOfLines={1} accessibilityRole="header">{first || 'Student'}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Open on the web" hitSlop={8} onPress={() => void openLink(portalUrl(profile.role))} style={h.bell}>
            <Icon name="globe-outline" size={22} color={c.onHero} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={inbox.unread ? `Notifications, ${inbox.unread} new` : 'Notifications'}
            hitSlop={8} onPress={() => nav.navigate('Inbox')} style={h.bell}>
            <Icon name="notifications" size={22} color={c.onHero} />
            {inbox.unread > 0 && <View style={[h.badge, { backgroundColor: c.heroAccent }]}><Text variant="small" color="#111111" style={h.badgeText}>{inbox.unread > 9 ? '9+' : inbox.unread}</Text></View>}
          </Pressable>
        </View>
        <Text variant="small" color={c.onHeroSoft} numberOfLines={2}>
          {[institution.institution_name, programName, student.data?.intake_year ? `Intake ${student.data.intake_year}` : ''].filter(Boolean).join(' · ')}
        </Text>
        <View style={h.figures}>
          {figures.map(f => (
            <Pressable key={f.label} accessibilityRole="button" accessibilityLabel={`${f.label}: ${f.value}`} onPress={f.go} style={h.figure}>
              <Text variant="heading" color={c.onHero} numberOfLines={1} adjustsFontSizeToFit>{f.value}</Text>
              <Text variant="small" color={c.onHeroSoft} numberOfLines={1} adjustsFontSizeToFit>{f.label}</Text>
            </Pressable>
          ))}
        </View>
      </LinearGradient>

      <View style={h.body}>
        <Enter order={1}>
          <Card style={h.quickGrid}>
            {QUICK.map(item => (
              <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => nav.navigate(item.route, item.params)}
                style={({ pressed }) => [h.quickItem, pressed && s.pressed]}>
                <IconBadge name={item.icon} tone={item.tone} size={50} />
                <Text variant="small" style={h.quickLabel} numberOfLines={1} adjustsFontSizeToFit>{item.label}</Text>
              </Pressable>
            ))}
          </Card>
        </Enter>
        <UpdateCard />

        <Section title="Your day">
          <Loaded from={classes} rows={2}>{sessions => <NextClass sessions={sessions} onPress={() => nav.navigate('Timetable')} />}</Loaded>
          <Card onPress={() => nextExam ? nav.navigate('Exam', { id: nextExam.id }) : nav.navigate('Results', { tab: 'exams' })} label="Next exam" style={h.examCard}>
            <IconBadge name="school" tone="warn" size={48} />
            <View style={s.grow}>
              <Text variant="small" color={c.soft}>Next exam</Text>
              <Text variant="strong">{nextExam ? nextExam.title : 'None scheduled'}</Text>
              {!!nextExam && <Text variant="small" color={c.soft}>{[shortDate(nextExam.date), nextExam.start && clock(nextExam.start), nextExam.minutes && `${nextExam.minutes} min`].filter(Boolean).join(' · ')}</Text>}
              {!!nextExam?.start && nextExam.start > now && <Text variant="small" color={c.brand} style={s.bold}>{`In ${duration(nextExam.start - now)}`}</Text>}
            </View>
            <Icon name="chevron-forward" color={c.faint} size={18} />
          </Card>
        </Section>

        <Section title="My fees" action="View details" onAction={() => nav.navigate('Fees')}>
          <Card onPress={() => nav.navigate('Fees')} label="Fees" style={h.financeCard}>
            <View style={[s.between, h.gap]}>
              <Ring value={finance?.hasAccount ? finance.progress : 0} size={84} color={c.good} track={c.sunken}>
                <Text variant="strong" style={s.bold}>{finance?.hasAccount ? `${Math.round(finance.progress * 100)}%` : '—'}</Text>
              </Ring>
              <View style={s.grow}>
                <Text variant="small" color={c.soft}>Balance</Text>
                <Text variant="display" numberOfLines={1} adjustsFontSizeToFit>{finance?.hasAccount ? money(finance.outstanding) : 'No account'}</Text>
                {finance?.hasAccount && <Text variant="small" color={c.soft}>{`Paid ${money(finance.paid)} of ${money(finance.due)}`}</Text>}
              </View>
            </View>
          </Card>
        </Section>

        <Section title="Announcements" action="See all" onAction={() => nav.navigate('Announcements')}>
          {latest ? <Card onPress={() => nav.navigate('Announcements')} label={latest.title} style={{ gap: 6 }}>
            <View style={s.between}><Text variant="strong" style={s.grow}>{latest.title}</Text>{unread > 0 && <Pill tone="brand" label={`${unread} new`} />}</View>
            <Text variant="small" color={c.soft} numberOfLines={3}>{latest.body}</Text>
            <Text variant="small" color={c.faint}>{relativeDay(dateKey(Date.parse(latest.at)), Date.now())}</Text>
          </Card> : <Card><Text variant="small" color={c.soft}>No announcements have been published.</Text></Card>}
        </Section>
      </View>
    </ScrollView>
  );
}

const h = StyleSheet.create({
  scroll: { paddingBottom: 28 },
  top: { paddingHorizontal: 18, paddingBottom: 22, gap: 12, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' },
  orb: { position: 'absolute', width: 240, height: 240, borderRadius: 120, right: -90, top: -70, backgroundColor: '#FFFFFF12' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 54, height: 54, borderRadius: 27, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26', borderWidth: 2, borderColor: '#FFFFFF66' },
  avatarImage: { width: '100%', height: '100%' },
  bell: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26' },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 19, height: 19, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
  figures: { flexDirection: 'row', gap: 8 },
  figure: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4, borderRadius: 16, backgroundColor: '#FFFFFF1F' },
  body: { padding: 18, gap: 18, width: '100%', maxWidth: 620, alignSelf: 'center' },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, paddingHorizontal: 6 },
  quickItem: { width: '25%', alignItems: 'center', gap: 7 },
  quickLabel: { textAlign: 'center', fontWeight: '600', fontSize: 11.5, letterSpacing: -0.2 },
  value: { lineHeight: 30 },
  heroCard: { padding: 0, borderWidth: 0, overflow: 'hidden', borderRadius: 24 },
  hero: { padding: 22, gap: 10, minHeight: 154, justifyContent: 'center' },
  meta: { gap: 5 },
  track: { height: 6, borderRadius: 3, backgroundColor: '#FFFFFF33', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metric: { flexGrow: 1, flexBasis: '45%', gap: 6 },
  examCard: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  financeCard: { gap: 14 },
  gap: { gap: 16 },
});
