package app.neartalk.lab04;

public class NoticeTest {
 public static void main(String[] args){
  for(int sdk=26;sdk<=36;sdk++)for(int mask=0;mask<64;mask++){
   boolean upgrade=NoticePolicy.upgrade(sdk,(mask&1)!=0,(mask&2)!=0,(mask&4)!=0,
    (mask&8)!=0,(mask&16)!=0,(mask&32)!=0);
   if(upgrade!=(sdk>=30 && mask==37))throw new AssertionError(sdk+" "+mask);
  }
  System.out.println("PASS 704 channel migration decisions");
 }
}
