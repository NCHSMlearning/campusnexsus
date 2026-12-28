import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { money, shortDate, dateKey, relativeDay } from '../data/rules';
import { byPeriod, cardHtml, CardUnit, Question, reportHtml, shuffle } from '../data/student';
import { fetchCalendar, fetchCards, fetchHostel, fetchNck, fetchPractice, fetchReport, savePractice } from '../data/studentApi';
import { useResource } from '../lib/useResource';
import { Button, Card, Empty, Icon, IconName, Loaded, Notice, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { useTheme } from '../ui/theme';
import { ShareButton } from './FeeScreens';

// ---------------------------------------------------------------- every service in one place
type Service = { title: string; detail: string; icon: IconName; route?: string; params?: object };
const GROUPS: [string, Service[]][] = [
  ['Learning', [
    { title: 'My units and learning', detail: 'Units, assignments and resources', icon: 'book', route: 'Learn' },
    { title: 'Register units', detail: 'Choose units for this period', icon: 'add-circle', route: 'Register' },
    { title: 'NurseIQ practice', detail: 'Revision questions by unit', icon: 'bulb', route: 'Practice' },
    { title: 'Timetable', detail: 'Your classes', icon: 'calendar', route: 'Timetable' },
    { title: 'Calendar and important dates', detail: 'Classes, exams and deadlines ahead', icon: 'today', route: 'Calendar' },
  ]],
  ['Exams and results', [
    { title: 'Results and exams', detail: 'Published marks and exam schedule', icon: 'ribbon', route: 'Results' },
    { title: 'Exam and lecture cards', detail: 'Download once you are cleared', icon: 'card', route: 'Cards' },
    { title: 'Academic report', detail: 'All published results as PDF', icon: 'document-text', route: 'Report' },
    { title: 'NCK score journey', detail: 'Clinical assessment scores', icon: 'medal', route: 'Nck' },
  ]],
  ['Money and campus life', [
    { title: 'Fees and payments', detail: 'Balance, fee structure and receipts', icon: 'wallet', route: 'Fees' },
    { title: 'Attendance', detail: 'Your check-in records', icon: 'checkmark-circle', route: 'Attendance' },
    { title: 'Clinical portfolio', detail: 'Placements, objectives and logbook', icon: 'medkit', route: 'ClinicalPortfolio' },
    { title: 'My hostel', detail: 'Room and allocation', icon: 'bed', route: 'Hostel' },
  ]],
  ['Help and news', [
    { title: 'Announcements', detail: 'Official notices', icon: 'megaphone', route: 'Announcements' },
    { title: 'Messages', detail: 'Messages sent to you', icon: 'chatbubbles', route: 'Messages' },
    { title: 'Help and support', detail: 'Send the college a request', icon: 'help-circle', route: 'Support' },
  ]],
];
export function ServicesScreen() {
  const nav = useNavigation<any>();
  const { profile } = useAccount();
  return (
    <Page>
      {GROUPS.map(([title, items]) => (
        <Section key={title} title={title}><Card style={s.list}>{items.map((x, i) => (
          <Row key={x.title} last={i === items.length - 1} icon={x.icon} title={x.title} detail={x.detail} onPress={() => nav.navigate(x.route!, x.params)} />
        ))}</Card></Section>
      ))}
      <Section title="Still on the website"><Card style={s.list}>
        <Row last icon="globe" tone="neutral" title="Open the student portal" detail="Session reporting, graduation documents, location check-in, reviews and blog" onPress={() => void openLink(portalUrl(profile.role))} />
      </Card></Section>
    </Page>
  );
}

// ---------------------------------------------------------------- calendar
const KINDS: Record<string, { tone: Tone; icon: IconName }> = {
  class: { tone: 'brand', icon: 'book' }, exam: { tone: 'bad', icon: 'school' }, due: { tone: 'warn', icon: 'create' }, event: { tone: 'good', icon: 'flag' },
};
type CalendarFilter = 'all' | 'exam' | 'due' | 'event';
export function CalendarScreen() {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.calendar`, () => fetchCalendar(profile), 'Your calendar could not be loaded.');
  const [filter, setFilter] = useState<CalendarFilter>('all');
  return (
    <Page refresh={data}>
      <Segments<CalendarFilter> value={filter} onChange={setFilter} options={[
        { value: 'all', label: 'All' }, { value: 'exam', label: 'Exams' }, { value: 'due', label: 'Due' }, { value: 'event', label: 'Events' }]} />
      <Loaded from={data}>{list => {
        const shown = list.filter(e => filter === 'all' || e.kind === filter).slice(0, 80);
        const days = [...new Set(shown.map(e => e.date))];
        return days.length ? <>{days.map(day => {
          const items = shown.filter(e => e.date === day);
          return (
            <Section key={day} title={relativeDay(day, Date.now())}><Card style={s.list}>{items.map((e, i) => (
              <Row key={e.id} last={i === items.length - 1} icon={KINDS[e.kind].icon} tone={KINDS[e.kind].tone} title={e.title}
                detail={[e.time, e.detail].filter(Boolean).join(' · ')} />
            ))}</Card></Section>
          );
        })}</> : <Empty icon="today" title="Nothing coming up" detail="Published classes, exams and dates appear here." />;
      }}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- exam and lecture cards
type CardKind = 'exam' | 'lecture';
export function CardsScreen() {
  const { profile, institution } = useAccount();
  const data = useResource(`${profile.user_id}.cards`, () => fetchCards(profile, institution.institution_name), 'Your cards could not be loaded.');
  const [kind, setKind] = useState<CardKind>('exam');
  const nav = useNavigation<any>();
  return (
    <Page refresh={data}>
      <Segments<CardKind> value={kind} onChange={setKind} options={[{ value: 'exam', label: 'Exam card' }, { value: 'lecture', label: 'Lecture card' }]} />
      <Loaded from={data}>{d => {
        const clearance = kind === 'exam' ? d.exam : d.lecture;
        const approved = d.units.filter(u => u.status === 'approved' && !(kind === 'exam' && u.passed));
        const pending = d.units.filter(u => u.status === 'pending');
        const title = kind === 'exam' ? 'Exam card' : 'Lecture card';
        const list = (items: CardUnit[], waiting?: boolean) => <Card style={s.list}>{items.map((u, i) => (
          <Row key={`${u.code}${u.name}`} last={i === items.length - 1} title={u.name} detail={[u.code, u.type].filter(Boolean).join(' · ')}
            right={<Pill tone={waiting ? 'warn' : 'good'} label={waiting ? 'Waiting' : 'Approved'} />} />
        ))}</Card>;
        return (
          <>
            {!clearance.cleared && (
              <Card style={{ gap: 10 }}>
                <Notice tone="warn" icon="wallet">{`Pay ${money(clearance.missing)} more to reach the ${clearance.needed}% needed for your ${title.toLowerCase()}.`}</Notice>
                <Button label="Go to fees" kind="quiet" onPress={() => nav.navigate('Fees')} />
              </Card>
            )}
            {approved.length ? <Section title="On your card">{list(approved)}</Section>
              : <Empty icon="card" title="No approved units" detail={`Units appear here once your registration for this period is approved.`} />}
            {pending.length > 0 && <Section title="Waiting for approval">{list(pending, true)}</Section>}
            {clearance.cleared && approved.length > 0 && <ShareButton kind="primary" label={`Download ${title.toLowerCase()}`} name={title}
              make={() => cardHtml(title, approved, d.head, d.holder, dateKey(Date.now()))} />}
          </>
        );
      }}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- academic report
export function ReportScreen() {
  const { profile, institution } = useAccount();
  const data = useResource(`${profile.user_id}.report`, () => fetchReport(profile, institution.institution_name), 'Your report could not be loaded.');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{d => d.marks.length ? (
        <>
          {byPeriod(d.marks).map(g => (
            <Section key={g.title} title={g.title}><Card style={s.list}>
              {g.list.map((m, i) => (
                <Row key={m.id} last={i === g.list.length - 1 && g.mean === null} title={m.unit} detail={m.total === null ? 'No total' : `${m.total}%`}
                  right={<Text variant="strong">{m.grade || '–'}</Text>} />
              ))}
              {g.mean !== null && <Row last title="Mean score" right={<Text variant="strong">{`${g.mean.toFixed(1)}%`}</Text>} />}
            </Card></Section>
          ))}
          <ShareButton kind="primary" label="Download report" name="Academic report" make={() => reportHtml(d.marks, d.head, d.holder, dateKey(Date.now()))} />
          <Notice tone="neutral" icon="information-circle">This lists published results. Ask your institution for an official transcript.</Notice>
        </>
      ) : <Empty icon="document-text" title="No published results" detail="Your results appear here once they are released." />}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- clinical scores
export function NckScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.nck`, () => fetchNck(profile), 'Your clinical scores could not be loaded.');
  const [open, setOpen] = useState('');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{list => {
        const finals = list.map(x => x.final).filter((x): x is number => x !== null);
        return list.length ? (
          <>
            <Card style={{ gap: 4 }}>
              <Text variant="small" color={c.soft}>Mean of published score sheets</Text>
              <Text variant="display">{finals.length ? `${(finals.reduce((a, b) => a + b, 0) / finals.length).toFixed(1)}%` : '–'}</Text>
              <Text variant="small" color={c.soft}>{`${list.length} ${list.length === 1 ? 'sheet' : 'sheets'} published`}</Text>
            </Card>
            {list.map(x => (
              <Card key={x.id} style={s.list}>
                <Row title={x.title} detail={x.block} last={open !== x.id} onPress={() => setOpen(open === x.id ? '' : x.id)}
                  right={<Text variant="strong">{x.final === null ? '–' : `${x.final}%`}</Text>} />
                {open === x.id && x.scores.map(([name, score], i) => <Row key={name} last={i === x.scores.length - 1} title={name} right={<Text>{score}</Text>} />)}
              </Card>
            ))}
          </>
        ) : <Empty icon="medal" title="No scores published" detail="Clinical assessment and XY form scores appear here once approved." />;
      }}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- hostel
export function HostelScreen() {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.hostel`, () => fetchHostel(profile), 'Your hostel details could not be loaded.');
  return (
    <Page refresh={data}>
      <Loaded from={data}>{list => list.length ? <>{list.map(x => (
        <Card key={x.id} style={{ gap: 6 }}>
          <View style={s.between}><Text variant="heading">{x.hostel}</Text><Pill tone={x.active ? 'good' : 'neutral'} label={x.active ? 'Current' : 'Ended'} /></View>
          <Text>{x.room}</Text>
          <Text variant="small">{[x.from && `From ${shortDate(x.from)}`, x.to && `to ${shortDate(x.to)}`].filter(Boolean).join(' ')}</Text>
          {x.fee !== null && <Text variant="small">{`${money(x.fee)} per period`}</Text>}
        </Card>
      ))}</> : <Empty icon="bed" title="No room allocated" detail="Your allocation appears here once the college assigns one." />}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- revision practice
type Run = { unitId: string; unit: string; questions: Question[]; at: number; picked: number | null; correct: number };
const BATCH = 20;
export function PracticeScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.practice`, () => fetchPractice(profile), 'Questions could not be loaded.');
  const [run, setRun] = useState<Run | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  if (run) {
    const q = run.questions[run.at];
    if (!q) {
      return (
        <Page>
          <Card style={{ gap: 8 }}>
            <Text variant="small" color={c.soft}>{run.unit}</Text>
            <Text variant="display">{`${run.correct} of ${run.questions.length}`}</Text>
            <Text>{`${Math.round((run.correct / run.questions.length) * 100)}% correct`}</Text>
          </Card>
          {saveFailed && <Notice tone="warn" icon="cloud-offline">This score was not saved to your record.</Notice>}
          <Button label="Back to units" onPress={() => setRun(null)} />
        </Page>
      );
    }
    const answered = run.picked !== null;
    const next = () => {
      const last = run.at === run.questions.length - 1;
      if (last) { setSaveFailed(false); savePractice(profile, run.unitId, run.unit, run.correct, run.questions.length).catch(() => setSaveFailed(true)); }
      setRun({ ...run, at: run.at + 1, picked: null });
    };
    return (
      <Page>
        <View style={s.between}>
          <Text variant="small" color={c.soft}>{`Question ${run.at + 1} of ${run.questions.length}`}</Text>
          <Text variant="small" color={c.brand} onPress={() => setRun(null)}>Stop</Text>
        </View>
        <Card><Text variant="heading">{q.text}</Text></Card>
        {q.options.map((option, i) => {
          const right = answered && i === q.answer, wrong = answered && i === run.picked && i !== q.answer;
          return (
            <Card key={i} label={option} onPress={answered ? undefined : () => setRun({ ...run, picked: i, correct: run.correct + (i === q.answer ? 1 : 0) })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: right ? c.good : wrong ? c.bad : c.line, borderWidth: right || wrong ? 2 : 1 }}>
              <Text style={s.grow}>{option}</Text>
              {(right || wrong) && <Icon name={right ? 'checkmark-circle' : 'close-circle'} color={right ? c.good : c.bad} size={20} />}
            </Card>
          );
        })}
        {answered && !!q.explanation && <Notice tone="neutral" icon="bulb">{q.explanation}</Notice>}
        {answered && <Button label={run.at === run.questions.length - 1 ? 'See score' : 'Next question'} onPress={next} />}
      </Page>
    );
  }
  return (
    <Page refresh={data}>
      <Loaded from={data}>{questions => {
        const units = new Map<string, Question[]>();
        for (const q of questions) units.set(q.unitId, [...(units.get(q.unitId) ?? []), q]);
        const list = [...units.entries()].sort((a, b) => a[1][0].unit.localeCompare(b[1][0].unit));
        return list.length ? (
          <>
            <Text variant="small" color={c.soft}>{`${questions.length} questions. Each round takes up to ${BATCH}.`}</Text>
            <Card style={s.list}>{list.map(([unitId, items], i) => (
              <Row key={unitId} last={i === list.length - 1} title={items[0].unit} detail={`${items.length} questions`}
                onPress={() => setRun({ unitId, unit: items[0].unit, questions: shuffle(items).slice(0, BATCH), at: 0, picked: null, correct: 0 })} />
            ))}</Card>
          </>
        ) : <Empty icon="bulb" title="No questions yet" detail="There are no revision questions for your programme and period." />;
      }}</Loaded>
    </Page>
  );
}
