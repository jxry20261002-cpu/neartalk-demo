package app.neartalk.preview;
import android.content.*;
import android.net.Uri;
import android.database.*;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public final class UpdateFileProvider extends ContentProvider {
 static final Uri URI=Uri.parse("content://app.neartalk.preview.update/update.apk");
 static File apk(Context c){return new File(c.getCacheDir(),"verified-update.apk");}
 @Override public boolean onCreate(){return true;}
 private void check(Uri u){if(!URI.equals(u))throw new IllegalArgumentException();}
 @Override public String getType(Uri u){check(u);return "application/vnd.android.package-archive";}
 @Override public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{
  check(u);if(!"r".equals(mode))throw new FileNotFoundException();
  return ParcelFileDescriptor.open(apk(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
 }
 @Override public Cursor query(Uri u,String[] projection,String sel,String[] args,String sort){
  check(u);String[] keys=projection!=null?projection:new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
  MatrixCursor c=new MatrixCursor(keys);Object[] values=new Object[keys.length];
  for(int i=0;i<keys.length;i++){if(OpenableColumns.DISPLAY_NAME.equals(keys[i]))values[i]="NearTalk-update.apk";else if(OpenableColumns.SIZE.equals(keys[i]))values[i]=apk(getContext()).length();}
  c.addRow(values);return c;
 }
 @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
 @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
 @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
}
