import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { theme } from "@/constants/theme";

export default function Login(){
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [busy,setBusy]=useState(false); const [register,setRegister]=useState(false);
  async function submit(){
    if(!supabase){Alert.alert("Configuration required","Set the JOSDOR Supabase environment variables before signing in.");return;}
    if(!email.trim()||!password){Alert.alert("Missing details","Enter your email and password.");return;}
    setBusy(true);
    try{
      const result=register
        ? await supabase.auth.signUp({email:email.trim().toLowerCase(),password})
        : await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
      if(result.error) throw result.error;
      if(register && !result.data.session){Alert.alert("Check your email","Confirm your email address, then return to sign in.");setRegister(false);return;}
      router.replace("/");
    }catch(e:any){Alert.alert("Unable to continue",e.message||"Please try again.");}
    finally{setBusy(false);}
  }
  return <KeyboardAvoidingView style={s.page} behavior={Platform.OS==="ios"?"padding":undefined}>
    <View style={s.brand}><View style={s.mark}><Text style={s.markText}>J</Text></View><Text style={s.brandName}>JOSDOR</Text><Text style={s.brandSub}>FARM MANAGEMENT</Text></View>
    <View style={s.panel}><Text style={s.title}>{register?"Create your account":"Welcome back"}</Text><Text style={s.subtitle}>Manage your herd, production and farm business in one place.</Text>
      <Text style={s.label}>EMAIL ADDRESS</Text><TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" placeholderTextColor="#9AA59A" style={s.input}/>
      <Text style={s.label}>PASSWORD</Text><TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Enter your password" placeholderTextColor="#9AA59A" style={s.input}/>
      <Pressable style={s.button} onPress={submit} disabled={busy}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>{register?"Create account":"Sign in"}</Text>}</Pressable>
      <Pressable onPress={()=>setRegister(!register)} style={s.switch}><Text style={s.switchText}>{register?"Already have an account? Sign in":"New to JOSDOR? Create an account"}</Text></Pressable>
    </View><Text style={s.footer}>SECURE FARM RECORDS · KENYA</Text>
  </KeyboardAvoidingView>
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:theme.colors.forestDeep,justifyContent:"center",padding:24},brand:{alignItems:"center",marginBottom:34},mark:{height:58,width:58,borderRadius:20,backgroundColor:theme.colors.lime,alignItems:"center",justifyContent:"center"},markText:{fontSize:32,fontWeight:"900",color:theme.colors.forestDeep},brandName:{fontSize:25,fontWeight:"900",letterSpacing:4,color:"#fff",marginTop:12},brandSub:{fontSize:9,letterSpacing:2.5,color:"#C2D4C7",marginTop:4},panel:{backgroundColor:"#fff",borderRadius:24,padding:22},title:{fontSize:24,fontWeight:"800",color:theme.colors.ink},subtitle:{fontSize:13,lineHeight:19,color:theme.colors.muted,marginTop:6,marginBottom:23},label:{fontSize:10,fontWeight:"800",letterSpacing:1,color:theme.colors.muted,marginBottom:7,marginTop:12},input:{height:51,borderRadius:13,borderWidth:1,borderColor:theme.colors.line,paddingHorizontal:14,color:theme.colors.ink,fontSize:14},button:{height:52,borderRadius:14,backgroundColor:theme.colors.forest,alignItems:"center",justifyContent:"center",marginTop:23},buttonText:{color:"#fff",fontWeight:"800",fontSize:14},switch:{alignItems:"center",paddingTop:18},switchText:{fontSize:12,color:theme.colors.leaf,fontWeight:"700"},footer:{textAlign:"center",fontSize:9,letterSpacing:1.5,color:"#B9C9BC",marginTop:30}});
