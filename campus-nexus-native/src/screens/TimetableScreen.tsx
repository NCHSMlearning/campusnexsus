import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAccount } from '../auth/AuthContext';
import { fetchTeachingTimetable, fetchTimetable } from '../data/api';
import { addDays, ClassSession, clock, dateKey, dayParts, duration, relativeDay } from '../data/rules';
import { useNow } from '../lib/useNow';
import { useResource } from '../lib/useResource';
import { Button, Card, Empty, Icon, Loaded, Page, Pill, s, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';

const PAST = 7;
const AHEAD = 60;
const DAY_WIDTH = 56;

export default function TimetableScreen() {
  const { profile } = useAccount();
  const student = profile.role === 'student';
  const classes = useResource(`${profile.user_id}.timetable`,
    () => (student ? fetchTimetable(profile) : fetchTeachingTimetable(profile)), 'Your timetable could not be loaded.');
  return (
    <Page refresh={classes}>
      <Loaded from={classes}>{sessions => <Agenda sessions={sessions} student={student} />}</Loaded>
    </Page>
  );
}

function Agenda({ sessions, student }: { sessions: ClassSession[]; student: boolean }) {
  const { c } = useTheme();
  const now = useNow();
  const today = dateKey(now);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? today;
  const strip = useRef<ScrollView>(null);
  const days = useMemo(() => Array.from({ length: PAST + AHEAD + 1 }, (_, i) => addDays(today, i - PAST)), [today]);
  const busy = useMemo(() => new Set(sessions.map(x => x.date)), [sessions]);
  const list = sessions.filter(x => x.date === selected);
  const upcoming = sessions.find(x => x.date > selected);
  const heading = dayParts(selected);
  const scrollTo = (key: string, animated = true) =>
    strip.current?.scrollTo({ x: Math.max(0, (days.indexOf(key) - 1) * DAY_WIDTH), animated });
  return (
    <>
      <View style={s.between}>
        <Text variant="title" accessibilityRole="header">{heading.month} {heading.year}</Text>
        {selected !== today && <Pressable accessibilityRole="button" hitSlop={12} onPress={() => { setPicked(null); scrollTo(today); }}>
          <Text variant="strong" color={c.brand}>Today</Text></Pressable>}
      </View>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={t.strip} contentContainerStyle={t.stripContent}
        onLayout={() => scrollTo(selected, false)}>
        {days.map(key => {
          const p = dayParts(key);
          const on = key === selected;
          return (
            <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${p.weekday} ${p.day} ${p.month}${busy.has(key) ? ', has classes' : ''}`}
              onPress={() => { void Haptics.selectionAsync().catch(() => undefined); setPicked(key); }}
              style={[t.day, on ? { backgroundColor: c.brand } : key === today && { backgroundColor: c.brandSoft }]}>
              <Text variant="small" color={on ? c.onBrand : c.soft}>{p.weekday.slice(0, 3)}</Text>
              <Text variant="heading" color={on ? c.onBrand : c.text}>{p.day}</Text>
              <View style={[t.dot, busy.has(key) && { backgroundColor: on ? c.onBrand : c.gold }]} />
            </Pressable>
          );
        })}
      </ScrollView>
      <Text variant="heading">{relativeDay(selected, now)}</Text>
      {list.map(x => <SessionCard key={x.id} session={x} now={now} student={student} />)}
      {!list.length && <Empty icon="calendar-clear" title="No classes"
        detail={upcoming ? `Your next class is ${upcoming.title}, ${relativeDay(upcoming.date, now)}.` : 'Nothing is scheduled after this day yet.'} />}
      {!list.length && upcoming && <Button kind="quiet" icon="arrow-forward" label={`Go to ${relativeDay(upcoming.date, now)}`}
        onPress={() => { setPicked(upcoming.date); scrollTo(upcoming.date); }} />}
    </>
  );
}

function SessionCard({ session: x, now, student }: { session: ClassSession; now: number; student: boolean }) {
  const { c } = useTheme();
  const live = x.start <= now && x.end > now;
  const over = x.end <= now;
  return (
    <Card style={[t.session, live && { borderColor: c.brand, borderWidth: 1.5 }]}>
      <View style={t.time}>
        <Text variant="heading" color={over ? c.faint : c.text}>{clock(x.start)}</Text>
        <Text variant="small" color={c.faint}>{clock(x.end)}</Text>
      </View>
      <View style={[t.rule, { backgroundColor: over ? c.line : live ? c.gold : c.brand }]} />
      <View style={[s.grow, { gap: 5 }]}>
        <Text variant="strong" color={over ? c.soft : c.text}>{x.title}</Text>
        <View style={s.inline}><Icon name="location-outline" size={15} color={c.faint} /><Text variant="small" color={c.soft} style={s.grow}>{x.venue}</Text></View>
        <View style={s.inline}><Icon name={student ? 'person-outline' : 'people-outline'} size={15} color={c.faint} />
          <Text variant="small" color={c.soft} style={s.grow}>{student ? x.lecturer : x.group || 'All groups'}</Text></View>
        <View style={s.inline}><Pill label={x.type} />{live && <Pill tone="warn" label={`${duration(x.end - now)} left`} />}{over && <Pill label="Finished" />}</View>
      </View>
    </Card>
  );
}

const t = StyleSheet.create({
  strip: { marginHorizontal: -18, flexGrow: 0 },
  stripContent: { paddingHorizontal: 18 },
  day: { width: DAY_WIDTH - 6, marginRight: 6, paddingVertical: 9, borderRadius: 16, alignItems: 'center', gap: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  session: { flexDirection: 'row', gap: 13 },
  time: { width: 52 },
  rule: { width: 4, borderRadius: 2 },
});
