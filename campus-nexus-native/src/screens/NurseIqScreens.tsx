import React, { useMemo, useState } from 'react';
import { useBack } from '../lib/useBack';
import { Alert, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { access, Access, Course, Draft, draftProblem, parseQuestions, Stored, toPractice } from '../data/nurseiq';
import {
  addQuestions, deleteQuestion, fetchCourses, fetchLearners, fetchQuestions, fetchSubscriptions, grantAccess, saveCourse, setPublished, startTrial,
} from '../data/nurseiqApi';
import { dateKey, money, shortDate } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Button, Card, Chips, Empty, Field, Hero, Loaded, Notice, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { Practice } from './Quiz';
import { phonePracticeStore } from '../data/practiceStore';

const explain = (e: unknown) => e instanceof UserError ? e.message : describeError(e, 'That did not work. Please try again.');
const day = (ms: number) => shortDate(dateKey(ms));
const STATE: Record<Access['state'], { tone: Tone; label: string }> = {
  closed: { tone: 'neutral', label: 'Not open yet' }, 'trial-available': { tone: 'brand', label: 'Free trial' }, trial: { tone: 'warn', label: 'On trial' },
  paid: { tone: 'good', label: 'Active' }, expired: { tone: 'bad', label: 'Ended' }, locked: { tone: 'neutral', label: 'Paid' },
};
function useAction(after: () => unknown) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string } | null>(null);
  const run = async (action: () => Promise<string | void>) => {
    setBusy(true); setMessage(null);
    try { const text = await action(); if (text) setMessage({ tone: 'good', text }); await after(); }
    catch (e) { setMessage({ tone: 'bad', text: explain(e) }); }
    finally { setBusy(false); }
  };
  const note = message && <Notice tone={message.tone} icon={message.tone === 'good' ? 'checkmark-circle' : 'alert-circle'}>{message.text}</Notice>;
  return { busy, run, note };
}

// ---------------------------------------------------------------- learner
function CoursePractice({ course, onBack }: { course: Course; onBack: () => void }) {
  const data = useResource(`nurseiq.${course.id}`, () => fetchQuestions(course.id), 'Questions could not be loaded.');
  const { state } = useAuth();
  const userId = state.status === 'learner' ? state.userId : '';
  const store = useMemo(() => phonePracticeStore(`${userId}.${course.id}`), [userId, course.id]);
  const published = data.data?.filter(q => q.published).map(toPractice) ?? [];
  useBack(onBack);
  if (published.length) return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><Button kind="quiet" icon="arrow-back" label="All courses" onPress={onBack} /></View>
      <Practice questions={published} store={store} />
    </View>
  );
  return (
    <Page refresh={data}>
      <Button kind="quiet" icon="arrow-back" label="All courses" onPress={onBack} />
      <Text variant="title">{course.name}</Text>
      <Loaded from={data}>{() => <Empty icon="bulb" title="Questions coming soon" detail="Nothing has been published for this course yet." />}</Loaded>
    </Page>
  );
}

export function LearnerHome() {
  const { state, signOut } = useAuth();
  const { c } = useTheme();
  const userId = state.status === 'learner' ? state.userId : '';
  const email = state.status === 'learner' ? state.email : '';
  const data = useResource(`${userId}.nurseiq`, async () => {
    const [courses, subs] = await Promise.all([fetchCourses(), fetchSubscriptions(userId)]);
    return { courses, subs };
  }, 'NurseIQ could not be loaded.');
  const [open, setOpen] = useState<Course | null>(null);
  const action = useAction(data.refresh);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      {open ? <CoursePractice course={open} onBack={() => setOpen(null)} /> : (
        <Page refresh={data}>
          <Hero eyebrow="NurseIQ" title="Revise. Practise. Pass." detail={email} />
          {action.note}
          <Loaded from={data}>{d => d.courses.map(course => {
            const a = access(course, d.subs.find(x => x.courseId === course.id), Date.now());
            return (
              <Card key={course.id} style={{ gap: 10 }}>
                <View style={s.between}><Text variant="heading" style={s.grow}>{course.name}</Text><Pill {...STATE[a.state]} /></View>
                <Text variant="small" color={c.soft}>{course.description}</Text>
                {a.until !== null && <Text variant="small" color={c.soft}>{`${a.state === 'trial' ? 'Trial' : 'Access'} until ${day(a.until)}`}</Text>}
                {a.state !== 'closed' && a.state !== 'paid' && course.price !== null && (
                  <Text variant="strong">{`${money(course.price)} for ${course.accessDays} days`}</Text>
                )}
                {(a.state === 'expired' || a.state === 'locked' || a.state === 'trial') && !!course.payment && <Notice tone="neutral" icon="wallet">{course.payment}</Notice>}
                {(a.state === 'paid' || a.state === 'trial') && <Button label="Start revising" onPress={() => setOpen(course)} />}
                {a.state === 'trial-available' && <Button label={`Start ${course.trialDays}-day free trial`} busy={action.busy}
                  onPress={() => void action.run(async () => { await startTrial(course.id); })} />}
              </Card>
            );
          })}</Loaded>
          <Button kind="quiet" icon="log-out" label="Sign out" onPress={() => void signOut()} />
        </Page>
      )}
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------- superadmin manager
type Tab = 'questions' | 'settings' | 'learners';
const blank: Draft = { topic: '', text: '', options: ['', '', '', ''], answer: 0, explanation: '' };

function Questions({ course }: { course: Course }) {
  const { c } = useTheme();
  const data = useResource(`manage.${course.id}.questions`, () => fetchQuestions(course.id), 'Questions could not be loaded.');
  const action = useAction(data.refresh);
  const [adding, setAdding] = useState<'' | 'one' | 'many'>('');
  const [draft, setDraft] = useState<Draft>(blank);
  const [paste, setPaste] = useState('');
  const [shown, setShown] = useState(30);
  const parsed = parseQuestions(paste);
  const set = (x: Partial<Draft>) => setDraft({ ...draft, ...x });
  const manage = (q: Stored) => Alert.alert(q.text, q.published ? 'Learners can see this question.' : 'This is a draft.', [
    { text: 'Delete', style: 'destructive', onPress: () => void action.run(async () => { await deleteQuestion(q.id); return 'Question deleted.'; }) },
    { text: q.published ? 'Unpublish' : 'Publish', onPress: () => void action.run(() => setPublished([q.id], !q.published)) },
    { text: 'Close', style: 'cancel' },
  ]);
  return (
    <>
      {!adding && <View style={s.tiles}>
        <View style={s.tile}><Button icon="add" label="Add question" onPress={() => setAdding('one')} /></View>
        <View style={s.tile}><Button kind="quiet" icon="clipboard" label="Paste many" onPress={() => setAdding('many')} /></View>
      </View>}
      {action.note}
      {adding === 'one' && (
        <Card style={{ gap: 12 }}>
          <Field label="Topic" value={draft.topic} onChangeText={topic => set({ topic })} placeholder="General" />
          <Field label="Question" value={draft.text} onChangeText={text => set({ text })} multiline />
          {draft.options.map((o, i) => <Field key={i} label={`Option ${'ABCD'[i]}`} value={o} onChangeText={v => set({ options: draft.options.map((x, j) => j === i ? v : x) })} />)}
          <Chips label="Correct option" options={['A', 'B', 'C', 'D']} value={'ABCD'[draft.answer]} onChange={v => set({ answer: 'ABCD'.indexOf(v) })} />
          <Field label="Explanation" value={draft.explanation} onChangeText={explanation => set({ explanation })} multiline />
          {!!draft.text && !!draftProblem(draft) && <Text variant="small" color={c.bad}>{draftProblem(draft)!}</Text>}
          <Button label="Publish question" busy={action.busy} disabled={!!draftProblem(draft)}
            onPress={() => void action.run(async () => { await addQuestions(course.id, [draft], true); setDraft({ ...blank, topic: draft.topic }); return 'Question published.'; })} />
          <Button kind="quiet" label="Close" onPress={() => setAdding('')} />
        </Card>
      )}
      {adding === 'many' && (
        <Card style={{ gap: 12 }}>
          <Text variant="small" color={c.soft}>{'Leave a blank line between questions:\n\nWhich insulin acts fastest?\nA) Lispro\nB) Glargine\nAnswer: A\nExplanation: Lispro is rapid acting.'}</Text>
          <Field label="Paste questions" value={paste} onChangeText={setPaste} multiline style={{ minHeight: 180, textAlignVertical: 'top' }} />
          {!!paste.trim() && <Text variant="strong">{`${parsed.questions.length} ready`}</Text>}
          {parsed.errors.slice(0, 5).map(e => <Text key={e} variant="small" color={c.bad}>{e}</Text>)}
          <Button label="Save as drafts" busy={action.busy} disabled={!parsed.questions.length || !!parsed.errors.length}
            onPress={() => void action.run(async () => { const n = parsed.questions.length; await addQuestions(course.id, parsed.questions, false); setPaste(''); setAdding(''); return `${n} saved as drafts. Check them, then publish.`; })} />
          <Button kind="quiet" label="Close" onPress={() => setAdding('')} />
        </Card>
      )}
      <Loaded from={data}>{list => {
        const drafts = list.filter(q => !q.published);
        return list.length ? (
          <>
            <Text variant="small" color={c.soft}>{`${list.length - drafts.length} published, ${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'}`}</Text>
            {drafts.length > 0 && <Button kind="quiet" icon="cloud-upload" label={`Publish drafts (${drafts.length})`} busy={action.busy}
              onPress={() => Alert.alert('Publish all drafts?', 'Learners will see them at once.', [{ text: 'Cancel', style: 'cancel' },
                { text: 'Publish', onPress: () => void action.run(async () => {
                  for (let i = 0; i < drafts.length; i += 200) await setPublished(drafts.slice(i, i + 200).map(q => q.id), true);
                  return `${drafts.length} published.`;
                }) }])} />}
            <Card style={s.list}>{list.slice(0, shown).map((q, i, all) => (
              <Row key={q.id} last={i === all.length - 1} title={q.text} detail={`${q.topic} · answer: ${q.options[q.answer]}`} onPress={() => manage(q)}
                right={<Pill tone={q.published ? 'good' : 'warn'} label={q.published ? 'Live' : 'Draft'} />} />
            ))}</Card>
            {list.length > shown && <Button kind="quiet" label="Show more" onPress={() => setShown(shown + 30)} />}
          </>
        ) : <Empty icon="help-circle" title="No questions yet" detail="Add the first question, or paste many at once." />;
      }}</Loaded>
    </>
  );
}

function Settings({ course, onSaved }: { course: Course; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(course.open);
  const [trial, setTrial] = useState(String(course.trialDays));
  const [price, setPrice] = useState(course.price === null ? '' : String(course.price));
  const [days, setDays] = useState(String(course.accessDays));
  const [payment, setPayment] = useState(course.payment);
  const action = useAction(onSaved);
  const digits = (v: string) => v.replace(/\D/g, '');
  const valid = trial !== '' && Number(trial) <= 60 && Number(days) >= 1 && Number(days) <= 730 && (price === '' || Number(price) > 0);
  return (
    <Card style={{ gap: 12 }}>
      <Chips label="Course status" options={['Open', 'Closed']} value={open ? 'Open' : 'Closed'} onChange={v => setOpen(v === 'Open')} />
      <Field label="Free trial (days, 0 for none)" value={trial} onChangeText={v => setTrial(digits(v))} keyboardType="number-pad" />
      <Field label="Price (KSh)" value={price} onChangeText={v => setPrice(digits(v))} keyboardType="number-pad" />
      <Field label="Days of access per payment" value={days} onChangeText={v => setDays(digits(v))} keyboardType="number-pad" />
      <Field label="How to pay (shown to learners)" value={payment} onChangeText={setPayment} multiline placeholder="Paybill, account and where to send the message" />
      {action.note}
      <Button label="Save course" busy={action.busy} disabled={!valid} onPress={() => void action.run(async () => {
        await saveCourse({ ...course, open, trialDays: Number(trial), price: price ? Number(price) : null, accessDays: Number(days), payment: payment.trim() });
        return 'Course saved.';
      })} />
    </Card>
  );
}

function Learners({ course }: { course: Course }) {
  const data = useResource('manage.learners', fetchLearners, 'Learners could not be loaded.');
  const [email, setEmail] = useState('');
  const [days, setDays] = useState(String(course.accessDays));
  const action = useAction(data.refresh);
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Text variant="heading">Record a payment</Text>
        <Field label="Learner email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Field label="Days to add" value={days} onChangeText={v => setDays(v.replace(/\D/g, ''))} keyboardType="number-pad" />
        {action.note}
        <Button label="Give access" busy={action.busy} disabled={!/\S+@\S+\.\S+/.test(email) || !Number(days)}
          onPress={() => Alert.alert('Give access?', `${email.trim()} gets ${days} days of ${course.name}.`, [{ text: 'Cancel', style: 'cancel' },
            { text: 'Give access', onPress: () => void action.run(async () => { const until = await grantAccess(email.trim(), course.id, Number(days)); setEmail(''); return `Access until ${day(until)}.`; }) }])} />
      </Card>
      <Loaded from={data}>{all => {
        const list = all.filter(x => x.courseId === course.id);
        const now = Date.now();
        return list.length ? <Card style={s.list}>{list.map((x, i) => {
          const paid = !!x.paidUntil && x.paidUntil > now, trial = !paid && !!x.trialEnds && x.trialEnds > now;
          return <Row key={x.id} last={i === list.length - 1} title={x.email} detail={paid ? `Paid until ${day(x.paidUntil!)}` : trial ? `Trial until ${day(x.trialEnds!)}` : 'No current access'}
            right={<Pill tone={paid ? 'good' : trial ? 'warn' : 'neutral'} label={paid ? 'Paid' : trial ? 'Trial' : 'Ended'} />} />;
        })}</Card> : <Empty icon="people" title="No learners yet" detail="People who start a trial or pay appear here." />;
      }}</Loaded>
    </>
  );
}

export function NurseIqManagerScreen() {
  const data = useResource('manage.courses', fetchCourses, 'NurseIQ could not be loaded.');
  const [id, setId] = useState('nclex');
  const [tab, setTab] = useState<Tab>('questions');
  return (
    <Page refresh={data}>
      <Hero eyebrow="Superadmin" title="NurseIQ manager" detail="Courses, questions, trials and payments" />
      <Loaded from={data}>{courses => {
        const course = courses.find(x => x.id === id) ?? courses[0];
        if (!course) return <Empty icon="bulb" title="No courses" detail="NurseIQ courses will appear here." />;
        return (
          <>
            <Segments<string> value={course.id} onChange={setId} options={courses.map(x => ({ value: x.id, label: x.id.toUpperCase() }))} />
            <View style={s.between}>
              <Text variant="heading" style={s.grow}>{course.name}</Text>
              <Pill tone={course.open ? 'good' : 'neutral'} label={course.open ? 'Open' : 'Closed'} />
            </View>
            <Segments<Tab> value={tab} onChange={setTab} options={[{ value: 'questions', label: 'Questions' }, { value: 'settings', label: 'Trial and price' }, { value: 'learners', label: 'Learners' }]} />
            {tab === 'questions' ? <Questions key={course.id} course={course} />
              : tab === 'settings' ? <Settings key={course.id} course={course} onSaved={data.refresh} />
                : <Learners key={course.id} course={course} />}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
