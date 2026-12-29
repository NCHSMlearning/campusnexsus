import React, { useState } from 'react';
import { View } from 'react-native';
import { Question, shuffle } from '../data/student';
import { Button, Card, Icon, Notice, Page, Row, s, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';

const BATCH = 20;
export type Round = { unitId: string; unit: string; questions: Question[] };

export function Units({ questions, onStart }: { questions: Question[]; onStart: (r: Round) => void }) {
  const { c } = useTheme();
  const units = new Map<string, Question[]>();
  for (const q of questions) units.set(q.unitId, [...(units.get(q.unitId) ?? []), q]);
  const list = [...units.entries()].sort((a, b) => a[1][0].unit.localeCompare(b[1][0].unit));
  return (
    <>
      <Text variant="small" color={c.soft}>{`${questions.length} ${questions.length === 1 ? 'question' : 'questions'}. Each round takes up to ${BATCH}.`}</Text>
      <Card style={s.list}>{list.map(([unitId, items], i) => (
        <Row key={unitId} last={i === list.length - 1} icon="bulb" title={items[0].unit} detail={`${items.length} ${items.length === 1 ? 'question' : 'questions'}`}
          onPress={() => onStart({ unitId, unit: items[0].unit, questions: shuffle(items).slice(0, BATCH) })} />
      ))}</Card>
    </>
  );
}

export function Quiz({ unit, questions, onExit, onDone }: Round & { onExit: () => void; onDone?: (correct: number, total: number) => Promise<void> }) {
  const { c } = useTheme();
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const q = questions[at];
  if (!q) {
    return (
      <Page>
        <Card style={{ gap: 8, alignItems: 'center', paddingVertical: 30 }}>
          <Text variant="small" color={c.soft}>{unit}</Text>
          <Text variant="display">{`${correct} of ${questions.length}`}</Text>
          <Text>{`${Math.round((correct / questions.length) * 100)}% correct`}</Text>
        </Card>
        {saveFailed && <Notice tone="warn" icon="cloud-offline">This score was not saved to your record.</Notice>}
        <Button label="Done" onPress={onExit} />
      </Page>
    );
  }
  const answered = picked !== null;
  const next = () => {
    if (at === questions.length - 1) onDone?.(correct, questions.length).catch(() => setSaveFailed(true));
    setAt(at + 1);
    setPicked(null);
  };
  return (
    <Page>
      <View style={s.between}>
        <Text variant="small" color={c.soft}>{`Question ${at + 1} of ${questions.length}`}</Text>
        <Text variant="strong" color={c.brand} onPress={onExit}>Stop</Text>
      </View>
      <View style={[s.bar, { backgroundColor: c.sunken }]}><View style={[s.bar, { width: `${(at / questions.length) * 100}%`, backgroundColor: c.brand }]} /></View>
      <Card><Text variant="heading">{q.text}</Text></Card>
      {q.options.map((option, i) => {
        const right = answered && i === q.answer, wrong = answered && i === picked && i !== q.answer;
        return (
          <Card key={i} label={option} onPress={answered ? undefined : () => { setPicked(i); if (i === q.answer) setCorrect(correct + 1); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: right ? c.good : wrong ? c.bad : c.line, borderWidth: right || wrong ? 2 : 1 }}>
            <Text style={s.grow}>{option}</Text>
            {(right || wrong) && <Icon name={right ? 'checkmark-circle' : 'close-circle'} color={right ? c.good : c.bad} size={20} />}
          </Card>
        );
      })}
      {answered && !!q.explanation && <Notice tone="neutral" icon="bulb">{q.explanation}</Notice>}
      {answered && <Button label={at === questions.length - 1 ? 'See score' : 'Next question'} onPress={next} />}
    </Page>
  );
}
