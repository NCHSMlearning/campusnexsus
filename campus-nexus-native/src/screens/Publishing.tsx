/** Lecturers create assignments and share files; the superadmin publishes approved marks. */
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useAccount } from '../auth/AuthContext';
import { createAssignment, fetchAssignments, fetchMyStudents, fetchReadyMarks, fetchUnits, Learner, Mark, publishMarks, readQuestions, setAssignmentPublished,
  Unit, uploadResource } from '../data/teachingApi';
import { dateKey, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Loaded, Page, Pill, s, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useAction } from './NurseIqManager';

const confirm = (title: string, message: string, label: string, run: () => void) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: label, onPress: run }]);
const label = (u: Unit) => `${u.name} (${u.block})`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The unit, then the intakes that actually have students in its programme and block. */
function useTarget(key: string) {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.${key}.targets`, async () => ({ units: await fetchUnits(profile), students: await fetchMyStudents(profile) }), 'Your units could not be loaded.');
  const [unitName, setUnit] = useState('');
  const [intake, setIntake] = useState('');
  const unit = data.data?.units.find(u => label(u) === unitName);
  const intakes = unit ? [...new Set(data.data!.students.filter((x: Learner) => same(x.program, unit.program) && same(x.block, unit.block) && x.intake).map(x => x.intake))].sort() : [];
  const chosen = intakes.includes(intake) ? intake : intakes.length === 1 ? intakes[0] : '';
  const picker = (
    <Loaded from={data}>{d => d.units.length ? (
      <>
        <Select label="Unit" options={d.units.map(label)} value={unitName} onChange={setUnit} />
        {!!unit && (intakes.length ? <Select label="Intake" options={intakes} value={chosen} onChange={setIntake} /> : <Text variant="small">No students are in this unit's programme and block yet.</Text>)}
      </>
    ) : <Text variant="small">You have no assigned units yet.</Text>}</Loaded>
  );
  return { unit, intake: chosen, picker };
}

const TYPES = [{ id: 'assignment', name: 'Assignment' }, { id: 'case_study', name: 'Case study' }, { id: 'quiz', name: 'Quiz' }];
export function AssignmentsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.myassignments`, () => fetchAssignments(profile), 'Your assignments could not be loaded.');
  const action = useAction(data.refresh);
  const target = useTarget('assign');
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState(TYPES[0].name);
  const [instructions, setInstructions] = useState('');
  const [questions, setQuestions] = useState('');
  const [due, setDue] = useState(dateKey(Date.now() + 7 * 864e5));
  const list = readQuestions(questions);
  const total = list.reduce((n, q) => n + q.marks, 0);
  const deadline = new Date(`${due}T23:59:00+03:00`);
  const ready = !!target.unit && !!target.unit.code && !!target.intake && !!title.trim() && list.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(due) && deadline.getTime() > Date.now();
  const save = (publish: boolean) => confirm(publish ? 'Publish to students?' : 'Save as draft?', `${title.trim()}: ${list.length} questions, ${total} marks, due ${due}.`, publish ? 'Publish' : 'Save',
    () => void action.run(async () => {
      await createAssignment(profile, { title, unit: target.unit!, intake: target.intake, type: TYPES.find(t => t.name === type)!.id, instructions, due: deadline, questions, publish });
      setAdding(false); setTitle(''); setQuestions(''); setInstructions('');
      return publish ? 'Published to students.' : 'Saved as a draft.';
    }));
  return (
    <Page refresh={data}>
      {action.note}
      {!adding ? <Button icon="add" label="New assignment" onPress={() => setAdding(true)} /> : (
        <Card style={{ gap: 12 }}>
          {target.picker}
          {!!target.unit && !target.unit.code && <Text variant="small" color={c.bad}>This unit has no unit code. Ask your administrator to add one.</Text>}
          <Select label="Type" options={TYPES.map(t => t.name)} value={type} onChange={setType} />
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field label="Instructions" value={instructions} onChangeText={setInstructions} multiline />
          <Field label="Questions, one per line. Add marks like [5]." value={questions} onChangeText={setQuestions} multiline />
          {list.length > 0 && <Text variant="small" color={c.soft}>{`${list.length} questions · ${total} marks`}</Text>}
          <Field label="Due date (YYYY-MM-DD)" value={due} onChangeText={setDue} />
          <Button label="Publish to students" busy={action.busy} disabled={!ready} onPress={() => save(true)} />
          <Button kind="quiet" label="Save as draft" disabled={!ready || action.busy} onPress={() => save(false)} />
          <Button kind="quiet" label="Close" onPress={() => setAdding(false)} />
        </Card>
      )}
      <Loaded from={data}>{mine => mine.length ? <>{mine.map(a => (
        <Card key={a.id} style={{ gap: 6 }}>
          <View style={s.between}><Text variant="strong" style={s.grow}>{a.title}</Text><Pill tone={a.published ? 'good' : 'warn'} label={a.published ? 'Published' : 'Draft'} /></View>
          <Text variant="small" color={c.soft}>{[a.program, a.block, `${a.max} marks`, a.due && `due ${shortDate(dateKey(Date.parse(a.due)))}`].filter(Boolean).join(' · ')}</Text>
          <Text variant="strong" color={c.brand} onPress={() => confirm(a.published ? 'Hide from students?' : 'Publish to students?', a.title, a.published ? 'Unpublish' : 'Publish',
            () => void action.run(async () => { await setAssignmentPublished(a.id, !a.published); return a.published ? 'Unpublished.' : 'Published to students.'; }))}>{a.published ? 'Unpublish' : 'Publish'}</Text>
        </Card>
      ))}</> : <Empty icon="create" title="No assignments yet" detail="Assignments you create appear here." />}</Loaded>
    </Page>
  );
}

export function UploadScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const target = useTarget('upload');
  const action = useAction(async () => undefined);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<{ uri: string; name: string; type: string; size: number } | null>(null);
  const pick = async () => {
    const chosen = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (chosen.canceled) return;
    const f = chosen.assets[0];
    if ((f.size ?? 0) > 25 * 1024 * 1024) { Alert.alert('File too large', 'Choose a file of 25 MB or less.'); return; }
    setFile({ uri: f.uri, name: f.name, type: f.mimeType || 'application/octet-stream', size: f.size ?? 0 });
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, ''));
  };
  return (
    <Page>
      <Card style={{ gap: 12 }}>
        {target.picker}
        <Button kind="quiet" icon="attach" label={file ? file.name : 'Choose a file'} onPress={() => void pick().catch(() => Alert.alert('That file could not be opened.'))} />
        <Field label="Title" value={title} onChangeText={setTitle} />
        <Field label="Description" value={description} onChangeText={setDescription} multiline />
        {action.note}
        <Button icon="cloud-upload" label="Upload for students" busy={action.busy} disabled={!file || !title.trim() || !target.unit || !target.intake}
          onPress={() => confirm('Share with students?', `${title.trim()}: ${target.unit!.program}, ${target.unit!.block}, intake ${target.intake}.`, 'Upload', () => void action.run(async () => {
            await uploadResource(profile, { title, description, unit: target.unit!, intake: target.intake, file: file! });
            setFile(null); setTitle(''); setDescription('');
            return 'Uploaded. Students can now open it.';
          }))} />
        <Text variant="small" color={c.faint}>The file is stored where the website keeps resources.</Text>
      </Card>
    </Page>
  );
}

export function PublishMarksScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.readymarks`, fetchReadyMarks, 'Marks could not be loaded.');
  const action = useAction(data.refresh);
  const [unit, setUnit] = useState('All');
  const publish = (list: (Mark & { retake: boolean })[]) => {
    const retakes = list.filter(m => m.retake).length;
    confirm('Publish to students?', `${list.length === 1 ? `${list[0].student}: ${list[0].unit}, ${list[0].score}` : `${list.length} results`}.${retakes ? ` ${retakes} with a retake: the retake score becomes visible.` : ''}`,
      'Publish', () => void action.run(async () => { await publishMarks(profile.user_id, list); return `${list.length} published.`; }));
  };
  return (
    <Page refresh={data}>
      {action.note}
      <Loaded from={data}>{all => {
        const units = [...new Set(all.map(m => m.unit))].sort();
        const list = all.filter(m => unit === 'All' || m.unit === unit);
        return all.length ? (
          <>
            {units.length > 1 && <Select label="Unit" options={['All', ...units]} value={unit} onChange={setUnit} />}
            {list.length > 1 && <Button icon="megaphone" label={`Publish all ${list.length} shown`} busy={action.busy} onPress={() => publish(list)} />}
            {list.slice(0, 60).map(m => (
              <Card key={m.id} style={{ gap: 6 }}>
                <View style={s.between}><Text variant="strong" style={s.grow}>{m.student}</Text><Text variant="heading">{m.score}</Text></View>
                <Text variant="small" color={c.soft}>{[m.admission, m.unit, m.program, m.block, m.retake && 'Retake'].filter(Boolean).join(' · ')}</Text>
                <Text variant="strong" color={c.brand} onPress={() => publish([m])}>Publish</Text>
              </Card>
            ))}
          </>
        ) : <Empty icon="checkmark-done" title="Nothing to publish" detail="Approved marks that students cannot see yet appear here." />;
      }}</Loaded>
    </Page>
  );
}
