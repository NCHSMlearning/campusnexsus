import 'react-native-url-polyfill/auto';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { createClient, Session } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://irahplkvocaakjxuisto.supabase.co';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: (key: string) => SecureStore.getItemAsync(key),
      setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
      removeItem: (key: string) => SecureStore.deleteItemAsync(key)
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false
  }
});

type Profile = {
  user_id: string;
  full_name?: string | null;
  email?: string | null;
  role?: string | null;
  institution_id?: string | null;
  status?: string | null;
  login_enabled?: boolean | null;
  two_factor_enabled?: boolean | null;
};
type Institution = { institution_id: string; school_code: string; institution_name?: string; name?: string; logo_url?: string; primary_color?: string };

const normalizeRole = (value: unknown) => String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const roleLabel = (role: string) => ({
  student: 'Student', lecturer: 'Lecturer', staff: 'Staff', hod: 'Head of Department',
  head_of_department: 'Head of Department', institution_admin: 'Institution Administrator',
  finance_officer: 'Finance Officer', superadmin: 'Super Administrator', super_admin: 'Super Administrator'
}[role] || role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));

function App() {
  const [schoolCode, setSchoolCode] = useState('');
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [needsOtp, setNeedsOtp] = useState(false);
  const [factorId, setFactorId] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(true);
  const [message, setMessage] = useState('');
  const [activeTab, setActiveTab] = useState('Home');

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (error || !data.session) { if (mounted) setBooting(false); return; }
      try {
        const { data: p, error: profileError } = await supabase.from('consolidated_user_profiles_table').select('*').eq('user_id', data.session.user.id).single();
        if (profileError || !p) throw profileError || new Error('Your user profile could not be loaded.');
        if (mounted) { setSession(data.session); setProfile(p as Profile); }
      } catch (e: any) {
        await supabase.auth.signOut();
        if (mounted) setMessage(e?.message || 'Please sign in again.');
      } finally { if (mounted) setBooting(false); }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!next && mounted) { setSession(null); setProfile(null); setNeedsOtp(false); }
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  const verifyInstitution = async () => {
    const code = schoolCode.trim();
    if (!/^\d{3}$/.test(code)) { setMessage('Enter your 3-digit institution code.'); return; }
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.rpc('resolve_institution_registration_context', { p_code: code, p_host: null });
      if (error) throw new Error('Institution verification is temporarily unavailable. Please retry.');
      const found = (Array.isArray(data) ? data[0] : data) as Institution | null;
      if (!found?.institution_id || String(found.school_code || '') !== code) throw new Error('That institution code was not recognised or the institution is inactive.');
      setInstitution(found);
      setMessage('');
    } catch (e: any) { setMessage(e?.message || 'Could not verify institution.'); }
    finally { setBusy(false); }
  };

  const completeLogin = async () => {
    if (!institution) { setMessage('Verify your institution code first.'); return; }
    if (!email.trim() || !password) { setMessage('Enter your email and password.'); return; }
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error || !data.user) throw new Error(error?.message || 'Sign-in failed.');
      const { data: p, error: pError } = await supabase.from('consolidated_user_profiles_table').select('*').eq('user_id', data.user.id).single();
      if (pError || !p) throw new Error('Your institutional profile could not be verified.');
      const linked = p as Profile;
      if (String(linked.institution_id || '') !== String(institution.institution_id)) throw new Error('This account does not belong to the selected institution.');
      if (!['active', 'approved'].includes(String(linked.status || '').toLowerCase()) || linked.login_enabled === false) throw new Error('Your account is awaiting institutional approval or has been disabled.');
      if (linked.two_factor_enabled) {
        const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors();
        if (factorError) throw new Error('Two-factor authentication could not be loaded.');
        const verified = factors?.totp?.find(f => f.status === 'verified');
        if (!verified) throw new Error('Two-factor authentication is enabled but no verified authenticator is available. Contact your institution administrator.');
        setFactorId(verified.id);
        setNeedsOtp(true);
        setMessage('Enter the current 6-digit code from your authenticator app.');
        return;
      }
      setSession(data.session); setProfile(linked); setPassword(''); setOtp('');
    } catch (e: any) {
      await supabase.auth.signOut();
      setMessage(e?.message || 'Sign-in failed. Please retry.');
    } finally { setBusy(false); }
  };

  const verifyOtp = async () => {
    if (!/^\d{6}$/.test(otp)) { setMessage('Enter the 6-digit authenticator code.'); return; }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: otp });
      if (error || !data) throw new Error(error?.message || 'The verification code was not accepted.');
      const { data: current } = await supabase.auth.getSession();
      const { data: p, error: pError } = await supabase.from('consolidated_user_profiles_table').select('*').eq('user_id', current.session?.user.id).single();
      if (pError || !p || String(p.institution_id || '') !== String(institution?.institution_id || '')) throw new Error('Your verified institutional profile could not be loaded.');
      setSession(current.session); setProfile(p as Profile); setNeedsOtp(false); setPassword(''); setOtp(''); setMessage('');
    } catch (e: any) { setMessage(e?.message || 'Two-factor verification failed.'); }
    finally { setBusy(false); }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null); setProfile(null); setInstitution(null); setNeedsOtp(false); setOtp(''); setPassword('');
  };

  const role = normalizeRole(profile?.role);
  const name = String(profile?.full_name || profile?.email || 'Campus Nexus user').split(' ')[0];
  const modules = useMemo(() => {
    if (['student'].includes(role)) return [
      ['My Learning', 'Units, learning materials and assignments', 'book-open'],
      ['Timetable', 'Classes, venues and lecturer sessions', 'calendar'],
      ['Examinations', 'Exam cards, schedules and results', 'clipboard'],
      ['Finance', 'Fees, balances and payment records', 'wallet'],
      ['Attendance', 'Class and clinical attendance', 'check'],
      ['Research', 'Projects, submissions and feedback', 'research']
    ];
    if (['lecturer','hod','head_of_department','nursing_hod','tvet_hod'].includes(role)) return [
      ['Teaching', 'Assigned units and student lists', 'book-open'],
      ['Online Learning', 'Resources, assignments and marking', 'laptop'],
      ['Timetable', 'Teaching sessions and availability', 'calendar'],
      ['Examinations', 'Assessment creation and marking', 'clipboard'],
      ['Research', 'Student projects and supervision', 'research'],
      ['Attendance', 'Class registers and reporting', 'check']
    ];
    if (['institution_admin','superadmin','super_admin','admin'].includes(role)) return [
      ['Institution Overview', 'Institution performance and activity', 'dashboard'],
      ['Users & Roles', 'Students, lecturers and staff access', 'users'],
      ['Academic Structure', 'Programmes, intakes and semesters', 'book-open'],
      ['Timetabling', 'Academic schedules and sessions', 'calendar'],
      ['Finance', 'Fees, payments and reconciliation', 'wallet'],
      ['Administration', 'Institution settings and permissions', 'settings']
    ];
    return [['My Profile', 'Account information and access', 'user'], ['Support', 'Contact Campus Nexus support', 'help']];
  }, [role]);

  const [dashboardData, setDashboardData] = useState<any>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState('');

  useEffect(() => {
    if (!session || role !== 'student') { setDashboardData(null); return; }
    let active = true;
    setDashboardLoading(true); setDashboardError('');
    supabase.rpc('get_student_dashboard', { p_user_id: session.user.id })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setDashboardData(data || {});
      })
      .catch((error: any) => { if (active) setDashboardError(error?.message || 'Student dashboard data could not be loaded.'); })
      .finally(() => { if (active) setDashboardLoading(false); });
    return () => { active = false; };
  }, [session?.user?.id, role]);

  if (booting) return <SafeAreaProvider><SafeAreaView style={s.center}><ActivityIndicator size="large" color="#16b8d2"/><Text style={s.muted}>Restoring your secure session…</Text></SafeAreaView></SafeAreaProvider>;

  return <SafeAreaProvider><SafeAreaView style={s.safe}>
    <StatusBar barStyle="light-content" backgroundColor="#07182c"/>
    {!session || !profile ? <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.authPage} keyboardShouldPersistTaps="handled">
        <View style={s.brandMark}><Text style={s.brandGlyph}>CN</Text></View>
        <Text style={s.brand}>CAMPUS <Text style={s.brandAccent}>NEXUS</Text></Text>
        <Text style={s.tagline}>Your institution. Your learning. One secure campus.</Text>
        <View style={s.authCard}>
          <Text style={s.eyebrow}>SECURE INSTITUTIONAL ACCESS</Text>
          <Text style={s.heading}>{needsOtp ? 'Verify it’s you' : institution ? 'Welcome back' : 'Choose your institution'}</Text>
          <Text style={s.subheading}>{needsOtp ? 'Use the code from your authenticator app.' : institution ? (institution.institution_name || institution.name || 'Institution verified') : 'Enter the 3-digit school code provided by your institution.'}</Text>
          {!institution && <><Text style={s.label}>INSTITUTION CODE</Text><TextInput value={schoolCode} onChangeText={v => setSchoolCode(v.replace(/\D/g, '').slice(0,3))} keyboardType="number-pad" maxLength={3} placeholder="e.g. 101" placeholderTextColor="#8796a8" style={s.input}/><TouchableOpacity disabled={busy} onPress={verifyInstitution} style={s.primary}><Text style={s.primaryText}>{busy ? 'VERIFYING…' : 'VERIFY INSTITUTION  →'}</Text></TouchableOpacity></>}
          {!!institution && !needsOtp && <><Text style={s.label}>EMAIL ADDRESS</Text><TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="name@institution.ac.ke" placeholderTextColor="#8796a8" style={s.input}/><Text style={s.label}>PASSWORD</Text><TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="Enter your password" placeholderTextColor="#8796a8" style={s.input}/><TouchableOpacity disabled={busy} onPress={completeLogin} style={s.primary}><Text style={s.primaryText}>{busy ? 'SIGNING IN…' : 'SIGN IN SECURELY  →'}</Text></TouchableOpacity><TouchableOpacity onPress={() => {setInstitution(null);setMessage('');}}><Text style={s.link}>Change institution</Text></TouchableOpacity></>}
          {needsOtp && <><Text style={s.label}>AUTHENTICATOR CODE</Text><TextInput value={otp} onChangeText={v => setOtp(v.replace(/\D/g,'').slice(0,6))} keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor="#8796a8" style={s.input}/><TouchableOpacity disabled={busy} onPress={verifyOtp} style={s.primary}><Text style={s.primaryText}>{busy ? 'VERIFYING…' : 'VERIFY & CONTINUE  →'}</Text></TouchableOpacity></>}
          {!!message && <Text style={s.message}>{message}</Text>}
        </View>
        <Text style={s.footer}>Protected access powered by Campus Nexus</Text>
      </ScrollView>
    </KeyboardAvoidingView> : <View style={s.flex}>
      <View style={s.topbar}><View><Text style={s.topBrand}>CAMPUS <Text style={s.brandAccent}>NEXUS</Text></Text><Text style={s.topSchool}>Institutional learning platform</Text></View><TouchableOpacity style={s.avatar} onPress={signOut}><Text style={s.avatarText}>{name.slice(0,1).toUpperCase()}</Text></TouchableOpacity></View>
      <ScrollView contentContainerStyle={s.homeContent}>
        <Text style={s.greeting}>Hello, {name} 👋</Text><Text style={s.role}>{roleLabel(role)}</Text>
        <View style={s.hero}><Text style={s.heroKicker}>YOUR CAMPUS, CONNECTED</Text><Text style={s.heroTitle}>Everything you need to move forward.</Text><Text style={s.heroBody}>Your secure native Campus Nexus experience is ready.</Text></View>
        {role === 'student' ? <View style={s.studentPanel}>
          <View style={s.sectionHead}><Text style={s.sectionTitle}>Your student overview</Text><Text style={s.sectionMeta}>Live account data</Text></View>
          {dashboardLoading ? <View style={s.dataState}><ActivityIndicator color="#42d0e2"/><Text style={s.dataHint}>Loading your academic information…</Text></View> : dashboardError ? <View style={s.dataState}><Text style={s.dataError}>Dashboard data is temporarily unavailable.</Text><Text style={s.dataHint}>{dashboardError}</Text><TouchableOpacity style={s.retry} onPress={() => { setDashboardData(null); setDashboardLoading(true); setDashboardError(''); supabase.rpc('get_student_dashboard',{p_user_id:session?.user.id}).then(({data,error})=>{if(error)throw error;setDashboardData(data||{});}).catch((e:any)=>setDashboardError(e?.message||'Please retry.')).finally(()=>setDashboardLoading(false)); }}><Text style={s.retryText}>Retry</Text></TouchableOpacity></View> : <>
            <View style={s.metricGrid}>
              <View style={s.metricCard}><Text style={s.metricLabel}>Attendance</Text><Text style={s.metricValue}>{dashboardData?.attendance?.rate == null ? '—' : String(dashboardData.attendance.rate)+'%'}</Text><Text style={s.metricHint}>{dashboardData?.attendance?.verified ?? 0} verified sessions</Text></View>
              <View style={s.metricCard}><Text style={s.metricLabel}>Registered units</Text><Text style={s.metricValue}>{dashboardData?.courses ?? '—'}</Text><Text style={s.metricHint}>From student dashboard</Text></View>
              <View style={s.metricCard}><Text style={s.metricLabel}>Learning resources</Text><Text style={s.metricValue}>{dashboardData?.resources ?? '—'}</Text><Text style={s.metricHint}>Available resources</Text></View>
              <View style={s.metricCard}><Text style={s.metricLabel}>Exam card units</Text><Text style={s.metricValue}>{dashboardData?.examCard?.approved ?? '—'}</Text><Text style={s.metricHint}>{dashboardData?.examCard?.eligible ? 'Eligible by registered units' : 'Check exam-card requirements'}</Text></View>
            </View>
            <View style={s.dataCard}><Text style={s.dataTitle}>Academic progress</Text><Text style={s.dataBody}>NurseIQ accuracy: {dashboardData?.nurseiq?.accuracy ?? '—'}%  ·  Questions: {dashboardData?.nurseiq?.questions ?? '—'}</Text><Text style={s.dataBody}>Current level: {dashboardData?.xp?.level ?? '—'}  ·  Points: {dashboardData?.total_points ?? '—'}</Text></View>
            <View style={s.dataCard}><Text style={s.dataTitle}>Announcements</Text><Text style={s.dataBody}>{dashboardData?.announcement || 'No new announcements at this time.'}</Text></View>
            <View style={s.dataCard}><Text style={s.dataTitle}>Upcoming examination</Text><Text style={s.dataBody}>{dashboardData?.exam?.title || 'No upcoming examination is currently listed.'}</Text></View>
          </>}
          <View style={s.sectionHead}><Text style={s.sectionTitle}>Student services</Text><Text style={s.sectionMeta}>{modules.length} services</Text></View>
        </View> : <View style={s.sectionHead}><Text style={s.sectionTitle}>Your workspace</Text><Text style={s.sectionMeta}>{modules.length} services</Text></View>}
        <View style={s.grid}>{modules.map(([title,desc,icon]) => <TouchableOpacity key={title} style={s.module} activeOpacity={0.82} onPress={() => Alert.alert(title, 'The native '+title+' workflow is being connected to the existing Campus Nexus services. Your website portal remains available while this module is migrated.')}><View style={s.moduleIcon}><Text style={s.moduleGlyph}>{({ 'book-open':'▤',calendar:'▦',clipboard:'✓',wallet:'◈',check:'✓',research:'⌕',laptop:'▣',dashboard:'◫',users:'♙',settings:'⚙',user:'◉',help:'?'} as Record<string,string>)[icon] || '•'}</Text></View><Text style={s.moduleTitle}>{title}</Text><Text style={s.moduleDesc}>{desc}</Text><Text style={s.moduleArrow}>Open  →</Text></TouchableOpacity>)}</View>
        <View style={s.notice}><Text style={s.noticeTitle}>Your data stays connected</Text><Text style={s.noticeBody}>Campus Nexus uses your existing institutional account and backend permissions. Native module migration will not create a separate student or staff account.</Text></View>
        <TouchableOpacity style={s.logout} onPress={signOut}><Text style={s.logoutText}>Sign out securely</Text></TouchableOpacity>
      </ScrollView>
      <View style={s.bottom}><Text style={s.bottomActive}>⌂  Home</Text><Text style={s.bottomItem}>▦  Services</Text><Text style={s.bottomItem}>◉  Profile</Text></View>
    </View>}
  </SafeAreaView></SafeAreaProvider>;
}

const s = StyleSheet.create({
  studentPanel:{gap:12},dataState:{padding:18,backgroundColor:'#10263d',borderRadius:16,alignItems:'center',gap:10},dataHint:{color:'#9db5c8',fontSize:12,textAlign:'center'},dataError:{color:'#ffb4a9',fontWeight:'800'},retry:{paddingHorizontal:18,paddingVertical:10,backgroundColor:'#16465e',borderRadius:10},retryText:{color:'#fff',fontWeight:'800'},metricGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},metricCard:{width:'48%',flexGrow:1,minHeight:112,padding:14,backgroundColor:'#10263d',borderRadius:15,borderWidth:1,borderColor:'#1d3c55'},metricLabel:{color:'#9db5c8',fontSize:11,fontWeight:'700'},metricValue:{color:'#fff',fontSize:27,fontWeight:'900',marginTop:9},metricHint:{color:'#8ca7bc',fontSize:10,marginTop:4},dataCard:{padding:15,backgroundColor:'#10263d',borderRadius:15,borderWidth:1,borderColor:'#1d3c55',gap:7},dataTitle:{color:'#fff',fontSize:14,fontWeight:'800'},dataBody:{color:'#a9bfd0',fontSize:12,lineHeight:19},
  safe:{flex:1,backgroundColor:'#07182c'},flex:{flex:1},center:{flex:1,alignItems:'center',justifyContent:'center',gap:14,backgroundColor:'#07182c'},muted:{color:'#a8bacb'},
  authPage:{flexGrow:1,justifyContent:'center',alignItems:'center',paddingHorizontal:22,paddingVertical:38,backgroundColor:'#07182c'},
  brandMark:{width:68,height:68,borderRadius:22,backgroundColor:'#102d48',borderWidth:1,borderColor:'#1b6c83',alignItems:'center',justifyContent:'center',marginBottom:16},brandGlyph:{color:'#61e1ee',fontWeight:'900',fontSize:23,letterSpacing:-1},
  brand:{fontSize:27,fontWeight:'900',letterSpacing:1.2,color:'#fff'},brandAccent:{color:'#42d0e2'},tagline:{color:'#9db5c8',fontSize:12,marginTop:9,marginBottom:28,textAlign:'center'},
  authCard:{width:'100%',maxWidth:480,padding:24,borderRadius:25,backgroundColor:'#fff'},eyebrow:{fontSize:9,fontWeight:'900',letterSpacing:1.5,color:'#0b829b'},heading:{fontSize:25,fontWeight:'900',color:'#10263b',marginTop:10},subheading:{fontSize:12,color:'#6a7b8d',lineHeight:19,marginTop:7,marginBottom:22},
  label:{fontSize:10,fontWeight:'800',letterSpacing:1,color:'#42586b',marginBottom:8,marginTop:12},input:{height:54,borderWidth:1,borderColor:'#d8e2e9',borderRadius:13,paddingHorizontal:15,color:'#10263b',fontSize:15,backgroundColor:'#f8fafc'},
  primary:{height:54,alignItems:'center',justifyContent:'center',borderRadius:13,backgroundColor:'#087f9a',marginTop:18},primaryText:{color:'#fff',fontSize:12,fontWeight:'900',letterSpacing:.5},link:{textAlign:'center',color:'#087f9a',fontSize:12,fontWeight:'700',marginTop:17},message:{color:'#b42318',fontSize:12,lineHeight:18,marginTop:14},footer:{color:'#7992a8',fontSize:10,marginTop:24},
  topbar:{height:72,backgroundColor:'#0b2239',paddingHorizontal:20,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:1,borderBottomColor:'#17364f'},topBrand:{fontSize:15,fontWeight:'900',letterSpacing:.8,color:'#fff'},topSchool:{fontSize:10,color:'#8ea9bc',marginTop:4},avatar:{width:40,height:40,borderRadius:20,backgroundColor:'#0b7891',alignItems:'center',justifyContent:'center'},avatarText:{color:'#fff',fontSize:17,fontWeight:'900'},
  homeContent:{padding:20,paddingBottom:32,backgroundColor:'#f2f6f9'},greeting:{fontSize:25,fontWeight:'900',color:'#12283d',marginTop:5},role:{fontSize:12,color:'#0b819a',fontWeight:'800',marginTop:5},
  hero:{padding:21,borderRadius:21,backgroundColor:'#0b2b46',marginTop:20,overflow:'hidden'},heroKicker:{fontSize:9,color:'#5ad8e8',fontWeight:'900',letterSpacing:1.5},heroTitle:{fontSize:23,lineHeight:29,color:'#fff',fontWeight:'900',marginTop:10},heroBody:{fontSize:11,lineHeight:18,color:'#b2c9d8',marginTop:8},
  sectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:25,marginBottom:13},sectionTitle:{fontSize:17,fontWeight:'900',color:'#142b40'},sectionMeta:{fontSize:10,color:'#7b8c9a'},
  grid:{flexDirection:'row',flexWrap:'wrap',gap:11},module:{width:'48%',flexGrow:1,minHeight:160,backgroundColor:'#fff',borderWidth:1,borderColor:'#e0e8ed',borderRadius:17,padding:14},moduleIcon:{width:34,height:34,borderRadius:11,backgroundColor:'#e4f6f8',alignItems:'center',justifyContent:'center'},moduleGlyph:{fontSize:19,color:'#087f9a',fontWeight:'800'},moduleTitle:{fontSize:13,fontWeight:'900',color:'#142b40',marginTop:12},moduleDesc:{fontSize:10,lineHeight:15,color:'#778896',marginTop:5},moduleArrow:{fontSize:10,color:'#087f9a',fontWeight:'800',marginTop:10},
  notice:{padding:16,backgroundColor:'#e5f4f7',borderRadius:15,marginTop:19},noticeTitle:{fontSize:12,fontWeight:'900',color:'#075b70'},noticeBody:{fontSize:10,lineHeight:16,color:'#456879',marginTop:5},logout:{alignSelf:'center',padding:15,marginTop:12},logoutText:{fontSize:12,color:'#b13d4a',fontWeight:'800'},
  bottom:{height:62,backgroundColor:'#fff',borderTopWidth:1,borderTopColor:'#e0e8ed',flexDirection:'row',alignItems:'center',justifyContent:'space-around'},bottomActive:{fontSize:11,color:'#087f9a',fontWeight:'900'},bottomItem:{fontSize:11,color:'#718392'}
});
export default App;
