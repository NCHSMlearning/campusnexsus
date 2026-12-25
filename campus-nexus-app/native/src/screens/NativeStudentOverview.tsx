import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';
import { supabase } from '../lib/supabase';

type Props = { profile: NativeProfile; institution: NativeInstitution };
type Snapshot = {
  balance: number | null;
  feePeriod: string;
  attendance: number | null;
  attendanceDetail: string;
  nextClass: Record<string, any> | null;
  nextExam: Record<string, any> | null;
  units: { code: string; name: string; type: string }[];
  announcement: string;
  errors: string[];
};
const initial: Snapshot = {
  balance:null, feePeriod:'Current period', attendance:null, attendanceDetail:'Loading attendance…',
  nextClass:null,nextExam:null,units:[],announcement:'Checking announcements…',errors:[]
};
const money=(v:number)=>'KES '+Math.max(0,v).toLocaleString('en-KE');
const dateLabel=(v?:string|null)=>v?new Date(v+'T00:00:00').toLocaleDateString('en-KE',{day:'numeric',month:'short'}):'Date not set';
const title=(x:any)=>String(x?.session_title||x?.title||x?.exam_name||x?.name||'Scheduled');
const details=(x:any)=>[x?.session_time||x?.exam_time,x?.location_name||x?.venue].filter(Boolean).join(' · ');

export default function NativeStudentOverview({profile,institution}:Props) {
  const [data,setData]=useState<Snapshot>(initial);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [lastUpdated,setLastUpdated]=useState('');
  const uid=profile.user_id, institutionId=institution.institution_id;

  const load=useCallback(async()=>{
    const errors:string[]=[];
    const next:Snapshot={...initial,errors};
    const period=String((profile as any).current_period||(profile as any).current_block||'Current period');
    next.feePeriod=period;
    const tasks=await Promise.allSettled([
      (async()=>{
        const [invoice,account]=await Promise.all([
          supabase.from('finance_invoices').select('balance,period,due_date').eq('student_id',uid).gt('balance',0).order('invoice_date',{ascending:false}).limit(1),
          supabase.from('finance_student_accounts').select('outstanding,balance,current_period').eq('student_id',uid).eq('institution_id',institutionId).maybeSingle()
        ]);
        if(invoice.error)throw invoice.error;if(account.error)throw account.error;
        const inv=invoice.data?.[0],acc=account.data;
        if(!inv&&!acc){next.balance=null;return;}
        next.balance=Number(inv?.balance??acc?.outstanding??acc?.balance??0);
        next.feePeriod=String(inv?.period||acc?.current_period||period);
      })(),
      (async()=>{
        const q=await supabase.from('geo_attendance_logs').select('id,is_verified').eq('user_id',uid).eq('institution_id',institutionId);
        if(q.error)throw q.error;
        const rows=q.data||[],verified=rows.filter((x:any)=>x.is_verified===true).length;
        next.attendance=rows.length?Math.round(verified/rows.length*100):null;
        next.attendanceDetail=rows.length?verified+' verified of '+rows.length+' attendance records':'No attendance records yet';
      })(),
      (async()=>{
        const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        const [classes,exams]=await Promise.all([
          supabase.from('scheduled_sessions').select('session_title,session_date,session_time,location_name,unit_code,target_program,target_block,intake_year').eq('institution_id',institutionId).gte('session_date',day).order('session_date').limit(20),
          supabase.from('cats_exams').select('title,exam_name,name,exam_date,exam_time,venue,location_name,code,exam_type,target_program,target_block,intake_year').gte('exam_date',day).order('exam_date').limit(20)
        ]);
        if(classes.error)throw classes.error;if(exams.error)throw exams.error;
        const program=String(profile.program||profile.department||'').toLowerCase();
        const intake=String((profile as any).intake_year||'');
        const block=String((profile as any).current_block||'');
        const matches=(x:any)=>(!x.target_program||!program||String(x.target_program).toLowerCase()===program)&&(!x.intake_year||!intake||String(x.intake_year)===intake)&&(!x.target_block||!block||String(x.target_block)===block);
        next.nextClass=(classes.data||[]).find(matches)||null;
        next.nextExam=(exams.data||[]).find(matches)||null;
      })(),
      (async()=>{
        const q=await supabase.from('student_unit_registrations').select('unit_code,unit_name,reg_type,status,completion_status').eq('student_id',uid).eq('institution_id',institutionId);
        if(q.error)throw q.error;
        const rows=(q.data||[]).filter((x:any)=>String(x.status||'').toLowerCase()==='approved'&&String(x.completion_status||'').toLowerCase()!=='completed');
        const codes=[...new Set(rows.map((x:any)=>x.unit_code).filter(Boolean))] as string[];
        const catalog=codes.length?await supabase.from('units_catalog').select('unit_code,unit_type').eq('institution_id',institutionId).in('unit_code',codes):{data:[],error:null};
        if(catalog.error)throw catalog.error;
        const kinds=new Map((catalog.data||[]).map((x:any)=>[x.unit_code,x.unit_type]));
        const seen=new Set<string>();
        next.units=rows.filter((x:any)=>{const k=String(x.unit_code||x.unit_name||'');if(seen.has(k))return false;seen.add(k);return true;}).map((x:any)=>({code:String(x.unit_code||''),name:String(x.unit_name||x.unit_code||'Unit'),type:/clinical|placement|practicum/i.test(String(kinds.get(x.unit_code)||x.reg_type||''))?'Clinical':'Theory'}));
      })(),
      (async()=>{
        const q=await supabase.from('announcements').select('title,message').eq('institution_id',institutionId).eq('is_active',true).order('created_at',{ascending:false}).limit(1);
        if(q.error)throw q.error;
        next.announcement=q.data?.[0]?.title||q.data?.[0]?.message||'You’re up to date';
      })()
    ]);
    const labels=['Fees','Attendance','Timetable','Registered units','Announcements'];
    tasks.forEach((result,index)=>{if(result.status==='rejected'){errors.push(labels[index]+' could not be loaded');}});
    setData({...next,errors:[...errors]});
    setLastUpdated(new Date().toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'}));
  },[uid,institutionId,profile.program,profile.department]);

  useEffect(()=>{let active=true;setLoading(true);load().catch(()=>{}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[load]);
  async function refresh(){setRefreshing(true);try{await load()}finally{setRefreshing(false)}}

  return <View style={styles.wrap}>
    <View style={styles.heading}><Text style={styles.headingText}>Your day at a glance</Text><Pressable onPress={refresh} disabled={refreshing} style={styles.refresh}><Text style={styles.refreshText}>{refreshing?'Refreshing…':'↻ Refresh'}</Text></Pressable></View>
    <View style={styles.stats}>
      <View style={styles.statCard}><Text style={styles.statLabel}>FEE BALANCE</Text>{loading?<ActivityIndicator color="#70D4F4"/>:<Text style={styles.statValue}>{data.balance===null?'Not linked':money(data.balance)}</Text>}<Text style={styles.statSub}>{data.feePeriod}</Text></View>
      <View style={styles.statCard}><Text style={styles.statLabel}>ATTENDANCE</Text>{loading?<ActivityIndicator color="#70D4F4"/>:<Text style={styles.statValue}>{data.attendance===null?'—':data.attendance+'%'}</Text>}<Text style={styles.statSub}>{data.attendanceDetail}</Text></View>
    </View>
    <View style={styles.scheduleCard}>
      <View style={styles.cardHead}><Text style={styles.cardHeadText}>NEXT CLASS</Text><Text style={styles.cardSymbol}>◷</Text></View>
      {loading?<ActivityIndicator color="#70D4F4"/>:data.nextClass?<><Text style={styles.eventTitle}>{title(data.nextClass)}</Text><Text style={styles.eventMeta}>{dateLabel(data.nextClass.session_date)}{details(data.nextClass)?' · '+details(data.nextClass):''}</Text></>:<Text style={styles.empty}>No upcoming class was found in the published timetable.</Text>}
    </View>
    <View style={styles.scheduleCard}>
      <View style={styles.cardHead}><Text style={styles.cardHeadText}>NEXT EXAM</Text><Text style={styles.cardSymbol}>▣</Text></View>
      {loading?<ActivityIndicator color="#70D4F4"/>:data.nextExam?<><Text style={styles.eventTitle}>{title(data.nextExam)}</Text><Text style={styles.eventMeta}>{dateLabel(data.nextExam.exam_date)}{details(data.nextExam)?' · '+details(data.nextExam):''}</Text></>:<Text style={styles.empty}>No upcoming examination was found.</Text>}
    </View>
    <View style={styles.scheduleCard}>
      <View style={styles.cardHead}><Text style={styles.cardHeadText}>MY REGISTERED UNITS</Text><Text style={styles.cardSymbol}>▤</Text></View>
      {loading?<ActivityIndicator color="#70D4F4"/>:data.units.length?data.units.slice(0,5).map((unit,i)=><View key={unit.code||unit.name} style={[styles.unitRow,i===0&&{borderTopWidth:0}]}><View style={{flex:1}}><Text style={styles.unitName}>{unit.name}</Text><Text style={styles.unitMeta}>{unit.code||'Unit'} · {unit.type}</Text></View><Text style={styles.unitCheck}>✓</Text></View>):<Text style={styles.empty}>No approved, incomplete unit registrations were found.</Text>}
      {data.units.length>5&&<Text style={styles.eventMeta}>And {data.units.length-5} more units</Text>}
    </View>
    <View style={styles.announcement}><Text style={styles.announcementIcon}>✦</Text><View style={{flex:1}}><Text style={styles.announcementLabel}>CAMPUS ANNOUNCEMENTS</Text><Text style={styles.announcementText}>{loading?'Loading…':data.announcement}</Text></View></View>
    {data.errors.length>0&&<Text style={styles.warning}>Some information is temporarily unavailable: {data.errors.join(' · ')}. Pull down or tap refresh to retry.</Text>}
    {!!lastUpdated&&<Text style={styles.updated}>Last refreshed {lastUpdated} · East Africa Time</Text>}
  </View>;
}

const styles=StyleSheet.create({
  wrap:{marginTop:22,gap:11},
  heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  headingText:{fontSize:16,fontWeight:'900',color:'#fff'},
  refresh:{paddingHorizontal:10,paddingVertical:7,borderRadius:10,backgroundColor:'#123B5B'},
  refreshText:{fontSize:10,fontWeight:'800',color:'#80D9F5'},
  stats:{flexDirection:'row',gap:10},
  statCard:{flex:1,minHeight:100,padding:14,borderRadius:17,backgroundColor:'#0B3151',borderWidth:1,borderColor:'#58BDE72B',justifyContent:'center'},
  statLabel:{fontSize:8,fontWeight:'900',letterSpacing:1.1,color:'#82D9E9',marginBottom:8},
  statValue:{fontSize:19,fontWeight:'900',color:'#fff'},
  statSub:{fontSize:9,lineHeight:14,color:'#AFC7DA',marginTop:5},
  scheduleCard:{padding:15,borderRadius:17,backgroundColor:'#0A2945',borderWidth:1,borderColor:'#9BC8E522'},
  cardHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:10},
  cardHeadText:{fontSize:9,fontWeight:'900',letterSpacing:1.2,color:'#82D9E9'},
  cardSymbol:{fontSize:18,color:'#75D4F2'},
  eventTitle:{fontSize:14,fontWeight:'900',color:'#fff'},
  eventMeta:{fontSize:10,lineHeight:16,color:'#AFC7DA',marginTop:5},
  empty:{fontSize:11,lineHeight:17,color:'#AFC7DA'},
  unitRow:{flexDirection:'row',alignItems:'center',paddingVertical:10,borderTopWidth:1,borderTopColor:'#FFFFFF12'},
  unitName:{fontSize:11,fontWeight:'800',color:'#fff'},
  unitMeta:{fontSize:9,color:'#AFC7DA',marginTop:3},
  unitCheck:{fontSize:15,color:'#72DCC1',fontWeight:'900'},
  announcement:{flexDirection:'row',alignItems:'center',gap:12,padding:15,borderRadius:16,backgroundColor:'#123B52',borderWidth:1,borderColor:'#64C8E52B'},
  announcementIcon:{fontSize:22,color:'#FFD16B'},
  announcementLabel:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#8DDCF0'},
  announcementText:{fontSize:11,lineHeight:17,color:'#fff',marginTop:4},
  warning:{fontSize:10,lineHeight:16,color:'#F3D28E'},
  updated:{fontSize:9,color:'#7999B3',textAlign:'right'}
});
