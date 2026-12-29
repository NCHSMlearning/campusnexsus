import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchInstitutions } from '../data/api';
import { fetchCourses, fetchPeople, fetchPlatformStats, setInstitutionStatus } from '../data/nurseiqApi';
import { roleLabel } from '../data/rules';
import { describeError, UserError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Card, Empty, Field, Hero, Loaded, Page, Pill, Row, s, Section, Text, Tile } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { useTheme } from '../ui/theme';
import { UpdateCard } from '../ui/UpdateCard';
import { Metric, Metrics } from './HomeScreen';

const count = (v: unknown) => v === null || v === undefined ? '–' : Number(v).toLocaleString('en-KE');

export function SuperHomeScreen() {
  const { profile } = useAccount();
  const nav = useNavigation<any>();
  const stats = useResource(`${profile.user_id}.platform`, fetchPlatformStats, 'Platform figures are available to the platform superadmin only.');
  const schools = useResource(`${profile.user_id}.institutions`, fetchInstitutions, 'Institutions could not be loaded.');
  const courses = useResource(`${profile.user_id}.courses`, fetchCourses, 'NurseIQ could not be loaded.');
  const all = [stats, schools, courses];
  const refresh = { refreshing: all.some(r => r.refreshing), refresh: async () => { await Promise.all(all.map(r => r.refresh())); } };
  const open = courses.data?.filter(x => x.open).length;
  return (
    <Page refresh={refresh}>
      <Hero eyebrow="Campus Nexus platform" title={`Welcome, ${profile.full_name.split(' ')[0] || 'Admin'}`} detail="Super Administrator" />
      <UpdateCard />
      <Loaded from={stats} rows={2}>{d => (
        <Metrics>
          <Metric icon="people" tone="brand" label="Accounts" value={count(d.total_users)} onPress={() => nav.navigate('Users')} />
          <Metric icon="checkmark-circle" tone="good" label="Active users" value={count(d.active_users)} onPress={() => nav.navigate('Users')} />
          <Metric icon="business" tone="brand" label="Institutions" value={count(schools.data?.length)} onPress={() => nav.navigate('Institutions')} />
          <Metric icon="bulb" tone="warn" label="NurseIQ courses open" value={count(open)} onPress={() => nav.navigate('NurseIQ')} />
        </Metrics>
      )}</Loaded>
      <Section title="Manage">
        <View style={s.tiles}>
          <Tile icon="bulb" tone="warn" title="NurseIQ" detail="Questions, price and trials" onPress={() => nav.navigate('NurseIQ')} />
          <Tile icon="business" title="Institutions" detail="Colleges and their status" onPress={() => nav.navigate('Institutions')} />
          <Tile icon="people" title="Users" detail="Find any account" onPress={() => nav.navigate('Users')} />
          <Tile icon="globe" tone="neutral" title="Web console" detail="Everything else" onPress={() => void openLink(portalUrl(profile.role))} />
        </View>
      </Section>
    </Page>
  );
}

export function InstitutionsScreen() {
  const { profile } = useAccount();
  const data = useResource(`${profile.user_id}.institutions`, fetchInstitutions, 'Institutions could not be loaded.');
  const change = (id: string, name: string, active: boolean) => Alert.alert(name,
    active ? 'Suspending stops this college from using Campus Nexus.' : 'Activate this college?', [
      { text: 'Cancel', style: 'cancel' },
      { text: active ? 'Suspend' : 'Activate', style: active ? 'destructive' : 'default', onPress: () => {
        setInstitutionStatus(id, active ? 'suspended' : 'active').then(data.refresh)
          .catch(e => Alert.alert('Not changed', e instanceof UserError ? e.message : describeError(e, 'Please try again.')));
      } },
    ]);
  return (
    <Page refresh={data}>
      <Loaded from={data}>{list => list.length ? <Card style={s.list}>{list.map((x, i) => (
        <Row key={x.id} last={i === list.length - 1} icon="business" title={x.name} detail={x.code && `School code ${x.code}`} onPress={() => change(x.id, x.name, x.status === 'active')}
          right={<Pill tone={x.status === 'active' ? 'good' : 'bad'} label={x.status.replace(/^\w/, v => v.toUpperCase()) || 'Unknown'} />} />
      ))}</Card> : <Empty icon="business" title="No institutions" detail="Colleges appear here." />}</Loaded>
    </Page>
  );
}

export function UsersScreen() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(query), 400); return () => clearTimeout(t); }, [query]);
  const data = useResource(`${profile.user_id}.people.${search}`, () => fetchPeople(search), 'The user list is available to the platform superadmin only.');
  return (
    <Page refresh={data}>
      <Field label="Find a user" value={query} onChangeText={setQuery} placeholder="Name, email or admission number" autoCapitalize="none" autoCorrect={false} />
      <Loaded from={data}>{list => list.length ? (
        <>
          <Text variant="small" color={c.soft}>{`Showing ${list.length} of ${count(list[0].total)}`}</Text>
          <Card style={s.list}>{list.map((x, i) => (
            <Row key={`${x.id}${i}`} last={i === list.length - 1} title={x.name} detail={[roleLabel(x.role), x.institution, x.email].filter(Boolean).join(' · ')}
              right={<Pill tone={x.state === 'active' ? 'good' : x.state === 'suspended' ? 'bad' : 'neutral'} label={x.state.replace(/_/g, ' ')} />} />
          ))}</Card>
        </>
      ) : <Empty icon="search" title="No users found" detail="Try another name or email." />}</Loaded>
    </Page>
  );
}
