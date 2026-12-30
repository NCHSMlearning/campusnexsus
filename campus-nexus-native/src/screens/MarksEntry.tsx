import React, { useMemo, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import { fieldsOf, gradeOf, Kind, KINDS, maxOf, readScore, Scores, total } from '../data/marks';
import { fetchSheet, fetchUnits, saveSheet, SheetRow, submitSheet, Unit } from '../data/teachingApi';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Loaded, Page, Pill, s, Text, Tone } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useAction } from './NurseIqManager';

const confirm = (title: string, message: string, label: string, run: () => void) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: label, onPress: run }]);
const TONES: Record<string, Tone> = { draft: 'neutral', pending: 'warn', approved: 'good', rejected: 'bad' };
const NAMES = { cat1: 'CAT 1', cat2: 'CAT 2', exam: 'Exam' };
const thisYear = new Date().getFullYear();
const YEARS = [thisYear, thisYear - 1, thisYear - 2].map(String);

function Sheet({ unit, year }: { unit: Unit; year: string }) {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.sheet.${unit.name}.${unit.block}.${year}`, () => fetchSheet(profile, unit, year), 'The mark sheet could not be loaded.');
  const [chosen, setKind] = useState<Kind | ''>('');
  const [typed, setTyped] = useState<Record<string, Partial<Record<keyof Scores, string>>>>({});
  const [query, setQuery] = useState('');
  const action = useAction(async () => { await data.refresh(); });
  // Start from how this sheet was saved before, so editing does not change the formula.
  const saved = useMemo(() => {
    const counts = new Map<string, number>();
    data.data?.rows.forEach(r => r.kind && counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [data.data]);
  const kind: Kind = chosen || (KINDS.find(k => k.id === saved)?.id ?? 'full');
  const fields = fieldsOf(kind);

  return (
    <Loaded from={data}>{d => {
      const read = (row: SheetRow) => {
        const scores = { ...row.scores };
        let bad = false, dirty = false;
        for (const f of fields) {
          const text = typed[row.key]?.[f];
          if (text === undefined) continue;
          const value = readScore(text, maxOf(kind, f));
          if (value === undefined) { bad = true; continue; }
          scores[f] = value;
          if (value !== row.scores[f]) dirty = true;
        }
        return { row, scores, bad, dirty };
      };
      const all = d.rows.map(read);
      const changed = all.filter(x => x.dirty && !x.bad && !x.row.published);
      const invalid = all.some(x => x.bad);
      const ready = d.rows.filter(r => r.id && !r.published && (r.status === 'draft' || r.status === 'rejected') && (total(r.scores, kind) ?? 0) > 0);
      const resets = changed.filter(x => x.row.status === 'approved' || x.row.status === 'pending').length;
      const shown = all.filter(x => `${x.row.name} ${x.row.admission}`.toLowerCase().includes(query.trim().toLowerCase()));
      return d.rows.length ? (
        <>
          <Select label="Assessment" options={KINDS.map(k => k.name)} value={KINDS.find(k => k.id === kind)!.name} onChange={v => setKind(KINDS.find(k => k.name === v)!.id)} />
          <Field label={`Find among ${d.rows.length} students`} value={query} onChangeText={setQuery} autoCorrect={false} />
          {shown.map(({ row, scores, bad }) => {
            const final = total(scores, kind);
            return (
              <Card key={row.key} style={{ gap: 8 }}>
                <View style={s.between}>
                  <View style={s.grow}><Text variant="strong">{row.name}</Text><Text variant="small" color={c.soft}>{row.admission}</Text></View>
                  <Pill tone={row.published ? 'brand' : TONES[row.status] ?? 'neutral'} label={row.published ? 'Published' : row.id ? row.status : 'New'} />
                </View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                  {fields.map(f => {
                    const text = typed[row.key]?.[f] ?? (row.scores[f] === null ? '' : String(row.scores[f]));
                    const wrong = readScore(text, maxOf(kind, f)) === undefined;
                    return (
                      <View key={f} style={{ flex: 1, gap: 3 }}>
                        <Text variant="small" color={c.soft}>{`${NAMES[f]} /${maxOf(kind, f)}`}</Text>
                        <TextInput accessibilityLabel={`${NAMES[f]} for ${row.name}`} value={text} editable={!row.published} keyboardType="decimal-pad" maxLength={5}
                          onChangeText={v => setTyped(old => ({ ...old, [row.key]: { ...old[row.key], [f]: v.replace(',', '.') } }))}
                          style={{ borderWidth: 1.5, borderColor: wrong ? c.bad : c.line, borderRadius: 12, paddingVertical: 9, textAlign: 'center', fontSize: 17, color: c.text, backgroundColor: row.published ? c.sunken : c.card }} />
                      </View>
                    );
                  })}
                  <View style={{ minWidth: 58, alignItems: 'center' }}>
                    <Text variant="heading">{final === null ? '–' : String(final)}</Text>
                    <Text variant="small" color={c.soft}>{final === null ? 'Total' : `Grade ${gradeOf(final, d.bands)}`}</Text>
                  </View>
                </View>
                {bad && <Text variant="small" color={c.bad}>Check this score: it is more than the maximum or not a number.</Text>}
              </Card>
            );
          })}
          {action.note}
          <Button icon="save" label={`Save changes (${changed.length})`} busy={action.busy} disabled={!changed.length || invalid}
            onPress={() => confirm('Save marks?', `${changed.length} students in ${unit.name}.${resets ? ` ${resets} were submitted or approved and will return to draft.` : ''}`, 'Save', () => void action.run(async () => {
              await saveSheet(profile, unit, year, kind, d.bands, changed); setTyped({}); return `Saved ${changed.length}.`;
            }))} />
          <Button kind="quiet" icon="send" label={`Submit for approval (${ready.length})`} disabled={!ready.length || changed.length > 0 || action.busy}
            onPress={() => confirm('Submit for approval?', `${ready.length} saved marks for ${unit.name}.`, 'Submit', () => void action.run(async () => {
              await submitSheet(profile, unit, year, ready.map(r => r.id)); return 'Sent for approval.';
            }))} />
          <Text variant="small" color={c.faint}>Published results are locked here. Ask your administrator to unpublish one before changing it.</Text>
        </>
      ) : <Empty icon="people" title="No students on this sheet" detail="Students appear once their registration for this unit is approved." />;
    }}</Loaded>
  );
}

export function MarksEntryScreen() {
  const { profile } = useAccount();
  const units = useResource(`${profile.user_id}.markunits`, () => fetchUnits(profile), 'Your units could not be loaded.');
  const [picked, setUnit] = useState('');
  const [year, setYear] = useState(YEARS[0]);
  const label = (u: Unit) => `${u.name} (${u.block})`;
  return (
    <Page refresh={units}>
      <Loaded from={units}>{list => {
        const unit = list.find(u => label(u) === picked);
        return list.length ? (
          <>
            <Select label="Unit" options={list.map(label)} value={picked} onChange={setUnit} />
            <Select label="Year" options={YEARS} value={year} onChange={setYear} />
            {unit && <Sheet key={`${picked}.${year}`} unit={unit} year={year} />}
          </>
        ) : <Empty icon="book" title="No assigned units" detail="Your administrator assigns the units you can enter marks for." />;
      }}</Loaded>
    </Page>
  );
}
