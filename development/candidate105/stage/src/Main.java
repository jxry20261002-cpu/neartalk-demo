package app.neartalk.lab04;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.webkit.*;
import android.os.Bundle;
import android.net.ConnectivityManager;
import android.net.Network;
import com.neovisionaries.ws.client.*;
import android.view.*;
import android.app.*;
import android.content.*;
import java.io.*;
import java.net.URL;
import javax.net.ssl.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.security.cert.CertificateException;
import java.util.concurrent.*;
import org.json.JSONObject;

public class Main extends android.app.Activity {
 WebView web;
 // The WebView paints behind the time and camera. Only controls use this inset.
 private volatile int topInsetPx;
 @JavascriptInterface public int statusInsetPx(){return topInsetPx;}
 private void updateTopInset(int top){
  if(topInsetPx==top)return;
  topInsetPx=top;
  if(web!=null)web.evaluateJavascript("window.ntApplyTopInset && window.ntApplyTopInset("+top+")",null);
 }
 boolean resumed;
 android.location.LocationManager lm;
 android.location.LocationListener listener;

 private android.location.Location fallback;
 private long freshSince;
 private final Runnable timeout=()->finishLocation(fallback);
 private final Runnable settleFix=()->finishLocation(fallback);
 private boolean fine(){return checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)==0;}
 private boolean acceptable(android.location.Location l){
  if(l==null||!l.hasAccuracy()||!(l.getAccuracy()>0&&l.getAccuracy()<=3000))return false;
  long age=android.os.SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos();
  return age>=0&&age<=30000000000L&&l.getElapsedRealtimeNanos()>=freshSince;
 }
 private void finishLocation(android.location.Location loc){
  handler.removeCallbacks(timeout);handler.removeCallbacks(settleFix);
  if(listener!=null&&lm!=null)try{lm.removeUpdates(listener);}catch(SecurityException ignored){}
  listener=null;fallback=null;
  if(!resumed||isDestroyed())return;
  if(!acceptable(loc))loc=null;
  // Raw coordinates and numerical accuracy never cross into WebView.
  String cell=loc==null?"null":"["+Math.round(loc.getLatitude()*100)+","+Math.round(loc.getLongitude()*100)+"]";
  boolean rough=loc!=null&&(!fine()||loc.getAccuracy()>500);
  web.evaluateJavascript("window.gotCell&&gotCell("+cell+","+rough+")",null);
 }
 private void locate(boolean refresh){
  if(listener!=null||!resumed)return;
  if(checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)!=0){
   requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION},91);return;
  }
  freshSince=refresh?android.os.SystemClock.elapsedRealtimeNanos()-1000000000L:0;
  lm=(android.location.LocationManager)getSystemService(LOCATION_SERVICE);
  if(!refresh)try{
   android.location.Location best=null;
   for(String p:lm.getProviders(true)){
    android.location.Location l=lm.getLastKnownLocation(p);
    if(acceptable(l)&&l.getAccuracy()<=150&&(best==null||l.getAccuracy()<best.getAccuracy()))best=l;
   }
   if(best!=null){finishLocation(best);return;}
  }catch(Exception ignored){}
  listener=new android.location.LocationListener(){
   public void onLocationChanged(android.location.Location l){
    if(listener!=this||!acceptable(l))return;
    if(fallback==null)handler.postDelayed(settleFix,fine()?4500:1000);
    if(fallback==null||l.getAccuracy()<fallback.getAccuracy())fallback=l;
    if(l.getAccuracy()<=100)finishLocation(l);
   }
   public void onProviderDisabled(String p){}
   public void onProviderEnabled(String p){}
   public void onStatusChanged(String p,int i,Bundle b){}
  };
  boolean ok=false;
  for(String p:new String[]{"network","fused","gps"}){
   try{if(lm.isProviderEnabled(p)){
    lm.requestLocationUpdates(p,1000L,0f,listener,getMainLooper());ok=true;
   }}catch(Exception ignored){}
  }
  if(ok)handler.postDelayed(timeout,20000);else finishLocation(null);
 }
 private android.location.LocationListener townListener;
 private android.location.LocationManager townManager;
 private int townEpoch;
 private boolean townPermission;
 private final Runnable townTimeout=()->endTown(null);
 private void stopTown(){
  handler.removeCallbacks(townTimeout);
  if(townListener!=null&&townManager!=null)try{townManager.removeUpdates(townListener);}catch(RuntimeException ignored){}
  townListener=null;
 }
 private void endTown(android.location.Location l){
  int epoch=townEpoch;townEpoch=0;stopTown();
  if(epoch==0||isDestroyed())return;
  String result="null";
  if(resumed&&l!=null&&!l.isFromMockProvider()&&l.hasAccuracy()&&l.getAccuracy()>0&&l.getAccuracy()<=500){
   long age=android.os.SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos();
   if(age>=0&&age<=60000000000L){
    result="{latCell:"+Math.round(l.getLatitude()*100)+",lngCell:"+Math.round(l.getLongitude()*100)+",ageMs:"+age/1000000L+",accuracy:500,mock:false}";
   }
  }
  web.evaluateJavascript("window.ntCityFix?.("+epoch+","+result+")",null);
 }
 private void startTown(){
  if(townEpoch==0)return;
  if(!resumed||checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)!=0){endTown(null);return;}
  townManager=(android.location.LocationManager)getSystemService(LOCATION_SERVICE);
  townListener=new android.location.LocationListener(){
   public void onLocationChanged(android.location.Location l){
    if(this!=townListener||l==null||!l.hasAccuracy()||l.getAccuracy()>500)return;
    long age=android.os.SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos();
    if(age>=0&&age<=60000000000L)endTown(l);
   }
   public void onStatusChanged(String p,int s,android.os.Bundle b){}
   public void onProviderEnabled(String p){}
   public void onProviderDisabled(String p){}
  };
  boolean ok=false;
  for(String p:new String[]{"network","gps"})try{
   if(townManager.isProviderEnabled(p)){
    townManager.requestLocationUpdates(p,1000L,0f,townListener,getMainLooper());ok=true;
   }
  }catch(RuntimeException ignored){}
  if(ok)handler.postDelayed(townTimeout,18000);else endTown(null);
 }
 public class Geo {
  @JavascriptInterface public void cityOnce(int epoch){runOnUiThread(()->{
   stopTown();townEpoch=epoch;
   if(!resumed){endTown(null);return;}
   if(allowed())startTown();
   else {townPermission=true;requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION,android.Manifest.permission.ACCESS_FINE_LOCATION},95);}
  });}
  @JavascriptInterface public void cancelCity(){runOnUiThread(()->{townEpoch=0;stopTown();});}

  @JavascriptInterface public boolean allowed(){return checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)==0;}
  @JavascriptInterface public boolean precise(){return fine();}
  @JavascriptInterface public void improve(){runOnUiThread(()->{
   if(!resumed||!allowed())return;
   if(!fine())requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION,android.Manifest.permission.ACCESS_FINE_LOCATION},94);
  });}
  @JavascriptInterface public void once(){runOnUiThread(()->locate(false));}
  @JavascriptInterface public void refresh(){runOnUiThread(()->locate(true));}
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
   // Leave headroom for AAC framing and the MP4 index below the 100 KB server cap.
   voiceRecorder.setAudioEncodingBitRate(20000);voiceRecorder.setAudioSamplingRate(16000);voiceRecorder.setAudioChannels(1);
   voiceRecorder.setMaxDuration(30000);voiceRecorder.setMaxFileSize(95000);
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
 ValueCallback<android.net.Uri[]> pending;

 final UpdateBridge updates=new UpdateBridge(this);
 @JavascriptInterface public void checkUpdate(){runOnUiThread(()->updates.check(true));}
 SSLSocketFactory factory;
 android.content.SharedPreferences prefs;
 final ExecutorService worker=Executors.newSingleThreadExecutor();
 static final String HOST="__HOST__";
 private static final String PIN="__PIN__",NEXT_PIN="__NEXT_PIN__";
 public void onCreate(android.os.Bundle state){
  super.onCreate(state);
  channels(this);target=getIntent().getIntExtra("conversation",-1);
  // An upgrade may leave a local notification for the retired room.
  getSystemService(NotificationManager.class).cancel(500+RETIRED_ROOM);
  stats(this).edit().remove("count_"+RETIRED_ROOM).apply();
  prefs=getSharedPreferences("device",MODE_PRIVATE);
  if(prefs.contains("map-privacy-1"))prefs.edit().remove("map-privacy-1").apply();
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);

  try {
   factory=initialize(this);
   web=new WebView(this);
   web.setBackgroundColor(0xffdcecf7);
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
     String type=path.endsWith(".webp")?"image/webp":path.endsWith(".wav")?"audio/wav":path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html";
     try{return new WebResourceResponse(type,path.endsWith(".wav")||path.endsWith(".webp")?null:"UTF-8",getAssets().open(path.substring(1)));}catch(IOException ignored){}
    }
    return new WebResourceResponse("text/plain","UTF-8",null);
   }
  });
  WebSettings s=web.getSettings();s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setGeolocationEnabled(false);s.setDomStorageEnabled(true);s.setJavaScriptEnabled(true);s.setUserAgentString(s.getUserAgentString()+" NearTalkPreview/0.9.72");
  web.addJavascriptInterface(new Geo(),"Geo");
  web.addJavascriptInterface(new VoiceBridge(),"NativeVoice");
  web.addJavascriptInterface(new NoticeBridge(),"NativeNotice");
  web.addJavascriptInterface(this,"Lab");
  web.addJavascriptInterface(this,"NearLink");
  s.setSupportZoom(false);
  s.setBuiltInZoomControls(false);
  s.setDisplayZoomControls(false);
  s.setMediaPlaybackRequiresUserGesture(false);
  android.widget.FrameLayout frame=new android.widget.FrameLayout(this);
  frame.setBackgroundColor(0xffdcecf7);
  frame.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));
  Window window=getWindow();
  window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
  window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
  window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
  if(android.os.Build.VERSION.SDK_INT>=29)window.setStatusBarContrastEnforced(false);
  if(android.os.Build.VERSION.SDK_INT>=28){
   WindowManager.LayoutParams params=window.getAttributes();
   params.layoutInDisplayCutoutMode=android.os.Build.VERSION.SDK_INT>=30
    ?WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
    :WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
   window.setAttributes(params);
  }
  if(android.os.Build.VERSION.SDK_INT>=30){
   window.setDecorFitsSystemWindows(false);
   window.setNavigationBarColor(0);
   frame.setOnApplyWindowInsetsListener((v,insets)->{
    android.graphics.Insets safe=insets.getInsetsIgnoringVisibility(
      WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
    int keyboard=insets.getInsets(WindowInsets.Type.ime()).bottom;
    v.setPadding(safe.left,0,safe.right,Math.max(safe.bottom,keyboard));
    updateTopInset(safe.top);
    return WindowInsets.CONSUMED;
   });
  }else{
   // Keep adjustResize and the legacy navigation bar. Extend only the top edge.
   window.setNavigationBarColor(android.graphics.Color.WHITE);
   window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
    | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
   frame.setOnApplyWindowInsetsListener((v,insets)->{
    int top=insets.getSystemWindowInsetTop(),left=0,right=0;
    if(android.os.Build.VERSION.SDK_INT>=28&&insets.getDisplayCutout()!=null){
     DisplayCutout cut=insets.getDisplayCutout();
     top=Math.max(top,cut.getSafeInsetTop());
     left=cut.getSafeInsetLeft();right=cut.getSafeInsetRight();
    }
    v.setPadding(left,0,right,0);
    updateTopInset(top);
    return insets.consumeSystemWindowInsets();
   });
  }
  setContentView(frame);
  if(android.os.Build.VERSION.SDK_INT>=30){
   int darkIcons=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
   window.getInsetsController().setSystemBarsAppearance(darkIcons,darkIcons);
  }
  frame.requestApplyInsets();
  web.loadUrl("https://appassets.androidplatform.net/index.html");
  }catch(Exception e){android.widget.TextView t=new android.widget.TextView(this);t.setText("初始化失败，请检查系统 WebView");setContentView(t);}
 }
 static synchronized SSLSocketFactory initialize(Context c)throws GeneralSecurityException{
   SSLContext ctx=SSLContext.getInstance("TLS");
   X509TrustManager trust=new X509TrustManager(){
    public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
    public void checkClientTrusted(X509Certificate[] c,String a)throws CertificateException{throw new CertificateException();}
    public void checkServerTrusted(X509Certificate[] c,String a)throws CertificateException{
     try{
      c[0].checkValidity();
      byte[] bytes=MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded());
      StringBuilder digest=new StringBuilder();
      for(byte b:bytes)digest.append(String.format(java.util.Locale.ROOT,"%02X",b&255));
      if(!NoticeState.acceptsPin(PIN,NEXT_PIN,digest.toString()))throw new CertificateException();
     }catch(Exception e){throw new CertificateException(e);}
    }
   };
   ctx.init(null,new TrustManager[]{trust},null);
   SSLSocketFactory factory=ctx.getSocketFactory();
   stream.context=c.getApplicationContext();
   if(stream.client==null)stream.client=new WebSocketFactory().setSSLSocketFactory(factory).setConnectionTimeout(6500).setSocketTimeout(50000).setVerifyHostname(true);
   return factory;
 }
 static final String CHAT="messages07",LINK="connection07";
 static final int STATUS=301,TEST=302,RETIRED_ROOM=1000001;
 static Runnable scheduledTest;
 static boolean hasTest(Context c){
  for(android.service.notification.StatusBarNotification n:c.getSystemService(NotificationManager.class).getActiveNotifications()){
   if(n.getId()==TEST&&n.getTag()==null)return true;
  }
  return false;
 }
 // A swipe removes the test contribution only. Never reset real unread counts.
 public static class TestDismissed extends BroadcastReceiver {
  public void onReceive(Context c,Intent i){
   if(!huawei())return;
   PendingResult pending=goAsync();
   badge(c);
   badgeWorker.execute(pending::finish);
  }
 }
 static final Stream stream=new Stream();
 static Main visible;
 static ReceiverService receiver;
 static final android.os.Handler handler=new android.os.Handler(android.os.Looper.getMainLooper());
 // Small icons are alpha-only. Rasterize the actual adaptive launcher icon once
 // for notification panels that display a full-colour bitmap instead.
 private static Bitmap notificationLogo;
 static Notification.Builder notification(Context c,String channel){
  int small=c.getResources().getIdentifier("ic_notify","drawable",c.getPackageName());
  if(notificationLogo==null){
   Drawable launcher=c.getDrawable(c.getApplicationInfo().icon);
   int size=Math.min(256,Math.round(64*c.getResources().getDisplayMetrics().density));
   Bitmap logo=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
   launcher.setBounds(0,0,size,size);
   launcher.draw(new Canvas(logo));
   notificationLogo=logo;
  }
  return new Notification.Builder(c,channel).setSmallIcon(small)
   .setColor(0xff254866).setLargeIcon(notificationLogo);
 }
 static PendingIntent open(Context c,int from){
  Intent i=new Intent(c,Main.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
  if(from>=0)i.putExtra("conversation",from);
  return PendingIntent.getActivity(c,from+1,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
 }
 static void channels(Context c){
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  NotificationChannel chat=new NotificationChannel(CHAT,"聊天消息",NotificationManager.IMPORTANCE_DEFAULT);
  chat.setShowBadge(true);
  chat.setSound(android.provider.Settings.System.DEFAULT_NOTIFICATION_URI,
    new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).build());
  nm.createNotificationChannel(chat);
  NotificationChannel channel=new NotificationChannel(LINK,"后台接收状态",NotificationManager.IMPORTANCE_LOW);
  channel.setSound(null,null);channel.setShowBadge(false);nm.createNotificationChannel(channel);
 }
 static boolean allowed(Context c){
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  return nm.areNotificationsEnabled()&&nm.getNotificationChannel(chatId(c)).getImportance()!=NotificationManager.IMPORTANCE_NONE;
 }
 public static class ReceiverService extends Service {
  public android.os.IBinder onBind(Intent i){return null;}
  public int onStartCommand(Intent i,int f,int id){
   channels(this);
   PendingIntent stop=PendingIntent.getService(this,99,new Intent(this,ReceiverService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
   Notification n=notification(this,LINK).setOnlyAlertOnce(true).setContentTitle("NearTalk · 后台接收已开启")
    .setContentText("聊天计时仅在前台进行").setContentIntent(open(this,-1)).setOngoing(true)
    .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"停止后台接收",stop).build()).build();
   // Refresh in place on service restart after upgrade. Keep the channel and stop action.
   startForeground(STATUS,n);
   android.content.SharedPreferences p=getSharedPreferences("device",MODE_PRIVATE);
   if(i!=null&&"stop".equals(i.getAction()))p.edit().putBoolean("background",false).apply();
   if(!allowed(this)||!p.contains("session")||!p.getBoolean("background",true)){
    stopSelf();return START_NOT_STICKY;
   }
   if(stream.client==null)try{initialize(this);}catch(GeneralSecurityException e){stopSelf();return START_NOT_STICKY;}
   receiver=this;stream.connect();
   return START_STICKY;
  }
  public void onDestroy(){
   if(receiver==this){receiver=null;if(visible==null)stream.stop();}
   super.onDestroy();
  }
 }
 static class Stream {
  WebSocketFactory client;
  WebSocket socket;
  int failures;
  volatile boolean ready;
  long lastFrame;
  boolean validated;
  void resume(){
   // System sleep can suspend socket timeouts. Reconcile an old connection
   // or a previously failed notification against a fresh unread snapshot.
   if(ready){
    boolean stale=android.os.SystemClock.elapsedRealtime()-lastFrame>=50000;
    if(!stale&&allowed(context))
     for(String k:stats(context).getAll().keySet())if(k.startsWith("pending_")){stale=true;break;}
    if(stale)closeSocket();
   }
   connect();
  }
  final Runnable retry=this::connect;
  Context context;
  ConnectivityManager manager;
  ConnectivityManager.NetworkCallback observer;
  Network active;
  volatile boolean offline;
  void watch(){
   if(observer!=null)return;
   manager=context.getSystemService(ConnectivityManager.class);
   try{
    observer=new ConnectivityManager.NetworkCallback(){
     public void onAvailable(Network n){if(observer==this)changed(n);}
     public void onCapabilitiesChanged(Network n,android.net.NetworkCapabilities caps){
      if(observer!=this||!n.equals(active))return;
      boolean ok=caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
      boolean restored=ok&&!validated;
      validated=ok;
      if(restored&&socket==null&&failures>0){failures=0;connect();}
     }
     public void onLost(Network n){if(observer==this&&n.equals(active))changed(null);}
    };
    manager.registerDefaultNetworkCallback(observer,handler);
    active=manager.getActiveNetwork();
    offline=active==null;
   }catch(RuntimeException e){
    // If the OS cannot provide callbacks, continue using bounded retries.
    unwatch();
   }
  }
  void unwatch(){
   if(observer!=null)try{manager.unregisterNetworkCallback(observer);}catch(RuntimeException ignored){}
   observer=null;active=null;offline=false;validated=false;
  }
  void changed(Network next){
   if(java.util.Objects.equals(active,next))return;
   active=next;offline=next==null;validated=false;
   boolean hadSocket=socket!=null;
   closeSocket();
   if(hadSocket){
    record(context,"lost");
    if(visible!=null)visible.web.evaluateJavascript("window.streamEvent&&streamEvent({type:'down'})",null);
   }
   failures=0;
   if(!offline)connect();
  }
  void connect(){
   if((visible==null&&receiver==null)||socket!=null||client==null)return;
   String session=context.getSharedPreferences("device",0).getString("session",null);
   if(session==null)return;
   watch();
   if(offline)return;
   handler.removeCallbacks(retry);
   try{
    socket=client.createSocket("wss://"+HOST+":18443/events").addHeader("X-NearTalk-Region","1").addHeader("X-NearTalk-Unread","1").addHeader("X-NearTalk-MaxPeer","500").addHeader("Authorization","Bearer "+session)
     // Server pings every 20 s. The library automatically sends pong.
     // Keep the socket read timeout to detect a dead peer.
     .setPingInterval(0).addListener(new WebSocketAdapter(){
     public void onPingFrame(WebSocket s,WebSocketFrame frame){
      handler.post(()->{if(s==socket)lastFrame=android.os.SystemClock.elapsedRealtime();});
     }
     public void onTextMessage(WebSocket s,String msg){
      handler.post(()->{
       if(s!=socket||!session.equals(context.getSharedPreferences("device",0).getString("session",null)))return;
       failures=0;ready=true;lastFrame=android.os.SystemClock.elapsedRealtime();
       try{
        JSONObject event=new JSONObject(msg);
        if("message".equals(event.getString("type")))received(context,event.getJSONObject("msg"));
        else if("unread".equals(event.getString("type")))recoverUnread(context,event.getJSONArray("rows"));
       }catch(Exception ignored){record(context,"alertError");}
       if(visible!=null)visible.web.evaluateJavascript("window.streamEvent&&streamEvent(JSON.parse("+JSONObject.quote(msg)+"))",null);
      });
     }
     public void onDisconnected(WebSocket s,WebSocketFrame a,WebSocketFrame b,boolean remote){handler.post(()->lost(s,false));}
     public void onConnectError(WebSocket s,WebSocketException e){
      StatusLine status=e instanceof OpeningHandshakeException?((OpeningHandshakeException)e).getStatusLine():null;
      lost(s,status!=null&&status.getStatusCode()==401);
     }
    });
    socket.connectAsynchronously();
   }catch(Exception e){socket=null;lost(null,false);}
  }
  void lost(WebSocket s,boolean expired){
   handler.post(()->{
    if(s!=socket)return;
    socket=null;ready=false;record(context,"lost");
    if(visible!=null)visible.web.evaluateJavascript("window.streamEvent&&streamEvent({type:'down'})",null);
    if(expired){
     // Reconfirm via authenticated HTTP before clearing a session or its drafts.
     handler.removeCallbacks(retry);
     if(receiver!=null)receiver.stopSelf();
     if(visible!=null)visible.web.evaluateJavascript("window.ntSessionCheck?.()",null);
     return;
    }
    if(offline)return;
    long delay=NoticeState.retryBase(failures++);
    handler.postDelayed(retry,delay+ThreadLocalRandom.current().nextLong(1000L+delay/2));
   });
  }
  void stop(){
   unwatch();failures=0;closeSocket();
  }
  void closeSocket(){
   ready=false;handler.removeCallbacks(retry);
   if(socket!=null){WebSocket old=socket;socket=null;old.disconnect();}
  }
 }
 boolean requested;
 void enable(){
  if(visible!=this||!paired())return;
  stream.resume();
  if(!prefs.getBoolean("background",true))return;
  if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){
   if(!requested){requested=true;requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},7);}
   return;
  }
  if(allowed(this)&&receiver==null){
   try{startForegroundService(new Intent(this,ReceiverService.class));}
   catch(RuntimeException e){android.widget.Toast.makeText(this,"未能开启后台接收，请检查后台权限",1).show();}
  }
 }
 public void onRequestPermissionsResult(int n,String[] p,int[] r){
  super.onRequestPermissionsResult(n,p,r);
  if(n==95){townPermission=false;handler.postDelayed(()->startTown(),450);}
  if(n==94)handler.postDelayed(()->{if(resumed)web.evaluateJavascript("window.ntPrecisionResult?.("+fine()+")",null);},450);
  if(n==93){String id=voicePermissionId;voicePermissionId="";voiceState(id,r.length>0&&r[0]==0?"ready":"denied");}
  if(n==91)handler.postDelayed(()->{if(checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)==0)locate(true);else finishLocation(null);},450);
  if(n==7&&r.length>0&&r[0]==0)enable();
 }
 static SharedPreferences stats(Context c){return c.getSharedPreferences("alerts08",MODE_PRIVATE);}
 static void record(Context c,String key){
  stats(c).edit().putLong(key,System.currentTimeMillis()).apply();
 }
 static String when(Context c,String key){
  long t=stats(c).getLong(key,0);
  return t==0?"暂无":new java.text.SimpleDateFormat("MM-dd HH:mm:ss",java.util.Locale.CHINA).format(new java.util.Date(t));
 }
 static final String AUDIBLE="chat_selected_09";
 static String chatId(Context c){
  return c.getSharedPreferences("device",0).getBoolean("selectedSound",false)
   &&c.getSystemService(NotificationManager.class).getNotificationChannel(AUDIBLE)!=null?AUDIBLE:CHAT;
 }
 void chooseSound(){
  if(!allowed(this)){goSettings(getSystemService(NotificationManager.class).areNotificationsEnabled());return;}
  // Channels are immutable. Subsequent sound changes belong to Android settings.
  if(getSystemService(NotificationManager.class).getNotificationChannel(AUDIBLE)!=null){goSettings(true);return;}
  android.media.AudioManager audio=getSystemService(android.media.AudioManager.class);
  if(audio.getRingerMode()!=android.media.AudioManager.RINGER_MODE_NORMAL||
     getSystemService(NotificationManager.class).getCurrentInterruptionFilter()!=NotificationManager.INTERRUPTION_FILTER_ALL){
   android.widget.Toast.makeText(this,"请先切换到响铃模式并检查勿扰设置",1).show();return;
  }
  try{
   Intent pick=new Intent(android.media.RingtoneManager.ACTION_RINGTONE_PICKER)
    .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TYPE,android.media.RingtoneManager.TYPE_NOTIFICATION)
    .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT,false)
    .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT,false)
    .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TITLE,"选择聊天消息通知音");
   startActivityForResult(pick,109);
  }catch(ActivityNotFoundException e){goSettings(true);}
 }
 protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==41&&pending!=null){
   android.net.Uri file=result==RESULT_OK&&data!=null?data.getData():null;
   ValueCallback<android.net.Uri[]> cb=pending;pending=null;
   cb.onReceiveValue(file!=null&&"content".equals(file.getScheme())?new android.net.Uri[]{file}:null);
   return;
  }
  if(request!=109||result!=RESULT_OK||data==null||!allowed(this))return;
  android.net.Uri uri=data.getParcelableExtra(android.media.RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
  if(uri==null||!"content".equals(uri.getScheme())){goSettings(true);return;}
  try{
   NotificationManager nm=getSystemService(NotificationManager.class);
   NotificationChannel channel=new NotificationChannel(AUDIBLE,"聊天消息 · 已选提示音",NotificationManager.IMPORTANCE_HIGH);
   channel.setShowBadge(nm.getNotificationChannel(CHAT).canShowBadge());
   channel.setSound(uri,new android.media.AudioAttributes.Builder()
    .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
   nm.createNotificationChannel(channel);
   if(nm.getNotificationChannel(AUDIBLE)==null){goSettings(true);return;}
   prefs.edit().putBoolean("selectedSound",true).apply();
   android.widget.Toast.makeText(this,"已选择通知音，请点提醒测试",1).show();
  }catch(RuntimeException ex){goSettings(true);}
 }
 static boolean huawei(){return "HUAWEI".equalsIgnoreCase(android.os.Build.MANUFACTURER);}
 static final ExecutorService badgeWorker=Executors.newSingleThreadExecutor();
 static final String BADGE_PROVIDER="com.huawei.android.launcher.settings";
 static volatile String badgeState="尚未提交";
 static int sum(SharedPreferences a,boolean group){
  int total=0;
  for(java.util.Map.Entry<String,?> item:a.getAll().entrySet()){
   String key=item.getKey();
   if(key.startsWith("count_")&&!key.equals("count_"+RETIRED_ROOM)&&key.equals("count_0")==group)total+=(Integer)item.getValue();
  }
  return total;
 }
 static void badge(Context c){
  if(!huawei())return;
  Context app=c.getApplicationContext();
  badgeWorker.execute(()->{
   try{
    android.content.pm.ProviderInfo provider=app.getPackageManager().resolveContentProvider(BADGE_PROVIDER,0);
    if(provider==null||!"com.huawei.android.launcher".equals(provider.packageName)){
     badgeState="未检测到兼容桌面";return;
    }
    SharedPreferences a=stats(app);
    int n=sum(a,true)+sum(a,false)+(hasTest(app)?1:0);
    if(!allowed(app)||!app.getSystemService(NotificationManager.class).getNotificationChannel(chatId(app)).canShowBadge())n=0;
    android.os.Bundle args=new android.os.Bundle();
    Intent launch=app.getPackageManager().getLaunchIntentForPackage(app.getPackageName());
    ComponentName activity=launch==null?null:launch.getComponent();
    args.putString("package",app.getPackageName());
    args.putString("class",activity==null?Main.class.getName():activity.getClassName());
    args.putInt("badgenumber",Math.min(n,99));
    app.getContentResolver().call(android.net.Uri.parse("content://"+BADGE_PROVIDER+"/badge/"),"change_badge",null,args);
    badgeState="已请求显示 "+Math.min(n,99)+"，以桌面为准";
   }catch(SecurityException e){badgeState="桌面拒绝角标权限";}
   catch(RuntimeException e){badgeState="接口不可用";}
  });
 }
 static String soundInfo(Context c,NotificationChannel channel){
  android.media.AudioManager audio=c.getSystemService(android.media.AudioManager.class);
  int vol=audio.getStreamVolume(android.media.AudioManager.STREAM_NOTIFICATION);
  int mode=audio.getRingerMode();
  String ringer=mode==2?"响铃":mode==1?"振动":"静音";
  int filter=c.getSystemService(NotificationManager.class).getCurrentInterruptionFilter();
  String dnd=filter==1?"关闭":filter==0?"未知":"开启";
  String tone="已选提示音";
  if(channel.getImportance()<NotificationManager.IMPORTANCE_DEFAULT)tone="通道静默";
  else if(channel.getSound()==null)tone="无提示音";
  else if(android.media.RingtoneManager.isDefault(channel.getSound())){
   try{tone=android.media.RingtoneManager.getActualDefaultRingtoneUri(c,android.media.RingtoneManager.TYPE_NOTIFICATION)==null?"系统默认音为空":"跟随系统默认";}
   catch(RuntimeException e){tone="默认音未知";}
  }
  return ringer+" · 勿扰"+dnd+" · 通知音量 "+vol+"/"+audio.getStreamMaxVolume(android.media.AudioManager.STREAM_NOTIFICATION)+"\n聊天声音 · "+tone;
 }
 static void resetAlerts(Context c){
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  for(String key:stats(c).getAll().keySet())if(key.startsWith("count_"))nm.cancel(500+Integer.parseInt(key.substring(6)));
  stats(c).edit().clear().apply();badge(c);
 }
 static void received(Context c,JSONObject m)throws org.json.JSONException{
  int peer=m.getInt("peer");
  if(peer<0||(peer==0&&!m.optBoolean("regional")))return;
  int from=peer==0?0:m.getInt("id");
  long seq=m.getLong("seq");
  SharedPreferences a=stats(c);
  if(seq<=a.getLong("seq_"+from,0))return;
  int count=a.getInt("count_"+from,0)+1;
  stageAlert(c,from,seq,count);
  badge(c);
 }
 // Snapshot follows the authenticated ready event and precedes live events.
 // Parse and validate the whole frame before changing any local notification state.
 static void recoverUnread(Context c,org.json.JSONArray rows)throws org.json.JSONException{
  if(rows.length()>502)throw new org.json.JSONException("Too many conversations");
  java.util.Map<Integer,JSONObject> incoming=new java.util.HashMap<>();
  for(int i=0;i<rows.length();i++){
   JSONObject row=rows.getJSONObject(i);
   int peer=row.getInt("peer"),from=peer;
   if(peer==-1||(peer==0&&!row.optBoolean("regional")))continue;
   long seq=row.getLong("seq");int count=row.getInt("unread");
   if(peer< -1||peer>500||seq<=0||count<=0||incoming.put(from,row)!=null)
    throw new org.json.JSONException("Invalid unread snapshot");
  }
  SharedPreferences a=stats(c);
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  for(String key:a.getAll().keySet()){
   if(!key.startsWith("count_"))continue;
   int from=Integer.parseInt(key.substring(6));
   if(!incoming.containsKey(from)){
    a.edit().remove(key).remove("pending_"+from).apply();nm.cancel(500+from);
   }
  }
  for(java.util.Map.Entry<Integer,JSONObject> e:incoming.entrySet()){
   int from=e.getKey();JSONObject row=e.getValue();
   long seq=row.getLong("seq"),prev=a.getLong("seq_"+from,0);
   int count=row.getInt("unread"),oldCount=a.getInt("count_"+from,0);
   long pending=a.getLong("pending_"+from,0);
   if(pending>0&&pending!=seq)a.edit().remove("pending_"+from).apply();
   int decision=NoticeState.reconcile(prev,oldCount,seq,count,pending);
   if(decision==NoticeState.IGNORE)continue;
   if(decision==NoticeState.SILENT){
    a.edit().putInt("count_"+from,count).apply();
    try{
     for(android.service.notification.StatusBarNotification active:nm.getActiveNotifications())
      if(active.getId()==500+from){postUnread(c,from,count,false);break;}
    }catch(RuntimeException error){record(c,"alertError");}
    continue;
   }
   stageAlert(c,from,seq,count);
  }
  badge(c);
 }
 // Save receipt and delivery state together. A missing notification is not
 // evidence of failure: users can dismiss it. Only retry a known pending seq.
 static void stageAlert(Context c,int from,long seq,int count){
  SharedPreferences a=stats(c);
  a.edit().putLong("seq_"+from,seq).putInt("count_"+from,count)
   .putLong("pending_"+from,seq)
   .putLong(visible==null?"background":"foreground",System.currentTimeMillis()).apply();
  submitAlert(c,from,seq,0);
 }
 static void submitAlert(Context c,int from,long seq,int attempt){
  SharedPreferences a=stats(c);
  int count=a.getInt("count_"+from,0);
  if(count<=0||a.getLong("pending_"+from,0)!=seq||a.getLong("seq_"+from,0)!=seq)return;
  try{
   if(postUnread(c,from,count,true)){
    a.edit().remove("pending_"+from).apply();
    return;
   }
  }catch(RuntimeException error){record(c,"alertError");}
  if(attempt>=2)return;
  WebSocket source=stream.socket;
  handler.postDelayed(()->{
   // A replacement stream must reconcile with the server before alerting.
   if(source!=null&&source==stream.socket&&stream.ready)submitAlert(c,from,seq,attempt+1);
  },attempt==0?2500:12000);
 }
 static boolean postUnread(Context c,int from,int count,boolean alert){
  if(!allowed(c))return false;
  Notification n=notification(c,chatId(c))
   .setOnlyAlertOnce(!alert).setContentTitle("NearTalk").setContentText((from==0?"附近热聊":"私聊")+" · "+count+" 条未读")
   .setNumber(count).setAutoCancel(true).setCategory(Notification.CATEGORY_MESSAGE)
   .setVisibility(Notification.VISIBILITY_SECRET).setContentIntent(open(c,from)).build();
  c.getSystemService(NotificationManager.class).notify(500+from,n);
  record(c,"posted");
  return true;
 }
 @JavascriptInterface public void viewed(int from,long seq){
  runOnUiThread(()->{
   if(visible!=this||from<0||from>500)return;
   SharedPreferences a=stats(this);
   long latest=a.getLong("seq_"+from,0);
   if(seq<=0||seq<latest)return;
   if(seq>latest)a.edit().putLong("seq_"+from,seq).apply();
   if(a.getInt("count_"+from,0)==0)return;
   a.edit().remove("count_"+from).remove("pending_"+from).apply();badge(this);
   // Let a foreground notification ring; never cancel newer arrivals.
   handler.postDelayed(()->{
    if(a.getLong("seq_"+from,0)==seq&&a.getInt("count_"+from,0)==0)
     getSystemService(NotificationManager.class).cancel(500+from);
   },2200);
  });
 }
 @JavascriptInterface public int unread(boolean group){
  return sum(stats(this),group);
 }
 static void refreshTestBadge(Context c){
  Context app=c.getApplicationContext();
  // Posting and cancellation are asynchronous in Android's notification manager.
  if(huawei())handler.postDelayed(()->badge(app),500);
 }
 static void clearTest(Context c){
  if(scheduledTest!=null){handler.removeCallbacks(scheduledTest);scheduledTest=null;}
  c.getSystemService(NotificationManager.class).cancel(TEST);
  refreshTestBadge(c);
 }
 static void testAlert(Context c){
  if(!allowed(c))return;
  PendingIntent dismissed=PendingIntent.getBroadcast(c,TEST,new Intent(c,TestDismissed.class),PendingIntent.FLAG_IMMUTABLE);
  Notification n=notification(c,chatId(c)).setContentTitle("NearTalk · 角标测试")
   .setContentText("测试角标 +1，点开或划掉此通知即可清除")
   .setNumber(1).setCategory(Notification.CATEGORY_MESSAGE).setAutoCancel(true)
   .setDeleteIntent(dismissed).setContentIntent(open(c,-1)).build();
  c.getSystemService(NotificationManager.class).notify(TEST,n);
  refreshTestBadge(c);
 }
 void scheduleTest(){
  if(!allowed(this)){goSettings(getSystemService(NotificationManager.class).areNotificationsEnabled());return;}
  Context app=getApplicationContext();
  if(scheduledTest!=null)handler.removeCallbacks(scheduledTest);
  scheduledTest=()->{
   scheduledTest=null;
   try{testAlert(app);}catch(RuntimeException e){record(app,"alertError");}
  };
  handler.postDelayed(scheduledTest,5000);
  android.widget.Toast.makeText(this,"请回到桌面，5 秒后检查角标。点开或划掉测试通知即可清除",1).show();
 }
 void goSettings(boolean channel){
  try{
   Intent i=new Intent(channel?"android.settings.CHANNEL_NOTIFICATION_SETTINGS":"android.settings.APP_NOTIFICATION_SETTINGS")
    .putExtra("android.provider.extra.APP_PACKAGE",getPackageName());
   if(channel)i.putExtra("android.provider.extra.CHANNEL_ID",chatId(this));
   startActivity(i);
  }catch(ActivityNotFoundException e){
   startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS",android.net.Uri.parse("package:"+getPackageName())));
  }
 }
 @JavascriptInterface public void protectScreen(boolean sensitive){
  runOnUiThread(()->{
   if(isDestroyed())return;
   if(sensitive||!resumed)getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
   else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
  });
 }
 public void onBackPressed(){
  if(web==null){super.onBackPressed();return;}
  web.evaluateJavascript("window.demoBack && demoBack()",result->{if(!"true".equals(result))finish();});
 }
 @JavascriptInterface public boolean offline(){return stream.offline;}
 @JavascriptInterface public String alertInfo(){
  try{
   boolean on=prefs.getBoolean("background",true);
   NotificationManager nm=getSystemService(NotificationManager.class);
   NotificationChannel ch=nm.getNotificationChannel(chatId(this));
   boolean restricted=android.os.Build.VERSION.SDK_INT>=28&&getSystemService(ActivityManager.class).isBackgroundRestricted();
   SharedPreferences unread=stats(this);
   String detail="测试通知 "+(hasTest(this)?"保留中 · 角标 +1":"未显示")+" · 聊天未读 "+(sum(unread,true)+sum(unread,false))+
    (huawei()?"\n华为桌面 · "+badgeState+"\n请在系统设置中搜索「桌面图标角标」，选数字并允许 NearTalk。":"")+
    "\n系统通知 "+(nm.areNotificationsEnabled()?"开启":"关闭")+" · 聊天通道 "+(allowed(this)?"开启":"关闭")+
    "\n"+soundInfo(this,ch)+
    "\n角标 "+(ch.canShowBadge()?"通道允许":"通道关闭")+" · 长连接 "+(stream.ready?"在线":"未连接")+
    "\n后台接收 "+(receiver!=null?"运行中":on?"未运行":"已关闭")+(restricted?" · 系统限制后台":"")+
    "\n上次前台收到 "+when(this,"foreground")+"\n上次后台收到 "+when(this,"background")+
    "\n上次提交通知 "+when(this,"posted")+"\n上次断线 "+when(this,"lost")+
    "\n上次提醒异常 "+when(this,"alertError")+
    "\n后台接收会保留常驻通知，系统仍可能中止连接。";
   return detail;
  }catch(RuntimeException e){return "系统未返回完整状态，请点下方的应用通知权限。";}
 }
 @JavascriptInterface public boolean backgroundEnabled(){return prefs.getBoolean("background",true);}
 @JavascriptInterface public void alertAction(int action){
  runOnUiThread(()->{
   if(isFinishing()||isDestroyed())return;
   try{
    if(action==0)chooseSound();
    else if(action==1)scheduleTest();
    else if(action==5){
     clearTest(this);
     android.widget.Toast.makeText(this,"测试已清除，聊天未读保留",0).show();
    }else if(action==2||action==3)goSettings(action==2);
    else if(action==4){
     boolean on=backgroundEnabled();
     prefs.edit().putBoolean("background",!on).apply();
     if(on)stopService(new Intent(this,ReceiverService.class));else enable();
     android.widget.Toast.makeText(this,on?"已关闭后台接收":"已开启后台接收",0).show();
    }
   }catch(RuntimeException e){
    android.widget.Toast.makeText(this,"请在手机设置中打开 NearTalk 的通知管理",1).show();
   }
  });
 }
 volatile int target=-1;
 protected void onNewIntent(Intent i){
  super.onNewIntent(i);target=i.getIntExtra("conversation",-1);
  if(visible==this)web.evaluateJavascript("window.ntOpenNotification&&ntOpenNotification()",null);
 }
 @JavascriptInterface public synchronized int takeTarget(){int t=target;target=-1;return t;}
 @JavascriptInterface public void listen(){runOnUiThread(this::enable);}
 @JavascriptInterface public boolean connected(){return stream.ready;}
 @JavascriptInterface public String pendingPeers(){
  org.json.JSONArray ids=new org.json.JSONArray();
  for(String key:DraftVault.store(this).getAll().keySet())
   if(key.matches("q[1-9][0-9]{0,5}"))ids.put(Integer.parseInt(key.substring(1)));
  return ids.toString();
 }
 @JavascriptInterface public boolean savePending(int id,String value){
  return value!=null&&"ok".equals(DraftVault.access(this,"q"+id,value));
 }
 @JavascriptInterface public String loadDraft(String peer){return DraftVault.access(this,peer,null);}
 @JavascriptInterface public void saveDraft(String peer,String value){if(value!=null)DraftVault.access(this,peer,value);}
 @JavascriptInterface public int takeSessionExit(){
  int status=prefs.getInt("sessionExit",0);
  if(status!=0)prefs.edit().remove("sessionExit").apply();
  return status;
 }
 @JavascriptInterface public boolean paired(){return prefs.contains("session");}
 public class NoticeBridge {
  @JavascriptInterface public boolean enabled(){return backgroundEnabled();}
  @JavascriptInterface public boolean running(){return receiver!=null;}
  @JavascriptInterface public boolean connected(){return stream.ready;}
  @JavascriptInterface public boolean permitted(){return Main.allowed(Main.this);}
  @JavascriptInterface public void change(boolean on){
   runOnUiThread(()->{
    prefs.edit().putBoolean("background",on).apply();
    if(on){requested=false;enable();if(!allowed(Main.this)&&android.os.Build.VERSION.SDK_INT<33)goSettings(false);}
    else stopService(new Intent(Main.this,ReceiverService.class));
    handler.postDelayed(()->{if(visible==Main.this)web.evaluateJavascript("ntNotifyStatus()",null);},750);
   });
  }
  @JavascriptInterface public boolean displayed(double latest){return stats(Main.this).getLong("posted",0)>0;}
  @JavascriptInterface public int takePeer(){return takeTarget();}
  @JavascriptInterface public void settings(){alertAction(3);}
 }
 private volatile int unlockedUid=0;
 // The local vault opens only after an authenticated response for this account.
 @JavascriptInterface public String privateRead(int uid,String key){
  return uid>0 && uid==unlockedUid && prefs.contains("session") ? IdentityVault.access(this,uid,key,null):null;
 }
 @JavascriptInterface public boolean privateSave(int uid,String key,String value){
  return value!=null && uid>0 && uid==unlockedUid && prefs.contains("session") && "ok".equals(IdentityVault.access(this,uid,key,value));
 }
 @JavascriptInterface public void connectPair(int id,String unused,String body){submit(id,body);}
 void submit(int id,String body){
  if(worker.isShutdown())return;
  worker.execute(()->{
   HttpsURLConnection conn=null;
   String result="503";long time=0;
   try{
    JSONObject request=new JSONObject(body);
    String op=request.getString("op");
    if(op.equals("send")&&(!request.has("box")||request.has("text")||request.has("jpeg")||request.has("audio"))){reply(id,"412",0);return;}
    boolean login=op.equals("login")||op.equals("register");
    String token=prefs.getString("session",null);
    if(!login&&token==null){reply(id,"401",0);return;}
    conn=(HttpsURLConnection)new URL("https://"+HOST+":18443/full").openConnection();
    conn.setSSLSocketFactory(factory);conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(5500);conn.setReadTimeout(7500);
    conn.setUseCaches(false);conn.setRequestMethod("POST");conn.setDoOutput(true);conn.setRequestProperty("Content-Type","application/json");
    if(!login)conn.setRequestProperty("Accept-Encoding","gzip");
    if(!login)conn.setRequestProperty("Authorization","Bearer "+token);
    byte[] payload=body.getBytes("UTF-8");
    conn.setFixedLengthStreamingMode(payload.length);
    try(OutputStream out=conn.getOutputStream()){out.write(payload);}
    int status=conn.getResponseCode();time=conn.getDate();result=Integer.toString(status);
    if(status==200){
     try(InputStream raw=conn.getInputStream();
         InputStream in="gzip".equalsIgnoreCase(conn.getContentEncoding())?new java.util.zip.GZIPInputStream(raw):raw;
         ByteArrayOutputStream out=new ByteArrayOutputStream()){
      byte[] buf=new byte[16384];int n;
      while((n=in.read(buf))!=-1){if(out.size()+n>9000000)throw new IOException();out.write(buf,0,n);}
      result=out.toString("UTF-8");
     }
     if(!login&&result.indexOf("\"private104\"")>=0){
      JSONObject info=new JSONObject(result);
      if(info.optBoolean("private104")&&info.has("me"))unlockedUid=info.getJSONObject("me").getInt("id");
     }
     if(login){
      unlockedUid=0;
      String session=new JSONObject(result).getString("session");
      if(!session.matches("[a-f0-9]{64}"))throw new IOException();
      DraftVault.clear(this);
      prefs.edit().remove("sessionExit").putString("session",session).commit();
      runOnUiThread(()->{stream.stop();resetAlerts(this);if(visible==this)enable();});
      result="{\"ok\":true}";
     }
    }
    if(!login&&(status==401||status==423||(op.equals("logout")||op.equals("confirmExit"))&&status==200)){
     if(status==200&&op.equals("confirmExit")&&unlockedUid>0)IdentityVault.clear(this,unlockedUid);
     unlockedUid=0;
     prefs.edit().remove("session").putInt("sessionExit",status).commit();
     DraftVault.clear(this);
     runOnUiThread(()->{stream.stop();stopService(new Intent(this,ReceiverService.class));resetAlerts(this);});
    }
   }catch(SSLException ex){result="495";}catch(java.net.SocketTimeoutException ex){result="408";}catch(java.net.SocketException|EOFException ex){result="598";}catch(Exception e){result="503";}finally{if(conn!=null)conn.disconnect();}
   reply(id,result,time);
  });
 }
 void reply(int id,String result,long time){
  if(id<0)return;
  String encoded=android.util.Base64.encodeToString(result.getBytes(java.nio.charset.StandardCharsets.UTF_8),2);
  runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("window.ntReply&&ntReply("+id+",'"+encoded+"',"+time+")",null);});
 }
 protected void onPause(){
  if(!townPermission&&townEpoch!=0)endTown(null);
  if(visible==this)visible=null;
  resumed=false;
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  finishVoice(false);
  if(listener!=null)finishLocation(null);
  if(paired())submit(-1,"{\"version\":12,\"op\":\"pause\"}");
  if(web!=null){
   web.evaluateJavascript("window.appForeground&&appForeground(false)",null);
   if(receiver==null)stream.stop();web.onPause();
  }
  super.onPause();
 }
 protected void onResume(){super.onResume();resumed=true;visible=this;badge(this);refreshTestBadge(this);
  if(web!=null){
   web.onResume();
   updates.resumeInstall();
   if(paired())updates.check(false);
   web.evaluateJavascript("window.appForeground&&appForeground(true);window.ntScreenPrivacy&&ntScreenPrivacy();window.ntOpenNotification&&ntOpenNotification();window.ntNotifyStatus&&ntNotifyStatus()",null);
   enable();
  }}
 protected void onDestroy(){if(visible==this)visible=null;if(receiver==null&&visible==null)stream.stop();worker.shutdown();if(web!=null)web.destroy();super.onDestroy();}
}
