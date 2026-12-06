import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { initialiseOfflineStore } from "@/lib/offline";

export default function RootLayout() {
  useEffect(() => { initialiseOfflineStore().catch(console.error); }, []);
  return <>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F5F7F1" } }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  </>;
}
