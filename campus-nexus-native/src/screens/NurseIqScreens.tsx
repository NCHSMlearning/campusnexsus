import React, { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { access, Access, Course, Subscription, toPractice } from '../data/nurseiq';
import { fetchCourses, fetchQuestions, fetchSubscriptions, payCourse, registerLearner, startTrial } from '../data/nurseiqApi';
import { earned, unitProgress } from '../data/practice';
import { phonePracticeStore } from '../data/practiceStore';
import { dateKey, money, shortDate } from '../data/rules';
import { useBack } from '../lib/useBack';
import { useResource } from '../lib/useResource';
import { supabase } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DAILY_GOAL, track } from '../data/goal';
import { openLink, WEBSITE } from '../ui/links';
import { Chip, faded, Feature, Glass, lookOf, white } from '../ui/art';
import { Button, Card, Empty, Field, Icon, IconBadge, Loaded, Page, Ring, s, Text, Tile } from '../ui/kit';
import { Enter } from '../ui/motion';
import { useTheme } from '../ui/theme';
import { Mix, Practice } from './Quiz';
import { useAction } from './NurseIqManager';

const day = (ms: number) => shortDate(dateKey(ms));
const STATE: Record<Access['state'], string> = { closed: 'Coming soon', 'trial-available': 'Free trial', trial: 'On trial', paid: 'Active', expired: 'Ended', locked: 'Unlock' };
const percent = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Mpesa({ course, done }: { course: Course; done: () => Promise<unknown> }) {
  const [phone, setPhone] = useState('');
  const action = useAction(done);
  return (
    <View style={{ gap: 10 }}>
      <Field label="M-Pesa number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0712345678" />
      {action.note}
      <Button icon="phone-portrait" label={action.busy ? 'Check your phone and enter your PIN' : `Pay ${money(course.price!)} with M-Pesa`} busy={action.busy}
        disabled={phone.replace(/\D/g, '').length < 9}
        onPress={() => void action.run(async () => {
          const result = await payCourse(course.id, phone);
          // The page changes once paid, so say it in a pop-up.
          if (result === 'paid') Alert.alert('Payment received', `${course.name} is open.`);
          else return 'Not confirmed yet. Pull down to refresh in a minute.';
        })} />
    </View>
  );
}

type View_ = { kind: 'home' } | { kind: 'topics' } | { kind: Mix };

/** One programme's own dashboard: progress, ways to practise and, until unlocked, how to get in. */
function CourseHome({ userId, course, sub, onBack, refresh }: {
  userId: string; course: Course; sub?: Subscription; onBack: () => void; refresh: () => Promise<unknown>;
}) {
  const { c } = useTheme();
  const look = lookOf(course.id);
  const a = access(course, sub, Date.now());
  const inside = a.state === 'paid' || a.state === 'trial';
  const data = useResource(`nurseiq.${course.id}`, () => fetchQuestions(course.id), 'Questions could not be loaded.');
  const store = useMemo(() => phonePracticeStore(`${userId}.${course.id}`), [userId, course.id]);
  const [view, setView] = useState<View_>({ kind: 'home' });
  const [answers, setAnswers] = useState<Awaited<ReturnType<typeof store.load>>>({});
  useEffect(() => { if (view.kind === 'home') void store.load().then(setAnswers).catch(() => undefined); }, [store, view.kind]);
  const trial = useAction(refresh);
  const published = useMemo(() => data.data?.filter(q => q.published).map(toPractice) ?? [], [data.data]);
  const home = () => setView({ kind: 'home' });
  useBack(view.kind === 'home' ? onBack : home);

  if (inside && view.kind !== 'home') return (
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
              <Text variant="small" color={c.soft}>{p.done ? `${percent(p.correct, p.done)}% correct · ${earned(answers)} points` : 'Start with a quick quiz.'}</Text>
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

export function LearnerHome() {
  const { state, signOut } = useAuth();
  const { c } = useTheme();
  const userId = state.status === 'learner' ? state.userId : '';
  const email = state.status === 'learner' ? state.email : '';
  const data = useResource(`${userId}.nurseiq`, async () => {
    const [courses, subs, status] = await Promise.all([fetchCourses(), fetchSubscriptions(userId), registerLearner()]);
    return { courses, subs, status };
  }, 'NurseIQ could not be loaded.');
  const [open, setOpen] = useState('');
  const [totals, setTotals] = useState({ points: 0, done: 0, correct: 0 });
  const [goal, setGoal] = useState({ today: 0, streak: 0 });
  useEffect(() => {
    if (open || !data.data) return;
    void Promise.all(data.data.courses.map(x => phonePracticeStore(`${userId}.${x.id}`).load())).then(all => {
      const answered = all.flatMap(x => Object.values(x)).filter(x => x?.answered);
      setTotals({ points: all.reduce((n, x) => n + earned(x), 0), done: answered.length, correct: answered.filter(x => x.correct).length });
      const key = `nurseiq.goal.${userId}`;
      void AsyncStorage.getItem(key).then(saved => {
        const next = track(saved ? JSON.parse(saved) : null, dateKey(Date.now()), answered.length);
        setGoal({ today: next.today, streak: next.streak });
        return AsyncStorage.setItem(key, JSON.stringify(next.goal));
      }).catch(() => undefined);
    }).catch(() => undefined);
  }, [open, data.data, userId]);
  const chosen = data.data?.courses.find(x => x.id === open);
  // The name the learner registered with; a college student's account has it on their record.
  const who = useResource(`${userId}.nurseiq.name`, async () => {
    const { data: auth } = await supabase.auth.getUser();
    const given = String(auth.user?.user_metadata?.full_name ?? '').trim();
    if (given) return given;
    const { data: record } = await supabase.from('consolidated_user_profiles_table').select('full_name').eq('user_id', userId).maybeSingle();
    return String(record?.full_name ?? '').trim();
  }, 'Your name could not be loaded.');
  const name = who.data ?? '';
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      {chosen ? <CourseHome userId={userId} course={chosen} sub={data.data!.subs.find(x => x.courseId === chosen.id)} onBack={() => setOpen('')} refresh={data.refresh} /> : (
        <Page refresh={data}>
          <Feature look={lookOf('iq')}>
            <Text variant="small" color={faded}>NurseIQ</Text>
            <Text variant="title" color={white}>{name ? `Hello, ${name}` : 'Hello'}</Text>
            <Text variant="small" color={faded}>A few questions every day adds up. Pick your exam.</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Chip label={`${totals.points} points`} /><Chip label={`${totals.done} answered`} /><Chip label={`${percent(totals.correct, totals.done)}% correct`} />
            </View>
          </Feature>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Ring value={Math.min(1, goal.today / DAILY_GOAL)} size={64} color={c.brand} track={c.sunken}><Text variant="strong">{goal.today}</Text></Ring>
            <View style={s.grow}>
              <Text variant="strong">{goal.today >= DAILY_GOAL ? 'Today’s goal reached' : `Today’s goal: ${DAILY_GOAL} new questions`}</Text>
              <Text variant="small" color={c.soft}>{goal.streak ? `${goal.streak} ${goal.streak === 1 ? 'day' : 'days'} in a row. Keep it going.` : 'Meet it every day to build a streak.'}</Text>
            </View>
          </Card>
          <Loaded from={data}>{d => d.status === 'pending' || d.status === 'declined' ? (
            <Card style={{ gap: 10, alignItems: 'center', paddingVertical: 28 }}>
              <IconBadge name={d.status === 'pending' ? 'hourglass' : 'close-circle'} tone={d.status === 'pending' ? 'warn' : 'bad'} size={64} />
              <Text variant="heading">{d.status === 'pending' ? 'Waiting for approval' : 'Not approved'}</Text>
              <Text variant="small" color={c.soft} style={s.center}>{d.status === 'pending'
                ? 'Your account was created. You can start your free trial as soon as it is approved.'
                : 'This account was not approved for NurseIQ. Contact Campus Nexus if you think this is a mistake.'}</Text>
              <Button kind="quiet" icon="refresh" label="Check again" busy={data.refreshing} onPress={() => void data.refresh()} />
            </Card>
          ) : <>{d.courses.map((course, i) => {
            const a = access(course, d.subs.find(x => x.courseId === course.id), Date.now());
            const look = lookOf(course.id);
            return (
              <Enter key={course.id} order={i + 1}>
                <Feature look={look} label={course.name} onPress={() => setOpen(course.id)}>
                  <View style={s.between}><Glass icon={look.icon} /><Chip label={STATE[a.state]} /></View>
                  <Text variant="heading" color={white}>{course.name}</Text>
                  <View style={s.between}><Text variant="small" color={faded} style={s.grow}>{look.tag || course.description}</Text><Icon name="arrow-forward-circle" size={30} color={white} /></View>
                </Feature>
              </Enter>
            );
          })}</>}</Loaded>
          <Button kind="quiet" icon="globe-outline" label="Open Campus Nexus on the web" onPress={() => void openLink(WEBSITE)} />
          <Button kind="quiet" icon="log-out" label="Sign out" onPress={() => void signOut()} />
        </Page>
      )}
    </SafeAreaView>
  );
}
