import React, { useState } from 'react';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { User } from '@supabase/supabase-js';
import InstitutionGateScreen from './src/screens/InstitutionGateScreen';
import NativeLoginScreen, { NativeInstitution, NativeProfile } from './src/screens/NativeLoginScreen';
import NativeWorkspaceScreen from './src/screens/NativeWorkspaceScreen';
import NativePortalSelectionScreen, { type NativeDestination } from './src/screens/NativePortalSelectionScreen';
import { supabase } from './src/lib/supabase';

type Account = { user: User; profile: NativeProfile };

export default function App() {
  const [institution, setInstitution] = useState<NativeInstitution | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [destination, setDestination] = useState<NativeDestination | null>(null);

  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    setAccount(null);
    setInstitution(null);
    setDestination(null);
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor="#061A30"/>
      <SafeAreaView style={styles.safe} edges={['top','right','bottom','left']}>
        {account ? (
          <NativeWorkspaceScreen
            user={account.user}
            profile={account.profile}
            institution={institution!}
            initialTab={destination || 'home'}
            onSignOut={() => { void signOut().catch(() => undefined); }}
          />
        ) : institution ? (
          <NativeLoginScreen institution={institution} onAuthenticated={setAccount} onBack={() => setInstitution(null)}/>
        ) : (
          <InstitutionGateScreen onVerified={setInstitution}/>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:'#061A30'}});
