import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthProvider, useAccount, useAuth } from './src/auth/AuthContext';
import { isTeaching } from './src/data/rules';
import { InstitutionScreen, LockScreen, OtpScreen, SignInScreen } from './src/screens/AuthScreens';
import HomeScreen from './src/screens/HomeScreen';
import LearnScreen from './src/screens/LearnScreen';
import { AnnouncementsScreen, AttendanceScreen, FeesScreen, ProfileScreen, SupportScreen, TeachingScreen } from './src/screens/MoreScreens';
import ResultsScreen from './src/screens/ResultsScreen';
import TimetableScreen from './src/screens/TimetableScreen';
import { Icon, IconName } from './src/ui/kit';
import { ThemeProvider, useTheme } from './src/ui/theme';

void SplashScreen.preventAutoHideAsync();
const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const tab = (icon: string, title?: string) => ({
  title,
  tabBarIcon: ({ color, focused, size }: { color: string; focused: boolean; size: number }) =>
    <Icon name={(focused ? icon : `${icon}-outline`) as IconName} color={color} size={size} />,
});

function MainTabs() {
  const { profile } = useAccount();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const options = {
    headerStyle: { backgroundColor: c.bg }, headerShadowVisible: false, headerTintColor: c.text,
    headerTitleStyle: { fontWeight: '800' as const, fontSize: 20 }, headerTitleAlign: 'left' as const,
    tabBarActiveTintColor: c.brand, tabBarInactiveTintColor: c.faint,
    tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 60 + insets.bottom, paddingTop: 4 }, tabBarLabelStyle: { fontSize: 12, fontWeight: '600' as const },
  };
  if (profile.role === 'student') {
    return (
      <Tabs.Navigator screenOptions={options}>
        <Tabs.Screen name="Home" component={HomeScreen} options={{ ...tab('home'), headerTitle: 'Campus Nexus' }} />
        <Tabs.Screen name="Timetable" component={TimetableScreen} options={tab('calendar')} />
        <Tabs.Screen name="Learn" component={LearnScreen} options={tab('book')} />
        <Tabs.Screen name="Results" component={ResultsScreen as React.ComponentType<any>} options={tab('ribbon')} />
        <Tabs.Screen name="Me" component={ProfileScreen} options={tab('person')} />
      </Tabs.Navigator>
    );
  }
  return (
    <Tabs.Navigator screenOptions={options}>
      {isTeaching(profile.role) && <Tabs.Screen name="Timetable" component={TimetableScreen} options={tab('calendar', 'Teaching timetable')} />}
      {isTeaching(profile.role) && <Tabs.Screen name="Units" component={TeachingScreen} options={tab('book', 'My units')} />}
      <Tabs.Screen name="Me" component={ProfileScreen} options={tab('person')} />
    </Tabs.Navigator>
  );
}

function Root() {
  const { state, institution } = useAuth();
  const { c } = useTheme();
  useEffect(() => { if (state.status !== 'booting') void SplashScreen.hideAsync(); }, [state.status]);
  if (state.status === 'booting') return null;
  if (state.status === 'locked') return <LockScreen />;
  if (state.status === 'otp') return <OtpScreen />;
  if (state.status === 'signedOut') return institution ? <SignInScreen /> : <InstitutionScreen />;
  const base = c.dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationContainer theme={{ ...base, colors: { ...base.colors, primary: c.brand, background: c.bg, card: c.card, text: c.text, border: c.line } }}>
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerShadowVisible: false, headerTintColor: c.text, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="Fees" component={FeesScreen} options={{ title: 'Fees and payments' }} />
        <Stack.Screen name="Attendance" component={AttendanceScreen} />
        <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
        <Stack.Screen name="Support" component={SupportScreen} options={{ title: 'Help and support' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const ThemedStatusBar = () => <StatusBar style={useTheme().c.dark ? 'light' : 'dark'} />;

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ThemedStatusBar />
          <Root />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
