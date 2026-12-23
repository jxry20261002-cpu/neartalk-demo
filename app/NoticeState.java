package app.neartalk.preview;
import android.app.*;
import android.content.*;
import android.os.Build;

final class NoticeState {
 static final int SERVICE_ID=9701,MESSAGE_ID=9702;
 static final String STATUS="nt096_status", SOUND="nt096_messages", QUIET="nt096_quiet", EXTRA_PEER="nt_notice_peer";
 static volatile boolean active=false,running=false;
 static synchronized SharedPreferences prefs(Context c){return c.getSharedPreferences("nt096_notice",0);}
 static boolean enabled(Context c){return prefs(c).getBoolean("enabled",false);}
 static boolean permitted(Context c){
  return (Build.VERSION.SDK_INT<33||c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==0)&&manager(c).areNotificationsEnabled();
 }
 static NotificationManager manager(Context c){return c.getSystemService(NotificationManager.class);}
 static synchronized boolean displayed(Context c,long latest){
  if(latest<0||!active)return false;
  SharedPreferences p=prefs(c);
  boolean announced=latest>0&&latest<=p.getLong("notified",0);
  if(latest>p.getLong("cursor",0))p.edit().putLong("cursor",latest).apply();
  return announced;
 }
 static synchronized void reset(Context c){
  prefs(c).edit().remove("cursor").remove("notified").putBoolean("enabled",false).apply();
  stop(c);manager(c).cancel(MESSAGE_ID);
 }
 static void stop(Context c){c.stopService(new Intent(c,InboxService.class));}
 static boolean start(Context c){
  if(!enabled(c)||!permitted(c)||running)return false;
  try{c.startForegroundService(new Intent(c,InboxService.class));return true;}
  catch(RuntimeException e){return false;}
 }
 static PendingIntent open(Context c,int peer){
  Intent i=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  if(peer>0)i.putExtra(EXTRA_PEER,peer);
  return PendingIntent.getActivity(c,peer>0?MESSAGE_ID:SERVICE_ID,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
 }
 static void channels(Context c){
  NotificationManager m=manager(c);
  NotificationChannel status=new NotificationChannel(STATUS,"后台提醒运行状态",NotificationManager.IMPORTANCE_LOW);
  status.setDescription("后台内测提醒正在运行");status.setSound(null,null);status.setShowBadge(false);
  NotificationChannel sound=new NotificationChannel(SOUND,"聊天消息",NotificationManager.IMPORTANCE_HIGH);
  sound.setDescription("新消息提醒");sound.enableVibration(true);sound.setVibrationPattern(new long[]{0,180,120,180});
  sound.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
  android.net.Uri uri=android.net.Uri.parse("android.resource://"+c.getPackageName()+"/raw/nt_message");
  sound.setSound(uri,new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT).build());
  NotificationChannel quiet=new NotificationChannel(QUIET,"聊天消息（静音）",NotificationManager.IMPORTANCE_DEFAULT);
  quiet.setSound(null,null);quiet.enableVibration(true);quiet.setVibrationPattern(new long[]{0,180,120,180});quiet.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
  m.createNotificationChannels(java.util.Arrays.asList(status,sound,quiet));
 }
 static int icon(Context c){
  int id=c.getResources().getIdentifier("ic_notify","drawable",c.getPackageName());
  return id!=0?id:android.R.drawable.ic_dialog_info;
 }
 static synchronized boolean announce(Context c,long latest,int peer,int count){
  SharedPreferences p=prefs(c);
  if(!enabled(c)||active||!permitted(c)||peer<=0||count<=0||latest<=p.getLong("cursor",0))return false;
  String channel=p.getBoolean("sound",true)?SOUND:QUIET;
  NotificationChannel ch=manager(c).getNotificationChannel(channel);
  if(ch==null||ch.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
  Notification n=new Notification.Builder(c,channel)
   .setSmallIcon(icon(c)).setContentTitle("NearTalk").setContentText("收到 "+count+" 条未读消息，点击查看")
   .setCategory(Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE)
   .setNumber(count).setAutoCancel(true).setShowWhen(true).setOnlyAlertOnce(false)
   .setContentIntent(open(c,peer)).build();
  try{manager(c).notify(MESSAGE_ID,n);}
  catch(RuntimeException e){return false;}
  p.edit().putLong("cursor",latest).putLong("notified",latest).apply();
  return true;
 }
}
