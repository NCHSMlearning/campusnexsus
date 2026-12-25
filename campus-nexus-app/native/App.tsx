import React, { useState } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import InstitutionGateScreen from './src/screens/InstitutionGateScreen';

type Institution = {
  institution_id: string;
  institution_name?: string | null;
  school_code: string | number;
  logo_url?: string | null;
};

export default function App() {
  const [institution, setInstitution] = useState<Institution | null>(null);
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor="#061A30"/>
      <SafeAreaView style={styles.safe} edges={['top','right','bottom','left']}>
        {institution
          ? <View style={styles.placeholder}>
              <Text style={styles.title}>{institution.institution_name || 'Your institution'}</Text>
              <Text style={styles.copy}>Native sign-in is the next migration screen. Your institution has been verified.</Text>
              <Text style={styles.code}>Institution {institution.school_code}</Text>
            </View>
          : <InstitutionGateScreen onVerified={setInstitution}/>}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#061A30'},
  placeholder:{flex:1,justifyContent:'center',padding:28,backgroundColor:'#061A30'},
  title:{fontSize:25,fontWeight:'900',color:'#fff',textAlign:'center'},
  copy:{fontSize:14,lineHeight:21,color:'#B9D1E4',textAlign:'center',marginTop:12},
  code:{fontSize:12,color:'#62C4EF',textAlign:'center',marginTop:15,fontWeight:'800'},
});
