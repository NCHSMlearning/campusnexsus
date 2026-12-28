import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';

type Props={user:User;profile:NativeProfile;institution:NativeInstitution};
type Exam={id:number;title?:string;exam_name?:string;exam_date?:string;exam_start_time?:string;duration_minutes?:number;exam_type?:string;course_name?:string;course_code?:string;block?:string;block_term?:string;target_program?:string;program_type?:string;intake_year?:number|string;status?:string;approval_status?:string;is_active?:boolean;is_published?:boolean;instructions?:string;total_marks?:number;pass_mark?:number;};
type Attempt={id:string;exam_id:number;attempt_number?:number;status?:string;started_at?:string;submitted_at?:string;score?:number;percentage?:number;grade?:string;total_marks?:number;};
const norm=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
const dateLabel=(v?:string)=>{if(!v)return 'Date to be confirmed';const d=new Date(v);return Number.isNaN(d.getTime())?'Date unavailable':d.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short',year:'numeric'});};
export default function NativeExamScreen({user,profile,institution}:Props){
 const [exams,setExams]=useState<Exam[]>([]);const [attempts,setAttempts]=useState<Attempt[]>([]);
 const [loading,setLoading]=useState(true);const [refreshing,setRefreshing]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
 const program=String(profile.program||'').trim();const intake=String(profile.intake_year||profile.admission_year||'').trim();const block=String(profile.current_block||profile.block||profile.current_semester||profile.semester||'').trim();
 const load=useCallback(async()=>{
  setError('');setNotice('');
  if(!profile.institution_id||profile.institution_id!==institution.institution_id)throw new Error('Your institution access could not be verified.');
  const [examResult,attemptResult]=await Promise.all([
   supabase.from('exams').select('id,title,exam_name,exam_date,exam_start_time,duration_minutes,exam_type,course_name,course_code,block,block_term,target_program,program_type,intake_year,status,approval_status,is_active,is_published,exam_link,instructions,total_marks,pass_mark').eq('institution_id',institution.institution_id).eq('is_active',true).eq('is_published',true).eq('approval_status','approved').order('exam_date',{ascending:true}).limit(100),
   supabase.from('exam_attempts').select('id,exam_id,attempt_number,status,started_at,submitted_at,score,percentage,grade,total_marks').eq('institution_id',institution.institution_id).eq('student_id',user.id).order('started_at',{ascending:false}).limit(100)
  ]);
  if(examResult.error)throw new Error('Published examination schedules could not be loaded. '+examResult.error.message);
  if(attemptResult.error)throw new Error('Your examination history could not be loaded. '+attemptResult.error.message);
  const examRows=(examResult.data||[]) as Exam[];
  const {data:programRecord}=await supabase.from('programs').select('id,program_code,program_name').eq('institution_id',institution.institution_id).ilike('program_code',program).maybeSingle();
  const programAliases=new Set([program,programRecord?.program_code,programRecord?.program_name,programRecord?.id].filter(Boolean).map(norm));
  setExams(examRows.filter(e=>{const target=e.target_program||e.program_type;const programMatch=!target||programAliases.has(norm(target));const intakeMatch=!e.intake_year||!intake||norm(e.intake_year)===norm(intake);const blockMatch=(!e.block&&!e.block_term)||!block||[e.block,e.block_term].some(v=>norm(v)===norm(block));return programMatch&&intakeMatch&&blockMatch;}));
  setAttempts((attemptResult.data||[]) as Attempt[]);
 },[user.id,profile.institution_id,profile.program,profile.intake_year,profile.admission_year,profile.current_block,profile.block,profile.current_semester,profile.semester,institution.institution_id,program,intake,block]);
 useEffect(()=>{let active=true;setLoading(true);load().catch(e=>{if(active)setError(e instanceof Error?e.message:'Examination workspace could not be loaded.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[load]);
 async function refresh(){setRefreshing(true);try{await load();}catch(e){setError(e instanceof Error?e.message:'Refresh failed.');}finally{setRefreshing(false);}}
 async function openExamLogin(){
  setNotice('');
  try{
   const {data,error:accessError}=await supabase.rpc('check_institution_portal_login',{p_school_code:String(institution.school_code),p_product:'exams'});
   if(accessError)throw new Error('Examination access could not be verified. Please try again.');
   if(!data?.enabled){setNotice(data?.message||'Examination login is currently disabled for your institution.');return;}
   await Linking.openURL('https://campusnexus.co.ke/examlogin.html');
  }catch(e){setNotice(e instanceof Error?e.message:'Secure examination login could not be opened.');}
 }
 const attemptFor=(id:number)=>attempts.find(a=>Number(a.exam_id)===Number(id));
 return <View style={styles.screen}>
  <View style={styles.header}><Text style={styles.kicker}>SECURE ASSESSMENT CENTRE</Text><Text style={styles.title}>Examinations</Text><Text style={styles.sub}>{program}{block?' · '+block:''}</Text></View>
  <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#6946C8"/>}>
   <View style={styles.secureBanner}><View style={styles.secureIcon}><Text style={styles.secureIconText}>✓</Text></View><View style={styles.secureCopy}><Text style={styles.secureTitle}>Secure examination access</Text><Text style={styles.secureSub}>Your institution's examination settings and eligibility are checked before login.</Text></View></View>
   <Pressable onPress={openExamLogin} style={styles.loginButton}><Text style={styles.loginButtonText}>Open Secure Examination Login  →</Text></Pressable><Text style={styles.handoffNote}>The secure exam session opens through the existing examination runner so its proctoring and exam-lock controls remain in place.</Text>
   {!!notice?<View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View>:null}
   <Text style={styles.sectionTitle}>Published examination schedule</Text>
   {loading?<View style={styles.loading}><ActivityIndicator color="#6946C8"/><Text style={styles.muted}>Loading examination schedule…</Text></View>:null}
   {!!error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={refresh}><Text style={styles.retry}>Try again</Text></Pressable></View>:null}
   {!loading&&!error&&exams.length===0?<View style={styles.empty}><Text style={styles.emptyTitle}>No published examinations</Text><Text style={styles.muted}>Your institution's approved examination schedule will appear here when it is published for your programme and cohort.</Text></View>:null}
   {!loading&&!error?exams.map(exam=>{const attempt=attemptFor(exam.id);const name=exam.exam_name||exam.title||exam.course_name||'Scheduled examination';return <View key={exam.id} style={styles.examCard}><View style={styles.examTop}><Text style={styles.examType}>{String(exam.exam_type||'ASSESSMENT').toUpperCase()}</Text><Text style={styles.examStatus}>{attempt?.status||'SCHEDULED'}</Text></View><Text style={styles.examTitle}>{name}</Text><Text style={styles.examMeta}>{exam.course_code||exam.course_name||'Programme examination'}</Text><View style={styles.examFacts}><View><Text style={styles.factLabel}>DATE</Text><Text style={styles.factValue}>{dateLabel(exam.exam_date)}</Text></View><View><Text style={styles.factLabel}>START TIME</Text><Text style={styles.factValue}>{exam.exam_start_time?exam.exam_start_time.slice(0,5):'TBA'}</Text></View><View><Text style={styles.factLabel}>DURATION</Text><Text style={styles.factValue}>{exam.duration_minutes?exam.duration_minutes+' min':'As instructed'}</Text></View><View><Text style={styles.factLabel}>MARKS</Text><Text style={styles.factValue}>{exam.total_marks??'—'}</Text></View></View>{!!exam.instructions?<Text style={styles.instructions}>{exam.instructions}</Text>:null}{attempt?.status?<Text style={styles.attemptText}>Latest attempt: {attempt.status}{attempt.percentage!=null?' · '+attempt.percentage+'%':''}</Text>:null}</View>; }):null}
   <Text style={styles.sectionTitle}>Recent attempts</Text>
   {!loading&&attempts.length===0?<Text style={styles.muted}>No examination attempts recorded yet.</Text>:null}
   {!loading&&attempts.slice(0,5).map(a=><View key={a.id} style={styles.attemptCard}><Text style={styles.attemptName}>Exam #{a.exam_id} · Attempt {a.attempt_number||1}</Text><Text style={styles.attemptMeta}>{a.status||'Unknown status'}{a.percentage!=null?' · '+a.percentage+'%':''}{a.grade?' · '+a.grade:''}</Text></View>)}
   <Text style={styles.footer}>Official assessments remain subject to institution examination rules and secure exam controls.</Text>
  </ScrollView>
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#F5F7FB'},header:{paddingHorizontal:18,paddingTop:18,paddingBottom:12},kicker:{fontSize:9,fontWeight:'900',letterSpacing:1.4,color:'#4768B8'},title:{fontSize:27,fontWeight:'900',letterSpacing:-.8,color:'#1D2942',marginTop:4},sub:{fontSize:11,color:'#7C8799',marginTop:5},content:{padding:16,paddingBottom:30,gap:11},secureBanner:{padding:14,borderRadius:15,backgroundColor:'#EAF0FF',borderWidth:1,borderColor:'#D7E0FA',flexDirection:'row',alignItems:'center',gap:11},secureIcon:{width:39,height:39,borderRadius:12,backgroundColor:'#D7E2FF',alignItems:'center',justifyContent:'center'},secureIconText:{fontSize:20,fontWeight:'900',color:'#3657A8'},secureCopy:{flex:1},secureTitle:{fontSize:12,fontWeight:'900',color:'#253B78'},secureSub:{fontSize:10,lineHeight:15,color:'#6677A4',marginTop:4},loginButton:{height:50,borderRadius:13,backgroundColor:'#2F4F9E',alignItems:'center',justifyContent:'center'},loginButtonText:{fontSize:12,fontWeight:'900',color:'#fff'},handoffNote:{fontSize:9,lineHeight:14,color:'#7E899B',marginTop:-5},sectionTitle:{fontSize:15,fontWeight:'900',color:'#26324A',marginTop:14},examCard:{backgroundColor:'#fff',borderRadius:15,padding:14,borderWidth:1,borderColor:'#E6EAF1'},examTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},examType:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#4E66B1'},examStatus:{fontSize:8,fontWeight:'900',color:'#16816A',backgroundColor:'#E8F8F2',paddingHorizontal:8,paddingVertical:5,borderRadius:8},examTitle:{fontSize:14,fontWeight:'900',color:'#25314A',marginTop:9},examMeta:{fontSize:10,color:'#7D899C',marginTop:4},examFacts:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8,marginTop:14,paddingTop:12,borderTopWidth:1,borderTopColor:'#EDF0F4'},factLabel:{fontSize:8,fontWeight:'900',letterSpacing:.7,color:'#9AA3B1'},factValue:{fontSize:10,fontWeight:'800',color:'#34415A',marginTop:4},instructions:{fontSize:10,lineHeight:16,color:'#59677C',marginTop:10},attemptText:{fontSize:10,fontWeight:'800',color:'#14846A',marginTop:9},attemptCard:{backgroundColor:'#fff',padding:12,borderRadius:12,borderWidth:1,borderColor:'#E8ECF2'},attemptName:{fontSize:11,fontWeight:'800',color:'#35415A'},attemptMeta:{fontSize:9,color:'#7C8799',marginTop:4},loading:{alignItems:'center',padding:22,gap:8},muted:{fontSize:10,lineHeight:16,color:'#7E899B'},empty:{padding:19,borderRadius:14,backgroundColor:'#fff',gap:7},emptyTitle:{fontSize:13,fontWeight:'900',color:'#28344C'},error:{padding:14,borderRadius:13,backgroundColor:'#FFF0F0'},errorText:{fontSize:10,color:'#A43C48'},retry:{fontSize:10,fontWeight:'900',color:'#8C2C39',marginTop:8},notice:{padding:10,borderRadius:10,backgroundColor:'#FFF7E6'},noticeText:{fontSize:10,color:'#79551A'},footer:{fontSize:9,lineHeight:15,color:'#9AA4B2',textAlign:'center',marginTop:12}
});
