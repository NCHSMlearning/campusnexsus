import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { useAccount } from '../auth/AuthContext';
import { fetchExams } from '../data/api';
import { clock, shortDate } from '../data/rules';
import { useNow } from '../lib/useNow';
import { useResource } from '../lib/useResource';
import { Bar, Button, Card, Empty, Hero, Loaded, Notice, Page, Row, s, Text } from '../ui/kit';
import { openLink } from '../ui/links';
import { useTheme } from '../ui/theme';

const EXAM_PAGE = 'https://campusnexus.co.ke/examlogin.html';
export const countdown = (ms: number) => {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  return { days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60 };
};

export default function ExamScreen() {
  const { id } = useRoute().params as { id: string };
  const { profile } = useAccount();
  const { c } = useTheme();
  const now = useNow();
  const data = useResource(`${profile.user_id}.exams`, () => fetchExams(profile), 'This exam could not be loaded.');
  const [note, setNote] = useState('');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{list => {
        const e = list.find(x => x.id === id);
        if (!e) return <Empty icon="document-text" title="Not available" detail="This exam has been removed or changed." />;
        const left = e.start !== null && e.start > now ? countdown(e.start - now) : null;
        const remind = async () => {
          try {
            const { granted } = await Notifications.requestPermissionsAsync();
            if (!granted) { setNote('Allow notifications for Campus Nexus in your phone settings first.'); return; }
            const at = Math.max(Date.now() + 5000, (e.start as number) - 60 * 60 * 1000);
            await Notifications.scheduleNotificationAsync({
              identifier: `exam-${e.id}`, content: { title: e.title, body: `Starts at ${clock(e.start as number)}`, data: { screen: 'Results' } },
              trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
            });
            setNote('You will be reminded one hour before.');
          } catch { setNote('The reminder could not be set.'); }
        };
        const facts = ([
          ['calendar', 'Date', e.date && shortDate(e.date)], ['time', 'Starts', e.start !== null && clock(e.start)],
          ['hourglass', 'Duration', e.minutes && `${e.minutes} minutes`], ['book', 'Unit', e.unit],
          ['location', 'Venue', e.venue], ['ribbon', 'Marked out of', e.outOf],
        ] as const).filter(([, , v]) => !!v);
        return (
          <>
            <Hero eyebrow={e.type.replace(/_/g, ' ')} title={e.title}
              detail={e.state === 'live' ? 'Open now' : e.state === 'past' ? 'This exam is over' : e.state === 'unscheduled' ? 'Date to be announced' : 'Upcoming'}>
              {left && <View style={x.count}>{([['days', left.days], ['hours', left.hours], ['min', left.minutes]] as const).map(([label, v]) => (
                <View key={label} style={x.box}><Text variant="display" color={c.onHero}>{v}</Text><Text variant="small" color={c.onHeroSoft}>{label}</Text></View>
              ))}</View>}
            </Hero>
            <Card style={s.list}>{facts.map(([icon, label, value], i) => (
              <Row key={label} last={i === facts.length - 1} icon={icon} title={String(value)} detail={label} />
            ))}</Card>
            {e.percentage !== null && <Card style={{ gap: 8 }}><Text variant="small" color={c.soft}>Your result</Text><Text variant="display">{`${e.percentage}%`}</Text><Bar value={e.percentage / 100} /></Card>}
            {e.result === 'pending' && <Notice tone="warn" icon="time">Your answers are in. The result has not been released yet.</Notice>}
            {!!e.instructions && <Card style={{ gap: 6 }}><Text variant="strong">Instructions</Text><Text>{e.instructions}</Text></Card>}
            {(e.state === 'live' || e.state === 'upcoming') && (
              <>
                <Button icon="open" label={e.state === 'live' ? 'Go to exam sign-in' : 'Open the exam page'} kind={e.state === 'live' ? 'primary' : 'quiet'} onPress={() => void openLink(EXAM_PAGE)} />
                {e.state === 'upcoming' && e.start !== null && <Button icon="alarm" label="Remind me" onPress={() => void remind()} />}
              </>
            )}
            {!!note && <Notice tone="neutral" icon="notifications">{note}</Notice>}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
const x = StyleSheet.create({
  count: { flexDirection: 'row', gap: 10, marginTop: 8 },
  box: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 16, backgroundColor: '#FFFFFF1F' },
});
