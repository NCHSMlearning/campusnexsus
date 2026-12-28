import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';
import type { NativeInstitution } from './NativeLoginScreen';
import { supabase } from '../lib/supabase';

type Resource={id:number;title?:string;file_name?:string;description?:string;file_url?:string;file_path?:string;file_type?:string;unit_code?:string;unit_name?:string;};
type Props={resource:Resource;institution:NativeInstitution;onClose:()=>void};
export default function NativeResourceViewerScreen({resource,institution,onClose}:Props){
 const [error,setError]=useState('');
 const [pages,setPages]=useState(0);
 const uri=useMemo(()=>{
  if(resource.file_url)return String(resource.file_url);
  if(resource.file_path)return supabase.storage.from('resources').getPublicUrl(String(resource.file_path)).data.publicUrl;
  return '';
 },[resource.file_url,resource.file_path]);
 const fileType=String(resource.file_type||'').toLowerCase();
 const isPdf=fileType.includes('pdf')||/\.pdf(?:$|\?)/i.test(uri);
 const isImage=fileType.startsWith('image/')||/\.(png|jpe?g|webp|gif)(?:$|\?)/i.test(uri);
 return <View style={styles.screen}>
  <View style={styles.header}><Pressable onPress={onClose} style={styles.back}><Text style={styles.backText}>‹  Back to resources</Text></Pressable><Text style={styles.kicker}>PROTECTED RESOURCE VIEWER</Text><Text style={styles.title}>{resource.title||resource.file_name||'Learning resource'}</Text><Text style={styles.meta}>{resource.unit_code||resource.unit_name||institution.institution_name||'Campus Nexus'} · View only</Text></View>
  {!uri?<View style={styles.message}><Text style={styles.messageTitle}>Resource file unavailable</Text><Text style={styles.messageText}>The published resource does not have a valid file location. Contact your lecturer.</Text></View>:null}
  {!!uri&&isPdf?<Pdf source={{uri,cache:true}} style={styles.pdf} trustAllCerts={false} onLoadComplete={numberOfPages=>{setPages(numberOfPages);setError('');}} onError={e=>setError(String(e?.message||'The PDF could not be opened.'))} onPageChanged={()=>{}}/>:null}
  {!!uri&&isImage?<Image source={{uri}} style={styles.image} resizeMode="contain" onError={()=>setError('The image could not be loaded.')}/>:null}
  {!!uri&&!isPdf&&!isImage?<View style={styles.message}><Text style={styles.messageTitle}>Preview format not supported</Text><Text style={styles.messageText}>This protected viewer currently supports PDF and image resources. Ask your lecturer to publish a PDF version of this file.</Text></View>:null}
  {!!pages?<Text style={styles.pageCount}>{pages} pages · Downloading disabled</Text>:null}
  {!!error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text></View>:null}
  <Text style={styles.footer}>This resource is marked view-only by your institution. The app does not provide a download or share action.</Text>
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#F5F7FB'},header:{padding:16,paddingBottom:12},back:{alignSelf:'flex-start',paddingVertical:5,paddingRight:10},backText:{fontSize:10,fontWeight:'900',color:'#6946C8'},kicker:{fontSize:8,fontWeight:'900',letterSpacing:1.2,color:'#0D8A78',marginTop:10},title:{fontSize:19,fontWeight:'900',color:'#1D2942',marginTop:5},meta:{fontSize:10,color:'#7D899C',marginTop:5},pdf:{flex:1,width:'100%',backgroundColor:'#E8ECF2'},image:{flex:1,width:'100%'},message:{margin:16,padding:18,borderRadius:14,backgroundColor:'#fff',gap:7},messageTitle:{fontSize:13,fontWeight:'900',color:'#26324A'},messageText:{fontSize:10,lineHeight:16,color:'#718096'},pageCount:{fontSize:9,color:'#7C8799',textAlign:'center',padding:8},error:{margin:12,padding:10,borderRadius:10,backgroundColor:'#FFF0F0'},errorText:{fontSize:10,color:'#A43C48'},footer:{fontSize:9,lineHeight:14,color:'#98A1B0',textAlign:'center',padding:12}
});
