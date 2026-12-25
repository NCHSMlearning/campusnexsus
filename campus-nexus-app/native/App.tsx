import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, View, Pressable } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import type { User } from '@supabase/supabase-js';
import InstitutionGateScreen from './src/screens/InstitutionGateScreen';
import NativeLoginScreen, { NativeInstitution, NativeProfile } from './src/screens/NativeLoginScreen';
import { supabase } from './src/lib/supabase';

type Account = { user: User; profile: NativeProfile };
const INSTITUTION_KEY = 'cn-native-institution-context';
const MFA_KEY_PREFIX = 'cn-native-mfa-verified:';

export default function App() {
  const [institution, setInstitution] = useState<NativeInstitution | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) return;
        const { data: userData, error: userError } = await supabase.auth.getUser();
        const user = userData.user;
        if (userError || !user) throw new Error('Saved session is no longer valid.');

        // A password-only session must never bypass a pending authenticator challenge.
        const verified = await SecureStore.getItemAsync(MFA_KEY_PREFIX + user.id);
        if (verified !== 'verified') throw new Error('Additional sign-in verification is required.');

        const savedInstitution = await SecureStore.getItemAsync(INSTITUTION_KEY);
        if (!savedInstitution) throw new Error('Select your institution and sign in again.');
        const selectedInstitution = JSON.parse(savedInstitution) as NativeInstitution;

        const { data: profile, error: profileError } = await supabase
          .from('consolidated_user_profiles_table')
          .select('user_id,email,full_name,role,status,login_enabled,institution_id,program,department,two_factor_enabled')
          .eq('user_id', user.id)
          .maybeSingle();
        if (profileError || !profile || profile.user_id !== user.id) {
          throw new Error('Your Campus Nexus profile could not be verified.');
        }
        if (!['approved', 'active'].includes(String(profile.status || '').toLowerCase()) ||
            profile.login_enabled === false) {
          throw new Error('Your account is no longer authorised to sign in.');
        }

        const [{ data: memberships, error: membershipError }, { data: isSuper, error: superError }] = await Promise.all([
          supabase.from('institution_users').select('institution_id,role,status')
            .eq('user_id', user.id).eq('role', 'institution_admin').eq('status', 'active'),
          supabase.rpc('is_current_user_superadmin'),
        ]);
        const isSuperadmin = !superError && (isSuper === true || isSuper?.is_superadmin === true);
        const activeAdmin = !membershipError && Array.isArray(memberships) ? memberships[0] : null;
        if (isSuperadmin) profile.role = 'superadmin';
        else if (activeAdmin) {
          profile.role = 'institution_admin';
          profile.institution_id = activeAdmin.institution_id;
        }
        const role = String(profile.role || '').toLowerCase();
        if (!['superadmin', 'super_admin'].includes(role) &&
            profile.institution_id !== selectedInstitution.institution_id) {
          throw new Error('Your saved session does not belong to the selected institution.');
        }
        if (!active) return;
        setInstitution(selectedInstitution);
        setAccount({ user, profile: profile as NativeProfile });
      } catch {
        await supabase.auth.signOut({ scope: 'local' });
        const saved = await SecureStore.getItemAsync(INSTITUTION_KEY);
        if (saved) {
          try {
            const selected = JSON.parse(saved) as NativeInstitution;
            if (active) setInstitution(selected);
          } catch { /* discard invalid saved context */ }
        }
      } finally {
        if (active) setRestoring(false);
      }
    }
    void restoreSession();
    return () => { active = false; };
  }, []);

  async function handleAuthenticated(next: Account) {
    if (institution) {
      await SecureStore.setItemAsync(INSTITUTION_KEY, JSON.stringify(institution));
    }
    await SecureStore.setItemAsync(MFA_KEY_PREFIX + next.user.id, 'verified');
    setAccount(next);
  }

  async function signOut() {
    const userId = account?.user.id;
    await supabase.auth.signOut({ scope: 'local' });
    if (userId) await SecureStore.deleteItemAsync(MFA_KEY_PREFIX + userId);
    await SecureStore.deleteItemAsync(INSTITUTION_KEY);
    setAccount(null);
    setInstitution(null);
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor="#061A30"/>
      <SafeAreaView style={styles.safe} edges={['top','right','bottom','left']}>
        {restoring ? (
          <View style={styles.loading}>
            <View style={styles.brandMark}><Text style={styles.markText}>CN</Text></View>
            <Text style={styles.brand}>Campus <Text style={styles.accent}>Nexus</Text></Text>
            <ActivityIndicator color="#62C4EF" style={{marginTop:22}}/>
            <Text style={styles.loadingText}>Securing your campus session…</Text>
          </View>
        ) : account ? (
          <View style={styles.dashboard}>
            <Text style={styles.eyebrow}>CAMPUS NEXUS · SECURE SESSION</Text>
            <Text style={styles.title}>Welcome, {account.profile.full_name || 'Campus Nexus user'}</Text>
            <Text style={styles.copy}>{institution?.institution_name || 'Your institution'}</Text>
            <View style={styles.roleCard}>
              <Text style={styles.roleLabel}>YOUR VERIFIED ACCESS</Text>
              <Text style={styles.role}>{String(account.profile.role || 'student').replace(/_/g,' ').toUpperCase()}</Text>
              {!!account.profile.program && <Text style={styles.copy}>{account.profile.program}</Text>}
            </View>
            <Text style={styles.note}>Your secure account is connected. Native role dashboards and campus services are being migrated in the next stage.</Text>
            <Pressable style={styles.signOut} onPress={signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>
          </View>
        ) : institution ? (
          <NativeLoginScreen institution={institution} onAuthenticated={handleAuthenticated} onBack={() => setInstitution(null)}/>
        ) : <InstitutionGateScreen onVerified={setInstitution}/>}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#061A30'},
  loading:{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'#061A30'},
  brandMark:{width:62,height:62,borderRadius:19,alignItems:'center',justifyContent:'center',backgroundColor:'#EAF5FC',borderWidth:2,borderColor:'#57C8ED',marginBottom:14},
  markText:{fontSize:23,fontWeight:'900',color:'#0B4265'},
  brand:{fontSize:28,fontWeight:'900',letterSpacing:-1,color:'#fff'},
  accent:{color:'#62C4EF'},
  loadingText:{fontSize:12,color:'#B9D1E4',marginTop:12},
  dashboard:{flex:1,justifyContent:'center',padding:26,backgroundColor:'#061A30'},
  eyebrow:{fontSize:10,letterSpacing:1.4,fontWeight:'800',color:'#83D8E9',textAlign:'center'},
  title:{fontSize:27,fontWeight:'900',color:'#fff',textAlign:'center',marginTop:18},
  copy:{fontSize:14,lineHeight:21,color:'#B9D1E4',textAlign:'center',marginTop:10},
  roleCard:{padding:22,borderRadius:20,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033',marginTop:28,alignItems:'center'},
  roleLabel:{fontSize:10,fontWeight:'800',letterSpacing:1.2,color:'#83D8E9'},
  role:{fontSize:20,fontWeight:'900',color:'#fff',marginTop:10},
  note:{fontSize:12,lineHeight:19,color:'#AFC6D8',textAlign:'center',marginTop:22},
  signOut:{height:52,borderRadius:14,backgroundColor:'#128DBB',alignItems:'center',justifyContent:'center',marginTop:28},
  signOutText:{fontSize:14,fontWeight:'800',color:'#fff'},
});
