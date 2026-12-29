import React, { useMemo, useState } from 'react';
import { useBack } from '../lib/useBack';
import { Alert, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { access, Access, Course, toPractice } from '../data/nurseiq';
import { fetchCourses, fetchQuestions, fetchSubscriptions, payCourse, registerLearner, startTrial } from '../data/nurseiqApi';
import { dateKey, money, shortDate } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Button, Card, Empty, Field, Hero, IconBadge, Loaded, Notice, Page, Pill, s, Text, Tone } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { Practice } from './Quiz';
import { useAction } from './NurseIqManager';
import { phonePracticeStore } from '../data/practiceStore';

const explain = (e: unknown) => e instanceof UserError ? e.message : describeError(e, 'That did not work. Please try again.');
const day = (ms: number) => shortDate(dateKey(ms));
const STATE: Record<Access['state'], { tone: Tone; label: string }> = {
  closed: { tone: 'neutral', label: 'Not open yet' }, 'trial-available': { tone: 'brand', label: 'Free trial' }, trial: { tone: 'warn', label: 'On trial' },
  paid: { tone: 'good', label: 'Active' }, expired: { tone: 'bad', label: 'Ended' }, locked: { tone: 'neutral', label: 'Paid' },
};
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
          // The card changes once paid, so say it in a pop-up.
          if (result === 'paid') Alert.alert('Payment received', `${course.name} is open.`);
          else return 'Not confirmed yet. Pull down to refresh in a minute.';
        })} />
    </View>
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
  const [open, setOpen] = useState<Course | null>(null);
  const action = useAction(data.refresh);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      {open ? <CoursePractice course={open} onBack={() => setOpen(null)} /> : (
        <Page refresh={data}>
          <Hero eyebrow="NurseIQ" title="Revise. Practise. Pass." detail={email} />
          {action.note}
          <Loaded from={data}>{d => d.status === 'pending' || d.status === 'declined' ? (
            <Card style={{ gap: 10, alignItems: 'center', paddingVertical: 28 }}>
              <IconBadge name={d.status === 'pending' ? 'hourglass' : 'close-circle'} tone={d.status === 'pending' ? 'warn' : 'bad'} size={64} />
              <Text variant="heading">{d.status === 'pending' ? 'Waiting for approval' : 'Not approved'}</Text>
              <Text variant="small" color={c.soft} style={s.center}>{d.status === 'pending'
                ? 'Your account was created. You can start your free trial as soon as it is approved.'
                : 'This account was not approved for NurseIQ. Contact Campus Nexus if you think this is a mistake.'}</Text>
              <Button kind="quiet" icon="refresh" label="Check again" busy={data.refreshing} onPress={() => void data.refresh()} />
            </Card>
          ) : d.courses.map(course => {
            const a = access(course, d.subs.find(x => x.courseId === course.id), Date.now());
            return (
              <Card key={course.id} style={{ gap: 10 }}>
                <View style={s.between}><Text variant="heading" style={s.grow}>{course.name}</Text><Pill {...STATE[a.state]} /></View>
                <Text variant="small" color={c.soft}>{course.description}</Text>
                {a.until !== null && <Text variant="small" color={c.soft}>{`${a.state === 'trial' ? 'Trial' : 'Access'} until ${day(a.until)}`}</Text>}
                {a.state !== 'closed' && a.state !== 'paid' && course.price !== null && (
                  <Text variant="strong">{`${money(course.price)} for ${course.accessDays} days`}</Text>
                )}
                {a.state !== 'paid' && a.state !== 'closed' && course.price !== null && <Mpesa course={course} done={data.refresh} />}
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

