import React, { useState } from 'react';
import { StatusBar, StyleSheet, Text, View, Pressable } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import InstitutionGateScreen from './src/screens/InstitutionGateScreen';
import NativeLoginScreen, { NativeInstitution, NativeProfile } from './src/screens/NativeLoginScreen';
import { supabase } from './src/lib/supabase';

type Account = { user: { id: string; email?: string }; profile: NativeProfile };

export default function App() {
  const [institution, setInstitution] = useState<NativeInstitution | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  async function signOut() {
    await supabase.auth.signOut({ scope: 'local' });
    setAccount(null);
    setInstitution(null);
  }
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor="#061A30"/>
      <SafeAreaView style={styles.safe} edges={['top','right','bottom','left']}>
        {account ? (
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
          <NativeLoginScreen institution={institution} onAuthenticated={setAccount} onBack={() => setInstitution(null)}/>
        ) : <InstitutionGateScreen onVerified={setInstitution}/>}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#061A30'},
  dashboard:{flex:1,justifyContent:'center',padding:26,backgroundColor:'#061A30'},
  eyebrow:{fontSize:10,letterSpacing:1.4,fontWeight: '800',color:'#83D8E9',textAlign:'center'},
  title:{fontSize:27,fontWeight:'900',color:'#fff',textAlign:'center',marginTop:18},
  copy:{fontSize:14,lineHeight:21,color:'#B9D1E4',textAlign:'center',marginTop:10},
  roleCard:{padding:22,borderRadius:20,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033',marginTop:28,alignItems:'center'},
  roleLabel:{fontSize:10,fontWeight:'800',letterSpacing:1.2,color:'#83D8E9'},
  role:{fontSize:20,fontWeight:'900',color:'#fff',marginTop:10},
  note:{fontSize:12,lineHeight:19,color:'#AFC6D8',textAlign:'center',marginTop:22},
  signOut:{height:52,borderRadius:14,backgroundColor:'#128DBB',alignItems:'center',justifyContent:'center',marginTop:28},
  signOutText:{fontSize:14,fontWeight: '800',color:'#fff'},
});
