import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchDashboard, fetchExams, fetchMarks } from '../data/api';
import { clock, duration, Exam, Mark, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { Bar, Button, Card, Empty, Icon, Loaded, Page, Pill, s, Section, Segments, Text, Tone } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';

type Tab = 'marks' | 'exams';
export default function ResultsScreen({ route }: { route: { params?: { tab?: Tab } } }) {
  const [tab, setTab] = useState<Tab>(route.params?.tab ?? 'marks');
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab); }, [route.params]);
  const switcher = <Segments value={tab} onChange={setTab} options={[{ value: 'marks', label: 'Unit marks' }, { value: 'exams', label: 'Exams' }]} />;
  return tab === 'marks' ? <Marks switcher={switcher} /> : <Exams switcher={switcher} />;
}

function gradeTone(grade: string): Tone {
  if (/^(A|DISTINCTION|EXCELLENT|B|CREDIT|GOOD)$/.test(grade)) return 'good';
  if (/^(C|PASS|SATISFACTORY)$/.test(grade)) return 'brand';
  return /^(D|E|F|FAIL)$/.test(grade) ? 'bad' : 'neutral';
}

function Marks({ switcher }: { switcher: React.ReactNode }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const marks = useResource(`${profile.user_id}.marks`, () => fetchMarks(profile), 'Your marks could not be loaded.');
  const dash = useResource(`${profile.user_id}.dashboard`, () => fetchDashboard(profile), '');
  const gpa = dash.data?.academic?.cumulative_gpa;
  return (
    <Page refresh={marks}>{switcher}
      <Loaded from={marks}>{list => {
        if (!list.length) return <Empty icon="ribbon" title="No published marks" detail="Marks appear here once your institution approves and publishes them." />;
        const periods = [...new Set(list.map(m => m.period))];
        return (
          <>
            <Card style={s.between}>
              <View><Text variant="small" color={c.soft}>Cumulative GPA</Text><Text variant="display">{gpa == null ? '–' : Number(gpa).toFixed(2)}</Text></View>
              <View style={{ alignItems: 'flex-end' }}><Text variant="small" color={c.soft}>Published units</Text><Text variant="display">{list.length}</Text></View>
            </Card>
            {periods.map(p => <Section key={p} title={p}>{list.filter(m => m.period === p).map(m => <MarkCard key={m.id} mark={m} />)}</Section>)}
          </>
        );
      }}</Loaded>
    </Page>
  );
}

function MarkCard({ mark: m }: { mark: Mark }) {
  const { c } = useTheme();
  const parts = ([['CAT 1', m.cat1], ['CAT 2', m.cat2], ['Exam', m.exam]] as const).filter(([, v]) => v !== null);
  return (
    <Card style={{ gap: 9 }}>
      <View style={s.between}>
        <Text variant="strong" style={s.grow}>{m.unit}</Text>
        <Pill tone={gradeTone(m.grade)} label={m.grade || 'No grade'} />
      </View>
      {m.total !== null && <View style={s.inline}><View style={s.grow}><Bar value={m.total / 100} /></View><Text variant="strong" style={s.bold}>{Math.round(m.total * 10) / 10}</Text></View>}
      <View style={r.parts}>
        {parts.map(([label, value]) => <Text key={label} variant="small" color={c.soft}>{label}: <Text variant="small" style={s.bold}>{value}</Text></Text>)}
        {m.retaken && <Text variant="small" color={c.warn}>Passed on retake</Text>}
      </View>
    </Card>
  );
}

const outcome: Record<Exam['result'], { label: string; tone: Tone } | null> = {
  none: null, pending: { label: 'Awaiting release', tone: 'warn' }, retake: { label: 'Retake open', tone: 'warn' }, released: { label: 'Released', tone: 'good' },
};
function Exams({ switcher }: { switcher: React.ReactNode }) {
  const { profile } = useAccount();
  const exams = useResource(`${profile.user_id}.exams`, () => fetchExams(profile), 'Your exams could not be loaded.');
  return (
    <Page refresh={exams}>{switcher}
      <Loaded from={exams}>{list => {
        const current = list.filter(e => e.state === 'live' || e.state === 'upcoming').sort((a, b) => (a.end ?? 0) - (b.end ?? 0));
        const rest = list.filter(e => !current.includes(e));
        if (!list.length) return <Empty icon="document-text" title="No exams listed" detail="Scheduled exams and their results will appear here." />;
        return (
          <>
            {!!current.length && <Section title="Coming up">{current.map(e => <ExamCard key={e.id} exam={e} />)}</Section>}
            {!!rest.length && <Section title="Earlier">{rest.map(e => <ExamCard key={e.id} exam={e} />)}</Section>}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
function ExamCard({ exam: e }: { exam: Exam }) {
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const wait = e.state === 'upcoming' && e.start !== null ? e.start - Date.now() : null;
  const badge = e.state === 'live' ? { label: 'Open now', tone: 'bad' as Tone } : outcome[e.result];
  return (
    <Card style={{ gap: 8 }} label={`${e.title}, details`} onPress={() => nav.navigate('Exam', { id: e.id })}>
      <View style={s.between}><Text variant="strong" style={s.grow}>{e.title}</Text>{badge && <Pill {...badge} />}<Icon name="chevron-forward" size={18} color={c.faint} /></View>
      <Text variant="small" color={c.soft}>
        {[e.type.replace(/_/g, ' '), shortDate(e.date), e.start && clock(e.start), e.minutes && `${e.minutes} min`].filter(Boolean).join(' · ')}
      </Text>
      {e.percentage !== null && <View style={s.inline}><View style={s.grow}><Bar value={e.percentage / 100} /></View><Text variant="strong" style={s.bold}>{e.percentage}%</Text></View>}
      {wait !== null && wait > 0 && <Text variant="strong" color={c.brand}>{`Starts in ${duration(wait)}`}</Text>}
      {e.state === 'live' && <Button icon="open-outline" label="Go to exam sign-in" onPress={() => void openLink('https://campusnexus.co.ke/examlogin.html')} />}
    </Card>
  );
}
const r = StyleSheet.create({ parts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 } });
