package app.neartalk.preview;
import android.content.*;
import android.security.keystore.*;
import android.util.Base64;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
final class Vault {
 private final SharedPreferences prefs;
 Vault(Context context){prefs=context.getSharedPreferences("near09",0);}
 private SecretKey key()throws Exception{
  KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
  if(store.containsAlias("near09"))return (SecretKey)store.getKey("near09",null);
  KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");
  g.init(new KeyGenParameterSpec.Builder("near09",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
  return g.generateKey();
 }
 synchronized void save(String s)throws Exception{
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
  String v=Base64.encodeToString(c.getIV(),2)+"."+Base64.encodeToString(c.doFinal(s.getBytes("UTF-8")),2);
  if(!prefs.edit().putString("link",v).commit())throw new java.io.IOException();
 }
 synchronized String read()throws Exception{
  String v=prefs.getString("link","");if(v.isEmpty())return "";
  String[] a=v.split("[.]");
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
  c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(a[0],2)));
  return new String(c.doFinal(Base64.decode(a[1],2)),"UTF-8");
 }
}
