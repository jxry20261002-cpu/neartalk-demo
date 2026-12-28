"""Run the actual migration and AES-GCM envelope on the JVM with test-only key/preferences adapters."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
src=Path(__file__).resolve().parents[1]/"stage"/"src"
java=(src/"SessionVault.java").read_text()
for name in ["Main","DraftVault","UpdateBridge"]:
    text=(src/(name+".java")).read_text()
    assert 'SessionVault.read(' in text
    assert '.getString("session",' not in text and '.putString("session",' not in text
assert 'SessionVault.clearCurrent(prefs,token,status)' in (src/'Main.java').read_text()
java='\n'.join(line for line in java.splitlines() if not line.startswith(('package ','import android')))
java=java[:java.index(' private static SecretKey key')] + """
 static boolean down;
 static SecretKey key() throws Exception {
  if(down)throw new Exception();
  if(cached==null)cached=KeyGenerator.getInstance("AES").generateKey();
  return cached;
 }
""" + java[java.index(' private static String open'):]
java+="""
class Base64 {
 static int NO_WRAP=0;
 static String encodeToString(byte[] b,int flag){return java.util.Base64.getEncoder().encodeToString(b);}
 static byte[] decode(String s,int flag){return java.util.Base64.getDecoder().decode(s);}
}
class SharedPreferences {
 java.util.Map<String,String> values=new java.util.HashMap<>();
 SharedPreferences edit(){return this;}
 SharedPreferences putString(String k,String s){values.put(k,s);return this;}
 SharedPreferences putInt(String k,int i){return putString(k,""+i);}
 SharedPreferences remove(String k){values.remove(k);return this;}
 boolean commit(){return true;}
 boolean contains(String k){return values.containsKey(k);}
 String getString(String k,String d){return values.getOrDefault(k,d);}
}
class Verify {
 public static void main(String[] args){
  String a="a".repeat(64),b="b".repeat(64),slot="sealedSession106";
  SharedPreferences p=new SharedPreferences().putString("session",a);
  SessionVault.down=true;
  assert SessionVault.read(p)==null && p.contains("session");
  SessionVault.down=false;
  assert a.equals(SessionVault.read(p))&&!p.contains("session")&&!p.values.containsValue(a);
  String box=p.getString(slot,"");
  assert SessionVault.write(p,a)&&!box.equals(p.getString(slot,""));
  assert SessionVault.write(p,b)&&!SessionVault.clearCurrent(p,a,401);
  assert b.equals(SessionVault.read(p));
  p.putString(slot,"invalid").putString("session",a);
  assert SessionVault.read(p)==null;
  assert SessionVault.write(p,b)&&SessionVault.clearCurrent(p,b,401);
  assert SessionVault.read(p)==null&&!p.contains(slot)&&!p.contains("session");
  System.out.println("PASS JVM migration, unavailable provider, fresh IV, stale 401, invalid envelope, logout");
 }
}
"""
with TemporaryDirectory() as d:
    file=Path(d)/'Verify.java'
    file.write_text(java)
    subprocess.run(['javac',str(file)],check=True)
    subprocess.run(['java','-ea','-cp',d,'Verify'],check=True)
