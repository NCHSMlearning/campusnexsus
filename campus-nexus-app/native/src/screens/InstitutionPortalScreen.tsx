import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeInstitution } from './NativeLoginScreen';

export type Portal = 'student'|'lecturer'|'hod'|'institution_admin'|'superadmin';
type Props={institution:NativeInstitution;onSelect:(portal:Portal)=>void;onBack:()=>void};
const portals:{key:Portal;title:string;description:string;symbol:string}[]=[
 {key:'student',title:'Student Portal',description:'Learning, fees, attendance, timetable and examinations.',symbol:'▣'},
 {key:'lecturer',title:'Lecturer Portal',description:'Teaching, classes, assessments and student progress.',symbol:'◫'},
 {key:'hod',title:'HOD Portal',description:'Department oversight, staff and academic coordination.',symbol:'⌂'},
 {key:'institution_admin',title:'Institution Admin',description:'Institution operations, administration and reporting.',symbol:'▦'},
 {key:'superadmin',title:'Superadmin',description:'Campus Nexus platform-wide administration.',symbol:'✦'}
];
export default function InstitutionPortalScreen({institution,onSelect,onBack}:Props){
 return <ScrollView contentContainerStyle={styles.screen}>
  <Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>‹  Back</Text></Pressable>
  <View style={styles.mark}><Text style={styles.markText}>CN</Text></View>
  <Text style={styles.brand}>Campus <Text style={styles.accent}>Nexus</Text></Text>
  <Text style={styles.kicker}>INSTITUTION VERIFIED</Text>
  <Text style={styles.heading}>Welcome to your campus</Text>
  <View style={styles.institution}>
   <View style={styles.logo}><Text style={styles.logoText}>{(institution.institution_name||'C').slice(0,1).toUpperCase()}</Text></View>
   <View style={{flex:1}}><Text style={styles.school}>{institution.institution_name||'Your institution'}</Text><Text style={styles.code}>Institution code {institution.school_code}</Text></View>
   <Text style={styles.verified}>✓</Text>
  </View>
  <Text style={styles.prompt}>Choose your login portal</Text>
  <Text style={styles.copy}>Select the workspace you are authorised to use. Your account will be checked against this institution and portal.</Text>
  {portals.map(p=><Pressable key={p.key} accessibilityRole="button" onPress={()=>onSelect(p.key)} style={({pressed})=>[styles.portal,pressed&&styles.pressed]}>
   <View style={styles.icon}><Text style={styles.iconText}>{p.symbol}</Text></View>
   <View style={{flex:1}}><Text style={styles.portalTitle}>{p.title}</Text><Text style={styles.portalDesc}>{p.description}</Text></View>
   <Text style={styles.arrow}>›</Text>
  </Pressable>)}
  <Text style={styles.footer}>Secure institutional access · Powered by Campus Nexus</Text>
 </ScrollView>
}
const styles=StyleSheet.create({
 screen:{flexGrow:1,backgroundColor:'#061A30',paddingHorizontal:22,paddingTop:18,paddingBottom:30},
 back:{alignSelf:'flex-start',paddingVertical:9,paddingHorizontal:12,borderRadius:12,backgroundColor:'#123B5C',marginBottom:18},
 backText:{fontSize:13,fontWeight:'800',color:'#DCECF8'},
 mark:{width:52,height:52,borderRadius:16,alignSelf:'center',alignItems:'center',justifyContent:'center',backgroundColor:'#EAF5FC',borderWidth:2,borderColor:'#57C8ED',marginBottom:9},
 markText:{fontSize:21,fontWeight:'900',color:'#0B4265'},
 brand:{textAlign:'center',fontSize:25,fontWeight:'900',color:'#fff'},
 accent:{color:'#62C4EF'},
 kicker:{textAlign:'center',fontSize:9,fontWeight:'900',letterSpacing:1.7,color:'#5BE0C5',marginTop:19},
 heading:{textAlign:'center',fontSize:24,fontWeight:'900',color:'#fff',marginTop:7,marginBottom:17},
 institution:{flexDirection:'row',alignItems:'center',gap:12,padding:15,borderRadius:17,backgroundColor:'#0B3151',borderWidth:1,borderColor:'#5CC9E64A'},
 logo:{width:46,height:46,borderRadius:14,backgroundColor:'#EAF5FC',alignItems:'center',justifyContent:'center'},
 logoText:{fontSize:20,fontWeight:'900',color:'#0B4265'},
 school:{fontSize:14,fontWeight:'900',color:'#fff'},
 code:{fontSize:11,color:'#B9D1E4',marginTop:4},
 verified:{fontSize:22,color:'#45DBC2',fontWeight:'900'},
 prompt:{fontSize:18,fontWeight:'900',color:'#fff',marginTop:25},
 copy:{fontSize:12,lineHeight:18,color:'#B9D1E4',marginTop:6,marginBottom:14},
 portal:{flexDirection:'row',alignItems:'center',gap:12,padding:14,borderRadius:17,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033',marginTop:10,minHeight:80},
 pressed:{opacity:.82,transform:[{scale:.99}]},
 icon:{width:43,height:43,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:'#123F60'},
 iconText:{fontSize:20,color:'#73D8ED',fontWeight:'900'},
 portalTitle:{fontSize:13,fontWeight:'900',color:'#fff'},
 portalDesc:{fontSize:10,lineHeight:15,color:'#AFC8DB',marginTop:4},
 arrow:{fontSize:27,color:'#6CCBEA',paddingLeft:3},
 footer:{fontSize:10,color:'#819DB5',textAlign:'center',marginTop:23}
});
