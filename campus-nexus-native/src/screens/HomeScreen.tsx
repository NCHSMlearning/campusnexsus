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
  const finance = fees.data;
  const studentName = student.data?.full_name || profile.full_name;
  const programName = student.data?.program || student.data?.course || profile.program || '';
  const nextExam = dash.data?.exam;
  return (
    <Page refresh={refresh}>
      <View style={h.identity}>
        <View style={[h.avatar, { backgroundColor: c.brandSoft, borderColor: c.line }]}>
          {student.data?.profile_photo_display_url && !photoFailed ? (
            <Image source={{ uri: student.data.profile_photo_display_url }} style={h.avatarImage}
              resizeMode="cover" onError={() => setPhotoFailed(true)}
              accessibilityLabel={studentName + ' profile photo'} />
          ) : (
            <Text variant="heading" color={c.brand}>{studentName.trim().split(' ').filter(Boolean).slice(0, 2).map((x: string) => x[0].toUpperCase()).join('') || 'CN'}</Text>
          )}
        </View>
        <View style={s.grow}>
          <Greeting />
          <Text variant="small" color={c.soft} numberOfLines={1}>
            {[programName, student.data?.intake_year ? 'Intake ' + student.data.intake_year : ''].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Icon name="notifications-outline" size={22} color={c.brand} />
      </View>

      <Section title="My finance" action="View details" onAction={() => nav.navigate('Fees')}>
        <Card style={h.financeCard}>
          <View style={s.between}>
            <View style={s.grow}>
              <Text variant="small" color={c.soft}>OUTSTANDING BALANCE</Text>
              <Text variant="display" style={h.balance}>{finance?.hasAccount ? money(finance.outstanding) : 'Unavailable'}</Text>
            </View>
            <IconBadge name="wallet" tone={finance?.outstanding ? 'warn' : 'good'} size={48} />
          </View>
          <View style={h.financeBreakdown}>
            <View style={s.grow}><Text variant="small" color={c.soft}>TOTAL FEE</Text><Text variant="strong">{finance?.hasAccount ? money(finance.due) : '—'}</Text></View>
            <View style={s.grow}><Text variant="small" color={c.soft}>TOTAL PAID</Text><Text variant="strong">{finance?.hasAccount ? money(finance.paid) : '—'}</Text></View>
          </View>
          <View style={h.progressTrack}><View style={[h.progressFill,{width: (finance?.hasAccount ? Math.round(finance.progress * 100) : 0) + '%' as `${number}%`,backgroundColor:c.brand}]} /></View>
          <View style={s.between}><Text variant="small" color={c.soft}>Payment progress</Text><Text variant="small" color={c.brand}>{finance?.hasAccount ? Math.round(finance.progress*100)+'%' : 'No account linked'}</Text></View>
        </Card>
      </Section>

      <Section title="Your day">
        <Loaded from={classes} rows={2}>{sessions => <NextClass sessions={sessions} onPress={() => nav.navigate('Timetable')} />}</Loaded>
        <Card onPress={() => nav.navigate('Results', { tab: 'exams' })} label="Open examinations" style={h.examCard}>
          <View style={s.between}>
            <View style={s.inline}><IconBadge name="school" tone="warn" /><View><Text variant="strong">Next exam</Text><Text variant="small" color={c.soft}>Your next scheduled assessment</Text></View></View>
            <Icon name="chevron-forward" color={c.faint} size={18} />
          </View>
          {nextExam ? <>
            <Text variant="heading">{nextExam.title || 'Examination'}</Text>
            <Text variant="small" color={c.soft}>{[shortDate(nextExam.exam_date),nextExam.exam_start_time?.slice(0,5),nextExam.duration_minutes ? nextExam.duration_minutes+' min' : ''].filter(Boolean).join(' · ')}</Text>
          </> : <Text variant="small" color={c.soft}>No upcoming examination has been published.</Text>}
        </Card>
      </Section>

      <Loaded from={dash} rows={3}>{d => {
        const attendance = d.attendance ?? {};
        const gpa = d.academic?.cumulative_gpa;
        return <>
          <Section title="Your progress">
            <Card onPress={() => nav.navigate('Attendance')} label="Open attendance">
              <View style={[s.between,{gap:16}]}>
                <Ring value={Math.max(0,Math.min(100,attendance.rate ?? 0))/100} size={76} color={c.good} track={c.sunken}>
                  <Text variant="strong" style={s.bold}>{attendance.total ? attendance.rate+'%' : '—'}</Text>
                </Ring>
                <View style={s.grow}><Text variant="heading">Attendance</Text><Text variant="small" color={c.soft}>{attendance.total ? attendance.verified+' of '+attendance.total+' check-ins verified' : 'No attendance records yet'}</Text></View>
                <Icon name="chevron-forward" size={18} color={c.faint}/>
              </View>
            </Card>
            <View style={h.metrics}>
              <Metric icon="ribbon" tone="brand" label="Cumulative GPA" value={gpa == null ? '—' : Number(gpa).toFixed(2)} onPress={() => nav.navigate('Results')}/>
              <Metric icon="library" tone="warn" label="Registered units" value={String(d.courses ?? 0)} onPress={() => nav.navigate('Learn')}/>
              <Metric icon="flame" tone="good" label="NurseIQ points" value={String(d.total_points ?? 0)} onPress={() => nav.navigate('Results')}/>
            </View>
          </Section>
        </>;
      }}</Loaded>

      <Section title="Quick actions">
        <View style={h.quickGrid}>
          {[
            {icon:'apps-outline',label:'All services',route:'Services',tone:'brand'},
            {icon:'bulb-outline',label:'NurseIQ',route:'Practice',tone:'warn'},
            {icon:'card-outline',label:'Exam card',route:'Cards',tone:'good'},
            {icon:'book-outline',label:'Learning hub',route:'Learn',tone:'brand'},
            {icon:'cloud-download-outline',label:'Resources',route:'Learn',tone:'good'},
            {icon:'calendar-outline',label:'Timetable',route:'Timetable',tone:'warn'},
            {icon:'clipboard-outline',label:'Assignments',route:'Learn',tone:'bad'},
            {icon:'wallet-outline',label:'Fees',route:'Fees',tone:'brand'},
            {icon:'bar-chart-outline',label:'Results',route:'Results',tone:'good'},
          ].map(item=><Card key={item.label} onPress={()=>nav.navigate(item.route)} label={item.label} style={h.quickItem}>
            <IconBadge name={item.icon as IconName} tone={item.tone as Tone} size={40}/>
            <Text variant="small" style={h.quickLabel}>{item.label}</Text>
          </Card>)}
        </View>
      </Section>

      <UpdateCard />
      <Section title="Announcements" action="See all" onAction={() => nav.navigate('Announcements')}>
        {latest ? <Card onPress={() => nav.navigate('Announcements')} label={latest.title} style={{gap:6}}>
          <View style={s.between}><Text variant="strong" style={s.grow}>{latest.title}</Text>{unread>0&&<Pill tone="brand" label={unread+' new'}/>}</View>
          <Text variant="small" color={c.soft} numberOfLines={3}>{latest.body}</Text>
          <Text variant="small" color={c.faint}>{relativeDay(dateKey(Date.parse(latest.at)),Date.now())}</Text>
        </Card> : <Card><Text variant="small" color={c.soft}>No announcements have been published.</Text></Card>}
      </Section>
      <Section title="Student services">
        <Card style={s.list}>
          <Row icon="wallet" title="Fees and payments" detail="Balances, receipts and payment history" onPress={() => nav.navigate('Fees')}/>
          <Row icon="checkmark-circle" title="Attendance" detail="Attendance records and check-in" onPress={() => nav.navigate('Attendance')}/>
          <Row icon="book" title="Learning centre" detail="Units, assignments and resources" onPress={() => nav.navigate('Learn')}/>
          <Row icon="ribbon" title="Results and examinations" detail="Published marks and examination schedules" onPress={() => nav.navigate('Results')}/>
          <Row icon="megaphone" title="Announcements" detail={unread ? unread+' unread updates' : 'Institution updates'} onPress={() => nav.navigate('Announcements')}/>
          <Row last icon="chatbubbles" title="Messages and support" detail="Messages and student help desk" onPress={() => nav.navigate('Messages')}/>
        </Card>
      </Section>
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
  financeCard: { gap: 14 },
  balance: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  financeBreakdown: { flexDirection: 'row', gap: 16, paddingTop: 4 },
  progressTrack: { height: 8, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E9E7EE' },
  progressFill: { height: 8, borderRadius: 8 },
  examCard: { gap: 10 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickItem: { width: '31%', flexGrow: 1, alignItems: 'center', gap: 7, paddingVertical: 14 },
  quickLabel: { textAlign: 'center', fontWeight: '600' },
  metric: { flexGrow: 1, flexBasis: '45%', gap: 6 },
});
