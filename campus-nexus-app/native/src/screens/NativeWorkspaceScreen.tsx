import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';

type Props = {
  user: User;
  profile: NativeProfile;
  institution: NativeInstitution;
  onSignOut: () => void;
};
type ModuleItem = { id: string; icon: string; title: string; description: string };

const normalizeRole = (value: unknown) => String(value || '').trim().toLowerCase().replace(/[\\s-]+/g, '_');
const roleLabels: Record<string, string> = {
  student: 'STUDENT', lecturer: 'LECTURER', staff: 'STAFF',
  hod: 'HEAD OF DEPARTMENT', head_of_department: 'HEAD OF DEPARTMENT',
  nursing_hod: 'HEAD OF DEPARTMENT', tvet_hod: 'HEAD OF DEPARTMENT',
  institution_admin: 'INSTITUTION ADMINISTRATOR', finance_officer: 'FINANCE OFFICER',
  superadmin: 'SUPERADMIN', super_admin: 'SUPERADMIN',
};
const moduleSets: Record<string, ModuleItem[]> = {
  student: [
    {id:'learning',icon:'📚',title:'My Learning',description:'Units, resources and assignments'},
    {id:'timetable',icon:'🗓️',title:'Timetable',description:'Classes, venues and upcoming sessions'},
    {id:'finance',icon:'💳',title:'Fees & Payments',description:'Fee statement and payment history'},
    {id:'examinations',icon:'📝',title:'Examinations',description:'Exam card, schedules and results'},
    {id:'attendance',icon:'📈',title:'Attendance',description:'Attendance and participation records'},
    {id:'research',icon:'🔬',title:'Research',description:'Projects and research submissions'},
  ],
  lecturer: [
    {id:'teaching',icon:'📚',title:'My Teaching',description:'Assigned units and class lists'},
    {id:'timetable',icon:'🗓️',title:'Teaching Timetable',description:'Your teaching schedule'},
    {id:'online-learning',icon:'💻',title:'Online Learning',description:'Resources, assignments and marking'},
    {id:'examinations',icon:'📝',title:'Examinations',description:'Assessments and examination workflows'},
    {id:'research',icon:'🔬',title:'Research',description:'Supervision and research projects'},
  ],
  hod: [
    {id:'hod-dashboard',icon:'📊',title:'HOD Dashboard',description:'Department performance and priorities'},
    {id:'staff',icon:'👥',title:'Staff & Students',description:'Department people and allocations'},
    {id:'programmes',icon:'🎓',title:'Programmes',description:'Academic programme oversight'},
    {id:'timetable',icon:'🗓️',title:'Timetabling',description:'Department teaching schedule'},
    {id:'research',icon:'🔬',title:'Research',description:'Department research oversight'},
    {id:'reports',icon:'📈',title:'Reports',description:'Department academic reports'},
  ],
  institution_admin: [
    {id:'institution-overview',icon:'🏫',title:'Institution Overview',description:'Institution operations and performance'},
    {id:'people',icon:'👥',title:'People & Access',description:'Students, lecturers and staff'},
    {id:'academics',icon:'🎓',title:'Academic Structure',description:'Programmes, intakes and semesters'},
    {id:'finance',icon:'💳',title:'Finance',description:'Fees, payments and reconciliation'},
    {id:'timetable',icon:'🗓️',title:'Timetabling',description:'Institution-wide schedules'},
    {id:'settings',icon:'⚙️',title:'Institution Settings',description:'Branding and configuration'},
  ],
  finance_officer: [
    {id:'finance-overview',icon:'💳',title:'Finance Overview',description:'Collections, balances and reconciliation'},
    {id:'payments',icon:'🧾',title:'Payments',description:'Verify and review student payments'},
    {id:'receipts',icon:'📄',title:'Receipts',description:'Payment receipts and records'},
    {id:'reports',icon:'📈',title:'Finance Reports',description:'Collections and outstanding balances'},
  ],
  superadmin: [
    {id:'platform-overview',icon:'🌐',title:'Platform Overview',description:'Global platform operations'},
    {id:'institutions',icon:'🏫',title:'Institutions',description:'Institution management'},
    {id:'accounts',icon:'👥',title:'Accounts & Roles',description:'Platform accounts and access'},
    {id:'analytics',icon:'📊',title:'Analytics',description:'Platform-wide activity'},
    {id:'security',icon:'🛡️',title:'Security',description:'Audit and security operations'},
  ],
  super_admin: [
    {id:'platform-overview',icon:'🌐',title:'Platform Overview',description:'Global platform operations'},
    {id:'institutions',icon:'🏫',title:'Institutions',description:'Institution management'},
    {id:'accounts',icon:'👥',title:'Accounts & Roles',description:'Platform accounts and access'},
    {id:'analytics',icon:'📊',title:'Analytics',description:'Platform-wide activity'},
    {id:'security',icon:'🛡️',title:'Security',description:'Audit and security operations'},
  ],
};
const formatNumber = (value: unknown) => Number(value || 0).toLocaleString();

export default function NativeWorkspaceScreen({ user, profile, institution, onSignOut }: Props) {
  const [verifiedProfile, setVerifiedProfile] = useState<NativeProfile>(profile);
  const [dashboard, setDashboard] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [openingModule, setOpeningModule] = useState<string | null>(null);
  const role = normalizeRole(verifiedProfile.role);
  const modules = useMemo(() => moduleSets[role] || [], [role]);

  async function load() {
    setError('');
    const { data, error: profileError } = await supabase.rpc('get_my_login_profile');
    if (profileError) throw new Error('Your secure account profile could not be refreshed.');
    const current = (Array.isArray(data) ? data[0] : data) as NativeProfile | null;
    if (!current?.user_id || current.user_id !== user.id) throw new Error('The verified account no longer matches this session. Sign in again.');
    if (normalizeRole(current.role) !== normalizeRole(profile.role)) throw new Error('Your account role has changed. Sign in again to refresh your access.');
    if (current.institution_id && current.institution_id !== institution.institution_id && !['superadmin','super_admin'].includes(normalizeRole(current.role))) {
      throw new Error('Your institution access has changed. Sign in again.');
    }
    if (!['active','approved'].includes(String(current.status || '').toLowerCase()) || current.login_enabled === false) {
      throw new Error('This account is no longer enabled for sign-in. Contact your institution administrator.');
    }
    setVerifiedProfile(current);
    if (normalizeRole(current.role) === 'student') {
      const { data: studentData, error: studentError } = await supabase.rpc('get_student_dashboard', { p_user_id: user.id });
      if (studentError) throw new Error('Your student overview is temporarily unavailable.');
      setDashboard(studentData || {});
    } else setDashboard(null);
  }

  useEffect(() => {
    let mounted = true;
    setBusy(true);
    load().catch(cause => { if (mounted) setError(cause instanceof Error ? cause.message : 'Workspace could not be loaded.'); })
      .finally(() => { if (mounted) setBusy(false); });
    return () => { mounted = false; };
  }, [user.id]);


  const portalRoutes: Record<string, string> = {
    student: 'https://campusnexus.co.ke/platform/student.html#dashboard',
    lecturer: 'https://campusnexus.co.ke/platform/lecturer.html',
    staff: 'https://campusnexus.co.ke/platform/lecturer.html',
    hod: 'https://campusnexus.co.ke/platform/hod',
    head_of_department: 'https://campusnexus.co.ke/platform/hod',
    nursing_hod: 'https://campusnexus.co.ke/platform/hod',
    tvet_hod: 'https://campusnexus.co.ke/platform/hod',
    institution_admin: 'https://campusnexus.co.ke/platform/institution-admin',
    finance_officer: 'https://campusnexus.co.ke/platform/finance/',
    superadmin: 'https://campusnexus.co.ke/platform/superadmin/',
    super_admin: 'https://campusnexus.co.ke/platform/superadmin/',
  };

  async function openModule(item: ModuleItem) {
    if (openingModule) return;
    const destination = portalRoutes[role];
    if (!destination) {
      Alert.alert('Portal unavailable', 'This account role does not have a configured Campus Nexus portal yet.');
      return;
    }
    setOpeningModule(item.id);
    try {
      const supported = await Linking.canOpenURL(destination);
      if (!supported) throw new Error('No browser is available to open this Campus Nexus service.');
      await Linking.openURL(destination);
    } catch (cause) {
      Alert.alert('Could not open service', cause instanceof Error ? cause.message : 'Please try again.');
    } finally {
      setOpeningModule(null);
    }
  }

  async function refresh() {
    setRefreshing(true);
    try { await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Refresh failed.'); }
    finally { setRefreshing(false); }
  }

  const name = String(verifiedProfile.full_name || user.email || 'Campus Nexus user').trim();
  const firstName = name.split(/\\s+/)[0] || 'there';
  const roleLabel = roleLabels[role] || role.replace(/_/g, ' ').toUpperCase();

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#67D6EC"/>}>
        <View style={styles.header}>
          <View><Text style={styles.brand}>CAMPUS <Text style={styles.brandAccent}>NEXUS</Text></Text><Text style={styles.headerCaption}>YOUR CAMPUS, CONNECTED</Text></View>
          <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.logout}><Text style={styles.logoutText}>Sign out</Text></Pressable>
        </View>
        <View style={styles.welcome}>
          <Text style={styles.eyebrow}>{roleLabel}</Text>
          <Text style={styles.greeting}>Welcome, {firstName}</Text>
          <Text style={styles.institution}>{institution.institution_name || 'Campus Nexus'} · Code {institution.school_code}</Text>
        </View>
        {busy ? <View style={styles.loading}><ActivityIndicator color="#56D2E9"/><Text style={styles.muted}>Verifying your secure workspace…</Text></View> : null}
        {!!error && <View style={styles.errorCard}><Text style={styles.errorTitle}>Workspace verification</Text><Text style={styles.errorText}>{error}</Text><Pressable onPress={refresh} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View>}
        {!busy && !error && role === 'student' && <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your student overview</Text>
          <View style={styles.metrics}>
            <View style={styles.metric}><Text style={styles.metricLabel}>Attendance</Text><Text style={styles.metricValue}>{dashboard?.attendance?.rate == null ? '—' : String(dashboard.attendance.rate)+'%'}</Text></View>
            <View style={styles.metric}><Text style={styles.metricLabel}>Registered units</Text><Text style={styles.metricValue}>{dashboard?.courses == null ? '—' : formatNumber(dashboard.courses)}</Text></View>
            <View style={styles.metric}><Text style={styles.metricLabel}>Resources</Text><Text style={styles.metricValue}>{dashboard?.resources == null ? '—' : formatNumber(dashboard.resources)}</Text></View>
            <View style={styles.metric}><Text style={styles.metricLabel}>Exam card units</Text><Text style={styles.metricValue}>{dashboard?.examCard?.approved == null ? '—' : formatNumber(dashboard.examCard.approved)}</Text></View>
          </View>
          <View style={styles.info}><Text style={styles.infoTitle}>Academic progress</Text><Text style={styles.infoText}>NurseIQ accuracy: {dashboard?.nurseiq?.accuracy ?? '—'}% · Questions: {dashboard?.nurseiq?.questions ?? '—'}</Text><Text style={styles.infoText}>Level: {dashboard?.xp?.level ?? '—'} · Points: {dashboard?.total_points ?? '—'}</Text></View>
        </View>}
        {!busy && !error && <View style={styles.section}>
          <Text style={styles.sectionTitle}>{role === 'student' ? 'Student services' : 'Your workspace'}</Text>
          <View style={styles.grid}>{modules.map(item => <Pressable key={item.id} onPress={() => { void openModule(item); }} disabled={!!openingModule} accessibilityRole="button" accessibilityLabel={'Open '+item.title} style={({pressed})=>[styles.module,pressed&&styles.pressed,!!openingModule&&openingModule!==item.id&&styles.moduleMuted]}>
            <Text style={styles.moduleIcon}>{item.icon}</Text><Text style={styles.moduleTitle}>{item.title}</Text><Text style={styles.moduleDescription}>{item.description}</Text><Text style={styles.moduleAction}>{openingModule===item.id?'Opening…':'Open service  →'}</Text>
          </Pressable>)}</View>
        </View>}
        <View style={styles.footer}><Text style={styles.footerText}>Secure institutional access · Existing Campus Nexus account · Existing Supabase data</Text></View>
      </ScrollView>
    </View>
  );
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#061A30'},content:{padding:20,paddingBottom:38},
  header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:28},
  brand:{fontSize:19,fontWeight:'900',letterSpacing:1,color:'#fff'},brandAccent:{color:'#62C4EF'},headerCaption:{fontSize:9,letterSpacing:1.4,color:'#8EACC5',marginTop:4,fontWeight:'800'},
  logout:{paddingHorizontal:13,paddingVertical:9,borderRadius:11,backgroundColor:'#123B5C',borderWidth:1,borderColor:'#6CCCE533'},logoutText:{fontSize:11,fontWeight:'800',color:'#BDEBFA'},
  welcome:{padding:21,borderRadius:21,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033'},eyebrow:{fontSize:10,fontWeight:'900',letterSpacing:1.5,color:'#79D8D9'},greeting:{fontSize:27,fontWeight:'900',color:'#fff',marginTop:9,letterSpacing:-.7},institution:{fontSize:12,color:'#BCD1E2',marginTop:7},
  section:{marginTop:25},sectionTitle:{fontSize:17,fontWeight:'900',color:'#fff',marginBottom:13},metrics:{flexDirection:'row',flexWrap:'wrap',gap:10},metric:{width:'48%',flexGrow:1,padding:15,borderRadius:15,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F022'},metricLabel:{fontSize:10,color:'#B8CFE0',fontWeight:'700'},metricValue:{fontSize:24,color:'#fff',fontWeight:'900',marginTop:8},
  info:{padding:16,borderRadius:15,backgroundColor:'#0D3B4C',marginTop:11},infoTitle:{fontSize:12,fontWeight:'900',color:'#B8F2EA'},infoText:{fontSize:11,color:'#D1E4ED',marginTop:6},
  grid:{flexDirection:'row',flexWrap:'wrap',gap:11},module:{width:'48%',flexGrow:1,minHeight:158,padding:15,borderRadius:16,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F02B'},pressed:{opacity:.82,transform:[{scale:.99}]},moduleMuted:{opacity:.65},moduleIcon:{fontSize:23},moduleTitle:{fontSize:13,fontWeight:'900',color:'#fff',marginTop:10},moduleDescription:{fontSize:10,lineHeight:15,color:'#B8CFE0',marginTop:5},moduleAction:{fontSize:10,fontWeight:'900',color:'#6FD5E5',marginTop:12},
  loading:{alignItems:'center',padding:24,gap:10},muted:{fontSize:11,color:'#AFC6D8'},errorCard:{padding:16,borderRadius:15,backgroundColor:'#472C3A',marginTop:18},errorTitle:{fontSize:13,fontWeight:'900',color:'#FFD7D7'},errorText:{fontSize:11,lineHeight:17,color:'#F3C4C4',marginTop:6},retry:{alignSelf:'flex-start',paddingHorizontal:15,paddingVertical:9,borderRadius:10,backgroundColor:'#7C3945',marginTop:11},retryText:{fontSize:11,fontWeight:'900',color:'#fff'},
  footer:{marginTop:28,alignItems:'center'},footerText:{fontSize:9,color:'#7897AF',textAlign:'center',lineHeight:15},
});
