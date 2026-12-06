import 'react-native-url-polyfill/auto';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform,
  ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import NetInfo from '@react-native-community/netinfo';
import { createClient, Session } from '@supabase/supabase-js';

const C = {
  forest: '#143B2A', forest2: '#1E563B', green: '#2E8B57', mint: '#E7F3EA',
  cream: '#F5F7F2', white: '#FFFFFF', ink: '#17251D', muted: '#718078',
  line: '#E2E9E2', amber: '#D98B24', red: '#C94C4C'
};

const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key)
};
const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_u9K9-sU-QX',
  { auth: { storage: secureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } }
);

type Animal = { id: string; tag_number: string; name: string | null; breed: string | null; sex: string | null; status: string };
type Task = { id: string; title: string; description: string | null; status: string; due_at: string | null };
type Tab = 'Overview' | 'Livestock' | 'Milk' | 'Tasks' | 'More';
const dbPromise = SQLite.openDatabaseAsync('josdor-offline.db');

async function initOffline() {
  const db = await dbPromise;
  await db.execAsync('CREATE TABLE IF NOT EXISTS pending_operations (id TEXT PRIMARY KEY NOT NULL, table_name TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);');
}
async function queueMilk(payload: Record<string, unknown>) {
  await initOffline();
  const db = await dbPromise;
  const id = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
  await db.runAsync('INSERT INTO pending_operations (id, table_name, payload, created_at) VALUES (?, ?, ?, ?)', id, 'josdor_milk_records', JSON.stringify(payload), new Date().toISOString());
}
async function pendingCount() {
  await initOffline();
  const db = await dbPromise;
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM pending_operations');
  return row?.count ?? 0;
}
async function syncQueue() {
  const network = await NetInfo.fetch();
  if (!network.isConnected || network.isInternetReachable === false) return { synced: 0, pending: await pendingCount() };
  await initOffline();
  const db = await dbPromise;
  const rows = await db.getAllAsync<{ id: string; table_name: string; payload: string }>('SELECT * FROM pending_operations ORDER BY created_at ASC');
  let synced = 0;
  for (const row of rows) {
    const { error } = await supabase.from(row.table_name).insert(JSON.parse(row.payload));
    if (!error) {
      await db.runAsync('DELETE FROM pending_operations WHERE id = ?', row.id);
      synced += 1;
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
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [milkToday, setMilkToday] = useState(0);
  const [pending, setPending] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    initOffline().catch(() => undefined);
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadFarm = useCallback(async () => {
    if (!session?.user) return;
    const { data: member, error: memberError } = await supabase
      .from('josdor_farm_members').select('farm_id').eq('user_id', session.user.id).eq('is_active', true).limit(1).maybeSingle();
    if (memberError) console.warn('JOSDOR membership:', memberError.message);
    if (!member) { setFarmId(null); setPending(await pendingCount()); return; }
    setFarmId(member.farm_id);
    const [farm, herd, milk, taskRows] = await Promise.all([
      supabase.from('josdor_farms').select('name').eq('id', member.farm_id).maybeSingle(),
      supabase.from('josdor_animals').select('id,tag_number,name,breed,sex,status').eq('farm_id', member.farm_id).order('tag_number'),
      supabase.from('josdor_milk_records').select('quantity_litres').eq('farm_id', member.farm_id).eq('recorded_on', new Date().toISOString().slice(0, 10)),
      supabase.from('josdor_tasks').select('id,title,description,status,due_at').eq('farm_id', member.farm_id).neq('status', 'completed').order('created_at', { ascending: false })
    ]);
    if (farm.data?.name) setFarmName(farm.data.name);
    if (herd.error) console.warn(herd.error.message);
    if (milk.error) console.warn(milk.error.message);
    setAnimals(herd.data ?? []);
    setMilkToday((milk.data ?? []).reduce((sum, row) => sum + Number(row.quantity_litres || 0), 0));
    setTasks(taskRows.data ?? []);
    setPending(await pendingCount());
  }, [session]);

  useEffect(() => {
    if (session) {
      loadFarm();
      syncQueue().then(loadFarm).catch(() => undefined);
    } else {
      setFarmId(null); setAnimals([]); setTasks([]); setMilkToday(0);
    }
  }, [session, loadFarm]);

  useEffect(() => {
    if (!session) return;
    const unsubscribe = NetInfo.addEventListener(state => {
      if (state.isConnected && state.isInternetReachable !== false) {
        syncQueue().then(loadFarm).catch(() => undefined);
      }
    });
    return unsubscribe;
  }, [session, loadFarm]);

  async function refresh() {
    setRefreshing(true);
    const result = await syncQueue();
    await loadFarm();
    setRefreshing(false);
    if (result.synced) Alert.alert('Sync complete', result.synced + ' offline record(s) uploaded.');
  }

  if (!authReady) return <Splash />;
  if (!session) return <SafeAreaProvider><AuthScreen /></SafeAreaProvider>;
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={C.forest} />
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        {tab === 'Overview' && <Dashboard farmName={farmName} farmId={farmId} animals={animals} milkToday={milkToday} pending={pending} onSetup={loadFarm} onNavigate={setTab} onRefresh={refresh} refreshing={refreshing} />}
        {tab === 'Livestock' && <Livestock farmId={farmId} animals={animals} reload={loadFarm} />}
        {tab === 'Milk' && <MilkScreen farmId={farmId} animals={animals} milkToday={milkToday} pending={pending} reload={loadFarm} />}
        {tab === 'Tasks' && <TasksScreen farmId={farmId} tasks={tasks} reload={loadFarm} />}
        {tab === 'More' && <MoreScreen email={session.user.email || ''} onSignOut={async () => { const { error } = await supabase.auth.signOut(); if (error) Alert.alert('Sign out failed', error.message); }} />}
        <View style={s.tabBar}>
          {(['Overview', 'Livestock', 'Milk', 'Tasks', 'More'] as Tab[]).map((item, i) => (
            <TouchableOpacity key={item} onPress={() => setTab(item)} style={s.tabItem}>
              <Text style={[s.tabGlyph, tab === item && s.tabGlyphActive]}>{['⌂', '♧', '◉', '☷', '•••'][i]}</Text>
              <Text style={[s.tabLabel, tab === item && s.tabLabelActive]}>{item}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Splash() {
  return <View style={s.splash}><View style={s.logo}><Text style={s.logoLetter}>J</Text></View><Text style={s.brand}>JOSDOR</Text><Text style={s.brandSub}>FARM MANAGEMENT</Text><ActivityIndicator color="#CFE6D4" style={{ marginTop: 24 }} /></View>;
}

function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!email.trim() || password.length < 6) return Alert.alert('Check your details', 'Enter a valid email and a password of at least six characters.');
    setBusy(true);
    const result = register
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) return Alert.alert(register ? 'Registration failed' : 'Sign in failed', result.error.message);
    if (register && !result.data.session) Alert.alert('Confirm your email', 'Check your inbox, confirm your account, then sign in.');
  }
  return <SafeAreaView style={s.authPage}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.authContent} keyboardShouldPersistTaps="handled">
        <View style={s.authBrand}><View style={s.logo}><Text style={s.logoLetter}>J</Text></View><Text style={s.brand}>JOSDOR</Text><Text style={s.brandSub}>FARM MANAGEMENT</Text><Text style={s.tagline}>Your farm. Every detail. In control.</Text></View>
        <View style={s.panel}>
          <Text style={s.panelTitle}>{register ? 'Create your account' : 'Welcome back'}</Text>
          <Text style={s.muted}>Secure access to your farm operations.</Text>
          <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
          <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry />
          <PrimaryButton title={busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'} onPress={submit} disabled={busy} />
          <TouchableOpacity onPress={() => setRegister(!register)} style={{ padding: 10, alignItems: 'center' }}><Text style={s.link}>{register ? 'Already registered? Sign in' : 'New to JOSDOR? Create an account'}</Text></TouchableOpacity>
        </View>
        <Text style={s.authFooter}>PRIVATE FARM WORKSPACE · SECURE ACCESS</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Dashboard({ farmName, farmId, animals, milkToday, pending, onSetup, onNavigate, onRefresh, refreshing }: any) {
  const [setup, setSetup] = useState(false);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  async function createFarm() {
    if (name.trim().length < 2) return Alert.alert('Farm name required', 'Enter at least two characters.');
    const { error } = await supabase.rpc('josdor_create_farm', { p_name: name.trim(), p_location: location.trim() || null });
    if (error) return Alert.alert('Could not create farm', error.message);
    setSetup(false); setName(''); onSetup();
  }
  return <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.green} />}>
    <View style={s.header}><View><Text style={s.eyebrow}>GOOD DAY</Text><Text style={s.pageTitle}>{farmName}</Text><Text style={s.muted}>{new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' })}</Text></View><View style={s.avatar}><Text style={s.avatarText}>J</Text></View></View>
    {!farmId ? <View style={s.emptyCard}><Text style={{ fontSize: 42 }}>🌱</Text><Text style={s.cardTitle}>Your farm starts here</Text><Text style={s.mutedCenter}>Create your farm workspace to register animals, record milk and manage daily activities.</Text><PrimaryButton title="Set up my farm" onPress={() => setSetup(true)} /></View> : <>
      <View style={s.hero}><Text style={s.heroEyebrow}>TODAY AT A GLANCE</Text><Text style={s.heroValue}>{milkToday.toLocaleString('en-KE', { maximumFractionDigits: 1 })} <Text style={s.heroUnit}>litres</Text></Text><Text style={s.heroSub}>Milk recorded today</Text><View style={s.heroFooter}><Text style={s.heroFoot}>Daily production overview</Text><Text style={s.heroFoot}>● Live records</Text></View></View>
      <View style={s.statRow}><Stat label="Active animals" value={String(animals.filter((a: Animal) => a.status === 'active').length)} icon="🐄" hint="Herd register" /><Stat label="Pending offline" value={String(pending)} icon="⇧" hint="Awaiting sync" /></View>
      <Text style={s.sectionTitle}>Quick actions</Text><View style={s.quickRow}><Quick icon="＋" label="Add animal" onPress={() => onNavigate('Livestock')} /><Quick icon="🥛" label="Record milk" onPress={() => onNavigate('Milk')} /><Quick icon="☷" label="Farm tasks" onPress={() => onNavigate('Tasks')} /></View>
      <View style={s.secureNote}><Text style={{ fontSize: 20, color: C.green }}>✓</Text><View style={{ flex: 1 }}><Text style={s.secureTitle}>Farm workspace secured</Text><Text style={s.secureCopy}>Records are protected by farm-level access policies.</Text></View></View>
    </>}
    <Modal visible={setup} transparent animationType="slide" onRequestClose={() => setSetup(false)}><View style={s.overlay}><View style={s.sheet}><Text style={s.sheetTitle}>Set up your farm</Text><Field label="FARM NAME" value={name} onChangeText={setName} placeholder="e.g. Josdor Dairy Farm" /><Field label="LOCATION (OPTIONAL)" value={location} onChangeText={setLocation} placeholder="Town, county" /><PrimaryButton title="Create farm workspace" onPress={createFarm} /><TouchableOpacity onPress={() => setSetup(false)} style={s.cancel}><Text style={s.muted}>Cancel</Text></TouchableOpacity></View></View></Modal>
  </ScrollView>;
}

function Livestock({ farmId, animals, reload }: any) {
  const [visible, setVisible] = useState(false);
  const [tag, setTag] = useState(''); const [name, setName] = useState(''); const [breed, setBreed] = useState('');
  const [sex, setSex] = useState<'female' | 'male'>('female'); const [busy, setBusy] = useState(false);
  async function save() {
    if (!farmId) return Alert.alert('Set up your farm first', 'Create a farm workspace from Overview.');
    if (!tag.trim()) return Alert.alert('Tag number required', 'Every animal needs a unique tag number.');
    setBusy(true);
    const { error } = await supabase.from('josdor_animals').insert({ farm_id: farmId, tag_number: tag.trim(), name: name.trim() || null, breed: breed.trim() || null, sex, species: 'cattle' });
    setBusy(false);
    if (error) return Alert.alert('Could not save animal', error.message);
    setVisible(false); setTag(''); setName(''); setBreed(''); reload();
  }
  return <ScrollView contentContainerStyle={s.page}>
    <View style={s.header}><View><Text style={s.eyebrow}>HERD MANAGEMENT</Text><Text style={s.pageTitle}>Livestock</Text><Text style={s.muted}>{animals.length} registered animals</Text></View><TouchableOpacity style={s.smallButton} onPress={() => setVisible(true)}><Text style={s.smallButtonText}>＋ Add</Text></TouchableOpacity></View>
    {!animals.length ? <View style={s.emptyCard}><Text style={{ fontSize: 40 }}>🐄</Text><Text style={s.cardTitle}>No animals registered yet</Text><Text style={s.mutedCenter}>Add your first animal to start its lifetime record.</Text><PrimaryButton title="Register first animal" onPress={() => setVisible(true)} /></View> :
      animals.map((animal: Animal) => <View key={animal.id} style={s.listCard}><View style={s.animalIcon}><Text style={{ fontSize: 22 }}>🐄</Text></View><View style={{ flex: 1 }}><Text style={s.listTitle}>{animal.name || animal.tag_number}</Text><Text style={s.listSub}>{animal.tag_number} · {animal.breed || 'Breed not set'} · {animal.sex || 'Sex not set'}</Text></View><Text style={s.statusPill}>{animal.status}</Text></View>)}
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}><View style={s.overlay}><View style={s.sheet}><Text style={s.sheetTitle}>Register an animal</Text><Field label="UNIQUE TAG NUMBER *" value={tag} onChangeText={setTag} placeholder="e.g. JD-001" autoCapitalize="characters" /><Field label="ANIMAL NAME" value={name} onChangeText={setName} placeholder="Optional name" /><Field label="BREED" value={breed} onChangeText={setBreed} placeholder="e.g. Friesian" /><Text style={s.fieldLabel}>SEX</Text><View style={s.choiceRow}><Choice label="Female" active={sex === 'female'} onPress={() => setSex('female')} /><Choice label="Male" active={sex === 'male'} onPress={() => setSex('male')} /></View><PrimaryButton title={busy ? 'Saving…' : 'Save animal'} onPress={save} disabled={busy} /><TouchableOpacity onPress={() => setVisible(false)} style={s.cancel}><Text style={s.muted}>Cancel</Text></TouchableOpacity></View></View></Modal>
  </ScrollView>;
}

function MilkScreen({ farmId, animals, milkToday, pending, reload }: any) {
  const [selected, setSelected] = useState<string | null>(null);
  const [session, setSession] = useState<'morning' | 'midday' | 'evening'>('morning');
  const [quantity, setQuantity] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    const amount = Number(quantity);
    if (!farmId || !selected) return Alert.alert('Select an animal', 'Choose the cow whose milk you are recording.');
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('Enter quantity', 'Milk quantity must be greater than zero litres.');
    setBusy(true);
    const { data: auth } = await supabase.auth.getUser();
    const payload = { farm_id: farmId, animal_id: selected, recorded_on: new Date().toISOString().slice(0, 10), session, quantity_litres: amount, recorded_by: auth.user?.id ?? null };
    const network = await NetInfo.fetch();
    if (!network.isConnected || network.isInternetReachable === false) {
      await queueMilk(payload); setBusy(false); setQuantity('');
      Alert.alert('Saved on this device', 'This milk entry is queued and will sync when internet returns.');
      reload(); return;
    }
    const { error } = await supabase.from('josdor_milk_records').insert(payload);
    setBusy(false);
    if (error) return Alert.alert('Could not save milk record', error.message);
    setQuantity(''); reload(); Alert.alert('Milk recorded', 'Your production entry has been saved.');
  }
  return <ScrollView contentContainerStyle={s.page}>
    <Text style={s.eyebrow}>DAILY PRODUCTION</Text><Text style={s.pageTitle}>Milk records</Text><Text style={s.muted}>Record each cow's morning, midday and evening yield.</Text>
    <View style={s.hero}><Text style={s.heroEyebrow}>TODAY'S RECORDED MILK</Text><Text style={s.heroValue}>{milkToday.toLocaleString('en-KE', { maximumFractionDigits: 1 })} <Text style={s.heroUnit}>L</Text></Text><Text style={s.heroSub}>Across all milk records</Text></View>
    <Text style={s.fieldLabel}>SELECT ANIMAL</Text>
    <View style={s.animalGrid}>{animals.filter((a: Animal) => a.status === 'active').map((a: Animal) => <TouchableOpacity key={a.id} onPress={() => setSelected(a.id)} style={[s.animalChoice, selected === a.id && s.animalChoiceActive]}><Text style={[s.animalChoiceTag, selected === a.id && s.choiceWhite]}>{a.tag_number}</Text><Text style={[s.animalChoiceName, selected === a.id && s.choiceWhite]}>{a.name || 'Cow'}</Text></TouchableOpacity>)}</View>
    {!animals.length && <Text style={s.muted}>Register livestock first to record milk.</Text>}
    <Text style={s.fieldLabel}>MILKING SESSION</Text><View style={s.choiceRow}>{(['morning', 'midday', 'evening'] as const).map(x => <Choice key={x} label={x[0].toUpperCase() + x.slice(1)} active={session === x} onPress={() => setSession(x)} />)}</View>
    <Field label="QUANTITY (LITRES)" value={quantity} onChangeText={setQuantity} placeholder="0.0" keyboardType="decimal-pad" />
    <PrimaryButton title={busy ? 'Saving…' : 'Save milk record'} onPress={save} disabled={busy} />
    <View style={s.syncCard}><View style={{ flex: 1 }}><Text style={s.secureTitle}>{pending} pending offline record(s)</Text><Text style={s.listSub}>Records stay on this device until synced.</Text></View><TouchableOpacity onPress={async () => { const r = await syncQueue(); reload(); Alert.alert('Sync complete', r.synced + ' synced · ' + r.pending + ' pending'); }} style={s.syncButton}><Text style={s.syncText}>Sync now</Text></TouchableOpacity></View>
  </ScrollView>;
}

function TasksScreen({ farmId, tasks, reload }: any) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  async function add() {
    if (!farmId) return Alert.alert('Set up your farm first', 'Create a farm workspace from Overview.');
    if (!title.trim()) return Alert.alert('Task title required', 'Enter a short activity description.');
    setBusy(true); const { error } = await supabase.from('josdor_tasks').insert({ farm_id: farmId, title: title.trim() }); setBusy(false);
    if (error) return Alert.alert('Could not create task', error.message);
    setTitle(''); reload();
  }
  async function complete(id: string) {
    const { error } = await supabase.from('josdor_tasks').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', id);
    if (error) Alert.alert('Update failed', error.message); else reload();
  }
  return <ScrollView contentContainerStyle={s.page}>
    <Text style={s.eyebrow}>DAILY OPERATIONS</Text><Text style={s.pageTitle}>Farm tasks</Text><Text style={s.muted}>Keep routine work visible and accountable.</Text>
    <View style={s.formCard}><Text style={s.cardTitle}>Add a task</Text><TextInput value={title} onChangeText={setTitle} placeholder="e.g. Clean the milking parlour" style={s.input} /><PrimaryButton title={busy ? 'Saving…' : '＋ Add task'} onPress={add} disabled={busy} /></View>
    <Text style={s.sectionTitle}>Open activities · {tasks.length}</Text>
    {tasks.length === 0 ? <View style={s.emptyCard}><Text style={{ fontSize: 30 }}>✓</Text><Text style={s.cardTitle}>All clear</Text><Text style={s.mutedCenter}>No open tasks. Add an activity when work needs tracking.</Text></View> : tasks.map((t: Task) => <View key={t.id} style={s.listCard}><View style={{ flex: 1 }}><Text style={s.listTitle}>{t.title}</Text><Text style={s.statusPending}>PENDING</Text></View><TouchableOpacity onPress={() => complete(t.id)} style={s.syncButton}><Text style={s.syncText}>Done</Text></TouchableOpacity></View>)}
  </ScrollView>;
}

function MoreScreen({ email, onSignOut }: any) {
  const modules = [
    ['🩺', 'Animal health', 'Vaccinations, treatments and withdrawal periods'],
    ['♡', 'Breeding & reproduction', 'Heat, insemination and calving records'],
    ['🌾', 'Feeds & nutrition', 'Feed usage, costs and stock levels'],
    ['▤', 'Finance & accounting', 'Income, expenditure, budgets and savings'],
    ['🧾', 'Sales & customers', 'Milk sales, invoices and customer balances'],
    ['◉', 'M-PESA payments', 'Payment recording and reconciliation'],
    ['▦', 'Inventory & stores', 'Supplies, stock movement and expiry alerts'],
    ['♙', 'Employees & vets', 'Staff, duties, attendance and vet contacts'],
    ['▧', 'Reports & analytics', 'Production, herd and financial reports'],
    ['⌂', 'Farm branches', 'Manage multiple farm locations'],
    ['⚙', 'Settings & permissions', 'Team access and farm preferences']
  ];
  return <ScrollView contentContainerStyle={s.page}><Text style={s.eyebrow}>JOSDOR WORKSPACE</Text><Text style={s.pageTitle}>All modules</Text><Text style={s.muted}>{email}</Text>
    {modules.map(([icon, title, desc]) => <TouchableOpacity key={title} style={s.moduleRow} onPress={() => Alert.alert(title, 'This module is in the implementation roadmap. Its full workflow and database structures will be delivered in the next build stages.')}><View style={s.moduleIcon}><Text style={{ fontSize: 20 }}>{icon}</Text></View><View style={{ flex: 1 }}><Text style={s.listTitle}>{title}</Text><Text style={s.listSub}>{desc}</Text></View><Text style={s.chevron}>›</Text></TouchableOpacity>)}
    <Text style={s.version}>JOSDOR FARM · VERSION 1.0.0</Text><TouchableOpacity style={s.signOut} onPress={onSignOut}><Text style={{ color: C.red, fontWeight: '900' }}>Sign out</Text></TouchableOpacity>
  </ScrollView>;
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
  authPage: { flex: 1, backgroundColor: C.forest }, authContent: { flexGrow: 1, justifyContent: 'center', padding: 22, paddingTop: 30, paddingBottom: 30 },
  authBrand: { alignItems: 'center', marginBottom: 28 }, panel: { backgroundColor: '#fff', borderRadius: 24, padding: 22, gap: 13 }, panelTitle: { fontSize: 23, fontWeight: '900', color: C.ink }, muted: { color: C.muted, fontSize: 12 }, mutedCenter: { color: C.muted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  authFooter: { color: '#A8C9B3', textAlign: 'center', fontSize: 9, letterSpacing: 2, marginTop: 22, fontWeight: '700' }, link: { color: C.forest2, fontWeight: '800', fontSize: 12 },
  page: { padding: 19, paddingBottom: 35, gap: 15 }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  eyebrow: { color: C.green, fontSize: 10, fontWeight: '900', letterSpacing: 1.6 }, pageTitle: { fontSize: 27, fontWeight: '900', color: C.forest, marginTop: 3 },
  avatar: { width: 45, height: 45, borderRadius: 16, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }, avatarText: { fontSize: 22, color: C.forest, fontWeight: '900' },
  hero: { backgroundColor: C.forest, borderRadius: 22, padding: 20, gap: 5 }, heroEyebrow: { color: '#B9D9C2', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  heroValue: { color: '#fff', fontSize: 37, fontWeight: '900', marginTop: 6 }, heroUnit: { fontSize: 16, color: '#C7E2CE' }, heroSub: { color: '#D5E8DA', fontSize: 12 },
  heroFooter: { borderTopWidth: 1, borderTopColor: '#416B54', marginTop: 13, paddingTop: 11, flexDirection: 'row', justifyContent: 'space-between' }, heroFoot: { color: '#B9D9C2', fontSize: 10, fontWeight: '700' },
  statRow: { flexDirection: 'row', gap: 11 }, statCard: { flex: 1, backgroundColor: '#fff', borderRadius: 17, padding: 14, borderWidth: 1, borderColor: C.line, gap: 6 },
  statTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, statHint: { fontSize: 9, color: C.muted }, statValue: { fontSize: 26, fontWeight: '900', color: C.forest }, statLabel: { fontSize: 11, color: C.muted, fontWeight: '700' },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: C.ink, marginTop: 2 }, quickRow: { flexDirection: 'row', gap: 9 }, quick: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 12, minHeight: 88, justifyContent: 'space-between' },
  quickIcon: { fontSize: 21, color: C.green, fontWeight: '900' }, quickLabel: { fontSize: 10, color: C.ink, fontWeight: '800' }, secureNote: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: C.mint, borderRadius: 14, padding: 13 },
  secureTitle: { color: C.forest, fontSize: 12, fontWeight: '900' }, secureCopy: { color: C.muted, fontSize: 10, marginTop: 3 }, emptyCard: { backgroundColor: '#fff', padding: 24, borderRadius: 21, alignItems: 'center', gap: 12, marginTop: 20, borderColor: C.line, borderWidth: 1 },
  cardTitle: { color: C.forest, fontWeight: '900', fontSize: 18 }, smallButton: { backgroundColor: C.green, paddingHorizontal: 15, paddingVertical: 12, borderRadius: 12 }, smallButtonText: { color: '#fff', fontWeight: '900' },
  listCard: { backgroundColor: '#fff', borderRadius: 15, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: C.line },
  animalIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }, listTitle: { fontWeight: '900', color: C.ink, fontSize: 13 }, listSub: { color: C.muted, fontSize: 10, marginTop: 4 },
  statusPill: { backgroundColor: C.mint, color: C.green, borderRadius: 20, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontWeight: '900', textTransform: 'uppercase' },
  fieldLabel: { color: C.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, input: { borderWidth: 1, borderColor: C.line, backgroundColor: C.cream, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 13, color: C.ink, fontSize: 14 },
  primary: { backgroundColor: C.green, padding: 15, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, primaryText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  tabBar: { height: 66, paddingTop: 7, paddingBottom: 7, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', justifyContent: 'space-around' }, tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabGlyph: { fontSize: 22, color: '#8A978E', fontWeight: '700' }, tabGlyphActive: { color: C.green }, tabLabel: { fontSize: 9, color: '#8A978E', fontWeight: '700' }, tabLabelActive: { color: C.green },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'flex-end' }, sheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 21, gap: 12, paddingBottom: 28 }, sheetTitle: { fontSize: 21, fontWeight: '900', color: C.forest },
  cancel: { alignItems: 'center', padding: 8 }, choiceRow: { flexDirection: 'row', gap: 8 }, choice: { flex: 1, padding: 12, borderRadius: 11, borderWidth: 1, borderColor: C.line, alignItems: 'center', backgroundColor: '#fff' }, choiceActive: { backgroundColor: C.green, borderColor: C.green }, choiceText: { color: C.muted, fontWeight: '800', fontSize: 11 }, choiceWhite: { color: '#fff' },
  animalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, animalChoice: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 11, padding: 10, minWidth: '30%' }, animalChoiceActive: { backgroundColor: C.green, borderColor: C.green }, animalChoiceTag: { color: C.forest, fontWeight: '900', fontSize: 12 }, animalChoiceName: { color: C.muted, fontSize: 10, marginTop: 3 },
  syncCard: { backgroundColor: C.mint, borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 9 }, syncButton: { backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 }, syncText: { color: C.green, fontWeight: '900', fontSize: 11 },
  formCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 17, padding: 14, gap: 11 }, statusPending: { color: C.amber, fontSize: 9, fontWeight: '900', marginTop: 7 },
  moduleRow: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 11 }, moduleIcon: { width: 41, height: 41, borderRadius: 12, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }, chevron: { fontSize: 24, color: C.muted },
  version: { textAlign: 'center', color: C.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginTop: 8 }, signOut: { padding: 13, alignItems: 'center', borderWidth: 1, borderColor: '#EBCACA', borderRadius: 12 }
});
