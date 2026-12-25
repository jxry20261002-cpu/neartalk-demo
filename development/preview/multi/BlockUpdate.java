package app.neartalk.lab04;

import java.io.*;
import java.security.MessageDigest;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

// Independently authenticated records bound peak memory to one block.
// A partial download only contains complete records. The APK digest and Android
// signer are always checked again, including after resuming an existing file.
final class BlockUpdate {
 static final int BLOCK=512*1024, MAX=64*1024*1024, OVERHEAD=28;
 final int size,wire;
 final String sha;
 final File partial;
 BlockUpdate(File dir,int size,int wire,String sha)throws IOException{
  if(size<=0||size>MAX||wire!=size+OVERHEAD*((size+BLOCK-1)/BLOCK)||!sha.matches("[a-f0-9]{64}"))
   throw new IOException("Invalid update metadata");
  this.size=size;this.wire=wire;this.sha=sha;
  partial=new File(dir,"lab-v2-"+sha+".part");
 }
 int start()throws IOException{
  long n=partial.length();
  if(n>size)n=0;
  if(n!=size)n-=n%BLOCK;
  if(n!=partial.length())try(RandomAccessFile f=new RandomAccessFile(partial,"rw")){f.setLength(n);}
  return (int)n;
 }
 int offset(int n){return n==size?wire:n+OVERHEAD*(n/BLOCK);}
 interface Progress {void report(int done)throws IOException;}
 void receive(InputStream source,InputStream secret,int from,Progress progress)throws Exception{
  if(from!=start())throw new IOException();
  byte[] key=new byte[32];new DataInputStream(secret).readFully(key);
  SecretKeySpec aes=new SecretKeySpec(key,"AES");
  DataInputStream in=new DataInputStream(source);
  byte[] record=new byte[BLOCK+OVERHEAD];
  try(RandomAccessFile out=new RandomAccessFile(partial,"rw")){
   out.seek(from);
   while(from<size){
    int count=Math.min(BLOCK,size-from),length=count+OVERHEAD;
    for(int pos=0;pos<length;){
     int n=in.read(record,pos,Math.min(length-pos,32768));
     if(n<=0)throw new EOFException();
     pos+=n;progress.report(from+Math.min(pos,count));
    }
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE,aes,new GCMParameterSpec(128,record,0,12));
    c.updateAAD((sha+":"+from).getBytes(java.nio.charset.StandardCharsets.US_ASCII));
    byte[] plain=c.doFinal(record,12,length-12);
    if(plain.length!=count)throw new IOException();
    out.write(plain);from+=count;
   }
  }
 }
 void checkDigest()throws Exception{
  MessageDigest d=MessageDigest.getInstance("SHA-256");
  try(InputStream in=new FileInputStream(partial)){
   byte[] buf=new byte[32768];int n;
   while((n=in.read(buf))!=-1)d.update(buf,0,n);
  }
  StringBuilder hex=new StringBuilder();
  for(byte b:d.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));
  if(partial.length()!=size||!sha.equals(hex.toString())){
   partial.delete();throw new IOException("Invalid update digest");
  }
 }
}
