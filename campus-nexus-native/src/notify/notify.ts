import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import type { Profile } from '../auth/account';
import { readJson, Saved, SAVED_KEY } from '../auth/saved';
import { Alert, condense, documentAlerts, freshAlerts, retakeAlerts } from '../data/actions';
import { fetchAnnouncements, fetchAssignments, fetchFinance, fetchMarks, fetchMessages, fetchRetakes, fetchTeachingTimetable, fetchTimetable } from '../data/api';
import { ClassSession, clock, isTeaching, money } from '../data/rules';
import { readCache, writeCache } from '../lib/cache';
import { fetchGraduation } from '../data/extrasApi';
import { supabase } from '../lib/supabase';
import { findUpdate } from './update';

/**
 * The phone itself checks for news from time to time and raises the notifications, so no push service or
 * extra server is involved. Android decides the exact moment, which can be later than the interval below.
 */
const TASK = 'campus-nexus-news';
const EVERY_MINUTES = 30;
const CHOICE_KEY = 'cn.notify';
const REMIND_BEFORE_MS = 30 * 60 * 1000;
const CLASS_PREFIX = 'class-';
const supported = Platform.OS !== 'web';

if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  TaskManager.defineTask(TASK, async () => {
    try {
      const saved = await readJson<Saved>(SAVED_KEY);
      const { data } = await supabase.auth.getSession();
      if (saved && data.session?.user.id === saved.profile.user_id) await checkNews(saved.profile, true);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
  });
}

type Source = { key: string; plural: string; screen: string; load: () => Promise<Alert[]> };
/** What each kind of account is told about. Text shows on the lock screen, so results never include a grade. */
function sources(profile: Profile): Source[] {
  const messages: Source = { key: 'messages', plural: 'messages', screen: 'Messages',
    load: async () => (await fetchMessages(profile)).map(m => ({ id: m.id, title: m.title, body: m.body })) };
  if (profile.role !== 'student') return [messages];
  return [
    messages,
    { key: 'announcements', plural: 'announcements', screen: 'Announcements',
      load: async () => (await fetchAnnouncements(profile)).map(n => ({ id: n.id, title: n.title, body: n.body })) },
    { key: 'results', plural: 'results', screen: 'Results',
      load: async () => (await fetchMarks(profile)).map(m => ({ id: m.id, title: 'New result published', body: m.unit })) },
    { key: 'retakes', plural: 'retake results', screen: 'Results', load: async () => retakeAlerts(await fetchRetakes(profile)) },
    { key: 'documents', plural: 'documents', screen: 'Graduation', load: async () => documentAlerts((await fetchGraduation()).documents) },
    { key: 'assignments', plural: 'assignment updates', screen: 'Learn', load: async () => (await fetchAssignments()).map(a => a.state === 'released'
      ? { id: `${a.id}-marked`, title: 'Assignment marked', body: a.title }
      : { id: a.id, title: 'New assignment', body: a.title }) },
    { key: 'payments', plural: 'payments received', screen: 'Fees',
      load: async () => (await fetchFinance(profile)).payments.filter(p => p.status === 'paid')
        .map(p => ({ id: p.id, title: 'Payment received', body: `${money(p.amount)} was added to your fee account.` })) },
  ];
}

const show = (title: string, body: string, screen: string) =>
  Notifications.scheduleNotificationAsync({ content: { title, body: body.slice(0, 240), data: { screen } }, trigger: null });

let running: Promise<void> | null = null;
/** Raised on sign-out, so a check still in progress cannot leave the old account's reminders behind. */
let era = 0;
/** Compares the server with what this phone has already seen. With `announce` off, new items are only noted. */
export function checkNews(profile: Profile, announce: boolean): Promise<void> {
  running ??= (async () => {
    const started = era;
    const seenKey = `${profile.user_id}.seen`;
    const seen = (await readCache<Record<string, string[]>>(seenKey))?.data ?? {};
    const next = { ...seen };
    await Promise.all(sources(profile).map(async source => {
      // A source that cannot be reached keeps its record, so its news is announced next time.
      const current = await source.load().catch(() => null);
      if (!current) return;
      if (announce && started === era) for (const a of condense(freshAlerts(seen[source.key], current), source.plural)) await show(a.title, a.body, source.screen);
      next[source.key] = [...new Set([...current.map(a => a.id), ...(seen[source.key] ?? [])])].slice(0, 500);
    }));
    const update = await findUpdate();
    if (update) {
      const id = String(update.versionCode);
      if (announce && !seen.update?.includes(id)) await show('Update available', `Campus Nexus ${update.version} is ready. Tap to update.`, 'Me');
      if (announce) next.update = [id];
    }
    if (started !== era) return;
    await writeCache(seenKey, next);
    await remindClasses(profile, started).catch(() => undefined);
  })().finally(() => { running = null; });
  return running;
}

/** Replaces the class reminders for the next seven days, so moved or cancelled classes are corrected. */
async function remindClasses(profile: Profile, started: number) {
  let classes: ClassSession[];
  if (profile.role === 'student') classes = await fetchTimetable(profile);
  else if (isTeaching(profile.role)) classes = await fetchTeachingTimetable(profile);
  else return;
  const now = Date.now();
  const upcoming = classes.filter(x => x.start - REMIND_BEFORE_MS > now && x.start < now + 7 * 86_400_000).slice(0, 40);
  await clearReminders();
  for (const x of upcoming) {
    if (started !== era) return;
    await Notifications.scheduleNotificationAsync({
      identifier: `${CLASS_PREFIX}${x.id}`,
      content: { title: x.title, body: `Starts at ${clock(x.start)}, ${x.venue}`, data: { screen: 'Timetable' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: x.start - REMIND_BEFORE_MS },
    });
  }
}
async function clearReminders() {
  const waiting = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(waiting.filter(n => n.identifier.startsWith(CLASS_PREFIX)).map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

export async function notificationsOn(): Promise<boolean> {
  if (!supported || (await AsyncStorage.getItem(CHOICE_KEY)) !== 'on') return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Asks for permission if needed, then starts the regular check. False when the phone does not allow it. */
export async function startNotifications(profile: Profile): Promise<boolean> {
  if (!supported) return false;
  if (Platform.OS === 'android') {
    // Android 13 only shows its permission question once a channel exists.
    await Notifications.setNotificationChannelAsync('default', { name: 'Campus news', importance: Notifications.AndroidImportance.HIGH });
  }
  const { granted } = await Notifications.requestPermissionsAsync();
  await AsyncStorage.setItem(CHOICE_KEY, granted ? 'on' : 'off');
  if (!granted) return false;
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MINUTES });
  await checkNews(profile, false);
  return true;
}

/** Called when the app opens. The first time, this is what asks for permission. */
export async function resumeNotifications(profile: Profile): Promise<void> {
  if (supported && (await AsyncStorage.getItem(CHOICE_KEY)) !== 'off') await startNotifications(profile);
}

/** `remember` records that the person turned them off; signing out leaves the choice for the next account. */
export async function stopNotifications(remember = false): Promise<void> {
  if (!supported) return;
  era += 1;
  try {
    if (remember) await AsyncStorage.setItem(CHOICE_KEY, 'off');
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (await TaskManager.isTaskRegisteredAsync(TASK)) await BackgroundTask.unregisterTaskAsync(TASK);
    if (!remember) await Notifications.dismissAllNotificationsAsync();
  } catch { /* Signing out must finish even if the phone refuses. */ }
}
