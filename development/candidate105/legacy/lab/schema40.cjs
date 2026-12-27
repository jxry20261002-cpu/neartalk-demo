'use strict'
// Additive migration. Existing members have no reliable registration timestamp.
module.exports=db=>{
 if(!db.prepare('pragma table_info(msgs)').all().some(c=>c.name==='report'))db.exec('ALTER TABLE msgs ADD COLUMN report INTEGER DEFAULT 0')
 if(!db.prepare('pragma table_info(msgs)').all().some(c=>c.name==='retracted')){
  db.exec(`BEGIN IMMEDIATE; ALTER TABLE msgs ADD COLUMN retracted INTEGER NOT NULL DEFAULT 0;
    UPDATE msgs SET retracted=1 WHERE peer IN(0,-1) AND text='已由管理员撤回'; COMMIT;`)
 }
 db.exec(`
 CREATE TABLE IF NOT EXISTS city_room(uid INTEGER PRIMARY KEY,code INTEGER NOT NULL,cursor INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS group_cases(seq INTEGER PRIMARY KEY,peer INTEGER,target INTEGER,excerpt TEXT,opened INTEGER,closed INTEGER,decision TEXT,actor INTEGER);
 CREATE TABLE IF NOT EXISTS media_retire(post INTEGER PRIMARY KEY,since INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS media_usage(bucket INTEGER,kind TEXT,bytes INTEGER,PRIMARY KEY(bucket,kind));
 CREATE INDEX IF NOT EXISTS group_expiry ON msgs(time) WHERE peer IN (0,-1);
 CREATE INDEX IF NOT EXISTS pending_groups ON group_cases(peer,closed);
 CREATE TABLE IF NOT EXISTS case_media(case_id INTEGER PRIMARY KEY,mid INTEGER,kind TEXT,body TEXT,media BLOB);
 CREATE TABLE IF NOT EXISTS exit_requests(uid INTEGER PRIMARY KEY,opened INTEGER,status TEXT,updated INTEGER);
 CREATE TABLE IF NOT EXISTS group_sends(uid INTEGER,nonce TEXT,peer INTEGER,digest TEXT,seq INTEGER,ts INTEGER,PRIMARY KEY(uid,nonce));
 CREATE TABLE IF NOT EXISTS room_media(seq INTEGER PRIMARY KEY,jpeg BLOB NOT NULL,raw_bytes INTEGER NOT NULL,ts INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS expire_room_media ON room_media(ts);
 CREATE TRIGGER IF NOT EXISTS clear_room_media AFTER DELETE ON msgs WHEN OLD.peer IN (0,-1)
 BEGIN DELETE FROM room_media WHERE seq=OLD.seq; END;
 CREATE TRIGGER IF NOT EXISTS recall_room_media AFTER UPDATE OF text ON msgs WHEN NEW.peer IN (0,-1) AND NEW.text<>OLD.text
 BEGIN DELETE FROM room_media WHERE seq=NEW.seq; END;
 CREATE INDEX IF NOT EXISTS expire_sends ON group_sends(ts);
 CREATE TABLE IF NOT EXISTS joins(uid INTEGER PRIMARY KEY,ts INTEGER);
 CREATE TABLE IF NOT EXISTS activity(uid INTEGER,day TEXT,stamp INTEGER,build INTEGER,PRIMARY KEY(uid,day));
 CREATE TABLE IF NOT EXISTS traffic_day(day TEXT PRIMARY KEY,dm INTEGER DEFAULT 0,rose INTEGER DEFAULT 0,lilac INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS events40(ts INTEGER,actor INTEGER,op TEXT,target INTEGER,ref INTEGER);
 CREATE TABLE IF NOT EXISTS passes(id INTEGER PRIMARY KEY,digest TEXT UNIQUE,issued INTEGER,expires INTEGER,used INTEGER,revoked INTEGER);
 CREATE TABLE IF NOT EXISTS telemetry_start(ts INTEGER PRIMARY KEY);
 INSERT INTO telemetry_start SELECT unixepoch()*1000 WHERE NOT EXISTS(SELECT 1 FROM telemetry_start);
 INSERT OR IGNORE INTO group_cases SELECT seq,peer,id,text,unixepoch()*1000,NULL,NULL,NULL FROM msgs WHERE peer IN(0,-1) AND report=1;
 CREATE TRIGGER IF NOT EXISTS file_case AFTER UPDATE OF report ON msgs WHEN NEW.report=1 AND NEW.peer IN(0,-1) BEGIN
 INSERT INTO group_cases(seq,peer,target,excerpt,opened) VALUES(NEW.seq,NEW.peer,NEW.id,NEW.text,unixepoch()*1000)
 ON CONFLICT(seq) DO UPDATE SET excerpt=excluded.excerpt,opened=excluded.opened,closed=NULL,decision=NULL,actor=NULL WHERE closed IS NOT NULL;
 END;
 CREATE TRIGGER IF NOT EXISTS close_case AFTER UPDATE OF report ON msgs WHEN OLD.report=1 AND NEW.report=0 BEGIN
 UPDATE group_cases SET closed=unixepoch()*1000,decision=CASE WHEN NEW.text='已由管理员撤回' THEN 'hide' ELSE 'dismiss' END,actor=1,excerpt=NULL WHERE seq=OLD.seq AND closed IS NULL;
 END;
 CREATE TRIGGER IF NOT EXISTS clear_media AFTER UPDATE OF status ON moderation WHEN NEW.status<>'pending' BEGIN DELETE FROM case_media WHERE case_id=NEW.id; END;
 CREATE TRIGGER IF NOT EXISTS daily_group AFTER INSERT ON msgs WHEN NEW.peer IN(0,-1) AND NEW.id<>1 BEGIN
 INSERT INTO traffic_day(day,rose,lilac) VALUES(date(NEW.time/1000,'unixepoch','+8 hours'),NEW.peer=0,NEW.peer=-1)
 ON CONFLICT(day) DO UPDATE SET rose=rose+excluded.rose,lilac=lilac+excluded.lilac; END;
 CREATE TRIGGER IF NOT EXISTS city_media_delete AFTER DELETE ON msgs WHEN OLD.peer < -1
 BEGIN DELETE FROM room_media WHERE seq=OLD.seq; END;
 CREATE TRIGGER IF NOT EXISTS city_media_recall AFTER UPDATE OF text ON msgs WHEN NEW.peer < -1 AND NEW.text<>OLD.text
 BEGIN DELETE FROM room_media WHERE seq=NEW.seq; END;
 CREATE TRIGGER IF NOT EXISTS city_report AFTER UPDATE OF report ON msgs WHEN NEW.report=1 AND NEW.peer < -1 BEGIN
 INSERT INTO group_cases(seq,peer,target,excerpt,opened) VALUES(NEW.seq,NEW.peer,NEW.id,NEW.text,unixepoch()*1000)
 ON CONFLICT(seq) DO UPDATE SET excerpt=excluded.excerpt,opened=excluded.opened,closed=NULL,decision=NULL,actor=NULL WHERE closed IS NOT NULL;
 END;
 CREATE TRIGGER IF NOT EXISTS daily_city AFTER INSERT ON msgs WHEN NEW.peer < -1 AND NEW.id<>1 BEGIN
 INSERT INTO traffic_day(day,rose) VALUES(date(NEW.time/1000,'unixepoch','+8 hours'),1)
 ON CONFLICT(day) DO UPDATE SET rose=rose+1; END;
 CREATE TRIGGER IF NOT EXISTS daily_dm AFTER INSERT ON direct WHEN NEW.sender<>1 BEGIN
 INSERT INTO traffic_day(day,dm) VALUES(date(NEW.ts/1000,'unixepoch','+8 hours'),1) ON CONFLICT(day) DO UPDATE SET dm=dm+1; END;
 CREATE TRIGGER IF NOT EXISTS track_join AFTER INSERT ON users BEGIN INSERT OR IGNORE INTO joins VALUES(NEW.id,unixepoch()*1000); END;
 CREATE INDEX IF NOT EXISTS sent_time40 ON direct(ts);
 `)
}
