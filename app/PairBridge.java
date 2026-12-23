package app.neartalk.preview;
import android.webkit.*;
import java.util.concurrent.atomic.AtomicBoolean;
public final class PairBridge {
 private final WebView web;
 private final AtomicBoolean busy=new AtomicBoolean();
 private final Vault vault;
 PairBridge(WebView w){web=w;vault=new Vault(w.getContext());}
 private String process(String code,String json)throws Exception{
  org.json.JSONObject body=new org.json.JSONObject(json);
  String op=body.getString("op");
  String old=vault.read();
  boolean signup=op.equals("register"),login=op.equals("login");
  String base=GateConfig.BASE;
  if(!signup&&!login&&(!old.startsWith(base)||old.length()!=base.length()+32))return "401";
  String target=signup||login?base+"00000000000000000000000000000000":old;
  if(op.equals("logout")){NoticeState.reset(web.getContext());vault.save("");}
  String reply=PairClient.request(target,json);
  if((login||signup)&&reply.startsWith("{")){
   String token=new org.json.JSONObject(reply).getString("session");
   NoticeState.reset(web.getContext());vault.save(base+token);return "{\"ok\":true}";
  }
  return reply;
 }
 // Pause the quota/presence clock independently of the suspended WebView.
 void pauseSession(){
  new Thread(()->{
   long until=android.os.SystemClock.elapsedRealtime()+12000;
   while(!NoticeState.active&&android.os.SystemClock.elapsedRealtime()<until){
    if(busy.compareAndSet(false,true)){
     try{
      if(!NoticeState.active){
       String session=vault.read();
       if(session.startsWith(GateConfig.BASE)&&session.length()==GateConfig.BASE.length()+32)
        PairClient.request(session,"{\"version\":12,\"op\":\"pause\"}");
      }
     }catch(Exception ignored){}finally{busy.set(false);}
     return;
    }
    try{Thread.sleep(120);}catch(InterruptedException e){return;}
   }
  }).start();
 }
 private void done(int id,String v){
  String data=android.util.Base64.encodeToString(v.getBytes(java.nio.charset.StandardCharsets.UTF_8),2);
  web.post(()->{if(web.isAttachedToWindow())web.evaluateJavascript("window.ntReply&&ntReply("+id+",'"+data+"')",null);});
 }
 @JavascriptInterface public void connectPair(int id,String code,String json){
  if(!busy.compareAndSet(false,true)){done(id,"429");return;}
  new Thread(()->{
   String v;
   try{v=process(code,json);}catch(javax.net.ssl.SSLException ex){v="495";}catch(java.net.SocketTimeoutException ex){v="408";}catch(java.net.ConnectException ex){v="521";}catch(java.net.NoRouteToHostException ex){v="523";}catch(Exception ex){v="503";}
   busy.set(false);done(id,v);
  }).start();
 }
}
