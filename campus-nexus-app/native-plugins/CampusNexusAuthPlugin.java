package co.ke.campusnexus.app;

import android.content.SharedPreferences;
import android.content.Intent;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.concurrent.Executor;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;

@CapacitorPlugin(name = "CampusNexusAuth")
public class CampusNexusAuthPlugin extends Plugin {
  private static final String PREF="cn_native_auth_v1", ALIAS="CampusNexusAuthKey";
  private SharedPreferences prefs;
  private SharedPreferences prefs(){ if(prefs==null)prefs=getContext().getSharedPreferences(PREF,0); return prefs; }

  private SecretKey key() throws Exception {
    KeyStore ks=KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
    if(ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry)ks.getEntry(ALIAS,null)).getSecretKey();
    KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
    kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setRandomizedEncryptionRequired(true).build());
    return kg.generateKey();
  }
  private String seal(String value) throws Exception {
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE,key());
    byte[] iv=c.getIV(), enc=c.doFinal(value.getBytes(StandardCharsets.UTF_8));
    return Base64.encodeToString(iv,Base64.NO_WRAP)+":"+Base64.encodeToString(enc,Base64.NO_WRAP);
  }
  private String open(String value) throws Exception {
    String[] p=value.split(":",2); Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(p[0],Base64.NO_WRAP)));
    return new String(c.doFinal(Base64.decode(p[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
  }
  @PluginMethod public void capability(PluginCall call) {
    int can=BiometricManager.from(getContext()).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
    JSObject out=new JSObject(); out.put("available",can==BiometricManager.BIOMETRIC_SUCCESS);
    out.put("reason",can); out.put("hasPin",prefs().contains("pin")); out.put("hasSession",prefs().contains("session")); out.put("biometricEnabled",prefs().getBoolean("biometricEnabled",false));
    call.resolve(out);
  }
  @PluginMethod public void enrollPin(PluginCall call) {
    String pin=call.getString("pin");
    if(pin==null||!pin.matches("[0-9]{4}")){call.reject("PIN must contain exactly four digits.");return;}
    try {
      byte[] salt=new byte[16]; new SecureRandom().nextBytes(salt);
      PBEKeySpec spec=new PBEKeySpec(pin.toCharArray(),salt,210000,256);
      byte[] hash=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); spec.clearPassword();
      prefs().edit().putString("pinSalt",Base64.encodeToString(salt,Base64.NO_WRAP))
        .putString("pin",Base64.encodeToString(hash,Base64.NO_WRAP)).putInt("pinFailures",0).putLong("pinLockedUntil",0).apply();
      JSObject out=new JSObject();out.put("saved",true);call.resolve(out);
    } catch(Exception e){call.reject("Secure PIN enrollment failed.",e);}
  }
  @PluginMethod public void verifyPin(PluginCall call) {
    String pin=call.getString("pin"); if(pin==null||!pin.matches("[0-9]{4}")){call.reject("Enter your four-digit PIN.");return;}
    try {
      long until=prefs().getLong("pinLockedUntil",0);
      if(System.currentTimeMillis()<until){call.reject("PIN is temporarily locked. Try again later.");return;}
      String saved=prefs().getString("pin",null),saltText=prefs().getString("pinSalt",null);
      if(saved==null||saltText==null){call.reject("No PIN is enrolled on this device.");return;}
      PBEKeySpec spec=new PBEKeySpec(pin.toCharArray(),Base64.decode(saltText,Base64.NO_WRAP),210000,256);
      byte[] hash=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();spec.clearPassword();
      boolean ok=java.security.MessageDigest.isEqual(hash,Base64.decode(saved,Base64.NO_WRAP));
      if(ok)prefs().edit().putInt("pinFailures",0).putLong("unlockGrantUntil",System.currentTimeMillis()+60000L).apply();
      else {int n=prefs().getInt("pinFailures",0)+1;SharedPreferences.Editor ed=prefs().edit().putInt("pinFailures",n);if(n>=5)ed.putLong("pinLockedUntil",System.currentTimeMillis()+15*60*1000L);ed.apply();}
      JSObject out=new JSObject();out.put("verified",ok);out.put("remainingAttempts",Math.max(0,5-prefs().getInt("pinFailures",0)));call.resolve(out);
    } catch(Exception e){call.reject("PIN verification failed.",e);}
  }
  @PluginMethod public void setBiometricEnabled(PluginCall call) {
    boolean enabled=call.getBoolean("enabled",false);
    if(enabled&&BiometricManager.from(getContext()).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)!=BiometricManager.BIOMETRIC_SUCCESS){call.reject("This device does not have an enrolled strong biometric.");return;}
    prefs().edit().putBoolean("biometricEnabled",enabled).apply();JSObject out=new JSObject();out.put("enabled",enabled);call.resolve(out);
  }
  @PluginMethod public void authenticateBiometric(PluginCall call) {
    if(!prefs().getBoolean("biometricEnabled",false)){call.reject("Fingerprint unlock has not been enabled.");return;}
    if(BiometricManager.from(getContext()).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)!=BiometricManager.BIOMETRIC_SUCCESS){call.reject("Fingerprint authentication is unavailable.");return;}
    Executor executor=ContextCompat.getMainExecutor(getContext());
    BiometricPrompt prompt=new BiometricPrompt(getActivity(),executor,new BiometricPrompt.AuthenticationCallback(){
      @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){prefs().edit().putLong("unlockGrantUntil",System.currentTimeMillis()+60000L).apply();JSObject out=new JSObject();out.put("authenticated",true);call.resolve(out);}
      @Override public void onAuthenticationError(int code,CharSequence msg){call.reject(msg==null?"Biometric authentication cancelled.":msg.toString());}
      @Override public void onAuthenticationFailed(){ /* allow native prompt to retry */ }
    });
    prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle("Campus Nexus")
      .setSubtitle("Verify your fingerprint to unlock your account").setNegativeButtonText("Use PIN")
      .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG).build());
  }
  @PluginMethod public void saveSession(PluginCall call) {
    String refresh=call.getString("refreshToken");
    if(refresh==null) refresh=call.getString("refresh_token");
    if(refresh==null) refresh=call.getString("token");
    if(refresh!=null) refresh=refresh.trim();
    if(refresh==null||refresh.length()<20){call.reject("Secure sign-in did not provide a valid Supabase refresh token. Please retry password sign-in.");return;}
    try{prefs().edit().putString("session",seal(refresh)).apply();JSObject out=new JSObject();out.put("saved",true);call.resolve(out);}
    catch(Exception e){call.reject("Could not securely store the session.",e);}
  }
  @PluginMethod public void getSavedSession(PluginCall call) {
    try{long grant=prefs().getLong("unlockGrantUntil",0);if(System.currentTimeMillis()>grant){call.reject("Verify your PIN or fingerprint before restoring the saved session.");return;}prefs().edit().remove("unlockGrantUntil").apply();String value=prefs().getString("session",null);JSObject out=new JSObject();out.put("refreshToken",value==null?null:open(value));call.resolve(out);}
    catch(Exception e){call.reject("Stored session could not be decrypted.",e);}
  }
  @PluginMethod public void clearSession(PluginCall call) { prefs().edit().remove("session").remove("unlockGrantUntil").apply();JSObject out=new JSObject();out.put("cleared",true);call.resolve(out); }
  @PluginMethod public void clear(PluginCall call) {
    prefs().edit().clear().apply();JSObject out=new JSObject();out.put("cleared",true);call.resolve(out);
  }

  @PluginMethod public void openNativeWorkspace(PluginCall call) {
    String accessToken=call.getString("accessToken");
    String userId=call.getString("userId");
    if(accessToken==null||accessToken.length()<20||userId==null||userId.isBlank()){
      call.reject("The authenticated Campus Nexus account context is incomplete."); return;
    }
    try {
      Intent intent=new Intent(getActivity(),NativeHomeActivity.class);
      intent.putExtra("campus_nexus_access_token",accessToken);
      intent.putExtra("campus_nexus_user_id",userId);
      intent.putExtra("campus_nexus_role",call.getString("role","student"));
      intent.putExtra("campus_nexus_user_name",call.getString("fullName","Welcome"));
      intent.putExtra("campus_nexus_institution_name",call.getString("institutionName","Campus Nexus"));
      intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_NEW_TASK);
      getActivity().startActivity(intent);
      getActivity().finish();
      JSObject result=new JSObject(); result.put("opened",true); call.resolve(result);
    } catch(Exception error) { call.reject("Could not open the native Campus Nexus workspace.",error); }
  }

}
