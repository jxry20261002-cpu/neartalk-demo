package app.neartalk.preview;
import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class InboxService extends Service {
 private ScheduledExecutorService worker;
 private volatile boolean stopped=false;
 private final Handler main=new Handler(Looper.getMainLooper());
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent i,int flags,int startId){
  if(!NoticeState.enabled(this)||!NoticeState.permitted(this)){stopSelf();return START_NOT_STICKY;}
  if(worker!=null)return START_NOT_STICKY;
  NoticeState.channels(this);
  Notification n=new Notification.Builder(this,NoticeState.STATUS)
   .setSmallIcon(NoticeState.icon(this)).setContentTitle("NearTalk 后台消息提醒")
   .setContentText("内测提醒已开启 · 点此返回 NearTalk").setShowWhen(false)
   .setOngoing(true).setVisibility(Notification.VISIBILITY_PRIVATE)
   .setContentIntent(NoticeState.open(this,0)).build();
  try{
   if(Build.VERSION.SDK_INT>=29)startForeground(NoticeState.SERVICE_ID,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
   else startForeground(NoticeState.SERVICE_ID,n);
  }catch(RuntimeException e){stopSelf();return START_NOT_STICKY;}
  NoticeState.running=true;
  worker=Executors.newSingleThreadScheduledExecutor();
  worker.scheduleWithFixedDelay(this::poll,0,12,TimeUnit.SECONDS);
  return START_NOT_STICKY;
 }
 private void halt(){
  main.post(()->{if(!stopped)stopSelf();});
 }
 private void poll(){
  if(stopped)return;
  if(!NoticeState.enabled(this)||!NoticeState.permitted(this)){halt();return;}
  if(NoticeState.active)return;
  try{
   Vault v=new Vault(this);
   String session=v.read();
   if(!session.startsWith(GateConfig.BASE)||session.length()!=GateConfig.BASE.length()+32){halt();return;}
   String result=PairClient.request(session,"{\"version\":12,\"op\":\"inbox\"}");
   if(stopped||NoticeState.active||!NoticeState.enabled(this)||!session.equals(v.read()))return;
   if("401".equals(result)||"423".equals(result)){halt();return;}
   if(!result.startsWith("{"))return;
   JSONObject j=new JSONObject(result);
   if(!j.optBoolean("notificationSupport"))return;
   NoticeState.announce(this,j.optLong("latest",0),j.optInt("peer",0),j.optInt("unread",0));
  }catch(Exception e){/* Network or temporary server fault; next poll retries without changing read state. */}
 }
 @Override public void onTimeout(int startId,int fgsType){stopSelf();}
 @Override public void onDestroy(){
  stopped=true;NoticeState.running=false;
  if(worker!=null){worker.shutdownNow();worker=null;}
  stopForeground(STOP_FOREGROUND_REMOVE);
  super.onDestroy();
 }
}
