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

// Authentication tokens use a separate alias from drafts and private messages.
final class SessionVault {
 private static final String SLOT="sealedSession106", LEGACY="session";
 private static final String ALIAS="neartalk.login.106";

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

 private static String open(String envelope) throws Exception {
  String[] pieces=envelope.split(":",2);
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
  cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(pieces[0],Base64.NO_WRAP)));
  cipher.updateAAD(ALIAS.getBytes(StandardCharsets.UTF_8));
  String text=new String(cipher.doFinal(Base64.decode(pieces[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
  if(!text.matches("[a-f0-9]{64}"))throw new java.io.IOException();
  return text;
 }
 static synchronized boolean write(SharedPreferences p,String token){
  try{
   if(token==null||!token.matches("[a-f0-9]{64}"))return false;
   Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
   cipher.init(Cipher.ENCRYPT_MODE,key());
   cipher.updateAAD(ALIAS.getBytes(StandardCharsets.UTF_8));
   byte[] body=cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
   String value=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(body,Base64.NO_WRAP);
   if(!token.equals(open(value)))return false;
   return p.edit().putString(SLOT,value).remove(LEGACY).remove("sessionExit").commit();
  }catch(Exception unavailable){cached=null;return false;}
 }
 static synchronized String read(SharedPreferences p){
  try{
   if(p.contains(SLOT))return open(p.getString(SLOT,""));
   String previous=p.getString(LEGACY,null);
   return previous!=null&&write(p,previous)?previous:null;
  }catch(Exception unavailable){cached=null;return null;}
 }
 static synchronized boolean clearCurrent(SharedPreferences p,String original,int result){
  if(original==null||!original.equals(read(p)))return false;
  return p.edit().remove(SLOT).remove(LEGACY).putInt("sessionExit",result).commit();
 }
}
