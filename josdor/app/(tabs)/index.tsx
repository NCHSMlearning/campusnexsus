import { ScrollView, View, Text, StyleSheet, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "@/constants/theme";

const metrics = [
  { label: "Total animals", value: "—", icon: "paw-outline", note: "Herd register" },
  { label: "Today's milk", value: "— L", icon: "water-outline", note: "All sessions" },
  { label: "Income today", value: "KES —", icon: "trending-up-outline", note: "Recorded sales" },
  { label: "Tasks due", value: "—", icon: "clipboard-outline", note: "Farm activities" }
] as const;

const quick = [
  { label: "Register animal", icon: "add-circle-outline" },
  { label: "Record milk", icon: "water-outline" },
  { label: "Report sick animal", icon: "medkit-outline" },
  { label: "Record expense", icon: "wallet-outline" }
] as const;

export default function Dashboard() {
  return <ScrollView style={s.page} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
    <View style={s.top}>
      <View>
        <Text style={s.eyebrow}>JOSDOR FARM</Text>
        <Text style={s.greeting}>Good day 👋</Text>
        <Text style={s.sub}>Your farm at a glance</Text>
      </View>
      <Pressable style={s.avatar}><Ionicons name="person-outline" size={22} color={theme.colors.forest}/></Pressable>
    </View>

    <View style={s.hero}>
      <View style={s.heroTop}>
        <View style={s.live}><View style={s.dot}/><Text style={s.liveText}>FARM OVERVIEW</Text></View>
        <Ionicons name="leaf" size={25} color={theme.colors.lime}/>
      </View>
      <Text style={s.heroTitle}>Better records.{ "\n" }Better farming.</Text>
      <Text style={s.heroSub}>Every animal, every litre, every shilling — accounted for.</Text>
      <View style={s.heroBottom}><Text style={s.heroFoot}>YOUR FARM MANAGEMENT SPACE</Text><Ionicons name="arrow-forward" color="#FFFFFF" size={18}/></View>
    </View>

    <View style={s.sectionHead}><Text style={s.sectionTitle}>Farm performance</Text><Text style={s.sectionLink}>Today</Text></View>
    <View style={s.grid}>{metrics.map((m) => <View key={m.label} style={s.metric}>
      <View style={s.metricIcon}><Ionicons name={m.icon as any} size={19} color={theme.colors.forest}/></View>
      <Text style={s.metricValue}>{m.value}</Text><Text style={s.metricLabel}>{m.label}</Text><Text style={s.metricNote}>{m.note}</Text>
    </View>)}</View>

    <View style={s.sectionHead}><Text style={s.sectionTitle}>Quick actions</Text><Text style={s.sectionLink}>Shortcuts</Text></View>
    <View style={s.actions}>{quick.map((q) => <Pressable key={q.label} style={s.action} onPress={() => {}}>
      <Ionicons name={q.icon as any} size={21} color={theme.colors.forest}/><Text style={s.actionText}>{q.label}</Text><Ionicons name="chevron-forward" size={16} color={theme.colors.muted}/>
    </Pressable>)}</View>

    <View style={s.sectionHead}><Text style={s.sectionTitle}>Needs attention</Text><Text style={s.sectionLink}>View all</Text></View>
    <View style={s.empty}><View style={s.emptyIcon}><Ionicons name="notifications-outline" size={22} color={theme.colors.forest}/></View><Text style={s.emptyTitle}>Your alerts will appear here</Text><Text style={s.emptyText}>Vaccinations, heat detection, expected calving, low stock and overdue customer payments.</Text></View>
    <Text style={s.footer}>JOSDOR FARM MANAGEMENT · VERSION 1.0</Text>
  </ScrollView>;
}

const s = StyleSheet.create({
  page:{flex:1,backgroundColor:theme.colors.cream}, content:{padding:20,paddingTop:58,paddingBottom:28},
  top:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:22},
  eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:2,color:theme.colors.leaf}, greeting:{fontSize:27,fontWeight:"800",color:theme.colors.ink,marginTop:5}, sub:{fontSize:13,color:theme.colors.muted,marginTop:3},
  avatar:{height:46,width:46,borderRadius:16,backgroundColor:"#E6EEE4",alignItems:"center",justifyContent:"center"},
  hero:{backgroundColor:theme.colors.forestDeep,borderRadius:24,padding:21,marginBottom:25,overflow:"hidden"},
  heroTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},live:{flexDirection:"row",alignItems:"center",gap:7},dot:{width:7,height:7,borderRadius:5,backgroundColor:theme.colors.lime},liveText:{fontSize:10,letterSpacing:1.5,fontWeight:"800",color:"#C9DCCB"},
  heroTitle:{fontSize:29,lineHeight:34,fontWeight:"800",color:"#FFFFFF",marginTop:20},heroSub:{fontSize:13,lineHeight:20,color:"#C2D4C7",marginTop:10,maxWidth:270},
  heroBottom:{marginTop:24,paddingTop:15,borderTopWidth:1,borderTopColor:"#365544",flexDirection:"row",justifyContent:"space-between",alignItems:"center"},heroFoot:{fontSize:9,letterSpacing:1.2,fontWeight:"700",color:"#C2D4C7"},
  sectionHead:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:13,marginTop:3},sectionTitle:{fontSize:17,fontWeight:"800",color:theme.colors.ink},sectionLink:{fontSize:12,fontWeight:"700",color:theme.colors.leaf},
  grid:{flexDirection:"row",flexWrap:"wrap",gap:11,marginBottom:25},metric:{width:"48%",flexGrow:1,backgroundColor:"#FFFFFF",borderRadius:18,padding:15,borderWidth:1,borderColor:theme.colors.line},
  metricIcon:{height:35,width:35,borderRadius:12,backgroundColor:"#EAF1E8",alignItems:"center",justifyContent:"center",marginBottom:12},metricValue:{fontSize:23,fontWeight:"800",color:theme.colors.ink},metricLabel:{fontSize:12,fontWeight:"700",color:theme.colors.ink,marginTop:4},metricNote:{fontSize:10,color:theme.colors.muted,marginTop:3},
  actions:{backgroundColor:"#FFFFFF",borderRadius:18,borderWidth:1,borderColor:theme.colors.line,paddingHorizontal:14,marginBottom:24},
  action:{minHeight:53,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#EFF2ED"},actionText:{flex:1,fontSize:13,fontWeight:"650",color:theme.colors.ink},
  empty:{backgroundColor:"#FFFFFF",borderRadius:18,padding:18,alignItems:"center",borderWidth:1,borderColor:theme.colors.line},emptyIcon:{height:42,width:42,borderRadius:14,backgroundColor:"#EAF1E8",alignItems:"center",justifyContent:"center"},emptyTitle:{fontSize:13,fontWeight:"800",color:theme.colors.ink,marginTop:10},emptyText:{fontSize:11,lineHeight:17,textAlign:"center",color:theme.colors.muted,marginTop:5},
  footer:{fontSize:9,letterSpacing:1,textAlign:"center",color:"#9AA59A",marginTop:24}
});
