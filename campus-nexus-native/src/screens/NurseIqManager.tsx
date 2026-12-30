import React, { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Course, CSV_TEMPLATE, Draft, draftProblem, parseCsv, parseQuestions, Stored } from '../data/nurseiq';
import {
  addQuestions, decideSignUp, deleteQuestion, fetchCourses, fetchLearners, fetchQuestions, fetchSignUps, grantAccess, saveCourse,
  setPublished, SignUp, updateQuestion,
} from '../data/nurseiqApi';
import { dateKey, shortDate } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { shareText } from '../ui/share';
import { Button, Card, Select, Empty, Field, Hero, Icon, Loaded, Notice, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { SaveProgress } from '../ui/progress';
import { useTheme } from '../ui/theme';

const explain = (e: unknown) => e instanceof UserError ? e.message : describeError(e, 'That did not work. Please try again.');
const day = (ms: number) => shortDate(dateKey(ms));
export function useAction(after: () => unknown) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string } | null>(null);
  const run = async (action: () => Promise<string | void>) => {
    setBusy(true); setMessage(null);
    try { const text = await action(); if (text) setMessage({ tone: 'good', text }); await after(); }
    catch (e) { setMessage({ tone: 'bad', text: explain(e) }); }
    finally { setBusy(false); }
  };
  const note = (
    <>
      <SaveProgress busy={busy} done={message?.tone === 'good' ? message.text : undefined} />
      {message && <Notice tone={message.tone} icon={message.tone === 'good' ? 'checkmark-circle' : 'alert-circle'}>{message.text}</Notice>}
    </>
  );
  return { busy, run, note };
}

const blank: Draft = { topic: '', text: '', options: ['', '', '', ''], answer: 0, explanation: '' };

/** Write one question, or change an existing one. */
function Editor({ start, busy, label, onSave, onClose }: { start: Draft; busy: boolean; label: string; onSave: (d: Draft) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [draft, setDraft] = useState<Draft>(() => ({ ...start, options: [...start.options, '', '', '', ''].slice(0, Math.max(4, start.options.length)) }));
  const set = (x: Partial<Draft>) => setDraft(d => ({ ...d, ...x }));
  const problem = draftProblem(draft);
  return (
    <Card style={[q.editor, { borderColor: c.brand }]}>
      <Field label="Topic" value={draft.topic} onChangeText={topic => set({ topic })} placeholder="General" />
      <Field label="Question" value={draft.text} onChangeText={text => set({ text })} multiline />
      <Text variant="small" color={c.soft}>Tap the circle beside the correct answer.</Text>
      {draft.options.map((o, i) => (
        <View key={i} style={q.optionRow}>
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: draft.answer === i }} accessibilityLabel={`${'ABCDEF'[i]} is correct`} onPress={() => set({ answer: i })}
            style={[q.radio, { borderColor: draft.answer === i ? c.good : c.line, backgroundColor: draft.answer === i ? c.good : 'transparent' }]}>
            {draft.answer === i ? <Icon name="checkmark" size={18} color={c.card} /> : <Text variant="strong">{'ABCDEF'[i]}</Text>}
          </Pressable>
          <View style={s.grow}><Field label={`Option ${'ABCDEF'[i]}`} value={o} onChangeText={v => set({ options: draft.options.map((x, j) => j === i ? v : x) })} /></View>
        </View>
      ))}
      {draft.options.length < 6 && <Text variant="strong" color={c.brand} onPress={() => set({ options: [...draft.options, ''] })}>Add another option</Text>}
      <Field label="Explanation (shown after answering)" value={draft.explanation} onChangeText={explanation => set({ explanation })} multiline />
      {!!draft.text && !!problem && <Text variant="small" color={c.bad}>{problem}</Text>}
      <Button label={label} busy={busy} disabled={!!problem} onPress={() => onSave(draft)} />
      <Button kind="quiet" label="Close" onPress={onClose} />
    </Card>
  );
}

/** Many at once: from a file or pasted text, checked and previewed before saving. */
function Import({ busy, onSave, onClose }: { busy: boolean; onSave: (list: Draft[], publish: boolean) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [failed, setFailed] = useState('');
  const csv = name.toLowerCase().endsWith('.csv') || /^\uFEFF?\s*("?topic"?\s*,|"?question"?\s*,)/i.test(text);
  const parsed = text.trim() ? (csv ? parseCsv(text) : parseQuestions(text)) : { questions: [], errors: [] };
  async function pick() {
    setFailed('');
    const chosen = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain'], copyToCacheDirectory: true });
    const file = chosen.assets?.[0];
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) { setFailed('Choose a .csv or .txt file. In Excel, use Save as, then CSV.'); return; }
    if ((file.size ?? 0) > 2_000_000) { setFailed('That file is too large. Split it into smaller files.'); return; }
    try {
      const content = Platform.OS === 'web' ? await (await fetch(file.uri)).text() : await FileSystem.readAsStringAsync(file.uri);
      setName(file.name); setText(content);
    } catch { setFailed('The file could not be read.'); }
  }
  return (
    <Card style={[q.editor, { borderColor: c.brand }]}>
      <Text variant="heading">Upload questions</Text>
      <Text variant="small" color={c.soft}>Choose a spreadsheet saved as CSV, or a text file. Columns: topic, question, A, B, C, D, answer, explanation.</Text>
      <Button icon="cloud-upload" label={name ? `Chosen: ${name}` : 'Choose a file'} onPress={() => void pick()} />
      <Button kind="quiet" icon="download" label="Get the template" onPress={() => void shareText('nurseiq-questions.csv', CSV_TEMPLATE, 'text/csv').catch(() => setFailed('The template could not be shared.'))} />
      {!name && <Field label="Or paste questions" value={text} onChangeText={setText} multiline style={{ minHeight: 160, textAlignVertical: 'top' }}
        placeholder={'Which insulin acts fastest?\nA) Lispro\nB) Glargine\nAnswer: A\nExplanation: Lispro is rapid acting.'} />}
      {!!failed && <Notice tone="bad" icon="alert-circle">{failed}</Notice>}
      {parsed.errors.length > 0 && <Notice tone="bad" icon="alert-circle">{`${parsed.errors.slice(0, 5).join('\n')}${parsed.errors.length > 5 ? `\nand ${parsed.errors.length - 5} more` : ''}`}</Notice>}
      {parsed.questions.length > 0 && (
        <>
          <Text variant="strong">{`${parsed.questions.length} ready to add`}</Text>
          {parsed.questions.slice(0, 3).map((d, i) => (
            <View key={i} style={[q.preview, { backgroundColor: c.sunken }]}>
              <Text variant="small">{d.text}</Text><Text variant="small" color={c.good}>{`Answer: ${d.options[d.answer]}`}</Text>
            </View>
          ))}
          <Button label="Save as drafts" busy={busy} disabled={!!parsed.errors.length} onPress={() => onSave(parsed.questions, false)} />
          <Button kind="quiet" label="Publish now" disabled={busy || !!parsed.errors.length} onPress={() => onSave(parsed.questions, true)} />
        </>
      )}
      <Button kind="quiet" label="Close" onPress={onClose} />
    </Card>
  );
}

type Show = 'all' | 'live' | 'drafts';
function Questions({ course }: { course: Course }) {
  const { c } = useTheme();
  const data = useResource(`manage.${course.id}.questions`, () => fetchQuestions(course.id), 'Questions could not be loaded.');
  const action = useAction(data.refresh);
  const [adding, setAdding] = useState<'' | 'one' | 'many'>('');
  const [editing, setEditing] = useState('');
  const [topic, setTopic] = useState('All');
  const [show, setShow] = useState<Show>('all');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(20);
  const [last, setLast] = useState('');
  const list = data.data ?? [];
  const drafts = list.filter(x => !x.published);
  const topics = [...new Set(list.map(x => x.topic))].sort();
  const needle = search.trim().toLowerCase();
  const found = list.filter(x => (topic === 'All' || x.topic === topic) && (show === 'all' || (show === 'live') === x.published)
    && (!needle || x.text.toLowerCase().includes(needle)));
  const remove = (x: Stored) => Alert.alert('Delete this question?', x.text, [{ text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void action.run(async () => { await deleteQuestion(x.id); return 'Question deleted.'; }) }]);
  return (
    <>
      <View style={q.stats}>
        {([['Published', list.length - drafts.length, c.good], ['Drafts', drafts.length, c.warn], ['Topics', topics.length, c.brand]] as const).map(([label, n, color]) => (
          <Card key={label} style={q.stat}><Text variant="title" color={color}>{n}</Text><Text variant="small" color={c.soft}>{label}</Text></Card>
        ))}
      </View>
      {!adding && <View style={s.tiles}>
        <View style={s.tile}><Button icon="add" label="Add question" onPress={() => setAdding('one')} /></View>
        <View style={s.tile}><Button kind="quiet" icon="cloud-upload" label="Upload many" onPress={() => setAdding('many')} /></View>
      </View>}
      {action.note}
      {adding === 'one' && <Editor key={last} start={{ ...blank, topic: last }} busy={action.busy} label="Publish question" onClose={() => setAdding('')}
        onSave={d => void action.run(async () => { await addQuestions(course.id, [d], true); setLast(d.topic); setAdding(''); return 'Question published.'; })} />}
      {adding === 'many' && <Import busy={action.busy} onClose={() => setAdding('')}
        onSave={(drafted, publish) => void action.run(async () => { await addQuestions(course.id, drafted, publish); setAdding(''); return `${drafted.length} ${publish ? 'published' : 'saved as drafts. Check them, then publish'}.`; })} />}
      {drafts.length > 0 && <Button kind="quiet" icon="checkmark-done" label={`Publish all drafts (${drafts.length})`} busy={action.busy}
        onPress={() => Alert.alert('Publish all drafts?', 'Learners will see them at once.', [{ text: 'Cancel', style: 'cancel' },
          { text: 'Publish', onPress: () => void action.run(async () => {
            for (let i = 0; i < drafts.length; i += 200) await setPublished(drafts.slice(i, i + 200).map(x => x.id), true);
            return `${drafts.length} published.`;
          }) }])} />}
      {list.length > 0 && (
        <>
          <Field label="Search questions" value={search} onChangeText={setSearch} autoCorrect={false} />
          <Segments<Show> value={show} onChange={setShow} options={[{ value: 'all', label: 'All' }, { value: 'live', label: 'Published' }, { value: 'drafts', label: 'Drafts' }]} />
          {topics.length > 1 && <Select label="Topic" options={['All', ...topics]} value={topic} onChange={setTopic} />}
        </>
      )}
      <Loaded from={data}>{() => !list.length
        ? <Empty icon="help-circle" title="No questions yet" detail="Add the first question, or upload a file of them." />
        : (
          <>
            {found.slice(0, shown).map(x => editing === x.id
              ? <Editor key={x.id} start={x} busy={action.busy} label="Save changes" onClose={() => setEditing('')}
                onSave={d => void action.run(async () => { await updateQuestion(x.id, d); setEditing(''); return 'Question saved.'; })} />
              : (
                <Card key={x.id} style={{ gap: 8 }}>
                  <View style={s.between}><Text variant="small" color={c.soft} style={s.grow}>{x.topic}</Text><Pill tone={x.published ? 'good' : 'warn'} label={x.published ? 'Live' : 'Draft'} /></View>
                  <Text variant="strong">{x.text}</Text>
                  {x.options.map((o, i) => (
                    <View key={i} style={[q.option, { backgroundColor: i === x.answer ? c.goodSoft : c.sunken }]}>
                      <Text variant="small" color={i === x.answer ? c.good : c.text}>{`${'ABCDEF'[i]}. ${o}`}</Text>
                    </View>
                  ))}
                  <View style={q.actions}>
                    <Text variant="strong" color={c.brand} onPress={() => { setEditing(x.id); setAdding(''); }}>Edit</Text>
                    <Text variant="strong" color={c.brand} onPress={() => void action.run(() => setPublished([x.id], !x.published))}>{x.published ? 'Unpublish' : 'Publish'}</Text>
                    <Text variant="strong" color={c.bad} onPress={() => remove(x)}>Delete</Text>
                  </View>
                </Card>
              ))}
            {!found.length && <Empty icon="search" title="Nothing matches" detail="Try another word or topic." />}
            {found.length > shown && <Button kind="quiet" label={`Show more (${found.length - shown} left)`} onPress={() => setShown(shown + 20)} />}
          </>
        )}</Loaded>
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
      <Select label="Course status" options={['Open', 'Closed']} value={open ? 'Open' : 'Closed'} onChange={v => setOpen(v === 'Open')} />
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

function Payments({ course }: { course: Course }) {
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

/** People who registered through NurseIQ. They can use nothing until approved. */
export function SignUps() {
  const { c } = useTheme();
  const data = useResource('manage.signups', async () => ({ list: await fetchSignUps() }), 'Sign-ups could not be loaded.');
  const action = useAction(data.refresh);
  const decide = (x: SignUp, status: 'approved' | 'declined') => Alert.alert(status === 'approved' ? 'Approve this person?' : 'Decline this person?', `${x.name || x.email}\n${x.email}`, [
    { text: 'Cancel', style: 'cancel' },
    { text: status === 'approved' ? 'Approve' : 'Decline', style: status === 'approved' ? 'default' : 'destructive',
      onPress: () => void action.run(async () => { await decideSignUp(x.id, status); return status === 'approved' ? `${x.email} can now use NurseIQ.` : `${x.email} was declined.`; }) },
  ]);
  return (
    <>
      {action.note}
      <Loaded from={data}>{({ list }) => {
        if (!list) return <Notice tone="warn" icon="construct">Approval of sign-ups is not switched on in the database yet.</Notice>;
        const waiting = list.filter(x => x.status === 'pending');
        const done = list.filter(x => x.status !== 'pending');
        return (
          <>
            <Section title={`Waiting for approval (${waiting.length})`}>
              {waiting.length ? waiting.map(x => (
                <Card key={x.id} style={{ gap: 10 }}>
                  <View><Text variant="strong">{x.name || x.email}</Text><Text variant="small" color={c.soft}>{`${x.email} · registered ${day(x.at)}`}</Text></View>
                  <View style={s.tiles}>
                    <View style={s.tile}><Button label="Approve" icon="checkmark" busy={action.busy} onPress={() => decide(x, 'approved')} /></View>
                    <View style={s.tile}><Button kind="danger" label="Decline" disabled={action.busy} onPress={() => decide(x, 'declined')} /></View>
                  </View>
                </Card>
              )) : <Card><Text variant="small" color={c.soft}>Nobody is waiting.</Text></Card>}
            </Section>
            {done.length > 0 && <Section title="Already decided"><Card style={s.list}>{done.slice(0, 100).map((x, i, all) => (
              <Row key={x.id} last={i === all.length - 1} title={x.name || x.email} detail={x.email} onPress={() => decide(x, x.status === 'approved' ? 'declined' : 'approved')}
                right={<Pill tone={x.status === 'approved' ? 'good' : 'bad'} label={x.status === 'approved' ? 'Approved' : 'Declined'} />} />
            ))}</Card></Section>}
          </>
        );
      }}</Loaded>
    </>
  );
}

type Area = 'courses' | 'signups';
type Tab = 'questions' | 'settings' | 'payments';
export function NurseIqManagerScreen({ route }: { route?: { params?: { area?: Area } } }) {
  const data = useResource('manage.courses', fetchCourses, 'NurseIQ could not be loaded.');
  const [area, setArea] = useState<Area>(route?.params?.area ?? 'courses');
  const [asked, setAsked] = useState(route?.params);
  if (route?.params !== asked) { setAsked(route?.params); if (route?.params?.area) setArea(route.params.area); }
  const [id, setId] = useState('nclex');
  const [tab, setTab] = useState<Tab>('questions');
  return (
    <Page refresh={data}>
      <Hero eyebrow="Superadmin" title="NurseIQ manager" detail="Questions, sign-ups, trials and payments" />
      <Segments<Area> value={area} onChange={setArea} options={[{ value: 'courses', label: 'Courses' }, { value: 'signups', label: 'Sign-ups' }]} />
      {area === 'signups' ? <SignUps /> : (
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
              {!course.open && <Notice tone="warn" icon="lock-closed">Learners cannot see this course until you open it under Trial and price.</Notice>}
              <Segments<Tab> value={tab} onChange={setTab} options={[{ value: 'questions', label: 'Questions' }, { value: 'settings', label: 'Trial and price' }, { value: 'payments', label: 'Payments' }]} />
              {tab === 'questions' ? <Questions key={course.id} course={course} />
                : tab === 'settings' ? <Settings key={course.id} course={course} onSaved={data.refresh} />
                  : <Payments key={course.id} course={course} />}
            </>
          );
        }}</Loaded>
      )}
    </Page>
  );
}

const q = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 12, gap: 0 },
  editor: { gap: 12, borderWidth: 1.5 },
  optionRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  radio: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, marginBottom: 5, alignItems: 'center', justifyContent: 'center' },
  option: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  preview: { padding: 10, borderRadius: 10, gap: 2 },
  actions: { flexDirection: 'row', gap: 22, paddingTop: 4 },
});
