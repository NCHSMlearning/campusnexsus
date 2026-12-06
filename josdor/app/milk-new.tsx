import { useEffect, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, Alert, ScrollView, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { getMyFarm } from "@/lib/farms";
import { theme } from "@/constants/theme";

type Animal={id:string;tag_number:string;name:string|null};
export default function NewMilk(){
 const [animals,setAnimals]=useState<Animal[]>([]); const [animal,setAnimal]=useState(""); const [session,setSession]=useState("morning"); const [litres,setLitres]=useState(""); const [sold,setSold]=useState("0"); const [retained,setRetained]=useState("0"); const [rejected,setRejected]=useState("0"); const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(true);
 useEffect(()=>{(async()=>{try{const farm=await getMyFarm();if(!farm||!supabase)return;const {data,error}=await supabase.from("josdor_animals").select("id,tag_number,name").eq("farm_id",farm.id).eq("status","active").order("tag_number");if(error)throw error;setAnimals(data||[]);if(data?.[0])setAnimal(data[0].id);}catch(e:any){Alert.alert("Unable to load animals",e.message);}finally{setLoading(false);}})();},[]);
 async function save(){
  if(!supabase)return;
  const qty=Number(litres);if(!animal){Alert.alert("Select an animal","Choose the cow whose milk you are recording.");return;}if(!Number.isFinite(qty)||qty<0){Alert.alert("Invalid quantity","Enter a valid milk quantity.");return;}
  setBusy(true);try{const farm=await getMyFarm();if(!farm)throw new Error("No farm workspace found.");const {data:user}=await supabase.auth.getUser();const {error}=await supabase.from("josdor_milk_records").insert({farm_id:farm.id,animal_id:animal,session,quantity_litres:qty,sold_litres:Number(sold)||0,retained_litres:Number(retained)||0,rejected_litres:Number(rejected)||0,recorded_by:user.user?.id});if(error)throw error;router.replace("/(tabs)/milk");}catch(e:any){Alert.alert("Could not save milk record",e.message);}finally{setBusy(false);}
 }
 return <ScrollView style={s.page} contentContainerStyle={s.content}><Pressable onPress={()=>router.back()}><Text style={s.back}>‹  Back to milk</Text></Pressable><Text style={s.title}>Record milk</Text><Text style={s.sub}>Capture an individual cow's yield for one milking session.</Text>
 <Text style={s.label}>ANIMAL</Text>{loading?<ActivityIndicator color={theme.colors.forest}/>:<View style={s.choices}>{animals.map(a=><Pressable key={a.id} onPress={()=>setAnimal(a.id)} style={[s.choice,animal===a.id&&s.selected]}><Text style={[s.choiceText,animal===a.id&&s.selectedText]}>{a.tag_number}{a.name?" · "+a.name:""}</Text></Pressable>)}{!animals.length&&<Text style={s.hint}>Register an animal first to record its milk.</Text>}</View>}
 <Text style={s.label}>MILKING SESSION</Text><View style={s.row}>{["morning","midday","evening"].map(v=><Pressable key={v} onPress={()=>setSession(v)} style={[s.session,session===v&&s.selected]}><Text style={[s.choiceText,session===v&&s.selectedText]}>{v[0].toUpperCase()+v.slice(1)}</Text></Pressable>)}</View>
 <Text style={s.label}>TOTAL MILK (LITRES) *</Text><TextInput value={litres} onChangeText={setLitres} keyboardType="decimal-pad" placeholder="0.0" style={s.input}/>
 <Text style={s.label}>SOLD (LITRES)</Text><TextInput value={sold} onChangeText={setSold} keyboardType="decimal-pad" style={s.input}/>
 <Text style={s.label}>RETAINED FOR CALVES / HOME (LITRES)</Text><TextInput value={retained} onChangeText={setRetained} keyboardType="decimal-pad" style={s.input}/>
 <Text style={s.label}>REJECTED (LITRES)</Text><TextInput value={rejected} onChangeText={setRejected} keyboardType="decimal-pad" style={s.input}/>
 <Pressable style={s.button} onPress={save} disabled={busy||loading||!animals.length}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>Save milk record</Text>}</Pressable>
 </ScrollView>
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:theme.colors.cream},content:{padding:22,paddingTop:58,paddingBottom:35},back:{color:theme.colors.leaf,fontWeight:"700",fontSize:13},title:{fontSize:27,fontWeight:"900",color:theme.colors.ink,marginTop:24},sub:{fontSize:13,color:theme.colors.muted,marginTop:5,marginBottom:20},label:{fontSize:10,fontWeight:"800",letterSpacing:1,color:theme.colors.muted,marginTop:16,marginBottom:7},input:{height:51,backgroundColor:"#fff",borderRadius:13,borderWidth:1,borderColor:theme.colors.line,paddingHorizontal:14,fontSize:14,color:theme.colors.ink},choices:{gap:7},choice:{padding:13,borderRadius:12,borderWidth:1,borderColor:theme.colors.line,backgroundColor:"#fff"},selected:{backgroundColor:"#E7F0E5",borderColor:theme.colors.leaf},choiceText:{fontSize:12,color:theme.colors.muted,fontWeight:"700"},selectedText:{color:theme.colors.forest},row:{flexDirection:"row",gap:7},session:{flex:1,paddingVertical:13,borderRadius:12,borderWidth:1,borderColor:theme.colors.line,backgroundColor:"#fff",alignItems:"center"},hint:{fontSize:12,color:theme.colors.muted,padding:10},button:{height:53,borderRadius:14,backgroundColor:theme.colors.forest,alignItems:"center",justifyContent:"center",marginTop:28},buttonText:{color:"#fff",fontSize:14,fontWeight:"800"}});
