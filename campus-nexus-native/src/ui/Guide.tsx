/** How to get around the app: shown once on a new phone, and again from Profile. */
import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBack } from '../lib/useBack';
import { Button, IconBadge, IconName, Row, s, Text } from './kit';
import { useTheme } from './theme';

const SEEN = 'cn.guide.seen';
const STEPS: { icon: IconName; title: string; lines: string[] }[] = [
  { icon: 'hand-left', title: 'Welcome to Campus Nexus', lines: ['A short tour of how to find your way around.', 'It takes less than a minute, and you can open it again from Profile.'] },
  { icon: 'apps', title: 'Choose where to go', lines: ['School LMS: students and staff of a college.', 'NurseIQ: practise for NCLEX, FQE and NCK with your own account.', 'Exams: opens the online examination sign-in.'] },
  { icon: 'log-in', title: 'Sign in to your college', lines: ['Enter the 3-digit institution code your college gave you.', 'Then use the same email or username and password as on the website.', 'No NurseIQ account yet? Choose NurseIQ, then New account.'] },
  { icon: 'navigate', title: 'Use the bar at the bottom', lines: ['Home: today at a glance and shortcuts.', 'Timetable: your classes.', 'Learn: units, assignments and resources.', 'Results: released marks.', 'Me: your profile, app lock and notifications.'] },
  { icon: 'document-attach', title: 'Assignments and resources', lines: ['Learn, then Assignments: answer or attach a PDF or Word file and send it.', 'When it is marked, open it to see your mark and your lecturer’s comments.', 'Under Resources, open notes and play the podcast where there is one.'] },
  { icon: 'phone-portrait', title: 'Pay with M-Pesa', lines: ['Open Fees, then Pay fees.', 'Enter your number and amount, then your M-Pesa PIN on the prompt.', 'Wait for the tick. Do not pay twice.'] },
  { icon: 'bulb', title: 'NurseIQ', lines: ['Home: pick a course.', 'Challenges: daily goal, quick rounds and badges.', 'Review: what is done, what is left, and explanations.', 'Profile: your details and password.'] },
];

export function Guide({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { c } = useTheme();
  const [at, setAt] = useState(0);
  useEffect(() => { if (visible) setAt(0); }, [visible]);
  useBack(visible && at > 0 ? () => setAt(at - 1) : null);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (at ? setAt(at - 1) : onClose())}>
      <SafeAreaView style={[g.page, { backgroundColor: c.bg }]}>
        <ScrollView contentContainerStyle={g.body}>
          <IconBadge name={step.icon} size={96} />
          <Text variant="title" style={s.center} accessibilityRole="header">{step.title}</Text>
          <View style={g.lines}>{step.lines.map(line => (
            <View key={line} style={g.line}>
              <View style={[g.dot, { backgroundColor: c.brand }]} />
              <Text style={s.grow}>{line}</Text>
            </View>
          ))}</View>
        </ScrollView>
        <View style={g.foot}>
          <View style={g.dots}>{STEPS.map((x, i) => <View key={x.title} style={[g.pip, { backgroundColor: i === at ? c.brand : c.line, width: i === at ? 22 : 8 }]} />)}</View>
          <Button label={last ? 'Start using the app' : 'Next'} onPress={() => (last ? onClose() : setAt(at + 1))} />
          {!last && <Button kind="quiet" label="Skip the tour" onPress={onClose} />}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** Opens by itself the first time the app is used on a phone. */
export function FirstRunGuide() {
  const [show, setShow] = useState(false);
  useEffect(() => { void AsyncStorage.getItem(SEEN).then(seen => setShow(!seen)).catch(() => undefined); }, []);
  return <Guide visible={show} onClose={() => { setShow(false); void AsyncStorage.setItem(SEEN, 'yes').catch(() => undefined); }} />;
}

export function GuideRow() {
  const [show, setShow] = useState(false);
  return (
    <>
      <Row icon="map" title="How to use the app" detail="A short tour" onPress={() => setShow(true)} />
      <Guide visible={show} onClose={() => setShow(false)} />
    </>
  );
}

const g = StyleSheet.create({
  page: { flex: 1 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 28 },
  lines: { gap: 14, alignSelf: 'stretch', maxWidth: 440 },
  line: { flexDirection: 'row', gap: 12 },
  pip: { height: 8, borderRadius: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  foot: { padding: 20, gap: 10, width: '100%', maxWidth: 480, alignSelf: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 4 },
});
