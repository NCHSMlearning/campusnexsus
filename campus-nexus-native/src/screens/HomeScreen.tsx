import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchAnnouncements, fetchDashboard, fetchFinance, fetchStudent, fetchTimetable } from '../data/api';
import { ClassSession, clock, dateKey, duration, hourOf, money, nextSession, relativeDay, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { useNow } from '../lib/useNow';
import { Card, Icon, IconBadge, IconName, Loaded, Page, Pill, Ring, Row, s, Section, Text, Tone } from '../ui/kit';
import { UpdateCard } from '../ui/UpdateCard';
import { useTheme } from '../ui/theme';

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
  const white = '#FFFFFF';
  const pale = '#C9DBF5';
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
              <Text variant="strong" color="#FFC94D">{live ? 'Happening now' : 'Next class'}</Text>
              <Text variant="small" color={pale}>{live ? `${duration(session.end - now)} left` : `in ${duration(session.start - now)}`}</Text>
            </View>
            <Text variant="title" color={white}>{session.title}</Text>
            <View style={h.meta}>
              <HeroLine icon="time-outline" text={`${relativeDay(session.date, now)}, ${clock(session.start)} to ${clock(session.end)}`} />
              <HeroLine icon="location-outline" text={session.venue} />
            </View>
            {live && <View style={h.track}><View style={[h.fill, { width: `${((now - session.start) / (session.end - session.start)) * 100}%` }]} /></View>}
          </>
        )}
      </LinearGradient>
    </Card>
  );
}
const HeroLine = ({ icon, text }: { icon: IconName; text: string }) => (
  <View style={s.inline}><Icon name={icon} size={16} color="#C9DBF5" /><Text variant="small" color="#E6EFFC" style={s.grow}>{text}</Text></View>
);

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

export default function HomeScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const [photoFailed, setPhotoFailed] = React.useState(false);
  const id = profile.user_id;
  const student = useResource(`${id}.profile-photo`, () => fetchStudent(profile), '');
  const dash = useResource(`${id}.dashboard`, () => fetchDashboard(profile), 'Your overview could not be loaded.');
  const classes = useResource(`${id}.timetable`, () => fetchTimetable(profile), 'Your timetable could not be loaded.');
  const news = useResource(`${id}.announcements`, () => fetchAnnouncements(profile), 'Announcements could not be loaded.');
  const fees = useResource(`${id}.finance`, () => fetchFinance(profile), 'Your fees could not be loaded.');
  const all = [dash, classes, news, fees];
  const refresh = {
    refreshing: all.some(r => r.refreshing),
    refresh: async () => { await Promise.all(all.map(r => r.refresh())); },
  };
  const unread = news.data?.filter(n => !n.read).length ?? 0;
  const latest = news.data?.[0];
  return (
    <Page refresh={refresh}>
      <View style={h.identity}>
        <View style={[h.avatar, { backgroundColor: c.brand, borderColor: c.line }]}>
          {student.data?.profile_photo_display_url && !photoFailed ? (
            <Image
              source={{ uri: student.data.profile_photo_display_url }}
              style={h.avatarImage}
              resizeMode="cover"
              onError={() => setPhotoFailed(true)}
              accessibilityLabel={profile.full_name + ' profile photo'}
            />
          ) : (
            <Text variant="heading" color={c.onBrand}>{profile.full_name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('') || 'CN'}</Text>
          )}
        </View>
        <View style={s.grow}><Greeting /></View>
      </View>
      <Loaded from={classes} rows={2}>{sessions => <NextClass sessions={sessions} onPress={() => nav.navigate('Timetable')} />}</Loaded>
      <Loaded from={dash} rows={3}>{d => {
        const attendance = d.attendance ?? {};
        const gpa = d.academic?.cumulative_gpa;
        return (
          <>
            <Section title="Your progress">
            <Card onPress={() => nav.navigate('Attendance')} label="Open attendance">
              <View style={[s.between, { gap: 16 }]}>
                <Ring value={(attendance.rate ?? 0) / 100} size={74} color={c.good} track={c.sunken}>
                  <Text variant="strong" style={s.bold}>{attendance.total ? `${attendance.rate}%` : '–'}</Text>
                </Ring>
                <View style={s.grow}>
                  <Text variant="heading">Attendance</Text>
                  <Text variant="small" color={c.soft}>
                    {attendance.total ? `${attendance.verified} of ${attendance.total} check-ins verified` : 'No check-ins recorded yet'}
                  </Text>
                </View>
                <Icon name="chevron-forward" size={18} color={c.faint} />
              </View>
            </Card>
            <View style={h.metrics}>
              <Metric icon="ribbon" tone="brand" label="Cumulative GPA" value={gpa == null ? '–' : Number(gpa).toFixed(2)} onPress={() => nav.navigate('Results')} />
              <Metric icon="library" tone="warn" label="Registered units" value={String(d.courses ?? 0)} onPress={() => nav.navigate('Learn')} />
              <Metric icon="wallet" tone={fees.data?.outstanding ? 'bad' : 'good'} label="Fee balance"
                value={fees.data?.hasAccount ? money(fees.data.outstanding) : '–'} onPress={() => nav.navigate('Fees')} />
              <Metric icon="flame" tone="good" label={`Points, level ${d.xp?.level ?? 1}`} value={String(d.total_points ?? 0)} onPress={() => nav.navigate('Results')} />
            </View>
            {d.exam && (
              <Section title="Next exam" action="All exams" onAction={() => nav.navigate('Results', { tab: 'exams' })}>
                <Card style={s.list}><Row last icon="document-text" title={d.exam.title ?? 'Examination'}
                  detail={[shortDate(d.exam.exam_date), d.exam.exam_start_time?.slice(0, 5), d.exam.duration_minutes && `${d.exam.duration_minutes} min`].filter(Boolean).join(' · ')} /></Card>
              </Section>
            )}
            </Section>
          </>
        );
      }}</Loaded>
      <UpdateCard />
      <Section title="Student services">
        <Card style={s.list}>
          <Row icon="wallet" title="Fees and payments" detail="Balance, receipts and payment history" onPress={() => nav.navigate('Fees')} />
          <Row icon="checkmark-circle" title="Attendance" detail="Check-in and attendance history" onPress={() => nav.navigate('Attendance')} />
          <Row icon="book" title="Learning centre" detail="Units, assignments and resources" onPress={() => nav.navigate('Learn')} />
          <Row icon="ribbon" title="Results and examinations" detail="Published marks, exam schedules and results" onPress={() => nav.navigate('Results')} />
          <Row icon="megaphone" title="Announcements" detail={unread ? `${unread} unread updates` : 'Institution updates'} onPress={() => nav.navigate('Announcements')} />
          <Row last icon="chatbubbles" title="Messages and support" detail="Messages and student help desk" onPress={() => nav.navigate('Messages')} />
        </Card>
      </Section>
      {latest && (
        <Section title="Announcements" action="See all" onAction={() => nav.navigate('Announcements')}>
          <Card onPress={() => nav.navigate('Announcements')} label={`Announcement: ${latest.title}`} style={{ gap: 6 }}>
            <View style={s.between}>
              <Text variant="strong" style={s.grow} numberOfLines={2}>{latest.title}</Text>
              {unread > 0 && <Pill tone="brand" label={`${unread} new`} />}
            </View>
            <Text variant="small" color={c.soft} numberOfLines={3}>{latest.body}</Text>
            <Text variant="small" color={c.faint}>{relativeDay(dateKey(Date.parse(latest.at)), Date.now())}</Text>
          </Card>
        </Section>
      )}
    </Page>
  );
}

const h = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  avatar: { width: 58, height: 58, borderRadius: 29, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%' },
  value: { lineHeight: 30 },
  heroCard: { padding: 0, borderWidth: 0, overflow: 'hidden', borderRadius: 24 },
  hero: { padding: 22, gap: 10, minHeight: 154, justifyContent: 'center' },
  meta: { gap: 5 },
  track: { height: 6, borderRadius: 3, backgroundColor: '#FFFFFF33', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: '#FFC94D' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metric: { flexGrow: 1, flexBasis: '45%', gap: 6 },
});
