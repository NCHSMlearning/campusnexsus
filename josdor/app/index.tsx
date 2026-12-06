import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { supabase } from "@/lib/supabase";
import { theme } from "@/constants/theme";

export default function Entry() {
  const [state,setState] = requireState();
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!supabase) { if(alive) setState("login"); return; }
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      if (!data.session) { setState("login"); return; }
      const { data: memberships, error } = await supabase.from("josdor_farm_members").select("farm_id").eq("user_id",data.session.user.id).eq("is_active",true).limit(1);
      if (!alive) return;
      setState(error || !memberships?.length ? "setup" : "app");
    })();
    return () => { alive=false; };
  },[]);
  if(state==="login") return <Redirect href="/login"/>;
  if(state==="setup") return <Redirect href="/create-farm"/>;
  if(state==="app") return <Redirect href="/(tabs)"/>;
  return <View style={{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:theme.colors.cream}}><ActivityIndicator color={theme.colors.forest}/></View>;
}

function requireState(): [string,(value:string)=>void] {
  const React = require("react");
  return React.useState("loading");
}
