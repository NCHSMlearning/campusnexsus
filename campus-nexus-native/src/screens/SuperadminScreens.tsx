import React from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../auth/AuthContext';
import { fetchInstitutions } from '../data/api';
import { fetchApplicants } from '../data/adminApi';
import { fetchCourses, fetchPlatformStats, fetchSignUps } from '../data/nurseiqApi';
import { useResource } from '../lib/useResource';
import { Card, Hero, Loaded, Page, Row, s, Section, Tile } from '../ui/kit';
import { openLink, portalUrl } from '../ui/links';
import { UpdateCard } from '../ui/UpdateCard';
import { Metric, Metrics } from './HomeScreen';

const count = (v: unknown) => v === null || v === undefined ? '–' : Number(v).toLocaleString('en-KE');

export function SuperHomeScreen() {
  const { profile } = useAccount();
  const nav = useNavigation<any>();
  const stats = useResource(`${profile.user_id}.platform`, fetchPlatformStats, 'Platform figures are available to the platform superadmin only.');
  const schools = useResource(`${profile.user_id}.institutions`, fetchInstitutions, 'Institutions could not be loaded.');
  const courses = useResource(`${profile.user_id}.courses`, fetchCourses, 'NurseIQ could not be loaded.');
  const signUps = useResource(`${profile.user_id}.signups`, async () => ({ list: await fetchSignUps() }), 'Sign-ups could not be loaded.');
  const applicants = useResource(`${profile.user_id}.applicants`, () => fetchApplicants(profile, true), 'Applications could not be loaded.');
  const nurseWaiting = signUps.data?.list?.filter(x => x.status === 'pending').length ?? 0;
  const all = [stats, schools, courses, signUps, applicants];
  const refresh = { refreshing: all.some(r => r.refreshing), refresh: async () => { await Promise.all(all.map(r => r.refresh())); } };
  const open = courses.data?.filter(x => x.open).length;
  return (
    <Page refresh={refresh}>
      <Hero eyebrow="Campus Nexus platform" title={`Welcome, ${profile.full_name.split(' ')[0] || 'Admin'}`} detail="Super Administrator" />
      <UpdateCard />
      {(nurseWaiting > 0 || !!applicants.data?.length) && (
        <Section title="Needs your approval">
          <Card style={s.list}>
            {nurseWaiting > 0 && <Row last={!applicants.data?.length} icon="bulb" tone="warn" title={`${nurseWaiting} NurseIQ ${nurseWaiting === 1 ? 'sign-up' : 'sign-ups'}`} detail="People who registered through NurseIQ" onPress={() => nav.navigate('NurseIQ', { area: 'signups' })} />}
            {!!applicants.data?.length && <Row last icon="person-add" title={`${applicants.data.length} college ${applicants.data.length === 1 ? 'application' : 'applications'}`} detail="Students and lecturers" onPress={() => nav.navigate('Approvals')} />}
          </Card>
        </Section>
      )}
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
          <Tile icon="bulb" tone="warn" title="NurseIQ" detail="Questions, sign-ups and price" onPress={() => nav.navigate('NurseIQ')} />
          <Tile icon="business" title="Institutions" detail="Add, edit and switch services" onPress={() => nav.navigate('Institutions')} />
          <Tile icon="people" title="Users" detail="Roles and suspension" onPress={() => nav.navigate('Users')} />
          <Tile icon="checkmark-done" tone="good" title="Approvals" detail="College applications" onPress={() => nav.navigate('Approvals')} />
          <Tile icon="ribbon" tone="warn" title="Marks approval" detail="Approve or reject marks" onPress={() => nav.navigate('MarksApproval')} />
          <Tile icon="megaphone" tone="good" title="Publish marks" detail="Release approved results" onPress={() => nav.navigate('PublishMarks')} />
          <Tile icon="list" title="Audit log" detail="Who did what" onPress={() => nav.navigate('Audit')} />
          <Tile icon="globe" tone="neutral" title="Web console" detail="Everything else" onPress={() => void openLink(portalUrl(profile.role))} />
        </View>
      </Section>
    </Page>
  );
}

