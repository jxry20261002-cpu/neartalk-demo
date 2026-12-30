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

// Store only the wrapped OpenPGP key and the verified pair codes for each
// conversation. No plaintext fallback on devices with unavailable Keystore.
final class IdentityVault {
 private static final String ALIAS="neartalk.identity.104";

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
 static SharedPreferences store(Context c,int uid){return c.getSharedPreferences("private104-"+uid,0);}
 static synchronized void clear(Context c,int uid){store(c,uid).edit().clear().commit();}
 static synchronized String access(Context c,int uid,String name,String value){
  if(name==null||!name.matches("identity|p[1-9][0-9]{0,5}"))return null;
  SharedPreferences p=store(c,uid);
  try{
   String raw=p.getString(name,"");
   if(value==null&&raw.isEmpty())return "";
   Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
   byte[] aad=("nt104:"+uid+":"+name).getBytes(StandardCharsets.UTF_8);
   if(value!=null){
    if(!raw.isEmpty()||value.length()>4096||value.isEmpty())return null;
    cipher.init(Cipher.ENCRYPT_MODE,key());cipher.updateAAD(aad);
    byte[] body=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
    String encoded=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(body,Base64.NO_WRAP);
    return p.edit().putString(name,encoded).commit()?"ok":null;
   }
   String[] parts=raw.split(":",2);
   cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
   cipher.updateAAD(aad);
   return new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
  }catch(Exception unavailable){return null;}
 }
}
