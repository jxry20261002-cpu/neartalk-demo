package app.neartalk.preview;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import java.io.*;
public class MainActivity extends Activity {
 WebView web;
 PairBridge pairBridge;
 UpdateBridge updater;
 android.location.LocationManager lm;
 android.location.LocationListener listener;
 final android.os.Handler handler=new android.os.Handler(android.os.Looper.getMainLooper());
 final Runnable timeout=()->finishLocation(null);
 private void finishLocation(android.location.Location loc){
  handler.removeCallbacks(timeout);
  if(listener!=null&&lm!=null)lm.removeUpdates(listener);listener=null;
  if(!resumed||isDestroyed())return;
  String cell=loc==null?"null":"["+Math.round(loc.getLatitude()*100)+","+Math.round(loc.getLongitude()*100)+"]";
  web.evaluateJavascript("window.gotCell&&gotCell("+cell+")",null);
 }
 private void locate(){
  if(listener!=null||!resumed)return;
  if(checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)!=0){
   requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION},91);return;
  }
  lm=(android.location.LocationManager)getSystemService(LOCATION_SERVICE);
  // A recent, coarse system fix avoids waiting for a new fix on every launch.
  try{
   android.location.Location best=null;
   for(String p:lm.getProviders(true)){
    android.location.Location l=lm.getLastKnownLocation(p);
    if(l!=null&&android.os.SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos()>=0&&android.os.SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos()<120000000000L&&l.getAccuracy()<3000&&(best==null||l.getElapsedRealtimeNanos()>best.getElapsedRealtimeNanos()))best=l;
   }
   if(best!=null){finishLocation(best);return;}
  }catch(Exception ignored){}
  listener=new android.location.LocationListener(){
   public void onLocationChanged(android.location.Location l){if(listener==this)finishLocation(l);}
   public void onProviderDisabled(String p){}
   public void onProviderEnabled(String p){}
   public void onStatusChanged(String p,int i,Bundle b){}
  };
  try{
   boolean ok=false;
   for(String p:new String[]{"network","fused","gps"}){
    try{if(lm.isProviderEnabled(p)){lm.requestSingleUpdate(p,listener,getMainLooper());ok=true;}}catch(Exception ignore){}
   }
   if(ok)handler.postDelayed(timeout,20000);else finishLocation(null);
  }catch(Exception ex){finishLocation(null);}
 }
 public void onRequestPermissionsResult(int r,String[] p,int[] g){
  super.onRequestPermissionsResult(r,p,g);
  if(r==92&&permissionPending){
   permissionPending=false;
   if(g.length>0&&g[0]==0)handler.postDelayed(()->enableNotice(),350);
   else{notice("未允许通知，仍可正常聊天");notifyStatus();}
  }
  if(r==93){String id=voicePermissionId;voicePermissionId="";voiceState(id,g.length>0&&g[0]==0?"ready":"denied");}
  if(r==91)handler.postDelayed(()->{if(g.length>0&&g[0]==0)locate();else finishLocation(null);},450);
 }
 public class Geo {
  @JavascriptInterface public void road(int id,double lat,double lon){
   if(Math.abs(lat)>90||Math.abs(lon)>180)return;
   new Thread(()->{
    String name="";
    try{
     android.location.Geocoder gc=new android.location.Geocoder(MainActivity.this,java.util.Locale.SIMPLIFIED_CHINESE);
     java.util.List<android.location.Address> list=gc.getFromLocation(Math.round(lat*100)/100.0,Math.round(lon*100)/100.0,1);
     if(list!=null&&!list.isEmpty()){
      android.location.Address a=list.get(0);
      String street=a.getThoroughfare();
      if(street==null)street=a.getSubLocality();
      String district=a.getSubAdminArea();
      if(street!=null)name=(district==null?"":district+" ")+street;
     }
    }catch(Exception ignored){}
    String label=org.json.JSONObject.quote(name);
    runOnUiThread(()->{if(!isDestroyed()&&resumed)web.evaluateJavascript("window.roadResult&&roadResult("+id+","+label+")",null);});
   }).start();
  }
  @JavascriptInterface public boolean allowed(){return checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)==0;}
  @JavascriptInterface public void once(){runOnUiThread(()->locate());}
  @JavascriptInterface public void cancel(){runOnUiThread(()->{if(listener!=null)finishLocation(null);});}
 }
 android.media.MediaRecorder voiceRecorder;
 File voiceFile;
 String voiceId="",voicePermissionId="";
 private void voiceState(String id,String state){
  if(web!=null&&!isDestroyed())web.evaluateJavascript("window.ntVoiceState&&ntVoiceState("+org.json.JSONObject.quote(id)+","+org.json.JSONObject.quote(state)+")",null);
 }
 private void beginVoice(String id){
  if(id==null||!id.matches("[0-9a-f]{32}"))return;
  if(!resumed||voiceRecorder!=null){voiceState(id,"error");return;}
  if(checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=0){
   voicePermissionId=id;voiceState(id,"permission");requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO},93);return;
  }
  voiceId=id;
  try{
   voiceFile=File.createTempFile("ntvoice-", ".m4a",getCacheDir());
   voiceRecorder=new android.media.MediaRecorder();
   voiceRecorder.setAudioSource(android.media.MediaRecorder.AudioSource.MIC);
   voiceRecorder.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4);
   voiceRecorder.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC);
   voiceRecorder.setAudioEncodingBitRate(24000);voiceRecorder.setAudioSamplingRate(16000);voiceRecorder.setAudioChannels(1);
   voiceRecorder.setMaxDuration(15000);voiceRecorder.setMaxFileSize(95000);
   voiceRecorder.setOutputFile(voiceFile.getAbsolutePath());
   voiceRecorder.setOnInfoListener((r,w,e)->{if(r==voiceRecorder&&(w==android.media.MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED||w==android.media.MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED))finishVoice(true);});
   voiceRecorder.setOnErrorListener((r,w,e)->{if(r==voiceRecorder){finishVoice(false);voiceState(id,"error");}});
   voiceRecorder.prepare();voiceRecorder.start();voiceState(id,"recording");
  }catch(Exception e){finishVoice(false);voiceState(id,"error");}
 }
 private void finishVoice(boolean keep){
  android.media.MediaRecorder r=voiceRecorder;File f=voiceFile;String id=voiceId;voiceRecorder=null;voiceFile=null;voiceId="";
  if(id.isEmpty())return;
  if(r!=null){try{r.stop();}catch(Exception e){keep=false;}try{r.release();}catch(Exception ignored){}}
  try{
   if(keep&&resumed&&f!=null&&f.length()>100&&f.length()<=100000){
    byte[] bytes=new byte[(int)f.length()];try(DataInputStream in=new DataInputStream(new FileInputStream(f))){in.readFully(bytes);}
    String value=android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP);
    web.evaluateJavascript("window.ntVoiceData&&ntVoiceData("+org.json.JSONObject.quote(id)+","+org.json.JSONObject.quote(value)+")",null);
   }else if(keep)voiceState(id,"error");else voiceState(id,"idle");
  }catch(Exception e){voiceState(id,"error");}finally{if(f!=null)f.delete();}
 }
 public class VoiceBridge {
  @JavascriptInterface public void start(String id){runOnUiThread(()->beginVoice(id));}
  @JavascriptInterface public void stop(String id){runOnUiThread(()->{if(id!=null&&id.equals(voiceId))finishVoice(true);});}
  @JavascriptInterface public void cancel(String id){runOnUiThread(()->{if(id!=null&&id.equals(voiceId))finishVoice(false);});}
 }
 android.media.MediaPlayer tone;
 boolean resumed;
 volatile int noticePeer=0;
 private boolean permissionPending=false;
 private void readNoticeIntent(android.content.Intent i){
  if(i!=null){
   int peer=i.getIntExtra(NoticeState.EXTRA_PEER,0);
   if(peer>0){noticePeer=peer;i.removeExtra(NoticeState.EXTRA_PEER);}
  }
 }
 @Override public void onNewIntent(android.content.Intent i){
  super.onNewIntent(i);setIntent(i);readNoticeIntent(i);
  if(web!=null)web.evaluateJavascript("window.ntOpenNotification&&ntOpenNotification()",null);
 }
 private void notifyStatus(){
  if(web!=null&&!isDestroyed())web.evaluateJavascript("window.ntNotifyStatus&&ntNotifyStatus()",null);
 }
 private void enableNotice(){
  if(!resumed||isDestroyed())return;
  if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){
   permissionPending=true;requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},92);return;
  }
  if(!NoticeState.permitted(this)){notice("请在系统设置允许 NearTalk 消息通知");notifyStatus();return;}
  NoticeState.prefs(this).edit().putBoolean("enabled",true).apply();
  if(!NoticeState.running&&!NoticeState.start(this)){notice("后台提醒未能启动，请重新打开");}
  handler.postDelayed(()->notifyStatus(),650);
 }
 public final class NoticeBridge {
  @JavascriptInterface public boolean enabled(){return NoticeState.enabled(MainActivity.this);}
  @JavascriptInterface public boolean permitted(){return NoticeState.permitted(MainActivity.this);}
  @JavascriptInterface public boolean running(){return NoticeState.running;}
  @JavascriptInterface public void change(boolean enable){runOnUiThread(()->{
   if(enable){enableNotice();return;}
   NoticeState.prefs(MainActivity.this).edit().putBoolean("enabled",false).apply();
   NoticeState.stop(MainActivity.this);NoticeState.manager(MainActivity.this).cancel(NoticeState.MESSAGE_ID);
   notifyStatus();
  });}
  @JavascriptInterface public void sound(boolean on){NoticeState.prefs(MainActivity.this).edit().putBoolean("sound",on).apply();}
  @JavascriptInterface public boolean displayed(double latest){return NoticeState.displayed(MainActivity.this,(long)latest);}
  @JavascriptInterface public int takePeer(){int result=noticePeer;noticePeer=0;return result;}
  @JavascriptInterface public void settings(){runOnUiThread(()->{
   try{startActivity(new android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));}catch(Exception e){notice("请打开系统设置中的 NearTalk 通知");}
  });}
 }

 private void notice(String s){android.widget.Toast.makeText(this,s,android.widget.Toast.LENGTH_SHORT).show();}
 private void stopTone(){if(tone!=null){tone.release();tone=null;}}
 public final class ToneBridge {
  @JavascriptInterface public void stop(){runOnUiThread(()->stopTone());}
  @JavascriptInterface public void ring(boolean preview){runOnUiThread(()->{
   if(!resumed||isFinishing()||isDestroyed())return;
   stopTone();
   android.media.AudioManager a=(android.media.AudioManager)getSystemService(AUDIO_SERVICE);
   if(a.getRingerMode()!=android.media.AudioManager.RINGER_MODE_NORMAL||a.getStreamVolume(android.media.AudioManager.STREAM_NOTIFICATION)==0){
    notice("手机处于静音、振动或通知音量为零，请检查声音设置");return;
   }
   try(android.content.res.AssetFileDescriptor f=getAssets().openFd("NearTalk_G.wav")){
    tone=new android.media.MediaPlayer();
    tone.setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    tone.setDataSource(f.getFileDescriptor(),f.getStartOffset(),f.getLength());
    tone.setOnPreparedListener(m->{if(m==tone&&resumed)m.start();});
    tone.setOnCompletionListener(m->{if(m==tone)stopTone();});
    tone.setOnErrorListener((m,w,e)->{if(m==tone){stopTone();notice("提示音播放失败，请重新试听");}return true;});
    tone.prepareAsync();
    if(preview)notice("试听 G · 请调节通知音量，检查勿扰模式");
   }catch(Exception e){stopTone();notice("未能打开提示音 G");}
  });}
 }
 ValueCallback<android.net.Uri[]> pending;
 public void onActivityResult(int code,int result,android.content.Intent data){
  super.onActivityResult(code,result,data);
  if(code!=41||pending==null)return;
  android.net.Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
  ValueCallback<android.net.Uri[]> cb=pending;pending=null;
  cb.onReceiveValue(uri!=null&&"content".equals(uri.getScheme())?new android.net.Uri[]{uri}:null);
 }
 public void onCreate(Bundle state){
  super.onCreate(state);
  readNoticeIntent(getIntent());
  web=new WebView(this);
  android.widget.FrameLayout frame=new android.widget.FrameLayout(this);
  frame.setBackgroundColor(android.graphics.Color.WHITE);
  frame.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));
  Window window=getWindow();
  if(android.os.Build.VERSION.SDK_INT>=30){
   window.setDecorFitsSystemWindows(false);
   window.setStatusBarColor(0);
   window.setNavigationBarColor(0);
   frame.setOnApplyWindowInsetsListener((v,insets)->{
    android.graphics.Insets safe=insets.getInsetsIgnoringVisibility(
      WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
    int keyboard=insets.getInsets(WindowInsets.Type.ime()).bottom;
    v.setPadding(safe.left,safe.top,safe.right,Math.max(safe.bottom,keyboard));
    return WindowInsets.CONSUMED;
   });
  }else{
   window.setStatusBarColor(android.graphics.Color.WHITE);
   window.setNavigationBarColor(android.graphics.Color.WHITE);
   window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }
  web.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView view,ValueCallback<android.net.Uri[]> cb,FileChooserParams params){
    if(pending!=null)pending.onReceiveValue(null);
    pending=cb;
    android.content.Intent picker=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
    picker.addCategory(android.content.Intent.CATEGORY_OPENABLE);
    String[] types=params.getAcceptTypes();
    picker.setType(types.length>0&&"video/*".equals(types[0])?"video/*":"image/*");
    try{startActivityForResult(picker,41);}catch(android.content.ActivityNotFoundException e){pending=null;cb.onReceiveValue(null);}
    return true;
   }
  });
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
   public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    android.net.Uri u=r.getUrl();if("content".equals(u.getScheme()))return null;String host=u.getHost(),path=u.getPath();
    if("https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(host)&&path!=null&&path.matches("/[A-Za-z0-9_.-]+")){
     String type=path.endsWith(".wav")?"audio/wav":path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html";
     try{return new WebResourceResponse(type,path.endsWith(".wav")?null:"UTF-8",getAssets().open(path.substring(1)));}catch(IOException ignored){}
    }
    if("https".equals(u.getScheme())&&"tile.openstreetmap.org".equals(host))return null;
    return new WebResourceResponse("text/plain","UTF-8",null);
   }
  });
  WebSettings s=web.getSettings();s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setGeolocationEnabled(false);s.setDomStorageEnabled(true);s.setJavaScriptEnabled(true);s.setUserAgentString(s.getUserAgentString()+" NearTalkPreview/0.9.24");
  web.addJavascriptInterface(new Geo(),"Geo");
  web.addJavascriptInterface(new VoiceBridge(),"NativeVoice");
  web.addJavascriptInterface(new NoticeBridge(),"NativeNotice");
  updater=new UpdateBridge(this);web.addJavascriptInterface(updater,"NativeUpdate");
  web.addJavascriptInterface(new ToneBridge(),"NativeTone");
  pairBridge=new PairBridge(web);web.addJavascriptInterface(pairBridge,"NearLink");
  s.setMediaPlaybackRequiresUserGesture(false);
  setContentView(frame);
  if(android.os.Build.VERSION.SDK_INT>=30){
   int darkIcons=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
   window.getInsetsController().setSystemBarsAppearance(darkIcons,darkIcons);
  }
  frame.requestApplyInsets();
  web.loadUrl("https://appassets.androidplatform.net/index.html");
 }
 public void onBackPressed(){web.evaluateJavascript("window.demoBack && demoBack()",v->{if(!"true".equals(v))finish();});}
 public void onPause(){finishVoice(false);resumed=false;NoticeState.active=false;if(pairBridge!=null)pairBridge.pauseSession();if(listener!=null)finishLocation(null);stopTone();web.evaluateJavascript("window.appForeground && appForeground(false)",null);web.onPause();super.onPause();}
 public void onResume(){super.onResume();resumed=true;NoticeState.active=true;web.onResume();
  NoticeState.manager(this).cancel(NoticeState.MESSAGE_ID);
  if(updater!=null)updater.resumeInstall();
  if(NoticeState.enabled(this)&&NoticeState.permitted(this)&&!NoticeState.running)NoticeState.start(this);
  web.evaluateJavascript("window.appForeground && appForeground(true);window.ntOpenNotification&&ntOpenNotification();window.ntNotifyStatus&&ntNotifyStatus()",null);
 }
 public void onDestroy(){finishVoice(false);stopTone();web.destroy();super.onDestroy();}
}
