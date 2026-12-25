package app.neartalk.lab04;
import java.io.*;
import java.nio.file.*;
import javax.crypto.AEADBadTagException;
class BlockTest {
 static void require(boolean condition){if(!condition)throw new AssertionError();}
 public static void main(String[] args)throws Exception{
  File dir=Files.createTempDirectory("nt-block-test").toFile();
  Path apk=Path.of(args[0]),stream=Path.of(args[1]),key=Path.of(args[2]);
  int size=Math.toIntExact(Files.size(apk)),wire=Math.toIntExact(Files.size(stream));
  BlockUpdate update=new BlockUpdate(dir,size,wire,args[3]);
  int resumeAt=size>BlockUpdate.BLOCK?BlockUpdate.BLOCK:0;
  int next=update.offset(resumeAt);
  byte[] sample;
  try(InputStream in=Files.newInputStream(stream)){sample=in.readNBytes(Math.min(wire-1,next+500));}
  try{
   update.receive(new ByteArrayInputStream(sample),Files.newInputStream(key),0,x->{});
   throw new AssertionError("short transfer accepted");
  }catch(EOFException good){}
  require(update.start()==resumeAt);
  Files.write(update.partial.toPath(),new byte[]{1,2,3},StandardOpenOption.APPEND);
  require(update.start()==resumeAt);
  try(InputStream in=Files.newInputStream(Path.of(args[4]));InputStream secret=Files.newInputStream(key)){
   update.receive(in,secret,update.start(),x->{});
  }
  update.checkDigest();
  require(Files.mismatch(apk,update.partial.toPath())==-1);
  try(RandomAccessFile f=new RandomAccessFile(update.partial,"rw")){f.write(0);}
  try{update.checkDigest();throw new AssertionError("damaged cached APK accepted");}
  catch(IOException good){require(!update.partial.exists());}
  // Authentication needs a complete record even when the entire APK fits in one.
  try(InputStream in=Files.newInputStream(stream)){sample=in.readNBytes(Math.min(wire,BlockUpdate.BLOCK+BlockUpdate.OVERHEAD));}
  sample[99]^=1;
  try(InputStream secret=Files.newInputStream(key)){
   update.receive(new ByteArrayInputStream(sample),secret,0,x->{});
   throw new AssertionError("bad block accepted");
  }catch(AEADBadTagException good){require(update.start()==0);}
  try{new BlockUpdate(dir,size,wire-1,args[3]);throw new AssertionError();}
  catch(IOException good){}
  try{new BlockUpdate(dir,BlockUpdate.MAX+1,wire,args[3]);throw new AssertionError();}
  catch(IOException good){}
  System.out.println("PASS v2 interrupted transfer, "+(resumeAt==0?"single-block restart":"multi-block resume")+", full APK, tamper and size rejection");
 }
}
