package app.neartalk.lab04;

// Keep a high-water mark even after dismissing a conversation. A snapshot may
// shrink after a recall. The count may decrease but the alert floor must not.
final class NoticeState {
 static final int IGNORE=0, SILENT=1, ALERT=2;
 static int reconcile(long high,int previous,long seq,int unread){
  if(seq<=0||unread<=0)return IGNORE;
  if(seq>high)return ALERT;
  if(previous==0||previous==unread)return IGNORE;
  return SILENT;
 }
 // A pending marker represents a failed submission, never an OS dismissal.
 static int reconcile(long high,int previous,long seq,int unread,long pending){
  if(pending>0&&pending==seq&&seq==high&&unread>0&&previous>0)return ALERT;
  return reconcile(high,previous,seq,unread);
 }
 static long retryBase(int failures){
  return Math.min(120000L,1000L<<Math.min(failures,7));
 }
 static boolean acceptsPin(String primary,String next,String fingerprint){
  return fingerprint!=null&&fingerprint.matches("[A-F0-9]{64}")&&
   (fingerprint.equals(primary)||fingerprint.equals(next));
 }
}
