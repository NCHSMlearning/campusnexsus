import React, { useMemo, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import {
  Count, fetchAccounts, fetchDepartment, fetchInstitutionCounts, fetchOfficePayments, fetchTeachingCounts, fetchTeachingTimetable,
} from '../data/api';
import { financeTotals } from '../data/fees';
import { addDays, clock, dateKey, isTeaching, money, norm, seesFinance, shortDate } from '../data/rules';
import { useNow } from '../lib/useNow';
import { Resource, useResource } from '../lib/useResource';
import { Card, Empty, Field, IconName, Loaded, Page, Pill, Ring, Row, s, Section, Text, Tile } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { useTheme } from '../ui/theme';
import { UpdateCard } from '../ui/UpdateCard';
import { Greeting, Metrics, Metric, NextClass } from './HomeScreen';

const shown = (value: number | null) => value === null ? '–' : value.toLocaleString('en-KE');
const ICONS: Record<string, IconName> = {
  'Active students': 'people', Lecturers: 'school', 'Accounts to approve': 'person-add', 'Marks to approve': 'ribbon', 'Work to mark': 'create',
  'Unit registrations': 'library', 'Session reports': 'calendar', 'Research reviews': 'flask', Applications: 'document-text', 'Units allocated': 'book',
};
const Counts = ({ list, onPress }: { list: Count[]; onPress: () => void }) => (
  <Metrics>{list.map(x => <Metric key={x.label} icon={ICONS[x.label] ?? 'stats-chart'} tone={/approve|mark$|registrations|reports|reviews|Applications/.test(x.label) && x.value ? 'warn' : 'brand'}
    label={x.label} value={shown(x.value)} onPress={onPress} />)}</Metrics>
);
type Refreshes = (name: string, r: Resource<any>) => void;
/** Each part loads by itself; the page collects them so one pull refreshes everything. */
function usePart<T>(name: string, load: () => Promise<T>, failure: string, add: Refreshes) {
  const { profile } = useAccount();
  const part = useResource(`${profile.user_id}.${name}`, load, failure);
  add(name, part);
  return part;
}

function Teaching({ add }: { add: Refreshes }) {
  const { profile } = useAccount();
  const nav = useNavigation<any>();
  const now = useNow();
  const classes = usePart('timetable', () => fetchTeachingTimetable(profile), 'Your timetable could not be loaded.', add);
  const counts = usePart('teachingcounts', () => fetchTeachingCounts(profile), 'Your tasks could not be loaded.', add);
  return (
    <Loaded from={classes} rows={2}>{list => {
      const day = dateKey(now);
      const today = list.filter(x => x.date === day);
      const week = list.filter(x => x.date >= day && x.date < addDays(day, 7)).length;
      return (
        <>
          <NextClass sessions={list} onPress={() => nav.navigate('Timetable')} />
          <Metrics>
            <Metric icon="calendar" tone="brand" label="Classes, next 7 days" value={String(week)} onPress={() => nav.navigate('Timetable')} />
            <Metric icon="create" tone={counts.data?.[0].value ? 'warn' : 'good'} label="Work to mark" value={shown(counts.data?.[0].value ?? null)} onPress={() => nav.navigate('Marking')} />
          </Metrics>
          <View style={s.tiles}>
            <Tile icon="people" title="My students" detail="Contacts by programme" onPress={() => nav.navigate('MyStudents')} />
            <Tile icon="calendar" tone="good" title="Classes" detail="Schedule and take attendance" onPress={() => nav.navigate('Classes')} />
            <Tile icon="create" tone="warn" title="Marking" detail="Grade submitted work" onPress={() => nav.navigate('Marking')} />
            <Tile icon="pencil" tone="warn" title="Marks entry" detail="CATs and exam scores" onPress={() => nav.navigate('MarksEntry')} />
            <Tile icon="clipboard" title="Exams and CATs" detail="Create, set questions, mark" onPress={() => nav.navigate('Exams')} />
            <Tile icon="document-text" title="Assignments" detail="Set and publish work" onPress={() => nav.navigate('Assign')} />
            <Tile icon="cloud-upload" tone="good" title="Resources" detail="Share notes and files" onPress={() => nav.navigate('Upload')} />
            <Tile icon="globe" tone="neutral" title="Web portal" detail="Reports and more" onPress={() => void openLink(portalUrl(profile.role))} />
          </View>
          {today.length > 0 && <Section title="Today"><Card style={s.list}>{today.map((x, i) => (
            <Row key={x.id} last={i === today.length - 1} title={x.title} detail={[x.group, x.venue].filter(Boolean).join(' · ')} right={<Text variant="strong">{clock(x.start)}</Text>} />
          ))}</Card></Section>}
        </>
      );
    }}</Loaded>
  );
}

function Department({ add }: { add: Refreshes }) {
  const { profile } = useAccount();
  const part = usePart('department', fetchDepartment, 'Your department could not be loaded.', add);
  return <Section title="Your department"><Loaded from={part}>{list => <Counts list={list} onPress={() => void openLink(portalUrl(profile.role))} />}</Loaded></Section>;
}

function InstitutionPart({ add }: { add: Refreshes }) {
  const { profile } = useAccount();
  const part = usePart('institutioncounts', () => fetchInstitutionCounts(profile), 'Your overview could not be loaded.', add);
  const nav = useNavigation<any>();
  const manages = profile.role === 'institution_admin';
  return (
    <>
      <Section title="Your institution"><Loaded from={part}>{list => <Counts list={list} onPress={() => manages ? nav.navigate('Approvals') : void openLink(portalUrl(profile.role))} />}</Loaded></Section>
      {manages && <Section title="Manage">
        <View style={s.tiles}>
          <Tile icon="person-add" tone="good" title="Approvals" detail="Let new students and lecturers in" onPress={() => nav.navigate('Approvals')} />
          <Tile icon="megaphone" tone="warn" title="Announcements" detail="Tell every student" onPress={() => nav.navigate('Announce')} />
        </View>
      </Section>}
    </>
  );
}

function Finance({ add }: { add: Refreshes }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const nav = useNavigation<any>();
  const accounts = usePart('accounts', () => fetchAccounts(profile), 'Fee accounts could not be loaded.', add);
  const payments = usePart('officepayments', () => fetchOfficePayments(profile), 'Payments could not be loaded.', add);
  return (
    <Loaded from={accounts}>{list => {
      const t = financeTotals(list);
      if (!list.length) return <Empty icon="wallet" title="No fee accounts" detail="Student fee accounts will be summarised here." />;
      return (
        <>
          <Section title="Fee collection" action="All accounts" onAction={() => nav.navigate('Accounts')}>
            <Card onPress={() => nav.navigate('Accounts')} label="Open student accounts">
              <View style={[s.between, { gap: 16 }]}>
                <Ring value={t.rate} size={78} color={c.good} track={c.sunken}><Text variant="strong" style={s.bold}>{`${Math.round(t.rate * 100)}%`}</Text></Ring>
                <View style={s.grow}>
                  <Text variant="small" color={c.soft}>Still owed</Text><Text variant="title">{money(t.balance)}</Text>
                  <Text variant="small" color={c.soft}>{`${money(t.paid)} collected of ${money(t.due)}`}</Text>
                </View>
              </View>
            </Card>
            <Metrics>
              <Metric icon="people" tone="brand" label={`Owing, of ${list.length} accounts`} value={shown(t.owing)} onPress={() => nav.navigate('Accounts')} />
              <Metric icon="time" tone={payments.data?.pending ? 'warn' : 'good'} label="Pending payments" value={shown(payments.data?.pending ?? null)} onPress={() => void openLink(portalUrl(profile.role))} />
            </Metrics>
          </Section>
          {t.balance > 0 && <Section title="Owed by programme"><Card style={s.list}>{t.programs.filter(p => p.balance > 0).slice(0, 5).map((p, i, all) => (
            <Row key={p.name} last={i === all.length - 1} title={p.name} detail={`${p.count} ${p.count === 1 ? 'account' : 'accounts'}`} right={<Text variant="strong">{money(p.balance)}</Text>} />
          ))}</Card></Section>}
          <Loaded from={payments} rows={2}>{p => p.latest.length ? (
            <Section title="Latest payments"><Card style={s.list}>{p.latest.slice(0, 8).map((x, i, all) => (
              <Row key={x.id} last={i === all.length - 1} title={x.name} detail={[money(x.amount), x.method, shortDate(x.date)].filter(Boolean).join(' · ')}
                right={<Pill tone={x.status === 'paid' ? 'good' : x.status === 'pending' ? 'warn' : 'bad'} label={x.status === 'paid' ? 'Paid' : x.status === 'pending' ? 'Pending' : 'Failed'} />} />
            ))}</Card></Section>
          ) : null}</Loaded>
        </>
      );
    }}</Loaded>
  );
}

export function StaffHomeScreen() {
  const { role } = useAccount().profile;
  const parts = useRef(new Map<string, Resource<any>>()).current;
  const add: Refreshes = (name, r) => { parts.set(name, r); };
  const [refreshing, setRefreshing] = useState(false);
  const refresh = { refreshing, refresh: async () => {
    setRefreshing(true);
    try { await Promise.all([...parts.values()].map(r => r.refresh())); } finally { setRefreshing(false); }
  } };
  return (
    <Page refresh={refresh}>
      <Greeting />
      <UpdateCard />
      {isTeaching(role) && <Teaching add={add} />}
      {isTeaching(role) && !['lecturer', 'staff'].includes(role) && <Department add={add} />}
      {(role === 'institution_admin' || role === 'director') && <InstitutionPart add={add} />}
      {seesFinance(role) && <Finance add={add} />}
      <Card style={s.list}><Row last icon="globe" tone="neutral" title="Open your web workspace" detail="Approvals, marks entry and records" onPress={() => void openLink(portalUrl(role))} /></Card>
    </Page>
  );
}

const PAGE = 60;
export function AccountsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const accounts = useResource(`${profile.user_id}.accounts`, () => fetchAccounts(profile), 'Fee accounts could not be loaded.');
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    return (accounts.data ?? []).filter(a => { const text = norm(`${a.name} ${a.admission} ${a.program}`); return words.every(w => text.includes(w)); })
      .sort((a, b) => b.balance - a.balance);
  }, [accounts.data, query]);
  return (
    <Page refresh={accounts}>
      <Field label="Find a student" value={query} onChangeText={setQuery} placeholder="Name, admission number or programme" autoCorrect={false} />
      <Loaded from={accounts}>{() => found.length ? (
        <>
          <Text variant="small" color={c.soft}>{`${found.length} ${found.length === 1 ? 'account' : 'accounts'}, highest balance first${found.length > PAGE ? `. Showing ${PAGE}; search to narrow the list.` : '.'}`}</Text>
          <Card style={s.list}>{found.slice(0, PAGE).map((a, i, all) => (
            <Row key={a.id} last={i === all.length - 1} title={a.name} detail={[a.admission, a.program, `paid ${money(a.paid)} of ${money(a.due)}`].filter(Boolean).join(' · ')}
              right={<Text variant="strong" color={a.balance > 0 ? c.text : c.good}>{a.balance > 0 ? money(a.balance) : 'Paid'}</Text>} />
          ))}</Card>
        </>
      ) : <Empty icon="search" title="No accounts found" detail="Try another name or admission number." />}</Loaded>
    </Page>
  );
}
