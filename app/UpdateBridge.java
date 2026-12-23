package app.neartalk.preview;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import java.io.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;
import java.security.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public final class UpdateBridge {
 private final Activity a;
 private final AtomicBoolean busy=new AtomicBoolean(false);
 private long pendingInstallCode=0;
 private volatile long lastAutoCheck=0;
 private static final long MAX=8*1024*1024;
 private String session()throws Exception{
  String s=new Vault(a).read();
  if(!s.startsWith(GateConfig.BASE)||s.length()!=GateConfig.BASE.length()+32)throw new IOException("请先登录");
  return s;
 }
 UpdateBridge(Activity a){this.a=a;}
 private void ui(Runnable r){a.runOnUiThread(()->{if(!a.isDestroyed()&&!a.isFinishing())r.run();});}
 private void message(String s){ui(()->Toast.makeText(a,s,Toast.LENGTH_LONG).show());}
 private long code(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
 private long installed()throws Exception{return code(a.getPackageManager().getPackageInfo(a.getPackageName(),0));}
 private static String hex(byte[] b){StringBuilder out=new StringBuilder();for(byte x:b)out.append(String.format(Locale.ROOT,"%02x",x&255));return out.toString();}
 private Set<String> signers(PackageInfo p)throws Exception{
  android.content.pm.Signature[] ss=Build.VERSION.SDK_INT>=28?p.signingInfo.getApkContentsSigners():p.signatures;
  if(ss==null||ss.length==0)throw new IOException("签名缺失");
  Set<String> set=new HashSet<>();
  for(android.content.pm.Signature s:ss)set.add(hex(MessageDigest.getInstance("SHA-256").digest(s.toByteArray())));
  return set;
 }
 private boolean verify(File f,long expectedCode)throws Exception{
  PackageManager pm=a.getPackageManager();
  int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
  PackageInfo p=pm.getPackageArchiveInfo(f.getAbsolutePath(),flags);
  return p!=null&&a.getPackageName().equals(p.packageName)&&code(p)==expectedCode&&code(p)>installed()&&signers(p).equals(signers(pm.getPackageInfo(a.getPackageName(),flags)));
 }
 @JavascriptInterface public void check(boolean manual){
  long now=android.os.SystemClock.elapsedRealtime();
  if(!manual&&lastAutoCheck>0&&now-lastAutoCheck<60000)return;
  if(!busy.compareAndSet(false,true))return;
  if(!manual)lastAutoCheck=now;
  new Thread(()->{
   try{
    String token=session();
    String raw=PairClient.request(token,"{\"version\":12,\"op\":\"release\"}");
    if(!raw.startsWith("{"))throw new IOException("版本服务暂不可用");
    JSONObject j=new JSONObject(raw);
    if(!j.optBoolean("available")||j.optLong("code")<=installed()){if(manual)message("已是最新版本");return;}
    long c=j.getLong("code"),size=j.getLong("size");
    String ver=j.getString("name"),sha=j.getString("sha256");
    if(c>Integer.MAX_VALUE||size<1||size>MAX||!ver.matches("[0-9]+\\.[0-9]+\\.[0-9]+")||!sha.matches("[a-f0-9]{64}"))throw new IOException("版本信息异常");
    ui(()->{if(!NoticeState.active)return;new AlertDialog.Builder(a).setTitle("发现新版本 "+ver)
     .setMessage(j.optString("notes","新版可用")+"\n\n安装包 "+Math.round(size/1024.0)+" KB，覆盖安装保留账号和数据。")
     .setNegativeButton("稍后更新",null).setPositiveButton("立即更新",(d,w)->download(token,c,size,sha)).show();});
   }catch(Exception e){if(manual)message("检查更新失败，请登录并确认服务器已升级");}
   finally{busy.set(false);}
  }).start();
 }
 private void download(String token,long c,long length,String sha){
  if(!busy.compareAndSet(false,true))return;
  ProgressDialog pd=new ProgressDialog(a);pd.setTitle("正在下载新版");pd.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);pd.setMax(100);pd.setCancelable(false);pd.show();
  File tmp=new File(a.getCacheDir(),"update-download.apk"),target=UpdateFileProvider.apk(a);
  new Thread(()->{
   HttpsURLConnection h=null;
   try{
    if(!token.equals(session()))throw new IOException();
    h=PairClient.connection(token,"/release/apk","GET");
    h.setRequestProperty("X-NearTalk-Release-SHA",sha);
    h.setReadTimeout(15000);
    if(h.getResponseCode()!=200||h.getContentLengthLong()!=length)throw new IOException();
    MessageDigest md=MessageDigest.getInstance("SHA-256");
    long done=0;
    try(InputStream in=h.getInputStream();FileOutputStream out=new FileOutputStream(tmp)){
     byte[] b=new byte[16384];int n;
     while((n=in.read(b))!=-1){done+=n;if(done>length)throw new IOException();md.update(b,0,n);out.write(b,0,n);final int percent=(int)(done*100/length);ui(()->pd.setProgress(percent));}
    }
    if(done!=length||!sha.equals(hex(md.digest()))||!verify(tmp,c)||!token.equals(session()))throw new IOException("安装包校验未通过");
    if(target.exists()&&!target.delete())throw new IOException();
    if(!tmp.renameTo(target))throw new IOException();
    ui(()->{pd.dismiss();offerInstall(c);});
   }catch(Exception e){message("下载或校验失败，请重新检查更新");ui(()->pd.dismiss());}
   finally{if(h!=null)h.disconnect();tmp.delete();busy.set(false);}
  }).start();
 }
 void resumeInstall(){
  if(pendingInstallCode<=0)return;
  long c=pendingInstallCode;pendingInstallCode=0;
  if(a.getPackageManager().canRequestPackageInstalls()){
   try{if(verify(UpdateFileProvider.apk(a),c))offerInstall(c);else message("安装包校验失败，请重新下载");}catch(Exception e){message("安装包校验失败，请重新下载");}
  }else message("未授权安装新版，可稍后重新检查更新");
 }
 private void offerInstall(long c){
  if(!NoticeState.active)return;
  if(!a.getPackageManager().canRequestPackageInstalls()){
   new AlertDialog.Builder(a).setTitle("允许安装新版").setMessage("首次更新需在系统设置中允许 NearTalk 安装应用。授权后返回 NearTalk 即可继续安装。")
    .setNegativeButton("取消",null).setPositiveButton("前往授权",(d,w)->{try{pendingInstallCode=c;a.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())));}catch(Exception e){message("请到系统设置允许 NearTalk 安装应用");}}).show();return;
  }
  try{
   Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateFileProvider.URI,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
   a.startActivity(i);
  }catch(Exception e){message("系统安装器不可用，请重新检查更新");}
 }
 @JavascriptInterface public boolean canPublish(){try(InputStream in=a.getAssets().open("release-test.apk")){return true;}catch(Exception e){return false;}}
 @JavascriptInterface public void publish(String code){
  if(code==null||!code.matches("[0-9]{10}")||!canPublish()||!busy.compareAndSet(false,true))return;
  message("正在上传测试版，请保持 App 打开");
  new Thread(()->{
   HttpsURLConnection h=null;
   try{
    byte[] payload;
    try(InputStream in=a.getAssets().open("release-test.apk");ByteArrayOutputStream out=new ByteArrayOutputStream()){
     byte[] b=new byte[16384];int n;while((n=in.read(b))!=-1){out.write(b,0,n);if(out.size()>MAX)throw new IOException();}payload=out.toByteArray();
    }
    h=PairClient.connection(session(),"/release/upload","POST");h.setRequestProperty("Content-Type","application/vnd.android.package-archive");h.setRequestProperty("X-NearTalk-Publish-Code",code);h.setReadTimeout(20000);h.setDoOutput(true);h.setFixedLengthStreamingMode(payload.length);
    try(OutputStream o=h.getOutputStream()){o.write(payload);}
    if(h.getResponseCode()!=200)throw new IOException();
    message("0.9.8 已发布，正在检查更新");
    ui(()->new android.os.Handler(a.getMainLooper()).postDelayed(()->check(true),400));
   }catch(Exception e){message("发布失败：请确认服务端已激活、授权码未过期");}
   finally{if(h!=null)h.disconnect();busy.set(false);}
  }).start();
 }
}
