import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchAssignments, fetchResources, fetchUnits, LearningResource } from '../data/api';
import { Assignment, clock, dateKey, duration, relativeDay } from '../data/rules';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Icon, IconBadge, IconName, Loaded, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { useTheme } from '../ui/theme';

type Tab = 'units' | 'assignments' | 'resources';
export default function LearnScreen() {
  const params = useRoute().params as { tab?: Tab } | undefined;
  const [tab, setTab] = useState<Tab>(params?.tab ?? 'units');
  useEffect(() => { if (params?.tab) setTab(params.tab); }, [params]);
  const switcher = <Segments value={tab} onChange={setTab} options={[
    { value: 'units', label: 'Units' }, { value: 'assignments', label: 'Assignments' }, { value: 'resources', label: 'Resources' }]} />;
  return tab === 'units' ? <Units switcher={switcher} /> : tab === 'assignments' ? <Assignments switcher={switcher} /> : <Resources switcher={switcher} />;
}
type Props = { switcher: React.ReactNode };

const unitTone: Record<string, Tone> = { approved: 'good', pending: 'warn', rejected: 'bad' };
function Units({ switcher }: Props) {
  const { profile } = useAccount();
  const nav = useNavigation<any>();
  const units = useResource(`${profile.user_id}.units`, () => fetchUnits(profile), 'Your units could not be loaded.');
  return (
    <Page refresh={units}>{switcher}
      <Button kind="quiet" icon="add-circle" label="Register units" onPress={() => nav.navigate('Register')} />
      <Loaded from={units}>{list => {
        const blocks = [...new Set(list.map(u => u.block))];
        if (!list.length) return <Empty icon="library" title="No registered units" detail="Units appear here after you register them." />;
        return blocks.map(block => (
          <Section key={block} title={block}>
            <Card style={s.list}>{list.filter(u => u.block === block).map((u, i, all) => (
              <Row key={`${u.code}-${i}`} last={i === all.length - 1} icon="book" tone={unitTone[u.status] ?? 'brand'} title={u.name} detail={[u.code, u.type].filter(Boolean).join(' · ')}
                right={<Pill tone={unitTone[u.status] ?? 'neutral'} label={u.status.replace(/\b\w/g, x => x.toUpperCase()) || 'Submitted'} />} />
            ))}</Card>
          </Section>
        ));
      }}</Loaded>
    </Page>
  );
}

export const assignmentState: Record<Assignment['state'], { label: string; tone: Tone }> = {
  open: { label: 'To do', tone: 'brand' }, overdue: { label: 'Closed', tone: 'bad' },
  submitted: { label: 'Submitted', tone: 'warn' }, released: { label: 'Marked', tone: 'good' },
};
function Assignments({ switcher }: Props) {
  const { profile } = useAccount();
  const work = useResource(`${profile.user_id}.assignments`, fetchAssignments, 'Your assignments could not be loaded.');
  return (
    <Page refresh={work}>{switcher}
      <Loaded from={work}>{list => list.length
        ? list.map(a => <AssignmentCard key={a.id} item={a} />)
        : <Empty icon="checkmark-done" title="Nothing due" detail="Assignments from your lecturers will appear here." />}</Loaded>
    </Page>
  );
}
function AssignmentCard({ item: a }: { item: Assignment }) {
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const now = Date.now();
  const due = a.due === null ? 'No deadline' : `Due ${relativeDay(dateKey(a.due), now)} at ${clock(a.due)}`;
  return (
    <Card onPress={() => nav.navigate('Assignment', { id: a.id })} label={`${a.title}, ${assignmentState[a.state].label}`} style={{ gap: 8 }}>
      <View style={s.between}>
        <Text variant="strong" style={s.grow}>{a.title}</Text>
        <Pill {...assignmentState[a.state]} />
      </View>
      {!!a.unit && <Text variant="small" color={c.soft}>{a.unit}</Text>}
      <View style={s.inline}><Icon name="time-outline" size={15} color={c.faint} />
        <Text variant="small" color={c.soft}>{due}{a.state === 'open' && a.due ? `, in ${duration(a.due - now)}` : ''}</Text></View>
      {a.state === 'released' && a.score !== null && <Text variant="heading" color={c.good}>{a.score}{a.maxMarks ? ` / ${a.maxMarks}` : ''}</Text>}
      <View style={s.inline}>
        <Text variant="strong" color={c.brand}>{a.canSubmit ? 'Answer and send' : a.canReplace ? 'View or replace' : 'View'}</Text>
        <Icon name="arrow-forward" size={16} color={c.brand} />
      </View>
    </Card>
  );
}

const look = (r: LearningResource): { icon: IconName; tone: Tone } => r.kind === 'Audio' || r.audio ? { icon: 'headset', tone: 'good' }
  : r.kind === 'Past paper' ? { icon: 'document-text', tone: 'warn' } : { icon: 'book', tone: 'brand' };
const KINDS = ['All', 'Notes', 'Past paper', 'Podcast'];
function Resources({ switcher }: Props) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('All');
  const files = useResource(`${profile.user_id}.resources`, () => fetchResources(profile), 'Learning resources could not be loaded.');
  return (
    <Page refresh={files}>{switcher}
      <Loaded from={files}>{list => {
        const q = query.trim().toLowerCase();
        const found = list.filter(r => `${r.title} ${r.unit} ${r.kind}`.toLowerCase().includes(q)
          && (kind === 'All' || (kind === 'Podcast' ? !!r.audio : r.kind === kind)));
        if (!list.length) return <Empty icon="folder-open" title="No resources yet" detail="Notes and past papers shared with your class will appear here." />;
        return (
          <>
            <Field label="Search resources" value={query} onChangeText={setQuery} placeholder="Title or unit" autoCorrect={false} />
            <Select label="Show" options={KINDS} value={kind} onChange={setKind} />
            {found.map(r => (
              <Card key={r.id} label={`Open ${r.title}`} onPress={() => nav.navigate('Resource', { resource: r })} style={l.file}>
                <IconBadge {...{ name: look(r).icon, tone: look(r).tone }} size={48} />
                <View style={[s.grow, { gap: 2 }]}>
                  <Text variant="strong">{r.title}</Text>
                  <Text variant="small" color={c.soft}>{[r.kind, r.unit].filter(Boolean).join(' · ')}</Text>
                  {!!r.audio && <Text variant="small" color={c.good} style={s.bold}>Podcast available</Text>}
                </View>
                <Icon name="chevron-forward" size={18} color={c.faint} />
              </Card>
            ))}
            {!found.length && <Empty icon="search" title="No matches" detail="Try another word or filter." />}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
const l = StyleSheet.create({ file: { flexDirection: 'row', alignItems: 'center', gap: 13 } });
