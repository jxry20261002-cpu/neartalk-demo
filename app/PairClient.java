package app.neartalk.preview;
import java.io.*;
import java.net.*;
import javax.net.ssl.*;
import java.security.*;
import java.security.cert.*;
public final class PairClient {
 static class Pin implements X509TrustManager {
  final byte[] pin=new byte[32];
  Pin(String value){for(int i=0;i<32;i++)pin[i]=(byte)Integer.parseInt(value.substring(i*2,i*2+2),16);}
  public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
  public void checkClientTrusted(X509Certificate[] c,String t)throws CertificateException{throw new CertificateException();}
  public void checkServerTrusted(X509Certificate[] c,String t)throws CertificateException{
   if(c==null||c.length==0)throw new CertificateException();
   c[0].checkValidity();
   try{
    if(!MessageDigest.isEqual(pin,MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded())))throw new CertificateException("pin");
   }catch(NoSuchAlgorithmException ex){throw new CertificateException(ex);}
  }
 }
 static HttpsURLConnection connection(String code,String path,String method)throws Exception{
  if(code==null||!code.startsWith(GateConfig.BASE)||!code.matches("NT9:([0-9]{1,3}\\.){3}[0-9]{1,3}:[a-f0-9]{64}:[a-f0-9]{32}"))throw new IOException();
  String[] a=code.split(":");
  InetAddress ip=InetAddress.getByName(a[1]);
  if(!ip.getHostAddress().equals(a[1])||ip.isLoopbackAddress()||ip.isAnyLocalAddress()||ip.isLinkLocalAddress()||ip.isSiteLocalAddress()||ip.isMulticastAddress())throw new IOException();
  SSLContext ctx=SSLContext.getInstance("TLS");
  ctx.init(null,new TrustManager[]{new Pin(a[2])},null);
  HttpsURLConnection h=(HttpsURLConnection)new URL("https://"+a[1]+":8443"+path).openConnection(Proxy.NO_PROXY);
  h.setSSLSocketFactory(ctx.getSocketFactory());
  h.setInstanceFollowRedirects(false);h.setUseCaches(false);
  h.setRequestMethod(method);h.setConnectTimeout(5000);h.setReadTimeout(6000);
  h.setRequestProperty("Content-Type","application/json");
  h.setRequestProperty("X-NearTalk-Test-Key",GateConfig.KEY);
  h.setRequestProperty("Authorization","Bearer "+a[3]);
  return h;
 }
 static String request(String code,String body)throws Exception{
  if(body==null||body.length()>200000)throw new IOException();
  HttpsURLConnection h=connection(code,"/v9","POST");
  h.setDoOutput(true);
  try{
   byte[] b=body.getBytes("UTF-8");h.setFixedLengthStreamingMode(b.length);
   try(OutputStream o=h.getOutputStream()){o.write(b);}
   int s=h.getResponseCode();
   if(s!=200)return String.valueOf(s);
   ByteArrayOutputStream out=new ByteArrayOutputStream();
   try(InputStream in=h.getInputStream()){
    byte[] buf=new byte[8192];int i;
    while((i=in.read(buf))!=-1){out.write(buf,0,i);if(out.size()>1000000)throw new IOException();}
   }
   return out.toString("UTF-8");
  }finally{h.disconnect();}
 }
}
