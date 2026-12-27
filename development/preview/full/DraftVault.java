package app.neartalk.lab04;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

// Only unsent text. Bind ciphertext to both the logged-in session and the
// conversation. No plaintext fallback on devices with unavailable Keystore.
final class DraftVault {
 private static final String ALIAS="neartalk.drafts.53";
 private static final long TTL=7L*86400000;
 private static SecretKey cached;
 private static SecretKey key() throws Exception {
  if(cached!=null)return cached;
  KeyStore store=KeyStore.getInstance("AndroidKeyStore");
  store.load(null);
  if(store.containsAlias(ALIAS))return cached=(SecretKey)store.getKey(ALIAS,null);
  KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
  gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
   .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
  return cached=gen.generateKey();
 }
 static SharedPreferences store(Context c){return c.getSharedPreferences("compose53",0);}
 static synchronized void clear(Context c){store(c).edit().clear().apply();}
 static synchronized String access(Context c,String peer,String value){
  if(peer==null||!peer.matches("[dq][1-9][0-9]{0,5}|r[12]|r[1-9][0-9]{5}")||(value!=null&&value.length()>(peer.startsWith("q")?16384:4096)))return "";
  String session=c.getSharedPreferences("device",0).getString("session",null);
  if(session==null)return "";
  SharedPreferences p=store(c);
  if("".equals(value)){p.edit().remove(peer).apply();return "";}
  try{
   String raw=p.getString(peer,"");
   if(value==null&&raw.isEmpty())return "";
   Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
   byte[] aad=(peer+":"+session).getBytes(StandardCharsets.UTF_8);
   if(value!=null){
    cipher.init(Cipher.ENCRYPT_MODE,key());
    cipher.updateAAD(aad);
    byte[] body=cipher.doFinal((System.currentTimeMillis()+":"+value).getBytes(StandardCharsets.UTF_8));
    SharedPreferences.Editor edit=p.edit().putString(peer,Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(body,Base64.NO_WRAP));
    if(peer.startsWith("q"))return edit.commit()?"ok":"";
    edit.apply();
   }else{
    String[] parts=raw.split(":",2);
    cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
    cipher.updateAAD(aad);
    String text=new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
    int idx=text.indexOf(':');
    long age=System.currentTimeMillis()-Long.parseLong(text.substring(0,idx));
    if(age>=0&&age<TTL)return text.substring(idx+1);
    p.edit().remove(peer).apply();
   }
  }catch(Exception unavailable){ /* Keep the in-memory draft only. */ }
  return "";
 }
}
