import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "@/constants/theme";

export default function TabLayout() {
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: theme.colors.forest,
    tabBarInactiveTintColor: theme.colors.muted,
    tabBarStyle: { height: 70, paddingTop: 8, paddingBottom: 10, borderTopColor: theme.colors.line, backgroundColor: "#FFFFFF" },
    tabBarLabelStyle: { fontSize: 11, fontWeight: "600" }
  }}>
    <Tabs.Screen name="index" options={{ title: "Overview", tabBarIcon: ({color,size}) => <Ionicons name="grid-outline" color={color} size={size}/> }} />
    <Tabs.Screen name="animals" options={{ title: "Animals", tabBarIcon: ({color,size}) => <Ionicons name="paw-outline" color={color} size={size}/> }} />
    <Tabs.Screen name="milk" options={{ title: "Milk", tabBarIcon: ({color,size}) => <Ionicons name="water-outline" color={color} size={size}/> }} />
    <Tabs.Screen name="activities" options={{ title: "Activities", tabBarIcon: ({color,size}) => <Ionicons name="calendar-outline" color={color} size={size}/> }} />
    <Tabs.Screen name="more" options={{ title: "More", tabBarIcon: ({color,size}) => <Ionicons name="apps-outline" color={color} size={size}/> }} />
  </Tabs>;
}
