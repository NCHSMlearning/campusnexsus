import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchFeeDetails, fetchFinance } from '../data/api';
import { FeePeriod, paidFor, receiptHtml, statementHtml } from '../data/fees';
import { dateKey, money, Payment, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { Bar, Button, Card, Empty, Loaded, Notice, Page, Pill, Row, s, Section, Segments, Text, Tone } from '../ui/kit';
import { sharePdf } from '../ui/share';
import { useTheme } from '../ui/theme';

const STATUS: Record<Payment['status'], { tone: Tone; label: string }> = {
  paid: { tone: 'good', label: 'Paid' }, pending: { tone: 'warn', label: 'Pending' }, failed: { tone: 'bad', label: 'Failed' },
};
export function useFees() {
  const { profile, institution } = useAccount();
  const fees = useResource(`${profile.user_id}.finance`, () => fetchFinance(profile), 'Your fees could not be loaded.');
  const details = useResource(`${profile.user_id}.feedetails`, () => fetchFeeDetails(profile, institution.institution_name), 'Your fee details could not be loaded.');
  const both = { refreshing: fees.refreshing || details.refreshing, refresh: async () => { await Promise.all([fees.refresh(), details.refresh()]); } };
  return { fees, details, both };
}
export function ShareButton({ label, make, name, kind }: { label: string; make: () => string; name: string; kind?: 'primary' | 'quiet' }) {
  const [busy, setBusy] = useState(false);
  async function share() {
    setBusy(true);
    try { await sharePdf(make(), name); }
    catch { Alert.alert('Could not create the PDF', 'Please try again.'); }
    finally { setBusy(false); }
  }
  return <Button kind={kind ?? 'quiet'} icon="download" label={label} busy={busy} onPress={() => void share()} />;
}

type Filter = 'all' | Payment['status'];
export function FeesScreen() {
  const nav = useNavigation<any>();
  const { c } = useTheme();
  const { fees, details, both } = useFees();
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <Page refresh={both}>
      <Loaded from={fees}>{f => {
        const shown = f.payments.filter(p => filter === 'all' || p.status === filter);
        return (
          <>
            {f.hasAccount ? (
              <Card style={{ gap: 12 }}>
                <View style={s.between}>
                  <View><Text variant="small" color={c.soft}>Balance to pay</Text><Text variant="display" color={f.outstanding > 0 ? c.text : c.good}>{money(f.outstanding)}</Text></View>
                  <Pill tone={f.outstanding <= 0 ? 'good' : f.paid > 0 ? 'warn' : 'bad'} label={f.outstanding <= 0 ? 'Fully paid' : f.paid > 0 ? 'Partly paid' : 'Not paid'} />
                </View>
                <Bar value={f.progress} color={c.good} />
                <View style={s.between}><Text variant="small" color={c.soft}>Paid {money(f.paid)}</Text><Text variant="small" color={c.soft}>Billed {money(f.due)}</Text></View>
                {f.outstanding > 0 && <Button icon="phone-portrait" label="Pay fees" onPress={() => nav.navigate('Pay')} />}
              </Card>
            ) : <Empty icon="wallet" title="No fee account yet" detail="Your finance office has not opened a fee account for you." />}
            <Loaded from={details} rows={2}>{d => {
              const now = d.schedule.find(p => p.current);
              return (
                <>
                  {f.hasAccount && (
                    <Section title="Fee clearance">
                      <Card style={s.list}>{d.clearance.map((x, i) => (
                        <Row key={x.name} last={i === d.clearance.length - 1} title={x.name}
                          detail={x.needed === 0 ? 'No minimum payment' : x.cleared ? `${x.needed}% needed` : `Pay ${money(x.missing)} more to reach ${x.needed}%`}
                          right={<Pill tone={x.cleared ? 'good' : 'warn'} label={x.cleared ? 'Cleared' : 'Not yet'} />} />
                      ))}</Card>
                    </Section>
                  )}
                  <Section title="Fee structure">
                    {d.schedule.length ? (
                      <Card style={s.list}>
                        {now && <Row title={`${now.label} (now)`} detail={`${money(paidFor(f.payments, now.period))} paid for ${now.period}`} right={<Text variant="strong">{money(now.total)}</Text>} />}
                        <Row last icon="list" title="See all periods" detail="What each fee is for" onPress={() => nav.navigate('FeeStructure')} />
                      </Card>
                    ) : <Empty icon="list" title="Not published yet" detail="Your finance office has not published fees for your programme and intake." />}
                  </Section>
                  {d.adjustments.length > 0 && (
                    <Section title="Changes to your bill">
                      <Card style={s.list}>{d.adjustments.map((x, i) => (
                        <Row key={x.id} last={i === d.adjustments.length - 1} title={x.label} detail={[shortDate(x.date), x.reason].filter(Boolean).join(' · ')}
                          right={<Text variant="strong" color={x.amount < 0 ? c.good : c.text}>{`${x.amount < 0 ? '-' : '+'}${money(Math.abs(x.amount))}`}</Text>} />
                      ))}</Card>
                    </Section>
                  )}
                </>
              );
            }}</Loaded>
            <Section title="Payments">
              {f.payments.length > 0 && <Segments<Filter> value={filter} onChange={setFilter} options={[
                { value: 'all', label: 'All' }, { value: 'paid', label: 'Paid' }, { value: 'pending', label: 'Pending' }, { value: 'failed', label: 'Failed' }]} />}
              {shown.length ? <Card style={s.list}>{shown.map((p, i) => (
                <Row key={p.id} last={i === shown.length - 1} title={money(p.amount)} detail={[shortDate(p.date), p.period, p.method].filter(Boolean).join(' · ')}
                  onPress={() => nav.navigate('Payment', { id: p.id })} right={<Pill {...STATUS[p.status]} />} />
              ))}</Card> : <Empty icon="receipt" title="No payments" detail={filter === 'all' ? 'Payments you make will be listed here.' : 'No payments match this filter.'} />}
            </Section>
            {details.data && f.hasAccount && <ShareButton label="Download statement" name="Fee statement" make={() => statementHtml(f, details.data!.head, details.data!.holder, dateKey(Date.now()))} />}
          </>
        );
      }}</Loaded>
    </Page>
  );
}

function PeriodCard({ item }: { item: FeePeriod }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(item.current);
  return (
    <Card style={s.list}>
      <Row title={item.label} detail={open ? 'Tap to close' : `${item.items.length} ${item.items.length === 1 ? 'fee' : 'fees'}`} last={!open} onPress={() => setOpen(!open)}
        right={<View style={{ alignItems: 'flex-end', gap: 4 }}><Text variant="strong">{money(item.total)}</Text>{item.current && <Pill tone="brand" label="Now" />}</View>} />
      {open && item.items.map((x, i) => (
        <Row key={`${x.label}${i}`} last={i === item.items.length - 1 && !item.hostel} title={x.label} right={<Text>{money(x.amount)}</Text>} />
      ))}
      {open && item.hostel > 0 && <Row last title="Hostel (optional)" right={<Text color={c.soft}>{money(item.hostel)}</Text>} />}
    </Card>
  );
}
export function FeeStructureScreen() {
  const { details } = useFees();
  return (
    <Page refresh={details}>
      <Loaded from={details}>{d => d.schedule.length ? (
        <>
          {d.schedule.map(p => <PeriodCard key={p.id} item={p} />)}
          <Notice tone="neutral" icon="information-circle">These are the published fees. Your own bill can differ if you have a bursary or another change.</Notice>
        </>
      ) : <Empty icon="list" title="Not published yet" detail="Your finance office has not published fees for your programme and intake." />}</Loaded>
    </Page>
  );
}

export function PaymentScreen() {
  const id = useRoute<any>().params?.id;
  const { c } = useTheme();
  const { fees, details, both } = useFees();
  return (
    <Page refresh={both}>
      <Loaded from={fees}>{f => {
        const p = f.payments.find(x => x.id === id);
        if (!p) return <Empty icon="receipt" title="Payment not found" detail="Pull down to refresh." />;
        const facts = [['Date', p.date ? shortDate(p.date) : ''], ['Paid for', p.period], ['Method', p.method], ['Receipt number', p.receipt], ['Reference', p.reference]].filter(([, v]) => v);
        return (
          <>
            <Card style={{ gap: 8 }}>
              <View style={s.between}><Text variant="display">{money(p.amount)}</Text><Pill {...STATUS[p.status]} /></View>
              {p.status === 'pending' && <Text variant="small" color={c.soft}>{p.method === 'Bank Transfer' ? 'Waiting for the finance office to confirm this transfer.' : 'Waiting for confirmation from M-Pesa.'}</Text>}
              {p.status === 'failed' && <Text variant="small" color={c.soft}>This payment was not completed and is not part of your total.</Text>}
            </Card>
            <Card style={s.list}>{facts.map(([k, v], i) => (
              <Row key={k} last={i === facts.length - 1} title={v} detail={k} />
            ))}</Card>
            {p.status === 'paid' && <Loaded from={details} rows={1}>{d => (
              <ShareButton kind="primary" label="Download receipt" name={`Receipt ${p.receipt || p.reference}`} make={() => receiptHtml(p, d.head, d.holder)} />
            )}</Loaded>}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
