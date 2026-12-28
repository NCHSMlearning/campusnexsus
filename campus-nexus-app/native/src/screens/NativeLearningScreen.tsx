import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import NativeAssignmentScreen from './NativeAssignmentScreen';
import NativeResourceViewerScreen from './NativeResourceViewerScreen';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';

type Props = { user: User; profile: NativeProfile; institution: NativeInstitution };
type Section = 'units' | 'resources' | 'assignments' | 'announcements' | 'classes';
type Unit = { id: number; unit_code: string; unit_name: string; block: string; status: string; completion_status?: string; credits?: number };
type Resource = { id: number; file_name?: string; title?: string; description?: string; file_url?: string; file_path?: string; file_type?: string; category?: string; unit_code?: string; unit_name?: string; block?: string; allow_download?: boolean; resource_type?: string; created_at?: string };
type Assignment = { id: string; title: string; instructions?: string; unit_code?: string; unit_name?: string; block?: string; assignment_type?: string; max_marks?: number; due_at?: string; allow_document_upload?: boolean; allow_resubmission?: boolean; max_attempts?: number };
type Submission = { id: string; assignment_id: string; status: string; submitted_at?: string; percentage?: number; result_released?: boolean };
type Announcement = { id: string; title: string; message?: string; content?: string; priority?: string; program?: string; target_block?: string; audience_scope?: string; published_at?: string; created_at?: string };
type ClassEntry = { id: string; session_title?: string; course_name?: string; programme?: string; block?: string; session_date: string; start_time: string; end_time: string; venue?: string; lecturer_name?: string; session_type?: string };
const SECTIONS: { id: Section; label: string; icon: string }[] = [
 {id:'units',label:'Units',icon:'▤'},{id:'resources',label:'Resources',icon:'▣'},
 {id:'assignments',label:'Tasks',icon:'✓'},{id:'announcements',label:'Updates',icon:'◉'},{id:'classes',label:'Classes',icon:'▦'}
];
const norm=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
const dateLabel=(v?:string)=>{if(!v)return 'No date set';const d=new Date(v);return Number.isNaN(d.getTime())?'Date unavailable':d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});};

export default function NativeLearningScreen({user,profile,institution}:Props){
 const [section,setSection]=useState<Section>('units');
 const [selectedAssignment,setSelectedAssignment]=useState<Assignment|null>(null);
 const [selectedResource,setSelectedResource]=useState<Resource|null>(null);
 const [units,setUnits]=useState<Unit[]>([]);
 const [resources,setResources]=useState<Resource[]>([]);
 const [assignments,setAssignments]=useState<Assignment[]>([]);
 const [submissions,setSubmissions]=useState<Submission[]>([]);
 const [announcements,setAnnouncements]=useState<Announcement[]>([]);
 const [classes,setClasses]=useState<ClassEntry[]>([]);
 const [loading,setLoading]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const program=String(profile.program||'').trim();
 const block=String(profile.current_block||profile.block||profile.current_semester||profile.semester||'').trim();
 const intake=String(profile.intake_year||profile.admission_year||'').trim();

 const load=useCallback(async()=>{
  setError('');setNotice('');
  if(!profile.institution_id||profile.institution_id!==institution.institution_id)throw new Error('Your institution profile could not be verified.');
  if(!program)throw new Error('Your programme is missing from your student profile.');
  const now=new Date().toISOString();
  const results=await Promise.all([
   supabase.from('student_unit_registrations').select('id,unit_code,unit_name,program,block,status,completion_status,credits').eq('student_id',user.id).eq('institution_id',institution.institution_id).order('unit_code',{ascending:true}),
   supabase.from('resources').select('id,file_name,title,description,file_url,file_path,file_type,category,unit_code,unit_name,block,block_term,term,allow_download,resource_type,created_at,target_program,program_type,intake,intake_year,intake_month,year_of_study,approval_status').eq('institution_id',institution.institution_id).in('approval_status',['approved','published']).order('created_at',{ascending:false}).limit(1000),
   supabase.from('announcements').select('id,title,message,content,priority,program,target_block,audience_scope,published_at,created_at,publish_at,status,is_active,intake_year,academic_year,academic_period,semester').eq('institution_id',institution.institution_id).eq('is_active',true).eq('status','published').or('publish_at.is.null,publish_at.lte.'+now).order('published_at',{ascending:false,nullsFirst:false}).limit(100),
   supabase.from('institution_timetable_entries').select('id,session_title,course_name,programme,block,session_date,start_time,end_time,venue,lecturer_name,session_type,publication_status,intake_year').eq('institution_id',institution.institution_id).eq('publication_status','published').gte('session_date',new Date().toISOString().slice(0,10)).order('session_date',{ascending:true}).order('start_time',{ascending:true}).limit(100)
  ]);
  const labels=['unit registrations','resources','announcements','timetable'];
  const failure=results.findIndex(r=>r.error);
  if(failure>=0)throw new Error('Could not load '+labels[failure]+'. '+(results[failure].error?.message||'Please retry.'));
  const {data:learningFeed,error:learningError}=await supabase.rpc('get_student_online_learning');
  if(learningError)throw new Error('Your assignments and submissions could not be loaded securely. '+learningError.message);
  const unitRows=(results[0].data||[]) as Unit[];
  const approved=unitRows.filter(u=>['approved','completed'].includes(norm(u.status)));
  setUnits(approved);
  const resourceRows=(results[1].data||[]) as any[];
  const studentYear=String(profile.year_of_study||'').trim();
  const studentYearNumber=Number((studentYear.match(/\d+/)||[])[0]||'')||null;
  const currentPeriod=block;
  const periodNumber=(v:unknown)=>{const m=String(v??'').match(/(\d+)/);return m?Number(m[1]):null;};
  const currentPeriodNumber=periodNumber(currentPeriod);
  const studentIntakeMonth=norm(profile.intake_month||'');
  setResources(resourceRows.filter(r=>{
   const resourcePrograms=[r.program_type,r.target_program,r.program].map(v=>String(v||'').trim().toUpperCase()).filter(Boolean);
   if(resourcePrograms.length&&!resourcePrograms.includes(program.toUpperCase()))return false;
   const resourceIntake=String(r.intake_year??r.intake??'').trim();
   if(resourceIntake&&intake&&resourceIntake!==intake)return false;
   const resourceMonth=norm(r.intake_month||'');
   if(resourceMonth&&studentIntakeMonth&&resourceMonth!==studentIntakeMonth)return false;
   const targetYear=String(r.year_of_study||'').trim();
   if(targetYear){
    const resourceYearNumber=Number((targetYear.match(/\d+/)||[])[0]||'')||null;
    if(studentYearNumber!==null&&resourceYearNumber!==null){
     if(resourceYearNumber>studentYearNumber)return false;
     if(resourceYearNumber===studentYearNumber){
      const resourcePeriod=r.block||r.block_term||r.term;
      const resourcePeriodNumber=periodNumber(resourcePeriod);
      if(currentPeriodNumber!==null&&resourcePeriodNumber!==null){if(resourcePeriodNumber>currentPeriodNumber)return false;}
      else if(norm(resourcePeriod)&&norm(currentPeriod)&&norm(resourcePeriod)!==norm(currentPeriod))return false;
     }
    }else if(!studentYear||norm(targetYear)!==norm(studentYear))return false;
   }
   return true;
  }) as Resource[]);
  const feed=learningFeed||{};
  setAssignments((Array.isArray(feed.assignments)?feed.assignments:[]) as Assignment[]);
  setSubmissions((Array.isArray(feed.submissions)?feed.submissions:[]) as Submission[]);
  const announcementRows=(results[2].data||[]) as any[];
  setAnnouncements(announcementRows.filter(a=>{
   const audience=norm(a.audience_scope);
   const programMatch=!a.program||norm(a.program)===norm(program)||audience==='all students'||audience==='all';
   const blockMatch=!a.target_block||norm(a.target_block)==='all'||!block||norm(a.target_block)===norm(block);
   const intakeMatch=!a.intake_year||!intake||norm(a.intake_year)===norm(intake);
   return programMatch&&blockMatch&&intakeMatch;
  }) as Announcement[]);
  const classRows=(results[3].data||[]) as any[];
  const {data:programRecord}=await supabase.from('programs').select('id,program_code,program_name').eq('institution_id',institution.institution_id).ilike('program_code',program).maybeSingle();
  const programAliases=new Set([program,programRecord?.program_code,programRecord?.program_name,programRecord?.id].filter(Boolean).map(norm));
  setClasses(classRows.filter(entry=>(!entry.programme||programAliases.has(norm(entry.programme)))&&(!entry.block||!block||norm(entry.block)===norm(block))&&(!entry.intake_year||!intake||norm(entry.intake_year)===norm(intake))) as ClassEntry[]);
 },[user.id,profile.institution_id,profile.program,profile.current_block,profile.block,profile.current_semester,profile.semester,profile.intake_year,profile.admission_year,profile.year_of_study,profile.intake_month,institution.institution_id,program,block,intake]);

 useEffect(()=>{let active=true;setLoading(true);load().catch(e=>{if(active)setError(e instanceof Error?e.message:'Learning workspace could not be loaded.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[load]);
 async function refresh(){setRefreshing(true);try{await load();}catch(e){setError(e instanceof Error?e.message:'Refresh failed.');}finally{setRefreshing(false);}}
 async function openResource(item:Resource){
  const url=String(item.file_url||(item.file_path?supabase.storage.from('resources').getPublicUrl(item.file_path).data.publicUrl:'')).trim();
  if(!url){setNotice('This resource does not have a published file link yet.');return;}
  if(item.allow_download===false){setSelectedResource(item);return;}
  try{await Linking.openURL(url);}catch{setNotice('The resource could not be opened. Please try again or contact your lecturer.');}
 }
 const submissionFor=(id:string)=>submissions.filter(s=>s.assignment_id===id).sort((a,b)=>new Date(b.submitted_at||0).getTime()-new Date(a.submitted_at||0).getTime())[0];
 if(selectedResource)return <NativeResourceViewerScreen resource={selectedResource} institution={institution} onClose={()=>setSelectedResource(null)}/>;
 if(selectedAssignment)return <NativeAssignmentScreen user={user} institution={institution} assignment={selectedAssignment} existing={submissionFor(selectedAssignment.id) as any} onClose={()=>setSelectedAssignment(null)} onSubmitted={saved=>{setSubmissions(previous=>[saved as Submission,...previous.filter(s=>s.assignment_id!==saved.assignment_id)]);setSelectedAssignment(null);setNotice('Assignment submitted successfully.');}}/>;
 const listCount=useMemo(()=>({units:units.length,resources:resources.length,assignments:assignments.length,announcements:announcements.length,classes:classes.length}),[units,resources,assignments,announcements,classes]);

 return <View style={styles.screen}>
  <View style={styles.heading}><Text style={styles.kicker}>LEARNING MANAGEMENT</Text><Text style={styles.title}>My Learning</Text><Text style={styles.subheading}>{program}{block?' · '+block:''}</Text></View>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>{SECTIONS.map(item=><Pressable key={item.id} onPress={()=>setSection(item.id)} style={[styles.tab,section===item.id&&styles.tabActive]}><Text style={[styles.tabText,section===item.id&&styles.tabTextActive]}>{item.label}</Text><Text style={[styles.tabCount,section===item.id&&styles.tabTextActive]}>{listCount[item.id]}</Text></Pressable>)}</ScrollView>
  <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#6946C8"/>}>
   {loading?<View style={styles.loading}><ActivityIndicator color="#6946C8"/><Text style={styles.muted}>Loading your learning workspace…</Text></View>:null}
   {!!error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={refresh}><Text style={styles.retry}>Try again</Text></Pressable></View>:null}
   {!!notice?<View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View>:null}
   {!loading&&!error&&section==='units'?units.length?units.map(u=><View key={u.id} style={styles.card}><View style={styles.cardTop}><Text style={styles.code}>{u.unit_code}</Text><Text style={styles.status}>{u.completion_status||u.status}</Text></View><Text style={styles.cardTitle}>{u.unit_name}</Text><Text style={styles.meta}>{u.block} · {u.credits||0} credits</Text></View>):<Empty title="No approved units found" text="Your approved unit registrations will appear here once your institution confirms them."/>:null}
   {!loading&&!error&&section==='resources'?resources.length?resources.map(r=><Pressable key={r.id} onPress={()=>{void openResource(r);}} style={styles.card}><View style={styles.cardTop}><Text style={styles.code}>{r.category||r.resource_type||'LEARNING RESOURCE'}</Text><Text style={styles.status}>{r.allow_download===false?'VIEW ONLY':'AVAILABLE'}</Text></View><Text style={styles.cardTitle}>{r.title||r.file_name||'Untitled resource'}</Text><Text style={styles.meta}>{r.unit_code||r.unit_name||'Programme resource'} · {r.file_type||'Document'}</Text>{!!r.description?<Text style={styles.description}>{r.description}</Text>:null}<Text style={styles.action}>Open resource ›</Text></Pressable>):<Empty title="No resources published" text="Approved learning resources assigned to your programme will appear here."/>:null}
   {!loading&&!error&&section==='assignments'?assignments.length?assignments.map(a=>{const sub=submissionFor(a.id);return <Pressable key={a.id} onPress={()=>setSelectedAssignment(a)} style={styles.card}><View style={styles.cardTop}><Text style={styles.code}>{a.assignment_type||'ASSIGNMENT'}</Text><Text style={styles.status}>{sub?.status||'NOT SUBMITTED'}</Text></View><Text style={styles.cardTitle}>{a.title}</Text><Text style={styles.meta}>{a.unit_code||a.unit_name||'Programme task'} · {a.max_marks||0} marks</Text><Text style={styles.meta}>Due {dateLabel(a.due_at)}</Text>{!!a.instructions?<Text style={styles.description}>{a.instructions}</Text>:null}{sub?.result_released&&sub.percentage!=null?<Text style={styles.result}>Released result: {sub.percentage}%</Text>:null}<Text style={styles.action}>Open assignment ›</Text></Pressable>}):<Empty title="No assignments available" text="Published assignments for your programme and cohort will appear here."/>:null}
   {!loading&&!error&&section==='announcements'?announcements.length?announcements.map(a=><View key={a.id} style={styles.card}><View style={styles.cardTop}><Text style={styles.code}>CAMPUS UPDATE</Text><Text style={styles.priority}>{String(a.priority||'normal').toUpperCase()}</Text></View><Text style={styles.cardTitle}>{a.title}</Text><Text style={styles.meta}>{dateLabel(a.published_at||a.created_at)}</Text><Text style={styles.description}>{a.message||a.content||'No announcement details.'}</Text></View>):<Empty title="No new announcements" text="Institutional announcements for your academic cohort will appear here."/>:null}
   {!loading&&!error&&section==='classes'?classes.length?classes.map(c=><View key={c.id} style={styles.card}><Text style={styles.code}>{dateLabel(c.session_date)}</Text><Text style={styles.cardTitle}>{c.session_title||c.course_name||'Scheduled class'}</Text><Text style={styles.meta}>{c.start_time?.slice(0,5)} – {c.end_time?.slice(0,5)} · {c.venue||'Venue to be confirmed'}</Text><Text style={styles.description}>{c.lecturer_name||'Lecturer to be confirmed'}{c.session_type?' · '+c.session_type:''}</Text></View>):<Empty title="No upcoming classes" text="Published timetable sessions for your programme will appear here."/>:null}
   <Text style={styles.footer}>Campus Nexus · Institution-scoped learning data</Text>
  </ScrollView>
 </View>;
}
function Empty({title,text}:{title:string;text:string}){return <View style={styles.empty}><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.muted}>{text}</Text></View>;}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#F5F7FB'},heading:{paddingHorizontal:18,paddingTop:18,paddingBottom:12},kicker:{fontSize:9,fontWeight:'900',letterSpacing:1.4,color:'#7759C8'},title:{fontSize:27,fontWeight:'900',letterSpacing:-.8,color:'#1D2942',marginTop:4},subheading:{fontSize:11,color:'#7C8799',marginTop:5},tabs:{paddingHorizontal:15,paddingBottom:11,gap:7},tab:{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:12,paddingVertical:9,borderRadius:11,backgroundColor:'#E9EDF4'},tabActive:{backgroundColor:'#6946C8'},tabText:{fontSize:10,fontWeight:'800',color:'#59667B'},tabTextActive:{color:'#fff'},tabCount:{fontSize:9,fontWeight:'900',color:'#7B8799'},body:{flex:1},bodyContent:{paddingHorizontal:16,paddingBottom:28,gap:10},card:{backgroundColor:'#fff',borderRadius:15,padding:14,borderWidth:1,borderColor:'#E7EBF1'},cardTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},code:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#7658C8'},status:{fontSize:8,fontWeight:'900',color:'#14846A',backgroundColor:'#E8F8F2',paddingHorizontal:8,paddingVertical:5,borderRadius:8},cardTitle:{fontSize:13,fontWeight:'900',color:'#26324A',marginTop:8},meta:{fontSize:10,color:'#8290A3',marginTop:5},description:{fontSize:11,lineHeight:17,color:'#56647A',marginTop:9},action:{fontSize:10,fontWeight:'900',color:'#6A4BC2',marginTop:11},priority:{fontSize:8,fontWeight:'900',color:'#A36A16'},result:{fontSize:11,fontWeight:'900',color:'#14846A',marginTop:9},empty:{padding:20,borderRadius:15,backgroundColor:'#fff',gap:7},emptyTitle:{fontSize:14,fontWeight:'900',color:'#26324A'},muted:{fontSize:11,lineHeight:17,color:'#7D899C'},loading:{alignItems:'center',padding:26,gap:9},error:{padding:15,borderRadius:14,backgroundColor:'#FFF0F0'},errorText:{fontSize:11,color:'#A53D48'},retry:{fontSize:11,fontWeight:'900',color:'#8C2C39',marginTop:8},notice:{padding:10,borderRadius:10,backgroundColor:'#FFF7E6'},noticeText:{fontSize:10,color:'#79551A'},footer:{fontSize:9,color:'#9AA4B2',textAlign:'center',marginTop:16}
});
