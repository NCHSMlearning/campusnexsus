import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import NativeNurseIQScreen from './NativeNurseIQScreen';
import NativeLearningScreen from './NativeLearningScreen';
import NativeExamScreen from './NativeExamScreen';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';

type Props = { user: User; profile: NativeProfile; institution: NativeInstitution; initialTab?: 'home'|'lms'|'exams'|'nurseiq'; onSignOut: () => void };
type Tab = 'home' | 'lms' | 'exams' | 'nurseiq' | 'profile';
type ModuleItem = { id: string; icon: string; title: string; description: string; url?: string };
const normalizeRole = (value: unknown) => String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const roleLabels: Record<string,string> = {
 student:'STUDENT', lecturer:'LECTURER', staff:'STAFF', hod:'HEAD OF DEPARTMENT',
 head_of_department:'HEAD OF DEPARTMENT', nursing_hod:'HEAD OF DEPARTMENT', tvet_hod:'HEAD OF DEPARTMENT',
 institution_admin:'INSTITUTION ADMINISTRATOR', finance_officer:'FINANCE OFFICER', superadmin:'SUPERADMIN', super_admin:'SUPERADMIN'
};
const moduleSets: Record<string,ModuleItem[]> = {
 student:[
  {id:'lms',icon:'▤',title:'LMS Login',description:'Learning materials, assignments and classes',url:'https://campusnexus.co.ke/platform/login.html'},
  {id:'exams',icon:'✎',title:'Examination Login',description:'Secure examination access and exam services',url:'https://campusnexus.co.ke/examlogin.html'},
  {id:'nurseiq',icon:'✦',title:'Nurse IQ',description:'FQE, skills and clinical revision'},
  {id:'attendance',icon:'◷',title:'Attendance',description:'Your attendance and participation records',url:'https://campusnexus.co.ke/platform/student.html#attendance'},
  {id:'finance',icon:'▣',title:'Fees & Payments',description:'Fee statement and payment history',url:'https://campusnexus.co.ke/platform/student.html#finance'},
  {id:'timetable',icon:'▦',title:'Timetable',description:'Classes, venues and upcoming sessions',url:'https://campusnexus.co.ke/platform/student.html#timetable'}
 ],
 lecturer:[
  {id:'teaching',icon:'▤',title:'My Teaching',description:'Assigned units and class lists',url:'https://campusnexus.co.ke/platform/lecturer.html'},
  {id:'learning',icon:'⌘',title:'Online Learning',description:'Resources, assignments and marking',url:'https://campusnexus.co.ke/platform/lecturer.html'},
  {id:'exams',icon:'✎',title:'Examinations',description:'Assessments and examination workflows',url:'https://campusnexus.co.ke/platform/lecturerexams/'},
  {id:'research',icon:'⌕',title:'Research',description:'Supervision and research projects',url:'https://campusnexus.co.ke/platform/lecturer.html'}
 ],
 hod:[
  {id:'hod',icon:'▦',title:'HOD Dashboard',description:'Department performance and priorities',url:'https://campusnexus.co.ke/platform/hod'},
  {id:'people',icon:'♙',title:'Staff & Students',description:'Department people and allocations',url:'https://campusnexus.co.ke/platform/hod'},
  {id:'timetable',icon:'▤',title:'Timetabling',description:'Department teaching schedule',url:'https://campusnexus.co.ke/platform/hod'}
 ],
 institution_admin:[
  {id:'overview',icon:'⌂',title:'Institution Overview',description:'Institution operations and performance',url:'https://campusnexus.co.ke/platform/institution-admin'},
  {id:'people',icon:'♙',title:'People & Access',description:'Students, lecturers and staff',url:'https://campusnexus.co.ke/platform/institution-admin'},
  {id:'academics',icon:'⌘',title:'Academic Structure',description:'Programmes, intakes and semesters',url:'https://campusnexus.co.ke/platform/institution-admin'}
 ],
 finance_officer:[
  {id:'finance',icon:'▣',title:'Finance Overview',description:'Collections and reconciliation',url:'https://campusnexus.co.ke/platform/finance/'},
  {id:'payments',icon:'▤',title:'Payments',description:'Verify and review student payments',url:'https://campusnexus.co.ke/platform/finance/'}
 ],
 superadmin:[
  {id:'platform',icon:'◎',title:'Platform Overview',description:'Global platform operations',url:'https://campusnexus.co.ke/platform/superadmin/'},
  {id:'institutions',icon:'⌂',title:'Institutions',description:'Institution management',url:'https://campusnexus.co.ke/platform/superadmin/'}
 ],
 super_admin:[
  {id:'platform',icon:'◎',title:'Platform Overview',description:'Global platform operations',url:'https://campusnexus.co.ke/platform/superadmin/'},
  {id:'institutions',icon:'⌂',title:'Institutions',description:'Institution management',url:'https://campusnexus.co.ke/platform/superadmin/'}
 ]
};
const number = (value: unknown) => Number(value || 0).toLocaleString();

export default function NativeWorkspaceScreen({user,profile,institution,initialTab='home',onSignOut}:Props) {
 const [verifiedProfile,setVerifiedProfile]=useState<NativeProfile>(profile);
 const [dashboard,setDashboard]=useState<any>(null);
 const [busy,setBusy]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [tab,setTab]=useState<Tab>(initialTab);
 const role=normalizeRole(verifiedProfile.role);
 const modules=useMemo(()=>moduleSets[role]||[],[role]);
 const name=String(verifiedProfile.full_name||user.email||'Campus Nexus user').trim();
 const firstName=name.split(/\s+/)[0]||'there';
 const roleLabel=roleLabels[role]||role.replace(/_/g,' ').toUpperCase();

 const load=useCallback(async()=>{
  setError('');setNotice('');
  const {data,error:profileError}=await supabase.rpc('get_my_login_profile');
  if(profileError)throw new Error('Your secure account profile could not be refreshed.');
  const current=(Array.isArray(data)?data[0]:data) as NativeProfile|null;
  if(!current?.user_id||current.user_id!==user.id)throw new Error('The verified account no longer matches this session. Sign in again.');
  if(normalizeRole(current.role)!==normalizeRole(profile.role))throw new Error('Your account role has changed. Sign in again to refresh your access.');
  if(current.institution_id&&current.institution_id!==institution.institution_id&&!['superadmin','super_admin'].includes(normalizeRole(current.role)))throw new Error('Your institution access has changed. Sign in again.');
  if(!['active','approved'].includes(String(current.status||'').toLowerCase())||current.login_enabled===false)throw new Error('This account is no longer enabled for sign-in. Contact your institution administrator.');
  // The login-profile RPC intentionally returns a minimal security profile. Load only this user's
  // academic scope fields through the existing own-profile RLS policy for native LMS/Nurse IQ.
  const {data:academicProfile,error:academicError}=await supabase.from('consolidated_user_profiles_table')
   .select('program,department,intake_year,intake_month,admission_year,admission_number,block,current_block,year_of_study,current_semester,semester,current_term,term,academic_year,current_academic_year')
   .eq('user_id',user.id).eq('institution_id',institution.institution_id).maybeSingle();
  if(academicError)throw new Error('Your academic profile could not be loaded securely.');
  const enrichedProfile={...current,...(academicProfile||{})} as NativeProfile;
  setVerifiedProfile(enrichedProfile);
  const currentRole=normalizeRole(current.role);
  if(currentRole!=='student'&&(initialTab==='lms'||initialTab==='exams'||initialTab==='nurseiq')){setTab('home');setNotice('The native LMS, examination and Nurse IQ workspaces are currently available to student accounts. Your staff services remain available in your workspace.');}
  else if(initialTab==='lms'||initialTab==='exams'){
   const {data:portalAccess,error:portalError}=await supabase.rpc('check_institution_portal_login',{p_school_code:String(institution.school_code),p_product:initialTab});
   if(portalError||!portalAccess?.enabled){setTab('home');setNotice(portalAccess?.message||(initialTab==='lms'?'LMS login is currently disabled for this institution.':'Examination login is currently disabled for this institution.'));}
  }
  if(currentRole==='student'){
   const {data:studentData,error:studentError}=await supabase.rpc('get_student_dashboard',{p_user_id:user.id});
   setDashboard(studentError?{}:(studentData||{}));
  }else setDashboard(null);
 },[user.id,profile.role,institution.institution_id,institution.school_code,initialTab]);

 useEffect(()=>{let mounted=true;setBusy(true);load().catch(cause=>{if(mounted)setError(cause instanceof Error?cause.message:'Workspace could not be loaded.');}).finally(()=>{if(mounted)setBusy(false);});return()=>{mounted=false;};},[load]);
 async function refresh(){setRefreshing(true);try{await load();}catch(cause){setError(cause instanceof Error?cause.message:'Refresh failed.');}finally{setRefreshing(false);}}
 async function openModule(item:ModuleItem){
  if(item.id==='nurseiq'){setTab('nurseiq');return;}
  if(!item.url){setNotice('This service is not configured yet.');return;}
  try{
   if(item.id==='lms'||item.id==='exams'){
    const {data,error:accessError}=await supabase.rpc('check_institution_portal_login',{p_school_code:String(institution.school_code),p_product:item.id});
    if(accessError)throw new Error('Institution portal availability could not be verified. Please try again.');
    if(!data?.enabled){setTab('home');setNotice(data?.message||(item.id==='lms'?'LMS login is currently disabled for this institution.':'Examination login is currently disabled for this institution.'));return;}
    if(item.id==='lms'){setTab('lms');return;}
    if(item.id==='exams'){setTab('exams');return;}
   }
   await Linking.openURL(item.url);
  }catch(cause){setNotice(cause instanceof Error?cause.message:'The service could not be opened. Check your connection and try again.');}
 }
 const isStudent=role==='student';
 return <View style={styles.screen}>
  <View style={styles.topbar}>
   <View><Text style={styles.brand}>CAMPUS <Text style={styles.brandAccent}>NEXUS</Text></Text><Text style={styles.caption}>YOUR CAMPUS, CONNECTED</Text></View>
   <View style={styles.tenantPill}><View style={styles.onlineDot}/><Text style={styles.tenantText}>{institution.school_code}</Text></View>
  </View>
  {busy?<View style={styles.loading}><ActivityIndicator color="#65D5E8"/><Text style={styles.muted}>Verifying your secure account and academic access…</Text></View>:error?<View style={styles.errorCard}><Text style={styles.errorTitle}>Workspace verification</Text><Text style={styles.errorText}>{error}</Text><Pressable onPress={refresh} style={styles.retry}><Text style={styles.retryText}>Retry verification</Text></Pressable></View>:tab==='lms'&&isStudent?<NativeLearningScreen user={user} profile={verifiedProfile} institution={institution}/>:tab==='exams'&&isStudent?<NativeExamScreen user={user} profile={verifiedProfile} institution={institution}/>:tab==='nurseiq'&&isStudent?<NativeNurseIQScreen user={user} profile={verifiedProfile} institution={institution}/>:tab==='profile'?<ScrollView contentContainerStyle={styles.body}>
   <Text style={styles.pageTitle}>Your account</Text><View style={styles.profileCard}><View style={styles.avatar}><Text style={styles.avatarText}>{firstName.slice(0,1).toUpperCase()}</Text></View><Text style={styles.profileName}>{name}</Text><Text style={styles.profileRole}>{roleLabel}</Text><View style={styles.profileDivider}/><Text style={styles.detailLabel}>INSTITUTION</Text><Text style={styles.detailValue}>{institution.institution_name||'Campus Nexus'}</Text><Text style={styles.detailLabel}>INSTITUTION CODE</Text><Text style={styles.detailValue}>{institution.school_code}</Text><Text style={styles.detailLabel}>ACCOUNT EMAIL</Text><Text style={styles.detailValue}>{user.email||verifiedProfile.email||'—'}</Text></View><Pressable onPress={onSignOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out securely</Text></Pressable>
  </ScrollView>:<ScrollView contentContainerStyle={styles.body} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#6946C8"/>}>
   <View style={styles.hero}><Text style={styles.heroEyebrow}>{roleLabel}</Text><Text style={styles.heroTitle}>Good day, {firstName}</Text><Text style={styles.heroSub}>{institution.institution_name||'Campus Nexus'} · Institution {institution.school_code}</Text></View>
   {busy?<View style={styles.loading}><ActivityIndicator color="#65D5E8"/><Text style={styles.muted}>Verifying your secure workspace…</Text></View>:null}
   {!!error&&<View style={styles.errorCard}><Text style={styles.errorTitle}>Workspace verification</Text><Text style={styles.errorText}>{error}</Text><Pressable onPress={refresh} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View>}
   {!!notice&&<View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View>}
   {!busy&&!error&&isStudent?<><View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Your overview</Text><Text style={styles.sectionHint}>Live academic snapshot</Text></View><View style={styles.metrics}><View style={styles.metric}><Text style={styles.metricLabel}>Attendance</Text><Text style={styles.metricValue}>{dashboard?.attendance?.rate==null?'—':String(dashboard.attendance.rate)+'%'}</Text></View><View style={styles.metric}><Text style={styles.metricLabel}>Registered units</Text><Text style={styles.metricValue}>{dashboard?.courses==null?'—':number(dashboard.courses)}</Text></View><View style={styles.metric}><Text style={styles.metricLabel}>Resources</Text><Text style={styles.metricValue}>{dashboard?.resources==null?'—':number(dashboard.resources)}</Text></View><View style={styles.metric}><Text style={styles.metricLabel}>Exam card units</Text><Text style={styles.metricValue}>{dashboard?.examCard?.approved==null?'—':number(dashboard.examCard.approved)}</Text></View></View><Pressable onPress={()=>setTab('nurseiq')} style={styles.nurseBanner}><View style={styles.nurseIcon}><Text style={styles.nurseIconText}>✦</Text></View><View style={styles.nurseCopy}><Text style={styles.nurseTitle}>Nurse IQ</Text><Text style={styles.nurseSub}>FQE · Skills · Clinical revision</Text></View><Text style={styles.nurseArrow}>›</Text></Pressable></>:null}
   {!busy&&!error?<><View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{isStudent?'Campus services':'Your workspace'}</Text><Text style={styles.sectionHint}>Quick access</Text></View><View style={styles.moduleGrid}>{modules.map(item=><Pressable key={item.id} onPress={()=>{void openModule(item);}} style={({pressed})=>[styles.module,pressed&&styles.pressed,item.id==='nurseiq'&&styles.nurseModule]}><View style={[styles.moduleIcon,{backgroundColor:item.id==='nurseiq'?'#EEE9FC':'#EEF3FA'}]}><Text style={[styles.moduleGlyph,item.id==='nurseiq'&&{color:'#6E50C5'}]}>{item.icon}</Text></View><Text style={styles.moduleTitle}>{item.title}</Text><Text style={styles.moduleDescription}>{item.description}</Text><Text style={styles.moduleAction}>Open service  ›</Text></Pressable>)}</View></>:null}
   <Text style={styles.footer}>Secure institutional access · Existing Campus Nexus account · Existing Supabase data</Text>
  </ScrollView>}
  {isStudent?<View style={styles.bottomNav}><Pressable onPress={()=>setTab('home')} style={styles.navItem}><Text style={[styles.navIcon,tab==='home'&&styles.navActive]}>⌂</Text><Text style={[styles.navLabel,tab==='home'&&styles.navActive]}>Home</Text></Pressable><Pressable onPress={()=>{void openModule(modules.find(m=>m.id==='lms')!);}} style={styles.navItem}><Text style={styles.navIcon}>▤</Text><Text style={styles.navLabel}>LMS</Text></Pressable><Pressable onPress={()=>setTab('nurseiq')} style={styles.navItem}><View style={[styles.nurseNav,tab==='nurseiq'&&styles.nurseNavActive]}><Text style={styles.nurseNavText}>✦</Text></View><Text style={[styles.navLabel,tab==='nurseiq'&&styles.navActive]}>Nurse IQ</Text></Pressable><Pressable onPress={()=>{void openModule(modules.find(m=>m.id==='exams')!);}} style={styles.navItem}><Text style={styles.navIcon}>✎</Text><Text style={styles.navLabel}>Exams</Text></Pressable><Pressable onPress={()=>setTab('profile')} style={styles.navItem}><Text style={[styles.navIcon,tab==='profile'&&styles.navActive]}>♙</Text><Text style={[styles.navLabel,tab==='profile'&&styles.navActive]}>Profile</Text></Pressable></View>:null}
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#F5F7FB'},topbar:{height:66,backgroundColor:'#071F3B',paddingHorizontal:19,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},brand:{fontSize:17,fontWeight:'900',letterSpacing:1,color:'#fff'},brandAccent:{color:'#69D3E8'},caption:{fontSize:8,letterSpacing:1.5,color:'#9AB2C8',marginTop:3,fontWeight:'800'},tenantPill:{paddingHorizontal:12,paddingVertical:7,borderRadius:12,backgroundColor:'#123B5C',flexDirection:'row',alignItems:'center',gap:7},onlineDot:{width:6,height:6,borderRadius:3,backgroundColor:'#52D5B4'},tenantText:{fontSize:10,fontWeight:'900',color:'#E5F6FF'},body:{padding:18,paddingBottom:30},hero:{padding:19,borderRadius:19,backgroundColor:'#0B2D4B',marginBottom:20},heroEyebrow:{fontSize:9,fontWeight:'900',letterSpacing:1.5,color:'#7EE1D7'},heroTitle:{fontSize:25,fontWeight:'900',color:'#fff',marginTop:8,letterSpacing:-.7},heroSub:{fontSize:11,color:'#BBD1E2',marginTop:6},sectionHeading:{flexDirection:'row',alignItems:'baseline',justifyContent:'space-between',marginTop:3,marginBottom:11},sectionTitle:{fontSize:16,fontWeight:'900',color:'#1C2942'},sectionHint:{fontSize:10,color:'#8792A4'},metrics:{flexDirection:'row',flexWrap:'wrap',gap:9},metric:{width:'48%',flexGrow:1,padding:14,borderRadius:14,backgroundColor:'#fff',borderWidth:1,borderColor:'#E9EDF3'},metricLabel:{fontSize:10,fontWeight:'700',color:'#738096'},metricValue:{fontSize:23,fontWeight:'900',color:'#24304A',marginTop:7},nurseBanner:{marginTop:14,backgroundColor:'#EDE8FA',borderWidth:1,borderColor:'#DCD3F5',borderRadius:16,padding:14,flexDirection:'row',alignItems:'center',gap:12},nurseIcon:{width:42,height:42,borderRadius:13,backgroundColor:'#DCD3F5',alignItems:'center',justifyContent:'center'},nurseIconText:{fontSize:24,color:'#6946C8'},nurseCopy:{flex:1},nurseTitle:{fontSize:14,fontWeight:'900',color:'#30225B'},nurseSub:{fontSize:10,color:'#756A95',marginTop:3},nurseArrow:{fontSize:24,color:'#6946C8'},moduleGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},module:{width:'48%',flexGrow:1,minHeight:145,padding:13,borderRadius:15,backgroundColor:'#fff',borderWidth:1,borderColor:'#E8ECF2'},nurseModule:{borderColor:'#D8CFF1',backgroundColor:'#FCFBFF'},pressed:{opacity:.8,transform:[{scale:.99}]},moduleIcon:{width:38,height:38,borderRadius:12,alignItems:'center',justifyContent:'center'},moduleGlyph:{fontSize:21,color:'#52627B',fontWeight:'900'},moduleTitle:{fontSize:12,fontWeight:'900',color:'#25324A',marginTop:10},moduleDescription:{fontSize:9,lineHeight:14,color:'#7B8799',marginTop:4},moduleAction:{fontSize:9,fontWeight:'900',color:'#6B4BC3',marginTop:10},footer:{fontSize:9,lineHeight:14,textAlign:'center',color:'#9AA4B2',marginTop:22},bottomNav:{height:68,backgroundColor:'#fff',borderTopWidth:1,borderTopColor:'#E8ECF2',flexDirection:'row',alignItems:'center',justifyContent:'space-around',paddingBottom:5},navItem:{flex:1,alignItems:'center',justifyContent:'center',gap:2},navIcon:{fontSize:21,color:'#8A95A6'},navLabel:{fontSize:9,fontWeight:'700',color:'#8A95A6'},navActive:{color:'#6946C8'},nurseNav:{width:34,height:30,borderRadius:10,backgroundColor:'#EDE8FA',alignItems:'center',justifyContent:'center'},nurseNavActive:{backgroundColor:'#6946C8'},nurseNavText:{fontSize:19,color:'#fff'},profileCard:{padding:20,backgroundColor:'#fff',borderRadius:18,alignItems:'center',borderWidth:1,borderColor:'#E7EBF1'},pageTitle:{fontSize:23,fontWeight:'900',color:'#1D2942',marginBottom:17},avatar:{width:62,height:62,borderRadius:20,backgroundColor:'#EDE8FA',alignItems:'center',justifyContent:'center'},avatarText:{fontSize:25,fontWeight:'900',color:'#6946C8'},profileName:{fontSize:17,fontWeight:'900',color:'#25324A',marginTop:12},profileRole:{fontSize:10,fontWeight:'800',color:'#775BC6',marginTop:4},profileDivider:{height:1,backgroundColor:'#EDF0F4',alignSelf:'stretch',marginVertical:17},detailLabel:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#929CAC',alignSelf:'stretch',marginTop:11},detailValue:{fontSize:12,fontWeight:'700',color:'#35425A',alignSelf:'stretch',marginTop:4},signOut:{height:48,borderRadius:13,backgroundColor:'#FFF0F0',alignItems:'center',justifyContent:'center',marginTop:14},signOutText:{fontSize:12,fontWeight:'900',color:'#B13D4A'},loading:{alignItems:'center',padding:25,gap:9},muted:{fontSize:11,color:'#8390A3'},errorCard:{padding:15,borderRadius:14,backgroundColor:'#FFF0F0',marginBottom:14},errorTitle:{fontSize:12,fontWeight:'900',color:'#9F3440'},errorText:{fontSize:11,lineHeight:16,color:'#A94751',marginTop:5},retry:{alignSelf:'flex-start',marginTop:9,padding:8,borderRadius:8,backgroundColor:'#F8DADD'},retryText:{color:'#8C2635',fontSize:11,fontWeight:'900'},notice:{padding:10,borderRadius:10,backgroundColor:'#FFF8E7',marginBottom:12},noticeText:{fontSize:11,color:'#76551B'}
});
