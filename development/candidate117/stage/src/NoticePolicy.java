package app.neartalk.lab04;

final class NoticePolicy {
 // Only move an untouched standard channel when Android exposes both user flags.
 static boolean upgrade(int sdk, boolean enabled, boolean alternate, boolean standard,
                        boolean userImportance, boolean userSound, boolean defaults) {
  return sdk>=30 && enabled && !alternate && standard && !userImportance && !userSound && defaults;
 }
}
