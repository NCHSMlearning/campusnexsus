import React, { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { supabase } from '../lib/supabase';

type Institution = {
  institution_id: string;
  institution_name?: string | null;
  school_code: string | number;
  logo_url?: string | null;
};

type Props = { onVerified: (institution: Institution) => void };

export default function InstitutionGateScreen({ onVerified }: Props) {
  const [code, setCode] = useState('');
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function verify() {
    if (busy) return;
    const cleanCode = code.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase().slice(0, 12);
    if (!/^[A-Z0-9][A-Z0-9-]{0,11}$/.test(cleanCode)) {
      setError(true);
      setMessage('Enter your institution code using the code provided by your institution.');
      return;
    }
    setBusy(true);
    setMessage('Verifying your institution securely…');
    setError(false);
    setInstitution(null);
    try {
      const { data, error: rpcError } = await supabase.rpc(
        'resolve_institution_registration_context',
        { p_code: cleanCode, p_host: null },
      );
      if (rpcError) throw rpcError;
      const row = (Array.isArray(data) ? data[0] : data) as Institution | null;
      if (!row?.institution_id || !row?.school_code) {
        throw new Error('That code was not recognised or the institution is inactive.');
      }
      setInstitution(row);
      setMessage('Institution verified. Continue to secure sign-in.');
      setError(false);
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : 'Verification failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.screen}>
        <View style={styles.brandMark}><Text style={styles.markText}>CN</Text></View>
        <Text style={styles.brand}>Campus <Text style={styles.brandAccent}>Nexus</Text></Text>
        <Text style={styles.tagline}>Your institution. Your learning. One connected campus.</Text>

        <View style={styles.card}>
          <View style={styles.eyebrowRow}><View style={styles.dot}/><Text style={styles.eyebrow}>SECURE CAMPUS ACCESS</Text></View>
          <Text style={styles.heading}>Welcome to your campus</Text>
          <Text style={styles.copy}>Enter your institution code to connect to your campus workspace.</Text>

          <Text style={styles.label}>Institution code</Text>
          <TextInput
            accessibilityLabel="Institution code"
            value={code}
            onChangeText={value => { setCode(value.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase().slice(0, 12)); setMessage(''); setInstitution(null); }}
            keyboardType="default"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
            placeholder="Enter institution code"
            placeholderTextColor="#7892A9"
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={verify}
          />
          <Pressable accessibilityRole="button" disabled={busy} onPress={verify} style={({pressed}) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}>
            {busy ? <ActivityIndicator color="#fff"/> : <Text style={styles.buttonText}>Verify institution  →</Text>}
          </Pressable>
          {!!message && <Text accessibilityLiveRegion="polite" style={[styles.message, error && styles.error]}>{message}</Text>}
          {!!institution && (
            <View style={styles.institution}>
              <View style={styles.institutionIcon}><Text style={styles.institutionInitial}>{(institution.institution_name || 'C').slice(0,1).toUpperCase()}</Text></View>
              <View style={styles.institutionText}>
                <Text style={styles.institutionName}>{institution.institution_name || 'Your institution'}</Text>
                <Text style={styles.institutionCode}>Institution code {institution.school_code}</Text>
              </View>
              <Text style={styles.check}>✓</Text>
            </View>
          )}
          {!!institution && (
            <Pressable style={styles.button} onPress={() => onVerified(institution)}>
              <Text style={styles.buttonText}>Continue to sign in  →</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.footer}>Secure institutional access · Powered by Campus Nexus</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex:{flex:1},
  screen:{flex:1,backgroundColor:'#061A30',paddingHorizontal:22,justifyContent:'center'},
  brandMark:{width:70,height:70,borderRadius:22,alignSelf:'center',alignItems:'center',justifyContent:'center',backgroundColor:'#EAF5FC',borderWidth:2,borderColor:'#57C8ED',marginBottom:14},
  markText:{fontSize:25,fontWeight:'900',color:'#0B4265'},
  brand:{textAlign:'center',fontSize:30,fontWeight:'900',letterSpacing:-1,color:'#fff'},
  brandAccent:{color:'#62C4EF'},
  tagline:{textAlign:'center',fontSize:12,lineHeight:18,color:'#B9D1E4',marginTop:7,marginBottom:27},
  card:{padding:23,borderRadius:25,backgroundColor:'#0B2D4B',borderWidth:1,borderColor:'#A9D9F033'},
  eyebrowRow:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:13},
  dot:{width:7,height:7,borderRadius:4,backgroundColor:'#45DBC2'},
  eyebrow:{fontSize:10,letterSpacing:1.5,fontWeight:'800',color:'#80E0DC'},
  heading:{fontSize:23,fontWeight:'800',color:'#fff',letterSpacing:-.5},
  copy:{fontSize:13,lineHeight:20,color:'#C0D5E7',marginTop:8,marginBottom:23},
  label:{fontSize:12,fontWeight: '700',color:'#E2EFF9',marginBottom:9},
  input:{height:56,borderRadius:14,borderWidth:1,borderColor:'#9BC8E566',backgroundColor:'#061C32',paddingHorizontal:16,color:'#fff',fontSize:20,fontWeight:'800',letterSpacing:5},
  button:{height:54,borderRadius:14,backgroundColor:'#128DBB',alignItems:'center',justifyContent:'center',marginTop:15},
  buttonText:{fontSize:14,fontWeight:'800',color:'#fff'},
  pressed:{opacity:.85,transform:[{scale:.99}]},
  disabled:{opacity:.6},
  message:{fontSize:12,lineHeight:18,color:'#9EE8D8',marginTop:12},
  error:{color:'#FFB5B5'},
  institution:{flexDirection:'row',alignItems:'center',gap:11,padding:12,marginTop:14,borderRadius:14,backgroundColor:'#FFFFFF0D',borderWidth:1,borderColor:'#B9E8FF28'},
  institutionIcon:{width:42,height:42,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#EAF5FC'},
  institutionInitial:{fontSize:18,fontWeight:'900',color:'#0B4265'},
  institutionText:{flex:1},
  institutionName:{fontSize:13,fontWeight:'800',color:'#fff'},
  institutionCode:{fontSize:10,color:'#B6CCDF',marginTop:3},
  check:{fontSize:20,color:'#45DBC2',fontWeight:'900'},
  footer:{textAlign:'center',fontSize:10,color:'#91ABC2',marginTop:20},
});
