import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StatusBar,
  StyleSheet, Text, View,
} from 'react-native';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';
import { supabase } from '../lib/supabase';
import NativeStudentOverview from './NativeStudentOverview';

type Props = {
  profile: NativeProfile;
  institution: NativeInstitution;
  onSignOut: () => Promise<void>;
};

type ModuleItem = {
  id: string;
  title: string;
  description: string;
  icon: string;
  group: string;
};

const MODULES: Record<string, ModuleItem[]> = {
  student: [
    { id:'learning', title:'Learning hub', description:'Units, course materials and learning activities.', icon:'▤', group:'LEARNING' },
    { id:'timetable', title:'Timetable', description:'Your classes, teaching sessions and next activities.', icon:'◷', group:'LEARNING' },
    { id:'attendance', title:'Attendance', description:'Review attendance records and participation.', icon:'✓', group:'LEARNING' },
    { id:'assignments', title:'Assignments', description:'View tasks, deadlines and submissions.', icon:'↥', group:'LEARNING' },
    { id:'exams', title:'Exams & results', description:'Examination information, cards and published results.', icon:'▣', group:'ACADEMICS' },
    { id:'finance', title:'My finance', description:'Fee statements, balances and payment history.', icon:'K', group:'CAMPUS SERVICES' },
    { id:'resources', title:'Resources', description:'Access course resources shared by lecturers.', icon:'▧', group:'CAMPUS SERVICES' },
    { id:'clinical', title:'Clinical portfolio', description:'Clinical rotations, procedures and assessments.', icon:'✚', group:'CAMPUS SERVICES' },
    { id:'support', title:'Help & support', description:'Get assistance with your campus account.', icon:'?', group:'CAMPUS SERVICES' },
  ],
  lecturer: [
    { id:'teaching', title:'My teaching', description:'Your assigned units and teaching groups.', icon:'▤', group:'TEACHING' },
    { id:'students', title:'My students', description:'Student lists and academic groups.', icon:'♙', group:'TEACHING' },
    { id:'attendance', title:'Attendance', description:'Review and manage class attendance.', icon:'✓', group:'TEACHING' },
    { id:'assignments', title:'Assignments', description:'Create, review and manage coursework.', icon:'↥', group:'ASSESSMENT' },
    { id:'marking', title:'Marks & grading', description:'Assessment marking and result workflows.', icon:'✎', group:'ASSESSMENT' },
    { id:'exams', title:'Examinations', description:'Examination preparation and assessment tools.', icon:'▣', group:'ASSESSMENT' },
    { id:'resources', title:'Learning resources', description:'Manage materials assigned to your units.', icon:'▧', group:'ACADEMIC WORK' },
    { id:'research', title:'Research', description:'Research projects and supervision activities.', icon:'⌕', group:'ACADEMIC WORK' },
  ],
  hod: [
    { id:'department', title:'Department overview', description:'Department activity and academic oversight.', icon:'▦', group:'DEPARTMENT' },
    { id:'staff', title:'Staff & workload', description:'Department staffing and teaching allocations.', icon:'♙', group:'DEPARTMENT' },
    { id:'students', title:'Students', description:'Department student groups and progress.', icon:'♧', group:'DEPARTMENT' },
    { id:'timetable', title:'Timetabling', description:'Review teaching schedules and conflicts.', icon:'◷', group:'ACADEMICS' },
    { id:'rotations', title:'Clinical rotations', description:'Clinical placement planning and oversight.', icon:'✚', group:'ACADEMICS' },
    { id:'exams', title:'Assessments', description:'Department assessment and examination oversight.', icon:'▣', group:'ACADEMICS' },
    { id:'research', title:'Research', description:'Research projects and supervision tracking.', icon:'⌕', group:'ACADEMIC WORK' },
    { id:'reports', title:'Reports', description:'Department performance and academic reports.', icon:'▥', group:'ACADEMIC WORK' },
  ],
  institution_admin: [
    { id:'institution', title:'Institution overview', description:'Your institution’s academic operations.', icon:'▦', group:'INSTITUTION' },
    { id:'admissions', title:'Admissions', description:'Applications and admission processing.', icon:'✚', group:'INSTITUTION' },
    { id:'students', title:'Students', description:'Student records and academic administration.', icon:'♧', group:'INSTITUTION' },
    { id:'staff', title:'Staff & lecturers', description:'Staff records, roles and allocations.', icon:'♙', group:'INSTITUTION' },
    { id:'academics', title:'Academic setup', description:'Programmes, intakes and academic periods.', icon:'▤', group:'ACADEMICS' },
    { id:'timetable', title:'Timetabling', description:'Institutional schedules and teaching plans.', icon:'◷', group:'ACADEMICS' },
    { id:'finance', title:'Finance', description:'Fee structures, transactions and finance reports.', icon:'K', group:'OPERATIONS' },
    { id:'reports', title:'Reports & analytics', description:'Institutional activity and performance reports.', icon:'▥', group:'OPERATIONS' },
  ],
  superadmin: [
    { id:'platform', title:'Platform overview', description:'Campus Nexus platform operations.', icon:'▦', group:'PLATFORM' },
    { id:'institutions', title:'Institutions', description:'Institution tenants and platform onboarding.', icon:'⌂', group:'PLATFORM' },
    { id:'users', title:'User administration', description:'Platform users, roles and access oversight.', icon:'♙', group:'PLATFORM' },
    { id:'modules', title:'Modules & subscriptions', description:'Module entitlements and subscription controls.', icon:'▤', group:'PLATFORM' },
    { id:'audit', title:'Audit events', description:'Security and administrative audit activity.', icon:'◷', group:'GOVERNANCE' },
    { id:'support', title:'Support centre', description:'Institution support and issue management.', icon:'?', group:'GOVERNANCE' },
    { id:'health', title:'System health', description:'Platform availability and operational status.', icon:'✚', group:'GOVERNANCE' },
  ],
};

function normalizeRole(value?: string | null) {
  const role = String(value || 'student').toLowerCase().replace(/[ -]/g, '_');
  if (['super_admin','superadmin','platform_admin'].includes(role)) return 'superadmin';
  if (['institutional_admin','institution_admin','admin'].includes(role)) return 'institution_admin';
  if (['head_of_department','hod','department_head'].includes(role)) return 'hod';
  if (['lecturer','teacher','trainer'].includes(role)) return 'lecturer';
  return 'student';
}
function displayRole(role: string) {
  return ({student:'STUDENT',lecturer:'LECTURER',hod:'HEAD OF DEPARTMENT',institution_admin:'INSTITUTION ADMIN',superadmin:'PLATFORM SUPERADMIN'} as Record<string,string>)[role] || role.toUpperCase();
}
function initials(name: string) {
  return name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase() || 'CN';
}

export default function NativeDashboardScreen({ profile, institution, onSignOut }: Props) {
  const role = normalizeRole(profile.role);
  const modules = MODULES[role];
  const [tab,setTab] = useState<'home'|'workspace'|'profile'>('home');
  const [selected,setSelected] = useState<ModuleItem|null>(null);
  const [refreshing,setRefreshing] = useState(false);
  const [refreshMessage,setRefreshMessage] = useState('');
  const [signingOut,setSigningOut] = useState(false);
  const name = profile.full_name || profile.email?.split('@')[0] || 'Campus Nexus user';
  const grouped = useMemo(()=>modules.reduce<Record<string,ModuleItem[]>>((acc,item)=>{
    (acc[item.group] ||= []).push(item); return acc;
  },{}),[modules]);

  async function refresh() {
    setRefreshing(true); setRefreshMessage('');
    try {
      const {data,error} = await supabase.auth.getUser();
      if (error || !data.user || data.user.id !== profile.user_id) {
        throw new Error('Your session could not be verified. Please sign in again.');
      }
      const {data:row,error:profileError} = await supabase.from('consolidated_user_profiles_table')
        .select('user_id,full_name,email,role,status,login_enabled,institution_id,program,department')
        .eq('user_id',data.user.id).maybeSingle();
      if (profileError || !row || row.user_id !== data.user.id ||
          !['approved','active'].includes(String(row.status||'').toLowerCase()) || row.login_enabled === false) {
        throw new Error('Your account access could not be revalidated.');
      }
      setRefreshMessage('Account and secure session verified just now.');
    } catch (e) {
      setRefreshMessage(e instanceof Error ? e.message : 'Could not refresh your account.');
    } finally { setRefreshing(false); }
  }

  async function logout() {
    if (signingOut) return;
    setSigningOut(true);
    try { await onSignOut(); } finally { setSigningOut(false); }
  }

  const moduleCard = (item: ModuleItem) => (
    <Pressable key={item.id} onPress={()=>setSelected(item)} style={({pressed})=>[styles.moduleCard,pressed&&styles.pressed]}>
      <View style={styles.moduleIcon}><Text style={styles.moduleIconText}>{item.icon}</Text></View>
      <View style={styles.moduleText}><Text style={styles.moduleTitle}>{item.title}</Text><Text style={styles.moduleDescription}>{item.description}</Text></View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#061A30"/>
      <View style={styles.topbar}>
        <View style={styles.brandMark}><Text style={styles.brandMarkText}>CN</Text></View>
        <View style={styles.topBrand}><Text style={styles.brand}>Campus <Text style={styles.brandAccent}>Nexus</Text></Text><Text style={styles.topSub}>SMART CAMPUS · CONNECTED FUTURE</Text></View>
        <Pressable accessibilityLabel="Open profile" onPress={()=>{setSelected(null);setTab('profile')}} style={styles.avatar}><Text style={styles.avatarText}>{initials(name)}</Text></Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#70D4F4" colors={['#25B9E8']}/>}>
        {selected ? (
          <View>
            <Pressable onPress={()=>setSelected(null)} style={styles.back}><Text style={styles.backText}>‹  Back to dashboard</Text></Pressable>
            <View style={styles.moduleHero}>
              <View style={styles.moduleHeroIcon}><Text style={styles.moduleHeroIconText}>{selected.icon}</Text></View>
              <Text style={styles.eyebrow}>{selected.group}</Text>
              <Text style={styles.heroTitle}>{selected.title}</Text>
              <Text style={styles.heroCopy}>{selected.description}</Text>
            </View>
            <View style={styles.migrationCard}>
              <Text style={styles.migrationTitle}>Native workspace migration</Text>
              <Text style={styles.migrationCopy}>Your account is authenticated in the native Campus Nexus app. This workspace is being migrated from the existing campus platform; it is not yet enabled here. Your existing web portal remains available while the native workflow is completed and tested.</Text>
              <View style={styles.statusRow}><View style={styles.statusDot}/><Text style={styles.statusText}>Native module: in development</Text></View>
            </View>
          </View>
        ) : tab === 'profile' ? (
          <View>
            <Text style={styles.eyebrow}>ACCOUNT & SECURITY</Text>
            <Text style={styles.pageTitle}>Your profile</Text>
            <View style={styles.profileCard}>
              <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>{initials(name)}</Text></View>
              <Text style={styles.profileName}>{name}</Text>
              <Text style={styles.profileEmail}>{profile.email || 'Email not available'}</Text>
              <View style={styles.rolePill}><Text style={styles.rolePillText}>{displayRole(role)}</Text></View>
            </View>
            <View style={styles.infoCard}>
              <Info label="Institution" value={institution.institution_name || 'Campus Nexus institution'}/>
              <Info label="Institution code" value={String(institution.school_code)}/>
              <Info label="Programme" value={profile.program || 'Not assigned'}/>
              <Info label="Department" value={profile.department || 'Not assigned'}/>
              <Info label="Account status" value={profile.status || 'Verified'}/>
              <Info label="Account ID" value={profile.user_id.slice(0,8)+'…'}/>
            </View>
            {!!refreshMessage && <Text style={styles.refreshMessage}>{refreshMessage}</Text>}
            <Pressable style={styles.outlineButton} onPress={refresh}><Text style={styles.outlineText}>↻  Verify account and session</Text></Pressable>
            <Pressable disabled={signingOut} style={[styles.signOutButton,signingOut&&styles.disabled]} onPress={logout}>
              {signingOut?<ActivityIndicator color="#fff"/>:<Text style={styles.signOutText}>Sign out securely</Text>}
            </Pressable>
          </View>
        ) : tab === 'workspace' ? (
          <View>
            <Text style={styles.eyebrow}>YOUR CAMPUS TOOLS</Text>
            <Text style={styles.pageTitle}>Workspace</Text>
            <Text style={styles.sectionCopy}>Choose a service available to your {displayRole(role).toLowerCase()} account.</Text>
            {Object.entries(grouped).map(([group,items])=><View key={group} style={styles.group}><Text style={styles.groupTitle}>{group}</Text>{items.map(moduleCard)}</View>)}
          </View>
        ) : (
          <View>
            <View style={styles.hero}>
              <View style={styles.heroGlow}/>
              <Text style={styles.eyebrow}>YOUR CONNECTED CAMPUS</Text>
              <Text style={styles.greeting}>Hello, {name.split(/\s+/)[0]}.</Text>
              <Text style={styles.heroCopy}>{institution.institution_name || 'Your institution'} · Code {institution.school_code}</Text>
              <View style={styles.rolePill}><Text style={styles.rolePillText}>{displayRole(role)}</Text></View>
            </View>
            {role==='student' && <NativeStudentOverview profile={profile} institution={institution}/>}
            <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Your workspace</Text><Pressable onPress={()=>setTab('workspace')}><Text style={styles.seeAll}>See all  →</Text></Pressable></View>
            <View style={styles.quickGrid}>{modules.slice(0,4).map(item=><Pressable key={item.id} onPress={()=>setSelected(item)} style={({pressed})=>[styles.quickCard,pressed&&styles.pressed]}><View style={styles.quickIcon}><Text style={styles.quickIconText}>{item.icon}</Text></View><Text style={styles.quickTitle}>{item.title}</Text><Text style={styles.quickDesc} numberOfLines={2}>{item.description}</Text></Pressable>)}</View>
            <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Campus services</Text><Pressable onPress={()=>setTab('workspace')}><Text style={styles.seeAll}>View all  →</Text></Pressable></View>
            {modules.slice(4,7).map(moduleCard)}
            <View style={styles.secureNote}><Text style={styles.secureIcon}>✓</Text><View style={{flex:1}}><Text style={styles.secureTitle}>Secure session active</Text><Text style={styles.secureCopy}>Your account and institution access were verified by Campus Nexus.</Text></View></View>
            {!!refreshMessage&&<Text style={styles.refreshMessage}>{refreshMessage}</Text>}
          </View>
        )}
      </ScrollView>

      {!selected && <View style={styles.bottomNav}>
        <NavButton active={tab==='home'} label="Home" icon="⌂" onPress={()=>setTab('home')}/>
        <NavButton active={tab==='workspace'} label="Workspace" icon="▦" onPress={()=>setTab('workspace')}/>
        <NavButton active={tab==='profile'} label="Profile" icon="♙" onPress={()=>setTab('profile')}/>
      </View>}
    </View>
  );
}

function Info({label,value}:{label:string;value:string}) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}
function NavButton({active,label,icon,onPress}:{active:boolean;label:string;icon:string;onPress:()=>void}) {
  return <Pressable onPress={onPress} style={[styles.navButton,active&&styles.navActive]}><Text style={[styles.navIcon,active&&styles.navIconActive]}>{icon}</Text><Text style={[styles.navLabel,active&&styles.navLabelActive]}>{label}</Text></Pressable>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:'#061A30'},
  topbar:{height:66,paddingHorizontal:18,flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderBottomColor:'#FFFFFF12',backgroundColor:'#071E35'},
  brandMark:{width:40,height:40,borderRadius:13,backgroundColor:'#EAF5FC',borderWidth:1.5,borderColor:'#57C8ED',alignItems:'center',justifyContent:'center'},
  brandMarkText:{fontSize:15,fontWeight:'900',color:'#0B4265'},
  topBrand:{flex:1,marginLeft:11},
  brand:{fontSize:19,fontWeight:'900',letterSpacing:-.6,color:'#fff'},
  brandAccent:{color:'#62C4EF'},
  topSub:{fontSize:8,fontWeight:'800',letterSpacing:1,color:'#9DB8CF',marginTop:2},
  avatar:{width:39,height:39,borderRadius:20,backgroundColor:'#174B70',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#72CFF366'},
  avatarText:{fontSize:12,fontWeight:'900',color:'#D9F5FF'},
  scroll:{flex:1},
  content:{paddingHorizontal:18,paddingTop:20,paddingBottom:30},
  hero:{padding:22,borderRadius:24,backgroundColor:'#0B3151',borderWidth:1,borderColor:'#58BDE733',overflow:'hidden'},
  heroGlow:{position:'absolute',right:-38,top:-50,width:180,height:180,borderRadius:90,backgroundColor:'#128DBB22'},
  eyebrow:{fontSize:9,fontWeight:'900',letterSpacing:1.6,color:'#82D9E9'},
  greeting:{fontSize:29,fontWeight:'900',letterSpacing:-1,color:'#fff',marginTop:12},
  heroCopy:{fontSize:13,lineHeight:19,color:'#B9D1E4',marginTop:8},
  rolePill:{alignSelf:'flex-start',paddingHorizontal:11,paddingVertical:7,borderRadius:20,backgroundColor:'#FFFFFF14',borderWidth:1,borderColor:'#9DDDF333',marginTop:15},
  rolePillText:{fontSize:9,fontWeight:'900',letterSpacing:1,color:'#BDEEFF'},
  sectionHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:24,marginBottom:12},
  sectionTitle:{fontSize:17,fontWeight:'900',color:'#fff'},
  seeAll:{fontSize:11,fontWeight:'800',color:'#6BCBF1'},
  quickGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},
  quickCard:{width:'48%',minHeight:140,padding:14,borderRadius:17,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#9BC8E51C'},
  quickIcon:{width:34,height:34,borderRadius:11,backgroundColor:'#123F60',alignItems:'center',justifyContent:'center',marginBottom:10},
  quickIconText:{fontSize:18,fontWeight:'900',color:'#79D9F5'},
  quickTitle:{fontSize:12,fontWeight:'900',color:'#fff'},
  quickDesc:{fontSize:10,lineHeight:15,color:'#AAC3D8',marginTop:5},
  moduleCard:{flexDirection:'row',alignItems:'center',padding:13,borderRadius:16,backgroundColor:'#0A2945',borderWidth:1,borderColor:'#A9D9F01B',marginBottom:9,minHeight:72},
  moduleIcon:{width:40,height:40,borderRadius:13,backgroundColor:'#123F60',alignItems:'center',justifyContent:'center',marginRight:12},
  moduleIconText:{fontSize:18,fontWeight:'900',color:'#7CD7F2'},
  moduleText:{flex:1},
  moduleTitle:{fontSize:13,fontWeight:'900',color:'#fff'},
  moduleDescription:{fontSize:10,lineHeight:15,color:'#A9C2D7',marginTop:4},
  chevron:{fontSize:26,color:'#6D9BB9',marginLeft:8},
  group:{marginTop:17},
  groupTitle:{fontSize:9,fontWeight:'900',letterSpacing:1.5,color:'#80D6E8',marginBottom:10},
  pageTitle:{fontSize:27,fontWeight:'900',color:'#fff',marginTop:7,marginBottom:6},
  sectionCopy:{fontSize:12,lineHeight:18,color:'#AAC3D8',marginBottom:12},
  bottomNav:{height:72,flexDirection:'row',paddingHorizontal:12,paddingTop:8,paddingBottom:7,backgroundColor:'#071E35',borderTopWidth:1,borderTopColor:'#FFFFFF16',justifyContent:'space-around'},
  navButton:{flex:1,borderRadius:13,alignItems:'center',justifyContent:'center',gap:3},
  navActive:{backgroundColor:'#123B5B'},
  navIcon:{fontSize:21,color:'#90ABC1'},
  navIconActive:{color:'#76D7F5'},
  navLabel:{fontSize:9,fontWeight:'700',color:'#90ABC1'},
  navLabelActive:{color:'#BEEFFF'},
  back:{paddingVertical:10,marginBottom:12},
  backText:{fontSize:12,fontWeight:'800',color:'#74D3F3'},
  moduleHero:{padding:23,borderRadius:22,backgroundColor:'#0B3151',borderWidth:1,borderColor:'#58BDE733'},
  moduleHeroIcon:{width:48,height:48,borderRadius:15,backgroundColor:'#17496A',alignItems:'center',justifyContent:'center',marginBottom:16},
  moduleHeroIconText:{fontSize:23,fontWeight:'900',color:'#8DE0F5'},
  heroTitle:{fontSize:26,fontWeight:'900',color:'#fff',marginTop:8},
  migrationCard:{padding:20,borderRadius:18,backgroundColor:'#0A2945',borderWidth:1,borderColor:'#9BC8E522',marginTop:14},
  migrationTitle:{fontSize:15,fontWeight:'900',color:'#fff'},
  migrationCopy:{fontSize:12,lineHeight:19,color:'#B2C9DC',marginTop:9},
  statusRow:{flexDirection:'row',alignItems:'center',gap:8,marginTop:16},
  statusDot:{width:8,height:8,borderRadius:4,backgroundColor:'#F3BE55'},
  statusText:{fontSize:10,fontWeight:'800',color:'#F3D28E'},
  profileCard:{alignItems:'center',padding:22,borderRadius:20,backgroundColor:'#0B3151',marginTop:12,borderWidth:1,borderColor:'#58BDE733'},
  profileAvatar:{width:65,height:65,borderRadius:22,backgroundColor:'#DDF4FC',alignItems:'center',justifyContent:'center'},
  profileAvatarText:{fontSize:22,fontWeight:'900',color:'#0B4265'},
  profileName:{fontSize:19,fontWeight:'900',color:'#fff',marginTop:12},
  profileEmail:{fontSize:11,color:'#B9D1E4',marginTop:4},
  infoCard:{paddingHorizontal:16,borderRadius:17,backgroundColor:'#0A2945',marginTop:13,borderWidth:1,borderColor:'#9BC8E522'},
  infoRow:{minHeight:47,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,borderBottomWidth:1,borderBottomColor:'#FFFFFF12'},
  infoLabel:{fontSize:11,color:'#9FB9CE'},
  infoValue:{fontSize:11,fontWeight:'800',color:'#EFF8FF',textAlign:'right',flexShrink:1},
  refreshMessage:{fontSize:11,lineHeight:17,color:'#9FE2D8',marginTop:12},
  outlineButton:{height:49,borderRadius:13,borderWidth:1,borderColor:'#56BCE777',alignItems:'center',justifyContent:'center',marginTop:16},
  outlineText:{fontSize:12,fontWeight:'800',color:'#84DDF6'},
  signOutButton:{height:50,borderRadius:13,backgroundColor:'#B83D53',alignItems:'center',justifyContent:'center',marginTop:10},
  signOutText:{fontSize:13,fontWeight:'900',color:'#fff'},
  disabled:{opacity:.6},
  pressed:{opacity:.82,transform:[{scale:.99}]},
  secureNote:{flexDirection:'row',alignItems:'center',gap:11,padding:15,borderRadius:16,backgroundColor:'#0B3A3D',borderWidth:1,borderColor:'#55D6B533',marginTop:20},
  secureIcon:{width:30,height:30,borderRadius:10,backgroundColor:'#14594F',color:'#8AF0D0',textAlign:'center',textAlignVertical:'center',fontSize:17,fontWeight:'900',overflow:'hidden'},
  secureTitle:{fontSize:12,fontWeight:'900',color:'#D8FFF2'},
  secureCopy:{fontSize:10,lineHeight:15,color:'#A9DCCF',marginTop:3},
});
