import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthProvider, useAccount, useAuth } from './src/auth/AuthContext';
import { isSuperadmin, isTeaching, seesFinance } from './src/data/rules';
import { resumeNotifications } from './src/notify/notify';
import { AssignmentScreen, MessagesScreen, PayScreen, RegisterScreen } from './src/screens/ActionScreens';
import { WelcomeScreen, LockScreen, OtpScreen, SignInScreen } from './src/screens/AuthScreens';
import HomeScreen from './src/screens/HomeScreen';
import LearnScreen from './src/screens/LearnScreen';
import { FeesScreen, FeeStructureScreen, PaymentScreen } from './src/screens/FeeScreens';
import { AccountsScreen, StaffHomeScreen } from './src/screens/StaffScreens';
import { AnnouncementsScreen, AttendanceScreen, ProfileScreen, SupportScreen, TeachingScreen } from './src/screens/MoreScreens';
import ResultsScreen from './src/screens/ResultsScreen';
import TimetableScreen from './src/screens/TimetableScreen';
import { CalendarScreen, CardsScreen, HostelScreen, NckScreen, PracticeScreen, ReportScreen, ServicesScreen } from './src/screens/StudentScreens';
import { LearnerHome } from './src/screens/NurseIqScreens';
import { NurseIqManagerScreen } from './src/screens/NurseIqManager';
import { SuperHomeScreen } from './src/screens/SuperadminScreens';
import { AnnounceScreen, ApprovalsScreen, InstitutionsScreen, UsersScreen } from './src/screens/AdminScreens';
import ExamScreen from './src/screens/ExamScreen';
import InboxScreen from './src/screens/InboxScreen';
import ResourceScreen from './src/screens/ResourceScreen';
import { InboxProvider } from './src/notify/InboxContext';
import { InboxItem } from './src/data/inboxRules';
import { BlogScreen, EnrollmentScreen, GraduationScreen, NewsScreen } from './src/screens/StudentExtras';
import { AuditScreen, ClassesScreen, MarkingScreen, MarksApprovalScreen, MyStudentsScreen } from './src/screens/Teaching';
import { AssignmentsScreen, PublishMarksScreen, UploadScreen } from './src/screens/Publishing';
import { MarksEntryScreen } from './src/screens/MarksEntry';
import { ExamsScreen } from './src/screens/Exams';
import { WebButton } from './src/ui/WebButton';
import { UpdatePrompt } from './src/ui/UpdateCard';
import { MiniPlayer, PodcastProvider } from './src/audio/Podcast';
import ClinicalPortfolioScreen from './src/screens/ClinicalPortfolioScreen';
import { Icon, IconName } from './src/ui/kit';
import { ThemeProvider, useTheme } from './src/ui/theme';

void SplashScreen.preventAutoHideAsync();
const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const navigation = createNavigationContainerRef<any>();

/** Opens the screen a tapped notification is about. Rendered only while signed in and unlocked. */
let opened = '';
function NotificationLinks() {
  const { profile } = useAccount();
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => { void resumeNotifications(profile).catch(() => undefined); }, [profile]);
  useEffect(() => {
    const request = response?.notification.request;
    const screen = request?.content.data?.screen;
    if (!request || typeof screen !== 'string' || opened === request.identifier) return;
    opened = request.identifier;
    openScreen(screen);
  }, [response]);
  return null;
}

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
    headerTitleStyle: { fontWeight: '800' as const, fontSize: 20 }, headerTitleAlign: 'left' as const, headerRight: () => <WebButton />,
    tabBarActiveTintColor: c.brand, tabBarInactiveTintColor: c.faint,
    tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 60 + insets.bottom, paddingTop: 4 }, tabBarLabelStyle: { fontSize: 12, fontWeight: '600' as const },
  };
  if (profile.role === 'student') {
    return (
      <Tabs.Navigator screenOptions={options}>
        <Tabs.Screen name="Home" component={HomeScreen} options={{ ...tab('home'), headerShown: false }} />
        <Tabs.Screen name="Timetable" component={TimetableScreen} options={tab('calendar')} />
        <Tabs.Screen name="Learn" component={LearnScreen} options={tab('book')} />
        <Tabs.Screen name="Results" component={ResultsScreen as React.ComponentType<any>} options={tab('ribbon')} />
        <Tabs.Screen name="Me" component={ProfileScreen} options={tab('person')} />
      </Tabs.Navigator>
    );
  }
  if (isSuperadmin(profile.role)) {
    return (
      <Tabs.Navigator screenOptions={options}>
        <Tabs.Screen name="Home" component={SuperHomeScreen} options={{ ...tab('home'), headerTitle: 'Campus Nexus' }} />
        <Tabs.Screen name="NurseIQ" component={NurseIqManagerScreen as React.ComponentType<any>} options={tab('bulb')} />
        <Tabs.Screen name="Institutions" component={InstitutionsScreen} options={tab('business')} />
        <Tabs.Screen name="Users" component={UsersScreen} options={tab('people')} />
        <Tabs.Screen name="Me" component={ProfileScreen} options={tab('person')} />
      </Tabs.Navigator>
    );
  }
  return (
    <Tabs.Navigator screenOptions={options}>
      <Tabs.Screen name="Home" component={StaffHomeScreen} options={{ ...tab('home'), headerTitle: 'Campus Nexus' }} />
      {seesFinance(profile.role) && <Tabs.Screen name="Accounts" component={AccountsScreen} options={{ ...tab('wallet', 'Student accounts'), tabBarLabel: 'Accounts' }} />}
      {isTeaching(profile.role) && <Tabs.Screen name="Timetable" component={TimetableScreen} options={{ ...tab('calendar', 'Teaching timetable'), tabBarLabel: 'Timetable' }} />}
      {isTeaching(profile.role) && <Tabs.Screen name="Units" component={TeachingScreen} options={{ ...tab('book', 'My units'), tabBarLabel: 'Units' }} />}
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
  if (state.status === 'learner') return <LearnerHome />;
  if (state.status === 'signedOut') return institution ? <SignInScreen /> : <WelcomeScreen />;
  return <SignedIn />;
}

const TABS = ['Home', 'Timetable', 'Learn', 'Results', 'Me'];
/** Tabs sit under the stacked screens, so going to one returns to it instead of stacking a second copy. */
function openScreen(screen: string, params?: object) {
  if (!navigation.isReady()) return;
  if (TABS.includes(screen)) navigation.navigate('Main', { screen, params }, { pop: true });
  else navigation.navigate(screen, params);
}
const openItem = (item: InboxItem) => openScreen(item.screen, item.params);

function SignedIn() {
  const { c } = useTheme();
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState('Home');
  const insets = useSafeAreaInsets();
  const onRoute = () => setRoute(navigation.getCurrentRoute()?.name ?? '');
  const onTab = TABS.includes(route);
  const base = c.dark ? DarkTheme : DefaultTheme;
  return (
    <PodcastProvider>
    <InboxProvider open={openItem}>
    {/* Menus on stacked screens open tabs that live one level down. */}
    <NavigationContainer ref={navigation} navigationInChildEnabled onStateChange={onRoute} onReady={() => { setReady(true); onRoute(); }} theme={{ ...base, colors: { ...base.colors, primary: c.brand, background: c.bg, card: c.card, text: c.text, border: c.line } }}>
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerShadowVisible: false, headerTintColor: c.text, headerBackButtonDisplayMode: 'minimal', orientation: 'portrait_up', headerRight: () => <WebButton /> }}>
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="Fees" component={FeesScreen} options={{ title: 'Fees and payments' }} />
        <Stack.Screen name="Attendance" component={AttendanceScreen} />
        <Stack.Screen name="ClinicalPortfolio" component={ClinicalPortfolioScreen} options={{ title: 'Clinical portfolio' }} />
        <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
        <Stack.Screen name="Support" component={SupportScreen} options={{ title: 'Help and support' }} />
        <Stack.Screen name="Messages" component={MessagesScreen} />
        <Stack.Screen name="Assignment" component={AssignmentScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} options={{ title: 'Register units' }} />
        <Stack.Screen name="FeeStructure" component={FeeStructureScreen} options={{ title: 'Fee structure' }} />
        <Stack.Screen name="Payment" component={PaymentScreen} />
        <Stack.Screen name="Services" component={ServicesScreen} options={{ title: 'All services' }} />
        <Stack.Screen name="Calendar" component={CalendarScreen} />
        <Stack.Screen name="Cards" component={CardsScreen} options={{ title: 'Exam and lecture cards' }} />
        <Stack.Screen name="Report" component={ReportScreen} options={{ title: 'Academic report' }} />
        <Stack.Screen name="Nck" component={NckScreen} options={{ title: 'NCK score journey' }} />
        <Stack.Screen name="Hostel" component={HostelScreen} options={{ title: 'My hostel' }} />
        <Stack.Screen name="Practice" component={PracticeScreen} options={{ title: 'NurseIQ practice' }} />
        <Stack.Screen name="Enrollment" component={EnrollmentScreen} />
        <Stack.Screen name="Graduation" component={GraduationScreen} options={{ title: 'Graduation and documents' }} />
        <Stack.Screen name="News" component={NewsScreen} options={{ title: 'Newsletters and reviews' }} />
        <Stack.Screen name="Blog" component={BlogScreen} options={{ title: 'Student blog' }} />
        <Stack.Screen name="MyStudents" component={MyStudentsScreen} options={{ title: 'My students' }} />
        <Stack.Screen name="Classes" component={ClassesScreen} options={{ title: 'Classes and attendance' }} />
        <Stack.Screen name="Marking" component={MarkingScreen} options={{ title: 'Mark submitted work' }} />
        <Stack.Screen name="MarksApproval" component={MarksApprovalScreen} options={{ title: 'Marks approval' }} />
        <Stack.Screen name="Assign" component={AssignmentsScreen} options={{ title: 'Assignments' }} />
        <Stack.Screen name="Upload" component={UploadScreen} options={{ title: 'Share a resource' }} />
        <Stack.Screen name="PublishMarks" component={PublishMarksScreen} options={{ title: 'Publish marks' }} />
        <Stack.Screen name="MarksEntry" component={MarksEntryScreen} options={{ title: 'Marks entry' }} />
        <Stack.Screen name="Exams" component={ExamsScreen} options={{ title: 'Exams and CATs' }} />
        <Stack.Screen name="Audit" component={AuditScreen} options={{ title: 'Audit log' }} />
        <Stack.Screen name="Approvals" component={ApprovalsScreen} />
        <Stack.Screen name="Announce" component={AnnounceScreen} options={{ title: 'Announcements' }} />
        <Stack.Screen name="Inbox" component={InboxScreen} options={{ title: 'Notifications' }} />
        <Stack.Screen name="Exam" component={ExamScreen} options={{ title: 'Exam details' }} />
        <Stack.Screen name="Resource" component={ResourceScreen} options={{ title: 'Resource' }} />
        <Stack.Screen name="Pay" component={PayScreen} options={{ title: 'Pay fees' }} />
      </Stack.Navigator>
      {ready && Platform.OS !== 'web' && <NotificationLinks />}
    </NavigationContainer>
    {route !== 'Resource' && <MiniPlayer bottom={insets.bottom + (onTab ? 66 : 12)} />}
    </InboxProvider>
    </PodcastProvider>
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
          <UpdatePrompt />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
