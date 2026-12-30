import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import { BILLING, Form, formFrom, formProblem, INSTITUTION_STATUS, MODULES, ROLES, slugFrom, SUBSCRIPTION, words } from '../data/admin';
import { Applicant, archiveAnnouncement, fetchApplicants, fetchPosted, loadInstitution, manageUser, postAnnouncement, reviewApplicant, saveInstitution } from '../data/adminApi';
import { fetchInstitutions } from '../data/api';
import { fetchPeople } from '../data/nurseiqApi';
import { dateKey, isSuperadmin, roleLabel, shortDate } from '../data/rules';
import { useResource } from '../lib/useResource';
import { Button, Card, Select, Empty, Field, Icon, Loaded, Notice, Page, Pill, Row, s, Section, Text } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useAction } from './NurseIqManager';

const day = (ms: number) => Number.isFinite(ms) ? shortDate(dateKey(ms)) : '';
const confirm = (title: string, message: string, label: string, run: () => void, destructive = false) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: label, style: destructive ? 'destructive' : 'default', onPress: run }]);

// ---------------------------------------------------------------- institutions
function InstitutionForm({ start, onDone }: { start: Form; onDone: (note: string | null) => void }) {
  const { c } = useTheme();
  const [f, setForm] = useState(start);
  const set = (x: Partial<Form>) => setForm(v => ({ ...v, ...x }));
  const [note, setNote] = useState('');
  const action = useAction(() => {});
  const problem = formProblem(f);
  const field = (label: string, key: keyof Form, more: object = {}) =>
    <Field label={label} value={f[key] as string} onChangeText={v => set({ [key]: v })} {...more} />;
  const save = () => void action.run(async () => { const result = await saveInstitution(f); setNote(result); onDone(result); });
  return (
    <>
      <Section title={f.id ? `Edit ${start.name}` : 'New institution'}>
        <Card style={{ gap: 12 }}>
          <Field label="Name" value={f.name} onChangeText={name => set({ name, slug: f.id || f.slug !== slugFrom(f.name) ? f.slug : slugFrom(name) })} />
          {field('Short name (e.g. NCHSM)', 'shortCode', { autoCapitalize: 'characters' })}
          {field('School code used to sign in (101 to 999)', 'schoolCode', { keyboardType: 'number-pad' })}
          {field('Web address name', 'slug', { autoCapitalize: 'none' })}
          {field('Type', 'type', { autoCapitalize: 'none' })}
        </Card>
      </Section>
      <Section title="Contacts">
        <Card style={{ gap: 12 }}>
          {field('Contact email', 'email', { autoCapitalize: 'none', keyboardType: 'email-address' })}
          {field('Phone', 'phone', { keyboardType: 'phone-pad' })}
          {field('Website', 'website', { autoCapitalize: 'none', placeholder: 'https://' })}
          {field('County', 'county')}
          {field('Physical address', 'physicalAddress')}
          {field('Postal address', 'postalAddress')}
          {field('Registration number', 'registrationNumber')}
        </Card>
      </Section>
      <Section title="Colours">
        <Card style={{ gap: 12 }}>
          {([['Main colour', 'primary'], ['Second colour', 'secondary']] as const).map(([label, key]) => (
            <View key={key} style={[s.inline, { alignItems: 'flex-end' }]}>
              <View style={{ width: 44, height: 44, borderRadius: 14, marginBottom: 3, borderWidth: 1, borderColor: c.line, backgroundColor: /^#[0-9a-f]{6}$/i.test(f[key]) ? f[key] : c.sunken }} />
              <View style={s.grow}>{field(label, key, { autoCapitalize: 'none' })}</View>
            </View>
          ))}
        </Card>
      </Section>
      <Section title="Status and subscription">
        <Card style={{ gap: 12 }}>
          <Select label="Status" options={INSTITUTION_STATUS.map(words)} value={words(f.status)} onChange={v => set({ status: v.toLowerCase() })} />
          {field('Plan', 'plan')}
          {field('Amount (KSh)', 'amount', { keyboardType: 'decimal-pad' })}
          <Select label="Billed" options={BILLING.map(words)} value={words(f.cycle)} onChange={v => set({ cycle: v.toLowerCase() })} />
          <Select label="Subscription" options={SUBSCRIPTION.map(words)} value={words(f.subscription)} onChange={v => set({ subscription: v.toLowerCase().replace(/ /g, '_') })} />
        </Card>
      </Section>
      <Section title={`Services switched on (${f.modules.length})`}>
        <Card style={s.list}>{MODULES.map((key, i) => {
          const on = f.modules.includes(key);
          return <Row key={key} last={i === MODULES.length - 1} title={words(key)} onPress={() => set({ modules: on ? f.modules.filter(m => m !== key) : [...f.modules, key] })}
            right={<Icon name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? c.good : c.soft} />} />;
        })}</Card>
      </Section>
      <Section title="Administrator">
        <Card style={{ gap: 12 }}>
          {!!start.saved.admin_email && <Text variant="small" color={c.soft}>{`Now: ${start.saved.admin_email}`}</Text>}
          {field(f.id ? 'Assign another administrator (email)' : 'Administrator email', 'adminEmail', { autoCapitalize: 'none', keyboardType: 'email-address' })}
          <Text variant="small" color={c.soft}>Leave empty to keep things as they are.</Text>
        </Card>
      </Section>
      {!!problem && <Text variant="small" color={c.bad}>{problem}</Text>}
      {action.note}
      {!!note && <Notice tone="good" icon="checkmark-circle">{note}</Notice>}
      <Button label={f.id ? 'Save changes' : 'Create institution'} busy={action.busy} disabled={!!problem}
        onPress={() => confirm(f.id ? 'Save changes?' : 'Create this institution?', f.name, 'Save', save)} />
      <Button kind="quiet" label="Cancel" onPress={() => onDone(null)} />
    </>
  );
}

export function InstitutionsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.institutions`, fetchInstitutions, 'Institutions could not be loaded.');
  const [form, setForm] = useState<Form | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const action = useAction(() => {});
  const open = (id: string) => void action.run(async () => { setDone(null); setForm(await loadInstitution(id)); });
  if (form) {
    return <Page key="form"><InstitutionForm key={form.id} start={form} onDone={note => { setForm(null); setDone(note); if (note) void data.refresh(); }} /></Page>;
  }
  return (
    <Page key="list" refresh={data}>
      {!!done && <Notice tone="good" icon="checkmark-circle">{done}</Notice>}
      {action.note}
      <Button icon="add" label="Add institution" onPress={() => { setDone(null); setForm(formFrom(null, [], null)); }} />
      {action.busy && <Text variant="small" color={c.soft}>Opening…</Text>}
      <Loaded from={data}>{list => list.length ? <Card style={s.list}>{list.map((x, i) => (
        <Row key={x.id} last={i === list.length - 1} icon="business" title={x.name} detail={[x.code && `School code ${x.code}`, 'tap to edit'].filter(Boolean).join(' · ')}
          onPress={() => open(x.id)} right={<Pill tone={x.status === 'active' ? 'good' : x.status === 'pending' ? 'warn' : 'bad'} label={words(x.status || 'unknown')} />} />
      ))}</Card> : <Empty icon="business" title="No institutions" detail="Add the first college." />}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- approvals
export function ApprovalsScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const everywhere = isSuperadmin(profile.role);
  const data = useResource(`${profile.user_id}.applicants`, () => fetchApplicants(profile, everywhere), 'Applications could not be loaded.');
  const schools = useResource(`${profile.user_id}.institutions`, fetchInstitutions, 'Institutions could not be loaded.');
  const action = useAction(data.refresh);
  const decide = (x: Applicant, decision: 'approve' | 'reject') => confirm(
    decision === 'approve' ? 'Approve this account?' : 'Reject this application?', `${x.name}\n${x.email}`, decision === 'approve' ? 'Approve' : 'Reject',
    () => void action.run(async () => { await reviewApplicant(x.id, decision); return decision === 'approve' ? `${x.name} can now sign in.` : `${x.name} was rejected.`; }),
    decision === 'reject');
  return (
    <Page refresh={data}>
      {action.note}
      <Loaded from={data}>{list => list.length ? (
        <>
          <Text variant="small" color={c.soft}>{`${list.length} waiting`}</Text>
          {list.map(x => (
            <Card key={x.id} style={{ gap: 10 }}>
              <View style={s.between}><Text variant="strong" style={s.grow}>{x.name}</Text><Pill tone="brand" label={roleLabel(x.role)} /></View>
              <Text variant="small" color={c.soft}>{[x.email, x.phone, x.detail].filter(Boolean).join('\n')}</Text>
              <Text variant="small" color={c.soft}>{[everywhere && schools.data?.find(i => i.id === x.institutionId)?.name, day(x.at) && `Applied ${day(x.at)}`].filter(Boolean).join(' · ')}</Text>
              <View style={s.tiles}>
                <View style={s.tile}><Button icon="checkmark" label="Approve" busy={action.busy} onPress={() => decide(x, 'approve')} /></View>
                <View style={s.tile}><Button kind="danger" label="Reject" disabled={action.busy} onPress={() => decide(x, 'reject')} /></View>
              </View>
            </Card>
          ))}
        </>
      ) : <Empty icon="checkmark-done" title="Nothing to approve" detail="New student and lecturer registrations appear here." />}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- announcements
export function AnnounceScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const data = useResource(`${profile.user_id}.posted`, () => fetchPosted(profile), 'Announcements could not be loaded.');
  const action = useAction(data.refresh);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [urgent, setUrgent] = useState(false);
  return (
    <Page refresh={data}>
      <Card style={{ gap: 12 }}>
        <Text variant="heading">New announcement</Text>
        <Field label="Title" value={title} onChangeText={setTitle} />
        <Field label="Message" value={message} onChangeText={setMessage} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
        <Select label="Importance" options={['Normal', 'Urgent']} value={urgent ? 'Urgent' : 'Normal'} onChange={v => setUrgent(v === 'Urgent')} />
        {action.note}
        <Button icon="send" label="Send to all students" busy={action.busy} disabled={!title.trim() || !message.trim()}
          onPress={() => confirm('Send this announcement?', `Every student of your institution will see “${title.trim()}”.`, 'Send',
            () => void action.run(async () => { await postAnnouncement(profile, title, message, urgent); setTitle(''); setMessage(''); setUrgent(false); return 'Announcement sent.'; }))} />
      </Card>
      <Loaded from={data}>{list => list.length ? (
        <Section title="Recent">{list.map(a => (
          <Card key={a.id} style={{ gap: 6 }}>
            <View style={s.between}><Text variant="strong" style={s.grow}>{a.title}</Text><Pill tone={!a.live ? 'neutral' : a.urgent ? 'bad' : 'good'} label={!a.live ? 'Not showing' : a.urgent ? 'Urgent' : 'Live'} /></View>
            <Text variant="small">{a.message}</Text>
            <View style={s.between}>
              <Text variant="small" color={c.soft}>{day(a.at)}</Text>
              {a.live && <Text variant="strong" color={c.bad} onPress={() => confirm('Remove this announcement?', a.title, 'Remove',
                () => void action.run(async () => { await archiveAnnouncement(profile, a.id); return 'Announcement removed.'; }), true)}>Remove</Text>}
            </View>
          </Card>
        ))}</Section>
      ) : null}</Loaded>
    </Page>
  );
}

// ---------------------------------------------------------------- users
type Person = Awaited<ReturnType<typeof fetchPeople>>[number];
function Account({ person, onClose, onChanged }: { person: Person; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { c } = useTheme();
  const action = useAction(onChanged);
  const suspended = person.state === 'suspended';
  const platform = ['superadmin', 'platform_operator'].includes(person.role);
  const waiting = person.state.includes('pending') && ['student', 'lecturer'].includes(person.role);
  const change = (title: string, label: string, run: () => Promise<string>, destructive = false) =>
    confirm(title, `${person.name}\n${person.email}`, label, () => void action.run(run), destructive);
  return (
    <Card style={{ gap: 12, borderWidth: 1.5, borderColor: c.brand }}>
      <View><Text variant="heading">{person.name}</Text><Text variant="small" color={c.soft}>{[person.email, roleLabel(person.role), person.institution].filter(Boolean).join('\n')}</Text></View>
      {action.note}
      {platform ? <Notice tone="brand" icon="shield-checkmark">Platform accounts are managed on the web console.</Notice>
        : !person.institutionId ? <Notice tone="brand" icon="information-circle">This account belongs to no institution. NurseIQ sign-ups are under NurseIQ, Sign-ups.</Notice>
          : (
            <>
              {waiting && <Button icon="checkmark" label="Approve account" busy={action.busy}
                onPress={() => change('Approve this account?', 'Approve', async () => { await reviewApplicant(person.id, 'approve'); return 'Approved.'; })} />}
              <Select label="Role" options={ROLES.map(roleLabel)} value={roleLabel(person.role)} disabled={action.busy}
                onChange={v => { const role = ROLES.find(r => roleLabel(r) === v); if (role && role !== person.role) change(`Change role to ${v}?`, 'Change', async () => { await manageUser(person.id, person.institutionId, 'set_role', role); return 'Role changed.'; }); }} />
              <Button kind={suspended ? 'primary' : 'danger'} label={suspended ? 'Reactivate account' : 'Suspend account'} busy={action.busy}
                onPress={() => change(suspended ? 'Reactivate this account?' : 'Suspend this account?', suspended ? 'Reactivate' : 'Suspend',
                  async () => { await manageUser(person.id, person.institutionId, 'set_status', suspended ? 'active' : 'suspended'); return suspended ? 'Reactivated.' : 'Suspended.'; }, !suspended)} />
            </>
          )}
      <Button kind="quiet" label="Close" onPress={onClose} />
    </Card>
  );
}

export function UsersScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(query), 400); return () => clearTimeout(t); }, [query]);
  const data = useResource(`${profile.user_id}.people.${search}`, () => fetchPeople(search), 'The user list is available to the platform superadmin only.');
  const chosen = data.data?.find(x => x.id === open);
  return (
    <Page refresh={data}>
      <Field label="Find a user" value={query} onChangeText={v => { setQuery(v); setOpen(''); }} placeholder="Name, email or admission number" autoCapitalize="none" autoCorrect={false} />
      {chosen && <Account key={chosen.id} person={chosen} onClose={() => setOpen('')} onChanged={data.refresh} />}
      <Loaded from={data}>{list => list.length ? (
        <>
          <Text variant="small" color={c.soft}>{`Showing ${list.length} of ${Number(list[0].total).toLocaleString('en-KE')}. Tap a person to manage them.`}</Text>
          <Card style={s.list}>{list.map((x, i) => (
            <Row key={`${x.id}${i}`} last={i === list.length - 1} title={x.name} detail={[roleLabel(x.role), x.institution, x.email].filter(Boolean).join(' · ')} onPress={() => setOpen(x.id)}
              right={<Pill tone={x.state === 'active' ? 'good' : x.state === 'suspended' ? 'bad' : 'neutral'} label={x.state.replace(/_/g, ' ')} />} />
          ))}</Card>
        </>
      ) : <Empty icon="search" title="No users found" detail="Try another name or email." />}</Loaded>
    </Page>
  );
}
