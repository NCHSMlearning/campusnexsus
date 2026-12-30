import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { mpesaPhone, OpenUnit, paymentProblem } from '../data/actions';
import { transferProblem } from '../data/fees';
import { useFees } from './FeeScreens';
import {
  fetchAssignmentQuestions, fetchAssignments, fetchMessages, fetchRegistration, fetchStudent, paymentStatus, PickedFile, registerUnits, reportTransfer, startPayment, submitAssignment,
} from '../data/api';
import { Assignment, clock, dateKey, money, relativeDay } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Icon, Loaded, Notice, Page, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { useTheme } from '../ui/theme';
import { MpesaProgress, MpesaStage, SaveProgress } from '../ui/progress';

const explain = (cause: unknown, fallback: string) => cause instanceof UserError ? cause.message : describeError(cause, fallback);
type Message = { tone: Tone; text: string } | null;
const Result = ({ message }: { message: Message }) => message
  && <Notice tone={message.tone} icon={message.tone === 'good' ? 'checkmark-circle' : message.tone === 'warn' ? 'time' : 'alert-circle'}>{message.text}</Notice>;

/** A tappable line with a radio button or checkbox. */
function Choice({ label, detail, on, many, onPress }: { label: string; detail?: string; on: boolean; many?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const icon = many ? (on ? 'checkbox' : 'square-outline') : on ? 'radio-button-on' : 'radio-button-off';
  return (
    <Pressable accessibilityRole={many ? 'checkbox' : 'radio'} accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={onPress} style={a.choice}>
      <Icon name={icon} size={23} color={on ? c.brand : c.faint} />
      <View style={s.grow}><Text>{label}</Text>{!!detail && <Text variant="small" color={c.soft}>{detail}</Text>}</View>
    </Pressable>
  );
}

// ---------------------------------------------------------------- assignment
const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_BYTES = 10 * 1024 * 1024;

export function AssignmentScreen() {
  const { profile } = useAccount();
  const { id } = useRoute().params as { id: string };
  const work = useResource(`${profile.user_id}.assignments`, fetchAssignments, 'This assignment could not be loaded.');
  return (
    <Page refresh={work}>
      <Loaded from={work}>{list => {
        const item = list.find(x => x.id === id);
        return item ? <AssignmentForm key={item.id} item={item} onSent={work.refresh} />
          : <Empty icon="document" title="Not available" detail="Your lecturer has removed or changed this assignment." />;
      }}</Loaded>
    </Page>
  );
}

function AssignmentForm({ item, onSent }: { item: Assignment; onSent: () => Promise<void> }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const questions = useResource(`${profile.user_id}.assignment.${item.id}`, () => fetchAssignmentQuestions(item.id), 'The questions could not be loaded.');
  const asked = questions.data ?? [];
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const answer = (id: string, value: string) => setAnswers(old => ({ ...old, [id]: value }));
  const replacing = item.canReplace ? item.submissionId ?? null : null;
  const missing = asked.filter(q => !answers[q.id]?.trim()).length;
  const ready = !questions.loading && (asked.length ? missing < asked.length || !!file : !!file);

  async function pick() {
    setMessage(null);
    try {
      const chosen = await DocumentPicker.getDocumentAsync({ type: [PDF, DOCX], copyToCacheDirectory: true });
      if (chosen.canceled) return;
      const picked = chosen.assets[0];
      const type = /\.pdf$/i.test(picked.name) ? PDF : /\.docx$/i.test(picked.name) ? DOCX : null;
      if (!type) { setMessage({ tone: 'bad', text: 'Choose a PDF or a Word (.docx) document.' }); return; }
      if ((picked.size ?? 0) > MAX_BYTES) { setMessage({ tone: 'bad', text: 'That file is larger than 10 MB.' }); return; }
      setFile({ uri: picked.uri, name: picked.name, size: picked.size ?? 0, type });
    } catch { setMessage({ tone: 'bad', text: 'That file could not be opened.' }); }
  }
  async function send() {
    setBusy(true);
    setMessage(null);
    try {
      await submitAssignment(profile, item.id, answers, asked.map(q => q.id), file, replacing);
      setSent(true);
      setMessage({ tone: 'good', text: 'Your work was sent to your lecturer.' });
      void onSent();
    } catch (cause) {
      setMessage({ tone: 'bad', text: explain(cause, 'Your work was not sent. Pull down to refresh, then try again.') });
    } finally { setBusy(false); }
  }
  const confirm = () => Alert.alert('Send your work?', missing
    ? `${missing} of ${asked.length} questions have no answer.` : 'You may not be able to change it afterwards.', [
    { text: 'Keep working', style: 'cancel' }, { text: 'Send', onPress: () => void send() },
  ]);
  const open = (item.canSubmit || !!replacing) && !sent;
  const closed = item.state === 'released' ? 'Your lecturer has marked this work.'
    : item.due !== null && item.due < Date.now() ? `The deadline passed ${relativeDay(dateKey(item.due), Date.now())} at ${clock(item.due)}. Work can no longer be sent; ask your lecturer to move the date.`
      : item.state === 'submitted' ? 'Your work has been sent and is waiting to be marked.' : 'This assignment is not accepting work.';
  return (
    <>
      <Card style={{ gap: 8 }}>
        <Text variant="heading">{item.title}</Text>
        <Text variant="small" color={c.soft}>{[item.unit, item.maxMarks && `${item.maxMarks} marks`,
          item.due !== null && `Due ${relativeDay(dateKey(item.due), Date.now())} at ${clock(item.due)}`].filter(Boolean).join(' · ')}</Text>
        <Text>{item.instructions || 'No instructions were added.'}</Text>
      </Card>
      {!!item.submittedAt && (
        <Notice tone="good" icon="checkmark-circle">{`Sent ${relativeDay(dateKey(Date.parse(item.submittedAt)), Date.now())}${item.fileName ? `: ${item.fileName}` : ''}`}</Notice>
      )}
      {item.state === 'released' && item.score !== null && (
        <Card style={{ gap: 6 }}>
          <Text variant="small" color={c.soft}>Your mark</Text>
          <Text variant="display" color={c.good}>{`${item.score}${item.maxMarks ? ` / ${item.maxMarks}` : ''}`}</Text>
          {!!item.feedback && <><Text variant="strong">Lecturer’s corrections and comments</Text><Text selectable>{item.feedback}</Text></>}
        </Card>
      )}
      {!open && !sent && <Notice tone="warn" icon="lock-closed">{closed}</Notice>}
      {open && !!questions.error && <Notice tone="bad" icon="alert-circle">{questions.error}</Notice>}
      {open && asked.map((q, i) => (
        <Card key={q.id} style={{ gap: 10 }}>
          <Text variant="strong">{`${i + 1}. ${q.text}`}</Text>
          {q.marks !== null && <Text variant="small" color={c.soft}>{`${q.marks} marks`}</Text>}
          {q.choices.length
            ? q.choices.map(v => <Choice key={v} label={v} on={answers[q.id] === v} onPress={() => answer(q.id, v)} />)
            : <Field label="Your answer" accessibilityLabel={`Answer ${i + 1}`} value={answers[q.id] ?? ''} onChangeText={v => answer(q.id, v)} multiline style={a.area} />}
        </Card>
      ))}
      {open && item.allowUpload && (
        <Card style={{ gap: 12 }}>
          <Text variant="heading">Your document</Text>
          <Text variant="small" color={c.soft}>{file ? file.name : 'PDF or Word (.docx), up to 10 MB'}</Text>
          <Button kind="quiet" icon="document-attach" label={file ? 'Choose another file' : 'Choose a file'} disabled={busy} onPress={() => void pick()} />
        </Card>
      )}
      <SaveProgress busy={busy} title="Sending your work" done={sent ? 'Work sent' : undefined} />
      <Result message={message} />
      {open && <Button icon="send" label={replacing ? 'Replace what I sent' : 'Send to lecturer'} busy={busy} disabled={!ready} onPress={confirm} />}
    </>
  );
}

// ---------------------------------------------------------------- unit registration
export function RegisterScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const form = useResource(`${profile.user_id}.registration`, () => fetchRegistration(profile), 'Registration could not be loaded.');
  const [chosen, setChosen] = useState<string[]>([]);
  const [year, setYear] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  async function send(units: OpenUnit[], startMonth: number) {
    setBusy(true);
    setMessage(null);
    try {
      const count = await registerUnits(profile, units, startMonth);
      setChosen([]);
      setMessage({ tone: 'good', text: `${count} ${count === 1 ? 'unit' : 'units'} sent for approval.` });
      void form.refresh();
    } catch (cause) {
      setMessage({ tone: 'bad', text: explain(cause, 'Your units were not registered. Pull down to refresh, then try again.') });
    } finally { setBusy(false); }
  }
  return (
    <Page refresh={form}>
      <SaveProgress busy={busy} title="Registering your units" done={message?.tone === 'good' ? message.text : undefined} />
      <Result message={message} />
      <Loaded from={form}>{r => {
        if (!r.open) return <Empty icon="lock-closed" title="Registration is closed" detail={r.message || 'Your institution will announce when it opens.'} />;
        if (!r.units.length) return <Empty icon="checkmark-done" title="No units to register" detail={r.period ? `There are no more units open to you in ${r.period}.` : 'Your current period is not set. Contact your institution administrator.'} />;
        // One year at a time: periods such as "Semester 1" repeat in every study year.
        const years = [...new Set(r.units.map(u => String(u.year ?? 'Other')))].sort();
        const shown = years.includes(year) ? year : years[0];
        const units = r.units.filter(u => String(u.year ?? 'Other') === shown);
        const picked = units.filter(u => chosen.includes(u.id));
        const all = picked.length === units.length;
        return (
          <>
            {years.length > 1 && <Segments value={shown} onChange={v => { setYear(v); setChosen([]); }} options={years.map(y => ({ value: y, label: /^\d$/.test(y) ? `Year ${y}` : y }))} />}
            <Section title={r.period} action={all ? 'Clear' : 'Select all'} onAction={() => setChosen(all ? [] : units.map(u => u.id))}>
              <Card style={s.list}>{units.map(u => (
                <Choice key={u.id} many label={u.name} detail={`${u.code} · ${u.credits} credits`} on={chosen.includes(u.id)}
                  onPress={() => setChosen(old => old.includes(u.id) ? old.filter(x => x !== u.id) : [...old, u.id])} />
              ))}</Card>
            </Section>
            {r.closesAt && <Text variant="small" color={c.soft}>{`Registration closes ${relativeDay(dateKey(Date.parse(r.closesAt)), Date.now())} at ${clock(Date.parse(r.closesAt))}.`}</Text>}
            <Button icon="send" busy={busy} disabled={!picked.length} label={picked.length ? `Register ${picked.length} ${picked.length === 1 ? 'unit' : 'units'}` : 'Choose units'}
              onPress={() => Alert.alert('Register these units?', picked.map(u => u.name).join('\n'), [
                { text: 'Cancel', style: 'cancel' }, { text: 'Register', onPress: () => void send(picked, r.startMonth) }])} />
          </>
        );
      }}</Loaded>
      <Button kind="quiet" icon="open-outline" label="Retakes and session reports" onPress={() => void openLink(portalUrl(profile.role))} />
    </Page>
  );
}

// ---------------------------------------------------------------- paying fees
type Method = 'mpesa' | 'bank';
const WAIT_MS = 3 * 60 * 1000;
export function PayScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const { fees, details, both } = useFees();
  const [method, setMethod] = useState<Method>('mpesa');
  const [chosen, setChosen] = useState('');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [paid, setPaid] = useState(false);
  const [stage, setStage] = useState<MpesaStage | null>(null);
  const [reported, setReported] = useState(false);
  const refresh = useRef(both.refresh);
  refresh.current = both.refresh;

  useEffect(() => {
    void fetchStudent(profile).then(d => setPhone(old => old || (mpesaPhone(String(d.phone ?? '')) ?? '').replace('+254', '0'))).catch(() => undefined);
  }, [profile]);

  useEffect(() => {
    if (!waiting) return undefined;
    const started = Date.now();
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      // A failed check says nothing about the payment, so keep waiting.
      const status = await paymentStatus(waiting).catch(() => 'pending' as const);
      checking = false;
      if (status === 'paid') { setStage('paid'); setPaid(true); setMessage({ tone: 'good', text: 'Payment received. Thank you.' }); }
      else if (status === 'failed') { setStage('failed'); setMessage({ tone: 'bad', text: 'The payment was not completed. You can try again.' }); }
      else if (Date.now() - started > WAIT_MS) {
        setStage('unconfirmed');
        setMessage({ tone: 'warn', text: 'M-Pesa has not confirmed this payment yet. If you received an M-Pesa message, do not pay again: it will show under Fees once confirmed.' });
      } else return;
      setWaiting(null);
      void refresh.current();
    };
    const timer = setInterval(() => void check(), 4000);
    // Entering the PIN covers this app; check at once on return.
    const back = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { clearInterval(timer); back.remove(); };
  }, [waiting]);

  async function report(period: string) {
    setBusy(true);
    setMessage(null);
    try {
      await reportTransfer(profile, Number(amount), period, reference.trim());
      setPaid(true);
      setReported(true);
      setMessage({ tone: 'good', text: 'Transfer reported. It will count once the finance office confirms it.' });
      void both.refresh();
    } catch (cause) {
      setMessage({ tone: 'bad', text: explain(cause, 'We are not sure the report was saved. Check your payments under Fees before sending it again.') });
    } finally { setBusy(false); }
  }
  async function pay(period: string) {
    setBusy(true);
    setMessage(null);
    setStage('sending');
    try {
      const { id, sent } = await startPayment(profile, Number(amount), phone, period);
      setMessage({ tone: 'warn', text: sent ? 'Check your phone and enter your M-Pesa PIN.' : 'We are not sure the M-Pesa prompt was sent. If it arrives, enter your PIN. Please wait before trying again.' });
      setWaiting(id);
      setStage('sent');
    } catch (cause) {
      setStage(null);
      setMessage({ tone: 'bad', text: explain(cause, 'The payment could not be started. No money was taken.') });
    } finally { setBusy(false); }
  }
  return (
    <Page refresh={both}>
      <MpesaProgress stage={stage} onClose={() => setStage(null)} />
      <SaveProgress busy={busy && method === 'bank'} done={reported ? 'Transfer reported' : undefined} title="Reporting your transfer" />
      <Loaded from={fees}>{f => {
        if (paid) return <><Result message={message} /><Button label="Back to fees" onPress={() => nav.goBack()} /></>;
        if (!f.hasAccount || f.outstanding <= 0) return <Empty icon="checkmark-circle" title="Nothing to pay" detail="You have no fee balance at the moment." />;
        const recent = f.payments.some(p => p.status === 'pending' && p.method === 'M-Pesa' && p.date === dateKey(Date.now()));
        const lock = busy || !!waiting;
        const mpesa = method === 'mpesa';
        return (
          <>
            <Card style={{ gap: 14 }}>
              <View><Text variant="small" color={c.soft}>Balance to pay</Text><Text variant="display">{money(f.outstanding)}</Text></View>
              {!lock && <Segments<Method> value={method} onChange={v => { setMethod(v); setMessage(null); }} options={[{ value: 'mpesa', label: 'M-Pesa' }, { value: 'bank', label: 'Bank transfer' }]} />}
              {mpesa && recent && !waiting && <Notice tone="warn" icon="time">A payment from today is still waiting for confirmation. Check your M-Pesa messages before paying again.</Notice>}
              {!mpesa && <Text variant="small" color={c.soft}>Use this after you have paid at the bank. The finance office checks it against their bank records.</Text>}
              <Loaded from={details} rows={1}>{d => {
                const period = chosen || d.periods.initial;
                const problem = (mpesa ? paymentProblem(amount, phone, f.outstanding) : transferProblem(amount, reference, f.payments))
                  ?? (period ? null : 'Choose what you are paying for.');
                return (
                  <>
                    <Select label="Paying for" options={d.periods.options} value={period} onChange={setChosen} disabled={lock} />
                    <Field label="Amount (KSh)" value={amount} onChangeText={setAmount} keyboardType="number-pad" editable={!lock} placeholder="5000" />
                    {mpesa ? <Field label="M-Pesa number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" editable={!lock} placeholder="0712345678" />
                      : <Field label="Bank reference" value={reference} onChangeText={setReference} autoCapitalize="characters" autoCorrect={false} editable={!lock} maxLength={60} />}
                    {!!amount && !!problem && <Text variant="small" color={c.bad}>{problem}</Text>}
                    <Result message={message} />
                    {mpesa ? <Button icon="phone-portrait" label={waiting ? 'Waiting for M-Pesa' : 'Pay with M-Pesa'} busy={busy} disabled={!!problem || !!waiting}
                      onPress={() => Alert.alert(`Pay ${money(Number(amount))}?`, `An M-Pesa prompt for ${period} fees will be sent to ${phone}.`, [
                        { text: 'Cancel', style: 'cancel' }, { text: 'Pay', onPress: () => void pay(period) }])} />
                      : <Button icon="send" label="Report bank transfer" busy={busy} disabled={!!problem}
                        onPress={() => Alert.alert('Report this transfer?', `${money(Number(amount))} for ${period}, reference ${reference.trim()}.`, [
                          { text: 'Cancel', style: 'cancel' }, { text: 'Report', onPress: () => void report(period) }])} />}
                  </>
                );
              }}</Loaded>
            </Card>
          </>
        );
      }}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- messages
export function MessagesScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const inbox = useResource(`${profile.user_id}.messages`, () => fetchMessages(profile), 'Your messages could not be loaded.');
  return (
    <Page refresh={inbox}>
      <Loaded from={inbox}>{list => list.length ? list.map(n => (
        <Card key={n.id} style={{ gap: 6 }}>
          <Text variant="strong">{n.title}</Text>
          <Text selectable>{n.body}</Text>
          <Text variant="small" color={c.faint}>{`${relativeDay(dateKey(Date.parse(n.at)), Date.now())} at ${clock(Date.parse(n.at))}`}</Text>
        </Card>
      )) : <Empty icon="mail-open" title="No messages" detail="Messages sent to you personally will appear here." />}</Loaded>
    </Page>
  );
}

const a = StyleSheet.create({
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8 },
  area: { minHeight: 110, paddingTop: 14, textAlignVertical: 'top' },
});
