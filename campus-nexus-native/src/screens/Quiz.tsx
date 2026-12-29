import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Answers, earned, POINTS, resumeAt, toAnswer, unitProgress } from '../data/practice';
import { PracticeStore } from '../data/practiceStore';
import { Question, shuffle } from '../data/student';
import { useBack } from '../lib/useBack';
import { Button, Card, Icon, IconBadge, Notice, Page, Pill, s, Text } from '../ui/kit';
import { Enter, Spinner } from '../ui/motion';
import { useTheme } from '../ui/theme';

type Unit = { id: string; name: string; questions: Question[] };
type Round = { unit: Unit; at: number; again: boolean };
/** A mixed round started from a course dashboard, in place of choosing a topic. */
export type Mix = 'quick' | 'mistakes' | 'challenge';
const MIXES: Record<Mix, { name: string; size: number }> = { quick: { name: 'Quick quiz', size: 10 }, mistakes: { name: 'Review mistakes', size: 50 }, challenge: { name: 'Mixed challenge', size: 50 } };

/** Avoid repeating the answer indicator when an explanation starts by naming the correct answer. */
function explanationText(value: string): string {
  return String(value ?? '').replace(/^\\s*(?:the\\s+)?correct\\s+answer\\s+(?:is\\s+)?(?:option\\s+)?[A-E]?\\s*(?:because\\s*)?[:,-]?\\s*/i, '').trim();
}

function group(questions: Question[]): Unit[] {
  const units = new Map<string, Question[]>();
  for (const q of questions) units.set(q.unitId, [...(units.get(q.unitId) ?? []), q]);
  // A fixed order, so that "continue" returns to the same place.
  return [...units.entries()].map(([id, list]) => ({ id, name: list[0].unit, questions: [...list].sort((a, b) => a.id.localeCompare(b.id)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Units, saved progress and the questions themselves. */
export function Practice({ questions, store, mix, onExit, onFinished }: {
  questions: Question[]; store: PracticeStore; mix?: Mix; onExit?: () => void; onFinished?: (unit: { id: string; name: string }, correct: number, total: number) => Promise<void>;
}) {
  const { c } = useTheme();
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  const [open, setOpen] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    store.load().then(found => {
      if (mix) {
        const pool = mix === 'mistakes' ? questions.filter(q => found[q.id]?.answered && !found[q.id].correct) : questions;
        setRound({ unit: { id: mix, name: MIXES[mix].name, questions: shuffle(pool).slice(0, MIXES[mix].size) }, at: 0, again: true });
      }
      setAnswers(found);
    }).catch(() => setFailed(true));
    // The round is drawn once, when it starts.
  }, [store]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const leave = () => (mix && onExit ? onExit() : setRound(null));
  useBack(round ? leave : null);

  if (failed) return <Page><Notice tone="warn" icon="cloud-offline">Your saved progress could not be loaded. Check your connection.</Notice><Button label="Try again" onPress={load} /></Page>;
  if (!answers) return <View style={q.wait}><Spinner /><Text color={c.soft}>Loading your progress…</Text></View>;
  if (round) return <Quiz {...round} answers={answers} store={store} onAnswers={setAnswers} onFinished={onFinished} onExit={leave} />;

  const units = group(questions);
  const total = unitProgress(questions, answers);
  return (
    <Page>
      <Card style={q.score}>
        <IconBadge name="trophy" tone="warn" size={52} />
        <View style={s.grow}>
          <Text variant="small" color={c.soft}>NurseIQ points</Text>
          <Text variant="display">{earned(answers)}</Text>
          <Text variant="small" color={c.soft}>{`${total.done} of ${total.total} questions answered here`}</Text>
        </View>
      </Card>
      {units.map(unit => {
        const p = unitProgress(unit.questions, answers);
        const start = (again: boolean) => {
          setOpen('');
          setRound({ unit: again ? { ...unit, questions: shuffle(unit.questions) } : unit, at: again ? 0 : resumeAt(unit.questions, answers), again });
        };
        return (
          <Card key={unit.id} label={unit.name} style={{ gap: 10 }} onPress={() => p.done === 0 ? start(false) : setOpen(open === unit.id ? '' : unit.id)}>
            <View style={s.between}>
              <Text variant="strong" style={s.grow}>{unit.name}</Text>
              {p.done === p.total ? <Pill tone="good" label="Completed" /> : p.done > 0 ? <Pill tone="brand" label="In progress" /> : <Icon name="chevron-forward" color={c.faint} size={18} />}
            </View>
            <View style={[s.bar, { backgroundColor: c.sunken }]}><View style={[s.bar, { backgroundColor: c.brand, width: `${(p.done / p.total) * 100}%` }]} /></View>
            <Text variant="small" color={c.soft}>{p.done ? `${p.done} of ${p.total} answered · ${p.correct} correct` : `${p.total} ${p.total === 1 ? 'question' : 'questions'}`}</Text>
            {open === unit.id && (
              <View style={{ gap: 8 }}>
                {p.done < p.total && <Button icon="play" label="Continue where you left off" onPress={() => start(false)} />}
                <Button kind="quiet" icon="refresh" label="Start again" onPress={() => start(true)} />
                <Text variant="small" color={c.faint}>Starting again keeps the points you have earned.</Text>
              </View>
            )}
          </Card>
        );
      })}
    </Page>
  );
}

function Quiz({ unit, at: first, again, answers, store, onAnswers, onFinished, onExit }: Round & {
  answers: Answers; store: PracticeStore; onAnswers: (a: Answers) => void; onExit: () => void;
  onFinished?: (unit: { id: string; name: string }, correct: number, total: number) => Promise<void>;
}) {
  const { c } = useTheme();
  const questions = unit.questions;
  const [at, setAt] = useState(first);
  // Continuing shows an earlier answer as it was; starting again asks every question afresh.
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ gained: number; right: boolean } | null>(null);
  const [unsaved, setUnsaved] = useState<Answers>({});
  const session = useRef({ correct: 0, total: 0, points: 0 });
  const question = questions[at];

  const save = (fresh: Answers) => {
    const waiting = { ...unsaved, ...fresh };
    onAnswers({ ...answers, ...fresh });
    store.save(waiting).then(all => { onAnswers(all); setUnsaved({}); }).catch(() => setUnsaved(old => ({ ...old, ...waiting })));
  };

  if (!question) {
    const n = session.current;
    return (
      <Page>
        <Enter order={0}>
          <Card style={q.done}>
            <IconBadge name="trophy" tone="warn" size={72} />
            <Text variant="title">{n.total ? 'Well done!' : 'All caught up'}</Text>
            {n.total > 0 && <Text variant="display">{`${n.correct} of ${n.total}`}</Text>}
            {n.total > 0 && <Text color={c.soft}>{`${Math.round((n.correct / n.total) * 100)}% correct`}</Text>}
            <Pill tone="good" label={`+${n.points} points this time`} />
            <Text variant="small" color={c.soft}>{`${earned(answers)} NurseIQ points in total`}</Text>
          </Card>
        </Enter>
        {Object.keys(unsaved).length > 0
          ? <><Notice tone="warn" icon="cloud-offline">Some answers are not saved yet.</Notice><Button label="Save again" onPress={() => save(unsaved)} /></>
          : <Notice tone="good" icon="checkmark-circle">Your progress is saved.</Notice>}
        <Button label="Done" onPress={onExit} />
      </Page>
    );
  }

  const stored = !again ? answers[question.id] : undefined;
  const picked = picks[question.id] ?? (stored?.answered ? question.options.indexOf(stored.selectedOption ?? '') : -1);
  const answered = picks[question.id] !== undefined || !!stored?.answered;
  const choose = (i: number) => {
    const had = !!answers[question.id]?.correct;
    const answer = toAnswer(question, i, new Date());
    const right = i === question.answer;
    const gained = right && !had ? POINTS : 0;
    session.current = { correct: session.current.correct + (right ? 1 : 0), total: session.current.total + 1, points: session.current.points + gained };
    setPicks({ ...picks, [question.id]: i });
    setResult({ gained, right });
    if (right || !had) save({ [question.id]: answer });
  };
  const finish = () => {
    const n = session.current;
    if (n.total) void onFinished?.({ id: unit.id, name: unit.name }, n.correct, n.total).catch(() => undefined);
    setAt(questions.length);
  };
  const go = (to: number) => { setResult(null); setAt(to); };
  return (
    <Page>
      <View style={s.between}>
        <Text variant="small" color={c.soft}>{`Question ${at + 1} of ${questions.length}`}</Text>
        <Pill tone="warn" label={`${earned(answers)} points`} />
        <Text variant="strong" color={c.brand} onPress={onExit}>Stop</Text>
      </View>
      <View style={[s.bar, { backgroundColor: c.sunken }]}><View style={[s.bar, { width: `${((at + (answered ? 1 : 0)) / questions.length) * 100}%`, backgroundColor: c.brand }]} /></View>
      <Text variant="small" color={c.soft}>{unit.name}</Text>
      <Card><Text variant="heading">{question.text}</Text></Card>
      {question.options.map((option, i) => {
        const right = answered && i === question.answer, wrong = answered && i === picked && i !== question.answer;
        return (
          <Card key={`${question.id}.${i}`} label={option} onPress={answered ? undefined : () => choose(i)}
            style={[q.option, { borderColor: right ? c.good : wrong ? c.bad : c.line, backgroundColor: right ? c.goodSoft : wrong ? c.badSoft : c.card }]}>
            <View style={[q.letter, { backgroundColor: right ? c.good : wrong ? c.bad : c.sunken }]}>
              {right || wrong ? <Icon name={right ? 'checkmark' : 'close'} color={c.card} size={18} /> : <Text variant="strong">{'ABCDE'[i]}</Text>}
            </View>
            <Text style={s.grow}>{option}</Text>
          </Card>
        );
      })}
      {answered && (
        <Enter key={question.id} order={0}>
          {result?.right || (!result && stored?.correct) ? (
            <Notice tone="good" icon={result?.gained ? 'trophy' : 'checkmark-circle'}>
              {result?.gained ? `Correct! You earned ${result.gained} points.` : 'Correct. You already have the points for this one.'}
            </Notice>
          ) : <Notice tone="bad" icon="close-circle">{`Not quite. The correct answer is ${'ABCDE'[question.answer]}.`}</Notice>}
        </Enter>
      )}
      {answered && !!question.explanation && <Card style={{ gap: 6 }}><Text variant="strong">Explanation</Text><Text>{explanationText(question.explanation)}</Text></Card>}
      {Object.keys(unsaved).length > 0 && <Notice tone="warn" icon="cloud-offline">Not saved yet. It will be saved with your next answer.</Notice>}
      {answered && <Button label={at === questions.length - 1 ? 'See score' : 'Next question'} onPress={() => at === questions.length - 1 ? finish() : go(at + 1)} />}
      <View style={s.between}>
        {at > 0 ? <Text variant="strong" color={c.brand} onPress={() => go(at - 1)}>Previous</Text> : <View />}
        {!answered && at < questions.length - 1 && <Text variant="strong" color={c.brand} onPress={() => go(at + 1)}>Skip</Text>}
      </View>
    </Page>
  );
}

const q = StyleSheet.create({
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  score: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  done: { alignItems: 'center', gap: 10, paddingVertical: 30 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2 },
  letter: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
