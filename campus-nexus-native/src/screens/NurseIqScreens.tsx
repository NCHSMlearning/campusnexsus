import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { access, Access, Course, Subscription, toPractice } from '../data/nurseiq';
import { fetchCourses, fetchQuestions, fetchSubscriptions, payCourse, registerLearner, startTrial, updateLearnerName } from '../data/nurseiqApi';
import { Answers, earned, POINTS, unitProgress } from '../data/practice';
import { movePhoneAnswers, serverPracticeStore } from '../data/practiceStore';
import { dateKey, money, shortDate } from '../data/rules';
import { useBack } from '../lib/useBack';
import { useResource } from '../lib/useResource';
import { supabase } from '../lib/supabase';
import { DAILY_GOAL, MILESTONES, progressToday } from '../data/goal';
import { UserError, describeError } from '../lib/errors';
import { AppearanceControls } from '../ui/Appearance';
import { GuideRow } from '../ui/Guide';
import { MpesaProgress, MpesaStage } from '../ui/progress';
import { openLink, WEBSITE } from '../ui/links';
import { Chip, faded, Feature, Glass, lookOf, white } from '../ui/art';
import { Bar, Button, Card, Empty, Field, Hero, Icon, IconBadge, IconName, Loaded, Notice, Page, Ring, Row, s, Section, Segments, Select, Text, Tile } from '../ui/kit';
import { Enter } from '../ui/motion';
import { useTheme } from '../ui/theme';
import { Mix, Practice } from './Quiz';
import { useAction } from './NurseIqManager';

const day = (ms: number) => shortDate(dateKey(ms));
const STATE: Record<Access['state'], string> = { closed: 'Coming soon', 'trial-available': 'Free trial', trial: 'On trial', paid: 'Active', expired: 'Ended', locked: 'Unlock' };
const percent = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Mpesa({ course, done }: { course: Course; done: () => Promise<unknown> }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<MpesaStage | null>(null);
  const [problem, setProblem] = useState('');
  async function pay() {
    setBusy(true); setProblem(''); setStage('sending');
    try {
      const result = await payCourse(course.id, phone, () => setStage('sent'));
      setStage(result === 'paid' ? 'paid' : 'unconfirmed');
    } catch (cause) {
      setStage(null);
      setProblem(cause instanceof UserError ? cause.message : describeError(cause, 'M-Pesa could not be reached. Please try again.'));
    } finally { setBusy(false); }
  }
  return (
    <View style={{ gap: 10 }}>
      <Field label="M-Pesa number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0712345678" />
      {!!problem && <Notice tone="bad" icon="alert-circle">{problem}</Notice>}
      <Button icon="phone-portrait" label={`Pay ${money(course.price!)} with M-Pesa`} busy={busy}
        disabled={phone.replace(/\D/g, '').length < 9} onPress={() => void pay()} />
      {/* The course reloads once the tick is closed, so the tick is not lost to the new page. */}
      <MpesaProgress stage={stage} detail={stage === 'paid' ? `${course.name} is open.` : undefined}
        onClose={() => { const paid = stage === 'paid'; setStage(null); if (paid) void done(); }} />
    </View>
  );
}

type View_ = { kind: 'home' } | { kind: 'topics' } | { kind: Mix };

/** One programme's own dashboard: progress, ways to practise and, until unlocked, how to get in. */
function CourseHome({ userId, course, sub, start, onBack, refresh }: {
  userId: string; course: Course; sub?: Subscription; start?: Mix; onBack: () => void; refresh: () => Promise<unknown>;
}) {
  const { c } = useTheme();
  const look = lookOf(course.id);
  const a = access(course, sub, Date.now());
  const inside = a.state === 'paid' || a.state === 'trial';
  const data = useResource(`nurseiq.${course.id}`, () => fetchQuestions(course.id), 'Questions could not be loaded.');
  const store = useMemo(() => serverPracticeStore(userId), [userId]);
  const [view, setView] = useState<View_>({ kind: start ?? 'home' });
  const [answers, setAnswers] = useState<Awaited<ReturnType<typeof store.load>>>({});
  useEffect(() => { if (view.kind === 'home') void store.load().then(setAnswers).catch(() => undefined); }, [store, view.kind]);
  const trial = useAction(refresh);
  const published = useMemo(() => data.data?.filter(q => q.published).map(toPractice) ?? [], [data.data]);
  const home = () => setView({ kind: 'home' });
  useBack(view.kind === 'home' ? onBack : home);

  if (inside && view.kind !== 'home' && data.data) return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><Button kind="quiet" icon="arrow-back" label={`${course.name} dashboard`} onPress={home} /></View>
      <Practice key={view.kind} questions={published} store={store} mix={view.kind === 'topics' ? undefined : view.kind} onExit={home} />
    </View>
  );

  const p = unitProgress(published, answers);
  const wrong = p.done - p.correct;
  const topics = new Set(published.map(q => q.unitId)).size;
  return (
    <Page refresh={data}>
      <Button kind="quiet" icon="arrow-back" label="All programmes" onPress={onBack} />
      <Feature look={look}>
        <View style={s.between}><Glass icon={look.icon} /><Chip label={STATE[a.state]} /></View>
        <Text variant="title" color={white}>{course.name}</Text>
        <Text variant="small" color={faded}>{course.description}</Text>
        {a.until !== null && <Text variant="small" color={faded}>{`${a.state === 'trial' ? 'Trial' : 'Access'} until ${day(a.until)}`}</Text>}
      </Feature>
      {inside ? (published.length ? (
        <>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Ring value={p.total ? p.done / p.total : 0} size={86} color={c.brand} track={c.sunken}><Text variant="heading">{`${percent(p.done, p.total)}%`}</Text></Ring>
            <View style={s.grow}>
              <Text variant="strong">{`${p.done} of ${p.total} questions done`}</Text>
              <Text variant="small" color={c.soft}>{p.done ? `${percent(p.correct, p.done)}% correct · ${p.correct * POINTS} points from this course` : 'Start with a quick quiz.'}</Text>
            </View>
          </Card>
          <View style={s.tiles}>
            <Tile icon="flash" tone="warn" title="Quick quiz" detail={`${Math.min(10, p.total)} random questions`} onPress={() => setView({ kind: 'quick' })} />
            <Tile icon="library" title="By topic" detail={`${topics} ${topics === 1 ? 'topic' : 'topics'}`} onPress={() => setView({ kind: 'topics' })} />
            <Tile icon="refresh" tone="bad" title="My mistakes" detail={wrong ? `${wrong} to try again` : 'None yet'} onPress={() => wrong ? setView({ kind: 'mistakes' }) : Alert.alert('No mistakes to review', 'Questions you get wrong appear here.')} />
            <Tile icon="trophy" tone="good" title="Challenge" detail={`${Math.min(50, p.total)} mixed questions`} onPress={() => setView({ kind: 'challenge' })} />
          </View>
          {a.state === 'trial' && course.price !== null && (
            <Card style={{ gap: 10 }}><Text variant="strong">{`Keep your access: ${money(course.price)} for ${course.accessDays} days`}</Text><Mpesa course={course} done={refresh} /></Card>
          )}
        </>
      ) : <Loaded from={data}>{() => <Empty icon="bulb" title="Questions coming soon" detail="Nothing has been published for this programme yet." />}</Loaded>
      ) : a.state === 'closed' ? <Empty icon="time" title="Opening soon" detail="This programme is not open yet." /> : (
        <Card style={{ gap: 12 }}>
          {['Questions with the reason for every answer', 'Quick quizzes, topics and mixed challenges', 'Go back over the ones you missed'].map(line => (
            <View key={line} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Icon name="checkmark-circle" size={20} color={c.good} /><Text variant="small" style={s.grow}>{line}</Text></View>
          ))}
          {trial.note}
          {a.state === 'trial-available' && <Button label={`Start ${course.trialDays}-day free trial`} busy={trial.busy} onPress={() => void trial.run(async () => { await startTrial(course.id); })} />}
          {course.price !== null && <><Text variant="strong">{`${money(course.price)} for ${course.accessDays} days`}</Text><Mpesa course={course} done={refresh} /></>}
        </Card>
      )}
    </Page>
  );
}

type Tab = 'home' | 'challenges' | 'review' | 'me';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' }, { id: 'challenges', label: 'Challenges', icon: 'trophy' },
  { id: 'review', label: 'Review', icon: 'checkmark-done-circle' }, { id: 'me', label: 'Profile', icon: 'person' },
];
type Data = { courses: Course[]; subs: Subscription[]; status: Awaited<ReturnType<typeof registerLearner>> };
type Open = (course: string, mix?: Mix) => void;

function Waiting({ status, data }: { status: 'pending' | 'declined'; data: { refresh: () => Promise<unknown>; refreshing: boolean } }) {
  const { c } = useTheme();
  const pending = status === 'pending';
  return (
    <Card style={{ gap: 10, alignItems: 'center', paddingVertical: 28 }}>
      <IconBadge name={pending ? 'hourglass' : 'close-circle'} tone={pending ? 'warn' : 'bad'} size={64} />
      <Text variant="heading">{pending ? 'Waiting for approval' : 'Not approved'}</Text>
      <Text variant="small" color={c.soft} style={s.center}>{pending
        ? 'Your account was created. You can start your free trial as soon as it is approved.'
        : 'This account was not approved for NurseIQ. Contact Campus Nexus if you think this is a mistake.'}</Text>
      <Button kind="quiet" icon="refresh" label="Check again" busy={data.refreshing} onPress={() => void data.refresh()} />
    </Card>
  );
}

/** Ways to push yourself, and the badges earned so far. */
function Challenges({ d, points, today, streak, open }: { d: Data; points: number; today: number; streak: number; open: Open }) {
  const { c } = useTheme();
  const playable = d.courses.filter(x => ['paid', 'trial'].includes(access(x, d.subs.find(y => y.courseId === x.id), Date.now()).state));
  const [name, setName] = useState('');
  const course = playable.find(x => x.name === name) ?? playable[0];
  const next = MILESTONES.find(m => m > points);
  return (
    <>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Ring value={Math.min(1, today / DAILY_GOAL)} size={74} color={c.brand} track={c.sunken}><Text variant="strong">{`${today}/${DAILY_GOAL}`}</Text></Ring>
        <View style={s.grow}>
          <Text variant="heading">{today >= DAILY_GOAL ? 'Today’s challenge done' : 'Today’s challenge'}</Text>
          <Text variant="small" color={c.soft}>{streak ? `${streak} ${streak === 1 ? 'day' : 'days'} in a row. Keep it going.` : `Answer ${DAILY_GOAL} new questions to start a streak.`}</Text>
        </View>
      </Card>
      {course ? (
        <>
          {playable.length > 1 && <Select label="Course" options={playable.map(x => x.name)} value={course.name} onChange={setName} />}
          <View style={s.tiles}>
            <Tile icon="flash" tone="warn" title="Quick 10" detail="Ten random questions" onPress={() => open(course.id, 'quick')} />
            <Tile icon="trophy" tone="good" title="Mixed 50" detail="A long mixed round" onPress={() => open(course.id, 'challenge')} />
            <Tile icon="refresh" tone="bad" title="Beat my mistakes" detail="Only the ones you missed" onPress={() => open(course.id, 'mistakes')} />
          </View>
        </>
      ) : <Empty icon="lock-closed" title="No open course" detail="Start a free trial or pay for a course on the Home tab to take its challenges." />}
      <Section title="Badges">
        {!!next && <Text variant="small" color={c.soft}>{`${next - points} points to your next badge.`}</Text>}
        <View style={s.tiles}>{MILESTONES.map(m => (
          <Card key={m} style={[s.tile, { alignItems: 'center', opacity: points >= m ? 1 : 0.5 }]}>
            <IconBadge name={points >= m ? 'ribbon' : 'lock-closed'} tone={points >= m ? 'warn' : 'neutral'} size={48} />
            <Text variant="strong">{`${m} points`}</Text>
          </Card>
        ))}</View>
      </Section>
    </>
  );
}

/** What is done and what is left in each course, with the explanation of every answered question. */
function ReviewCourse({ course, open: openCourse, answers, start }: { course: Course; open: boolean; answers: Answers; start: Open }) {
  const { c } = useTheme();
  const data = useResource(`nurseiq.${course.id}`, () => fetchQuestions(course.id), 'Questions could not be loaded.');
  const [show, setShow] = useState<'wrong' | 'right'>('wrong');
  const [count, setCount] = useState(20);
  const [shown, setShown] = useState('');
  return (
    <Loaded from={data}>{stored => {
      const questions = stored.filter(q => q.published).map(toPractice);
      if (!questions.length) return <Empty icon="bulb" title="Nothing to review" detail={openCourse ? 'Nothing has been published for this course yet.' : 'Your trial or access has ended. Your points are kept; unlock the course to read the questions again.'} />;
      const p = unitProgress(questions, answers);
      const list = questions.filter(q => answers[q.id]?.answered && !!answers[q.id].correct === (show === 'right'));
      return (
        <>
          <Card style={{ gap: 10 }}>
            <View style={s.between}><Text variant="strong">{`${p.done} answered`}</Text><Text variant="strong" color={c.warn}>{`${p.total - p.done} remaining`}</Text></View>
            <Bar value={p.total ? p.done / p.total : 0} />
            {p.done < p.total && <Button icon="play" label="Work on the remaining" onPress={() => start(course.id)} />}
          </Card>
          <Segments<'wrong' | 'right'> value={show} onChange={v => { setShow(v); setCount(20); }}
            options={[{ value: 'wrong', label: `Missed (${p.done - p.correct})` }, { value: 'right', label: `Correct (${p.correct})` }]} />
          {list.slice(0, count).map(q => (
            <Card key={q.id} label={q.text} style={{ gap: 8 }} onPress={() => setShown(shown === q.id ? '' : q.id)}>
              <Text variant="strong">{q.text}</Text>
              {show === 'wrong' && <Text variant="small" color={c.bad}>{`You chose: ${answers[q.id].selectedOption ?? ''}`}</Text>}
              <Text variant="small" color={c.good}>{`Correct answer: ${q.options[q.answer]}`}</Text>
              {shown === q.id ? <Text variant="small">{q.explanation || 'No explanation was added for this question.'}</Text>
                : <Text variant="small" color={c.brand} style={s.bold}>Tap for the explanation</Text>}
            </Card>
          ))}
          {list.length > count && <Button kind="quiet" label="Show more" onPress={() => setCount(count + 20)} />}
          {!list.length && <Empty icon="checkmark-done" title={show === 'wrong' ? 'No missed questions' : 'None yet'} detail="Questions you answer appear here." />}
        </>
      );
    }}</Loaded>
  );
}

function Review({ d, answers, start }: { d: Data; answers: Answers; start: Open }) {
  const joined = d.courses.filter(x => d.subs.some(y => y.courseId === x.id));
  const [name, setName] = useState('');
  const course = joined.find(x => x.name === name) ?? joined[0];
  if (!course) return <Empty icon="checkmark-done" title="Nothing to review yet" detail="Start a course on the Home tab, then come back to see what you have done and what is left." />;
  const state = access(course, d.subs.find(x => x.courseId === course.id), Date.now()).state;
  return (
    <>
      {joined.length > 1 && <Select label="Course" options={joined.map(x => x.name)} value={course.name} onChange={setName} />}
      <ReviewCourse key={course.id} course={course} open={state === 'paid' || state === 'trial'} answers={answers} start={start} />
    </>
  );
}

function LearnerProfile({ name, email, points, done, saved }: { name: string; email: string; points: number; done: number; saved: () => void }) {
  const { signOut } = useAuth();
  const { c } = useTheme();
  const [edited, setEdited] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const details = useAction(saved);
  const security = useAction(() => undefined);
  const value = edited ?? name;
  return (
    <>
      <Hero eyebrow="NurseIQ learner" title={name || 'Your profile'} detail={email}>
        <View style={{ flexDirection: 'row', gap: 8 }}><Chip label={`${points} points`} /><Chip label={`${done} answered`} /></View>
      </Hero>
      <Section title="My details">
        <Card style={{ gap: 12 }}>
          <Field label="Full name" value={value} onChangeText={setEdited} autoComplete="name" />
          <View><Text variant="small" color={c.soft}>Email</Text><Text variant="strong" selectable>{email}</Text></View>
          {details.note}
          <Button label="Save my name" busy={details.busy} disabled={value.trim().length < 3 || value.trim() === name}
            onPress={() => void details.run(async () => { await updateLearnerName(value.trim()); setEdited(null); return 'Saved'; })} />
        </Card>
      </Section>
      <Section title="Password">
        <Card style={{ gap: 12 }}>
          <Field label="New password (8 or more characters)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          <Field label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" />
          {!!again && again !== password && <Text variant="small" color={c.bad}>The two passwords are different.</Text>}
          {security.note}
          <Button kind="quiet" icon="key" label="Change password" busy={security.busy} disabled={password.length < 8 || password !== again}
            onPress={() => void security.run(async () => {
              const { error } = await supabase.auth.updateUser({ password });
              if (error) throw new UserError(error.message);
              setPassword(''); setAgain('');
              return 'Password changed';
            })} />
        </Card>
      </Section>
      <Section title="Appearance"><Card><AppearanceControls /></Card></Section>
      <Card style={s.list}>
        <GuideRow />
        <Row last icon="globe" title="Open Campus Nexus on the web" onPress={() => void openLink(WEBSITE)} />
      </Card>
      <Button kind="danger" icon="log-out" label="Sign out" onPress={() => void signOut()} />
    </>
  );
}

export function LearnerHome() {
  const { state } = useAuth();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const userId = state.status === 'learner' ? state.userId : '';
  const email = state.status === 'learner' ? state.email : '';
  const data = useResource<Data>(`${userId}.nurseiq`, async () => {
    const [courses, subs, status] = await Promise.all([fetchCourses(), fetchSubscriptions(userId), registerLearner()]);
    return { courses, subs, status };
  }, 'NurseIQ could not be loaded.');
  const [tab, setTab] = useState<Tab>('home');
  const [open, setOpen] = useState<{ id: string; mix?: Mix } | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const store = useMemo(() => serverPracticeStore(userId), [userId]);
  const courseIds = data.data?.courses.map(x => x.id).join(',') ?? '';
  useEffect(() => {
    if (open || !courseIds) return;
    void movePhoneAnswers(userId, courseIds.split(',')).catch(() => undefined)
      .then(() => store.load()).then(setAnswers).catch(() => undefined);
  }, [open, courseIds, userId, store]);
  useBack(!open && tab !== 'home' ? () => setTab('home') : null);
  // The name the learner registered with; a college student's account has it on their record.
  const who = useResource(`${userId}.nurseiq.name`, async () => {
    const { data: auth } = await supabase.auth.getUser();
    const given = String(auth.user?.user_metadata?.full_name ?? '').trim();
    if (given) return given;
    const { data: record } = await supabase.from('consolidated_user_profiles_table').select('full_name').eq('user_id', userId).maybeSingle();
    return String(record?.full_name ?? '').trim();
  }, 'Your name could not be loaded.');
  const name = who.data ?? '';
  const answered = Object.values(answers).filter(a => a?.answered);
  const correct = answered.filter(a => a.correct).length;
  const points = earned(answers);
  const goal = progressToday(answered.filter(a => a.timestamp).map(a => dateKey(Date.parse(a.timestamp!))), dateKey(Date.now()));
  const start: Open = (id, mix) => setOpen({ id, mix });
  const chosen = data.data?.courses.find(x => x.id === open?.id);

  if (chosen) return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <CourseHome userId={userId} course={chosen} sub={data.data!.subs.find(x => x.courseId === chosen.id)} start={open!.mix} onBack={() => setOpen(null)} refresh={data.refresh} />
    </SafeAreaView>
  );
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Page key={tab} refresh={data}>
        {tab === 'me' ? <LearnerProfile name={name} email={email} points={points} done={answered.length} saved={() => void who.refresh()} /> : (
          <Loaded from={data}>{d => d.status === 'pending' || d.status === 'declined' ? <Waiting status={d.status} data={data} />
            : tab === 'challenges' ? <Challenges d={d} points={points} today={goal.today} streak={goal.streak} open={start} />
            : tab === 'review' ? <Review d={d} answers={answers} start={start} />
            : (
              <>
                <Feature look={lookOf('iq')}>
                  <Text variant="small" color={faded}>NurseIQ</Text>
                  <Text variant="title" color={white}>{name ? `Hello, ${name}` : 'Hello'}</Text>
                  <Text variant="small" color={faded}>A few questions every day adds up. Pick your exam.</Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <Chip label={`${points} points`} /><Chip label={`${answered.length} answered`} /><Chip label={`${percent(correct, answered.length)}% correct`} />
                  </View>
                </Feature>
                <Card label="Today’s challenge" onPress={() => setTab('challenges')} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <Ring value={Math.min(1, goal.today / DAILY_GOAL)} size={64} color={c.brand} track={c.sunken}><Text variant="strong">{goal.today}</Text></Ring>
                  <View style={s.grow}>
                    <Text variant="strong">{goal.today >= DAILY_GOAL ? 'Today’s goal reached' : `Today’s goal: ${DAILY_GOAL} new questions`}</Text>
                    <Text variant="small" color={c.soft}>{goal.streak ? `${goal.streak} ${goal.streak === 1 ? 'day' : 'days'} in a row. Keep it going.` : 'Meet it every day to build a streak.'}</Text>
                  </View>
                </Card>
                {d.courses.map((course, i) => {
                  const a = access(course, d.subs.find(x => x.courseId === course.id), Date.now());
                  const look = lookOf(course.id);
                  return (
                    <Enter key={course.id} order={i + 1}>
                      <Feature look={look} label={course.name} onPress={() => start(course.id)}>
                        <View style={s.between}><Glass icon={look.icon} /><Chip label={STATE[a.state]} /></View>
                        <Text variant="heading" color={white}>{course.name}</Text>
                        <View style={s.between}><Text variant="small" color={faded} style={s.grow}>{look.tag || course.description}</Text><Icon name="arrow-forward-circle" size={30} color={white} /></View>
                      </Feature>
                    </Enter>
                  );
                })}
              </>
            )}</Loaded>
        )}
      </Page>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: insets.bottom, paddingTop: 6 }}>
        {TABS.map(x => {
          const on = x.id === tab;
          return (
            <Pressable key={x.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(x.id)} style={{ flex: 1, alignItems: 'center', gap: 2, minHeight: 50 }}>
              <Icon name={(on ? x.icon : `${x.icon}-outline`) as IconName} size={24} color={on ? c.brand : c.faint} />
              <Text variant="small" color={on ? c.brand : c.faint} style={s.bold}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
