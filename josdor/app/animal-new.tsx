import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, Alert, ScrollView, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { getMyFarm } from "@/lib/farms";
import { theme } from "@/constants/theme";

export default function NewAnimal(){
 const [tag,setTag]=useState(""); const [name,setName]=useState(""); const [breed,setBreed]=useState(""); const [sex,setSex]=useState("female"); const [dob,setDob]=useState(""); const [busy,setBusy]=useState(false);
 async function save(){
  if(!supabase)return;
  if(!tag.trim()){Alert.alert("Animal ID required","Enter a unique tag or identification number.");return;}
  setBusy(true);
  try{
   const farm=await getMyFarm(); if(!farm)throw new Error("No farm workspace is linked to this account.");
   const {data:user}=await supabase.auth.getUser();
   const {error}=await supabase.from("josdor_animals").insert({farm_id:farm.id,tag_number:tag.trim(),name:name.trim()||null,breed:breed.trim()||null,sex,date_of_birth:dob.trim()||null,created_by:user.user?.id});
   if(error)throw error;
   router.replace("/(tabs)/animals");
  }catch(e:any){Alert.alert("Could not save animal",e.message||"Please try again.");}
  finally{setBusy(false);}
 }
 return <ScrollView style={s.page} contentContainerStyle={s.content}><Pressable onPress={()=>router.back()}><Text style={s.back}>‹  Back to livestock</Text></Pressable><Text style={s.title}>Register animal</Text><Text style={s.sub}>Create an individual livestock record.</Text>
 <Text style={s.label}>TAG / IDENTIFICATION NUMBER *</Text><TextInput value={tag} onChangeText={setTag} placeholder="e.g. JD-001" style={s.input}/>
 <Text style={s.label}>ANIMAL NAME</Text><TextInput value={name} onChangeText={setName} placeholder="Animal name (optional)" style={s.input}/>
 <Text style={s.label}>BREED</Text><TextInput value={breed} onChangeText={setBreed} placeholder="e.g. Friesian, Ayrshire, Jersey" style={s.input}/>
 <Text style={s.label}>SEX</Text><View style={s.row}>{["female","male","unknown"].map(v=><Pressable key={v} onPress={()=>setSex(v)} style={[s.choice,sex===v&&s.selected]}><Text style={[s.choiceText,sex===v&&s.selectedText]}>{v[0].toUpperCase()+v.slice(1)}</Text></Pressable>)}</View>
 <Text style={s.label}>DATE OF BIRTH (YYYY-MM-DD)</Text><TextInput value={dob} onChangeText={setDob} placeholder="2024-01-31" style={s.input}/>
 <Pressable style={s.button} onPress={save} disabled={busy}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>Save animal record</Text>}</Pressable>
 </ScrollView>
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:theme.colors.cream},content:{padding:22,paddingTop:58,paddingBottom:35},back:{color:theme.colors.leaf,fontWeight:"700",fontSize:13},title:{fontSize:27,fontWeight:"900",color:theme.colors.ink,marginTop:24},sub:{fontSize:13,color:theme.colors.muted,marginTop:5,marginBottom:22},label:{fontSize:10,fontWeight:"800",letterSpacing:1,color:theme.colors.muted,marginTop:16,marginBottom:7},input:{height:51,backgroundColor:"#fff",borderRadius:13,borderWidth:1,borderColor:theme.colors.line,paddingHorizontal:14,fontSize:14,color:theme.colors.ink},row:{flexDirection:"row",gap:8},choice:{flex:1,padding:13,borderRadius:12,borderWidth:1,borderColor:theme.colors.line,backgroundColor:"#fff",alignItems:"center"},selected:{backgroundColor:"#E7F0E5",borderColor:theme.colors.leaf},choiceText:{fontSize:12,color:theme.colors.muted,fontWeight:"700"},selectedText:{color:theme.colors.forest},button:{height:53,borderRadius:14,backgroundColor:theme.colors.forest,alignItems:"center",justifyContent:"center",marginTop:28},buttonText:{color:"#fff",fontSize:14,fontWeight:"800"}});
