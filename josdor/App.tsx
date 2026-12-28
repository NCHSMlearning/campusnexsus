import 'react-native-url-polyfill/auto';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, RefreshControl,
  ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });
import NetInfo from '@react-native-community/netinfo';
import { createClient, Session } from '@supabase/supabase-js';
import { Svg, SvgUri, Path, Rect, Circle, Line } from 'react-native-svg';

const C = {
  forest: '#12352F', forest2: '#1B5B50', green: '#0F9F83', mint: '#DDF7EF',
  cream: '#F3F7F8', white: '#FFFFFF', ink: '#172B3A', muted: '#71818D',
  line: '#DCE8EA', amber: '#E5A33D', red: '#E36B72', accent: '#9CE7D5',
  teal: '#11A6A6', blue: '#5278E8', lavender: '#8B70D6', softBlue: '#EAF0FF', softAmber: '#FFF2DE'
};

const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key)
};
function cleanReleaseNotes(raw: string): string {
  const withoutLinks = String(raw || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<https?:\/\/[^>]+>/gi, '')
    .replace(/[*_`#>]/g, '')
    .replace(/\r/g, '');
  const lines = withoutLinks.split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    // Never expose GitHub account names or commit-author activity in the app.
    .filter(line => !/\bby\s+@[\w.-]+/i.test(line) && !/@[\w.-]+/.test(line));
  const clean = lines
    .filter(line => !/^(full changelog|compare|changelog|release notes|what's changed)\b/i.test(line))
    .join(' ');
  return (clean || 'A smoother JOSDOR experience with farm management improvements, reliability fixes and performance updates.').slice(0, 220);
}

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://irahplkvocaakjxuisto.supabase.co';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  { auth: { storage: secureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } }
);

// Expo DocumentPicker / ImagePicker return Android content:// URIs. Fetching those
// URIs as Blob fails on many Android devices; use the native file upload transport.
async function uploadLocalFileToStorage(bucket: string, path: string, localUri: string, contentType: string) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error('Your session has expired. Sign in again and retry the upload.');

  const encodedPath = path.split('/').map(segment => encodeURIComponent(segment)).join('/');
  let result: FileSystem.FileSystemUploadResult;
  try {
    result = await FileSystem.uploadAsync(
      SUPABASE_URL.replace(/\/+$/, '') + '/storage/v1/object/' + bucket + '/' + encodedPath,
      localUri,
      {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + accessToken,
          'Content-Type': contentType,
          'x-upsert': 'false'
        }
      }
    );
  } catch (error: any) {
    const message = String(error?.message || error || '');
    throw new Error(/network request failed/i.test(message)
      ? 'The phone could not send the selected file. Check your internet connection and retry.'
      : message || 'The selected file could not be read from this device.');
  }

  if (result.status < 200 || result.status >= 300) {
    let message = 'Storage upload failed (HTTP ' + result.status + ').';
    try {
      const body = JSON.parse(result.body || '{}');
      message = body.message || body.error || body.msg || message;
    } catch {}
    throw new Error(message);
  }
  return result;
}

type Animal = { id: string; tag_number: string; name: string | null; breed: string | null; species?: string | null; sex: 'female' | 'male' | 'unknown' | null; status: string; dam_id?: string | null; sire_id?: string | null; date_of_birth?: string | null; acquisition_date?: string | null; acquisition_type?: string | null; purchase_price?: number | null; notes?: string | null };
type Task = { id: string; title: string; description: string | null; status: string; due_at: string | null };
type Tab = 'Overview' | 'Livestock' | 'Milk' | 'Tasks' | 'Sync' | 'More';
const dbPromise = SQLite.openDatabaseAsync('josdor-offline.db');
const farmDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
function farmCountdown(date: string, hour = 6) {
  if (!date) return '';
  const due = new Date(date.slice(0,10) + 'T' + String(hour).padStart(2,'0') + ':00:00+03:00').getTime();
  const remaining = due - Date.now();
  if (remaining <= 0) return 'due now / check status';
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  return days > 0 ? 'in ' + days + 'd ' + hours + 'h' : 'in ' + hours + 'h';
}
function farmAddDays(dateValue: string, days: number): string {
  const date = new Date(String(dateValue).slice(0,10) + 'T12:00:00');
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + days);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function farmDateAtNoon(dateValue: string): Date {
  return new Date(String(dateValue).slice(0,10) + 'T12:00:00');
}

async function initOffline() {
  const db = await dbPromise;
  await db.execAsync('CREATE TABLE IF NOT EXISTS pending_operations (id TEXT PRIMARY KEY NOT NULL, table_name TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'pending\', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, last_attempt_at TEXT); CREATE TABLE IF NOT EXISTS scheduled_notifications (id TEXT PRIMARY KEY NOT NULL, scheduled_for TEXT NOT NULL);');
  const columns = await db.getAllAsync<{name:string}>('PRAGMA table_info(pending_operations)');
  const names = new Set(columns.map(column => column.name));
  if (!names.has('status')) await db.execAsync("ALTER TABLE pending_operations ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'");
  if (!names.has('attempts')) await db.execAsync('ALTER TABLE pending_operations ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
  if (!names.has('last_error')) await db.execAsync('ALTER TABLE pending_operations ADD COLUMN last_error TEXT');
  if (!names.has('last_attempt_at')) await db.execAsync('ALTER TABLE pending_operations ADD COLUMN last_attempt_at TEXT');
  await db.runAsync("UPDATE pending_operations SET status = 'pending' WHERE status = 'syncing' AND (last_attempt_at IS NULL OR last_attempt_at < ?)", new Date(Date.now() - 10 * 60 * 1000).toISOString());
}
async function scheduleFarmNotification(row: any) {
  try {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('farm-alerts', { name: 'Farm alerts', importance: Notifications.AndroidImportance.MAX, sound: 'default' });
    const permission = await Notifications.getPermissionsAsync();
    const granted = permission.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return;
    await initOffline();
    const db = await dbPromise;
    const existing = await db.getFirstAsync<{id:string}>('SELECT id FROM scheduled_notifications WHERE id = ?', String(row.id));
    if (existing) return;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const alreadyScheduled = scheduled.some(item => item.content.data?.farmNotificationId === row.id || (item.content.title === row.title && item.content.body === row.message));
    if (alreadyScheduled) {
      await db.runAsync('INSERT OR IGNORE INTO scheduled_notifications (id, scheduled_for) VALUES (?, ?)', String(row.id), String(row.scheduled_for || new Date().toISOString()));
      return;
    }
    const at = row.scheduled_for ? new Date(row.scheduled_for) : new Date();
    const trigger: any = at.getTime() > Date.now() + 1000 ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at } : null;
    await Notifications.scheduleNotificationAsync({ content: { title: String(row.title || 'JOSDOR Farm alert'), body: String(row.message || ''), data: { farmNotificationId: row.id } }, trigger });
    await db.runAsync('INSERT OR IGNORE INTO scheduled_notifications (id, scheduled_for) VALUES (?, ?)', String(row.id), at.toISOString());
  } catch (error) { console.warn('JOSDOR local notification:', error); }
}
async function syncScheduledFarmNotifications(farmId: string) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const { data, error } = await supabase.from('josdor_notifications').select('id,title,message,scheduled_for').eq('farm_id', farmId).eq('recipient_user_id', auth.user.id).is('read_at', null).not('scheduled_for', 'is', null).gte('scheduled_for', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).order('scheduled_for', { ascending: true }).limit(100);
  if (error) { console.warn('Could not sync farm reminders:', error.message); return; }
  for (const row of data || []) await scheduleFarmNotification(row);
}
async function cancelFarmNotification(id: string) {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content.data?.farmNotificationId === id) await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    await initOffline();
    const db = await dbPromise;
    await db.runAsync('DELETE FROM scheduled_notifications WHERE id = ?', id);
  } catch (error) { console.warn('Could not cancel farm reminder:', error); }
}
async function clearScheduledFarmNotifications() {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
    await initOffline();
    const db = await dbPromise;
    await db.runAsync('DELETE FROM scheduled_notifications');
  } catch (error) { console.warn('Could not clear local farm reminders:', error); }
}
async function queueOperation(tableName: string, payload: Record<string, unknown>, operation: 'insert'|'update'|'delete'|'upsert' = 'insert', recordId?: string) {
  await initOffline();
  const db = await dbPromise;
  const id = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
  const queuedPayload = { ...payload, __offline_operation: operation, ...(recordId ? { __offline_record_id: recordId } : {}) };
  await db.runAsync('INSERT INTO pending_operations (id, table_name, payload, created_at, status, attempts) VALUES (?, ?, ?, ?, ?, 0)', id, tableName, JSON.stringify(queuedPayload), new Date().toISOString(), 'pending');
  return id;
}
async function queueMilk(payload: Record<string, unknown>) { return queueOperation('josdor_milk_records', payload); }
async function pendingCount() {
  await initOffline();
  const db = await dbPromise;
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM pending_operations');
  return row?.count ?? 0;
}
let syncQueueInFlight: Promise<{ synced: number; pending: number }> | null = null;
async function syncQueue() {
  if (syncQueueInFlight) return syncQueueInFlight;
  const run = syncQueueInternal();
  syncQueueInFlight = run;
  try { return await run; }
  finally { if (syncQueueInFlight === run) syncQueueInFlight = null; }
}
async function syncQueueInternal() {
  const network = await NetInfo.fetch();
  if (!network.isConnected || network.isInternetReachable === false) return { synced: 0, pending: await pendingCount() };
  await initOffline();
  const db = await dbPromise;
  const rows = await db.getAllAsync<{ id: string; table_name: string; payload: string; attempts: number }>(
    "SELECT * FROM pending_operations WHERE status IN ('pending','failed') ORDER BY created_at ASC"
  );
  let synced = 0;
  for (const row of rows) {
    await db.runAsync(
      "UPDATE pending_operations SET status = 'syncing', attempts = attempts + 1, last_attempt_at = ?, last_error = NULL WHERE id = ?",
      new Date().toISOString(), row.id
    );
    try {
      const queued = JSON.parse(row.payload);
      const operation = queued.__offline_operation || 'insert';
      const recordId = queued.__offline_record_id;
      const { __offline_operation, __offline_record_id, ...payload } = queued;
      let error: any = null;
      if (operation === 'update') {
        if (!recordId) throw new Error('Queued update is missing its record ID.');
        const patch = { ...payload }; delete (patch as any).farm_id;
        const updated = await supabase.from(row.table_name).update(patch).eq('id', recordId).eq('farm_id', payload.farm_id).select('id').maybeSingle();
        error = updated.error || (!updated.data ? new Error('The record was not found during sync. Check permissions or refresh the record.') : null);
      } else if (operation === 'delete') {
        if (!recordId) throw new Error('Queued deletion is missing its record ID.');
        const deleted = await supabase.from(row.table_name).delete().eq('id', recordId).eq('farm_id', payload.farm_id).select('id').maybeSingle();
        error = deleted.error || (!deleted.data ? new Error('The record was not found during deletion sync.') : null);
      } else if (operation === 'upsert' && row.table_name === 'josdor_farm_settings') {
        const saved = await supabase.from(row.table_name).upsert(payload, { onConflict: 'farm_id' });
        error = saved.error;
      } else if (row.table_name === 'josdor_payments' && payload.sale_id) {
        const result = await supabase.rpc('josdor_record_sale_payment', { p_sale_id: payload.sale_id, p_method: payload.method, p_amount: payload.amount, p_transaction_reference: payload.transaction_reference || null, p_phone_number: payload.phone_number || null });
        error = result.error;
      } else if (row.table_name === 'josdor_milk_records') {
        const { __milk_selling_price, __milk_sale_notes, ...milkPayload } = payload;
        const saved = await supabase.from('josdor_milk_records')
          .upsert(milkPayload, { onConflict: 'farm_id,animal_id,recorded_on,session' })
          .select('id').single();
        error = saved.error;
        if (!error && saved.data?.id && Object.prototype.hasOwnProperty.call(payload, '__milk_selling_price')) {
          const sale = await supabase.rpc('josdor_sync_milk_sale', {
            p_milk_record_id: saved.data.id,
            p_sold_litres: Number(milkPayload.sold_litres || 0),
            p_unit_price: Number(__milk_selling_price || 0),
            p_notes: typeof __milk_sale_notes === 'string' ? __milk_sale_notes : null
          });
          error = sale.error;
        } else if (!error && !saved.data?.id) {
          error = new Error('Milk record sync did not return a saved record ID');
        }
      } else if (row.table_name === 'josdor_sales') {
        const result = await supabase.rpc('josdor_create_sale', {
          p_farm_id: payload.farm_id, p_sale_number: payload.sale_number, p_customer_id: payload.customer_id || null,
          p_product_type: payload.product_type || 'milk', p_quantity: payload.quantity, p_unit: payload.unit || 'litre',
          p_unit_price: payload.unit_price, p_initial_payment: Number(payload.initial_payment || 0),
          p_sale_date: payload.sale_date ? new Date(String(payload.sale_date) + 'T08:00:00+03:00').toISOString() : new Date().toISOString(),
          p_notes: payload.notes || null
        });
        error = result.error;
      } else if (row.table_name === 'josdor_inventory_movements') {
        const result = await supabase.rpc('josdor_record_inventory_movement', { p_item_id: payload.item_id, p_movement_type: payload.movement_type, p_quantity: payload.quantity, p_unit_cost: payload.unit_cost || 0, p_reference: payload.reference || null, p_notes: payload.notes || null });
        error = result.error;
      } else {
        const result = await supabase.from(row.table_name).insert(payload);
        error = result.error;
      }
      if (error) throw error;
      await db.runAsync('DELETE FROM pending_operations WHERE id = ?', row.id);
      synced += 1;
    } catch (syncError: any) {
      const message = String(syncError?.message || syncError || 'Sync failed').slice(0, 500);
      const needsReview = ['josdor_sales', 'josdor_payments', 'josdor_inventory_movements'].includes(row.table_name);
      await db.runAsync(
        'UPDATE pending_operations SET status = ?, last_error = ? WHERE id = ?',
        needsReview ? 'review' : 'failed', message, row.id
      );
    }
  }
  return { synced, pending: await pendingCount() };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTab] = useState<Tab>('Overview');
  const [farmId, setFarmId] = useState<string | null>(null);
  const [farmName, setFarmName] = useState('Your farm');
  const [profileName, setProfileName] = useState('');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [accountType, setAccountType] = useState<string>('');
  const [globalStats, setGlobalStats] = useState<any>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [milkToday, setMilkToday] = useState(0);
  const [dashboardStats, setDashboardStats] = useState<any>({ milkWeek: 0, expensesMonth: 0, salesMonth: 0, outstanding: 0, health: 0, lowStock: 0, active: 0, todayRevenue: 0, todayExpenses: 0, todayFeedCost: 0, todayOperating: 0 });
  const [pending, setPending] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [appUpdate, setAppUpdate] = useState<{version:string; url:string; notes:string; size:number} | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [updateCenterOpen, setUpdateCenterOpen] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    let active = true;
    let checking = false;
    const checkForUpdate = async () => {
      if (checking) return;
      checking = true;
      try {
        const response = await fetch('https://api.github.com/repos/NCHSMlearning/campusnexsus/releases?per_page=30', {
          headers: { Accept: 'application/vnd.github+json', 'Cache-Control': 'no-cache' }
        });
        if (!response.ok) return;
        // GitHub releases currently publish an Android APK. Never offer that APK to iOS users.
        if (Platform.OS !== 'android') {
          if (active) { setAppUpdate(null); setUpdateDismissed(false); setUpdateCenterOpen(false); }
          return;
        }
        const releases = await response.json();
        const release = Array.isArray(releases) ? releases.find((item: any) => /^josdor-farm-v\d+\.\d+\.\d+$/i.test(String(item.tag_name || '')) && !item.draft && !item.prerelease) : null;
        if (!release) return;
        const latest = String(release.tag_name || '').replace(/^josdor-farm-v/i, '');
        const current = Application.nativeApplicationVersion || '0.0.0';
        const parts = (value: string) => value.split('.').map((part: string) => Number.parseInt(part, 10) || 0);
        const a = parts(latest), b = parts(current);
        const newer = latest && (a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2]))));
        const apk = Array.isArray(release.assets) ? release.assets.find((asset: any) => String(asset.name || '').toLowerCase().endsWith('.apk')) : null;
        if (active && newer && apk?.browser_download_url) {
          setAppUpdate({ version: latest, url: apk.browser_download_url, notes: cleanReleaseNotes(String(release.body || '')), size: Number(apk.size || 0) });
          setUpdateDismissed(false);
          // Notify once per released version while the app is running. Remote delivery
          // while the app is closed requires the separate Expo push dispatcher.
          const notifiedKey = 'josdor_last_notified_app_version';
          const lastNotified = await SecureStore.getItemAsync(notifiedKey).catch(() => null);
          if (lastNotified !== latest) {
            const permission = await Notifications.getPermissionsAsync();
            const granted = permission.granted || (await Notifications.requestPermissionsAsync()).granted;
            if (granted) {
              if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('app-updates', { name: 'JOSDOR app updates', importance: Notifications.AndroidImportance.HIGH, sound: 'default' });
              await Notifications.scheduleNotificationAsync({
                content: { title: 'JOSDOR update available', body: 'Version ' + latest + ' is ready. Open JOSDOR to download and install the update.', data: { type: 'app_update', version: latest } },
                trigger: null
              });
              await SecureStore.setItemAsync(notifiedKey, latest);
            }
          }
        } else if (active && !newer) { setAppUpdate(null); setUpdateDismissed(false); setUpdateCenterOpen(false); }
      } catch (error) {
        console.warn('JOSDOR update check:', error);
      } finally {
        checking = false;
      }
    };
    checkForUpdate();
    const interval = setInterval(checkForUpdate, 10 * 60 * 1000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') checkForUpdate(); });
    return () => { active = false; clearInterval(interval); subscription.remove(); };
  }, []);


  useEffect(() => {
    initOffline().catch(() => undefined);
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    }).catch(error => {
      console.warn('JOSDOR session restore:', error);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => { if (!next) clearScheduledFarmNotifications().catch(() => undefined); setSession(next); });
    return () => data.subscription.unsubscribe();
  }, []);

  const loadFarm = useCallback(async () => {
    if (!session?.user) return;
    const { data: profile } = await supabase.from('josdor_user_profiles').select('account_type,full_name,is_active').eq('user_id', session.user.id).maybeSingle();
    const superAdmin = profile?.is_active !== false && (profile?.account_type === 'super_admin' || session.user.app_metadata?.josdor_role === 'super_admin' || session.user.app_metadata?.josdor_account_type === 'super_admin');
    setProfileName(profile?.full_name || String(session.user.user_metadata?.full_name || session.user.email || ''));
    setAccountType(String(profile?.account_type || session.user.user_metadata?.josdor_account_type || session.user.user_metadata?.account_type || ''));
    setIsSuperAdmin(!!superAdmin);
    if (superAdmin) {
      setFarmId(null);
      setFarmName('JOSDOR Control Centre');
      setAnimals([]); setTasks([]); setMilkToday(0);
      const { data, error } = await supabase.functions.invoke('josdor-account-admin', { body: { action: 'superadmin_overview' } });
      if (error || data?.error) {
        console.warn('JOSDOR super admin overview:', error?.message || data?.error);
        setGlobalStats(null);
      } else setGlobalStats(data);
      setPending(await pendingCount());
      return;
    }
    setGlobalStats(null);
    if (profile?.account_type === 'vendor') {
      setFarmId(null); setFarmName('Vendor Portal'); setAnimals([]); setTasks([]); setMilkToday(0);
      setPending(await pendingCount()); return;
    }
    const { data: member, error: memberError } = await supabase
      .from('josdor_farm_members').select('farm_id').eq('user_id', session.user.id).eq('is_active', true).limit(1).maybeSingle();
    if (memberError) console.warn('JOSDOR membership:', memberError.message);
    if (!member) {
      const { data: vendor } = await supabase.from('josdor_vendors').select('farm_id').eq('user_id', session.user.id).eq('status','active').limit(1).maybeSingle();
      if (vendor?.farm_id) {
        setFarmId(vendor.farm_id);
        const { data: vendorFarm } = await supabase.from('josdor_farms').select('name').eq('id',vendor.farm_id).maybeSingle();
        if (vendorFarm?.name) setFarmName(vendorFarm.name);
      } else setFarmId(null);
      setPending(await pendingCount()); return;
    }
    setFarmId(member.farm_id);
    const monthKey = farmDate().slice(0, 7);
    const weekStart = farmAddDays(farmDate(), -6);
    const [farm, herd, milk, taskRows, expenses, sales, health, stock, forecasts, feed] = await Promise.all([
      supabase.from('josdor_farms').select('name').eq('id', member.farm_id).maybeSingle(),
      supabase.from('josdor_animals').select('id,tag_number,name,breed,sex,status,dam_id,sire_id,species,date_of_birth,acquisition_date,acquisition_type,purchase_price,notes').eq('farm_id', member.farm_id).order('tag_number'),
      supabase.from('josdor_milk_records').select('quantity_litres,recorded_on').eq('farm_id', member.farm_id).gte('recorded_on', weekStart),
      supabase.from('josdor_tasks').select('id,title,description,status,due_at').eq('farm_id', member.farm_id).neq('status', 'completed').order('created_at', { ascending: false }),
      supabase.from('josdor_expenses').select('amount,expense_date').eq('farm_id', member.farm_id).gte('expense_date', monthKey + '-01'),
      supabase.from('josdor_sales').select('total_amount,amount_paid,sale_date').eq('farm_id', member.farm_id).gte('sale_date', monthKey + '-01'),
      supabase.from('josdor_health_records').select('id').eq('farm_id', member.farm_id),
      supabase.from('josdor_inventory_items').select('quantity_on_hand,reorder_level').eq('farm_id', member.farm_id),
      supabase.from('josdor_reproduction_forecasts').select('pregnancy_confirmed,next_expected_heat_date,expected_calving_date').eq('farm_id', member.farm_id),
      supabase.from('josdor_feed_records').select('cost,recorded_on').eq('farm_id', member.farm_id).gte('recorded_on', monthKey + '-01')
    ]);
    if (farm.data?.name) setFarmName(farm.data.name);
    if (herd.error) console.warn(herd.error.message);
    if (milk.error) console.warn(milk.error.message);
    setAnimals(herd.data ?? []);
    setMilkToday((milk.data ?? []).filter(row => row.recorded_on === farmDate()).reduce((sum, row) => sum + Number(row.quantity_litres || 0), 0));
    setTasks(taskRows.data ?? []);
    const forecastRows=forecasts.data||[];const feedRows=feed.data||[];const expenseRows=expenses.data||[];const saleRows=sales.data||[];const today=farmDate();const heatWindow=farmAddDays(today,7);const calvingWindow=farmAddDays(today,14);const todayRevenue=saleRows.filter(r=>String(r.sale_date||'').slice(0,10)===today).reduce((n,r)=>n+Number(r.total_amount||0),0);const todayExpenses=expenseRows.filter(r=>r.expense_date===today).reduce((n,r)=>n+Number(r.amount||0),0);const todayFeedCost=feedRows.filter(r=>r.recorded_on===today).reduce((n,r)=>n+Number(r.cost||0),0);setDashboardStats({ milkWeek: (milk.data ?? []).reduce((n, r) => n + Number(r.quantity_litres || 0), 0), expensesMonth: expenseRows.reduce((n, r) => n + Number(r.amount || 0), 0), feedCostMonth: feedRows.reduce((n,r)=>n+Number(r.cost||0),0), salesMonth: saleRows.reduce((n, r) => n + Number(r.total_amount || 0), 0), outstanding: saleRows.reduce((n, r) => n + Math.max(0, Number(r.total_amount || 0) - Number(r.amount_paid || 0)), 0), todayRevenue, todayExpenses, todayFeedCost, todayOperating: todayRevenue-todayExpenses-todayFeedCost, health: health.data?.length ?? 0, lowStock: (stock.data ?? []).filter(r => Number(r.quantity_on_hand || 0) <= Number(r.reorder_level || 0)).length, active: (herd.data ?? []).filter(a => a.status === 'active').length, pregnant: forecastRows.filter(r=>r.pregnancy_confirmed).length, heatSoon: forecastRows.filter(r=>r.next_expected_heat_date&&r.next_expected_heat_date>=today&&r.next_expected_heat_date<=heatWindow).length, calvingSoon: forecastRows.filter(r=>r.pregnancy_confirmed&&r.expected_calving_date&&r.expected_calving_date>=today&&r.expected_calving_date<=calvingWindow).length });
    setPending(await pendingCount());
  }, [session]);

  useEffect(() => {
    if (session) {
      loadFarm();
      syncQueue().then(loadFarm).catch(() => undefined);
    } else {
      setFarmId(null); setAnimals([]); setTasks([]); setMilkToday(0); setAccountType('');
    }
  }, [session, loadFarm]);

  useEffect(() => {
    if (!session?.user) return;
    let active = true;
    const channel = supabase.channel('josdor-user-notifications-' + session.user.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'josdor_notifications', filter: 'recipient_user_id=eq.' + session.user.id }, payload => {
        if (!active) return;
        const row: any = payload.new;
        if (row?.id && row?.title && row?.message) {
          scheduleFarmNotification(row).catch(error => console.warn('JOSDOR in-app notification:', error?.message || error));
        }
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [session]);

  useEffect(() => {
    if (!session || !farmId) return;
    let active = true;
    syncScheduledFarmNotifications(farmId).catch(() => undefined);
    const channel = supabase.channel('josdor-farm-alerts-' + farmId)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'josdor_notifications', filter: 'farm_id=eq.' + farmId }, payload => {
        if (!active) return;
        const row: any = payload.new;
        if (row.recipient_user_id === session.user.id && row.read_at) cancelFarmNotification(String(row.id));
      })
      .subscribe();
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active' && active) syncScheduledFarmNotifications(farmId).catch(() => undefined);
    });
    return () => { active = false; appState.remove(); supabase.removeChannel(channel); };
  }, [session, farmId]);

  useEffect(() => {
    if (!session) return;
    const unsubscribe = NetInfo.addEventListener(state => {
      if (state.isConnected && state.isInternetReachable !== false) {
        syncQueue().then(loadFarm).catch(() => undefined);
      }
    });
    return unsubscribe;
  }, [session, loadFarm]);
  useEffect(() => {
    if (!session?.user || !farmId) return;
    const channel = supabase.channel('josdor-dashboard-live-' + farmId);
    ['josdor_milk_records','josdor_sales','josdor_payments','josdor_expenses','josdor_feed_records'].forEach(table => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: 'farm_id=eq.' + farmId }, () => {
        loadFarm().catch(error => console.warn('JOSDOR live dashboard refresh:', error));
      });
    });
    channel.subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session?.user?.id, farmId, loadFarm]);
async function checkForUpdatesNow() {
    try {
      const response = await fetch('https://api.github.com/repos/NCHSMlearning/campusnexsus/releases?per_page=30', { headers: { Accept: 'application/vnd.github+json', 'Cache-Control': 'no-cache' } });
      if (!response.ok) throw new Error('Could not reach the JOSDOR release service. Please try again.');
      const releases = await response.json();
      const release = Array.isArray(releases) ? releases.find((item: any) => /^josdor-farm-v\d+\.\d+\.\d+$/i.test(String(item.tag_name || '')) && !item.draft && !item.prerelease) : null;
      if (!release) throw new Error('No published JOSDOR release was found.');
      const latest = String(release.tag_name || '').replace(/^josdor-farm-v/i, '');
      const current = Application.nativeApplicationVersion || '0.0.0';
      const parts = (value: string) => value.split('.').map((part: string) => Number.parseInt(part, 10) || 0);
      const a = parts(latest), b = parts(current);
      const newer = a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])));
      const apk = Array.isArray(release.assets) ? release.assets.find((asset: any) => String(asset.name || '').toLowerCase().endsWith('.apk')) : null;
      if (newer && apk?.browser_download_url) {
        setAppUpdate({ version: latest, url: apk.browser_download_url, notes: cleanReleaseNotes(String(release.body || '')), size: Number(apk.size || 0) });
        setUpdateDismissed(false);
        Alert.alert('Update available', 'JOSDOR ' + latest + ' is ready to install.');
      } else {
        setAppUpdate(null);
        setUpdateDismissed(false);
        Alert.alert('You are up to date', 'You are using JOSDOR ' + current + ', the latest released version.');
      }
    } catch (error: any) {
      Alert.alert('Update check failed', error?.message || 'Please check your connection and try again.');
    }
  }

  function openUpdateCenter() {
    if (appUpdate?.url) { setUpdateCenterOpen(true); setUpdateDismissed(false); }
    else checkForUpdatesNow();
  }

  async function downloadAndInstallUpdate() {
    if (!appUpdate?.url || downloadingUpdate) return;
    if (Platform.OS !== 'android') {
      Alert.alert('Update available', 'Please install the Android update on an Android device.');
      return;
    }
    try {
      setDownloadingUpdate(true); setDownloadProgress(0);
      const fileUri = (FileSystem.cacheDirectory || FileSystem.documentDirectory || '') + 'josdor-farm-' + appUpdate.version + '.apk';
      if (!fileUri) throw new Error('App storage is unavailable. Please try again.');
      const downloadTask = FileSystem.createDownloadResumable(
        appUpdate.url,
        fileUri,
        { headers: { Accept: 'application/octet-stream' } },
        (result) => {
          const reportedTotal = Number(result.totalBytesExpectedToWrite || 0);
          const total = reportedTotal > 0 ? reportedTotal : Number(appUpdate.size || 0);
          if (total > 0) setDownloadProgress(Math.min(99, Math.floor((result.totalBytesWritten / total) * 100)));
        }
      );
      const download = await downloadTask.downloadAsync();
      if (!download?.uri) throw new Error('The APK download did not complete. Check your connection and retry.');

      // Verify the complete APK is present before handing it to Android Package Installer.
      const info = await FileSystem.getInfoAsync(download.uri);
      if (!info.exists || !info.size || info.size < 1024 * 1024) {
        throw new Error('The downloaded APK is incomplete. Please retry the download.');
      }
      if (appUpdate.size > 0 && info.size !== appUpdate.size) {
        throw new Error('The APK download is incomplete (' + Math.round(info.size / 1024 / 1024) + ' MB of ' + Math.round(appUpdate.size / 1024 / 1024) + ' MB). Please retry on a stable connection.');
      }

      setDownloadProgress(100);
      const contentUri = await FileSystem.getContentUriAsync(download.uri);
      // INSTALL_PACKAGE explicitly opens Android's package installer for the downloaded APK.
      await IntentLauncher.startActivityAsync('android.intent.action.INSTALL_PACKAGE', {
        data: contentUri,
        type: 'application/vnd.android.package-archive',
        flags: 1
      });

      // Returning from the installer without a version change means the user cancelled
      // or Android blocked installation (commonly "Allow from this source").
      const installedVersion = Application.nativeApplicationVersion || '0.0.0';
      if (installedVersion === appUpdate.version) {
        setAppUpdate(null); setUpdateCenterOpen(false); setUpdateDismissed(false);
        Alert.alert('JOSDOR updated', 'Version ' + installedVersion + ' is installed successfully.');
      } else {
        Alert.alert(
          'Installation not completed',
          'The APK downloaded successfully, but Android has not confirmed installation of version ' + appUpdate.version + '. In the Android installer, tap Install and then Open. If Android blocks the installer, enable "Allow from this source" for JOSDOR under Settings > Install unknown apps, then try again.'
        );
      }
    } catch (error:any) {
      Alert.alert('Update could not be installed', error?.message || 'The APK could not be opened by Android. Check Install unknown apps permission and try again.');
    } finally { setDownloadingUpdate(false); }
  }

  async function refresh() {
    setRefreshing(true);
    try {
      const result = await syncQueue();
      await loadFarm();
      if (result.synced) Alert.alert('Sync complete', result.synced + ' offline record(s) uploaded.');
      if (result.pending > 0 && result.synced === 0) Alert.alert('Sync pending', result.pending + ' record(s) remain on this device. Check your connection and try again.');
    } catch (error:any) {
      Alert.alert('Refresh incomplete', error?.message || 'Could not refresh farm data. Your saved records have not been deleted.');
    } finally {
      setRefreshing(false);
    }
  }

  if (!authReady) return <Splash />;
  if (!session) return <SafeAreaProvider><AuthScreen appUpdate={appUpdate} dismissed={updateDismissed && !updateCenterOpen} onDismiss={() => { setUpdateDismissed(true); setUpdateCenterOpen(false); }} onUpdate={downloadAndInstallUpdate} onCheckUpdates={checkForUpdatesNow} downloading={downloadingUpdate} progress={downloadProgress} /></SafeAreaProvider>;
  if (session.user.app_metadata?.josdor_require_password_change === true || session.user.user_metadata?.require_password_change === true) return <SafeAreaProvider><PasswordChangeScreen onComplete={nextSession => { if (nextSession) setSession(nextSession); }} /></SafeAreaProvider>;
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor="#075B43" />
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right', 'bottom']}>
        {accountType === 'vendor' ? <VendorDashboard profileName={profileName} onSignOut={async () => { const { error } = await supabase.auth.signOut(); if (error) Alert.alert('Sign out failed', error.message); }} /> : <>
        {tab === 'Overview' && <Dashboard farmName={farmName} profileName={profileName} isSuperAdmin={isSuperAdmin} globalStats={globalStats} farmId={farmId} animals={animals} milkToday={milkToday} stats={dashboardStats} tasks={tasks} pending={pending} onSetup={loadFarm} onNavigate={setTab} onRefresh={refresh} refreshing={refreshing} onOpenUpdates={openUpdateCenter} hasAppUpdate={!!appUpdate} />}
        {tab === 'Livestock' && <Livestock farmId={farmId} animals={animals} reload={loadFarm} />}
        {tab === 'Milk' && <MilkScreen farmId={farmId} animals={animals} milkToday={milkToday} pending={pending} reload={loadFarm} />}
        {tab === 'Tasks' && <TasksScreen farmId={farmId} tasks={tasks} reload={loadFarm} />}
        {tab === 'Sync' && <SyncCentre onRetry={refresh} /> }
        {tab === 'More' && <MoreScreen email={session.user.email || ''} farmId={farmId} animals={animals} isSuperAdmin={isSuperAdmin} onSignOut={async () => { const { error } = await supabase.auth.signOut(); if (error) Alert.alert('Sign out failed', error.message); }} />}
        <UpdatePrompt appUpdate={appUpdate} dismissed={updateDismissed && !updateCenterOpen} onDismiss={() => { setUpdateDismissed(true); setUpdateCenterOpen(false); }} onUpdate={downloadAndInstallUpdate} downloading={downloadingUpdate} progress={downloadProgress} />
        <View style={s.tabBar}>
          {(['Overview', 'Livestock', 'Milk', 'Tasks', 'Sync', 'More'] as Tab[]).map(item => {
            const active = tab === item;
            return <TouchableOpacity key={item} accessibilityRole="button" accessibilityState={{selected:active}} onPress={() => setTab(item)} style={s.tabItem} activeOpacity={0.78}>
              <View style={s.tabIconWrap}><TabIcon name={item} active={active}/></View>
              <Text style={[s.tabLabel,active&&s.tabLabelActive]}>{item}</Text>
              {active&&<View style={s.tabActiveLine}/>}
            </TouchableOpacity>;
          })}
        </View>
        </>}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}


function VendorMetric({icon,value,label,tint}:any) { return <View style={[s.referenceMetric,{backgroundColor:tint}]}><View style={s.referenceMetricIcon}><Text style={{fontSize:22}}>{icon}</Text></View><View style={{flex:1,minWidth:0}}><Text style={s.referenceMetricValue}>{value ?? '—'}</Text><Text style={s.referenceMetricLabel}>{label}</Text></View></View>; }

function VendorDashboard({ profileName, onSignOut }: any) {
  const [data,setData]=useState<any>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try { const {data:result,error:invokeError}=await supabase.functions.invoke('josdor-account-admin',{body:{action:'get_vendor_dashboard'}});
      if(invokeError)throw invokeError;if(result?.error)throw new Error(result.error);setData(result);
    } catch(e:any){setError(e?.message||'Could not load your vendor account.');} finally {setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  const money=(v:any)=>'KES '+Number(v||0).toLocaleString('en-KE',{maximumFractionDigits:2});
  return <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={load}/>}>
    <View style={s.referenceBrandBar}><View style={s.referenceBrand}><SvgUri uri="https://raw.githubusercontent.com/NCHSMlearning/campusnexsus/main/josdor/assets/josdor-logo.svg" width={54} height={54}/><View><Text style={s.referenceBrandName}>JOSDOR</Text><Text style={s.referenceBrandSub}>Vendor Portal</Text></View></View><TouchableOpacity onPress={onSignOut}><Text style={s.link}>Sign out</Text></TouchableOpacity></View>
    <Text style={s.eyebrow}>VENDOR ACCOUNT</Text><Text style={s.pageTitle}>Welcome, {profileName?.split(' ')[0]||'Vendor'}</Text>
    {loading&&!data?<ActivityIndicator color={C.green}/>:error?<View style={s.formCard}><Text style={s.muted}>{error}</Text><PrimaryButton title="Retry" onPress={load}/></View>:<>
      <View style={s.formCard}><Text style={s.fieldLabel}>VENDOR DETAILS</Text><Text style={s.cardTitle}>{data?.vendor?.business_name||data?.vendor?.contact_name||'Registered vendor'}</Text><Text style={s.muted}>Vendor number: {data?.vendor?.vendor_number||'—'} · {data?.farm_name||'Farm'}</Text><Text style={s.muted}>Status: {data?.vendor?.status||'—'}</Text></View>
      <View style={s.referenceMetricsGrid}>
        <VendorMetric icon="🥛" value={Number(data?.totals?.litres||0).toLocaleString('en-KE')} label="Litres delivered" tint="#E7F8EB"/>
        <VendorMetric icon="💰" value={money(data?.totals?.gross||0)} label="Total value" tint="#E7F2FF"/>
        <VendorMetric icon="✓" value={money(data?.totals?.paid||0)} label="Payments received" tint="#E8F7EF"/>
        <VendorMetric icon="◷" value={money(data?.totals?.balance||0)} label="Outstanding balance" tint="#FFF3E3"/>
      </View>
      <Text style={s.sectionTitle}>Recent milk collections</Text>
      {(data?.collections||[]).length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No milk collections have been recorded yet.</Text></View>:(data.collections||[]).slice(0,30).map((r:any)=><View key={r.id} style={s.listCard}><View style={{flex:1}}><Text style={s.listTitle}>{new Date(r.collection_date+'T12:00:00').toLocaleDateString('en-KE')} · {Number(r.accepted_litres||0).toLocaleString('en-KE')} L accepted</Text><Text style={s.listSub}>{Number(r.quantity_litres||0).toLocaleString('en-KE')} L delivered · {r.quality_grade||'Not graded'}</Text></View><Text style={s.listTitle}>{money(r.gross_amount)}</Text></View>)}
      <Text style={s.sectionTitle}>Payment history</Text>
      {(data?.settlements||[]).length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No payments have been recorded yet.</Text></View>:(data.settlements||[]).slice(0,30).map((r:any)=><View key={r.id} style={s.listCard}><View style={{flex:1}}><Text style={s.listTitle}>{new Date(r.paid_at).toLocaleDateString('en-KE')}</Text><Text style={s.listSub}>{String(r.method||'').toUpperCase()} · {r.reference||'No reference'}</Text></View><Text style={s.listTitle}>{money(r.amount)}</Text></View>)}
    </>}
  </ScrollView>;
}

function SyncCentre({ onRetry }: { onRetry: () => Promise<void> }) {
  const [rows, setRows] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const load = useCallback(async () => {
    await initOffline();
    const db = await dbPromise;
    const data = await db.getAllAsync<any>('SELECT id, table_name, payload, created_at, status, attempts, last_error FROM pending_operations ORDER BY created_at DESC');
    setRows(data);
  }, []);
  useEffect(() => {
    load().catch(error => console.warn('Sync Centre:', error));
    const unsubscribe = NetInfo.addEventListener(state => setOnline(!!state.isConnected && state.isInternetReachable !== false));
    return unsubscribe;
  }, [load]);
  const counts = useMemo(() => ({
    pending: rows.filter(row => row.status === 'pending').length,
    failed: rows.filter(row => row.status === 'failed').length,
    review: rows.filter(row => row.status === 'review').length,
    syncing: rows.filter(row => row.status === 'syncing').length
  }), [rows]);
  async function retry() {
    if (busy) return;
    setBusy(true);
    try { await onRetry(); await load(); }
    finally { setBusy(false); }
  }
  const pretty = (name: string) => name.replace(/^josdor_/, '').replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  return <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={busy} onRefresh={retry} tintColor={C.green}/>}>
    <View style={s.syncHero}>
      <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
        <View><Text style={s.syncEyebrow}>OPERATIONS HEALTH</Text><Text style={s.syncHeroTitle}>Sync Centre</Text></View>
        <View style={[s.syncOnlinePill,{backgroundColor:online===false?'#FDE8E8':'#DDF7EF'}]}><View style={[s.syncStatusDot,{backgroundColor:online===false?C.red:C.green}]}/><Text style={[s.syncOnlineText,{color:online===false?'#B54747':C.forest}]}>{online===null?'Checking':online?'Online':'Offline'}</Text></View>
      </View>
      <Text style={s.syncHeroCopy}>Your farm records stay on this device until they are safely synchronised.</Text>
      <TouchableOpacity style={s.syncPrimary} onPress={retry} disabled={busy || online===false} activeOpacity={0.85}><Text style={s.syncPrimaryText}>{busy?'Synchronising…':'Synchronise now  →'}</Text></TouchableOpacity>
    </View>
    <View style={s.syncMetrics}>
      <View style={s.syncMetric}><Text style={s.syncMetricValue}>{counts.pending}</Text><Text style={s.syncMetricLabel}>Pending</Text></View>
      <View style={s.syncMetric}><Text style={[s.syncMetricValue,{color:C.red}]}>{counts.failed + counts.review}</Text><Text style={s.syncMetricLabel}>Needs attention</Text></View>
      <View style={s.syncMetric}><Text style={[s.syncMetricValue,{color:C.blue}]}>{counts.syncing}</Text><Text style={s.syncMetricLabel}>In progress</Text></View>
    </View>
    <View style={s.syncSectionHead}><View><Text style={s.syncSectionTitle}>Device queue</Text><Text style={s.syncSectionSub}>{rows.length} unsynchronised record(s)</Text></View><TouchableOpacity onPress={load}><Text style={s.syncRefresh}>Refresh</Text></TouchableOpacity></View>
    {rows.length===0 ? <View style={s.syncEmpty}><View style={s.syncEmptyIcon}><Text style={{fontSize:28}}>✓</Text></View><Text style={s.syncEmptyTitle}>All caught up</Text><Text style={s.syncEmptyCopy}>There are no records waiting to sync on this device.</Text></View> :
      rows.map(row => <View key={row.id} style={s.syncRow}>
        <View style={s.syncRowIcon}><Text style={{fontSize:18}}>⇄</Text></View>
        <View style={{flex:1,minWidth:0}}><Text style={s.syncRowTitle}>{pretty(row.table_name)}</Text><Text style={s.syncRowMeta}>{new Date(row.created_at).toLocaleString()} · {Number(row.attempts||0)} attempt(s)</Text>{!!row.last_error&&<Text style={s.syncError} numberOfLines={2}>{row.last_error}</Text>}</View>
        <View style={[s.syncState,{backgroundColor:(row.status==='failed'||row.status==='review')?'#FDE8E8':row.status==='syncing'?'#EAF0FF':'#FFF2DE'}]}><Text style={[s.syncStateText,{color:(row.status==='failed'||row.status==='review')?C.red:row.status==='syncing'?C.blue:'#9B6A1D'}]}>{row.status==='review'?'Review required':row.status==='failed'?'Failed':row.status==='syncing'?'Syncing':'Pending'}</Text></View>
      </View>)
    }
    <Text style={s.syncFootnote}>Financial transactions with uncertain server responses are held for review and are not automatically retried. Check the server record before taking further action; this avoids silently posting the same sale, payment or stock movement twice.</Text>
  </ScrollView>;
}

function UpdatePrompt({ appUpdate, dismissed, onDismiss, onUpdate, downloading, progress }: any) {
  return <Modal visible={!!appUpdate && !dismissed} transparent animationType="fade" onRequestClose={onDismiss}>
    <View style={s.updateOverlay}>
      <View style={s.updateCard}>
        <View style={s.updateIcon}><Text style={{fontSize:27,color:C.green}}>↑</Text></View>
        <Text style={s.updateEyebrow}>UPDATE AVAILABLE</Text>
        <Text style={s.updateTitle}>A new JOSDOR is ready</Text>
        <Text style={s.updateVersion}>Version {appUpdate?.version}</Text>
        <Text style={s.updateNotes} numberOfLines={4}>{appUpdate?.notes}</Text>
        <PrimaryButton title={downloading ? `Downloading update… ${progress}%` : "Download & install update"} onPress={onUpdate} disabled={downloading} />
        <TouchableOpacity onPress={onDismiss} style={s.updateLater}><Text style={s.muted}>Remind me later</Text></TouchableOpacity>
      </View>
    </View>
  </Modal>;
}

function Splash() {
  return <View style={s.splash}><SvgUri uri="https://raw.githubusercontent.com/NCHSMlearning/campusnexsus/main/josdor/assets/josdor-logo.svg" width={230} height={230} /><Text style={s.brand}>JOSDOR</Text><Text style={s.brandSub}>FARM MANAGEMENT</Text><ActivityIndicator color="#CFE6D4" style={{ marginTop: 24 }} /></View>;
}

function AuthScreen({ appUpdate, dismissed, onDismiss, onUpdate, onCheckUpdates, downloading, progress }: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!email.trim() || password.length < 6) return Alert.alert('Check your details', 'Enter a valid email and a password of at least six characters.');
    if (busy) return;
    setBusy(true);
    try {
      const result = register
        ? await supabase.auth.signUp({ email: email.trim(), password, options: { data: { account_type: 'employer', josdor_account_type: 'employer', full_name: email.trim().split('@')[0] } } })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) return Alert.alert(register ? 'Registration failed' : 'Sign in failed', result.error.message);
      if (register && !result.data.session) Alert.alert('Confirm your email', 'Check your inbox, confirm your account, then sign in.');
    } catch (error: any) {
      Alert.alert(register ? 'Registration failed' : 'Sign in failed', error?.message || 'The request could not be completed. Check your internet connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  return <SafeAreaView style={s.authPage}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.authContent} keyboardShouldPersistTaps="handled">
        <View style={s.authBrand}><SvgUri uri="https://raw.githubusercontent.com/NCHSMlearning/campusnexsus/main/josdor/assets/josdor-logo.svg" width={220} height={220} /><Text style={s.tagline}>Your farm. Every detail. In control.</Text></View>
        {!!appUpdate && !dismissed && <View style={s.loginUpdateCard}>
          <View style={s.loginUpdateTop}><View style={s.loginUpdateIcon}><Text style={{fontSize:19}}>↻</Text></View><View style={{flex:1}}><Text style={s.loginUpdateEyebrow}>NEW VERSION AVAILABLE</Text><Text style={s.loginUpdateTitle}>JOSDOR {appUpdate.version}</Text></View><TouchableOpacity onPress={onDismiss} accessibilityLabel="Dismiss update notice"><Text style={s.loginUpdateClose}>×</Text></TouchableOpacity></View>
          <Text style={s.loginUpdateNotes} numberOfLines={3}>{appUpdate.notes}</Text>
          <PrimaryButton title={downloading ? `Downloading update… ${progress}%` : "Download & install update"} onPress={onUpdate} disabled={downloading} />
          <TouchableOpacity onPress={onDismiss} style={{alignItems:'center',paddingTop:4}}><Text style={s.loginUpdateLater}>Continue to sign in</Text></TouchableOpacity>
        </View>}
        <View style={s.panel}>
          <Text style={s.panelTitle}>{register ? 'Create your account' : 'Welcome back'}</Text>
          <Text style={s.muted}>Secure access to your farm operations.</Text>
          <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
          <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry />
          <PrimaryButton title={busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'} onPress={submit} disabled={busy} />
          <TouchableOpacity onPress={() => setRegister(!register)} style={{ padding: 10, alignItems: 'center' }}><Text style={s.link}>{register ? 'Already registered? Sign in' : 'New to JOSDOR? Create an account'}</Text></TouchableOpacity>
        </View>
        <View style={{alignItems:'center',gap:7,paddingTop:4,paddingBottom:8}}>
          <Text style={s.authFooter}>PRIVATE FARM WORKSPACE · SECURE ACCESS</Text>
          <Text style={{color:'#A9B6B1',fontSize:11,fontWeight:'700'}}>INSTALLED VERSION {Application.nativeApplicationVersion || 'Unknown'}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={onCheckUpdates} style={{paddingVertical:8,paddingHorizontal:14}}>
            <Text style={{color:C.green,fontSize:13,fontWeight:'800'}}>↻  Check for updates</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function PasswordChangeScreen({ onComplete }: { onComplete: (nextSession: Session | null) => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (password.length < 8) return Alert.alert('Password too short', 'Choose a new password with at least eight characters.');
    if (password !== confirm) return Alert.alert('Passwords do not match', 'Enter the same new password in both fields.');
    if (busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('josdor-account-admin', {
        body: { action: 'complete_password_change', new_password: password }
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) throw refreshError;
      if (!refreshed.session) throw new Error('Your session could not be refreshed. Sign in again with your new password.');
      onComplete(refreshed.session);
    } catch (error: any) {
      Alert.alert('Password change not completed', error?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return <SafeAreaView style={s.authPage}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.authContent} keyboardShouldPersistTaps="handled">
        <View style={s.authBrand}><SvgUri uri="https://raw.githubusercontent.com/NCHSMlearning/campusnexsus/main/josdor/assets/josdor-logo.svg" width={180} height={180} /><Text style={s.tagline}>Secure your farm workspace.</Text></View>
        <View style={s.panel}>
          <Text style={s.panelTitle}>Change your temporary password</Text>
          <Text style={s.muted}>Your administrator created this account. Set a private password before continuing to JOSDOR.</Text>
          <Field label="NEW PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry />
          <Field label="CONFIRM NEW PASSWORD" value={confirm} onChangeText={setConfirm} placeholder="Enter the new password again" secureTextEntry />
          <PrimaryButton title={busy ? 'Updating password…' : 'Save new password'} onPress={submit} disabled={busy} />
        </View>
        <Text style={s.authFooter}>PASSWORD CHANGE REQUIRED · SECURE ACCESS</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function TabIcon({name,active}:{name:string;active:boolean}) {
  const color=active?'#07834D':'#718078';
  const common={stroke:color,strokeWidth:2.1,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,fill:'none' as const};
  return <Svg width={27} height={27} viewBox="0 0 28 28">
    {name==='Overview'&&<><Path {...common} d="M3.5 12.5 14 3.5l10.5 9"/><Path {...common} d="M6.5 11.5v12h15v-12M11 23.5v-7h6v7"/></>}
    {name==='Livestock'&&<><Path {...common} d="M5 10.5 3 7l4-1 3 3h8l3-3 4 1-2 4-2 1v7h-3v-5h-7v5H8v-7z"/><Path {...common} d="M8 19.5v3M19 19.5v3M10 9l-1-3M18 9l1-3"/><Circle cx="10" cy="12" r="1" fill={color}/><Circle cx="18" cy="12" r="1" fill={color}/></>}
    {name==='Milk'&&<><Path {...common} d="M10 3.5h8M11 3.5v4l-3 3v13a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 20 23V10.5l-3-3v-4"/><Path {...common} d="M8.5 13h11"/></>}
    {name==='Tasks'&&<><Rect {...common} x="4" y="4" width="20" height="20" rx="4"/><Path {...common} d="m8 14 4 4 8-9"/></>}
    {name==='Sync'&&<><Path {...common} d="M22 11a8.5 8.5 0 0 0-14.8-5.7L5 7.5"/><Path {...common} d="M5 3.5v4h4"/><Path {...common} d="M6 17a8.5 8.5 0 0 0 14.8 5.7L23 20.5"/><Path {...common} d="M23 24.5v-4h-4"/></>}
    {name==='More'&&<><Rect {...common} x="3.5" y="3.5" width="8" height="8" rx="1.5"/><Rect {...common} x="16.5" y="3.5" width="8" height="8" rx="1.5"/><Rect {...common} x="3.5" y="16.5" width="8" height="8" rx="1.5"/><Rect {...common} x="16.5" y="16.5" width="8" height="8" rx="1.5"/></>}
  </Svg>;
}

function Dashboard({ farmName, profileName, isSuperAdmin, globalStats, farmId, animals, milkToday, stats, tasks, pending, onSetup, onNavigate, onRefresh, refreshing, onOpenUpdates, hasAppUpdate }: any) {
  if (isSuperAdmin) return <SuperAdminDashboard profileName={profileName} data={globalStats} pending={pending} onNavigate={onNavigate} onRefresh={onRefresh} refreshing={refreshing} onOpenUpdates={onOpenUpdates} hasAppUpdate={hasAppUpdate} />;
  const [setup, setSetup] = useState(false);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  async function createFarm() {
    if (name.trim().length < 2) return Alert.alert('Farm name required', 'Enter at least two characters.');
    try {
      const { error } = await supabase.rpc('josdor_create_farm', { p_name: name.trim(), p_location: location.trim() || null });
      if (error) throw error;
      setSetup(false); setName(''); setLocation('');
      Alert.alert('Farm created', 'Your farm workspace has been created successfully.');
      await onSetup();
    } catch (error:any) {
      Alert.alert('Could not create farm', error?.message || 'Please check your connection and try again.');
    }
  }
  const money = (value:number) => 'KES ' + Number(value || 0).toLocaleString('en-KE', { maximumFractionDigits: 0 });
  const today = new Date().toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'long', day: 'numeric', month: 'long' });
  const go = (tab:Tab) => onNavigate(tab);
  const modules = [
    {icon:'🐄',label:'Livestock',tab:'Livestock',tint:'#DDF8EA',color:'#07865A'},
    {icon:'🥛',label:'Milk & Production',tab:'Milk',tint:'#E3F2FF',color:'#1765B8'},
    {icon:'🛒',label:'Sales & Customers',tab:'More',tint:'#FFF0DF',color:'#D97706'},
    {icon:'💼',label:'Expenses',tab:'More',tint:'#FFE9E6',color:'#D64A38'},
    {icon:'📦',label:'Inventory',tab:'More',tint:'#F0E9FF',color:'#7042C6'},
    {icon:'📊',label:'Reports',tab:'More',tint:'#E8E9FF',color:'#5149C8'},
    {icon:'☑️',label:'Tasks',tab:'Tasks',tint:'#FFF4D9',color:'#B77908'},
    {icon:'👥',label:'Users & Roles',tab:'More',tint:'#FCE8F2',color:'#B83280'},
    {icon:'⚙️',label:'Settings',tab:'More',tint:'#E2F0F5',color:'#25677C'}
  ];
  return <ScrollView contentContainerStyle={s.referenceDashboard} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.green}/>}>
    <View style={s.referenceBrandBar}>
      <View style={s.referenceBrand}><SvgUri uri="https://raw.githubusercontent.com/NCHSMlearning/campusnexsus/main/josdor/assets/josdor-logo.svg" width={58} height={58}/><View><Text style={s.referenceBrandName}>JOSDOR</Text><Text style={s.referenceBrandSub}>Farm Management Platform</Text></View></View>
      <View style={s.referenceBrandActions}><TouchableOpacity style={s.referenceBell} onPress={onOpenUpdates}><Text style={{fontSize:22,color:'#FFFFFF'}}>🔔{hasAppUpdate?'•':''}</Text></TouchableOpacity><View style={s.referenceProfile}><Text style={s.referenceProfileText}>{(profileName||'J').trim().charAt(0).toUpperCase()}</Text></View></View>
    </View>
    <View style={s.referenceWelcome}>
      <View style={s.referenceFarmArt}><View style={s.referenceSun}/><View style={s.referenceHillBack}/><View style={s.referenceHillFront}/><Text style={s.referenceBarn}>🏡</Text><Text style={s.referenceCowOne}>🐄</Text><Text style={s.referenceCowTwo}>🐄</Text></View>
      <Text style={s.referenceEyebrow}>FARM OVERVIEW</Text><Text style={s.referenceWelcomeTitle}>{farmName}</Text><Text style={s.referenceWelcomeSub}>{today} · Welcome, {profileName?.split(' ')[0] || 'Farmer'}</Text>
    </View>
    {!farmId ? <View style={s.emptyCard}><Text style={{fontSize:42}}>🌱</Text><Text style={s.cardTitle}>Your farm starts here</Text><Text style={s.mutedCenter}>Create your farm workspace to register animals, record milk and manage daily activities.</Text><PrimaryButton title="Set up my farm" onPress={() => setSetup(true)}/></View> : <>
      <View style={[s.adminHero,{padding:18,borderRadius:22,gap:13}]}>
        <View style={s.adminHeroTop}>
          <View style={{flex:1}}>
            <Text style={s.adminHeroEyebrow}>TODAY'S MILK PRODUCTION</Text>
            <Text style={[s.adminHeroValue,{fontSize:36}]}>{milkToday.toLocaleString('en-KE',{maximumFractionDigits:1})}<Text style={s.adminHeroUnit}> L</Text></Text>
            <Text style={s.adminHeroCopy}>Fresh production recorded today</Text>
          </View>
          <View style={[s.adminHeroMark,{width:54,height:54,borderRadius:18}]}><Text style={{fontSize:27}}>🥛</Text></View>
        </View>
        <View style={s.adminHeroDivider}/>
        <View style={s.adminHeroFooter}>
          <View style={{flex:1}}><Text style={s.adminHeroLabel}>LAST 7 DAYS</Text><Text style={s.adminHeroNumber}>{Number(stats?.milkWeek||0).toLocaleString('en-KE',{maximumFractionDigits:1})} L</Text></View>
          <View style={{flex:1}}><Text style={s.adminHeroLabel}>HERD STATUS</Text><Text style={s.adminHeroNumber}>{stats?.active ?? 0} active</Text></View>
          <View style={{flex:1}}><Text style={s.adminHeroLabel}>SYNC QUEUE</Text><Text style={s.adminHeroNumber}>{pending} pending</Text></View>
        </View>
      </View>
      <View style={[s.formCard,{backgroundColor:Number(stats?.todayOperating||0)<0?'#FFF0EF':'#E9F8F1',borderColor:Number(stats?.todayOperating||0)<0?'#F4C6C2':'#CDEBDD',marginTop:14}]}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
          <View style={{flex:1}}>
            <Text style={s.adminHeroEyebrow}>TODAY'S PROFIT / LOSS</Text>
            <Text style={{fontSize:30,fontWeight:'900',color:Number(stats?.todayOperating||0)<0?C.red:C.forest,marginTop:5}}>{money(stats?.todayOperating||0)}</Text>
            <Text style={{fontWeight:'800',color:Number(stats?.todayOperating||0)<0?C.red:C.green,marginTop:3}}>{Number(stats?.todayOperating||0)<0?'Operating loss today':'Operating profit today'}</Text>
          </View>
          <Text style={{fontSize:32}}>{Number(stats?.todayOperating||0)<0?'📉':'📈'}</Text>
        </View>
        <View style={{flexDirection:'row',gap:10,marginTop:14}}>
          <View style={{flex:1}}><Text style={s.statHint}>SALES</Text><Text style={{fontWeight:'900',color:C.forest}}>{money(stats?.todayRevenue||0)}</Text></View>
          <View style={{flex:1}}><Text style={s.statHint}>EXPENSES</Text><Text style={{fontWeight:'900',color:C.red}}>{money(stats?.todayExpenses||0)}</Text></View>
          <View style={{flex:1}}><Text style={s.statHint}>FEED COST</Text><Text style={{fontWeight:'900',color:C.forest}}>{money(stats?.todayFeedCost||0)}</Text></View>
        </View>
        <Text style={[s.listSub,{marginTop:10}]}>Calculated from today's recorded sales less expenses and separately recorded feed use. This is an operating estimate, not the cash balance; unpaid sales are included in sales revenue.</Text>
      </View>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Farm at a glance</Text><Text style={s.sectionHint}>Live performance</Text></View>
      <View style={s.metricGrid}>
        <View style={[s.metricCard,{backgroundColor:'#E7F8EE'}]}><Text style={s.metricIcon}>🐄</Text><Text style={s.metricValue}>{animals.length}</Text><Text style={s.metricLabel}>Total livestock</Text><Text style={s.metricHint}>{stats?.active??0} active</Text></View>
        <View style={[s.metricCard,{backgroundColor:'#E7F0FF'}]}><Text style={s.metricIcon}>🧾</Text><Text style={s.metricValue}>{money(stats?.salesMonth)}</Text><Text style={s.metricLabel}>Sales this month</Text><Text style={s.metricHint}>Recorded invoices</Text></View>
        <View style={[s.metricCard,{backgroundColor:'#FFF2DF'}]}><Text style={s.metricIcon}>💸</Text><Text style={s.metricValue}>{money(stats?.expensesMonth)}</Text><Text style={s.metricLabel}>Expenses this month</Text><Text style={s.metricHint}>Operating costs</Text></View>
        <View style={[s.metricCard,{backgroundColor:'#F0EAFE'}]}><Text style={s.metricIcon}>📥</Text><Text style={s.metricValue}>{money(stats?.outstanding)}</Text><Text style={s.metricLabel}>Outstanding sales</Text><Text style={s.metricHint}>Customer balances</Text></View>
        <View style={[s.metricCard,{backgroundColor:'#E4F5F4'}]}><Text style={s.metricIcon}>🩺</Text><Text style={s.metricValue}>{stats?.health??0}</Text><Text style={s.metricLabel}>Health records</Text><Text style={s.metricHint}>Treatments & vaccinations</Text></View>
        <View style={[s.metricCard,{backgroundColor:'#FFF0F0'}]}><Text style={s.metricIcon}>📦</Text><Text style={s.metricValue}>{stats?.lowStock??0}</Text><Text style={s.metricLabel}>Low-stock alerts</Text><Text style={s.metricHint}>Items needing reorder</Text></View>
      </View>
      <View style={s.formCard}><View style={s.sectionHeading}><Text style={s.sectionTitle}>Farm intelligence</Text><Text style={s.sectionHint}>Live operational outlook</Text></View><View style={s.metricGrid}><View style={[s.metricCard,{backgroundColor:'#E7F8EE'}]}><Text style={s.metricValue}>{stats?.pregnant??0}</Text><Text style={s.metricLabel}>Pregnant animals</Text></View><View style={[s.metricCard,{backgroundColor:'#FFF2DF'}]}><Text style={s.metricValue}>{stats?.heatSoon??0}</Text><Text style={s.metricLabel}>Heat expected · 7 days</Text></View><View style={[s.metricCard,{backgroundColor:'#FCE8F2'}]}><Text style={s.metricValue}>{stats?.calvingSoon??0}</Text><Text style={s.metricLabel}>Calving · 14 days</Text></View><View style={[s.metricCard,{backgroundColor:'#E7F0FF'}]}><Text style={s.metricValue}>KES {Number(stats?.feedCostMonth||0).toLocaleString('en-KE',{maximumFractionDigits:0})}</Text><Text style={s.metricLabel}>Feed cost this month</Text></View></View><Text style={s.listSub}>Forecasts are estimates based on recorded events. Confirm heat and pregnancy clinically.</Text></View><View style={s.sectionHeading}><Text style={s.sectionTitle}>Quick actions</Text><Text style={s.sectionHint}>Get things done</Text></View>
      <View style={s.quickGrid}>
        <TouchableOpacity style={[s.quickTile,{backgroundColor:'#18B66A'}]} onPress={()=>go('Livestock')}><Text style={s.quickTileIcon}>🐄</Text><Text style={s.quickTileText}>Add Livestock</Text></TouchableOpacity>
        <TouchableOpacity style={[s.quickTile,{backgroundColor:'#1688D4'}]} onPress={()=>go('Milk')}><Text style={s.quickTileIcon}>🥛</Text><Text style={s.quickTileText}>Record Milk</Text></TouchableOpacity>
        <TouchableOpacity style={[s.quickTile,{backgroundColor:'#7656D9'}]} onPress={()=>go('More')}><Text style={s.quickTileIcon}>🛒</Text><Text style={s.quickTileText}>New Sale</Text></TouchableOpacity>
        <TouchableOpacity style={[s.quickTile,{backgroundColor:'#E58B32'}]} onPress={()=>go('More')}><Text style={s.quickTileIcon}>🧾</Text><Text style={s.quickTileText}>Add Expense</Text></TouchableOpacity>
      </View>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Farm modules</Text><Text style={s.sectionHint}>Everything in one place</Text></View>
      <View style={s.moduleGrid}>{modules.map((m,i)=><TouchableOpacity key={m.label} style={[s.dashboardModule,{backgroundColor:m.tint}]} onPress={()=>go(m.tab as Tab)}><Text style={[s.dashboardModuleIcon,{color:m.color}]}>{m.icon}</Text><Text style={s.dashboardModuleText}>{m.label}</Text></TouchableOpacity>)}</View>
      <View style={s.taskPreview}><View style={s.sectionHeading}><Text style={s.sectionTitle}>Today's priorities</Text><TouchableOpacity onPress={()=>go('Tasks')}><Text style={s.link}>View all</Text></TouchableOpacity></View>{tasks?.length?tasks.slice(0,3).map((task:any)=><View key={task.id} style={s.taskLine}><View style={s.taskDot}/><Text style={s.taskText}>{task.title}</Text><Text style={s.taskStatus}>OPEN</Text></View>):<Text style={s.muted}>No pending tasks. Your farm is up to date.</Text>}</View>
    </>}
    <Modal visible={setup} transparent animationType="slide" onRequestClose={()=>setSetup(false)}><View style={s.overlay}><KeyboardAvoidingView style={s.sheet} behavior={Platform.OS==="ios"?"padding":"height"}><ScrollView style={s.sheetScroll} contentContainerStyle={s.sheetContent} keyboardShouldPersistTaps="handled"><Text style={s.sheetTitle}>Set up your farm</Text><Field label="FARM NAME" value={name} onChangeText={setName} placeholder="e.g. Josdor Dairy Farm"/><Field label="LOCATION (OPTIONAL)" value={location} onChangeText={setLocation} placeholder="Town, county"/><PrimaryButton title="Create farm workspace" onPress={createFarm}/><TouchableOpacity onPress={()=>setSetup(false)} style={s.cancel}><Text style={s.muted}>Cancel</Text></TouchableOpacity></ScrollView></KeyboardAvoidingView></View></Modal>
  </ScrollView>;
}

function SuperAdminDashboard({profileName,data,pending,onNavigate,onRefresh,refreshing,onOpenUpdates,hasAppUpdate}:any) {
 const stats=data?.stats;
 const [accounts,setAccounts]=useState<any[]>([]); const [farms,setFarms]=useState<any[]>([]); const [accountQuery,setAccountQuery]=useState(''); const [accountTypeFilter,setAccountTypeFilter]=useState('all');
 const [loadingAdmin,setLoadingAdmin]=useState(false); const [editing,setEditing]=useState<any|null>(null);
 const [fullName,setFullName]=useState(''); const [email,setEmail]=useState(''); const [phone,setPhone]=useState('');

 const [accountType,setAccountType]=useState('user'); const [selectedFarm,setSelectedFarm]=useState('');
 const [farmRole,setFarmRole]=useState('worker'); const [saving,setSaving]=useState(false);
 const invokeAdmin=async(body:any)=>{const {data,error}=await supabase.functions.invoke('josdor-account-admin',{body});if(error)throw error;if(data?.error)throw new Error(data.error);return data;};
 const loadAdmin=useCallback(async()=>{setLoadingAdmin(true);try{const [a,f]=await Promise.all([invokeAdmin({action:'list_platform_accounts'}),supabase.from('josdor_farms').select('id,name,owner_user_id,created_at').order('created_at',{ascending:false})]);if(f.error)throw f.error;setAccounts(a.accounts||[]);setFarms(f.data||[]);}catch(e:any){Alert.alert('Platform administration unavailable',e.message||'Could not load platform records.');}finally{setLoadingAdmin(false);}},[]);
 useEffect(()=>{loadAdmin();},[loadAdmin]);
 function openEdit(a:any){setEditing(a);setFullName(a.full_name||'');setEmail(a.email||'');setPhone(a.phone||'');setAccountType(['user','employee','vendor'].includes(a.account_type)?a.account_type:'user');setSelectedFarm(farms[0]?.id||'');setFarmRole('worker');}
 async function saveAccount(){if(!editing)return;if(!fullName.trim()||!email.trim())return Alert.alert("Missing details","Enter the user's name and email.");setSaving(true);try{await invokeAdmin({action:'update_platform_account',user_id:editing.id,full_name:fullName.trim(),email:email.trim(),phone:phone.trim(),account_type:accountType});setEditing(null);await loadAdmin();Alert.alert('Account updated','The profile and account type have been saved.');}catch(e:any){Alert.alert('Update failed',e.message);}finally{setSaving(false);}}
 async function saveMembership(operation:string){if(!editing||!selectedFarm)return Alert.alert('Select a farm','Choose a farm workspace first.');setSaving(true);try{await invokeAdmin({action:'set_farm_member',farm_id:selectedFarm,user_id:editing.id,role:farmRole,operation,display_name:fullName});await loadAdmin();Alert.alert('Farm access updated',operation==='remove'?'Farm access has been deactivated.':'The user has been added to the selected farm.');}catch(e:any){Alert.alert('Farm access update failed',e.message);}finally{setSaving(false);}}
 async function toggleAccount(account:any){const next=!account.is_active;Alert.alert(next?'Activate account?':'Suspend account?',account.email+' will '+(next?'be able to sign in.':'lose access to JOSDOR.'),[{text:'Cancel',style:'cancel'},{text:next?'Activate':'Suspend',style:next?'default':'destructive',onPress:async()=>{try{await invokeAdmin({action:'set_platform_account_status',user_id:account.id,is_active:next});await loadAdmin();Alert.alert('Account updated',next?'Account activated.':'Account suspended.');}catch(e:any){Alert.alert('Update failed',e.message);}}}]);}
 function transferOwnership(f:any){Alert.alert('Transfer farm ownership', 'Select the new owner from the account list below.',[{text:'Cancel',style:'cancel'},...accounts.filter(a=>a.id!==f.owner_user_id&&a.is_active).slice(0,8).map(a=>({text:a.full_name||a.email,onPress:async()=>{try{await invokeAdmin({action:'transfer_farm_ownership',farm_id:f.id,new_owner_user_id:a.id});await loadAdmin();Alert.alert('Ownership transferred',a.email+' is now the farm owner.');}catch(e:any){Alert.alert('Transfer failed',e.message);}}}))]);}
 const Metric=({icon,value,label,tint}:any)=><View style={[s.referenceMetric,{backgroundColor:tint}]}><View style={s.referenceMetricIcon}><Text style={{fontSize:22}}>{icon}</Text></View><View style={{flex:1,minWidth:0}}><Text style={s.referenceMetricValue}>{value ?? '—'}</Text><Text style={s.referenceMetricLabel}>{label}</Text></View></View>;
 const activityRows=[...accounts.filter(a=>a.created_at).map(a=>({id:'a'+a.id,title:'User account created',detail:(a.full_name||a.email||'User')+' · '+String(a.account_type||'user').replace('_',' '),date:a.created_at,icon:'👤'})),...farms.filter(f=>f.created_at).map(f=>({id:'f'+f.id,title:'Farm workspace registered',detail:f.name,date:f.created_at,icon:'🏡'}))].sort((a,b)=>new Date(b.date).getTime()-new Date(a.date).getTime()).slice(0,4);
 const ago=(v:string)=>{const n=Math.max(0,Math.floor((Date.now()-new Date(v).getTime())/60000));return n<60?n+' minutes ago':n<1440?Math.floor(n/60)+' hours ago':Math.floor(n/1440)+' days ago';};
 return <><ScrollView contentContainerStyle={s.referenceDashboard} refreshControl={<RefreshControl refreshing={refreshing||loadingAdmin} onRefresh={()=>{onRefresh();loadAdmin();}} tintColor={C.green}/>}>
  <View style={s.referenceBrandBar}><View style={s.referenceBrand}><SvgUri uri="https://raw.githubusercontent.com/NCHSMlearning/campusnexsus/main/josdor/assets/josdor-logo.svg" width={58} height={58}/><View><Text style={s.referenceBrandName}>JOSDOR</Text><Text style={s.referenceBrandSub}>Farm Management Platform</Text></View></View><View style={s.referenceBrandActions}><TouchableOpacity style={s.referenceBell} onPress={onOpenUpdates}><Text style={{fontSize:22,color:'#FFFFFF'}}>🔔{hasAppUpdate?'•':''}</Text></TouchableOpacity><View style={s.referenceProfile}><Text style={s.referenceProfileText}>{(profileName||'J').trim().charAt(0).toUpperCase()}</Text></View></View></View>
  <View style={s.referenceWelcome}><View style={s.referenceFarmArt}><View style={s.referenceSun}/><View style={s.referenceHillBack}/><View style={s.referenceHillFront}/><Text style={s.referenceBarn}>🏡</Text><Text style={s.referenceCowOne}>🐄</Text><Text style={s.referenceCowTwo}>🐄</Text></View><Text style={s.referenceEyebrow}>SUPER ADMINISTRATION</Text><Text style={s.referenceWelcomeTitle}>Welcome, {profileName?.split(' ')[0]||'Admin'}</Text><Text style={s.referenceWelcomeSub}>JOSDOR Platform Control Centre · Full Network Access</Text></View>
  <View style={s.referenceNetworkCard}><View style={s.referenceNetworkIntro}><View style={s.referenceNetworkIcon}><Text style={{fontSize:25,color:'#FFFFFF'}}>▥</Text></View><View style={{flex:1}}><Text style={s.referenceNetworkTitle}>Platform Overview</Text><Text style={s.referenceNetworkSub}>Network summary across all farms</Text></View></View><View style={s.referenceNetworkStat}><View style={s.referenceNetworkStatIcon}><Text style={{fontSize:22}}>⌂</Text></View><View><Text style={s.referenceNetworkValue}>{stats?.farms??farms.length}</Text><Text style={s.referenceNetworkLabel}>Farms</Text></View></View><View style={s.referenceNetworkStat}><View style={s.referenceNetworkStatIcon}><Text style={{fontSize:20}}>🐄</Text></View><View><Text style={s.referenceNetworkValue}>{stats?.animals??'—'}</Text><Text style={s.referenceNetworkLabel}>Animals</Text></View></View></View>
  <View style={s.referenceMetricsGrid}><VendorMetric icon="👥" value={stats?.profiles??accounts.length} label="User Accounts" tint="#E6F8EB"/><VendorMetric icon="👥" value={stats?.employees??'—'} label="Employees" tint="#E7F2FF"/><VendorMetric icon="🔄" value={pending} label="Sync Queue" tint="#FFF3E3"/><VendorMetric icon="🏡" value={stats?.farms??farms.length} label="Farm Workspaces" tint="#F2ECFF"/><VendorMetric icon="🐄" value={stats?.animals??'—'} label="Registered Animals" tint="#E7F8EB"/><VendorMetric icon="▱" value={stats?.activeModules??stats?.modules??'—'} label="Active Modules" tint="#E7F2FF"/></View>
  <View style={s.referenceSectionHeading}><Text style={s.referenceSectionTitle}>Platform Tools</Text><Text style={s.referenceSectionHint}>Manage the JOSDOR network</Text></View>
  <View style={s.referenceToolsGrid}>{[{icon:'👥',label:'Manage Users',color:'#16A65A'},{icon:'🏡',label:'Farm Workspaces',color:'#8150C8'},{icon:'⇄',label:'Ownership Transfer',color:'#168CE0'},{icon:'⚙',label:'Platform Settings',color:'#E58A08'},{icon:'▤',label:'Data & Sync',color:'#1388B8'},{icon:'▥',label:'Reports & Analytics',color:'#D13D8C'}].map(item=><TouchableOpacity key={item.label} style={s.referenceToolCard} onPress={()=>onNavigate('More')}><Text style={[s.referenceToolIcon,{color:item.color}]}>{item.icon}</Text><Text style={s.referenceToolLabel}>{item.label}</Text></TouchableOpacity>)}</View>
  <View style={s.referenceSectionHeading}><Text style={s.referenceSectionTitle}>Recent Platform Activity</Text><TouchableOpacity onPress={()=>onNavigate('More')}><Text style={s.referenceViewAll}>View All</Text></TouchableOpacity></View>
  <View style={s.referenceActivityCard}>{activityRows.length===0?<Text style={s.mutedCenter}>{loadingAdmin?'Loading recent activity…':'No recent platform activity is available.'}</Text>:activityRows.map((item,i)=><View key={item.id} style={[s.referenceActivityRow,i>0&&s.referenceActivityDivider]}><View style={s.referenceActivityIcon}><Text style={{fontSize:21}}>{item.icon}</Text></View><View style={{flex:1,minWidth:0}}><Text style={s.referenceActivityTitle}>{item.title}</Text><Text style={s.referenceActivitySub} numberOfLines={1}>{item.detail} · {ago(item.date)}</Text></View><View style={s.referenceSuccess}><Text style={s.referenceSuccessText}>Recorded</Text></View></View>)}</View>
  <View style={s.referenceSectionHeading}><Text style={s.referenceSectionTitle}>Farm Workspaces · {farms.length}</Text><Text style={s.referenceSectionHint}>Manage ownership</Text></View>
  {farms.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>{loadingAdmin?'Loading farm workspaces…':'No farm workspaces were returned.'}</Text></View>:farms.map(f=><View key={f.id} style={s.listCard}><View style={{flex:1}}><Text style={s.listTitle}>{f.name}</Text><Text style={s.listSub}>Created {String(f.created_at||'').slice(0,10)}</Text><Text style={s.listSub}>Owner: {accounts.find(a=>a.id===f.owner_user_id)?.email||'Account not listed'}</Text></View><TouchableOpacity style={s.editAction} onPress={()=>transferOwnership(f)}><Text style={s.editActionText}>Transfer</Text></TouchableOpacity></View>)}
  <View style={s.referenceSectionHeading}><Text style={s.referenceSectionTitle}>User Accounts · {accounts.length}</Text><Text style={s.referenceSectionHint}>Manage access</Text></View>
  <View style={[s.formCard,{gap:10}]}><TextInput value={accountQuery} onChangeText={setAccountQuery} placeholder="Search name or email…" placeholderTextColor={C.muted} style={[s.input,{minHeight:46,borderRadius:13}]}/><View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>{['all','user','employee','vendor'].map(v=><TouchableOpacity key={v} onPress={()=>setAccountTypeFilter(v)} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:14,backgroundColor:accountTypeFilter===v?C.forest:'#F0F5F2'}}><Text style={{fontSize:10,fontWeight:'900',color:accountTypeFilter===v?C.white:C.forest}}>{v==='all'?'All accounts':v[0].toUpperCase()+v.slice(1)}</Text></TouchableOpacity>)}</View></View>
  {accounts.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>{loadingAdmin?'Loading platform accounts…':'No registered or onboarded JOSDOR accounts were found.'}</Text></View>:accounts.filter(a=>(accountTypeFilter==='all'||a.account_type===accountTypeFilter)&&((a.full_name||'').toLowerCase().includes(accountQuery.toLowerCase())||(a.email||'').toLowerCase().includes(accountQuery.toLowerCase()))).map(a=><View key={a.id} style={[s.listCard,{alignItems:'center',padding:15,borderRadius:20,borderColor:a.is_active?'#DCECE4':'#F0D6D6',backgroundColor:'#FFFFFF'}]}><View style={{width:46,height:46,borderRadius:16,backgroundColor:'#E5F5EC',alignItems:'center',justifyContent:'center',marginRight:2}}><Text style={{fontSize:18,fontWeight:'900',color:C.forest}}>{(a.full_name||a.email||'U').trim().charAt(0).toUpperCase()}</Text></View><View style={{flex:1,minWidth:0,gap:4}}><Text style={s.listTitle} numberOfLines={1}>{a.full_name||a.email||'User'}</Text><Text style={s.listSub} numberOfLines={1}>{a.email}</Text><Text style={{fontSize:9,color:C.green,fontWeight:'800'}}>{a.registration_source||'JOSDOR account'} · {String(a.account_type||'user').replace('_',' ')}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginTop:3}}><View style={{backgroundColor:a.is_active?'#E5F7ED':'#FCE9E9',paddingHorizontal:8,paddingVertical:4,borderRadius:9}}><Text style={{fontSize:8,fontWeight:'900',color:a.is_active?C.green:C.red}}>{a.is_active?'ACTIVE':'SUSPENDED'}</Text></View><Text style={{fontSize:9,color:C.muted,alignSelf:'center'}}>{a.email_confirmed?'Email verified':'Email unverified'} · Last login {a.last_sign_in_at?String(a.last_sign_in_at).slice(0,10):'Never'}</Text></View></View><View style={{gap:7}}><TouchableOpacity style={s.editAction} onPress={()=>openEdit(a)}><Text style={s.editActionText}>Manage</Text></TouchableOpacity><TouchableOpacity style={[s.editAction,!a.is_active&&{backgroundColor:'#FCE9E9'}]} onPress={()=>toggleAccount(a)}><Text style={[s.editActionText,!a.is_active&&{color:C.red}]}>{a.is_active?'Suspend':'Activate'}</Text></TouchableOpacity></View></View>)}
  {!data&&<Text style={s.muted}>Some platform totals could not be loaded. Pull down to retry.</Text>}
 </ScrollView><Modal visible={!!editing} transparent animationType="slide" onRequestClose={()=>setEditing(null)}><View style={s.overlay}><View style={[s.sheet,{maxHeight:'92%'}]}><ScrollView contentContainerStyle={s.sheetContent}><Text style={s.sheetTitle}>Manage platform account</Text><Field label="FULL NAME" value={fullName} onChangeText={setFullName}/><Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"/><Field label="PHONE NUMBER" value={phone} onChangeText={setPhone} keyboardType="phone-pad"/><Text style={s.fieldLabel}>ACCOUNT TYPE</Text><View style={s.choiceRow}>{['user','employee','vendor'].map(v=><Choice key={v} label={v.replace('_',' ')} active={accountType===v} onPress={()=>setAccountType(v)}/>)}</View><Text style={s.sectionTitle}>Farm access</Text><Text style={s.muted}>Grant or deactivate this user's membership in a farm.</Text><Text style={s.fieldLabel}>FARM WORKSPACE</Text><View style={s.animalGrid}>{farms.map(f=><TouchableOpacity key={f.id} onPress={()=>setSelectedFarm(f.id)} style={[s.animalChoice,selectedFarm===f.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,selectedFarm===f.id&&s.choiceWhite]}>{f.name}</Text></TouchableOpacity>)}</View><Text style={s.fieldLabel}>FARM ROLE</Text><View style={s.choiceRow}>{['admin','manager','vet','worker','accountant','read_only'].map(v=><Choice key={v} label={v.replace('_',' ')} active={farmRole===v} onPress={()=>setFarmRole(v)}/>)}</View><PrimaryButton title={saving?'Saving…':'Save account details'} disabled={saving} onPress={saveAccount}/><PrimaryButton title={saving?'Saving…':'Grant / update farm access'} disabled={saving||!selectedFarm} onPress={()=>saveMembership('upsert')}/><TouchableOpacity style={s.signOut} disabled={saving||!selectedFarm} onPress={()=>Alert.alert('Deactivate farm access?','This user will lose access to the selected farm.',[{text:'Cancel',style:'cancel'},{text:'Deactivate',style:'destructive',onPress:()=>saveMembership('remove')}])}><Text style={{color:C.red,fontWeight:'900'}}>Deactivate access to selected farm</Text></TouchableOpacity><TouchableOpacity style={s.cancel} onPress={()=>setEditing(null)}><Text style={s.link}>Close</Text></TouchableOpacity></ScrollView></View></View></Modal></>;
}

function Livestock({ farmId, animals, reload }: any) {
  const [visible, setVisible] = useState(false); const [editingAnimalId,setEditingAnimalId]=useState<string|null>(null); const [breedPicker,setBreedPicker]=useState(false);
  const [datePicker, setDatePicker] = useState<'dob' | 'acquired' | null>(null);
  const [tag, setTag] = useState(''); const [name, setName] = useState(''); const [breed, setBreed] = useState('');
  const [dob,setDob]=useState(''); const [acquired,setAcquired]=useState(''); const [acquisitionType,setAcquisitionType]=useState('purchased'); const [purchasePrice,setPurchasePrice]=useState(''); const [notes,setNotes]=useState(''); const [species,setSpecies]=useState('cattle');
  const [sex, setSex] = useState<'female' | 'male' | 'unknown'>('female'); const [damId,setDamId]=useState(''); const [sireId,setSireId]=useState(''); const [animalStatus,setAnimalStatus]=useState('active'); const [busy, setBusy] = useState(false);
  async function save() {
    if (!farmId) return Alert.alert('Set up your farm first', 'Create a farm workspace from Overview.');
    if (!tag.trim()) return Alert.alert('Tag number required', 'Every animal needs a unique tag number.');
    setBusy(true);
    const payload:any={ farm_id: farmId, tag_number: tag.trim(), name: name.trim() || null, breed: breed.trim() || null, sex, species: species.trim() || 'cattle', date_of_birth: dob.trim()||null, acquisition_date: acquired.trim()||null, acquisition_type: acquisitionType, purchase_price: purchasePrice.trim()?Number(purchasePrice):null, dam_id:damId||null, sire_id:sireId||null, status:animalStatus, notes: notes.trim()||null };
    const network=await NetInfo.fetch();if(!network.isConnected||network.isInternetReachable===false){await queueOperation('josdor_animals',payload,editingAnimalId?'update':'insert',editingAnimalId||undefined);setBusy(false);setVisible(false);Alert.alert('Saved on this device',editingAnimalId?'The animal changes are queued and will sync when internet returns.':'The animal profile will sync when internet returns.');return;}
    const result = editingAnimalId ? await supabase.from('josdor_animals').update(payload).eq('id',editingAnimalId).eq('farm_id',farmId) : await supabase.from('josdor_animals').insert(payload); const error=result.error;
    setBusy(false);
    if (error) return Alert.alert('Could not save animal', error.message);
    setVisible(false); const wasEditing=!!editingAnimalId;setEditingAnimalId(null);setTag(''); setName(''); setBreed(''); setDamId('');setSireId('');setAnimalStatus('active');setDob('');setAcquired('');setPurchasePrice('');setNotes('');setSpecies('cattle');reload();Alert.alert(wasEditing?'Animal updated':'Livestock registered',wasEditing?'The animal profile has been updated successfully.':'The animal has been successfully added to your herd.');
  }
  return <ScrollView contentContainerStyle={s.page}>
    <View style={s.header}><View><Text style={s.eyebrow}>HERD MANAGEMENT</Text><Text style={s.pageTitle}>Livestock</Text><Text style={s.muted}>{animals.length} registered animals</Text></View><TouchableOpacity style={s.smallButton} onPress={() => setVisible(true)}><Text style={s.smallButtonText}>＋ Add</Text></TouchableOpacity></View>
    {!animals.length ? <View style={s.emptyCard}><Text style={{ fontSize: 40 }}>🐄</Text><Text style={s.cardTitle}>No animals registered yet</Text><Text style={s.mutedCenter}>Add your first animal to start its lifetime record.</Text><PrimaryButton title="Register first animal" onPress={() => setVisible(true)} /></View> :
      <View style={s.tableWrap}><View style={s.tableHead}><Text style={s.tableHeadText}>ANIMAL</Text><Text style={s.tableHeadText}>DETAILS</Text><Text style={s.tableHeadText}>ACTIONS</Text></View>{animals.map((animal: Animal)=><View key={animal.id} style={s.tableRow}><View style={{flex:1}}><Text style={s.listTitle}>{animal.name||animal.tag_number}</Text><Text style={s.listSub}>{animal.tag_number}</Text></View><View style={{flex:1.2}}><Text style={s.listSub}>{animal.species||'Cattle'} · {animal.breed||'Breed not set'} · {animal.sex||'Unknown'}{animal.dam_id?' · Dam '+(animals.find((p:Animal)=>p.id===animal.dam_id)?.tag_number||'recorded'):''}{animal.sire_id?' · Sire '+(animals.find((p:Animal)=>p.id===animal.sire_id)?.tag_number||'recorded'):''}</Text><Text style={s.statusPill}>{animal.status}</Text></View><TouchableOpacity style={s.editAction} onPress={()=>{setEditingAnimalId(animal.id);setTag(animal.tag_number||'');setName(animal.name||'');setBreed(animal.breed||'');setSpecies(animal.species||'cattle');setSex(animal.sex||'unknown');setDamId(animal.dam_id||'');setSireId(animal.sire_id||'');setAnimalStatus(animal.status||'active');setDob(animal.date_of_birth||'');setAcquired(animal.acquisition_date||'');setAcquisitionType(animal.acquisition_type||'purchased');setPurchasePrice(String(animal.purchase_price||''));setNotes(animal.notes||'');setVisible(true);}}><Text style={s.editActionText}>Edit</Text></TouchableOpacity></View>)}</View>}
    <Modal visible={visible} transparent={false} animationType="slide" onRequestClose={() => setVisible(false)}><View style={s.fullSheet}><KeyboardAvoidingView style={s.fullSheetKeyboard} behavior={Platform.OS === "ios" ? "padding" : "height"}><ScrollView style={s.fullSheetScroll} contentContainerStyle={s.fullSheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}><View style={s.formHero}><Text style={s.formHeroSub}>HERD MANAGEMENT</Text><Text style={s.formHeroTitle}>{editingAnimalId?'Edit Livestock':'Add Livestock'}</Text></View><View style={s.formSectionCard}><Text style={s.formSectionTitle}>Animal details</Text><Field label="UNIQUE TAG NUMBER *" value={tag} onChangeText={setTag} placeholder="e.g. JD-001" autoCapitalize="characters" /><Field label="ANIMAL NAME" value={name} onChangeText={setName} placeholder="Optional name" /><View style={s.formFieldGroup}><Text style={s.fieldLabel}>SPECIES *</Text><View style={s.choiceRow}>{['cattle','goat','sheep','poultry','pig'].map(x=><Choice key={x} label={x[0].toUpperCase()+x.slice(1)} active={species===x} onPress={()=>setSpecies(x)}/>)}</View></View><View style={s.formFieldGroup}><Text style={s.fieldLabel}>BREED</Text><TouchableOpacity style={[s.input,s.dateInput,{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}]} onPress={()=>setBreedPicker(true)}><Text style={{color:breed?C.ink:C.muted,fontWeight:"700"}}>{breed||"Choose breed"}</Text><Text style={{color:C.green,fontSize:18}}>⌄</Text></TouchableOpacity></View><DateField label="DATE OF BIRTH" value={dob} onPress={() => setDatePicker('dob')} placeholder="Choose date" />
      <DateField label="ACQUISITION DATE" value={acquired} onPress={() => setDatePicker('acquired')} placeholder="Choose date" />
      {datePicker && <DateTimePicker value={parseDateInput(datePicker === 'dob' ? dob : acquired)} mode="date" display={Platform.OS === 'ios' ? 'compact' : 'calendar'} maximumDate={new Date()} onChange={(event, selectedDate) => { if (Platform.OS === 'android') setDatePicker(null); if (event.type === 'set' && selectedDate) { const value = formatDateInput(selectedDate); if (datePicker === 'dob') setDob(value); else setAcquired(value); } }} />}<Text style={s.fieldLabel}>ACQUISITION TYPE</Text><View style={s.choiceRow}>{['purchased','born_on_farm','transferred','other'].map(x=><Choice key={x} label={x.replaceAll('_',' ')} active={acquisitionType===x} onPress={()=>setAcquisitionType(x)}/>)}</View><Field label="PURCHASE PRICE (KES)" value={purchasePrice} onChangeText={setPurchasePrice} placeholder="Optional" keyboardType="decimal-pad" /><Text style={s.sectionTitle}>Parentage & lifecycle</Text><Text style={s.fieldLabel}>DAM / MOTHER</Text><View style={s.animalGrid}><TouchableOpacity onPress={()=>setDamId('')} style={[s.animalChoice,!damId&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,!damId&&s.choiceWhite]}>Not recorded</Text></TouchableOpacity>{animals.filter((a:Animal)=>a.sex==='female'&&a.id!==editingAnimalId).map((a:Animal)=><TouchableOpacity key={a.id} onPress={()=>setDamId(a.id)} style={[s.animalChoice,damId===a.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,damId===a.id&&s.choiceWhite]}>{a.tag_number}</Text></TouchableOpacity>)}</View><Text style={s.fieldLabel}>SIRE / FATHER</Text><View style={s.animalGrid}><TouchableOpacity onPress={()=>setSireId('')} style={[s.animalChoice,!sireId&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,!sireId&&s.choiceWhite]}>Not recorded</Text></TouchableOpacity>{animals.filter((a:Animal)=>a.sex==='male'&&a.id!==editingAnimalId).map((a:Animal)=><TouchableOpacity key={a.id} onPress={()=>setSireId(a.id)} style={[s.animalChoice,sireId===a.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,sireId===a.id&&s.choiceWhite]}>{a.tag_number}</Text></TouchableOpacity>)}</View><Text style={s.fieldLabel}>LIFECYCLE STATUS</Text><View style={s.choiceRow}>{['active','sold','deceased','transferred','culled'].map(x=><Choice key={x} label={x} active={animalStatus===x} onPress={()=>setAnimalStatus(x)}/>)}</View><Field label="NOTES" value={notes} onChangeText={setNotes} placeholder="Animal details, source, identification…" /><Text style={s.fieldLabel}>SEX</Text><View style={s.choiceRow}><Choice label="Female" active={sex === 'female'} onPress={() => setSex('female')} /><Choice label="Male" active={sex === 'male'} onPress={() => setSex('male')} /><Choice label="Unknown" active={sex === 'unknown'} onPress={() => setSex('unknown')} /></View><PrimaryButton title={busy ? 'Saving…' : 'Save Livestock'} onPress={save} disabled={busy} /><TouchableOpacity onPress={() => setVisible(false)} style={s.cancel}><Text style={s.muted}>Cancel</Text></TouchableOpacity></View></ScrollView></KeyboardAvoidingView></View></Modal>
  <Modal transparent animationType="slide" visible={breedPicker} onRequestClose={()=>setBreedPicker(false)}><View style={s.overlay}><View style={s.selectSheet}><View style={s.selectHandle}/><Text style={s.sheetTitle}>Choose breed</Text><ScrollView style={{maxHeight:360}}>{(species==='cattle'?['Friesian','Ayrshire','Jersey','Guernsey','Holstein','Sahiwal','Zebu','Crossbreed','Other']:species==='goat'?['Dairy goat','Boer','Galla','Toggenburg','Alpine','Saanen','Crossbreed','Other']:species==='sheep'?['Dorper','Merino','Red Maasai','Blackhead Persian','Crossbreed','Other']:species==='poultry'?['Layers','Broilers','Kienyeji','Improved Kienyeji','Other']:['Large White','Landrace','Duroc','Crossbreed','Other']).map(b=><TouchableOpacity key={b} style={s.selectOption} onPress={()=>{setBreed(b);setBreedPicker(false);}}><Text style={s.selectOptionText}>{b}</Text><Text style={s.selectCheck}>{breed===b?'✓':''}</Text></TouchableOpacity>)}</ScrollView></View></View></Modal>
  </ScrollView>;
}

function MilkScreen({ farmId, animals, milkToday, pending, reload }: any) {
  const [selected, setSelected] = useState<string | null>(null);
  const [session, setSession] = useState<'morning' | 'midday' | 'evening'>('morning');
  const [recordedOn, setRecordedOn] = useState(farmDate());
  const [showMilkDatePicker, setShowMilkDatePicker] = useState(false);
  const [quantity, setQuantity] = useState(''); const [sold,setSold]=useState(''); const [retained,setRetained]=useState(''); const [rejected,setRejected]=useState('');
  const [busy, setBusy] = useState(false);
  const [milkSellingPrice,setMilkSellingPrice] = useState(0);
  const [records,setRecords] = useState<any[]>([]);
  const [recordsLoading,setRecordsLoading] = useState(false);
  const [range,setRange] = useState<'today'|'7days'|'30days'|'all'>('7days');
  const [filterCow,setFilterCow] = useState('all');
  const [compareMode,setCompareMode] = useState<'total'|'average'>('total');

  useEffect(()=>{if(!farmId)return;supabase.from('josdor_farm_settings').select('milk_selling_price_per_litre').eq('farm_id',farmId).maybeSingle().then(({data,error})=>{if(error){console.warn('Milk selling price unavailable:',error.message);return;}setMilkSellingPrice(Number(data?.milk_selling_price_per_litre||0));});},[farmId]);

  const loadRecords = useCallback(async () => {
    if (!farmId) { setRecords([]); return; }
    setRecordsLoading(true);
    try {
      let query = supabase.from('josdor_milk_records').select('id,farm_id,animal_id,recorded_on,session,quantity_litres,sold_litres,retained_litres,rejected_litres').eq('farm_id',farmId).order('recorded_on',{ascending:false}).order('session',{ascending:true}).limit(1000);
      if (range === 'today') query = query.eq('recorded_on',farmDate());
      if (range === '7days') query = query.gte('recorded_on',farmAddDays(farmDate(),-6));
      if (range === '30days') query = query.gte('recorded_on',farmAddDays(farmDate(),-29));
      if (filterCow !== 'all') query = query.eq('animal_id',filterCow);
      const {data,error} = await query;
      if (error) throw error;
      setRecords(data||[]);
    } catch (e:any) {
      Alert.alert('Could not load milk history',e.message||'Please try again.');
    } finally { setRecordsLoading(false); }
  },[farmId,range,filterCow]);

  useEffect(()=>{loadRecords();},[loadRecords]);
  useEffect(()=>{
    if(!farmId)return;
    const channel=supabase.channel('josdor-milk-history-live-'+farmId)
      .on('postgres_changes',{event:'*',schema:'public',table:'josdor_milk_records',filter:'farm_id=eq.'+farmId},()=>loadRecords())
      .subscribe();
    return()=>{supabase.removeChannel(channel);};
  },[farmId,loadRecords]);


  async function save() {
    const amount = Number(quantity);
    if (!farmId || !selected) return Alert.alert('Select an animal', 'Choose the cow whose milk you are recording.');
    if (!recordedOn || recordedOn > farmDate()) return Alert.alert('Check production date', 'Choose today or an earlier date. Future milk records are not allowed.');
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('Enter quantity', 'Milk quantity must be greater than zero litres.');
    const soldLitres = Number(sold || 0);
    const retainedLitres = Number(retained || 0);
    const rejectedLitres = Number(rejected || 0);
    if (![soldLitres, retainedLitres, rejectedLitres].every(value => Number.isFinite(value) && value >= 0)) {
      return Alert.alert('Check milk allocation', 'Sold, retained and rejected litres must be valid non-negative numbers.');
    }
    if (soldLitres + retainedLitres + rejectedLitres > amount) return Alert.alert('Check milk allocation', 'Sold, retained and rejected litres cannot exceed total milk.');
    if (soldLitres > 0 && milkSellingPrice <= 0) return Alert.alert('Milk price not set', 'Set the farm milk selling price per litre in Farm Settings before recording sold litres.');
    setBusy(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const milkSaleNotes = 'Automatically generated from milk production · ' + session + ' session · ' + animalTag(selected) + ' · ' + recordedOn;
      const payload = {
        farm_id: farmId, animal_id: selected, recorded_on: recordedOn, session,
        quantity_litres: amount, sold_litres: soldLitres,
        retained_litres: retainedLitres, rejected_litres: rejectedLitres,
        recorded_by: auth.user?.id ?? null
      };
      const network = await NetInfo.fetch();
      if (!network.isConnected || network.isInternetReachable === false) {
        await queueMilk({ ...payload, __milk_selling_price: milkSellingPrice, __milk_sale_notes: milkSaleNotes });
        setQuantity(''); setSold(''); setRetained(''); setRejected('');
        reload();
        Alert.alert('Saved on this device', 'Milk production for ' + recordedOn + ' and its matching sale are queued together and will sync safely when internet returns.');
        return;
      }
      const { data: savedMilk, error } = await supabase.from('josdor_milk_records')
        .upsert(payload, { onConflict: 'farm_id,animal_id,recorded_on,session' })
        .select('id').single();
      if (error || !savedMilk) throw error || new Error('The milk record could not be confirmed. Please try again.');
      const { error: saleError } = await supabase.rpc('josdor_sync_milk_sale', {
        p_milk_record_id: savedMilk.id,
        p_sold_litres: soldLitres,
        p_unit_price: milkSellingPrice,
        p_notes: milkSaleNotes
      });
      if (saleError) {
        setQuantity(''); setSold(''); setRetained(''); setRejected('');
        reload();
        await loadRecords();
        Alert.alert('Milk saved · sale needs attention', 'The milk record for ' + recordedOn + ' was saved, but its linked sale needs review: ' + saleError.message);
        return;
      }
      setQuantity(''); setSold(''); setRetained(''); setRejected('');
      reload();
      await loadRecords();
      Alert.alert('Milk saved', soldLitres > 0
        ? 'Milk production for ' + recordedOn + ' was saved and the linked sale was created or updated to ' + soldLitres + ' L (KES ' + (soldLitres * milkSellingPrice).toLocaleString('en-KE') + ').'
        : 'Your milk production record for ' + recordedOn + ' was saved or updated.');
    } catch (error: any) {
      Alert.alert('Could not save milk record', error?.message || 'The record was not confirmed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const animalName=(id:string)=>{const a=animals.find((x:Animal)=>x.id===id);return a?(a.name||a.tag_number||'Unnamed animal'):'Unknown animal';};
  const animalTag=(id:string)=>{const a=animals.find((x:Animal)=>x.id===id);return a?.tag_number||'—';};
  const total=records.reduce((n,r)=>n+Number(r.quantity_litres||0),0);
  const soldTotal=records.reduce((n,r)=>n+Number(r.sold_litres||0),0);
  const retainedTotal=records.reduce((n,r)=>n+Number(r.retained_litres||0),0);
  const rejectedTotal=records.reduce((n,r)=>n+Number(r.rejected_litres||0),0);
  const uniqueDays=new Set(records.map(r=>r.recorded_on)).size;
  const comparison=animals.map((a:Animal)=>{
    const rows=records.filter(r=>r.animal_id===a.id);
    const litres=rows.reduce((n,r)=>n+Number(r.quantity_litres||0),0);
    return {id:a.id,name:a.name||a.tag_number||'Unnamed',tag:a.tag_number||'—',litres,entries:rows.length,days:new Set(rows.map(r=>r.recorded_on)).size,average:rows.length?litres/Math.max(1,new Set(rows.map(r=>r.recorded_on)).size):0,share:total?litres/total*100:0};
  }).filter((x:any)=>x.entries>0).sort((a:any,b:any)=>compareMode==='total'?b.litres-a.litres:b.average-a.average);
  const dailySummary=Object.values(records.reduce((acc:any,r:any)=>{const k=r.recorded_on;acc[k]??={date:k,litres:0,entries:0};acc[k].litres+=Number(r.quantity_litres||0);acc[k].entries+=1;return acc;},{})).sort((a:any,b:any)=>b.date.localeCompare(a.date));

  return <ScrollView contentContainerStyle={s.page}>
    <Text style={s.eyebrow}>DAILY PRODUCTION</Text><Text style={s.pageTitle}>Milk records</Text><Text style={s.muted}>Record each cow's morning, midday and evening yield.</Text>
    <View style={s.hero}><Text style={s.heroEyebrow}>TODAY'S RECORDED MILK</Text><Text style={s.heroValue}>{milkToday.toLocaleString('en-KE', { maximumFractionDigits: 1 })} <Text style={s.heroUnit}>L</Text></Text><Text style={s.heroSub}>Across all milk records</Text></View>
    <Text style={s.fieldLabel}>SELECT ANIMAL</Text>
    <View style={s.animalGrid}>{animals.filter((a: Animal) => a.status === 'active').map((a: Animal) => <TouchableOpacity key={a.id} onPress={() => setSelected(a.id)} style={[s.animalChoice, selected === a.id && s.animalChoiceActive]}><Text style={[s.animalChoiceTag, selected === a.id && s.choiceWhite]}>{a.tag_number}</Text><Text style={[s.animalChoiceName, selected === a.id && s.choiceWhite]}>{a.name || 'Cow'}</Text></TouchableOpacity>)}</View>
    {!animals.length && <Text style={s.muted}>Register livestock first to record milk.</Text>}
    <DateField label="MILK PRODUCTION DATE" value={recordedOn} onPress={() => setShowMilkDatePicker(true)} placeholder="Choose production date" />
    {showMilkDatePicker && <DateTimePicker value={parseDateInput(recordedOn)} mode="date" display={Platform.OS === 'ios' ? 'compact' : 'calendar'} maximumDate={new Date()} onChange={(event:any,date?:Date) => { if (Platform.OS !== 'ios') setShowMilkDatePicker(false); if (event.type === 'set' && date) setRecordedOn(formatDateInput(date)); }} />}
    <Text style={s.listSub}>Choose the day the milk was actually produced. This date is saved with the record and any linked milk sale.</Text>
    <Text style={s.fieldLabel}>MILKING SESSION</Text><View style={s.choiceRow}>{(['morning', 'midday', 'evening'] as const).map(x => <Choice key={x} label={x[0].toUpperCase() + x.slice(1)} active={session === x} onPress={() => setSession(x)} />)}</View>
    <Field label="TOTAL MILK (LITRES)" value={quantity} onChangeText={setQuantity} placeholder="0.0" keyboardType="decimal-pad" /><View style={s.formCard}><Text style={s.fieldLabel}>MILK ALLOCATION</Text><Field label="SOLD (LITRES)" value={sold} onChangeText={setSold} placeholder="0.0" keyboardType="decimal-pad" /><Text style={s.listSub}>Selling price: KES {milkSellingPrice.toLocaleString('en-KE',{maximumFractionDigits:2})} per litre · Estimated sale: KES {(Math.max(0,Number(sold)||0)*milkSellingPrice).toLocaleString('en-KE',{maximumFractionDigits:2})}</Text><Text style={s.listSub}>Sold litres are automatically added to Sales & Customers and Financial Reports. The sale is recorded as unpaid until a payment is entered.</Text><Field label="RETAINED FOR HOUSEHOLD / CALVES" value={retained} onChangeText={setRetained} placeholder="0.0" keyboardType="decimal-pad" /><Field label="REJECTED / WITHHELD" value={rejected} onChangeText={setRejected} placeholder="0.0" keyboardType="decimal-pad" /></View>
    <PrimaryButton title={busy ? 'Saving…' : 'Save milk record'} onPress={save} disabled={busy} />
    <View style={s.syncCard}><View style={{ flex: 1 }}><Text style={s.secureTitle}>{pending} pending offline record(s)</Text><Text style={s.listSub}>Records stay on this device until synced.</Text></View><TouchableOpacity onPress={async () => { const r = await syncQueue(); reload(); await loadRecords(); Alert.alert('Sync complete', r.synced + ' synced · ' + r.pending + ' pending'); }} style={s.syncButton}><Text style={s.syncText}>Sync now</Text></TouchableOpacity></View>

    <View style={s.milkHistoryHead}><View style={{flex:1}}><Text style={s.sectionTitle}>Milk production history</Text><Text style={s.listSub}>Filter by date and compare each cow</Text></View><TouchableOpacity onPress={loadRecords} style={s.syncButton}><Text style={s.syncText}>↻ Refresh</Text></TouchableOpacity></View>
    <Text style={s.fieldLabel}>DATE RANGE</Text>
    <View style={s.choiceRow}>{([{key:'today',label:'Today'},{key:'7days',label:'7 days'},{key:'30days',label:'30 days'},{key:'all',label:'All time'}] as const).map(x=><Choice key={x.key} label={x.label} active={range===x.key} onPress={()=>setRange(x.key)}/>)}</View>
    <Text style={s.fieldLabel}>FILTER BY COW</Text>
    <View style={s.animalGrid}><TouchableOpacity onPress={()=>setFilterCow('all')} style={[s.animalChoice,filterCow==='all'&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,filterCow==='all'&&s.choiceWhite]}>All cows</Text></TouchableOpacity>{animals.map((a:Animal)=><TouchableOpacity key={a.id} onPress={()=>setFilterCow(a.id)} style={[s.animalChoice,filterCow===a.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,filterCow===a.id&&s.choiceWhite]}>{a.tag_number||a.name}</Text></TouchableOpacity>)}</View>

    <View style={s.milkSummaryGrid}>
      <View style={s.milkSummaryCard}><Text style={s.milkSummaryLabel}>TOTAL PRODUCED</Text><Text style={s.milkSummaryValue}>{total.toFixed(1)} L</Text></View>
      <View style={s.milkSummaryCard}><Text style={s.milkSummaryLabel}>SOLD</Text><Text style={s.milkSummaryValue}>{soldTotal.toFixed(1)} L</Text></View>
      <View style={s.milkSummaryCard}><Text style={s.milkSummaryLabel}>RETAINED</Text><Text style={s.milkSummaryValue}>{retainedTotal.toFixed(1)} L</Text></View>
      <View style={s.milkSummaryCard}><Text style={s.milkSummaryLabel}>REJECTED</Text><Text style={s.milkSummaryValue}>{rejectedTotal.toFixed(1)} L</Text></View>
    </View>
    <Text style={s.listSub}>{records.length} entries · {uniqueDays} production days · {range==='all'?'All recorded dates':range==='today'?'Today':range==='7days'?'Last 7 days':'Last 30 days'}</Text>

    <Text style={s.sectionTitle}>Daily production summary</Text>
    {recordsLoading?<Text style={s.muted}>Loading milk records…</Text>:dailySummary.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No milk records match these filters.</Text></View>:<View style={s.tableWrap}><View style={s.milkTableHeader}><Text style={[s.tableHeadText,{flex:1.2}]}>DATE</Text><Text style={[s.tableHeadText,{flex:1}]}>ENTRIES</Text><Text style={[s.tableHeadText,{flex:1.1,textAlign:'right'}]}>TOTAL (L)</Text></View>{dailySummary.map((d:any)=><View key={d.date} style={s.milkTableRow}><Text style={[s.milkCell,{flex:1.2}]}>{d.date}</Text><Text style={[s.milkCell,{flex:1}]}>{d.entries}</Text><Text style={[s.milkCell,{flex:1.1,textAlign:'right',fontWeight:'900'}]}>{d.litres.toFixed(1)}</Text></View>)}</View>}

    <Text style={s.sectionTitle}>Individual milk entries</Text>
    {recordsLoading?<Text style={s.muted}>Loading entries…</Text>:records.length===0?<Text style={s.muted}>No entries available for this filter.</Text>:<View style={s.tableWrap}><ScrollView horizontal showsHorizontalScrollIndicator><View><View style={s.milkTableHeader}><Text style={[s.tableHeadText,{width:105}]}>DATE</Text><Text style={[s.tableHeadText,{width:120}]}>COW</Text><Text style={[s.tableHeadText,{width:90}]}>SESSION</Text><Text style={[s.tableHeadText,{width:85,textAlign:'right'}]}>TOTAL L</Text><Text style={[s.tableHeadText,{width:85,textAlign:'right'}]}>SOLD L</Text><Text style={[s.tableHeadText,{width:85,textAlign:'right'}]}>RETAINED L</Text></View>{records.map(r=><View key={r.id} style={s.milkTableRow}><Text style={[s.milkCell,{width:105}]}>{r.recorded_on}</Text><View style={{width:120}}><Text style={s.milkCellStrong}>{animalTag(r.animal_id)}</Text><Text style={s.milkCellHint}>{animalName(r.animal_id)}</Text></View><Text style={[s.milkCell,{width:90,textTransform:'capitalize'}]}>{r.session||'—'}</Text><Text style={[s.milkCell,{width:85,textAlign:'right',fontWeight:'900'}]}>{Number(r.quantity_litres||0).toFixed(1)}</Text><Text style={[s.milkCell,{width:85,textAlign:'right'}]}>{Number(r.sold_litres||0).toFixed(1)}</Text><Text style={[s.milkCell,{width:85,textAlign:'right'}]}>{Number(r.retained_litres||0).toFixed(1)}</Text></View>)}</View></ScrollView></View>}

    <View style={s.milkHistoryHead}><View style={{flex:1}}><Text style={s.sectionTitle}>Compare cows</Text><Text style={s.listSub}>See which animals contribute most milk</Text></View></View>
    <View style={s.choiceRow}><Choice label="Total litres" active={compareMode==='total'} onPress={()=>setCompareMode('total')}/><Choice label="Daily average" active={compareMode==='average'} onPress={()=>setCompareMode('average')}/></View>
    {comparison.length===0?<Text style={s.muted}>No cow production data for this period.</Text>:<View style={s.tableWrap}>{comparison.map((a:any,index:number)=><View key={a.id} style={s.cowCompareRow}><View style={s.cowRank}><Text style={s.cowRankText}>{index+1}</Text></View><View style={{flex:1}}><Text style={s.milkCellStrong}>{a.tag} · {a.name}</Text><Text style={s.milkCellHint}>{a.entries} entries · {a.days} days · {a.share.toFixed(1)}% of total</Text><View style={s.cowBarTrack}><View style={[s.cowBarFill,{width:(Math.min(100,Math.max(0,a.share))+'%') as `${number}%`}] }/></View></View><Text style={s.cowCompareValue}>{(compareMode==='total'?a.litres:a.average).toFixed(1)} L</Text></View>)}</View>}
  </ScrollView>;
}

function TasksScreen({ farmId, tasks, reload }: any) {
  const [title,setTitle]=useState('');
  const [dueDate,setDueDate]=useState(''); const [datePicker,setDatePicker]=useState(false);
  const [busy,setBusy]=useState(false);
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState<'all'|'pending'|'in_progress'|'completed'|'cancelled'>('all');
  const [updatingId,setUpdatingId]=useState<string|null>(null);
  const visibleTasks=(tasks||[]).filter((task:Task)=> {
    const matchesStatus=statusFilter==='all'||task.status===statusFilter;
    const q=search.trim().toLowerCase();
    const matchesSearch=!q||String(task.title||'').toLowerCase().includes(q)||String((task as any).description||'').toLowerCase().includes(q);
    return matchesStatus&&matchesSearch;
  });
  async function add() {
    if (!farmId) return Alert.alert('Set up your farm first','Create a farm workspace from Overview.');
    if (!title.trim()) return Alert.alert('Task title required','Enter a short activity description.');
    setBusy(true);
    const payload={farm_id:farmId,title:title.trim(),due_at:dueDate?new Date(dueDate+'T08:00:00+03:00').toISOString():null};
    try {
      const network=await NetInfo.fetch();
      if(!network.isConnected||network.isInternetReachable===false){
        await queueOperation('josdor_tasks',payload);
        setTitle('');setDueDate('');
        Alert.alert('Task saved offline','The task is stored on this device and will sync when internet returns.');
        return;
      }
      const {data,error}=await supabase.from('josdor_tasks').insert(payload).select('id,title,status').single();
      if(error)throw error;
      if(!data?.id)throw new Error('The database did not confirm that the task was created.');
      setTitle('');setDueDate('');
      await reload();
      Alert.alert('Task created','Your task was successfully saved.');
    } catch(e:any) {
      Alert.alert('Task not saved',e.message||'Could not create this task. Please retry.');
    } finally {setBusy(false);}
  }
  async function updateStatus(task:Task,next:'completed'|'in_progress'|'pending') {
    if(updatingId)return;
    setUpdatingId(task.id);
    try {
      const patch:any={status:next};
      if(next==='completed')patch.completed_at=new Date().toISOString();
      else patch.completed_at=null;
      const network=await NetInfo.fetch();
      if(!network.isConnected||network.isInternetReachable===false){
        await queueOperation('josdor_tasks',{...patch,farm_id:farmId},'update',task.id);
        await reload();
        Alert.alert('Task saved offline','The task status is queued and will sync when internet returns.');
        return;
      }
      const {data,error}=await supabase.from('josdor_tasks').update(patch).eq('id',task.id).eq('farm_id',farmId).select('id,status').maybeSingle();
      if(error)throw error;
      if(!data)throw new Error('No task was updated. Check your farm permissions and refresh the list.');
      await reload();
      Alert.alert('Task updated',next==='completed'?'Task marked as completed.':next==='in_progress'?'Task marked as in progress.':'Task reopened.');
    } catch(e:any) {
      Alert.alert('Update not saved',e.message||'Could not update this task.');
    } finally {setUpdatingId(null);}
  }
  return <ScrollView contentContainerStyle={s.page}>
    <Text style={s.eyebrow}>DAILY OPERATIONS</Text><Text style={s.pageTitle}>Farm tasks</Text><Text style={s.muted}>Create, search and track every farm activity.</Text>
    <View style={s.formCard}><Text style={s.cardTitle}>Add a task</Text><TextInput value={title} onChangeText={setTitle} placeholder="e.g. Clean the milking parlour" style={s.input} returnKeyType="done" onSubmitEditing={add}/><DateField label="DUE DATE (OPTIONAL)" value={dueDate} onPress={()=>setDatePicker(true)} placeholder="Choose task due date"/>{datePicker&&<DateTimePicker value={dueDate?parseDateInput(dueDate):new Date()} mode="date" display={Platform.OS==='ios'?'compact':'calendar'} minimumDate={new Date()} onChange={(event:any,date?:Date)=>{if(Platform.OS!=='ios')setDatePicker(false);if(event.type==='set'&&date)setDueDate(formatDateInput(date));}}/>}<PrimaryButton title={busy?'Saving…':'＋ Add task'} onPress={add} disabled={busy}/></View>
    <Text style={s.sectionTitle}>Task register · {visibleTasks.length}</Text>
    <Field label="SEARCH TASKS" value={search} onChangeText={setSearch} placeholder="Search title or description"/>
    <View style={s.choiceRow}>{([{key:'all',label:'All'},{key:'pending',label:'Pending'},{key:'in_progress',label:'In progress'},{key:'completed',label:'Completed'}] as const).map(x=><Choice key={x.key} label={x.label} active={statusFilter===x.key} onPress={()=>setStatusFilter(x.key)}/>)}</View>
    {visibleTasks.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>{tasks?.length?'No tasks match your search or filter.':'No tasks recorded yet. Add the first task above.'}</Text></View>:
    <View style={s.tableWrap}>
      <View style={s.tableHead}><Text style={[s.tableHeadText,{flex:1.5}]}>TASK</Text><Text style={[s.tableHeadText,{flex:1}]}>STATUS</Text><Text style={[s.tableHeadText,{flex:1}]}>ACTION</Text></View>
      {visibleTasks.map((task:Task)=><View key={task.id} style={s.tableRow}>
        <View style={{flex:1.5}}><Text style={s.listTitle}>{task.title}</Text><Text style={s.listSub}>{(task as any).due_at?'Due '+new Date((task as any).due_at).toLocaleDateString('en-KE'):'No due date'}</Text></View>
        <View style={{flex:1}}><Text style={[s.statusPill,task.status==='completed'?{color:C.green}:task.status==='in_progress'?{color:C.blue}:{color:C.muted}]}>{String(task.status||'pending').replace('_',' ').toUpperCase()}</Text></View>
        <View style={{flex:1,alignItems:'flex-end',gap:5}}>
          {task.status!=='completed'?<TouchableOpacity disabled={!!updatingId} onPress={()=>updateStatus(task, 'completed')} style={s.editAction}><Text style={s.editActionText}>{updatingId===task.id?'Saving…':'Complete'}</Text></TouchableOpacity>:<TouchableOpacity disabled={!!updatingId} onPress={()=>updateStatus(task,'pending')} style={s.syncButton}><Text style={s.syncText}>Reopen</Text></TouchableOpacity>}
          {task.status==='pending'&&<TouchableOpacity disabled={!!updatingId} onPress={()=>updateStatus(task,'in_progress')}><Text style={s.link}>Start task</Text></TouchableOpacity>}
        </View>
      </View>)}
    </View>}
  </ScrollView>;
}

type ModuleField = { key: string; label: string; kind?: 'text'|'number'|'date'|'animal'|'stockItem'|'customer'|'sale'; placeholder?: string };
type ModuleDef = { key: string; icon: string; title: string; description: string; table: string; fields: ModuleField[]; titleKey: string; subtitleKeys: string[]; orderKey?: string };
const MODULES: ModuleDef[] = [
 {key:'health',icon:'🩺',title:'Animal health',description:'Vaccinations, treatments and withdrawal periods',table:'josdor_health_records',titleKey:'diagnosis',subtitleKeys:['event_type','event_date','medicine'],fields:[{key:'animal_id',label:'ANIMAL',kind:'animal'},{key:'event_type',label:'RECORD TYPE',placeholder:'vaccination / deworming / diagnosis / treatment'},{key:'event_date',label:'DATE',kind:'date',placeholder:'YYYY-MM-DD'},{key:'next_due_date',label:'NEXT VACCINATION / DOSE DUE',kind:'date'},{key:'symptoms',label:'SYMPTOMS'},{key:'diagnosis',label:'DIAGNOSIS'},{key:'treatment',label:'TREATMENT'},{key:'medicine',label:'MEDICINE'},{key:'dosage',label:'DOSAGE'},{key:'treatment_cost',label:'COST (KES)',kind:'number'},{key:'withdrawal_until',label:'MILK WITHDRAWAL UNTIL',kind:'date'},{key:'veterinarian_name',label:'VETERINARIAN'},{key:'veterinarian_phone',label:'VET PHONE'},{key:'follow_up_date',label:'FOLLOW-UP DATE',kind:'date'},{key:'notes',label:'NOTES'}]},
 {key:'breeding',icon:'♡',title:'Breeding & reproduction',description:'Heat, insemination, pregnancy and calving',table:'josdor_breeding_events',titleKey:'event_type',subtitleKeys:['event_date','pregnancy_result','expected_calving_date'],fields:[{key:'animal_id',label:'ANIMAL',kind:'animal'},{key:'event_type',label:'EVENT TYPE',placeholder:'heat / insemination / natural_mating / pregnancy_check / calving'},{key:'event_date',label:'EVENT DATE',kind:'date'},{key:'sire_reference',label:'SIRE / BULL'},{key:'semen_reference',label:'SEMEN / AI REFERENCE'},{key:'pregnancy_result',label:'PREGNANCY RESULT'},{key:'expected_calving_date',label:'EXPECTED CALVING',kind:'date'},{key:'outcome',label:'OUTCOME'},{key:'notes',label:'NOTES'}]},
 {key:'weights',icon:'⚖️',title:'Calf growth & body condition',description:'Track animal weights, growth trends and body condition scores',table:'josdor_animal_weights',titleKey:'weight_kg',subtitleKeys:['animal_id','measured_on','body_condition_score','notes'],fields:[{key:'animal_id',label:'ANIMAL',kind:'animal'},{key:'weight_kg',label:'WEIGHT (KG)',kind:'number'},{key:'measured_on',label:'MEASUREMENT DATE',kind:'date'},{key:'body_condition_score',label:'BODY CONDITION (1–5)',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'rations',icon:'🥬',title:'Feed rations & nutrition plans',description:'Define feed plans, target animal groups and daily feed costs',table:'josdor_feed_rations',titleKey:'ration_name',subtitleKeys:['target_group','daily_quantity_kg','daily_cost_per_animal'],fields:[{key:'ration_name',label:'RATION NAME'},{key:'target_group',label:'TARGET GROUP',placeholder:'lactating_cows / dry_cows / calves / heifers / bulls / all'},{key:'ingredients_summary',label:'INGREDIENTS & MIX (DESCRIBE)'},{key:'daily_quantity_kg',label:'DAILY QUANTITY PER ANIMAL (KG)',kind:'number'},{key:'daily_cost_per_animal',label:'DAILY COST PER ANIMAL (KES)',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'feed',icon:'🌾',title:'Feeds & nutrition',description:'Daily feed use, quantities and costs',table:'josdor_feed_records',titleKey:'feed_name',subtitleKeys:['quantity','unit','recorded_on','cost'],fields:[{key:'animal_id',label:'ANIMAL (OPTIONAL)',kind:'animal'},{key:'feed_name',label:'FEED / RATION NAME'},{key:'quantity',label:'QUANTITY',kind:'number'},{key:'unit',label:'UNIT',placeholder:'kg / bags / bales'},{key:'cost',label:'COST (KES)',kind:'number'},{key:'recorded_on',label:'DATE',kind:'date'},{key:'wastage_quantity',label:'WASTAGE',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'finance',icon:'▤',title:'Finance & expenses',description:'Record operating expenses and review cash outflow',table:'josdor_expenses',titleKey:'category',subtitleKeys:['description','amount','expense_date','payment_method'],fields:[{key:'category',label:'CATEGORY',placeholder:'feed / labour / veterinary / utilities / transport'},{key:'description',label:'DESCRIPTION'},{key:'amount',label:'AMOUNT (KES)',kind:'number'},{key:'expense_date',label:'DATE',kind:'date'},{key:'payment_method',label:'PAYMENT METHOD',placeholder:'cash / mpesa / bank'},{key:'reference',label:'REFERENCE'}]},
 {key:'customers',icon:'🧾',title:'Sales & customers',description:'Maintain customers, milk sales and outstanding balances',table:'josdor_customers',titleKey:'name',subtitleKeys:['phone','customer_price_per_unit','credit_limit'],fields:[{key:'name',label:'CUSTOMER NAME'},{key:'phone',label:'PHONE NUMBER'},{key:'email',label:'EMAIL'},{key:'address',label:'ADDRESS'},{key:'customer_price_per_unit',label:'PRICE PER UNIT (KES)',kind:'number'},{key:'credit_limit',label:'CREDIT LIMIT (KES)',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'sales',icon:'🧺',title:'Milk & product sales',description:'Create sales records and track paid versus outstanding',table:'josdor_sales',titleKey:'sale_number',subtitleKeys:['product_type','total_amount','amount_paid','status'],fields:[{key:'sale_number',label:'SALE / INVOICE NUMBER'},{key:'customer_id',label:'CUSTOMER (OPTIONAL)',kind:'customer'},{key:'product_type',label:'PRODUCT',placeholder:'milk / manure / livestock / other'},{key:'quantity',label:'QUANTITY',kind:'number'},{key:'unit',label:'UNIT',placeholder:'litres / kg / head'},{key:'unit_price',label:'UNIT PRICE (KES)',kind:'number'},{key:'amount_paid',label:'INITIAL CASH PAYMENT (KES)',kind:'number'},{key:'sale_date',label:'SALE DATE',kind:'date'},{key:'status',label:'STATUS',placeholder:'unpaid / part_paid / paid'},{key:'notes',label:'NOTES'}]},
 {key:'payments',icon:'◉',title:'Payments & M-PESA',description:'Record cash, bank and M-PESA payments for reconciliation',table:'josdor_payments',titleKey:'transaction_reference',subtitleKeys:['direction','method','amount','paid_at','reconciliation_status'],fields:[{key:'sale_id',label:'LINK TO SALE (OPTIONAL)',kind:'sale'},{key:'direction',label:'DIRECTION',placeholder:'received / paid'},{key:'method',label:'METHOD',placeholder:'mpesa / cash / bank'},{key:'amount',label:'AMOUNT (KES)',kind:'number'},{key:'transaction_reference',label:'M-PESA / BANK REFERENCE'},{key:'phone_number',label:'PHONE NUMBER'},{key:'paid_at',label:'PAYMENT DATE',kind:'date'},{key:'reconciliation_status',label:'RECONCILIATION STATUS',placeholder:'pending / matched / unmatched'}]},
 {key:'inventory',icon:'▦',title:'Inventory & stores',description:'Stock register, reorder levels and expiry tracking',table:'josdor_inventory_items',titleKey:'name',subtitleKeys:['category','quantity_on_hand','unit','reorder_level'],fields:[{key:'name',label:'ITEM NAME'},{key:'category',label:'CATEGORY',placeholder:'feed / medicine / supplement / equipment'},{key:'unit',label:'UNIT',placeholder:'kg / litre / packet / unit'},{key:'quantity_on_hand',label:'QUANTITY ON HAND',kind:'number'},{key:'reorder_level',label:'REORDER LEVEL',kind:'number'},{key:'unit_cost',label:'UNIT COST (KES)',kind:'number'},{key:'supplier_name',label:'SUPPLIER'},{key:'expiry_date',label:'EXPIRY DATE',kind:'date'},{key:'notes',label:'NOTES'}]},
 {key:'stock_movements',icon:'⇄',title:'Stock movements',description:'Receive stock, issue feed and medicines, record wastage and returns',table:'josdor_inventory_movements',titleKey:'movement_type',subtitleKeys:['quantity','unit_cost','reference','movement_date'],fields:[{key:'item_id',label:'INVENTORY ITEM',kind:'stockItem'},{key:'movement_type',label:'MOVEMENT TYPE',placeholder:'purchase / issue / wastage / adjustment / return'},{key:'quantity',label:'QUANTITY',kind:'number'},{key:'unit_cost',label:'UNIT COST (KES)',kind:'number'},{key:'reference',label:'REFERENCE'},{key:'notes',label:'NOTES'}]},
 {key:'staff',icon:'♙',title:'Employees & veterinarians',description:'Staff contacts, roles and employment records',table:'josdor_employees',titleKey:'full_name',subtitleKeys:['job_title','phone','employment_status','salary'],fields:[{key:'full_name',label:'FULL NAME'},{key:'phone',label:'PHONE'},{key:'email',label:'EMAIL'},{key:'job_title',label:'JOB TITLE'},{key:'employment_status',label:'STATUS',placeholder:'active / inactive'},{key:'start_date',label:'START DATE',kind:'date'},{key:'salary',label:'SALARY (KES)',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'assets',icon:'🚜',title:'Farm assets',description:'Equipment, vehicles, buildings and maintenance',table:'josdor_assets',titleKey:'asset_name',subtitleKeys:['category','condition','purchase_price','next_service_date'],fields:[{key:'asset_name',label:'ASSET NAME'},{key:'category',label:'CATEGORY',placeholder:'equipment / vehicle / building'},{key:'acquisition_date',label:'ACQUISITION DATE',kind:'date'},{key:'purchase_price',label:'PURCHASE PRICE (KES)',kind:'number'},{key:'condition',label:'CONDITION',placeholder:'good / fair / poor'},{key:'serial_number',label:'SERIAL NUMBER'},{key:'last_service_date',label:'LAST SERVICE',kind:'date'},{key:'next_service_date',label:'NEXT SERVICE',kind:'date'},{key:'maintenance_cost',label:'MAINTENANCE COST (KES)',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'budgets',icon:'🎯',title:'Budgets & savings',description:'Set spending limits and savings targets',table:'josdor_budgets',titleKey:'name',subtitleKeys:['category','budget_amount','savings_target','period_start','period_end'],fields:[{key:'name',label:'BUDGET NAME'},{key:'category',label:'CATEGORY'},{key:'period_start',label:'START DATE',kind:'date'},{key:'period_end',label:'END DATE',kind:'date'},{key:'budget_amount',label:'BUDGET (KES)',kind:'number'},{key:'savings_target',label:'SAVINGS TARGET (KES)',kind:'number'},{key:'notes',label:'NOTES'}]},
 {key:'branches',icon:'⌂',title:'Farm branches',description:'Manage separate farm locations',table:'josdor_branches',titleKey:'name',subtitleKeys:['location','is_primary'],fields:[{key:'name',label:'BRANCH NAME'},{key:'location',label:'LOCATION'}]},
 {key:'notifications',icon:'🔔',title:'Reminders & notifications',description:'Create farm reminders for treatments, breeding and payments',table:'josdor_notifications',titleKey:'title',subtitleKeys:['category','scheduled_for','read_at'],fields:[{key:'title',label:'REMINDER TITLE'},{key:'message',label:'MESSAGE'},{key:'category',label:'CATEGORY',placeholder:'health / breeding / payment / inventory / general'},{key:'scheduled_for',label:'REMINDER DATE',kind:'date',placeholder:'Choose reminder date'}]},
];
function ModuleWorkspace({ farmId, animals, module, onBack }: any) {
 const [rows,setRows]=useState<any[]>([]); const [reproForecasts,setReproForecasts]=useState<any[]>([]); const [farmMilkPrice,setFarmMilkPrice]=useState(0); const [inventoryItems,setInventoryItems]=useState<any[]>([]); const [customerRows,setCustomerRows]=useState<any[]>([]); const [saleRows,setSaleRows]=useState<any[]>([]); const [values,setValues]=useState<Record<string,string>>({}); const [dateField,setDateField]=useState<string|null>(null); const [selectField,setSelectField]=useState<ModuleField|null>(null); const [editingId,setEditingId]=useState<string|null>(null); const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(true); const [filterText,setFilterText]=useState(''); const [dateFrom,setDateFrom]=useState(''); const [dateTo,setDateTo]=useState(''); const [animalPickerOpen,setAnimalPickerOpen]=useState(false); const [animalSearch,setAnimalSearch]=useState(''); const [reproductionAnimalFilter,setReproductionAnimalFilter]=useState('all');
 const load=useCallback(async()=>{if(!farmId)return;setLoading(true);let allRows:any[]=[];let loadError:any=null;for(let offset=0;offset<10000;offset+=500){let q=supabase.from(module.table).select('*').eq('farm_id',farmId);if(module.key==='notifications'){const {data:auth}=await supabase.auth.getUser();if(auth.user)q=q.eq('recipient_user_id',auth.user.id);}if(module.orderKey)q=q.order(module.orderKey,{ascending:false});else q=q.order('created_at',{ascending:false});const result=await q.range(offset,offset+499);if(result.error){loadError=result.error;break;}const batch=result.data||[];allRows=allRows.concat(batch);if(batch.length<500)break;}setLoading(false);if(loadError){Alert.alert('Could not load '+module.title,loadError.message);return;}setRows(allRows);if(module.key==='breeding'){const {data:forecasts,error:forecastError}=await supabase.from('josdor_reproduction_forecasts').select('*').eq('farm_id',farmId).order('next_expected_heat_date',{ascending:true,nullsFirst:false});if(forecastError)Alert.alert('Forecasts unavailable',forecastError.message);setReproForecasts(forecasts||[]);}if(module.key==='stock_movements'){const {data:items,error:itemError}=await supabase.from('josdor_inventory_items').select('id,name,unit,quantity_on_hand').eq('farm_id',farmId).order('name');if(itemError)Alert.alert('Inventory unavailable',itemError.message);setInventoryItems(items||[]);}if(module.key==='sales'){const [{data:customers},{data:settings}]=await Promise.all([supabase.from('josdor_customers').select('id,name,phone,customer_price_per_unit,credit_limit').eq('farm_id',farmId).order('name'),supabase.from('josdor_farm_settings').select('milk_selling_price_per_litre').eq('farm_id',farmId).maybeSingle()]);setCustomerRows(customers||[]);setFarmMilkPrice(Number(settings?.milk_selling_price_per_litre||0));}if(module.key==='payments'){const {data:sales}=await supabase.from('josdor_sales').select('id,sale_number,total_amount,amount_paid,status').eq('farm_id',farmId).in('status',['unpaid','part_paid']).order('sale_date',{ascending:false});setSaleRows(sales||[]);}},[farmId,module]);
 useEffect(()=>{load();setValues({});},[load]);
 useEffect(()=>{
  if(!farmId)return;
  const channel=supabase.channel('josdor-module-live-'+module.key+'-'+farmId)
   .on('postgres_changes',{event:'*',schema:'public',table:module.table,filter:'farm_id=eq.'+farmId},()=>load())
   .subscribe();
  return()=>{supabase.removeChannel(channel);};
 },[module.key,module.table,farmId,load]);
 useEffect(()=>{
  if(module.key!=='breeding'||!farmId)return;
  const channel=supabase.channel('josdor-repro-forecast-live-'+farmId)
   .on('postgres_changes',{event:'*',schema:'public',table:'josdor_reproduction_forecasts',filter:'farm_id=eq.'+farmId},()=>load())
   .subscribe();
  return()=>{supabase.removeChannel(channel);};
 },[module.key,farmId,load]);

 const setField=(key:string,value:string)=>setValues(old=>({...old,[key]:value}));
 const reproductiveForecasts=useMemo(()=>{
  if(module.key!=='breeding')return [];
  return reproForecasts.map((forecast:any)=>{
   const animal=animals.find((a:Animal)=>a.id===forecast.animal_id);
   if(!animal)return null;
   return {id:animal.id,tag:animal.tag_number,name:animal.name||'Cow',lastHeat:forecast.last_heat_date||'',nextHeat:forecast.next_expected_heat_date||'',dueDate:forecast.expected_calving_date||'',pregnancyCheckDueDate:forecast.pregnancy_check_due_date||'',pregnant:!!forecast.pregnancy_confirmed};
  }).filter(Boolean).sort((a:any,b:any)=>String(a.nextHeat||a.dueDate).localeCompare(String(b.nextHeat||b.dueDate)));
 },[module.key,reproForecasts,animals]);
 const dropdownOptions=(field:ModuleField):string[]=>{
  const map:Record<string,string[]>={event_type:module.key==='health'?['vaccination','deworming','diagnosis','treatment','check-up','injury']:['heat','insemination','natural_mating','pregnancy_check','calving','postpartum_check','abortion','pregnancy_loss','dry_off'],pregnancy_result:['positive','negative','pending'],outcome:['successful','unsuccessful','abortion','stillbirth','live_birth'],unit:['litre','kg','g','bag','bale','packet','piece','head','unit'],category:module.key==='finance'?['feed','labour','veterinary','utilities','transport','maintenance','medication','other']:module.key==='inventory'?['feed','medicine','supplement','equipment','chemicals','other']:['general','operations','production','maintenance','other'],payment_method:['cash','mpesa','bank','cheque','credit'],method:['mpesa','cash','bank','cheque','card'],direction:['received','paid'],status:['unpaid','part_paid','paid','cancelled'],product_type:['milk','manure','livestock','feed','other'],movement_type:['purchase','issue','wastage','adjustment','return'],target_group:['lactating_cows','dry_cows','calves','heifers','bulls','all'],employment_status:['active','inactive','on_leave','terminated'],condition:['excellent','good','fair','poor','needs_repair'],reconciliation_status:['pending','matched','unmatched','reversed'],job_title:['farm_manager','herdsman','milker','veterinarian','accountant','storekeeper','other'],};
  return (field as any).options||map[field.key]||[];
 };
 const dateKey=module.fields.find((f:ModuleField)=>f.kind==='date')?.key||'created_at'; const visibleRows=rows.filter((row:any)=>{if(module.key==='breeding'&&reproductionAnimalFilter!=='all'&&row.animal_id!==reproductionAnimalFilter)return false;const haystack=[row[module.titleKey],...module.subtitleKeys.map((k:string)=>row[k]),...module.fields.map((f:ModuleField)=>row[f.key])].filter(v=>v!==null&&v!==undefined).join(' ').toLowerCase();if(filterText.trim()&&!haystack.includes(filterText.trim().toLowerCase()))return false;const rawDate=String(row[dateKey]||'').slice(0,10);if(dateFrom&&rawDate&&rawDate<dateFrom)return false;if(dateTo&&rawDate&&rawDate>dateTo)return false;return true;});
 const startEdit=(row:any)=>{const next:Record<string,string>={};module.fields.forEach((f:ModuleField)=>{const v=row[f.key];if(v!==null&&v!==undefined)next[f.key]=String(v).slice(0,10) && f.kind==='date'?String(v).slice(0,10):String(v);});setValues(next);setEditingId(row.id);};
 const cancelEdit=()=>{setValues({});setEditingId(null);};
 const reversePayment=(row:any)=>{if(row.reconciliation_status==='reversed')return Alert.alert('Already reversed','This payment has already been reversed.');Alert.alert('Reverse payment?','This will mark the payment as reversed and reduce the linked sale’s paid balance. The original record will remain in the audit trail.',[{text:'Keep payment',style:'cancel'},{text:'Reverse payment',style:'destructive',onPress:async()=>{setBusy(true);try{const {error}=await supabase.rpc('josdor_reverse_payment',{p_payment_id:row.id,p_reason:'Reversed from the JOSDOR Payments & M-PESA register'});if(error)throw error;await load();Alert.alert('Payment reversed','The payment ledger and linked sale balance have been updated.');}catch(e:any){Alert.alert('Reversal failed',e.message||'The payment could not be reversed.');}finally{setBusy(false);}}}]);};
 const removeRow=(row:any)=>{if(module.key==='payments')return reversePayment(row);if(['sales','stock_movements'].includes(module.key))return Alert.alert('Protected financial record',module.key==='stock_movements'?'Stock movements cannot be deleted. Record a new adjustment or return in the Stock Movements module.':'Sales cannot be deleted. Use a credit note or reverse the related payment.');Alert.alert('Delete record?','This record will be permanently removed.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:async()=>{const network=await NetInfo.fetch();if(!network.isConnected||network.isInternetReachable===false){await queueOperation(module.table,{farm_id:farmId},'delete',String(row.id));await load();Alert.alert('Deletion queued','This record will be deleted from the server when internet returns.');return;}const {data,error}=await supabase.from(module.table).delete().eq('id',row.id).eq('farm_id',farmId).select('id').maybeSingle();if(error)return Alert.alert('Delete failed',error.message);if(!data)return Alert.alert('Delete not completed','No record was deleted. Refresh the table and check your access.');await load();Alert.alert('Delete successful','Record removed successfully.');}}]);};

 const save=async()=>{const payload:any={farm_id:farmId};for(const f of module.fields){const raw=(values[f.key]||'').trim();if(!raw)continue;payload[f.key]=f.kind==='number'?Number(raw):raw;}if(module.key==='inventory'&&editingId){const original=rows.find((r:any)=>r.id===editingId);if(original&&payload.quantity_on_hand!==undefined&&Number(payload.quantity_on_hand)!==Number(original.quantity_on_hand))return Alert.alert('Use stock movements','Do not edit stock quantities directly. Record a purchase, issue, wastage, return or adjustment in the Stock Movements module so the inventory ledger remains accurate.');}const required:Record<string,string[]>={health:['animal_id','event_type'],breeding:['animal_id','event_type'],weights:['animal_id','weight_kg'],rations:['ration_name','target_group','daily_cost_per_animal'],feed:['feed_name','quantity'],finance:['category','description','amount'],customers:['name'],sales:['sale_number','quantity','unit_price'],payments:['method','amount'],inventory:['name','category'],staff:['full_name'],assets:['asset_name'],budgets:['name','category','period_start','period_end','budget_amount'],branches:['name'],notifications:['title','message'],stock_movements:['item_id','movement_type','quantity']};const missing=(required[module.key]||[]).filter(k=>payload[k]===undefined||payload[k]===null||payload[k]==='');if(missing.length)return Alert.alert('Required information missing','Complete: '+missing.join(', '));if(module.key==='sales'&&String(payload.product_type||'').toLowerCase().includes('milk')&&!payload.unit_price&&farmMilkPrice>0)payload.unit_price=farmMilkPrice;if(module.key==='sales'&&payload.quantity&&payload.unit_price){payload.total_amount=Number(payload.quantity)*Number(payload.unit_price);payload.amount_paid=0;payload.status='unpaid';}if(module.key==='sales'&&!editingId)payload.initial_payment=Number(values.amount_paid||0);if(module.key==='payments'){payload.paid_at=payload.paid_at||new Date().toISOString();}if(module.key==='health'&&!payload.event_date)payload.event_date=farmDate();if(module.key==='weights'&&!payload.measured_on)payload.measured_on=farmDate();if(module.key==='breeding'&&!payload.event_date)payload.event_date=farmDate();if(module.key==='breeding'&&['insemination','natural_mating'].includes(String(payload.event_type))&&!payload.expected_calving_date)payload.expected_calving_date=farmAddDays(String(payload.event_date),283);if(module.key==='feed'&&!payload.recorded_on)payload.recorded_on=farmDate();if(module.key==='finance'&&!payload.expense_date)payload.expense_date=farmDate();if(module.key==='sales'&&!payload.sale_date)payload.sale_date=farmDate();
 if(!Object.keys(payload).some(k=>!['farm_id'].includes(k)))return Alert.alert('Details required','Enter the information before saving.');
 setBusy(true);const {data:auth}=await supabase.auth.getUser();if(['health','breeding','feed','finance','payments','weights'].includes(module.key))payload.recorded_by=auth.user?.id||null;if(module.key==='rations')payload.created_by=auth.user?.id||null;if(module.key==='sales')payload.created_by=auth.user?.id||null;if(module.key==='notifications')payload.recipient_user_id=auth.user?.id||null;
 const network=await NetInfo.fetch();if(!network.isConnected||network.isInternetReachable===false){await queueOperation(module.table,payload,editingId?'update':'insert',editingId||undefined);if(module.key==='notifications'&&payload.scheduled_for){const reminderDate=new Date(payload.scheduled_for);if(reminderDate.getTime()>Date.now()){if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('farm-reminders',{name:'Farm reminders',importance:Notifications.AndroidImportance.HIGH});const permission=await Notifications.requestPermissionsAsync();if(permission.status==='granted')await Notifications.scheduleNotificationAsync({content:{title:payload.title,body:payload.message},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:reminderDate}});}}setBusy(false);setValues({});Alert.alert('Saved offline','This '+module.title.toLowerCase()+' record is saved on this device and will sync when internet returns.');return;}let error:any=null;if(module.key==='stock_movements'){const result=await supabase.rpc('josdor_record_inventory_movement',{p_item_id:payload.item_id,p_movement_type:payload.movement_type,p_quantity:payload.quantity,p_unit_cost:payload.unit_cost||0,p_reference:payload.reference||null,p_notes:payload.notes||null});error=result.error;}else if(module.key==='payments'&&payload.sale_id){const result=await supabase.rpc('josdor_record_sale_payment',{p_sale_id:payload.sale_id,p_method:payload.method,p_amount:payload.amount,p_transaction_reference:payload.transaction_reference||null,p_phone_number:payload.phone_number||null});error=result.error;}else if(editingId){const updatePayload={...payload};delete updatePayload.farm_id;if(module.key==='sales'){delete updatePayload.amount_paid;delete updatePayload.status;delete updatePayload.initial_payment;}const result=await supabase.from(module.table).update(updatePayload).eq('id',editingId).eq('farm_id',farmId).select('id').maybeSingle();error=result.error||(!result.data?new Error('No record was updated. Refresh the table and check your farm permissions.'):null);}else if(module.key==='sales'){const result=await supabase.rpc('josdor_create_sale',{p_farm_id:farmId,p_sale_number:payload.sale_number,p_customer_id:payload.customer_id||null,p_product_type:payload.product_type||'milk',p_quantity:payload.quantity,p_unit:payload.unit||'litre',p_unit_price:payload.unit_price,p_initial_payment:Number(payload.initial_payment||0),p_sale_date:payload.sale_date?new Date(String(payload.sale_date)+'T08:00:00+03:00').toISOString():new Date().toISOString(),p_notes:payload.notes||null});error=result.error;}else{const result=await supabase.from(module.table).insert(payload);error=result.error;}setBusy(false);if(error){Alert.alert('Save failed',error.message);return;}
 if(module.key==='breeding'){
  const eventDate=String(payload.event_date||farmDate());
  const animal=animals.find((a:Animal)=>a.id===payload.animal_id);
  const tag=animal?.tag_number||'Cow';
  try{
   if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('josdor-reproduction',{name:'Reproduction alerts',importance:Notifications.AndroidImportance.MAX,vibrationPattern:[0,250,250,250],lightColor:'#0F9F83'});
   let permission=await Notifications.getPermissionsAsync();if(permission.status!=='granted')permission=await Notifications.requestPermissionsAsync();
   if(permission.status!=='granted')throw new Error('Notification permission was not granted.');
   if(payload.event_type==='heat'){
    const nextHeat=farmAddDays(eventDate,21);
    const reminderDate=farmDateAtNoon(farmAddDays(eventDate,18));reminderDate.setHours(8,0,0,0);
    const heatDate=farmDateAtNoon(nextHeat);heatDate.setHours(6,0,0,0);
    await Notifications.scheduleNotificationAsync({content:{title:'Heat cycle approaching · '+tag,body:'Based on the recorded heat date, watch for signs of heat from '+farmAddDays(eventDate,18)+'.',sound:'default'},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:reminderDate}});
    await Notifications.scheduleNotificationAsync({content:{title:'Expected heat window · '+tag,body:'Estimated 21-day cycle. Check for standing heat and confirm observations.',sound:'default'},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:heatDate}});
   }
   if(['insemination','natural_mating'].includes(String(payload.event_type))){
    const due=String(payload.expected_calving_date||farmAddDays(eventDate,283));
    const checkDate=farmDateAtNoon(farmAddDays(eventDate,30));checkDate.setHours(8,0,0,0);
    const dueDate=farmDateAtNoon(farmAddDays(due,-14));dueDate.setHours(8,0,0,0);
    await Notifications.scheduleNotificationAsync({content:{title:'Pregnancy check due · '+tag,body:'Schedule a pregnancy examination around '+farmAddDays(eventDate,30)+'.',sound:'default'},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:checkDate}});
    await Notifications.scheduleNotificationAsync({content:{title:'Calving preparation · '+tag,body:'Expected calving is '+due+'. Prepare the calving area and monitor the cow.',sound:'default'},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:dueDate}});
   }
  }catch(notificationError:any){console.warn('Could not schedule breeding reminders:',notificationError);}
 }
 if(module.key==='notifications'&&payload.scheduled_for){const reminderDate=new Date(payload.scheduled_for);if(reminderDate.getTime()>Date.now()){if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('farm-reminders',{name:'Farm reminders',importance:Notifications.AndroidImportance.HIGH});const permission=await Notifications.requestPermissionsAsync();if(permission.status==='granted'){await Notifications.scheduleNotificationAsync({content:{title:payload.title,body:payload.message},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:reminderDate}});}}}setValues({});setEditingId(null);await load();Alert.alert(editingId?'Updated':'Saved',module.title+' record '+(editingId?'updated':'added')+' successfully.');};
 return <ScrollView contentContainerStyle={s.page}><TouchableOpacity onPress={onBack}><Text style={s.link}>‹ All modules</Text></TouchableOpacity><Text style={s.eyebrow}>JOSDOR MODULE</Text><Text style={s.pageTitle}>{module.title}</Text><Text style={s.muted}>{module.description}</Text>
 {module.key==='breeding'&&<><View style={s.formCard}><Text style={s.cardTitle}>Animal reproductive history</Text><Text style={s.listSub}>Select an animal to review its reproductive events and current stage.</Text><TouchableOpacity style={[s.input,s.dateInput,{minHeight:54,justifyContent:'center'}]} onPress={()=>{setAnimalSearch('');setAnimalPickerOpen(true);}}><Text style={{color:reproductionAnimalFilter==='all'?C.muted:C.ink,fontWeight:'800'}}>{reproductionAnimalFilter==='all'?'All animals':(()=>{const a=animals.find((x:Animal)=>x.id===reproductionAnimalFilter);return a?a.tag_number+' · '+(a.name||'Animal'):'Choose animal';})()}</Text></TouchableOpacity><View style={s.choiceRow}><Choice label="All animals" active={reproductionAnimalFilter==='all'} onPress={()=>setReproductionAnimalFilter('all')}/></View>{reproductionAnimalFilter!=='all'&&(()=>{const a=animals.find((x:Animal)=>x.id===reproductionAnimalFilter);const history=rows.filter((r:any)=>r.animal_id===reproductionAnimalFilter).sort((x:any,y:any)=>String(y.event_date||'').localeCompare(String(x.event_date||'')));return <View style={{gap:8}}><Text style={s.listTitle}>{a?.tag_number} · {a?.name||'Animal'} · {history.length} events</Text>{history.length?history.map((event:any)=><View key={event.id} style={s.tableRow}><View style={{flex:1}}><Text style={s.listTitle}>{String(event.event_type||'Event').replaceAll('_',' ').toUpperCase()}</Text><Text style={s.listSub}>{event.event_date||'Date not recorded'}{event.pregnancy_result?' · '+event.pregnancy_result:''}{event.expected_calving_date?' · Expected calving '+event.expected_calving_date:''}</Text>{event.outcome?<Text style={s.listSub}>Outcome: {event.outcome}</Text>:null}{event.notes?<Text style={s.listSub}>{event.notes}</Text>:null}</View></View>):<Text style={s.muted}>No reproductive history recorded for this animal yet.</Text>}</View>;})()}</View><View style={s.formCard}><Text style={s.cardTitle}>Reproductive calendar · live forecasts</Text><Text style={s.listSub}>Predictions use recorded heat and service dates. Confirm heat signs and pregnancy with your veterinarian.</Text>{reproductiveForecasts.length===0?<Text style={s.muted}>Record a heat or breeding service to start the cow calendar.</Text>:reproductiveForecasts.map((item:any)=><View key={item.id} style={s.tableRow}><View style={{flex:1}}><Text style={s.listTitle}>{item.tag} · {item.name}</Text><Text style={s.listSub}>{item.lastHeat?'Next heat estimate: '+item.nextHeat:'No heat date recorded'}{item.pregnancyCheckDueDate?' · Pregnancy check: '+item.pregnancyCheckDueDate:''}{item.dueDate?' · Expected calving: '+item.dueDate+' at 06:00 EAT ('+farmCountdown(item.dueDate,6)+')':''}</Text></View><Text style={[s.statusPill,item.pregnant?{color:C.green}:{color:C.amber}]}>{item.pregnant?'PREGNANT':'TRACKING'}</Text></View>)}</View></>} 
 {module.key==='weights'&&<View style={s.formCard}><Text style={s.cardTitle}>Growth & body condition history</Text><Text style={s.listSub}>Compare each animal's latest weight with its previous recorded measurement. Use consistent scales and weighing conditions.</Text>{animals.map((animal:Animal)=>{const history=rows.filter((r:any)=>r.animal_id===animal.id).sort((a:any,b:any)=>String(b.measured_on||'').localeCompare(String(a.measured_on||'')));if(!history.length)return null;const latest=history[0],previous=history[1],change=previous?Number(latest.weight_kg)-Number(previous.weight_kg):null;return <View key={animal.id} style={s.tableRow}><View style={{flex:1}}><Text style={s.listTitle}>{animal.tag_number} · {animal.name||'Animal'}</Text><Text style={s.listSub}>Latest: {Number(latest.weight_kg).toFixed(1)} kg · {latest.measured_on}</Text><Text style={s.listSub}>Previous: {previous?Number(previous.weight_kg).toFixed(1)+' kg · '+previous.measured_on:'No earlier measurement'}{change!==null?' · Change: '+(change>0?'+':'')+change.toFixed(1)+' kg':''}</Text><Text style={s.listSub}>Body condition: {latest.body_condition_score?latest.body_condition_score+'/5':'Not recorded'}</Text></View></View>;})}</View>}
 {module.key==='rations'&&<View style={s.formCard}><Text style={s.cardTitle}>Saved feeding plans</Text><Text style={s.listSub}>Daily cost estimates are entered by the farm and should be reviewed when ingredient prices change.</Text>{rows.length===0?<Text style={s.muted}>No ration plans have been saved yet.</Text>:rows.map((ration:any)=><View key={ration.id} style={s.tableRow}><View style={{flex:1}}><Text style={s.listTitle}>{ration.ration_name}</Text><Text style={s.listSub}>Target: {String(ration.target_group||'').replaceAll('_',' ')} · {ration.daily_quantity_kg||'—'} kg per animal/day</Text><Text style={s.listSub}>Estimated cost: KES {Number(ration.daily_cost_per_animal||0).toLocaleString('en-KE')} per animal/day</Text>{ration.ingredients_summary?<Text style={s.listSub}>{ration.ingredients_summary}</Text>:null}</View></View>)}</View>}

 <View style={s.formCard}><Text style={s.cardTitle}>{editingId?'Edit record':'Add record'}</Text>{module.key==='sales'&&<><Text style={s.listSub}>Default milk price: KES {farmMilkPrice.toLocaleString('en-KE')} per litre. Customer-specific prices override this default.</Text><Text style={s.listSub}>The initial payment field records cash. For M-PESA or bank payments, create the sale with zero initial cash and record the payment in Payments & M-PESA.</Text></>}{module.fields.map((field:ModuleField)=>field.kind==='animal'?<View key={field.key} style={{gap:7}}><Text style={s.fieldLabel}>{field.label}</Text><TouchableOpacity style={[s.input,s.dateInput,{minHeight:54,justifyContent:'center'}]} onPress={()=>{setAnimalSearch('');setAnimalPickerOpen(true);}}><Text style={{color:values[field.key]?C.ink:C.muted,fontWeight:'800'}}>{(()=>{const a=animals.find((x:Animal)=>x.id===values[field.key]);return a?(a.tag_number+' · '+(a.name||a.breed||'Animal')):'Choose an animal';})()}</Text></TouchableOpacity></View>:field.kind==='stockItem'?<View key={field.key} style={{gap:7}}><Text style={s.fieldLabel}>{field.label}</Text><View style={s.animalGrid}>{inventoryItems.map((item:any)=><TouchableOpacity key={item.id} onPress={()=>setValues(v=>({...v,[field.key]:item.id}))} style={[s.animalChoice,values[field.key]===item.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,values[field.key]===item.id&&s.choiceWhite]}>{item.name}</Text><Text style={[s.animalChoiceName,values[field.key]===item.id&&s.choiceWhite]}>{item.quantity_on_hand} {item.unit}</Text></TouchableOpacity>)}</View></View>:field.kind==='customer'?<View key={field.key} style={{gap:7}}><Text style={s.fieldLabel}>{field.label}</Text><View style={s.animalGrid}>{customerRows.map((c:any)=><TouchableOpacity key={c.id} onPress={()=>setValues(v=>({...v,[field.key]:c.id,...(module.key==='sales'&&Number(c.customer_price_per_unit)>0?{unit_price:String(c.customer_price_per_unit)}:{})}))} style={[s.animalChoice,values[field.key]===c.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,values[field.key]===c.id&&s.choiceWhite]}>{c.name}</Text><Text style={[s.animalChoiceName,values[field.key]===c.id&&s.choiceWhite]}>{c.phone||''}{Number(c.credit_limit||0)>0?' · Credit limit KES '+Number(c.credit_limit).toLocaleString('en-KE'):' · No credit limit set'}</Text></TouchableOpacity>)}</View></View>:field.kind==='sale'?<View key={field.key} style={{gap:7}}><Text style={s.fieldLabel}>{field.label}</Text><View style={s.animalGrid}>{saleRows.map((sale:any)=><TouchableOpacity key={sale.id} onPress={()=>setValues(v=>({...v,[field.key]:sale.id}))} style={[s.animalChoice,values[field.key]===sale.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,values[field.key]===sale.id&&s.choiceWhite]}>{sale.sale_number}</Text><Text style={[s.animalChoiceName,values[field.key]===sale.id&&s.choiceWhite]}>KES {Math.max(0,Number(sale.total_amount||0)-Number(sale.amount_paid||0)).toLocaleString('en-KE')} due</Text></TouchableOpacity>)}</View></View>:field.kind==='date'?<DateField key={field.key} label={field.label} value={values[field.key]||''} placeholder="Choose date" onPress={()=>setDateField(field.key)}/>:dropdownOptions(field).length>0?<DateField key={field.key} label={field.label} value={values[field.key]||''} placeholder={field.placeholder||'Choose '+field.label.toLowerCase()} onPress={()=>setSelectField(field)}/>:<Field key={field.key} label={field.label} value={values[field.key]||''} onChangeText={(v:string)=>setValues(old=>({...old,[field.key]:v}))} placeholder={field.placeholder||'Enter '+field.label.toLowerCase()} keyboardType={field.kind==='number'?'decimal-pad':'default'} />)}<PrimaryButton title={busy?(editingId?'Updating…':'Saving…'):(editingId?'Update record':'Save record')} onPress={save} disabled={busy}/>{!!editingId&&<TouchableOpacity style={s.cancel} onPress={cancelEdit}><Text style={s.muted}>Cancel editing</Text></TouchableOpacity>}{!!dateField&&<DateTimePicker value={values[dateField]?new Date(values[dateField]+'T12:00:00'):new Date()} mode="date" display={Platform.OS==='ios'?'compact':'calendar'} onChange={(event:any,date?:Date)=>{if(Platform.OS!=='ios')setDateField(null);if(event.type==='set'&&date&&dateField)setValues(old=>({...old,[dateField]:formatDateInput(date)}));}}/>}</View>
 {!!animalPickerOpen&&<Modal transparent animationType="slide" visible onRequestClose={()=>setAnimalPickerOpen(false)}><View style={s.overlay}><View style={s.selectSheet}><View style={s.selectHandle}/><Text style={s.sheetTitle}>Select animal</Text><TextInput value={animalSearch} onChangeText={setAnimalSearch} placeholder="Search tag, name or breed" placeholderTextColor="#98A49C" style={s.input}/><ScrollView style={{maxHeight:380}}>{animals.filter((a:Animal)=>[a.tag_number,a.name,a.breed].filter(Boolean).join(' ').toLowerCase().includes(animalSearch.toLowerCase())).map((a:Animal)=><TouchableOpacity key={a.id} style={s.selectOption} onPress={()=>{if(module.key==='breeding')setReproductionAnimalFilter(a.id);setValues(v=>({...v,animal_id:a.id}));setAnimalPickerOpen(false);}}><Text style={s.selectOptionText}>{a.tag_number} · {a.name||'Unnamed animal'}</Text><Text style={s.listSub}>{a.breed||a.species||''}</Text></TouchableOpacity>)}</ScrollView><TouchableOpacity style={s.cancel} onPress={()=>setAnimalPickerOpen(false)}><Text style={s.muted}>Close</Text></TouchableOpacity></View></View></Modal>}{!!selectField&&<Modal transparent animationType="slide" visible onRequestClose={()=>setSelectField(null)}><View style={s.overlay}><View style={s.selectSheet}><View style={s.selectHandle}/><Text style={s.sheetTitle}>Choose {selectField.label.toLowerCase()}</Text><ScrollView style={{maxHeight:360}}>{dropdownOptions(selectField).map(option=><TouchableOpacity key={option} style={[s.selectOption,values[selectField.key]===option&&s.selectOptionActive]} onPress={()=>{setField(selectField.key,option);setSelectField(null);}}><Text style={[s.selectOptionText,values[selectField.key]===option&&s.selectOptionTextActive]}>{option.replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase())}</Text><Text style={s.selectCheck}>{values[selectField.key]===option?'✓':''}</Text></TouchableOpacity>)}</ScrollView><TouchableOpacity onPress={()=>setSelectField(null)} style={s.cancel}><Text style={s.muted}>Cancel</Text></TouchableOpacity></View></View></Modal>}
 <Text style={s.sectionTitle}>Records · {visibleRows.length} shown of {rows.length}</Text><View style={s.formCard}><Text style={s.fieldLabel}>SEARCH RECORDS</Text><TextInput value={filterText} onChangeText={setFilterText} placeholder={'Search '+module.title.toLowerCase()+'…'} style={s.input}/><Text style={s.fieldLabel}>DATE FILTER (YYYY-MM-DD)</Text><View style={s.choiceRow}><TextInput value={dateFrom} onChangeText={setDateFrom} placeholder="From date" style={[s.input,{flex:1}]} autoCapitalize="none"/><TextInput value={dateTo} onChangeText={setDateTo} placeholder="To date" style={[s.input,{flex:1}]} autoCapitalize="none"/></View><TouchableOpacity onPress={()=>{setFilterText('');setDateFrom('');setDateTo('');}}><Text style={s.link}>Clear filters</Text></TouchableOpacity></View>{loading?<ActivityIndicator color={C.green}/>:rows.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No records yet. Add the first one above.</Text></View>:<View style={s.tableWrap}><View style={s.tableHead}><Text style={s.tableHeadText}>RECORD</Text><Text style={s.tableHeadText}>DETAILS</Text><Text style={s.tableHeadText}>ACTIONS</Text></View>{visibleRows.map((row:any)=><View key={row.id} style={s.tableRow}><View style={{flex:1.1}}><Text style={s.listTitle}>{module.key==='weights'?((animals.find((a:Animal)=>a.id===row.animal_id)?.tag_number||'Animal')+' · '+Number(row.weight_kg||0).toFixed(1)+' kg'):String(row[module.titleKey]??row.name??'Record')}</Text><Text style={s.listSub}>{String(row.created_at||'').slice(0,10)}</Text></View><View style={{flex:1.5}}><Text style={s.listSub}>{module.subtitleKeys.filter((k:string)=>!(module.key==='weights'&&k==='animal_id')).map((k:string)=>row[k]).filter((v:any)=>v!==null&&v!==undefined&&v!=='').map((v:any)=>String(v)).join(' · ')||'—'}</Text></View><View style={s.tableActions}>{!['payments','stock_movements'].includes(module.key)&&<TouchableOpacity onPress={()=>startEdit(row)} style={s.editAction}><Text style={s.editActionText}>Edit</Text></TouchableOpacity>}{module.key==='notifications'&&!row.read_at&&<TouchableOpacity onPress={async()=>{const {error}=await supabase.from('josdor_notifications').update({read_at:new Date().toISOString()}).eq('id',row.id).eq('farm_id',farmId);if(error)return Alert.alert('Could not update notification',error.message);await load();}} style={s.editAction}><Text style={s.editActionText}>Mark read</Text></TouchableOpacity>}<TouchableOpacity disabled={module.key==='payments'&&row.reconciliation_status==='reversed'} onPress={()=>removeRow(row)} style={s.deleteAction}><Text style={s.deleteActionText}>{module.key==='payments'?(row.reconciliation_status==='reversed'?'Reversed':'Reverse'):module.key==='stock_movements'?'Adjust':module.key==='sales'?'Protected':'×'}</Text></TouchableOpacity></View></View>)}</View>}</ScrollView>;
}

function ReportsWorkspace({farmId,onBack}:any){
 const [report,setReport]=useState<any>({});const [loading,setLoading]=useState(true);const [period,setPeriod]=useState<'today'|'7'|'30'|'90'|'month'|'custom'>('30');const [monthValue,setMonthValue]=useState(farmDate().slice(0,7));const [customStart,setCustomStart]=useState(farmDate());const [customEnd,setCustomEnd]=useState(farmDate());const [lastUpdated,setLastUpdated]=useState('');
 const money=(n:number)=>'KES '+Number(n||0).toLocaleString('en-KE',{maximumFractionDigits:0});
 const load=useCallback(async()=>{
  if(!farmId)return;setLoading(true);
  try{
   const [milk,expenses,sales,herd,health,stock,feed,forecasts,customers]=await Promise.all([
    supabase.from('josdor_milk_records').select('quantity_litres,recorded_on').eq('farm_id',farmId),
    supabase.from('josdor_expenses').select('amount,expense_date').eq('farm_id',farmId),
    supabase.from('josdor_sales').select('id,total_amount,amount_paid,status,sale_date,product_type,customer_id').eq('farm_id',farmId),
    supabase.from('josdor_animals').select('id,status').eq('farm_id',farmId),
    supabase.from('josdor_health_records').select('id,event_date').eq('farm_id',farmId),
    supabase.from('josdor_inventory_items').select('id,quantity_on_hand,reorder_level').eq('farm_id',farmId),
    supabase.from('josdor_feed_records').select('cost,recorded_on').eq('farm_id',farmId),
    supabase.from('josdor_reproduction_forecasts').select('pregnancy_confirmed,next_expected_heat_date,expected_calving_date').eq('farm_id',farmId),
    supabase.from('josdor_customers').select('id,name,credit_limit').eq('farm_id',farmId)
   ]);
   const errors=[milk.error,expenses.error,sales.error,herd.error,health.error,stock.error,feed.error,forecasts.error,customers.error].filter(Boolean);
   if(errors.length)throw new Error(errors.map((e:any)=>e.message).join('\n'));
   const today=farmDate();const validDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(new Date(v+'T12:00:00').getTime());let startDate=period==='today'?today:period==='7'?farmAddDays(today,-6):period==='30'?farmAddDays(today,-29):period==='90'?farmAddDays(today,-89):period==='month'?(monthValue+'-01'):customStart;let endDate=period==='month'?farmAddDays((monthValue+'-01'),new Date(Number(monthValue.slice(0,4)),Number(monthValue.slice(5,7)),0).getDate()-1):period==='custom'?customEnd:today;if(period==='month'&&monthValue===today.slice(0,7)&&endDate>today)endDate=today;if(!validDate(startDate))startDate=today;if(!validDate(endDate)||endDate<startDate)endDate=startDate;const dayCount=Math.min(366,Math.max(1,Math.floor((new Date(endDate+'T12:00:00').getTime()-new Date(startDate+'T12:00:00').getTime())/86400000)+1));const sum=(rows:any[],key:string)=>rows.reduce((n,r)=>n+Number(r[key]||0),0);
   const inRange=(value:any)=>String(value||'').slice(0,10)>=startDate&&String(value||'').slice(0,10)<=endDate;
   const salesRows=(sales.data||[]).filter((r:any)=>inRange(r.sale_date));const expenseRows=(expenses.data||[]).filter((r:any)=>inRange(r.expense_date));const feedRows=(feed.data||[]).filter((r:any)=>inRange(r.recorded_on));
   const revenue=sum(salesRows,'total_amount');const received=sum(salesRows,'amount_paid');const expensesTotal=sum(expenseRows,'amount');const feedTotal=sum(feedRows,'cost');
   const outstanding=salesRows.reduce((n:number,r:any)=>n+Math.max(0,Number(r.total_amount||0)-Number(r.amount_paid||0)),0);
   const daily=Array.from({length:dayCount},(_,i)=>farmAddDays(startDate,i)).map(date=>{
    const daySales=salesRows.filter((r:any)=>String(r.sale_date).slice(0,10)===date);
    const dayExpenses=expenseRows.filter((r:any)=>String(r.expense_date).slice(0,10)===date);
    const dayFeed=feedRows.filter((r:any)=>String(r.recorded_on).slice(0,10)===date);
    const salesValue=sum(daySales,'total_amount');const expenseValue=sum(dayExpenses,'amount');const feedValue=sum(dayFeed,'cost');
    return {date,revenue:salesValue,received:sum(daySales,'amount_paid'),expenses:expenseValue,feed:feedValue,operating:salesValue-expenseValue,afterFeed:salesValue-expenseValue-feedValue};
   }).reverse();
   const aging={current:0,days31to60:0,days61to90:0,over90:0};const customerBalanceMap=new Map<string,any>();
   for(const sale of salesRows){const balance=Math.max(0,Number(sale.total_amount||0)-Number(sale.amount_paid||0));if(balance<=0)continue;const age=Math.max(0,Math.floor((new Date(today+'T12:00:00').getTime()-new Date(String(sale.sale_date).slice(0,10)+'T12:00:00').getTime())/86400000));if(age<=30)aging.current+=balance;else if(age<=60)aging.days31to60+=balance;else if(age<=90)aging.days61to90+=balance;else aging.over90+=balance;if(sale.customer_id){const customer=(customers.data||[]).find((c:any)=>c.id===sale.customer_id);const old=customerBalanceMap.get(sale.customer_id)||{id:sale.customer_id,name:customer?.name||'Customer',balance:0,creditLimit:Number(customer?.credit_limit||0)};old.balance+=balance;customerBalanceMap.set(sale.customer_id,old);}}
   const topBalances=Array.from(customerBalanceMap.values()).sort((a:any,b:any)=>b.balance-a.balance).slice(0,5);
   const milkRows=milk.data||[];const month=today.slice(0,7);const milkMonth=sum(milkRows.filter((r:any)=>String(r.recorded_on).startsWith(month)),'quantity_litres');
   setReport({revenue,received,expensesTotal,feedTotal,outstanding,operating:revenue-expensesTotal,afterFeed:revenue-expensesTotal-feedTotal,salesCount:salesRows.length,daily,aging,topBalances,milkToday:sum(milkRows.filter((r:any)=>r.recorded_on===today),'quantity_litres'),milkMonth,animals:(herd.data||[]).length,active:(herd.data||[]).filter((r:any)=>r.status==='active').length,health:(health.data||[]).length,lowStock:(stock.data||[]).filter((r:any)=>Number(r.quantity_on_hand||0)<=Number(r.reorder_level||0)).length,pregnant:(forecasts.data||[]).filter((r:any)=>r.pregnancy_confirmed).length});
   setLastUpdated(new Date().toLocaleTimeString('en-KE'));
  }catch(error:any){Alert.alert('Reports could not be refreshed',error?.message||'Please try again.');}
  finally{setLoading(false);}
 },[farmId,period,monthValue,customStart,customEnd]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{
  if(!farmId)return;const tables=['josdor_sales','josdor_payments','josdor_expenses','josdor_feed_records'];
  const channel=supabase.channel('josdor-financial-live-'+farmId);
  tables.forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'farm_id=eq.'+farmId},()=>{load().catch(()=>undefined);}));
  channel.subscribe();return()=>{supabase.removeChannel(channel);};
 },[farmId,load]);
 const r=report;const loss=Number(r.operating||0)<0;
 return <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.green}/>}>
  <TouchableOpacity onPress={onBack}><Text style={s.link}>‹ All modules</Text></TouchableOpacity>
  <Text style={s.eyebrow}>FARM PERFORMANCE · LIVE</Text><Text style={s.pageTitle}>Financial reports</Text><Text style={s.muted}>Sales, cash received, operating costs and profit or loss</Text>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,marginVertical:14}}>{([{key:'today',label:'Today'},{key:'7',label:'7 days'},{key:'30',label:'30 days'},{key:'90',label:'90 days'},{key:'month',label:'Choose month'},{key:'custom',label:'Custom dates'}] as const).map(item=><TouchableOpacity key={item.key} onPress={()=>setPeriod(item.key)} style={{paddingVertical:10,paddingHorizontal:14,borderRadius:18,backgroundColor:period===item.key?C.forest:C.white,borderWidth:1,borderColor:period===item.key?C.forest:C.line}}><Text style={{fontWeight:'800',color:period===item.key?C.white:C.forest}}>{item.label}</Text></TouchableOpacity>)}</View>
  {period==='month'&&<View style={s.formCard}><Text style={s.fieldLabel}>SELECT MONTH (YYYY-MM)</Text><TextInput value={monthValue} onChangeText={setMonthValue} placeholder="2026-12" style={s.input}/></View>}
  {period==='custom'&&<View style={s.formCard}><Text style={s.fieldLabel}>FROM DATE (YYYY-MM-DD)</Text><TextInput value={customStart} onChangeText={setCustomStart} placeholder="2026-12-01" style={s.input}/><Text style={s.fieldLabel}>TO DATE (YYYY-MM-DD)</Text><TextInput value={customEnd} onChangeText={setCustomEnd} placeholder="2026-12-08" style={s.input}/><Text style={s.listSub}>Enter dates in YYYY-MM-DD format. The report updates automatically.</Text></View>}
  {loading&&!report.daily?<ActivityIndicator color={C.green}/>:<>
   <View style={[s.formCard,{backgroundColor:loss?'#FFF0EF':'#E9F8F1',borderColor:loss?'#F4C6C2':'#CDEBDD'}]}>
    <Text style={s.statHint}>OPERATING RESULT · {period==='today'?'TODAY':period==='month'?monthValue:period==='custom'?customStart+' TO '+customEnd:period.toUpperCase()+' DAYS'}</Text><Text style={{fontSize:29,fontWeight:'900',color:loss?C.red:C.forest,marginTop:5}}>{money(r.operating)}</Text><Text style={{fontWeight:'800',color:loss?C.red:C.green,marginTop:3}}>{loss?'Operating loss recorded':'Operating surplus recorded'}</Text><Text style={[s.listSub,{marginTop:8}]}>Sales revenue less recorded operating expenses. Feed costs are shown separately below until their treatment in the expense ledger is confirmed.</Text>
   </View>
   <View style={s.statRow}><View style={[s.statCard,{flex:1}]}><Text style={s.statHint}>SALES REVENUE</Text><Text style={[s.statValue,{fontSize:19}]}>{money(r.revenue)}</Text><Text style={s.statLabel}>{r.salesCount||0} sales</Text></View><View style={[s.statCard,{flex:1}]}><Text style={s.statHint}>CASH RECEIVED</Text><Text style={[s.statValue,{fontSize:19}]}>{money(r.received)}</Text><Text style={s.statLabel}>Payments allocated to sales</Text></View></View>
   <View style={s.statRow}><View style={[s.statCard,{flex:1}]}><Text style={s.statHint}>EXPENSES RECORDED</Text><Text style={[s.statValue,{fontSize:19,color:C.red}]}>{money(r.expensesTotal)}</Text></View><View style={[s.statCard,{flex:1}]}><Text style={s.statHint}>FEED COSTS</Text><Text style={[s.statValue,{fontSize:19}]}>{money(r.feedTotal)}</Text><Text style={s.statLabel}>Shown separately</Text></View></View>
   <View style={s.statRow}><View style={[s.statCard,{flex:1}]}><Text style={s.statHint}>CUSTOMER BALANCES</Text><Text style={[s.statValue,{fontSize:19}]}>{money(r.outstanding)}</Text></View><View style={[s.statCard,{flex:1}]}><Text style={s.statHint}>AFTER FEED INDICATOR</Text><Text style={[s.statValue,{fontSize:19,color:Number(r.afterFeed)<0?C.red:C.forest}]}>{money(r.afterFeed)}</Text><Text style={s.statLabel}>Only if feed not already in expenses</Text></View></View>
   <View style={s.formCard}><Text style={s.cardTitle}>Daily sales & profit/loss</Text><Text style={s.listSub}>Daily revenue less recorded expenses. Feed is listed separately to prevent accidental double counting.</Text>{(r.daily||[]).slice().reverse().map((d:any)=><View key={d.date} style={{paddingVertical:11,borderBottomWidth:1,borderBottomColor:C.line}}><View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={s.listTitle}>{new Date(d.date+'T12:00:00').toLocaleDateString('en-KE',{weekday:'short',day:'numeric',month:'short'})}</Text><Text style={{fontWeight:'900',color:d.operating<0?C.red:C.forest}}>{money(d.operating)}</Text></View><Text style={s.listSub}>Sales {money(d.revenue)} · Received {money(d.received)} · Expenses {money(d.expenses)} · Feed {money(d.feed)}</Text></View>)}</View>
   <View style={s.formCard}><Text style={s.cardTitle}>Customer receivables ageing</Text>{[['0–30 days',r.aging?.current],['31–60 days',r.aging?.days31to60],['61–90 days',r.aging?.days61to90],['Over 90 days',r.aging?.over90]].map(([label,value]:any)=><View key={label} style={s.listCard}><Text style={[s.listTitle,{flex:1}]}>{label}</Text><Text style={s.listTitle}>{money(value)}</Text></View>)}{(r.topBalances||[]).length>0&&<><Text style={s.fieldLabel}>LARGEST CUSTOMER BALANCES</Text>{r.topBalances.map((c:any)=><View key={c.id} style={s.listCard}><Text style={[s.listTitle,{flex:1}]}>{c.name}</Text><Text style={s.listTitle}>{money(c.balance)}</Text></View>)}</>}</View>
   <View style={s.formCard}><Text style={s.cardTitle}>Farm operations snapshot</Text>{[['Milk today',Number(r.milkToday||0).toFixed(1)+' L'],['Milk this month',Number(r.milkMonth||0).toFixed(1)+' L'],['Active animals',(r.active||0)+' / '+(r.animals||0)],['Health records',r.health||0],['Low-stock items',r.lowStock||0],['Pregnant animals',r.pregnant||0]].map(([label,value]:any)=><View key={label} style={s.listCard}><Text style={[s.listTitle,{flex:1}]}>{label}</Text><Text style={s.listTitle}>{value}</Text></View>)}</View>
   <Text style={s.listSub}>Updated {lastUpdated||'—'} · Live refresh is enabled for sales, payments, expenses and feed records. This is a management report, not audited financial statements. Complete cost-of-production, stock valuation, depreciation, tax and other liabilities before treating it as a final net profit figure.</Text>
  </>}
 </ScrollView>;
}

function FarmVideoPlayer({uri}:{uri:string}) {
 const player=useVideoPlayer(uri,instance=>{instance.loop=false;});
 return <VideoView player={player} style={{width:'100%',height:220,backgroundColor:'#071A16',borderRadius:14}} allowsFullscreen allowsPictureInPicture nativeControls contentFit="contain" />;
}

function DocumentsWorkspace({farmId,animals,onBack}:any){
 const [docs,setDocs]=useState<any[]>([]);const [videos,setVideos]=useState<any[]>([]);
 const [file,setFile]=useState<any>(null);const [videoFile,setVideoFile]=useState<any>(null);
 const [animalId,setAnimalId]=useState('');const [caption,setCaption]=useState('');const [videoEntityType,setVideoEntityType]=useState('farm');const [videoEntityId,setVideoEntityId]=useState('');const [linkedRows,setLinkedRows]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);const [videoBusy,setVideoBusy]=useState(false);
 const [playingUrl,setPlayingUrl]=useState<string|null>(null);
 const load=useCallback(async()=>{
  const [documentResult,videoResult]=await Promise.all([
   supabase.from('josdor_documents').select('*').eq('farm_id',farmId).order('created_at',{ascending:false}).limit(200),
   supabase.from('josdor_media').select('*').eq('farm_id',farmId).eq('media_type','video').order('created_at',{ascending:false}).limit(200)
  ]);
  if(documentResult.error)Alert.alert('Could not load documents',documentResult.error.message);else setDocs(documentResult.data||[]);
  if(videoResult.error)Alert.alert('Could not load farm videos',videoResult.error.message);else setVideos(videoResult.data||[]);
 },[farmId]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{setVideoEntityId('');if(videoEntityType==='farm'||videoEntityType==='animal'){setLinkedRows([]);return;}const tableMap:any={health:'josdor_health_records',breeding:'josdor_breeding_events',milk:'josdor_milk_records',task:'josdor_tasks'};const table=tableMap[videoEntityType];if(!table)return;let active=true;(async()=>{const {data,error}=await supabase.from(table).select('*').eq('farm_id',farmId).order('created_at',{ascending:false}).limit(200);if(!active)return;if(error){Alert.alert('Could not load linked records',error.message);setLinkedRows([]);}else setLinkedRows(data||[]);})();return()=>{active=false;};},[farmId,videoEntityType]);
 async function chooseFile(){const result=await DocumentPicker.getDocumentAsync({type:['application/pdf','image/jpeg','image/png','image/webp'],copyToCacheDirectory:true,multiple:false});if(!result.canceled&&result.assets?.[0])setFile(result.assets[0]);}
 async function upload(){if(!file)return Alert.alert('Choose a file','Select a PDF or image first.');if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.mimeType||''))return Alert.alert('Unsupported file','Choose a PDF, JPEG, PNG or WebP file.');if((file.size||0)>10*1024*1024)return Alert.alert('File too large','The maximum file size is 10 MB.');setBusy(true);try{const safeName=String(file.name||'farm-file').replace(/[^a-zA-Z0-9._-]/g,'_');const path=farmId+'/'+Date.now()+'-'+safeName;await uploadLocalFileToStorage('josdor-documents',path,file.uri,file.mimeType);const {data:auth}=await supabase.auth.getUser();const {error:rowError}=await supabase.from('josdor_documents').insert({farm_id:farmId,animal_id:animalId||null,related_entity_type:animalId?'animal':'farm',related_entity_id:animalId||null,document_type:file.mimeType==='application/pdf'?'document':'photo',file_name:file.name,storage_path:path,mime_type:file.mimeType,file_size_bytes:file.size||null,uploaded_by:auth.user?.id||null});if(rowError){await supabase.storage.from('josdor-documents').remove([path]);throw rowError;}setFile(null);setAnimalId('');await load();Alert.alert('Upload successful','Your file is stored in private farm storage.');}catch(e:any){Alert.alert('Upload failed',e.message||'Could not upload this file.');}finally{setBusy(false);}}
 async function chooseVideo(source:'camera'|'library'){
  try{
   const permission=source==='camera'?await ImagePicker.requestCameraPermissionsAsync():await ImagePicker.requestMediaLibraryPermissionsAsync();
   if(!permission.granted)return Alert.alert('Permission required',source==='camera'?'Allow camera access to record farm videos.':'Allow media access to select a farm video.');
   const options:any={mediaTypes:['videos'],quality:0.7,videoMaxDuration:180,allowsEditing:false};
   const result=source==='camera'?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
   if(!result.canceled&&result.assets?.[0]){const asset=result.assets[0];if(asset.fileSize&&asset.fileSize>100*1024*1024)return Alert.alert('Video too large','Maximum video size is 100 MB.');setVideoFile(asset);}
  }catch(e:any){Alert.alert('Could not select video',e.message||'Please try again.');}
 }
 async function uploadVideo(){
  if(!videoFile)return Alert.alert('Choose a video','Record a video or select one from your gallery.');if(videoEntityType!=='farm'&&!videoEntityId)return Alert.alert('Choose a record','Select the animal or farm record this video belongs to.');
  const mime=videoFile.mimeType||'video/mp4';
  if(!['video/mp4','video/quicktime','video/webm','video/3gpp'].includes(mime))return Alert.alert('Unsupported video','Choose MP4, MOV, WebM or 3GP video.');
  if(videoFile.fileSize&&videoFile.fileSize>100*1024*1024)return Alert.alert('Video too large','Maximum video size is 100 MB.');
  setVideoBusy(true);let storagePath:string|undefined;
  try{
   const videoSize=Number(videoFile.fileSize||0);if(videoSize>100*1024*1024)throw new Error('Video exceeds the 100 MB upload limit.');
   const safeName=String(videoFile.fileName||('farm-video-'+Date.now()+'.mp4')).replace(/[^a-zA-Z0-9._-]/g,'_');
   storagePath=farmId+'/'+Date.now()+'-'+safeName;
   await uploadLocalFileToStorage('josdor-videos',storagePath,videoFile.uri,mime);
   const {data:auth}=await supabase.auth.getUser();
   const {error:rowError}=await supabase.from('josdor_media').insert({farm_id:farmId,animal_id:videoEntityType==='animal'?(videoEntityId||null):null,related_entity_type:videoEntityType,related_entity_id:videoEntityId||null,media_type:'video',file_name:safeName,storage_path:storagePath,mime_type:mime,file_size_bytes:videoSize||null,duration_seconds:videoFile.duration?videoFile.duration/1000:null,caption:caption.trim()||null,uploaded_by:auth.user?.id||null});
   if(rowError)throw rowError;
   setVideoFile(null);setCaption('');setVideoEntityType('farm');setVideoEntityId('');setAnimalId('');await load();Alert.alert('Video uploaded','The video is now saved in this farm’s private media records.');
  }catch(e:any){if(storagePath)await supabase.storage.from('josdor-videos').remove([storagePath]);Alert.alert('Video upload failed',e.message||'Check your connection and try again.');}
  finally{setVideoBusy(false);}
 }
 async function playVideo(video:any){
  try{const {data,error}=await supabase.storage.from('josdor-videos').createSignedUrl(video.storage_path,3600);if(error)throw error;if(!data?.signedUrl)throw new Error('A secure playback link could not be created.');setPlayingUrl(data.signedUrl);}
  catch(e:any){Alert.alert('Playback unavailable',e.message||'Could not open this video.');}
 }
 async function deleteVideo(video:any){
  Alert.alert('Delete video?','This removes the video from this farm’s media records.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:async()=>{try{const {error:storageError}=await supabase.storage.from('josdor-videos').remove([video.storage_path]);if(storageError)throw storageError;const {error}=await supabase.from('josdor_media').delete().eq('id',video.id).eq('farm_id',farmId);if(error)throw error;await load();Alert.alert('Video deleted','The video was removed successfully.');}catch(e:any){Alert.alert('Delete failed',e.message||'Could not delete the video.');}}}]);
 }
 async function openDocument(doc:any){const {data,error}=await supabase.storage.from('josdor-documents').createSignedUrl(doc.storage_path,300);if(error)return Alert.alert('Could not open file',error.message);if(data?.signedUrl){const result=await Linking.openURL(data.signedUrl).catch((e:any)=>({error:e}));if((result as any)?.error)Alert.alert('Could not open file',(result as any).error.message||'No compatible app found.');}}
 const chooseAnimal=()=> <View style={s.animalGrid}><TouchableOpacity onPress={()=>setAnimalId('')} style={[s.animalChoice,!animalId&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,!animalId&&s.choiceWhite]}>Farm-wide</Text></TouchableOpacity>{animals.map((a:Animal)=><TouchableOpacity key={a.id} onPress={()=>setAnimalId(a.id)} style={[s.animalChoice,animalId===a.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,animalId===a.id&&s.choiceWhite]}>{a.tag_number}</Text></TouchableOpacity>)}</View>;
 return <ScrollView contentContainerStyle={s.page}>
  <TouchableOpacity onPress={onBack}><Text style={s.link}>‹ All modules</Text></TouchableOpacity><Text style={s.eyebrow}>FARM RECORDS & MEDIA</Text><Text style={s.pageTitle}>Documents, photos & videos</Text><Text style={s.muted}>Keep farm evidence private and linked to the farm or an individual animal.</Text>
  <View style={s.formCard}><Text style={s.cardTitle}>Upload a document or photo</Text><Text style={s.fieldLabel}>LINK TO AN ANIMAL (OPTIONAL)</Text>{chooseAnimal()}<TouchableOpacity style={s.syncCard} onPress={chooseFile}><View style={{flex:1}}><Text style={s.secureTitle}>{file?file.name:'Choose PDF or image'}</Text><Text style={s.listSub}>{file?((file.size||0)/1024).toFixed(0)+' KB · '+(file.mimeType||'file'):'PDF, JPEG, PNG or WebP · Max 10 MB'}</Text></View><Text style={s.syncText}>Browse</Text></TouchableOpacity><PrimaryButton title={busy?'Uploading…':'Upload document / photo'} onPress={upload} disabled={busy||!file}/></View>
  <View style={s.formCard}><Text style={s.cardTitle}>Record or upload a farm video</Text><Text style={s.muted}>Attach evidence of animal health, treatment, milking, breeding, tasks or equipment inspections.</Text><Text style={s.fieldLabel}>ATTACH VIDEO TO</Text><View style={s.choiceRow}>{([{key:'farm',label:'Farm'},{key:'animal',label:'Animal'},{key:'health',label:'Health'},{key:'breeding',label:'Breeding'},{key:'milk',label:'Milk'},{key:'task',label:'Task'}] as const).map(x=><Choice key={x.key} label={x.label} active={videoEntityType===x.key} onPress={()=>setVideoEntityType(x.key)}/>)}</View>{videoEntityType==='animal'?<View style={s.animalGrid}>{animals.map((a:Animal)=><TouchableOpacity key={a.id} onPress={()=>setVideoEntityId(a.id)} style={[s.animalChoice,videoEntityId===a.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,videoEntityId===a.id&&s.choiceWhite]}>{a.tag_number}</Text><Text style={[s.animalChoiceName,videoEntityId===a.id&&s.choiceWhite]}>{a.name||'Animal'}</Text></TouchableOpacity>)}</View>:videoEntityType!=='farm'?<View style={s.animalGrid}>{linkedRows.map((row:any)=>{const label=videoEntityType==='health'?(row.diagnosis||row.event_type||'Health record'):videoEntityType==='breeding'?(row.event_type||'Breeding event'):videoEntityType==='milk'?((row.recorded_on||'')+' · '+Number(row.quantity_litres||0)+' L'):(row.title||'Farm task');return <TouchableOpacity key={row.id} onPress={()=>setVideoEntityId(row.id)} style={[s.animalChoice,videoEntityId===row.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,videoEntityId===row.id&&s.choiceWhite]}>{label}</Text><Text style={[s.animalChoiceName,videoEntityId===row.id&&s.choiceWhite]}>{String(row.event_date||row.recorded_on||row.created_at||'').slice(0,10)}</Text></TouchableOpacity>;})}</View>:<Text style={s.listSub}>This video will be attached to the farm record.</Text>}<Field label="VIDEO CAPTION (OPTIONAL)" value={caption} onChangeText={setCaption} placeholder="Describe what this video shows"/><View style={s.choiceRow}><TouchableOpacity style={[s.syncButton,{flex:1,alignItems:'center'}]} onPress={()=>chooseVideo('camera')}><Text style={s.syncText}>Record video</Text></TouchableOpacity><TouchableOpacity style={[s.syncButton,{flex:1,alignItems:'center'}]} onPress={()=>chooseVideo('library')}><Text style={s.syncText}>Choose video</Text></TouchableOpacity></View>{!!videoFile&&<View style={s.syncCard}><View style={{flex:1}}><Text style={s.secureTitle}>{videoFile.fileName||'Selected video'}</Text><Text style={s.listSub}>{videoFile.fileSize?((videoFile.fileSize/1024/1024).toFixed(1)+' MB · '):''}{videoFile.duration?Math.round(videoFile.duration/1000)+' sec':''}</Text></View><TouchableOpacity onPress={()=>setVideoFile(null)}><Text style={s.deleteActionText}>Remove</Text></TouchableOpacity></View>}<PrimaryButton title={videoBusy?'Uploading video…':'Upload video to farm'} onPress={uploadVideo} disabled={videoBusy||!videoFile}/><Text style={s.listSub}>Private storage · MP4, MOV, WebM or 3GP · Maximum 100 MB and 3 minutes</Text></View>
  <Text style={s.sectionTitle}>Farm video register · {videos.length}</Text>{videos.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No videos uploaded yet. Record or choose a video above.</Text></View>:<View style={s.tableWrap}><View style={s.tableHead}><Text style={[s.tableHeadText,{flex:1.5}]}>VIDEO</Text><Text style={[s.tableHeadText,{flex:1}]}>LINK / DATE</Text><Text style={[s.tableHeadText,{flex:1}]}>ACTIONS</Text></View>{videos.map((video:any)=><View key={video.id} style={s.tableRow}><View style={{flex:1.5}}><Text style={s.listTitle}>{video.caption||video.file_name}</Text><Text style={s.listSub}>{(Number(video.file_size_bytes||0)/1024/1024).toFixed(1)} MB</Text></View><View style={{flex:1}}><Text style={s.listSub}>{video.animal_id?(animals.find((a:Animal)=>a.id===video.animal_id)?.tag_number||'Animal'):'Farm-wide'}</Text><Text style={s.listSub}>{new Date(video.created_at).toLocaleDateString('en-KE')}</Text></View><View style={{flex:1,alignItems:'flex-end',gap:6}}><TouchableOpacity style={s.syncButton} onPress={()=>playVideo(video)}><Text style={s.syncText}>Play</Text></TouchableOpacity><TouchableOpacity style={s.deleteAction} onPress={()=>deleteVideo(video)}><Text style={s.deleteActionText}>Delete</Text></TouchableOpacity></View></View>)}</View>}
  {!!playingUrl&&<Modal visible animationType="slide" onRequestClose={()=>setPlayingUrl(null)}><SafeAreaView style={{flex:1,backgroundColor:'#071A16',justifyContent:'center',padding:16}}><TouchableOpacity onPress={()=>setPlayingUrl(null)} style={{alignSelf:'flex-end',padding:12}}><Text style={{color:'#FFFFFF',fontWeight:'900'}}>Close ✕</Text></TouchableOpacity><FarmVideoPlayer uri={playingUrl}/><Text style={{color:'#FFFFFF',marginTop:12,textAlign:'center'}}>JOSDOR Farm video playback</Text></SafeAreaView></Modal>}
  <Text style={s.sectionTitle}>Farm document & photo register · {docs.length}</Text>{docs.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No documents uploaded yet.</Text></View>:<View style={s.tableWrap}><View style={s.tableHead}><Text style={[s.tableHeadText,{flex:1.5}]}>FILE</Text><Text style={[s.tableHeadText,{flex:1}]}>TYPE / DATE</Text><Text style={[s.tableHeadText,{flex:0.6}]}>OPEN</Text></View>{docs.map((doc:any)=><TouchableOpacity key={doc.id} style={s.tableRow} onPress={()=>openDocument(doc)}><View style={{flex:1.5}}><Text style={s.listTitle}>{doc.file_name}</Text><Text style={s.listSub}>{doc.animal_id?(animals.find((a:Animal)=>a.id===doc.animal_id)?.tag_number||'Animal'):'Farm-wide'}</Text></View><View style={{flex:1}}><Text style={s.listSub}>{doc.document_type}</Text><Text style={s.listSub}>{new Date(doc.created_at).toLocaleDateString('en-KE')}</Text></View><Text style={[s.link,{flex:0.6,textAlign:'right'}]}>Open ›</Text></TouchableOpacity>)}</View>}
 </ScrollView>;
}


function AuditWorkspace({farmId,onBack}:any){
 const [rows,setRows]=useState<any[]>([]);const [loading,setLoading]=useState(true);
 useEffect(()=>{(async()=>{const {data,error}=await supabase.from('josdor_audit_logs').select('*').eq('farm_id',farmId).order('created_at',{ascending:false}).limit(100);setLoading(false);if(error){Alert.alert('Could not load audit history',error.message);return;}setRows(data||[]);})();},[farmId]);
 return <ScrollView contentContainerStyle={s.page}><TouchableOpacity onPress={onBack}><Text style={s.link}>‹ All modules</Text></TouchableOpacity><Text style={s.eyebrow}>ACCOUNTABILITY</Text><Text style={s.pageTitle}>Audit trail</Text><Text style={s.muted}>Recent changes across farm records</Text>{loading?<ActivityIndicator color={C.green}/>:rows.length===0?<View style={s.emptyCard}><Text style={s.mutedCenter}>No audit events recorded yet.</Text></View>:rows.map((row:any)=><View key={row.id} style={s.listCard}><View style={s.moduleIcon}><Text style={{fontSize:18}}>{row.action==='delete'?'⌫':row.action==='insert'?'＋':'✎'}</Text></View><View style={{flex:1}}><Text style={s.listTitle}>{String(row.action||'change').toUpperCase()} · {row.entity_type}</Text><Text style={s.listSub}>{new Date(row.created_at).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})} · {row.actor_user_id||'System'}</Text></View></View>)}</ScrollView>;
}


function AccountVendorWorkspace({ farmId, onBack }: any) {
 const [profile,setProfile]=useState<any>(null); const [farms,setFarms]=useState<any[]>([]); const [vendors,setVendors]=useState<any[]>([]);
 const [loading,setLoading]=useState(true); const [loadError,setLoadError]=useState(''); const [vendorLoadError,setVendorLoadError]=useState('');
 const [section,setSection]=useState<'accounts'|'vendors'>('accounts'); const [accountType,setAccountType]=useState('user');
 const [fullName,setFullName]=useState(''); const [email,setEmail]=useState(''); const [phone,setPhone]=useState('');
 const [initialPassword,setInitialPassword]=useState('');
 const [farm,setFarm]=useState(farmId||''); const [farmRole,setFarmRole]=useState('worker');
 const [vendorNumber,setVendorNumber]=useState(''); const [businessName,setBusinessName]=useState('');
 const [price,setPrice]=useState(''); const [route,setRoute]=useState(''); const [busy,setBusy]=useState(false);
 const [collectionVendor,setCollectionVendor]=useState(''); const [litres,setLitres]=useState(''); const [accepted,setAccepted]=useState(''); const [quality,setQuality]=useState(''); const [rejection,setRejection]=useState(''); const [collections,setCollections]=useState<any[]>([]); const [settlements,setSettlements]=useState<any[]>([]); const [settlementVendor,setSettlementVendor]=useState(''); const [settlementAmount,setSettlementAmount]=useState(''); const [settlementMethod,setSettlementMethod]=useState('mpesa'); const [settlementReference,setSettlementReference]=useState('');
 const invoke=async(payload:any)=>{const {data,error}=await supabase.functions.invoke('josdor-account-admin',{body:payload});if(error)throw error;if(data?.error)throw new Error(data.error);return data;};
 const load=useCallback(async()=>{
  setLoading(true);setLoadError('');setVendorLoadError('');
  let context:any=null;
  try{
   context=await invoke({action:'get_access_context'});
   if(!context?.profile)throw new Error('Your JOSDOR account permissions could not be confirmed. Please retry.');
   setProfile(context.profile);setFarms(context.farms||[]);
  }catch(error:any){
   setProfile(null);setLoadError(error?.message||'Could not load account permissions. Check your connection and retry.');
  }finally{setLoading(false);}
  if(!context?.profile)return;
  try{
   const [v,c,sx]=await Promise.all([
    farmId?supabase.from('josdor_vendors').select('id,vendor_number,business_name,contact_name,phone,email,price_per_litre,status').eq('farm_id',farmId).order('created_at',{ascending:false}):supabase.from('josdor_vendors').select('id,farm_id,vendor_number,business_name,contact_name,phone,email,price_per_litre,status').order('created_at',{ascending:false}).limit(100),
    farmId?supabase.from('josdor_vendor_collections').select('*').eq('farm_id',farmId).order('collection_date',{ascending:false}).limit(500):Promise.resolve({data:[],error:null}),
    farmId?supabase.from('josdor_vendor_settlements').select('*').eq('farm_id',farmId).order('paid_at',{ascending:false}).limit(500):Promise.resolve({data:[],error:null})
   ]);
   const failed=[v,c,sx].find((result:any)=>result.error);
   if(failed?.error)throw failed.error;
   setVendors(v.data||[]);setCollections(c.data||[]);setSettlements(sx.data||[]);
  }catch(error:any){
   setVendorLoadError(error?.message||'Farm vendor records could not be loaded. Retry to refresh them.');
  }
 },[farmId]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{setFarm(farmId||'');},[farmId]);
 const isSuper=profile?.account_type==='super_admin'; const isEmployee=profile?.account_type==='employee';
 const isFarmManager=profile?.can_manage_farm===true;
 const choices=isSuper?['employee','user','vendor']:isEmployee?['user']:isFarmManager?['user','vendor']:[];
 useEffect(()=>{if(!choices.includes(accountType)&&choices.length)setAccountType(choices[0]);},[profile?.account_type,farmId]);
 async function sendInvite(){
  if(fullName.trim().length<2||!email.includes('@'))return Alert.alert('Check details','Enter a full name and valid email address.');
  if(initialPassword.length<8)return Alert.alert('Password too short','Set an initial password with at least 8 characters.');
  if((accountType==='user'||accountType==='vendor')&&!farm)return Alert.alert('Farm required','Select the farm this account belongs to.');
  if(accountType==='vendor'&&!vendorNumber.trim())return Alert.alert('Vendor number required','Enter a unique vendor number.');
  setBusy(true);
  try{const result=await invoke({action:'invite',account_type:accountType,email:email.trim(),full_name:fullName.trim(),phone:phone.trim(),initial_password:initialPassword,farm_id:farm||null,farm_role:farmRole,vendor_number:vendorNumber.trim(),business_name:businessName.trim(),price_per_litre:Number(price||0),collection_route:route.trim()});
   Alert.alert('Account created',result.message||'The user can now sign in with the email and initial password you set.');setFullName('');setEmail('');setPhone('');setInitialPassword('');setVendorNumber('');setBusinessName('');setPrice('');setRoute('');await load();
  }catch(e:any){Alert.alert('Could not create account',e.message||'The invitation could not be sent.');}finally{setBusy(false);}
 }
 async function recordSettlement(){const vendor=vendors.find(v=>v.id===settlementVendor);const due=vendor?collections.filter(c=>c.vendor_id===vendor.id).reduce((n,c)=>n+Number(c.gross_amount||0),0)-settlements.filter(x=>x.vendor_id===vendor.id).reduce((n,x)=>n+Number(x.amount||0),0):0;const amount=Number(settlementAmount);if(!vendor||!Number.isFinite(amount)||amount<=0||amount>due+0.001)return Alert.alert('Check payment','Choose a vendor and enter an amount up to the outstanding balance.');setBusy(true);const {error}=await supabase.rpc('josdor_record_vendor_settlement',{p_vendor_id:vendor.id,p_amount:amount,p_method:settlementMethod,p_reference:settlementReference.trim()||null});setBusy(false);if(error)return Alert.alert('Payment not recorded',error.message);setSettlementAmount('');setSettlementReference('');Alert.alert('Payment received','Vendor payment has been allocated to outstanding milk sales.');await load();}
 async function recordCollection(){
  if(!collectionVendor||Number(litres)<=0||Number(accepted)<0||Number(accepted)>Number(litres))return Alert.alert('Check collection','Choose a vendor and enter valid collected and accepted litres.');
  setBusy(true);const {error}=await supabase.rpc('josdor_record_vendor_collection_sale',{p_vendor_id:collectionVendor,p_quantity_litres:Number(litres),p_accepted_litres:Number(accepted),p_quality_grade:quality||null,p_rejection_reason:rejection||null});
  setBusy(false);if(error)return Alert.alert('Collection failed',error.message);setLitres('');setAccepted('');setQuality('');setRejection('');Alert.alert('Collection recorded','Milk collection has been saved.');await load();
 }
 return <ScrollView contentContainerStyle={s.page}>
  <TouchableOpacity onPress={onBack}><Text style={s.link}>‹ All modules</Text></TouchableOpacity>
  <Text style={s.eyebrow}>JOSDOR ACCESS CONTROL</Text><Text style={s.pageTitle}>People & vendors</Text>
  <Text style={s.muted}>{loading?'Checking account permissions…':loadError?'Account permissions could not be loaded':profile?.account_type?('Signed in as '+profile.account_type.replace('_',' ')):'Account profile unavailable'}</Text>
  <View style={s.choiceRow}><Choice label="Accounts" active={section==='accounts'} onPress={()=>setSection('accounts')}/><Choice label="Milk vendors" active={section==='vendors'} onPress={()=>setSection('vendors')}/></View>
  {section==='accounts'?<>
   <View style={s.formCard}><Text style={s.cardTitle}>Create a user account</Text>
    {loading?<ActivityIndicator color={C.green}/>:loadError?<View style={{gap:10}}><Text style={s.muted}>{loadError}</Text><PrimaryButton title="Retry loading permissions" onPress={load}/></View>:!profile?<View style={{gap:10}}><Text style={s.muted}>Your JOSDOR account profile is unavailable. Contact the platform administrator.</Text><PrimaryButton title="Retry" onPress={load}/></View>:choices.length===0?<Text style={s.muted}>Your account does not have permission to create other accounts.</Text>:<>
     <Text style={s.fieldLabel}>ACCOUNT TYPE</Text><View style={s.animalGrid}>{choices.map(x=><TouchableOpacity key={x} onPress={()=>setAccountType(x)} style={[s.animalChoice,accountType===x&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,accountType===x&&s.choiceWhite]}>{x.toUpperCase()}</Text></TouchableOpacity>)}</View>
     <Field label="FULL NAME" value={fullName} onChangeText={setFullName} placeholder="Full name"/>
     <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none"/>
     <Field label="PHONE NUMBER" value={phone} onChangeText={setPhone} placeholder="+254…"/>
     <Field label="INITIAL SIGN-IN PASSWORD" value={initialPassword} onChangeText={setInitialPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none" autoCorrect={false}/>
     <Text style={s.muted}>You set the first password here. Share it securely with the user; they should change it after signing in.</Text>
     {(accountType==='user'||accountType==='vendor')&&<><Text style={s.fieldLabel}>FARM</Text><View style={s.animalGrid}>{farms.map(x=><TouchableOpacity key={x.id} onPress={()=>setFarm(x.id)} style={[s.animalChoice,farm===x.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,farm===x.id&&s.choiceWhite]}>{x.name}</Text></TouchableOpacity>)}</View></>}
     {accountType==='user'&&<><Text style={s.fieldLabel}>FARM PERMISSION</Text><View style={s.animalGrid}>{['admin','manager','vet','worker','accountant','read_only'].map(x=><TouchableOpacity key={x} onPress={()=>setFarmRole(x)} style={[s.animalChoice,farmRole===x&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,farmRole===x&&s.choiceWhite]}>{x}</Text></TouchableOpacity>)}</View></>}
     {accountType==='vendor'&&<><Field label="VENDOR NUMBER" value={vendorNumber} onChangeText={setVendorNumber} placeholder="e.g. VND-001"/><Field label="BUSINESS NAME (OPTIONAL)" value={businessName} onChangeText={setBusinessName} placeholder="Business name"/><Field label="PRICE PER LITRE (KES)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0"/><Field label="COLLECTION ROUTE" value={route} onChangeText={setRoute} placeholder="Route / collection area"/></>}
     <PrimaryButton title={busy?'Sending invitation…':'Create account'} onPress={sendInvite} disabled={busy}/>
    </>}
   </View>
  </>:<>
   <View style={s.formCard}><Text style={s.cardTitle}>Record milk collection</Text>
    {vendors.length===0?<Text style={s.muted}>No vendors are registered for this farm yet.</Text>:<View style={s.animalGrid}>{vendors.map(v=><TouchableOpacity key={v.id} onPress={()=>setCollectionVendor(v.id)} style={[s.animalChoice,collectionVendor===v.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,collectionVendor===v.id&&s.choiceWhite]}>{v.vendor_number} · {v.contact_name}</Text><Text style={[s.animalChoiceName,collectionVendor===v.id&&s.choiceWhite]}>KES {v.price_per_litre}/L</Text></TouchableOpacity>)}</View>}
    <Field label="COLLECTED LITRES" value={litres} onChangeText={setLitres} keyboardType="decimal-pad" placeholder="Total litres"/>
    <Field label="ACCEPTED LITRES" value={accepted} onChangeText={setAccepted} keyboardType="decimal-pad" placeholder="Accepted litres"/>
    <Field label="QUALITY GRADE" value={quality} onChangeText={setQuality} placeholder="A / B / C"/>
    <Field label="REJECTION REASON (OPTIONAL)" value={rejection} onChangeText={setRejection} placeholder="Reason for rejected milk"/>
    <Text style={s.listSub}>Amount due for this collection: KES {(Number(accepted||0)*Number(vendors.find(v=>v.id===collectionVendor)?.price_per_litre||0)).toLocaleString('en-KE')} based on accepted litres and the agreed vendor rate.</Text><PrimaryButton title={busy?'Saving…':'Record collection & create sale'} onPress={recordCollection} disabled={busy||!collectionVendor}/>
   </View>
   <View style={s.formCard}><Text style={s.cardTitle}>Record payment received</Text><Text style={s.listSub}>Payments are allocated against this vendor’s oldest unpaid collection invoices and update the sales payment ledger.</Text><Text style={s.fieldLabel}>VENDOR</Text><View style={s.animalGrid}>{vendors.map(v=>{const due=collections.filter(c=>c.vendor_id===v.id).reduce((n,c)=>n+Number(c.gross_amount||0),0)-settlements.filter(x=>x.vendor_id===v.id).reduce((n,x)=>n+Number(x.amount||0),0);return <TouchableOpacity key={v.id} onPress={()=>setSettlementVendor(v.id)} style={[s.animalChoice,settlementVendor===v.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,settlementVendor===v.id&&s.choiceWhite]}>{v.vendor_number} · {v.contact_name}</Text><Text style={[s.animalChoiceName,settlementVendor===v.id&&s.choiceWhite]}>KES {Math.max(0,due).toLocaleString('en-KE')} due</Text></TouchableOpacity>;})}</View><Field label="AMOUNT RECEIVED (KES)" value={settlementAmount} onChangeText={setSettlementAmount} keyboardType="decimal-pad" placeholder="Amount paid"/><Text style={s.fieldLabel}>PAYMENT METHOD</Text><View style={s.choiceRow}>{['mpesa','cash','bank','other'].map(x=><Choice key={x} label={x.toUpperCase()} active={settlementMethod===x} onPress={()=>setSettlementMethod(x)}/>)}</View><Field label="PAYMENT REFERENCE" value={settlementReference} onChangeText={setSettlementReference} placeholder="M-PESA / bank reference"/><PrimaryButton title={busy?'Recording…':'Record payment received'} onPress={recordSettlement} disabled={busy||!settlementVendor}/></View>
   <Text style={s.sectionTitle}>Vendor accounts · {vendors.length}</Text>
   {vendors.map(v=>{const vc=collections.filter(c=>c.vendor_id===v.id);const vs=settlements.filter(x=>x.vendor_id===v.id);const billed=vc.reduce((n,c)=>n+Number(c.gross_amount||0),0);const paid=vs.reduce((n,x)=>n+Number(x.amount||0),0);return <View key={v.id} style={s.listCard}><View style={{flex:1}}><Text style={s.listTitle}>{v.vendor_number} · {v.contact_name}</Text><Text style={s.listSub}>{v.business_name||'Individual vendor'} · {v.phone} · KES {v.price_per_litre}/L · {v.status}</Text><Text style={s.listSub}>Milk supplied: {vc.reduce((n,c)=>n+Number(c.accepted_litres||0),0).toLocaleString('en-KE')} L · Billed: KES {billed.toLocaleString('en-KE')}</Text><Text style={s.listSub}>Paid: KES {paid.toLocaleString('en-KE')} · Outstanding: KES {Math.max(0,billed-paid).toLocaleString('en-KE')}</Text>{vc.slice(0,5).map(c=><Text key={c.id} style={s.listSub}>{c.collection_date} · {c.accepted_litres} L × KES {c.price_per_litre}/L = KES {Number(c.gross_amount||0).toLocaleString('en-KE')}</Text>)}</View></View>;})}
  </>}
 </ScrollView>;
}


function FarmSettingsWorkspace({farmId,onBack}:any) {
 const [selling,setSelling]=useState(''); const [purchase,setPurchase]=useState(''); const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(true);
 useEffect(()=>{(async()=>{if(!farmId){setLoading(false);return;}const {data,error}=await supabase.from('josdor_farm_settings').select('milk_selling_price_per_litre,milk_purchase_price_per_litre').eq('farm_id',farmId).maybeSingle();if(error){Alert.alert('Settings unavailable',error.message);setLoading(false);return;}setSelling(String(data?.milk_selling_price_per_litre??''));setPurchase(String(data?.milk_purchase_price_per_litre??''));setLoading(false);})();},[farmId]);
 async function save(){const sPrice=Number(selling),pPrice=Number(purchase);if(!Number.isFinite(sPrice)||sPrice<0||!Number.isFinite(pPrice)||pPrice<0)return Alert.alert('Check prices','Enter valid non-negative prices in KES.');setBusy(true);const {data:auth}=await supabase.auth.getUser();const settingsPayload={farm_id:farmId,milk_selling_price_per_litre:sPrice,milk_purchase_price_per_litre:pPrice,updated_by:auth.user?.id||null,updated_at:new Date().toISOString()};const network=await NetInfo.fetch();if(!network.isConnected||network.isInternetReachable===false){await queueOperation('josdor_farm_settings',settingsPayload,'upsert');setBusy(false);Alert.alert('Settings saved offline','Your farm prices are stored on this device and will sync when internet returns.');return;}const {error}=await supabase.from('josdor_farm_settings').upsert(settingsPayload,{onConflict:'farm_id'});setBusy(false);if(error)return Alert.alert('Could not save settings',error.message);Alert.alert('Settings saved','Your default milk prices have been updated.');}
 return <ScrollView contentContainerStyle={s.page}><TouchableOpacity onPress={onBack}><Text style={s.link}>‹ All modules</Text></TouchableOpacity><Text style={s.eyebrow}>FARM CONFIGURATION</Text><Text style={s.pageTitle}>Farm settings</Text><Text style={s.muted}>Set default prices used when preparing milk sales and vendor collections.</Text>{loading?<ActivityIndicator color={C.green}/>:<View style={s.formCard}><Text style={s.cardTitle}>Milk pricing · Kenya Shillings</Text><Field label="DEFAULT MILK SELLING PRICE (KES / LITRE)" value={selling} onChangeText={setSelling} keyboardType="decimal-pad" placeholder="e.g. 65"/><Field label="DEFAULT MILK PURCHASE PRICE (KES / LITRE)" value={purchase} onChangeText={setPurchase} keyboardType="decimal-pad" placeholder="e.g. 50"/><PrimaryButton title={busy?'Saving settings…':'Save settings'} onPress={save} disabled={busy}/></View>}<View style={s.secureNote}><Text style={{fontSize:20,color:C.green}}>i</Text><View style={{flex:1}}><Text style={s.secureTitle}>Pricing guidance</Text><Text style={s.secureCopy}>These are defaults only. Each invoice can use its own negotiated unit price, and vendor collection rates remain separately configurable.</Text></View></View></ScrollView>;
}

function MoreScreen({ email, farmId, animals, isSuperAdmin, onSignOut }: any) {
 const [selected,setSelected]=useState<ModuleDef|null>(null); const [showReports,setShowReports]=useState(false); const [showDocuments,setShowDocuments]=useState(false); const [showAudit,setShowAudit]=useState(false); const [showPeople,setShowPeople]=useState(false); const [showSettings,setShowSettings]=useState(false); const [adminFarms,setAdminFarms]=useState<any[]>([]); const [adminFarmId,setAdminFarmId]=useState<string>(farmId||'');
 useEffect(()=>{if(isSuperAdmin){supabase.from('josdor_farms').select('id,name').order('name').then(({data,error})=>{if(error)Alert.alert('Farm list unavailable',error.message);else{setAdminFarms(data||[]);if(!adminFarmId&&data?.length)setAdminFarmId(data[0].id);}});}},[isSuperAdmin]);
 const activeFarmId=isSuperAdmin?adminFarmId:farmId;
 if(showSettings)return <FarmSettingsWorkspace farmId={activeFarmId} onBack={()=>setShowSettings(false)}/>; if(showPeople)return <AccountVendorWorkspace farmId={activeFarmId} onBack={()=>setShowPeople(false)}/>; if(showAudit)return <AuditWorkspace farmId={activeFarmId} onBack={()=>setShowAudit(false)}/>; if(showDocuments)return <DocumentsWorkspace farmId={activeFarmId} animals={animals} onBack={()=>setShowDocuments(false)}/>; if(showReports)return <ReportsWorkspace farmId={activeFarmId} onBack={()=>setShowReports(false)}/>; if(selected)return <ModuleWorkspace farmId={activeFarmId} animals={animals} module={selected} onBack={()=>setSelected(null)}/>;
 const open=(m:ModuleDef)=>{if(!activeFarmId)return Alert.alert('Select a farm','Choose a farm workspace before opening farm records.');setSelected(m);};
 return <ScrollView contentContainerStyle={s.page}><Text style={s.eyebrow}>{isSuperAdmin?'SYSTEM ADMINISTRATION':'JOSDOR WORKSPACE'}</Text><Text style={s.pageTitle}>{isSuperAdmin?'Super Admin':'Farm modules'}</Text><Text style={s.muted}>{email}</Text>
 {!farmId&&!isSuperAdmin&&<View style={s.emptyCard}><Text style={s.mutedCenter}>Create your farm from Overview to start using the modules.</Text></View>}{isSuperAdmin&&<View style={s.formCard}><Text style={s.cardTitle}>Manage a farm workspace</Text><Text style={s.muted}>Choose any registered farm to inspect and manage its operational records with super administrator access.</Text>{adminFarms.length===0?<Text style={s.muted}>No farm workspaces found.</Text>:<View style={s.animalGrid}>{adminFarms.map(f=><TouchableOpacity key={f.id} onPress={()=>setAdminFarmId(f.id)} style={[s.animalChoice,activeFarmId===f.id&&s.animalChoiceActive]}><Text style={[s.animalChoiceTag,activeFarmId===f.id&&s.choiceWhite]}>{f.name}</Text></TouchableOpacity>)}</View>}</View>}
 <View style={s.moduleGrid}>{MODULES.map((m,i)=><TouchableOpacity key={m.key} style={[s.dashboardModule,{backgroundColor:['#E7F8EE','#E7F0FF','#FFF0DF','#FFE9E6','#F0E9FF','#E8E9FF','#FFF4D9','#FCE8F2','#E2F0F5'][i%9]}]} onPress={()=>open(m)}><Text style={s.dashboardModuleIcon}>{m.icon}</Text><Text style={s.dashboardModuleText}>{m.title}</Text></TouchableOpacity>)}</View>
 <View style={s.sectionHeading}><Text style={s.sectionTitle}>Farm administration</Text><Text style={s.sectionHint}>{isSuperAdmin?'Manage all farms':'Manage your workspace'}</Text></View>
 <TouchableOpacity style={s.moduleRow} onPress={()=>setShowSettings(true)}><View style={s.moduleIcon}><Text style={{fontSize:20}}>⚙️</Text></View><View style={{flex:1}}><Text style={s.listTitle}>Farm settings & pricing</Text><Text style={s.listSub}>Milk selling and purchase prices per litre</Text></View><Text style={s.chevron}>›</Text></TouchableOpacity>
 <TouchableOpacity style={s.moduleRow} onPress={()=>setShowPeople(true)}><View style={s.moduleIcon}><Text style={{fontSize:20}}>👥</Text></View><View style={{flex:1}}><Text style={s.listTitle}>People & vendor management</Text><Text style={s.listSub}>Create employee, farm-user and milk-vendor accounts</Text></View><Text style={s.chevron}>›</Text></TouchableOpacity>
 <TouchableOpacity style={s.moduleRow} onPress={()=>setShowReports(true)}><View style={s.moduleIcon}><Text style={{fontSize:20}}>📊</Text></View><View style={{flex:1}}><Text style={s.listTitle}>Reports & analytics</Text><Text style={s.listSub}>Production, herd, health and financial performance</Text></View><Text style={s.chevron}>›</Text></TouchableOpacity>
 <TouchableOpacity style={s.moduleRow} onPress={()=>setShowDocuments(true)}><View style={s.moduleIcon}><Text style={{fontSize:20}}>📎</Text></View><View style={{flex:1}}><Text style={s.listTitle}>Documents & photos</Text><Text style={s.listSub}>Animal photos, prescriptions, receipts and PDFs</Text></View><Text style={s.chevron}>›</Text></TouchableOpacity>
 <TouchableOpacity style={s.moduleRow} onPress={()=>setShowAudit(true)}><View style={s.moduleIcon}><Text style={{fontSize:20}}>⌁</Text></View><View style={{flex:1}}><Text style={s.listTitle}>Audit trail</Text><Text style={s.listSub}>Who changed farm records and when</Text></View><Text style={s.chevron}>›</Text></TouchableOpacity>
 <Text style={s.version}>JOSDOR FARM · VERSION {Application.nativeApplicationVersion || 'Unknown'}</Text><TouchableOpacity style={s.signOut} onPress={onSignOut}><Text style={{color:C.red,fontWeight:'900'}}>Sign out</Text></TouchableOpacity></ScrollView>;
}

function parseDateInput(value:string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date();
  const [year,month,day]=value.split('-').map(Number);
  const date=new Date(year,month-1,day);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}
function formatDateInput(date:Date) {
  const y=date.getFullYear(),m=String(date.getMonth()+1).padStart(2,'0'),d=String(date.getDate()).padStart(2,'0');
  return `${y}-${m}-${d}`;
}
function DateField({label,value,onPress,placeholder}:any) {
  return <View style={{gap:7}}><Text style={s.fieldLabel}>{label}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={'Choose '+label.toLowerCase()} onPress={onPress} activeOpacity={0.78} style={[s.input,s.dateInput,{minHeight:56,justifyContent:'space-between'}]}><Text style={{color:value?C.ink:'#8A9AA1',fontSize:14,fontWeight:value?'800':'600',flex:1}}>{value || placeholder || 'Select date'}</Text><View style={s.dateIcon}><Text style={{fontSize:16}}>▦</Text></View></TouchableOpacity></View>;
}
function Field(props: any) {
  const { label, ...inputProps } = props;
  return <View style={{ gap: 7 }}><Text style={s.fieldLabel}>{label}</Text><TextInput placeholderTextColor="#98A49C" {...inputProps} style={[s.input, inputProps.style]} /></View>;
}
function PrimaryButton({ title, onPress, disabled }: any) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={[s.primary, disabled && { opacity: 0.65 }]}><Text style={s.primaryText}>{title}</Text></TouchableOpacity>;
}
function Stat({ label, value, icon, hint }: any) {
  return <View style={s.statCard}><View style={s.statTop}><Text style={{ fontSize: 20 }}>{icon}</Text><Text style={s.statHint}>{hint}</Text></View><Text style={s.statValue}>{value}</Text><Text style={s.statLabel}>{label}</Text></View>;
}
function Quick({ icon, label, onPress }: any) {
  return <TouchableOpacity onPress={onPress} style={s.quick}><Text style={s.quickIcon}>{icon}</Text><Text style={s.quickLabel}>{label}</Text></TouchableOpacity>;
}
function Choice({ label, active, onPress }: any) {
  return <TouchableOpacity onPress={onPress} style={[s.choice, active && s.choiceActive]}><Text style={[s.choiceText, active && s.choiceWhite]}>{label}</Text></TouchableOpacity>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.cream }, splash: { flex: 1, backgroundColor: C.forest, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 64, height: 64, borderRadius: 22, backgroundColor: '#E5F2E8', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }, logoLetter: { fontSize: 38, fontWeight: '900', color: C.forest },
  brand: { color: '#fff', fontSize: 28, fontWeight: '900', letterSpacing: 4 }, brandSub: { color: '#B8D6C2', fontSize: 10, fontWeight: '800', letterSpacing: 3 }, tagline: { color: '#D7E6DB', fontSize: 13, marginTop: 9 },
  authPage: { flex: 1, backgroundColor: '#102B25' }, authContent: { flexGrow: 1, justifyContent: 'center', padding: 22, paddingTop: 30, paddingBottom: 30 },
  authBrand: { alignItems: 'center', marginBottom: 24 }, loginUpdateCard: { width:'100%', backgroundColor:'#FFFFFF', borderRadius:22, borderWidth:1, borderColor:'#B9EAD4', padding:16, marginBottom:16, gap:10, shadowColor:'#071F18', shadowOpacity:0.10, shadowRadius:14, shadowOffset:{width:0,height:6}, elevation:4 }, loginUpdateTop: { flexDirection:'row', alignItems:'center', gap:10 }, loginUpdateIcon: { width:40, height:40, borderRadius:14, backgroundColor:C.mint, alignItems:'center', justifyContent:'center' }, loginUpdateEyebrow: { color:C.green, fontSize:9, fontWeight:'900', letterSpacing:1.2 }, loginUpdateTitle: { color:C.forest, fontSize:16, fontWeight:'900', marginTop:2 }, loginUpdateClose: { color:C.muted, fontSize:25, paddingHorizontal:5 }, loginUpdateNotes: { color:C.muted, fontSize:11, lineHeight:16 }, loginUpdateLater: { color:C.forest2, fontSize:11, fontWeight:'800' }, panel: { backgroundColor: '#FFFFFF', borderRadius: 28, padding: 22, gap: 15, borderWidth:1, borderColor:'rgba(255,255,255,0.55)', shadowColor:'#071F18', shadowOpacity:0.12, shadowRadius:22, shadowOffset:{width:0,height:10}, elevation:6 }, panelTitle: { fontSize: 23, fontWeight: '900', color: C.ink }, muted: { color: C.muted, fontSize: 12 }, mutedCenter: { color: C.muted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  authFooter: { color: '#A8C9B3', textAlign: 'center', fontSize: 9, letterSpacing: 2, marginTop: 22, fontWeight: '700' }, link: { color: C.forest2, fontWeight: '800', fontSize: 12 },
  referenceDashboard:{paddingHorizontal:16,paddingTop:0,paddingBottom:28,gap:15,backgroundColor:'#F8FBFA'},referenceBrandBar:{marginHorizontal:-16,paddingHorizontal:20,paddingTop:12,paddingBottom:16,backgroundColor:'#075B43',borderBottomLeftRadius:38,borderBottomRightRadius:38,flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:88},referenceBrand:{flexDirection:'row',alignItems:'center',gap:8},referenceBrandName:{fontSize:23,fontWeight:'900',color:'#FFFFFF'},referenceBrandSub:{fontSize:10,color:'#E2F6EC',fontWeight:'700'},referenceBrandActions:{flexDirection:'row',alignItems:'center',gap:15},referenceBell:{width:38,height:42,alignItems:'center',justifyContent:'center'},referenceProfile:{width:43,height:43,borderRadius:22,backgroundColor:'#E8F7EF',alignItems:'center',justifyContent:'center'},referenceProfileText:{fontSize:20,fontWeight:'900',color:'#075B43'},referenceWelcome:{paddingTop:2,paddingBottom:8,minHeight:142,justifyContent:'center'},referenceFarmArt:{position:'absolute',right:-16,top:0,bottom:0,width:'68%',overflow:'hidden'},referenceSun:{position:'absolute',right:55,top:18,width:30,height:30,borderRadius:15,backgroundColor:'#F5D27A'},referenceHillBack:{position:'absolute',right:-20,bottom:-20,width:'100%',height:90,borderRadius:80,backgroundColor:'#C6E7B7'},referenceHillFront:{position:'absolute',right:-40,bottom:-35,width:'100%',height:90,borderRadius:80,backgroundColor:'#86C878'},referenceBarn:{position:'absolute',right:15,bottom:20,fontSize:40},referenceCowOne:{position:'absolute',left:20,bottom:20,fontSize:25},referenceCowTwo:{position:'absolute',right:95,bottom:17,fontSize:23},referenceEyebrow:{fontSize:11,fontWeight:'900',letterSpacing:1.4,color:'#168A45'},referenceWelcomeTitle:{fontSize:27,fontWeight:'900',color:'#0B3328',marginTop:7},referenceWelcomeSub:{fontSize:12,color:'#56636A',marginTop:4,maxWidth:'90%'},referenceNetworkCard:{backgroundColor:'#075B43',borderRadius:20,padding:13,flexDirection:'row',alignItems:'center',gap:8,minHeight:96},referenceNetworkIntro:{flex:1.35,minWidth:0,flexDirection:'row',alignItems:'center',gap:7},referenceNetworkIcon:{width:39,height:39,borderRadius:20,backgroundColor:'#159C5A',alignItems:'center',justifyContent:'center'},referenceNetworkTitle:{fontSize:14,fontWeight:'900',color:'#FFFFFF',flexShrink:1},referenceNetworkSub:{fontSize:9,color:'#D1E8DE',marginTop:3,flexShrink:1},referenceNetworkStat:{flex:0.8,minWidth:0,flexDirection:'row',alignItems:'center',gap:5,borderLeftWidth:1,borderLeftColor:'rgba(255,255,255,0.25)',paddingLeft:7},referenceNetworkStatIcon:{width:29,height:29,borderRadius:15,backgroundColor:'#1C9D60',alignItems:'center',justifyContent:'center'},referenceNetworkValue:{fontSize:21,fontWeight:'900',color:'#FFFFFF'},referenceNetworkLabel:{fontSize:9,color:'#E5F3EC'},referenceMetricsGrid:{flexDirection:'row',flexWrap:'wrap',gap:9},referenceMetric:{width:'31%',flexGrow:1,minWidth:'30%',minHeight:82,borderRadius:15,borderWidth:1,borderColor:'#DDE9E4',padding:8,flexDirection:'row',alignItems:'center',gap:5},referenceMetricIcon:{width:34,height:38,borderRadius:11,backgroundColor:'rgba(255,255,255,0.78)',alignItems:'center',justifyContent:'center'},referenceMetricValue:{fontSize:20,fontWeight:'900',color:'#101B17'},referenceMetricLabel:{fontSize:9,fontWeight:'800',color:'#17251F',marginTop:2,lineHeight:11},referenceSectionHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:2},referenceSectionTitle:{fontSize:17,fontWeight:'900',color:'#101C2B'},referenceSectionHint:{fontSize:10,color:'#58636F'},referenceViewAll:{fontSize:12,fontWeight:'900',color:'#13833D'},referenceToolsGrid:{flexDirection:'row',flexWrap:'wrap',gap:8},referenceToolCard:{width:'31.5%',flexGrow:1,minWidth:'30%',minHeight:92,backgroundColor:'#FFFFFF',borderRadius:16,borderWidth:1,borderColor:'#E4EAE8',alignItems:'center',justifyContent:'center',padding:8,gap:6,elevation:1},referenceToolIcon:{fontSize:27,fontWeight:'900'},referenceToolLabel:{fontSize:10,fontWeight:'800',color:'#111B23',textAlign:'center'},referenceActivityCard:{backgroundColor:'#FFFFFF',borderRadius:18,borderWidth:1,borderColor:'#E0E8E5',paddingHorizontal:12,paddingVertical:4},referenceActivityRow:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10},referenceActivityDivider:{borderTopWidth:1,borderTopColor:'#E8EEEB'},referenceActivityIcon:{width:42,height:42,borderRadius:12,backgroundColor:'#DDF5E3',alignItems:'center',justifyContent:'center'},referenceActivityTitle:{fontSize:12,fontWeight:'900',color:'#14231C'},referenceActivitySub:{fontSize:10,color:'#58636A',marginTop:2},referenceSuccess:{backgroundColor:'#DDF5E3',borderRadius:18,paddingHorizontal:9,paddingVertical:6},referenceSuccessText:{fontSize:9,fontWeight:'900',color:'#17672F'},adminHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:2},adminSubtitle:{color:C.muted,fontSize:12,lineHeight:17,marginTop:5,maxWidth:280},adminAvatar:{width:48,height:48,borderRadius:17,backgroundColor:'#DDF7EF',alignItems:'center',justifyContent:'center'},adminAvatarText:{fontSize:24,fontWeight:'900',color:C.forest},
  adminHero:{backgroundColor:'#123F36',borderRadius:24,padding:19,gap:15,shadowColor:'#12372B',shadowOpacity:0.13,shadowRadius:14,shadowOffset:{width:0,height:6},elevation:4},adminHeroTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},adminHeroEyebrow:{color:'#A9DCCB',fontSize:9,fontWeight:'900',letterSpacing:1.5},adminHeroValue:{color:'#FFFFFF',fontSize:39,fontWeight:'900',marginTop:5},adminHeroUnit:{color:'#C5E8D9',fontSize:17,fontWeight:'800'},adminHeroCopy:{color:'#C5DDD4',fontSize:11,marginTop:2},adminHeroMark:{width:58,height:58,borderRadius:20,backgroundColor:'rgba(255,255,255,0.12)',alignItems:'center',justifyContent:'center'},adminHeroDivider:{height:1,backgroundColor:'rgba(255,255,255,0.16)'},adminHeroFooter:{flexDirection:'row',gap:8},adminHeroLabel:{color:'#A9DCCB',fontSize:8,fontWeight:'900',letterSpacing:0.7},adminHeroNumber:{color:'#FFFFFF',fontSize:15,fontWeight:'900',marginTop:5},
  adminStatsGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},adminMetricCard:{width:'47%',flexGrow:1,minWidth:'44%',minHeight:104,borderRadius:18,padding:13,justifyContent:'space-between',borderWidth:1,borderColor:'rgba(20,43,37,0.045)'},adminMetricTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},adminMetricIcon:{fontSize:20},adminMetricValue:{fontSize:23,fontWeight:'900',color:C.forest,flexShrink:1},adminMetricLabel:{fontSize:11,fontWeight:'800',color:C.ink,marginTop:8},
  page: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 44, gap: 14 }, dashboardPage: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 44, gap: 18 }, dashTop: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:12 }, dashTitle: { color:C.forest, fontSize:25, fontWeight:'900', marginTop:4 }, dashboardHero: { backgroundColor:C.forest, borderRadius:26, padding:20, gap:15, shadowColor:'#12372B', shadowOpacity:0.18, shadowRadius:18, shadowOffset:{width:0,height:8}, elevation:7 }, farmHeroArt:{height:112,marginTop:-20,marginHorizontal:-20,marginBottom:0,borderTopLeftRadius:26,borderTopRightRadius:26,overflow:'hidden',backgroundColor:'#0E5148',justifyContent:'flex-end',paddingHorizontal:17,paddingBottom:10},farmSun:{position:'absolute',right:44,top:18,width:40,height:40,borderRadius:20,backgroundColor:'#FFD27A',opacity:0.95},farmHillOne:{position:'absolute',left:-25,right:-15,bottom:-44,height:100,borderRadius:70,backgroundColor:'#16866A',transform:[{rotate:'-5deg'}]},farmHillTwo:{position:'absolute',left:100,right:-50,bottom:-56,height:110,borderRadius:80,backgroundColor:'#0B725A',transform:[{rotate:'7deg'}]},farmCow:{position:'absolute',right:24,bottom:5,fontSize:48},farmHeroBrand:{color:'#D5F5E8',fontSize:10,fontWeight:'900',letterSpacing:2},quickGrid:{flexDirection:'row',flexWrap:'wrap',gap:9},quickTile:{width:'48%',flexGrow:1,minWidth:'46%',height:91,borderRadius:19,padding:12,justifyContent:'space-between',shadowColor:'#0D4034',shadowOpacity:0.12,shadowRadius:9,shadowOffset:{width:0,height:4},elevation:3},quickTileIcon:{fontSize:25},quickTileText:{fontSize:12,color:'#FFFFFF',fontWeight:'900'},moduleGrid:{flexDirection:'row',flexWrap:'wrap',gap:9},dashboardModule:{width:'31.5%',minWidth:'30%',flexGrow:1,minHeight:92,borderRadius:18,alignItems:'center',justifyContent:'center',padding:9,gap:7,borderWidth:1,borderColor:'rgba(40,70,90,0.04)'},dashboardModuleIcon:{fontSize:27},dashboardModuleText:{fontSize:10,color:C.ink,fontWeight:'900',textAlign:'center'},fullSheet:{flex:1,backgroundColor:'#F6FAFC',paddingTop:0},fullSheetKeyboard:{flex:1},fullSheetScroll:{flex:1},fullSheetContent:{paddingHorizontal:20,paddingTop:0,paddingBottom:34,gap:15},formHero:{height:110,backgroundColor:'#0E5148',marginHorizontal:-20,marginBottom:5,paddingHorizontal:20,paddingTop:16,justifyContent:'space-between',overflow:'hidden'},formHeroTitle:{fontSize:21,color:'#FFFFFF',fontWeight:'900'},formHeroSub:{fontSize:11,color:'#D3F3E7',fontWeight:'700'},formSectionCard:{backgroundColor:'#FFFFFF',borderRadius:22,padding:16,gap:14,borderWidth:1,borderColor:'#E2ECEF',shadowColor:'#214B55',shadowOpacity:0.055,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:2},formSectionTitle:{fontSize:16,fontWeight:'900',color:C.ink},formFieldGroup:{gap:8}, heroTopLine: { flexDirection:'row', justifyContent:'space-between', alignItems:'center' }, heroBadge: { width:54, height:54, borderRadius:19, backgroundColor:'rgba(255,255,255,0.14)', alignItems:'center', justifyContent:'center' }, heroBadgeIcon: { fontSize:26 }, heroDivider: { height:1, backgroundColor:'rgba(255,255,255,0.18)' }, heroFootLabel: { color:'#B9D9C2', fontSize:8, fontWeight:'900', letterSpacing:1 }, heroFootValue: { color:'#FFFFFF', fontSize:12, fontWeight:'900', marginTop:4 }, sectionHeading: { flexDirection:'row', alignItems:'center', justifyContent:'space-between' }, sectionHint: { color:C.muted, fontSize:10, fontWeight:'700' }, metricGrid: { flexDirection:'row', flexWrap:'wrap', gap:10 }, metricCard: { width:'47%', flexGrow:1, minWidth:'44%', minHeight:104, borderRadius:18, padding:13, justifyContent:'space-between', gap:5, borderWidth:1, borderColor:'rgba(20,43,37,0.045)' }, metricIcon: { fontSize:20 }, metricValue: { color:C.forest, fontSize:20, fontWeight:'900', marginTop:3 }, metricLabel: { color:C.ink, fontSize:11, fontWeight:'900' }, metricHint: { color:C.muted, fontSize:9, fontWeight:'600' }, taskPreview: { backgroundColor:'#FFFFFF', borderRadius:20, borderWidth:1, borderColor:C.line, padding:15, gap:12 }, taskLine: { flexDirection:'row', alignItems:'center', gap:9, paddingVertical:7, borderTopWidth:1, borderTopColor:C.line }, taskDot: { width:8, height:8, borderRadius:4, backgroundColor:C.teal }, taskText: { flex:1, color:C.ink, fontSize:12, fontWeight:'700' }, taskStatus: { color:C.amber, fontSize:8, fontWeight:'900' }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  eyebrow: { color: C.green, fontSize: 10, fontWeight: '900', letterSpacing: 1.6 }, pageTitle: { fontSize: 27, fontWeight: '900', color: C.forest, marginTop: 3, letterSpacing:-0.6 },
  avatar: { width: 45, height: 45, borderRadius: 16, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }, avatarText: { fontSize: 22, color: C.forest, fontWeight: '900' },
  hero: { backgroundColor: C.forest, borderRadius: 22, padding: 20, gap: 5 }, heroEyebrow: { color: '#B9D9C2', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  heroValue: { color: '#fff', fontSize: 37, fontWeight: '900', marginTop: 6 }, heroUnit: { fontSize: 16, color: '#C7E2CE' }, heroSub: { color: '#D5E8DA', fontSize: 12 },
  heroFooter: { borderTopWidth: 1, borderTopColor: '#416B54', marginTop: 13, paddingTop: 11, flexDirection: 'row', justifyContent: 'space-between' }, heroFoot: { color: '#B9D9C2', fontSize: 10, fontWeight: '700' },
  statRow: { flexDirection: 'row', gap: 11 }, statCard: { flex: 1, backgroundColor: '#fff', borderRadius: 20, padding: 15, borderWidth: 1, borderColor: C.line, gap: 7, shadowColor:'#173D30', shadowOpacity:0.045, shadowRadius:10, shadowOffset:{width:0,height:4}, elevation:2 },
  statTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, statHint: { fontSize: 9, color: C.muted }, statValue: { fontSize: 26, fontWeight: '900', color: C.forest }, statLabel: { fontSize: 11, color: C.muted, fontWeight: '700' },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: C.ink, marginTop: 2 }, quickRow: { flexDirection: 'row', gap: 9 }, quick: { flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, borderRadius: 19, padding: 14, minHeight: 92, justifyContent: 'space-between', shadowColor:'#173D30', shadowOpacity:0.04, shadowRadius:8, shadowOffset:{width:0,height:3}, elevation:2 },
  quickIcon: { fontSize: 21, color: C.green, fontWeight: '900' }, quickLabel: { fontSize: 10, color: C.ink, fontWeight: '800' }, secureNote: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: C.mint, borderRadius: 14, padding: 13 },
  secureTitle: { color: C.forest, fontSize: 12, fontWeight: '900' }, secureCopy: { color: C.muted, fontSize: 10, marginTop: 3 }, emptyCard: { backgroundColor: '#FFFFFF', padding: 24, borderRadius: 24, alignItems: 'center', gap: 12, marginTop: 20, borderColor: C.line, borderWidth: 1, shadowColor:'#173D30', shadowOpacity:0.045, shadowRadius:12, shadowOffset:{width:0,height:5}, elevation:2 },
  cardTitle: { color: C.forest, fontWeight: '900', fontSize: 18 }, smallButton: { backgroundColor: C.green, paddingHorizontal: 15, paddingVertical: 12, borderRadius: 12 }, smallButtonText: { color: '#fff', fontWeight: '900' },
  tableWrap:{backgroundColor:'#FFFFFF',borderRadius:20,borderWidth:1,borderColor:C.line,overflow:'hidden',marginBottom:16},tableHead:{flexDirection:'row',alignItems:'center',paddingHorizontal:12,paddingVertical:12,backgroundColor:'#EAF5F2',gap:8},tableHeadText:{flex:1,color:C.forest,fontSize:9,fontWeight:'900',letterSpacing:0.6},tableRow:{flexDirection:'row',alignItems:'center',paddingHorizontal:12,paddingVertical:13,borderTopWidth:1,borderTopColor:C.line,gap:8},tableActions:{flexDirection:'row',alignItems:'center',gap:6},editAction:{paddingHorizontal:10,paddingVertical:7,borderRadius:10,backgroundColor:'#E1F4EC'},editActionText:{color:'#087A55',fontSize:10,fontWeight:'900'},deleteAction:{width:28,height:28,borderRadius:9,backgroundColor:'#FCE9E9',alignItems:'center',justifyContent:'center'},deleteActionText:{color:'#C64B4B',fontWeight:'900',fontSize:17},selectSheet:{backgroundColor:'#FFFFFF',borderTopLeftRadius:26,borderTopRightRadius:26,padding:20,maxHeight:'78%'},selectHandle:{width:42,height:5,borderRadius:4,backgroundColor:'#D5E1DE',alignSelf:'center',marginBottom:15},selectOption:{minHeight:52,borderBottomWidth:1,borderBottomColor:'#EDF1F2',flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:12},selectOptionActive:{backgroundColor:'#E7F7F0',borderRadius:12},selectOptionText:{color:C.ink,fontSize:14,fontWeight:'700'},selectOptionTextActive:{color:C.green,fontWeight:'900'},selectCheck:{color:C.green,fontWeight:'900',fontSize:17},listCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: C.line, shadowColor:'#173D30', shadowOpacity:0.035, shadowRadius:8, shadowOffset:{width:0,height:3}, elevation:1 },
  milkHistoryHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,marginTop:12},milkSummaryGrid:{flexDirection:'row',flexWrap:'wrap',gap:9},milkSummaryCard:{width:'48%',flexGrow:1,minWidth:'44%',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:C.line,borderRadius:16,padding:13,gap:5},milkSummaryLabel:{fontSize:9,color:C.muted,fontWeight:'900',letterSpacing:0.7},milkSummaryValue:{fontSize:20,color:C.forest,fontWeight:'900'},milkTableHeader:{flexDirection:'row',alignItems:'center',paddingHorizontal:12,paddingVertical:11,backgroundColor:'#EAF5F2',gap:8},milkTableRow:{flexDirection:'row',alignItems:'center',paddingHorizontal:12,paddingVertical:12,borderTopWidth:1,borderTopColor:C.line,gap:8},milkCell:{fontSize:10,color:C.ink},milkCellStrong:{fontSize:11,color:C.forest,fontWeight:'900'},milkCellHint:{fontSize:9,color:C.muted,marginTop:2},cowCompareRow:{flexDirection:'row',alignItems:'center',gap:10,padding:12,borderTopWidth:1,borderTopColor:C.line},cowRank:{width:26,height:26,borderRadius:9,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},cowRankText:{fontSize:11,color:C.forest,fontWeight:'900'},cowCompareValue:{fontSize:12,color:C.forest,fontWeight:'900',minWidth:54,textAlign:'right'},cowBarTrack:{height:6,backgroundColor:'#EAF0ED',borderRadius:5,overflow:'hidden',marginTop:7},cowBarFill:{height:6,backgroundColor:C.green,borderRadius:5},
  animalIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }, listTitle: { fontWeight: '900', color: C.ink, fontSize: 13 }, listSub: { color: C.muted, fontSize: 10, marginTop: 4 },
  statusPill: { backgroundColor: C.mint, color: C.green, borderRadius: 20, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: '900', textTransform: 'uppercase' },
  fieldLabel: { color: C.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, input: { borderWidth: 1, borderColor: C.line, backgroundColor: '#F7FAFB', borderRadius: 17, paddingHorizontal: 16, paddingVertical: 14, color: C.ink, fontSize: 14, minHeight: 54 }, dateInput: { flexDirection:'row', alignItems:'center', gap:12, borderColor:'#C9E5DE', backgroundColor:'#F5FBF9' }, dateIcon: { width:32, height:32, borderRadius:11, backgroundColor:C.mint, alignItems:'center', justifyContent:'center' },
  primary: { backgroundColor: C.green, paddingVertical: 16, paddingHorizontal: 18, borderRadius: 18, alignItems: 'center', justifyContent: 'center', minHeight:56, shadowColor:C.green, shadowOpacity:0.22, shadowRadius:13, shadowOffset:{width:0,height:6}, elevation:4 }, primaryText: { color: '#fff', fontWeight: '900', fontSize: 15, letterSpacing:0.2 },
  tabBar:{minHeight:88,paddingTop:8,paddingBottom:10,paddingHorizontal:12,backgroundColor:'#FFFFFF',borderTopWidth:1,borderTopColor:'#EDF2EF',borderTopLeftRadius:30,borderTopRightRadius:30,flexDirection:'row',alignItems:'center',justifyContent:'space-around',gap:3,elevation:20,shadowColor:'#073D2E',shadowOpacity:0.13,shadowRadius:20,shadowOffset:{width:0,height:-8}},tabItem:{flex:1,minWidth:0,minHeight:68,alignItems:'center',justifyContent:'center',gap:4,paddingVertical:4,position:'relative'},tabIconWrap:{width:42,height:34,alignItems:'center',justifyContent:'center'},tabLabel:{fontSize:10,color:'#829089',fontWeight:'700',letterSpacing:0.05},tabLabelActive:{color:'#087A49',fontWeight:'900',fontSize:11},tabActiveLine:{position:'absolute',bottom:0,width:29,height:4,borderRadius:4,backgroundColor:'#07934F'},
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'flex-end', paddingTop: 18 }, sheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 10, maxHeight: '92%', width: '100%' }, sheetScroll: { flexGrow: 0 }, sheetContent: { gap: 12, paddingBottom: 24 }, sheetTitle: { fontSize: 21, fontWeight: '900', color: C.forest },
  cancel: { alignItems: 'center', padding: 8 }, choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choice: { flexGrow: 1, flexBasis: '28%', minWidth: 84, minHeight: 50, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 11, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }, choiceActive: { backgroundColor: C.green, borderColor: C.green }, choiceText: { color: C.muted, fontWeight: '800', fontSize: 11, textAlign: 'center', flexShrink: 1 }, choiceWhite: { color: '#fff' },
  animalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, animalChoice: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 11, padding: 10, minWidth: '30%' }, animalChoiceActive: { backgroundColor: C.green, borderColor: C.green }, animalChoiceTag: { color: C.forest, fontWeight: '900', fontSize: 12 }, animalChoiceName: { color: C.muted, fontSize: 10, marginTop: 3 },
  syncHero:{backgroundColor:'#103D34',borderRadius:28,padding:21,gap:14,shadowColor:'#0B332A',shadowOpacity:0.18,shadowRadius:18,shadowOffset:{width:0,height:8},elevation:7},syncEyebrow:{color:'#A7E5D2',fontSize:9,fontWeight:'900',letterSpacing:1.8},syncHeroTitle:{color:'#FFFFFF',fontSize:27,fontWeight:'900',marginTop:4},syncHeroCopy:{color:'#D0E8E0',fontSize:12,lineHeight:18},syncOnlinePill:{flexDirection:'row',alignItems:'center',gap:6,borderRadius:20,paddingHorizontal:10,paddingVertical:7},syncStatusDot:{width:7,height:7,borderRadius:4},syncOnlineText:{fontSize:10,fontWeight:'900'},syncPrimary:{backgroundColor:'#B9F2DB',borderRadius:15,padding:14,alignItems:'center'},syncPrimaryText:{color:'#0D493B',fontSize:13,fontWeight:'900'},syncMetrics:{flexDirection:'row',gap:9},syncMetric:{flex:1,backgroundColor:'#FFFFFF',borderRadius:18,padding:14,borderWidth:1,borderColor:C.line},syncMetricValue:{fontSize:25,fontWeight:'900',color:C.forest},syncMetricLabel:{fontSize:10,color:C.muted,fontWeight:'800',marginTop:4},syncSectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:6},syncSectionTitle:{fontSize:17,fontWeight:'900',color:C.ink},syncSectionSub:{fontSize:10,color:C.muted,marginTop:3},syncRefresh:{color:C.green,fontSize:11,fontWeight:'900'},syncEmpty:{backgroundColor:'#FFFFFF',borderRadius:22,padding:24,alignItems:'center',gap:8,borderWidth:1,borderColor:C.line},syncEmptyIcon:{width:54,height:54,borderRadius:18,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},syncEmptyTitle:{fontSize:16,fontWeight:'900',color:C.forest},syncEmptyCopy:{fontSize:11,color:C.muted,textAlign:'center',lineHeight:17},syncRow:{backgroundColor:'#FFFFFF',borderRadius:17,borderWidth:1,borderColor:C.line,padding:12,flexDirection:'row',alignItems:'center',gap:10},syncRowIcon:{width:39,height:39,borderRadius:13,backgroundColor:'#EAF5F2',alignItems:'center',justifyContent:'center'},syncRowTitle:{fontSize:12,fontWeight:'900',color:C.ink},syncRowMeta:{fontSize:9,color:C.muted,marginTop:4},syncError:{fontSize:9,color:C.red,marginTop:5,lineHeight:13},syncState:{paddingHorizontal:8,paddingVertical:6,borderRadius:9},syncStateText:{fontSize:8,fontWeight:'900'},syncFootnote:{fontSize:10,color:C.muted,lineHeight:16,marginTop:3},
  syncCard: { backgroundColor: C.mint, borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 9 }, syncButton: { backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 }, syncText: { color: C.green, fontWeight: '900', fontSize: 11 },
  formCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, borderRadius: 21, padding: 16, gap: 13, shadowColor:'#173D30', shadowOpacity:0.035, shadowRadius:10, shadowOffset:{width:0,height:4}, elevation:1 }, statusPending: { color: C.amber, fontSize: 9, fontWeight: '900', marginTop: 7 },
  moduleRow: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12, shadowColor:'#173D30', shadowOpacity:0.035, shadowRadius:8, shadowOffset:{width:0,height:3}, elevation:1 }, moduleIcon: { width: 41, height: 41, borderRadius: 12, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }, chevron: { fontSize: 24, color: C.muted },
  updateOverlay: { flex: 1, backgroundColor: 'rgba(10,25,18,0.62)', justifyContent: 'center', padding: 24 },
  updateCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 23, alignItems: 'center', gap: 11, elevation: 16 },
  updateIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' },
  updateEyebrow: { color: C.green, fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  updateTitle: { color: C.forest, fontSize: 21, fontWeight: '900', textAlign: 'center' },
  updateVersion: { color: C.green, fontSize: 12, fontWeight: '900' },
  updateNotes: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', maxHeight: 74 },
  updateLater: { padding: 9, alignItems: 'center' },
  version: { textAlign: 'center', color: C.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginTop: 8 }, signOut: { padding: 13, alignItems: 'center', borderWidth: 1, borderColor: '#EBCACA', borderRadius: 12 }
});
