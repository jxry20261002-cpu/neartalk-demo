package app.neartalk.lab04;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;

import android.widget.Toast;
import java.io.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;

import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public final class UpdateBridge {
 private final Main a;
 UpdateBridge(Main a){this.a=a;}
 private final AtomicBoolean busy=new AtomicBoolean(false);
 private long pendingInstallCode=0;
 private volatile long lastAutoCheck=0;
 private String session(){String token=SessionVault.read(a.prefs);return token==null?"":token;}
 private HttpsURLConnection connect(String path,String token)throws Exception{
  HttpsURLConnection h=(HttpsURLConnection)new URL("https://"+Main.HOST+":18443"+path).openConnection();
  h.setSSLSocketFactory(a.factory);h.setInstanceFollowRedirects(false);h.setUseCaches(false);
  h.setConnectTimeout(6000);h.setReadTimeout(15000);h.setRequestProperty("Accept-Encoding","identity");
  if(!token.isEmpty())h.setRequestProperty("Authorization","Bearer "+token);
  return h;
 }
 private void ui(Runnable r){a.runOnUiThread(()->{if(!a.isDestroyed()&&!a.isFinishing())r.run();});}
 private void message(String s){ui(()->Toast.makeText(a,s,Toast.LENGTH_LONG).show());}
 private long code(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
 private long installed()throws Exception{return code(a.getPackageManager().getPackageInfo(a.getPackageName(),0));}
 private Set<String> signers(PackageInfo p)throws Exception{
  android.content.pm.Signature[] ss=Build.VERSION.SDK_INT>=28?p.signingInfo.getApkContentsSigners():p.signatures;
  if(ss==null||ss.length==0)throw new IOException("签名缺失");
  Set<String> set=new HashSet<>();
  for(android.content.pm.Signature s:ss)set.add(s.toCharsString());
  return set;
 }
 private boolean verify(File f,long expectedCode)throws Exception{
  PackageManager pm=a.getPackageManager();
  int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
  PackageInfo p=pm.getPackageArchiveInfo(f.getAbsolutePath(),flags);
  return p!=null&&a.getPackageName().equals(p.packageName)&&code(p)==expectedCode&&code(p)>installed()&&signers(p).equals(signers(pm.getPackageInfo(a.getPackageName(),flags)));
 }
 void check(boolean manual){
  if(Main.visible!=a||pendingInstallCode!=0)return;
  long now=android.os.SystemClock.elapsedRealtime();
  if(!manual&&lastAutoCheck>0&&now-lastAutoCheck<900000)return;
  if(!busy.compareAndSet(false,true)){if(manual)message("正在检查或下载，请稍候");return;}
  lastAutoCheck=now;
  new Thread(()->{
   HttpsURLConnection h=null;
   try{
    h=connect("/lab/v2/version","");
    if(h.getResponseCode()!=200||h.getContentLengthLong()<1||h.getContentLengthLong()>2048)throw new IOException();
    byte[] raw=new byte[h.getContentLength()];
    try(DataInputStream in=new DataInputStream(h.getInputStream())){in.readFully(raw);}
    JSONObject j=new JSONObject(new String(raw,"UTF-8"));
    long c=j.getLong("code");
    long current=installed();
    if(c<=current){if(manual)message("已是最新内测版 · "+a.getPackageManager().getPackageInfo(a.getPackageName(),0).versionName);return;}
    String token=session();
    if(token.isEmpty()){if(manual)message("发现新版，请先加入聊天室再点更新");return;}
    if(c>Integer.MAX_VALUE||j.getInt("format")!=2)throw new IOException();
    if("arm64-v8a".equals(j.optString("abi"))&&!Arrays.asList(Build.SUPPORTED_ABIS).contains("arm64-v8a")){
     if(manual)message("此内测版仅适用于 64 位 ARM 设备");return;
    }
    BlockUpdate update=new BlockUpdate(a.getCacheDir(),j.getInt("size"),j.getInt("wire"),j.getString("sha256"));
    String amount=String.format(Locale.ROOT,"%.1f MB",update.wire/1048576d);
    String action=update.partial.length()>0?"继续更新":"立即更新";
    String note=j.optString("notes","改进内测体验");
    ui(()->{if(Main.visible!=a)return;new AlertDialog.Builder(a).setTitle("NearTalk 内测版更新")
     .setMessage(note+"\n\n下载 "+amount+"，安装时请确认更新，保留原有数据。")
     .setNegativeButton("稍后",null).setPositiveButton(action,(d,w)->download(token,c,update)).show();});
   }catch(Exception e){if(manual)message("检查失败，请确认已连接测试服");}
   finally{if(h!=null)h.disconnect();busy.set(false);}
  }).start();
 }
 private static final AtomicBoolean downloading=new AtomicBoolean();
 private void download(String token,long c,BlockUpdate update){
  if(!busy.compareAndSet(false,true))return;
  if(!downloading.compareAndSet(false,true)){busy.set(false);message("更新正在下载");return;}
  AtomicBoolean pause=new AtomicBoolean();
  ProgressDialog pd=new ProgressDialog(a);pd.setTitle("正在下载内测版");pd.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
  pd.setMax(100);pd.setCancelable(false);
  pd.setButton(DialogInterface.BUTTON_NEGATIVE,"暂停",(d,w)->pause.set(true));pd.show();
  new Thread(()->{
   File tmp=null;
   try{
    File[] old=a.getCacheDir().listFiles();
    if(old!=null)for(File f:old)if(f.getName().matches("lab-v2-[0-9a-f]{64}[.]part")&&!f.equals(update.partial))f.delete();
    if(a.getCacheDir().getUsableSpace()<update.size-update.start()+4L*1024*1024){
     message("手机存储空间不足，清理后再点检查更新");return;
    }
    int[] last={-1};
    for(int attempt=0;update.start()<update.size;attempt++){
     if(pause.get()||!token.equals(session()))throw new IOException();
     HttpsURLConnection h=null;
     try{
      int start=update.start(),offset=update.offset(start);
      h=connect("/lab/v2/update/"+update.sha,token);
      h.setReadTimeout(30000);
      if(offset>0)h.setRequestProperty("Range","bytes="+offset+"-");
      int status=h.getResponseCode();
      if(status==401){message("登录已过期，请重新登录后更新");return;}
      if(status!=(offset==0?200:206)||h.getContentLengthLong()!=update.wire-offset||
        (offset>0&&!("bytes "+offset+"-"+(update.wire-1)+"/"+update.wire).equals(h.getHeaderField("Content-Range"))))
       throw new IOException();
      try(InputStream in=h.getInputStream();InputStream key=a.getAssets().open("lab-update.bin")){
       update.receive(in,key,start,done->{
        if(pause.get()||!token.equals(session())||a.isDestroyed())throw new IOException();
        int pct=(int)(done*99L/update.size);
        if(pct!=last[0]){last[0]=pct;ui(()->pd.setProgress(pct));}
       });
      }
     }catch(IOException e){
      if(attempt>=2||pause.get()||!token.equals(session())||a.isDestroyed())throw e;
      Thread.sleep(700L*(attempt+1));
     }finally{if(h!=null)h.disconnect();}
    }
    if(pause.get()||!token.equals(session()))throw new IOException();
    ui(()->pd.setTitle("正在校验安装包"));
    update.checkDigest();
    tmp=File.createTempFile("lab-update-",".apk",a.getCacheDir());
    if(!update.partial.renameTo(tmp)||!verify(tmp,c)||!token.equals(session())||pause.get()||!tmp.renameTo(UpdateFileProvider.apk(a)))throw new IOException();
    ui(()->{pd.dismiss();if(Main.visible==a)offerInstall(c);else pendingInstallCode=c;});
   }catch(Exception e){message(pause.get()?"已暂停，再点检查更新即可继续":"下载或校验失败，请重新检查更新");}
   finally{if(tmp!=null)tmp.delete();ui(()->pd.dismiss());downloading.set(false);busy.set(false);}
  },"nt-update").start();
 }
 void resumeInstall(){
  if(pendingInstallCode<=0)return;
  long c=pendingInstallCode;pendingInstallCode=0;
  if(a.getPackageManager().canRequestPackageInstalls()){
   try{if(verify(UpdateFileProvider.apk(a),c))offerInstall(c);else message("安装包校验失败，请重新下载");}catch(Exception e){message("安装包校验失败，请重新下载");}
  }else message("未授权安装新版，可稍后重新检查更新");
 }
 private void offerInstall(long c){
  if(Main.visible!=a)return;
  if(!a.getPackageManager().canRequestPackageInstalls()){
   new AlertDialog.Builder(a).setTitle("允许安装新版").setMessage("首次更新需在系统设置中允许 NearTalk 安装应用。授权后返回 NearTalk 即可继续安装。")
    .setNegativeButton("取消",null).setPositiveButton("前往授权",(d,w)->{try{pendingInstallCode=c;a.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())));}catch(Exception e){message("请到系统设置允许 NearTalk 安装应用");}}).show();return;
  }
  try{
   Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateFileProvider.URI,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
   a.startActivity(i);
  }catch(Exception e){message("系统安装器不可用，请重新检查更新");}
 }
}
