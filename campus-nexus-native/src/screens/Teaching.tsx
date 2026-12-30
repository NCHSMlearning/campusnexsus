import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import { createSession, decideMarks, deleteSession, fetchAudit, fetchCheckIns, fetchMyStudents, fetchPendingMarks, fetchSessions, fetchUnits, fetchWork,
  grade, workFileUrl, Mark, markCheckIns, Session, today, Work } from '../data/teachingApi';
import { dateKey, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Loaded, Page, Pill, Row, s, Section, Text } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';
import { useAction } from './NurseIqManager';

const day = (v: string) => Number.isFinite(Date.parse(v)) ? shortDate(dateKey(Date.parse(v))) : '';
const confirm = (title: string, message: string, label: string, run: () => void) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: label, onPress: run }]);

export function MyStudentsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.mystudents`, () => fetchMyStudents(profile), 'Your students could not be loaded.');
  const [query, setQuery] = useState('');
  return (
    <Page refresh={data}>
      <Field label="Find a student" value={query} onChangeText={setQuery} autoCorrect={false} />
      <Loaded from={data}>{all => {
        const list = all.filter(x => `${x.name} ${x.admission}`.toLowerCase().includes(query.trim().toLowerCase()));
        return list.length ? (
          <>
            <Text variant="small" color={c.soft}>{`${list.length} students. Tap to call or email.`}</Text>
            <Card style={s.list}>{list.slice(0, 200).map((x, i, shown) => (
              <Row key={x.id} last={i === shown.length - 1} title={x.name} detail={[x.admission, x.program, x.block].filter(Boolean).join(' · ')}
                onPress={() => Alert.alert(x.name, [x.phone, x.email].filter(Boolean).join('\n'), [{ text: 'Close', style: 'cancel' },
                  ...(x.phone ? [{ text: 'Call', onPress: () => void openLink(`tel:${x.phone}`) }] : []), ...(x.email ? [{ text: 'Email', onPress: () => void openLink(`mailto:${x.email}`) }] : [])])} />
            ))}</Card>
          </>
        ) : <Empty icon="people" title="No students found" detail="Students in your assigned programmes and blocks appear here." />;
      }}</Loaded>
    </Page>
  );
}

function Register({ session, onClose }: { session: Session; onClose: () => void }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.register.${session.id}`, () => fetchCheckIns(session.id), 'Attendance could not be loaded.');
  const action = useAction(data.refresh);
  return (
    <Page refresh={data}>
      <Button kind="quiet" icon="arrow-back" label="Back to classes" onPress={onClose} />
      <Text variant="heading">{session.title}</Text>
      <Text variant="small" color={c.soft}>{[session.unit, day(session.date), session.time].filter(Boolean).join(' · ')}</Text>
      {action.note}
      <Loaded from={data}>{list => {
        const waiting = list.filter(x => !x.verified && x.state !== 'Absent');
        return list.length ? (
          <>
            {waiting.length > 0 && <Button icon="checkmark-done" label={`Verify all waiting (${waiting.length})`} busy={action.busy}
              onPress={() => confirm('Verify attendance?', `Mark ${waiting.length} students present.`, 'Verify', () => void action.run(async () => { await markCheckIns(profile, waiting.map(x => x.id), true); return 'Verified.'; }))} />}
            {list.map(x => (
              <Card key={x.id} style={{ gap: 8 }}>
                <View style={s.between}><View style={s.grow}><Text variant="strong">{x.name}</Text><Text variant="small" color={c.soft}>{x.admission}</Text></View>
                  <Pill tone={x.verified ? 'good' : x.state === 'Absent' ? 'bad' : 'warn'} label={x.state} /></View>
                <View style={{ flexDirection: 'row', gap: 24 }}>
                  {!x.verified && <Text variant="strong" color={c.good} onPress={() => void action.run(async () => { await markCheckIns(profile, [x.id], true); })}>Present</Text>}
                  {x.state !== 'Absent' && <Text variant="strong" color={c.bad} onPress={() => confirm('Mark absent?', x.name, 'Absent', () => void action.run(async () => { await markCheckIns(profile, [x.id], false); }))}>Absent</Text>}
                </View>
              </Card>
            ))}
          </>
        ) : <Empty icon="people" title="Nobody has checked in" detail="Students who check in to this class appear here." />;
      }}</Loaded>
    </Page>
  );
}

const TYPES = ['Lecture', 'Practical', 'Clinical', 'Tutorial'];
export function ClassesScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.sessions`, async () => ({ ...(await fetchSessions(profile)), units: await fetchUnits(profile) }), 'Your classes could not be loaded.');
  const action = useAction(data.refresh);
  const [open, setOpen] = useState<Session | null>(null);
  const [adding, setAdding] = useState(false);
  const [unit, setUnit] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today());
  const [time, setTime] = useState('09:00');
  const [type, setType] = useState(TYPES[0]);
  const [venue, setVenue] = useState('');
  if (open) return <Register key={open.id} session={open} onClose={() => setOpen(null)} />;
  return (
    <Page refresh={data}>
      {action.note}
      <Loaded from={data}>{d => {
        const label = (u: (typeof d.units)[number]) => `${u.name} (${u.block})`;
        const chosen = d.units.find(u => label(u) === unit);
        const place = d.venues.find(v => v.name === venue);
        return (
          <>
            {!adding ? <Button icon="add" label="Schedule a class" onPress={() => setAdding(true)} /> : (
              <Card style={{ gap: 12 }}>
                {d.units.length ? <Select label="Unit" options={d.units.map(label)} value={unit} onChange={setUnit} /> : <Text variant="small" color={c.bad}>You have no assigned units yet.</Text>}
                <Field label="Title or topic" value={title} onChangeText={setTitle} />
                <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
                <Field label="Start time (24 hour)" value={time} onChangeText={setTime} />
                <Select label="Type" options={TYPES} value={type} onChange={setType} />
                {d.venues.length > 0 && <Select label="Saved venue (needed for location check-in)" options={d.venues.map(v => v.name)} value={venue} onChange={setVenue} />}
                <Field label="Venue name" value={venue} onChangeText={setVenue} />
                <Button label="Schedule" busy={action.busy} disabled={!chosen || !title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)}
                  onPress={() => confirm('Schedule this class?', `${title.trim()} · ${date} ${time}`, 'Schedule', () => void action.run(async () => {
                    await createSession(profile, { title, unit: chosen!, date, time, type, venue, place }); setAdding(false); setTitle(''); return 'Class scheduled.';
                  }))} />
                <Button kind="quiet" label="Close" onPress={() => setAdding(false)} />
              </Card>
            )}
            {d.sessions.length ? d.sessions.map(x => (
              <Card key={x.id} style={{ gap: 6 }}>
                <Text variant="strong">{x.title}</Text>
                <Text variant="small" color={c.soft}>{[x.unit, day(x.date), x.time, x.venue, x.block].filter(Boolean).join(' · ')}</Text>
                <View style={{ flexDirection: 'row', gap: 24 }}>
                  <Text variant="strong" color={c.brand} onPress={() => setOpen(x)}>Attendance</Text>
                  <Text variant="strong" color={c.bad} onPress={() => confirm('Remove this class?', x.title, 'Remove', () => void action.run(async () => { await deleteSession(x.id); return 'Class removed.'; }))}>Remove</Text>
                </View>
              </Card>
            )) : <Empty icon="calendar" title="No classes yet" detail="Classes you schedule appear here." />}
          </>
        );
      }}</Loaded>
    </Page>
  );
}

function Grade({ work, done }: { work: Work; done: () => Promise<unknown> }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState('');
  const [comment, setComment] = useState('');
  const action = useAction(done);
  const value = Number(marks);
  const valid = marks.trim() !== '' && value >= 0 && value <= work.max;
  const save = (release: boolean) => confirm(release ? 'Release this result?' : 'Save this mark?', `${work.student}: ${marks} of ${work.max}`, release ? 'Release' : 'Save',
    () => void action.run(async () => { await grade(work, value, comment, release); return release ? 'Result released.' : 'Mark saved. Not yet visible to the student.'; }));
  return (
    <Card style={{ gap: 10 }}>
      <View style={s.between}><Text variant="strong" style={s.grow}>{work.title}</Text><Pill tone={work.status === 'graded' ? 'brand' : 'warn'} label={work.status === 'graded' ? 'Marked' : 'To mark'} /></View>
      <Text variant="small" color={c.soft}>{[work.student, day(work.at)].filter(Boolean).join(' · ')}</Text>
      {!open ? <Text variant="strong" color={c.brand} onPress={() => setOpen(true)}>Open and mark</Text> : (
        <>
          {work.answers.map((a, i) => <Text key={i} variant="small">{`${i + 1}. ${a}`}</Text>)}
          {!!work.path && <Button kind="quiet" icon="document-attach" label={`Open ${work.file || 'the attached file'}`} onPress={() => void workFileUrl(work.path).then(url => url
            ? openLink(url) : Alert.alert('Cannot open the file', 'Your account is not yet allowed to read this document.'))} />}
          <Field label={`Marks out of ${work.max}`} value={marks} onChangeText={v => setMarks(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" />
          <Field label="Corrections and comments for the student" value={comment} onChangeText={setComment} multiline />
          {action.note}
          <Button label="Save mark" busy={action.busy} disabled={!valid} onPress={() => save(false)} />
          <Button kind="quiet" label="Save and release to student" disabled={!valid || action.busy} onPress={() => save(true)} />
        </>
      )}
    </Card>
  );
}
export function MarkingScreen() {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.work`, () => fetchWork(profile), 'Submitted work could not be loaded.');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{list => list.length ? <>{list.map(w => <Grade key={w.id} work={w} done={data.refresh} />)}</>
        : <Empty icon="checkmark-done" title="Nothing to mark" detail="Work students submit to your assignments appears here." />}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- superadmin
export function MarksApprovalScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.pendingmarks`, fetchPendingMarks, 'Marks could not be loaded.');
  const action = useAction(data.refresh);
  const [unit, setUnit] = useState('All');
  const [reason, setReason] = useState('');
  const decide = (list: Mark[], approve: boolean) => {
    if (!approve && !reason.trim()) { Alert.alert('Give a reason', 'Type why the marks are rejected in the box at the top.'); return; }
    confirm(approve ? 'Approve marks?' : 'Reject marks?', list.length === 1 ? `${list[0].student}: ${list[0].unit}, ${list[0].score}` : `${list.length} records`, approve ? 'Approve' : 'Reject',
      () => void action.run(async () => { await decideMarks(profile.user_id, list, approve, reason); return `${list.length} ${approve ? 'approved' : 'rejected'}.`; }));
  };
  return (
    <Page refresh={data}>
      {action.note}
      <Loaded from={data}>{all => {
        const units = [...new Set(all.map(m => m.unit))].sort();
        const list = all.filter(m => unit === 'All' || m.unit === unit);
        return all.length ? (
          <>
            <Field label="Reason (only needed to reject)" value={reason} onChangeText={setReason} />
            {units.length > 1 && <Select label="Unit" options={['All', ...units]} value={unit} onChange={setUnit} />}
            {list.length > 1 && <Button icon="checkmark-done" label={`Approve all ${list.length} shown`} busy={action.busy} onPress={() => decide(list, true)} />}
            {list.slice(0, 60).map(m => (
              <Card key={m.id} style={{ gap: 6 }}>
                <View style={s.between}><Text variant="strong" style={s.grow}>{m.student}</Text><Text variant="heading">{m.score}</Text></View>
                <Text variant="small" color={c.soft}>{[m.admission, m.unit, m.program, m.block, m.grade && `Grade ${m.grade}`].filter(Boolean).join(' · ')}</Text>
                <View style={{ flexDirection: 'row', gap: 24 }}>
                  <Text variant="strong" color={c.good} onPress={() => decide([m], true)}>Approve</Text>
                  <Text variant="strong" color={c.bad} onPress={() => decide([m], false)}>Reject</Text>
                </View>
              </Card>
            ))}
          </>
        ) : <Empty icon="checkmark-done" title="Nothing awaiting approval" detail="Marks sent for approval appear here. Publishing stays on the web portal." />;
      }}</Loaded>
    </Page>
  );
}

export function AuditScreen() {
  const { profile } = useAccount();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(query), 500); return () => clearTimeout(t); }, [query]);
  const data = useResource(`${profile.user_id}.audit.${search}`, () => fetchAudit(search), 'The audit log could not be loaded.');
  return (
    <Page refresh={data}>
      <Field label="Search activity" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} />
      <Loaded from={data}>{list => list.length ? <Section title="Latest activity"><Card style={s.list}>{list.map((e, i) => (
        <Row key={`${e.at}${i}`} last={i === list.length - 1} title={e.action || 'Activity'} detail={[e.who, e.module, day(e.at), String(e.at).slice(11, 16)].filter(Boolean).join(' · ')}
          right={e.status && e.status !== 'success' ? <Pill tone="bad" label={e.status} /> : undefined} />
      ))}</Card></Section> : <Empty icon="list" title="No activity found" detail="Try another word." />}</Loaded>
    </Page>
  );
}
