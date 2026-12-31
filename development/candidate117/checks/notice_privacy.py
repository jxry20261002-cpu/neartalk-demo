from pathlib import Path
import sys
src = Path('stage/src/Main.java').read_text()
before = Path(sys.argv[1]).read_text()
assert before.replace('versionCode="115"', 'versionCode="117"').replace('0.9.80','0.9.81') == Path('stage/AndroidManifest.xml').read_text()
shared = src.split('static Notification.Builder messageNotice(')[1].split('static boolean postUnread')[0]
assert 'String text=test?"这是一条测试通知":"你有新消息";' in shared
assert shared.count('.setContentTitle("NearTalk").setContentText(text)') == 2
assert 'setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(redacted)' in shared
for token in ['setNumber','from','setContentIntent','setExtras','setStyle','setSubText','setTicker']:
    assert token not in shared
for token in ['setFullScreenIntent','setBypassDnd','deleteNotificationChannel','setShowWhenLocked','setTurnScreenOn']:
    assert token not in src
assert 'messageNotice(c,false).setOnlyAlertOnce(!alert)' in src
assert 'messageNotice(c,true).setNumber(1)' in src
assert 'setNumber(count).setContentIntent(open(c,from))' in src
assert 'handler.postDelayed(scheduledTest,5000)' in src
assert 'old.hasUserSetImportance(),old.hasUserSetSound()' in src
print('PASS fixed private text, redaction, shared test path, permissions and user overrides (source checks)')
