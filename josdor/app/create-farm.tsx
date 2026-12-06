import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, Alert, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { theme } from "@/constants/theme";

export default function CreateFarm(){
 const [name,setName]=useState(""); const [location,setLocation]=useState(""); const [busy,setBusy]=useState(false);
 async function create(){
  if(!supabase)return;
  if(name.trim().length<2){Alert.alert("Farm name required","Enter the name of your farm.");return;}
  setBusy(true);
  try{
   const {data,error}=await supabase.rpc("josdor_create_farm",{p_name:name.trim(),p_location:location.trim()||null});
   if(error)throw error;
   if(!data)throw new Error("The farm was not created. Please try again.");
   router.replace("/(tabs)");
  }catch(e:any){Alert.alert("Could not create farm",e.message||"Please try again.");}
  finally{setBusy(false);}
 }
 return <View style={s.page}><View style={s.mark}><Text style={s.markText}>J</Text></View><Text style={s.title}>Set up your farm</Text><Text style={s.copy}>Start by creating your farm workspace. You can add branches and team members later.</Text>
 <Text style={s.label}>FARM NAME</Text><TextInput value={name} onChangeText={setName} placeholder="e.g. Josdor Dairy Farm" style={s.input}/>
 <Text style={s.label}>LOCATION (OPTIONAL)</Text><TextInput value={location} onChangeText={setLocation} placeholder="County, town or area" style={s.input}/>
 <Pressable style={s.button} onPress={create} disabled={busy}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>Create farm workspace</Text>}</Pressable>
 </View>
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:theme.colors.cream,justifyContent:"center",padding:25},mark:{width:55,height:55,borderRadius:18,backgroundColor:theme.colors.forest,alignItems:"center",justifyContent:"center"},markText:{fontSize:30,fontWeight:"900",color:theme.colors.lime},title:{fontSize:27,fontWeight:"900",color:theme.colors.ink,marginTop:22},copy:{fontSize:14,lineHeight:21,color:theme.colors.muted,marginTop:8,marginBottom:25},label:{fontSize:10,fontWeight:"800",letterSpacing:1,color:theme.colors.muted,marginBottom:7,marginTop:14},input:{height:52,borderRadius:13,borderWidth:1,borderColor:theme.colors.line,backgroundColor:"#fff",paddingHorizontal:14,fontSize:14},button:{height:53,borderRadius:14,backgroundColor:theme.colors.forest,alignItems:"center",justifyContent:"center",marginTop:26},buttonText:{color:"#fff",fontSize:14,fontWeight:"800"}});
