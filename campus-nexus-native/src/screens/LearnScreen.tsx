import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchAssignments, fetchResources, fetchUnits, LearningResource } from '../data/api';
import { Assignment, clock, dateKey, duration, relativeDay } from '../data/rules';
import { publicResourceUrl } from '../lib/supabase';
import { useResource } from '../lib/useResource';
import { Button, Card, Empty, Field, Icon, Loaded, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';

type Tab = 'units' | 'assignments' | 'resources';
export default function LearnScreen() {
  const [tab, setTab] = useState<Tab>('units');
  const switcher = <Segments value={tab} onChange={setTab} options={[
    { value: 'units', label: 'Units' }, { value: 'assignments', label: 'Assignments' }, { value: 'resources', label: 'Resources' }]} />;
  return tab === 'units' ? <Units switcher={switcher} /> : tab === 'assignments' ? <Assignments switcher={switcher} /> : <Resources switcher={switcher} />;
}
type Props = { switcher: React.ReactNode };

const unitTone: Record<string, Tone> = { approved: 'good', pending: 'warn', rejected: 'bad' };
function Units({ switcher }: Props) {
  const { profile } = useAccount();
  const nav = useNavigation<any>();
  const units = useResource(`${profile.user_id}.units`, fetchUnits, 'Your units could not be loaded.');
  return (
    <Page refresh={units}>{switcher}
      <Button kind="quiet" icon="add-circle" label="Register units" onPress={() => nav.navigate('Register')} />
      <Loaded from={units}>{list => {
        const blocks = [...new Set(list.map(u => u.block))];
        if (!list.length) return <Empty icon="library" title="No registered units" detail="Units appear here after you register them." />;
        return blocks.map(block => (
          <Section key={block} title={block}>
            <Card style={s.list}>{list.filter(u => u.block === block).map((u, i, all) => (
              <Row key={`${u.code}-${i}`} last={i === all.length - 1} title={u.name} detail={[u.code, u.type].filter(Boolean).join(' · ')}
                right={<Pill tone={unitTone[u.status] ?? 'neutral'} label={u.status.replace(/\b\w/g, x => x.toUpperCase()) || 'Submitted'} />} />
            ))}</Card>
          </Section>
        ));
      }}</Loaded>
    </Page>
  );
}

const assignmentState: Record<Assignment['state'], { label: string; tone: Tone }> = {
  open: { label: 'To do', tone: 'brand' }, overdue: { label: 'Overdue', tone: 'bad' },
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
  const [open, setOpen] = useState(false);
  const now = Date.now();
  const due = a.due === null ? 'No deadline' : `Due ${relativeDay(dateKey(a.due), now)} at ${clock(a.due)}`;
  return (
    <Card onPress={() => setOpen(v => !v)} label={`${a.title}, ${assignmentState[a.state].label}`} style={{ gap: 8 }}>
      <View style={s.between}>
        <Text variant="strong" style={s.grow}>{a.title}</Text>
        <Pill {...assignmentState[a.state]} />
      </View>
      {!!a.unit && <Text variant="small" color={c.soft}>{a.unit}</Text>}
      <View style={s.inline}><Icon name="time-outline" size={15} color={c.faint} />
        <Text variant="small" color={c.soft}>{due}{a.state === 'open' && a.due ? `, in ${duration(a.due - now)}` : ''}</Text></View>
      {a.state === 'released' && a.score !== null && <Text variant="heading" color={c.good}>{a.score}{a.maxMarks ? ` / ${a.maxMarks}` : ''}</Text>}
      {open && (
        <View style={{ gap: 10 }}>
          {!!a.feedback && <Text variant="small">Feedback: {a.feedback}</Text>}
          <Text variant="small" color={c.soft}>{a.instructions || 'No instructions were added.'}</Text>
          {a.canSubmit && <Button kind="quiet" icon="create" label={a.state === 'submitted' ? 'Send again' : 'Answer'} onPress={() => nav.navigate('Assignment', { id: a.id })} />}
        </View>
      )}
    </Card>
  );
}

function Resources({ switcher }: Props) {
  const { profile } = useAccount();
  const [query, setQuery] = useState('');
  const files = useResource(`${profile.user_id}.resources`, () => fetchResources(profile), 'Learning resources could not be loaded.');
  const open = (r: LearningResource) => void openLink(/^https?:/i.test(r.path) ? r.path : r.path ? publicResourceUrl(r.path) : '');
  return (
    <Page refresh={files}>{switcher}
      <Loaded from={files}>{list => {
        const q = query.trim().toLowerCase();
        const found = list.filter(r => `${r.title} ${r.unit} ${r.kind}`.toLowerCase().includes(q));
        if (!list.length) return <Empty icon="folder-open" title="No resources yet" detail="Notes and past papers shared with your class will appear here." />;
        return (
          <>
            <Field label="Search resources" value={query} onChangeText={setQuery} placeholder="Title or unit" autoCorrect={false} />
            {found.length ? <Card style={[s.list, l.files]}>{found.map((r, i) => (
              <Row key={r.id} last={i === found.length - 1} icon={r.kind === 'Audio' ? 'headset' : r.kind === 'Past paper' ? 'document-text' : 'book'}
                tone={r.kind === 'Past paper' ? 'warn' : 'brand'} title={r.title} detail={[r.kind, r.unit].filter(Boolean).join(' · ')} onPress={() => open(r)} />
            ))}</Card> : <Empty icon="search" title="No matches" detail="Try a shorter title or a unit name." />}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
const l = StyleSheet.create({ files: { paddingHorizontal: 16 } });
