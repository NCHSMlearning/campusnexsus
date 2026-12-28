import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import type { NativeInstitution } from './NativeLoginScreen';

export type NativeDestination='lms'|'exams'|'nurseiq';
type Props={institution:NativeInstitution;onSelect:(destination:NativeDestination)=>void;onBack:()=>void};
const OPTIONS:{id:NativeDestination;icon:string;title:string;description:string;accent:string}[]=[
 {id:'lms',icon:'▤',title:'LMS Login',description:'Access your units, learning resources, assignments and campus updates.',accent:'#7454C8'},
 {id:'exams',icon:'✎',title:'Examination Login',description:'Access published examination schedules and secure assessments.',accent:'#3E65B7'},
 {id:'nurseiq',icon:'✦',title:'Nurse IQ',description:'Revise for FQE, nursing skills and clinical practice.',accent:'#0C9A83'}
];
export default function NativePortalSelectionScreen({institution,onSelect,onBack}:Props){
 const [selected,setSelected]=useState<NativeDestination>('lms');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 async function continueToPortal(){
  if(busy)return;setBusy(true);setMessage('');
  try{
   if(selected==='lms'||selected==='exams'){
    const {data,error}=await supabase.rpc('check_institution_portal_login',{p_school_code:String(institution.school_code),p_product:selected});
    if(error)throw new Error('Your institution portal access could not be verified. Please try again.');
    if(!data?.enabled)throw new Error(data?.message||(selected==='lms'?'LMS login is disabled for this institution.':'Examination login is disabled for this institution.'));
   }
   onSelect(selected);
  }catch(e){setMessage(e instanceof Error?e.message:'Portal access could not be verified.');}
  finally{setBusy(false);}
 }
 return <View style={styles.screen}>
  <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>‹  Change institution</Text></Pressable>
  <View style={styles.brandMark}><Text style={styles.markText}>CN</Text></View>
  <Text style={styles.brand}>Campus <Text style={styles.brandAccent}>Nexus</Text></Text>
  <Text style={styles.tagline}>Choose where you want to go.</Text>
  <View style={styles.institution}><Text style={styles.institutionName}>{institution.institution_name||'Your institution'}</Text><Text style={styles.institutionCode}>Verified institution · Code {institution.school_code}</Text></View>
  <Text style={styles.section}>YOUR CAMPUS SERVICES</Text>
  <View style={styles.options}>{OPTIONS.map(item=><Pressable key={item.id} onPress={()=>{setSelected(item.id);setMessage('');}} style={[styles.option,selected===item.id&&{borderColor:item.accent,backgroundColor:'#FFFFFF'}]}><View style={[styles.icon,{backgroundColor:item.accent+'18'}]}><Text style={[styles.iconText,{color:item.accent}]}>{item.icon}</Text></View><View style={styles.optionCopy}><Text style={styles.optionTitle}>{item.title}</Text><Text style={styles.optionDescription}>{item.description}</Text></View><View style={[styles.radio,selected===item.id&&{borderColor:item.accent,backgroundColor:item.accent}]}>{selected===item.id?<Text style={styles.radioTick}>✓</Text>:null}</View></Pressable>)}</View>
  {!!message?<Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>:null}
  <Pressable disabled={busy} onPress={continueToPortal} style={[styles.button,busy&&styles.disabled]}>{busy?<ActivityIndicator color="#fff"/>:<Text style={styles.buttonText}>Continue  →</Text>}</Pressable>
  <Text style={styles.footer}>One secure account · Your institution's access rules apply</Text>
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#061A30',paddingHorizontal:20,paddingTop:14,paddingBottom:18,justifyContent:'center'},back:{alignSelf:'flex-start',paddingVertical:8,paddingRight:12},backText:{fontSize:11,fontWeight:'800',color:'#9CC8E1'},brandMark:{width:54,height:54,borderRadius:17,alignSelf:'center',alignItems:'center',justifyContent:'center',backgroundColor:'#EAF5FC',borderWidth:2,borderColor:'#57C8ED',marginBottom:10},markText:{fontSize:19,fontWeight:'900',color:'#0B4265'},brand:{textAlign:'center',fontSize:26,fontWeight:'900',letterSpacing:-.8,color:'#fff'},brandAccent:{color:'#62C4EF'},tagline:{textAlign:'center',fontSize:12,color:'#B9D1E4',marginTop:6,marginBottom:16},institution:{padding:13,borderRadius:14,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033',alignItems:'center'},institutionName:{fontSize:13,fontWeight:'900',color:'#fff'},institutionCode:{fontSize:9,color:'#B6CCDF',marginTop:4},section:{fontSize:9,fontWeight:'900',letterSpacing:1.5,color:'#80E0DC',marginTop:22,marginBottom:10},options:{gap:9},option:{flexDirection:'row',alignItems:'center',gap:11,padding:13,borderRadius:15,borderWidth:1.5,borderColor:'#3C5871',backgroundColor:'#0B2D4B'},icon:{width:39,height:39,borderRadius:12,alignItems:'center',justifyContent:'center'},iconText:{fontSize:21,fontWeight:'900'},optionCopy:{flex:1},optionTitle:{fontSize:13,fontWeight:'900',color:'#fff'},optionDescription:{fontSize:10,lineHeight:15,color:'#B9CCDD',marginTop:3},radio:{width:20,height:20,borderRadius:10,borderWidth:1.5,borderColor:'#7D98AD',alignItems:'center',justifyContent:'center'},radioTick:{fontSize:11,fontWeight:'900',color:'#fff'},button:{height:51,borderRadius:14,backgroundColor:'#128DBB',alignItems:'center',justifyContent:'center',marginTop:16},buttonText:{fontSize:13,fontWeight:'900',color:'#fff'},disabled:{opacity:.6},error:{fontSize:11,lineHeight:16,color:'#FFB5B5',marginTop:10},footer:{fontSize:9,color:'#91ABC2',textAlign:'center',marginTop:14}
});
