package app.neartalk.lab04;
class NoticeTest {
 static void check(boolean value){if(!value)throw new AssertionError();}
 public static void main(String[] args){
  check(NoticeState.reconcile(0,0,1,1)==NoticeState.ALERT);
  check(NoticeState.reconcile(5,3,8,6)==NoticeState.ALERT);
  check(NoticeState.reconcile(8,6,8,6)==NoticeState.IGNORE);
  check(NoticeState.reconcile(8,6,8,4)==NoticeState.SILENT);
  check(NoticeState.reconcile(8,6,6,4)==NoticeState.SILENT);
  check(NoticeState.reconcile(8,0,8,6)==NoticeState.IGNORE);
  check(NoticeState.reconcile(9,0,8,3)==NoticeState.IGNORE);
  check(NoticeState.reconcile(9,0,10,1)==NoticeState.ALERT);
  String pin="A".repeat(64),next="B".repeat(64),other="C".repeat(64);
  check(NoticeState.acceptsPin(pin,"",pin));
  check(!NoticeState.acceptsPin(pin,"",next));
  check(NoticeState.acceptsPin(pin,next,next));
  check(!NoticeState.acceptsPin(pin,next,other));
  check(!NoticeState.acceptsPin(pin,"",""));
  System.out.println("PASS alert high-water, read-before-event, recall, silent count correction, dual pin transition");
 }
}
