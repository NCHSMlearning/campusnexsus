import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import { addQuestions, canDelete, deleteExam, deleteQuestion, Exam, fetchCatalogue, fetchExams, fetchQuestions, fetchScript, fetchSittings, Saved, saveExam,
  saveScript, setAttendance, Sitting, updateQuestion } from '../data/examApi';
import { BASES, EMPTY_EXAM, EXAM_TYPES, ExamForm, examProblem, KINDS, parsePaper, Question, questionProblem, STATUSES } from '../data/exams';
import { fetchMyStudents, fetchUnits } from '../data/teachingApi';
import { useBack } from '../lib/useBack';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Loaded, Page, Pill, s, Segments, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useAction } from './NurseIqManager';

const confirm = (title: string, message: string, label: string, run: () => void) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: label, onPress: run }]);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const unique = (list: string[]) => [...new Set(list.filter(Boolean))].sort();
function Link({ label, onPress, color }: { label: string; onPress: () => void; color?: string }) {
  const { c } = useTheme();
  return <Text variant="strong" color={color ?? c.brand} onPress={onPress}>{label}</Text>;
}

function formOf(x: Exam): ExamForm {
  const r = x.raw, text = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const outOf = Number(r.marks_out_of ?? r.total_marks ?? 100) || 100;
  return {
    title: x.title, type: text(r.exam_type), status: STATUSES.find(v => v.toLowerCase() === x.status) ?? 'Upcoming', basis: r.exam_basis || 'ordinary', outOf: String(outOf),
    passPercent: String(Math.round((Number(r.pass_mark ?? outOf / 2) / outOf) * 10000) / 100), minFee: text(r.min_fee_balance ?? 0), duration: text(r.duration_minutes ?? 120),
    date: text(r.exam_date).slice(0, 10), time: text(r.exam_start_time).slice(0, 5), deadline: text(r.marks_entry_deadline).slice(0, 10), link: text(r.exam_link),
    venue: text(r.description).replace(/^Venue:\s*/i, ''), program: text(r.target_program), intake: text(r.intake_year), month: text(r.intake_month), block: text(r.block_term || r.block),
  };
}

function ExamEditor({ exam, onClose }: { exam: Exam | null; onClose: (saved: boolean) => void }) {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.examform`, async () => {
    const [units, students, courses] = await Promise.all([fetchUnits(profile), fetchMyStudents(profile), fetchCatalogue(profile)]);
    return { units, students, courses };
  }, 'The form could not be loaded.');
  const [f, setForm] = useState<ExamForm>(exam ? formOf(exam) : EMPTY_EXAM);
  const [courseName, setCourse] = useState('');
  const action = useAction(async () => undefined);
  const set = (key: keyof ExamForm) => (value: string) => setForm(old => ({ ...old, [key]: value }));
  const problem = examProblem(f);
  useBack(() => onClose(false));
  return (
    <Page>
      <Button kind="quiet" icon="arrow-back" label="All assessments" onPress={() => onClose(false)} />
      <Text variant="heading">{exam ? 'Edit assessment' : 'Create exam or CAT'}</Text>
      <Loaded from={data}>{d => {
        const programs = unique([...d.units.map(u => u.program), f.program]);
        const blocks = unique([...d.units.filter(u => !f.program || u.program === f.program).map(u => u.block), f.block]);
        const intakes = unique([...d.students.filter(x => !f.program || x.program === f.program).map(x => x.intake), f.intake]);
        const inProgram = d.courses.filter(c => !f.program || !c.program || c.program.toUpperCase() === f.program.toUpperCase());
        const label = (c: (typeof d.courses)[number]) => [c.code, c.name].filter(Boolean).join(' - ');
        const course = d.courses.find(c => label(c) === courseName);
        return (
          <Card style={{ gap: 12 }}>
            <Field label="Title" value={f.title} onChangeText={set('title')} />
            <Select label="Type" options={EXAM_TYPES.map(t => t[1])} value={EXAM_TYPES.find(t => t[0] === f.type)?.[1] ?? ''} onChange={v => set('type')(EXAM_TYPES.find(t => t[1] === v)![0])} />
            <Select label="Programme" options={programs} value={f.program} onChange={set('program')} />
            <Select label="Intake year" options={intakes} value={f.intake} onChange={set('intake')} />
            <Select label="Intake month (optional)" options={['Any', ...MONTHS]} value={f.month || 'Any'} onChange={v => set('month')(v === 'Any' ? '' : v)} />
            <Select label="Block or term" options={blocks} value={f.block} onChange={set('block')} />
            {inProgram.length > 0 && <Select label={exam?.raw.course_name ? `Course or unit (now: ${exam.raw.course_name})` : 'Course or unit'} options={inProgram.map(label)} value={courseName} onChange={setCourse} />}
            <Select label="Status" options={STATUSES} value={f.status} onChange={set('status')} />
            <Select label="Basis" options={BASES} value={f.basis} onChange={set('basis')} />
            <Field label="Date (YYYY-MM-DD)" value={f.date} onChangeText={set('date')} />
            <Field label="Start time, Kenya (HH:MM)" value={f.time} onChangeText={set('time')} />
            <Field label="Duration (minutes)" value={f.duration} onChangeText={set('duration')} keyboardType="number-pad" />
            <Field label="Marks out of" value={f.outOf} onChangeText={set('outOf')} keyboardType="decimal-pad" />
            <Field label="Pass mark (%)" value={f.passPercent} onChangeText={set('passPercent')} keyboardType="decimal-pad" />
            <Field label="Minimum fee balance" value={f.minFee} onChangeText={set('minFee')} keyboardType="decimal-pad" />
            <Field label="Marks entry deadline (optional)" value={f.deadline} onChangeText={set('deadline')} placeholder="YYYY-MM-DD" />
            <Field label="Online exam link (optional)" value={f.link} onChangeText={set('link')} autoCapitalize="none" keyboardType="url" />
            <Field label="Venue (optional)" value={f.venue} onChangeText={set('venue')} />
            {!!problem && <Text variant="small">{problem}</Text>}
            {action.note}
            <Button label={exam ? 'Save changes' : 'Submit for approval'} busy={action.busy} disabled={!!problem}
              onPress={() => confirm(exam ? 'Save changes?' : 'Create this assessment?', `${f.title.trim()} · ${f.date} ${f.time}`, exam ? 'Save' : 'Create',
                () => void action.run(async () => { await saveExam(profile, f, course, exam?.id); onClose(true); }))} />
          </Card>
        );
      }}</Loaded>
    </Page>
  );
}

const BLANK: Question = { question_text: '', question_type: 'mcq', marks: 1, option_a: '', option_b: '', option_c: '', option_d: '', correct_answer: '', marking_key: '' };
function QuestionForm({ start, label, busy, onSave }: { start: Question; label: string; busy: boolean; onSave: (q: Question) => Promise<boolean> }) {
  const [q, setQ] = useState(start);
  const [marks, setMarks] = useState(String(start.marks));
  const set = (key: keyof Question) => (value: string) => setQ(old => ({ ...old, [key]: value }));
  const full = { ...q, marks: Number(marks) };
  const problem = questionProblem(full);
  const mcq = q.question_type === 'mcq';
  return (
    <Card style={{ gap: 12 }}>
      <Select label="Question type" options={KINDS.map(k => k[1])} value={KINDS.find(k => k[0] === q.question_type)?.[1] ?? ''} onChange={v => set('question_type')(KINDS.find(k => k[1] === v)![0])} />
      <Field label="Question" value={q.question_text} onChangeText={set('question_text')} multiline />
      <Field label="Marks" value={marks} onChangeText={setMarks} keyboardType="number-pad" />
      {mcq ? (
        <>
          {(['option_a', 'option_b', 'option_c', 'option_d'] as const).map((key, i) => <Field key={key} label={`Option ${'ABCD'[i]}`} value={q[key]} onChangeText={set(key)} />)}
          <Select label="Correct answer" options={['A', 'B', 'C', 'D']} value={q.correct_answer.toUpperCase()} onChange={set('correct_answer')} />
        </>
      ) : <Field label="Marking key" value={q.marking_key} onChangeText={set('marking_key')} multiline />}
      {!!problem && !!q.question_text && <Text variant="small">{problem}</Text>}
      <Button label={label} busy={busy} disabled={!!problem} onPress={() => void onSave(mcq ? { ...full, marking_key: '' } : { ...full, option_a: '', option_b: '', option_c: '', option_d: '', correct_answer: '' })
        .then(ok => { if (ok) { setQ({ ...BLANK, question_type: q.question_type }); setMarks('1'); } })} />
    </Card>
  );
}

function Questions({ exam, onClose }: { exam: Exam; onClose: () => void }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.examq.${exam.id}`, () => fetchQuestions(profile, exam.id), 'Questions could not be loaded.');
  const action = useAction(data.refresh);
  const [tab, setTab] = useState<'list' | 'one' | 'paste'>('list');
  const [editing, setEditing] = useState<Saved | null>(null);
  const [paper, setPaper] = useState('');
  const parsed = parsePaper(paper);
  const bad = parsed.filter(q => q.problem).length;
  const save = async (work: () => Promise<string>) => { let ok = false; await action.run(async () => { const message = await work(); ok = true; return message; }); return ok; };
  useBack(editing ? () => setEditing(null) : onClose);
  if (editing) return (
    <Page>
      <Button kind="quiet" icon="arrow-back" label="Back to questions" onPress={() => setEditing(null)} />
      {action.note}
      <QuestionForm start={editing} label="Save and resubmit" busy={action.busy} onSave={async q => {
        const ok = await save(async () => { await updateQuestion(profile, exam.id, editing.id, q); return 'Question resubmitted for review.'; });
        if (ok) setEditing(null);
        return false;
      }} />
    </Page>
  );
  return (
    <Page refresh={data}>
      <Button kind="quiet" icon="arrow-back" label="All assessments" onPress={onClose} />
      <Text variant="heading">{exam.title}</Text>
      <Segments value={tab} onChange={setTab} options={[{ value: 'list', label: 'My questions' }, { value: 'one', label: 'Add one' }, { value: 'paste', label: 'Paste many' }]} />
      {action.note}
      {tab === 'one' && <QuestionForm start={BLANK} label="Submit question" busy={action.busy} onSave={q => save(async () => { await addQuestions(profile, exam.id, [q]); return 'Question submitted for review.'; })} />}
      {tab === 'paste' && (
        <Card style={{ gap: 12 }}>
          <Text variant="small" color={c.soft}>Number each question. Give options A) to D) with "Answer: B", or for written questions "Marking key:". Marks as (2 marks).</Text>
          <Field label="Questions" value={paper} onChangeText={setPaper} multiline />
          {parsed.map((q, i) => (
            <View key={i} style={{ gap: 2 }}>
              <Text variant="small">{`${i + 1}. ${q.question_text}`}</Text>
              <Text variant="small" color={q.problem ? c.bad : c.soft}>{q.problem ?? `${KINDS.find(k => k[0] === q.question_type)![1]} · ${q.marks} marks${q.correct_answer ? ` · answer ${q.correct_answer}` : ''}`}</Text>
            </View>
          ))}
          <Button label={`Submit ${parsed.length} questions`} busy={action.busy} disabled={!parsed.length || bad > 0}
            onPress={() => confirm('Submit for review?', `${parsed.length} questions.`, 'Submit', () => void save(async () => { await addQuestions(profile, exam.id, parsed); setPaper(''); return `${parsed.length} questions submitted for review.`; }))} />
        </Card>
      )}
      {tab === 'list' && <Loaded from={data}>{list => list.length ? <>{list.map(q => (
        <Card key={q.id} style={{ gap: 6 }}>
          <View style={s.between}><Text variant="strong" style={s.grow}>{`${q.number}. ${q.question_text}`}</Text><Pill tone={q.status === 'approved' ? 'good' : q.status === 'rejected' ? 'bad' : 'warn'} label={q.status} /></View>
          <Text variant="small" color={c.soft}>{`${KINDS.find(k => k[0] === q.question_type)?.[1] ?? q.question_type} · ${q.marks} marks`}</Text>
          {!!q.rejected && <Text variant="small" color={c.bad}>{q.rejected}</Text>}
          <View style={{ flexDirection: 'row', gap: 24 }}>
            <Link label="Edit" onPress={() => setEditing(q)} />
            <Link label="Delete" color={c.bad} onPress={() => confirm(`Delete question ${q.number}?`, 'This cannot be undone.', 'Delete', () => void action.run(async () => { await deleteQuestion(profile, exam.id, q.id); return 'Question deleted.'; }))} />
          </View>
        </Card>
      ))}</> : <Empty icon="help-circle" title="No questions yet" detail="Questions you add to this assessment appear here." />}</Loaded>}
    </Page>
  );
}

function Script({ exam, sitting, onClose }: { exam: Exam; sitting: Sitting; onClose: () => void }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.script.${exam.id}.${sitting.student}`, () => fetchScript(exam.id, sitting), 'The answers could not be loaded.');
  const action = useAction(data.refresh);
  const [typed, setTyped] = useState<Record<string, string>>({});
  useBack(onClose);
  return (
    <Page refresh={data}>
      <Button kind="quiet" icon="arrow-back" label="All students" onPress={onClose} />
      <Text variant="heading">{sitting.name}</Text>
      <Loaded from={data}>{list => {
        const answered = list.filter(q => q.answered);
        const value = (q: (typeof list)[number]) => typed[q.id] ?? String(q.mark);
        const valid = answered.every(q => /^\d+$/.test(value(q)) && Number(value(q)) <= q.max);
        return list.length ? (
          <>
            {list.map(q => (
              <Card key={q.id} style={{ gap: 8 }}>
                <Text variant="strong">{`Q${q.number}. ${q.text}`}</Text>
                <Text variant="small" color={c.soft}>Student response</Text>
                <Text>{q.answered ? q.response : 'No written response recorded'}</Text>
                <Text variant="small" color={c.warn}>{`Marking key: ${q.key || 'none supplied'}`}</Text>
                {q.answered && <Field label={`Marks out of ${q.max}`} value={value(q)} onChangeText={v => setTyped(old => ({ ...old, [q.id]: v.replace(/\D/g, '') }))} keyboardType="number-pad" />}
              </Card>
            ))}
            {!valid && <Text variant="small" color={c.bad}>Every mark must be a whole number within the question maximum.</Text>}
            {action.note}
            <Button label="Save marks" busy={action.busy} disabled={!valid || !answered.length}
              onPress={() => confirm('Save marks?', `${answered.length} written answers. Saving does not publish results.`, 'Save',
                () => void action.run(async () => { const message = await saveScript(profile, exam.id, sitting, Object.fromEntries(answered.map(q => [q.id, Number(value(q))]))); setTyped({}); return message; }))} />
          </>
        ) : <Empty icon="document-text" title="Nothing to mark by hand" detail="This assessment has no written questions." />;
      }}</Loaded>
    </Page>
  );
}

function Sittings({ exam, onClose }: { exam: Exam; onClose: () => void }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.sittings.${exam.id}`, () => fetchSittings(exam.id), 'Submissions could not be loaded.');
  const [open, setOpen] = useState<Sitting | null>(null);
  useBack(open ? null : onClose);
  if (open) return <Script exam={exam} sitting={open} onClose={() => { setOpen(null); void data.refresh(); }} />;
  return (
    <Page refresh={data}>
      <Button kind="quiet" icon="arrow-back" label="All assessments" onPress={onClose} />
      <Text variant="heading">{exam.title}</Text>
      <Loaded from={data}>{list => list.length ? <>{list.map(x => (
        <Card key={x.student} label={x.name} onPress={() => setOpen(x)} style={{ gap: 4 }}>
          <Text variant="strong">{x.name}</Text>
          <Text variant="small" color={c.soft}>{[x.score && `Score ${x.score}`, x.state].filter(Boolean).join(' · ') || 'Submitted'}</Text>
        </Card>
      ))}</> : <Empty icon="people" title="No submissions yet" detail="Students who sit this assessment appear here." />}</Loaded>
    </Page>
  );
}

type Open = { kind: 'edit'; exam: Exam | null } | { kind: 'questions' | 'marking'; exam: Exam } | null;
export function ExamsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.exams`, () => fetchExams(profile), 'Assessments could not be loaded.');
  const action = useAction(data.refresh);
  const [open, setOpen] = useState<Open>(null);
  const [mine, setMine] = useState<'mine' | 'all'>('mine');
  const close = () => { setOpen(null); void data.refresh(); };
  if (open?.kind === 'edit') return <ExamEditor exam={open.exam} onClose={saved => { setOpen(null); if (saved) void data.refresh(); }} />;
  if (open?.kind === 'questions') return <Questions exam={open.exam} onClose={close} />;
  if (open?.kind === 'marking') return <Sittings exam={open.exam} onClose={close} />;
  return (
    <Page refresh={data}>
      <Button icon="add" label="Create exam or CAT" onPress={() => setOpen({ kind: 'edit', exam: null })} />
      <Segments value={mine} onChange={setMine} options={[{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'All in my programme' }]} />
      {action.note}
      <Loaded from={data}>{all => {
        const list = all.filter(x => mine === 'all' || x.mine);
        return list.length ? <>{list.map(x => (
          <Card key={x.id} style={{ gap: 8 }}>
            <View style={s.between}><Text variant="strong" style={s.grow}>{x.title}</Text><Pill tone={x.approval === 'approved' ? 'good' : x.approval === 'rejected' ? 'bad' : 'warn'} label={x.approval} /></View>
            <Text variant="small" color={c.soft}>{[x.raw.exam_type, x.raw.course_code || x.raw.course_name, x.raw.target_program, x.raw.block_term || x.raw.block, String(x.raw.exam_date ?? '').slice(0, 10), x.status].filter(Boolean).join(' · ')}</Text>
            {x.mine && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, rowGap: 8 }}>
                <Link label="Questions" onPress={() => setOpen({ kind: 'questions', exam: x })} />
                <Link label="Marking" onPress={() => setOpen({ kind: 'marking', exam: x })} />
                <Link label="Edit" onPress={() => setOpen({ kind: 'edit', exam: x })} />
                {!!x.session && <Link label={x.open ? 'Close attendance' : 'Open attendance'} onPress={() => confirm(x.open ? 'Close exam attendance?' : 'Open exam attendance?', x.title, x.open ? 'Close' : 'Open',
                  () => void action.run(async () => { await setAttendance(profile, x.session, !x.open); return x.open ? 'Attendance closed.' : 'Attendance is open for students.'; }))} />}
                {canDelete(x) && <Link label="Delete" color={c.bad} onPress={() => confirm('Delete this assessment?', x.title, 'Delete', () => void action.run(async () => { await deleteExam(profile, x.id); return 'Assessment deleted.'; }))} />}
              </View>
            )}
          </Card>
        ))}</> : <Empty icon="clipboard" title="No assessments yet" detail="Exams and CATs appear here." />;
      }}</Loaded>
    </Page>
  );
}
