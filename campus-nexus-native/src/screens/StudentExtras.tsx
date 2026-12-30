import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import { BLOG_TOPICS, Enrollment, fetchBlog, fetchEnrollment, fetchGraduation, fetchNews, reportSession, sendPost, sendRequest, sendReview } from '../data/extrasApi';
import { dateKey, shortDate } from '../data/rules';
import { words } from '../data/admin';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Loaded, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useAction } from './NurseIqManager';

const day = (v: unknown) => Number.isFinite(Date.parse(String(v))) ? shortDate(dateKey(Date.parse(String(v)))) : '';
const tone = (status: unknown): Tone => /approved|cleared|waived|issued/i.test(String(status)) ? 'good' : /reject|declin/i.test(String(status)) ? 'bad' : 'warn';
const state = (status: unknown) => <Pill tone={tone(status)} label={words(String(status || 'pending'))} />;
const big = { minHeight: 110, textAlignVertical: 'top' as const };
const ask = (title: string, message: string, run: () => void) => Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Send', onPress: run }]);

// ---------------------------------------------------------------- enrollment
function ReportBack({ e, done }: { e: Enrollment; done: () => Promise<unknown> }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const now = new Date();
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  const [year, setYear] = useState(`${start}/${start + 1}`);
  const [session, setSession] = useState('');
  const [target, setTarget] = useState(String(e.year ?? 1));
  const [remarks, setRemarks] = useState('');
  const action = useAction(done);
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="heading">Report back to your session</Text>
      <Text variant="small" color={c.soft}>{`${e.program}${e.year ? ` · Year ${e.year}` : ''}${e.position ? ` · ${e.position}` : ''}`}</Text>
      <Field label="Academic year" value={year} onChangeText={setYear} />
      <Select label="Year of study" options={['1', '2', '3', '4']} value={target} onChange={setTarget} />
      <Select label="Session" options={e.sessions} value={session} onChange={setSession} />
      <Field label="Remarks (optional)" value={remarks} onChangeText={setRemarks} multiline />
      {action.note}
      <Button label="Send report" busy={action.busy} disabled={!session || !/^\d{4}\/\d{4}$/.test(year.trim())}
        onPress={() => ask('Send session report?', `${year} · Year ${target} · ${session}`, () => void action.run(async () => {
          await reportSession(profile, e, year, session, Number(target), remarks); setSession(''); setRemarks(''); return 'Sent. It waits for your college to approve it.';
        }))} />
    </Card>
  );
}
function Requests({ e, done }: { e: Enrollment; done: () => Promise<unknown> }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const [type, setType] = useState<'change-program' | 'readmission'>('change-program');
  const [programme, setProgramme] = useState('');
  const [reason, setReason] = useState('');
  const action = useAction(done);
  const waiting = e.requests.some(r => r.status === 'pending');
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="heading">Change of programme or readmission</Text>
      <Segments value={type} onChange={setType} options={[{ value: 'change-program', label: 'Change programme' }, { value: 'readmission', label: 'Readmission' }]} />
      <Field label="Programme you are asking for" value={programme} onChangeText={setProgramme} />
      <Field label="Reason" value={reason} onChangeText={setReason} multiline style={big} />
      <Text variant="small" color={c.soft}>{waiting ? 'You already have a request waiting.' : 'To attach supporting documents, use the website.'}</Text>
      {action.note}
      <Button label="Send request" busy={action.busy} disabled={waiting || !programme.trim() || reason.trim().length < 10}
        onPress={() => ask('Send this request?', programme.trim(), () => void action.run(async () => {
          await sendRequest(profile, e, type, programme, reason); setProgramme(''); setReason(''); return 'Request sent.';
        }))} />
    </Card>
  );
}
export function EnrollmentScreen() {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.enrollment`, () => fetchEnrollment(profile), 'Your enrollment could not be loaded.');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{e => (
        <>
          <ReportBack e={e} done={data.refresh} />
          {e.reports.length > 0 && <Section title="Your session reports"><Card style={s.list}>{e.reports.map((r, i) => (
            <Row key={r.id} last={i === e.reports.length - 1} title={`${r.academic_year} · ${r.session}`} detail={day(r.submitted_at)} right={state(r.approval_status)} />
          ))}</Card></Section>}
          <Requests e={e} done={data.refresh} />
          {e.requests.length > 0 && <Section title="Your requests"><Card style={s.list}>{e.requests.map((r, i) => (
            <Row key={r.id} last={i === e.requests.length - 1} title={words(String(r.request_type).replace(/-/g, ' '))} detail={[r.requested_program, day(r.created_at)].filter(Boolean).join(' · ')} right={state(r.status)} />
          ))}</Card></Section>}
        </>
      )}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- graduation
export function GraduationScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.graduation`, fetchGraduation, 'Your graduation status could not be loaded.');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{({ clearance, documents }) => (
        <>
          <Section title="Clearance">
            <Card style={s.list}>
              {(['finance', 'library', 'clinical', 'administration', 'final'] as const).map((k, i) => (
                <Row key={k} last={i === 4} title={k === 'final' ? 'Final approval' : words(k)} right={state(clearance?.[`${k}_status`])} />
              ))}
            </Card>
            {!clearance && <Text variant="small" color={c.soft}>Your college has not started your clearance yet.</Text>}
          </Section>
          <Section title="Issued documents">
            {documents.length ? <Card style={s.list}>{documents.map((d, i) => (
              <Row key={d.id} last={i === documents.length - 1} icon="document-text" title={words(String(d.document_type || 'document'))}
                detail={[d.document_number, day(d.issued_at)].filter(Boolean).join(' · ')} right={state(d.status)} />
            ))}</Card> : <Empty icon="document-text" title="No documents yet" detail="Documents your college issues appear here." />}
          </Section>
        </>
      )}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- newsletters and reviews
export function NewsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.news`, () => fetchNews(profile), 'This could not be loaded.');
  const [tab, setTab] = useState<'letters' | 'reviews'>('letters');
  const [open, setOpen] = useState('');
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const action = useAction(data.refresh);
  return (
    <Page refresh={data}>
      <Segments value={tab} onChange={setTab} options={[{ value: 'letters', label: 'Newsletters' }, { value: 'reviews', label: 'Reviews' }]} />
      {tab === 'reviews' && (
        <Card style={{ gap: 12 }}>
          <Text variant="heading">Rate your experience</Text>
          <Select label="Stars" options={['1', '2', '3', '4', '5']} value={rating ? String(rating) : ''} onChange={v => setRating(Number(v))} />
          <Field label="Title (optional)" value={title} onChangeText={setTitle} />
          <Field label="Your review" value={text} onChangeText={setText} multiline style={big} />
          {action.note}
          <Button label="Send review" busy={action.busy} disabled={!rating || text.trim().length < 5}
            onPress={() => ask('Send this review?', 'It is shown after it is approved.', () => void action.run(async () => {
              await sendReview(profile, rating, title, text); setRating(0); setTitle(''); setText(''); return 'Thank you. It is shown after approval.';
            }))} />
        </Card>
      )}
      <Loaded from={data}>{d => tab === 'letters'
        ? (d.letters.length ? <>{d.letters.map(l => (
          <Card key={l.id} style={{ gap: 6 }} onPress={() => setOpen(open === l.id ? '' : l.id)} label={l.title || l.subject}>
            <Text variant="strong">{l.title || l.subject}</Text>
            <Text variant="small" color={c.soft}>{day(l.published_at || l.sent_at)}</Text>
            {open === l.id && <Text variant="small">{String(l.content).replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim()}</Text>}
          </Card>
        ))}</> : <Empty icon="newspaper" title="No newsletters yet" detail="Newsletters from your college appear here." />)
        : <>{d.reviews.map(r => (
          <Card key={r.id} style={{ gap: 6 }}>
            <View style={s.between}><Text variant="strong" color={c.warn}>{'★'.repeat(Number(r.rating) || 0)}</Text>{r.student_id === profile.user_id && state(r.status)}</View>
            {!!r.review_title && <Text variant="strong">{r.review_title}</Text>}
            <Text variant="small">{r.review}</Text>
          </Card>
        ))}</>}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- blog
export function BlogScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.blog`, () => fetchBlog(profile), 'The blog could not be loaded.');
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState('');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState(BLOG_TOPICS[0]);
  const [body, setBody] = useState('');
  const action = useAction(data.refresh);
  return (
    <Page refresh={data}>
      {action.note}
      {writing ? (
        <Card style={{ gap: 12 }}>
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Select label="Topic" options={BLOG_TOPICS} value={topic} onChange={setTopic} />
          <Field label="Your post" value={body} onChangeText={setBody} multiline style={{ minHeight: 180, textAlignVertical: 'top' }} />
          <Button label="Send for approval" busy={action.busy} disabled={!title.trim() || body.trim().length < 30}
            onPress={() => ask('Send this post?', title.trim(), () => void action.run(async () => {
              await sendPost(profile, title, topic, body); setTitle(''); setBody(''); setWriting(false); return 'Sent. It appears after approval.';
            }))} />
          <Button kind="quiet" label="Close" onPress={() => setWriting(false)} />
        </Card>
      ) : <Button icon="create" label="Write a post" onPress={() => setWriting(true)} />}
      <Loaded from={data}>{list => list.length ? <>{list.map(p => (
        <Card key={p.id} style={{ gap: 6 }} onPress={() => setOpen(open === p.id ? '' : p.id)} label={p.title}>
          <View style={s.between}><Text variant="strong" style={s.grow}>{p.title}</Text>{p.status !== 'approved' && state(p.status)}</View>
          <Text variant="small" color={c.soft}>{[p.author_name, p.category, day(p.created_at)].filter(Boolean).join(' · ')}</Text>
          <Text variant="small" numberOfLines={open === p.id ? undefined : 3}>{String(p.content).replace(/<[^>]+>/g, ' ').trim()}</Text>
        </Card>
      ))}</> : <Empty icon="book" title="No posts yet" detail="Be the first to write one." />}</Loaded>
    </Page>
  );
}
