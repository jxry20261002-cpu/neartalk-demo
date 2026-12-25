SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;
CREATE SCHEMA nt_trial50;
CREATE FUNCTION nt_trial50.allowed(viewer bigint, other bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT NOT EXISTS(SELECT 1 FROM privileges WHERE uid=other AND suspended=1)
 AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=viewer AND target=other) OR (target=viewer AND owner=other))
$$;
CREATE FUNCTION nt_trial50.charge(who bigint, stamp bigint, active boolean) RETURNS TABLE(day text, "left" bigint, vip boolean, until bigint)
    LANGUAGE plpgsql
    AS $$
DECLARE prior bigint; start_ms bigint; used_ms bigint; d text; paid bigint;
BEGIN
 start_ms:=((stamp+28800000)/86400000)*86400000-28800000;
 d:=to_char(to_timestamp(stamp/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD');
 SELECT COALESCE((SELECT until_ms FROM privileges WHERE uid=who),0) INTO paid;
 SELECT tick FROM nt_state WHERE uid=who INTO prior;
 IF prior IS NOT NULL AND stamp>=prior AND stamp-prior<=10000 AND stamp>paid THEN
  INSERT INTO usage_day VALUES(who,d,stamp-greatest(prior,start_ms,paid))
   ON CONFLICT ON CONSTRAINT usage_day_pkey DO UPDATE SET ms=least(3600000,usage_day.ms+excluded.ms)
   WHERE usage_day.ms<3600000;
 END IF;
 INSERT INTO nt_state(uid,tick) VALUES(who,CASE WHEN active THEN stamp END)
 ON CONFLICT(uid) DO UPDATE SET tick=excluded.tick;
 SELECT COALESCE((SELECT ms FROM usage_day u WHERE u.uid=who AND u.day=d),0) INTO used_ms;
 RETURN QUERY SELECT d,greatest(0::bigint,(3600000-used_ms+999)/1000),paid>stamp,paid;
END $$;
CREATE FUNCTION nt_trial50.index_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 INSERT INTO nt_threads VALUES(NEW.sender,NEW.recipient,NEW.id),(NEW.recipient,NEW.sender,NEW.id)
 ON CONFLICT(owner,peer) DO UPDATE SET mid=greatest(nt_threads.mid,excluded.mid);
 RETURN NEW;
END $$;
CREATE FUNCTION nt_trial50.nt_cases() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.peer IN (0,-1) AND NEW.report=1 THEN
  INSERT INTO group_cases(seq,peer,target,excerpt,opened)
   VALUES(NEW.seq,NEW.peer,NEW.id,NEW.text,floor(extract(epoch FROM clock_timestamp()))::bigint*1000)
   ON CONFLICT(seq) DO UPDATE SET excerpt=EXCLUDED.excerpt,opened=EXCLUDED.opened,closed=NULL,
   decision=NULL,actor=NULL WHERE group_cases.closed IS NOT NULL;
 END IF;
 IF OLD.report=1 AND NEW.report=0 THEN
  UPDATE group_cases SET closed=floor(extract(epoch FROM clock_timestamp()))::bigint*1000,
   decision=CASE WHEN NEW.text='已由管理员撤回' THEN 'hide' ELSE 'dismiss' END,
   actor=1,excerpt=NULL WHERE seq=OLD.seq AND closed IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION nt_trial50.nt_clear() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.status<>'pending' THEN DELETE FROM case_media WHERE case_id=NEW.id; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION nt_trial50.nt_daily() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE local_day text;
BEGIN
 IF TG_TABLE_NAME='msgs' THEN
  IF NEW.peer IN (0,-1) AND NEW.id<>1 THEN
   local_day:=to_char(to_timestamp(NEW.time/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD');
   INSERT INTO traffic_day(day,rose,lilac) VALUES(local_day,(NEW.peer=0)::int,(NEW.peer=-1)::int)
    ON CONFLICT(day) DO UPDATE SET rose=traffic_day.rose+EXCLUDED.rose,lilac=traffic_day.lilac+EXCLUDED.lilac;
  END IF;
 ELSIF NEW.sender<>1 THEN
  local_day:=to_char(to_timestamp(NEW.ts/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD');
  INSERT INTO traffic_day(day,dm) VALUES(local_day,1)
   ON CONFLICT(day) DO UPDATE SET dm=traffic_day.dm+1;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION nt_trial50.nt_join() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 INSERT INTO joins VALUES(NEW.id,floor(extract(epoch FROM clock_timestamp()))::bigint*1000) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE FUNCTION nt_trial50.pulse(bearer text) RETURNS TABLE(uid bigint, stamp bigint, day text, "left" bigint, vip boolean, until bigint)
    LANGUAGE plpgsql
    AS $$
DECLARE who bigint; t bigint;
BEGIN
 SELECT u.id INTO who FROM users u WHERE u.session=bearer AND u.expires>floor(extract(epoch FROM clock_timestamp())*1000)::bigint FOR UPDATE;
 IF who IS NULL THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM privileges p WHERE p.uid=who AND p.suspended=1) THEN
  RAISE EXCEPTION 'suspended' USING ERRCODE='NT423';
 END IF;
 t:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint;
 RETURN QUERY SELECT who,t,q.* FROM charge(who,t,true) q;
END $$;
CREATE FUNCTION nt_trial50.retire_blob() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 INSERT INTO nt_retired(object_key) VALUES(OLD.object_key);
 RETURN OLD;
END $$;
CREATE FUNCTION nt_trial50.shown(viewer bigint, other bigint, mid bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT NOT EXISTS(SELECT 1 FROM chat_deleted WHERE owner=viewer AND message_id=mid)
 AND NOT EXISTS(SELECT 1 FROM chat_visibility WHERE owner=viewer AND peer=other AND through_id>=mid)
$$;
SET default_tablespace = '';
SET default_table_access_method = heap;
CREATE TABLE nt_trial50.activity (
    uid bigint NOT NULL,
    day text NOT NULL,
    stamp bigint,
    build bigint
);
CREATE TABLE nt_trial50.blocks (
    id bigint NOT NULL
);
CREATE TABLE nt_trial50.case_media (
    case_id bigint NOT NULL,
    mid bigint,
    kind text,
    body text,
    media bytea
);
CREATE TABLE nt_trial50.chat (
    id bigint NOT NULL,
    author bigint,
    body text,
    ts bigint
);
CREATE TABLE nt_trial50.chat_deleted (
    owner bigint NOT NULL,
    message_id bigint NOT NULL
);
ALTER TABLE nt_trial50.chat ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.chat_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.chat_pins (
    owner bigint NOT NULL,
    peer bigint NOT NULL,
    pinned_at bigint NOT NULL
);
CREATE TABLE nt_trial50.chat_visibility (
    owner bigint NOT NULL,
    peer bigint NOT NULL,
    through_id bigint DEFAULT 0 NOT NULL,
    revision bigint DEFAULT 0 NOT NULL
);
CREATE TABLE nt_trial50.direct (
    id bigint NOT NULL,
    sender bigint NOT NULL,
    recipient bigint NOT NULL,
    body text NOT NULL,
    ts bigint NOT NULL,
    kind text DEFAULT 'text'::text NOT NULL,
    client_id text,
    recalled bigint DEFAULT 0 NOT NULL,
    content_hash text
);
ALTER TABLE nt_trial50.direct ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.direct_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.direct_media (
    message_id bigint NOT NULL,
    jpeg bytea NOT NULL,
    raw_bytes bigint NOT NULL
);
CREATE TABLE nt_trial50.direct_voice (
    message_id bigint NOT NULL,
    audio bytea NOT NULL,
    raw_bytes bigint NOT NULL
);
CREATE TABLE nt_trial50.events40 (
    ts bigint,
    actor bigint,
    op text,
    target bigint,
    ref bigint
);
CREATE TABLE nt_trial50.exit_requests (
    uid bigint NOT NULL,
    opened bigint,
    status text,
    updated bigint
);
CREATE TABLE nt_trial50.follows (
    owner bigint NOT NULL,
    target bigint NOT NULL
);
CREATE TABLE nt_trial50.full_clients (
    uid bigint NOT NULL
);
CREATE TABLE nt_trial50.group_cases (
    seq bigint NOT NULL,
    peer bigint,
    target bigint,
    excerpt text,
    opened bigint,
    closed bigint,
    decision text,
    actor bigint
);
CREATE TABLE nt_trial50.group_sends (
    uid bigint NOT NULL,
    nonce text NOT NULL,
    peer bigint,
    digest text,
    seq bigint,
    ts bigint
);
CREATE TABLE nt_trial50.invites (
    digest text NOT NULL,
    owner bigint,
    expires bigint,
    zone integer DEFAULT 1 NOT NULL,
    CONSTRAINT invites_zone_check CHECK ((zone > 0))
);
CREATE TABLE nt_trial50.invites094 (
    slot bigint NOT NULL,
    digest text NOT NULL,
    expires bigint NOT NULL
);
CREATE TABLE nt_trial50.joins (
    uid bigint NOT NULL,
    ts bigint
);
CREATE TABLE nt_trial50.lab_audit (
    at bigint,
    action text,
    target bigint
);
CREATE TABLE nt_trial50.lilac_state (
    uid bigint NOT NULL,
    seq bigint DEFAULT 0 NOT NULL,
    mute bigint DEFAULT 0 NOT NULL
);
CREATE TABLE nt_trial50.members (
    id bigint NOT NULL,
    login text,
    salt text,
    pw bytea,
    session text,
    expires bigint,
    age bigint,
    visible bigint DEFAULT 1,
    face text,
    gender text,
    bio text DEFAULT ''::text,
    nickname text DEFAULT ''::text NOT NULL,
    tags text DEFAULT '[]'::text NOT NULL
);
CREATE TABLE nt_trial50.migration093 (
    done bigint NOT NULL
);
CREATE TABLE nt_trial50.moderation (
    id bigint NOT NULL,
    author bigint,
    target bigint,
    reason text,
    note text,
    ts bigint,
    status text DEFAULT 'pending'::text NOT NULL
);
ALTER TABLE nt_trial50.moderation ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.moderation_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.msgs (
    seq bigint NOT NULL,
    id bigint,
    peer bigint,
    text text,
    "time" bigint,
    report bigint DEFAULT 0,
    zone integer DEFAULT 1 NOT NULL
);
ALTER TABLE nt_trial50.msgs ALTER COLUMN seq ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.msgs_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.nt_events (
    seq bigint NOT NULL,
    zone integer NOT NULL,
    target bigint,
    sender bigint NOT NULL,
    kind text NOT NULL,
    peer bigint,
    mid bigint,
    at bigint NOT NULL
);
ALTER TABLE nt_trial50.nt_events ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME nt_trial50.nt_events_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.nt_files (
    slot text NOT NULL,
    ref bigint NOT NULL,
    object_key text NOT NULL,
    digest text NOT NULL,
    bytes integer NOT NULL
);
CREATE TABLE nt_trial50.nt_portal (
    slot text NOT NULL,
    digest text NOT NULL,
    owner text NOT NULL,
    expires bigint NOT NULL
);
CREATE TABLE nt_trial50.nt_retired (
    object_key text NOT NULL,
    queued timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE nt_trial50.nt_state (
    uid bigint NOT NULL,
    tick bigint,
    last_send bigint DEFAULT 0 NOT NULL
);
CREATE TABLE nt_trial50.nt_threads (
    owner bigint NOT NULL,
    peer bigint NOT NULL,
    mid bigint NOT NULL
);
CREATE TABLE nt_trial50.nt_version (
    build integer NOT NULL
);
CREATE TABLE nt_trial50.passes (
    id bigint NOT NULL,
    digest text,
    issued bigint,
    expires bigint,
    used bigint,
    revoked bigint
);
ALTER TABLE nt_trial50.passes ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.passes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.peer_blocks (
    owner bigint NOT NULL,
    target bigint NOT NULL
);
CREATE TABLE nt_trial50.portraits (
    id bigint NOT NULL,
    rev text,
    jpeg text
);
CREATE TABLE nt_trial50.privileges (
    uid bigint NOT NULL,
    until_ms bigint DEFAULT 0 NOT NULL,
    suspended bigint DEFAULT 0 NOT NULL
);
CREATE TABLE nt_trial50.read_marks (
    owner bigint NOT NULL,
    peer bigint NOT NULL,
    last bigint
);
CREATE TABLE nt_trial50.reports (
    id bigint NOT NULL,
    author bigint,
    target bigint,
    ts bigint
);
ALTER TABLE nt_trial50.reports ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.review_banned_images (
    digest text NOT NULL,
    ts bigint NOT NULL
);
CREATE TABLE nt_trial50.review_jobs (
    id bigint NOT NULL,
    owner bigint NOT NULL,
    kind text NOT NULL,
    target bigint DEFAULT 0 NOT NULL,
    nonce text NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    jpeg bytea,
    digest text NOT NULL,
    content_hash text NOT NULL,
    ts bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    decided bigint,
    result_id bigint
);
ALTER TABLE nt_trial50.review_jobs ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.review_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.review_text_events (
    id bigint NOT NULL,
    owner bigint,
    field text NOT NULL,
    category text NOT NULL,
    digest text NOT NULL,
    ts bigint NOT NULL
);
ALTER TABLE nt_trial50.review_text_events ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.review_text_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.room_marks (
    uid bigint NOT NULL,
    seq bigint
);
CREATE TABLE nt_trial50.social_comments (
    id bigint NOT NULL,
    post bigint NOT NULL,
    author bigint NOT NULL,
    body text NOT NULL,
    ts bigint NOT NULL,
    hidden bigint DEFAULT 0 NOT NULL,
    nonce text NOT NULL
);
ALTER TABLE nt_trial50.social_comments ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.social_comments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.social_likes (
    post bigint NOT NULL,
    uid bigint NOT NULL
);
CREATE TABLE nt_trial50.social_media (
    post bigint NOT NULL,
    jpeg bytea NOT NULL,
    raw_bytes bigint NOT NULL
);
CREATE TABLE nt_trial50.social_posts (
    id bigint NOT NULL,
    author bigint NOT NULL,
    body text NOT NULL,
    ts bigint NOT NULL,
    hidden bigint DEFAULT 0 NOT NULL,
    nonce text NOT NULL
);
ALTER TABLE nt_trial50.social_posts ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.social_posts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.social_reports (
    id bigint NOT NULL,
    author bigint NOT NULL,
    kind text NOT NULL,
    content_id bigint NOT NULL,
    target bigint NOT NULL,
    reason text NOT NULL,
    note text NOT NULL,
    ts bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL
);
ALTER TABLE nt_trial50.social_reports ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.social_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE nt_trial50.telemetry_start (
    ts bigint NOT NULL
);
CREATE TABLE nt_trial50.traffic_day (
    day text NOT NULL,
    dm bigint DEFAULT 0,
    rose bigint DEFAULT 0,
    lilac bigint DEFAULT 0
);
CREATE TABLE nt_trial50.upgrades (
    v bigint NOT NULL
);
CREATE TABLE nt_trial50.usage_day (
    uid bigint NOT NULL,
    day text NOT NULL,
    ms bigint DEFAULT 0 NOT NULL
);
CREATE TABLE nt_trial50.users (
    id bigint NOT NULL,
    name text,
    session text,
    expires bigint,
    used bigint DEFAULT 0,
    day bigint,
    mute bigint DEFAULT 0,
    zone integer DEFAULT 1 NOT NULL,
    CONSTRAINT users_zone_check CHECK ((zone > 0))
);
ALTER TABLE nt_trial50.users ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME nt_trial50.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
ALTER TABLE ONLY nt_trial50.activity
    ADD CONSTRAINT activity_pkey PRIMARY KEY (uid, day);
ALTER TABLE ONLY nt_trial50.blocks
    ADD CONSTRAINT blocks_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.case_media
    ADD CONSTRAINT case_media_pkey PRIMARY KEY (case_id);
ALTER TABLE ONLY nt_trial50.chat_deleted
    ADD CONSTRAINT chat_deleted_pkey PRIMARY KEY (owner, message_id);
ALTER TABLE ONLY nt_trial50.chat_pins
    ADD CONSTRAINT chat_pins_pkey PRIMARY KEY (owner, peer);
ALTER TABLE ONLY nt_trial50.chat
    ADD CONSTRAINT chat_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.chat_visibility
    ADD CONSTRAINT chat_visibility_pkey PRIMARY KEY (owner, peer);
ALTER TABLE ONLY nt_trial50.direct_media
    ADD CONSTRAINT direct_media_pkey PRIMARY KEY (message_id);
ALTER TABLE ONLY nt_trial50.direct
    ADD CONSTRAINT direct_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.direct_voice
    ADD CONSTRAINT direct_voice_pkey PRIMARY KEY (message_id);
ALTER TABLE ONLY nt_trial50.exit_requests
    ADD CONSTRAINT exit_requests_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.follows
    ADD CONSTRAINT follows_pkey PRIMARY KEY (owner, target);
ALTER TABLE ONLY nt_trial50.full_clients
    ADD CONSTRAINT full_clients_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.group_cases
    ADD CONSTRAINT group_cases_pkey PRIMARY KEY (seq);
ALTER TABLE ONLY nt_trial50.group_sends
    ADD CONSTRAINT group_sends_pkey PRIMARY KEY (uid, nonce);
ALTER TABLE ONLY nt_trial50.invites094
    ADD CONSTRAINT invites094_pkey PRIMARY KEY (slot);
ALTER TABLE ONLY nt_trial50.invites
    ADD CONSTRAINT invites_pkey PRIMARY KEY (digest);
ALTER TABLE ONLY nt_trial50.joins
    ADD CONSTRAINT joins_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.lilac_state
    ADD CONSTRAINT lilac_state_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.members
    ADD CONSTRAINT members_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.migration093
    ADD CONSTRAINT migration093_pkey PRIMARY KEY (done);
ALTER TABLE ONLY nt_trial50.moderation
    ADD CONSTRAINT moderation_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.msgs
    ADD CONSTRAINT msgs_pkey PRIMARY KEY (seq);
ALTER TABLE ONLY nt_trial50.nt_events
    ADD CONSTRAINT nt_events_pkey PRIMARY KEY (seq);
ALTER TABLE ONLY nt_trial50.nt_files
    ADD CONSTRAINT nt_files_object_key_key UNIQUE (object_key);
ALTER TABLE ONLY nt_trial50.nt_files
    ADD CONSTRAINT nt_files_pkey PRIMARY KEY (slot, ref);
ALTER TABLE ONLY nt_trial50.nt_portal
    ADD CONSTRAINT nt_portal_pkey PRIMARY KEY (slot);
ALTER TABLE ONLY nt_trial50.nt_retired
    ADD CONSTRAINT nt_retired_pkey PRIMARY KEY (object_key);
ALTER TABLE ONLY nt_trial50.nt_state
    ADD CONSTRAINT nt_state_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.nt_threads
    ADD CONSTRAINT nt_threads_pkey PRIMARY KEY (owner, peer);
ALTER TABLE ONLY nt_trial50.nt_version
    ADD CONSTRAINT nt_version_pkey PRIMARY KEY (build);
ALTER TABLE ONLY nt_trial50.passes
    ADD CONSTRAINT passes_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.peer_blocks
    ADD CONSTRAINT peer_blocks_pkey PRIMARY KEY (owner, target);
ALTER TABLE ONLY nt_trial50.portraits
    ADD CONSTRAINT portraits_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.privileges
    ADD CONSTRAINT privileges_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.read_marks
    ADD CONSTRAINT read_marks_pkey PRIMARY KEY (owner, peer);
ALTER TABLE ONLY nt_trial50.reports
    ADD CONSTRAINT reports_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.review_banned_images
    ADD CONSTRAINT review_banned_images_pkey PRIMARY KEY (digest);
ALTER TABLE ONLY nt_trial50.review_jobs
    ADD CONSTRAINT review_jobs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.review_text_events
    ADD CONSTRAINT review_text_events_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.room_marks
    ADD CONSTRAINT room_marks_pkey PRIMARY KEY (uid);
ALTER TABLE ONLY nt_trial50.social_comments
    ADD CONSTRAINT social_comments_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.social_likes
    ADD CONSTRAINT social_likes_pkey PRIMARY KEY (post, uid);
ALTER TABLE ONLY nt_trial50.social_media
    ADD CONSTRAINT social_media_pkey PRIMARY KEY (post);
ALTER TABLE ONLY nt_trial50.social_posts
    ADD CONSTRAINT social_posts_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.social_reports
    ADD CONSTRAINT social_reports_pkey PRIMARY KEY (id);
ALTER TABLE ONLY nt_trial50.telemetry_start
    ADD CONSTRAINT telemetry_start_pkey PRIMARY KEY (ts);
ALTER TABLE ONLY nt_trial50.traffic_day
    ADD CONSTRAINT traffic_day_pkey PRIMARY KEY (day);
ALTER TABLE ONLY nt_trial50.upgrades
    ADD CONSTRAINT upgrades_pkey PRIMARY KEY (v);
ALTER TABLE ONLY nt_trial50.usage_day
    ADD CONSTRAINT usage_day_pkey PRIMARY KEY (uid, day);
ALTER TABLE ONLY nt_trial50.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);
CREATE INDEX block_target ON nt_trial50.peer_blocks USING btree (target, owner);
CREATE INDEX direct_recipient_sender_id_idx ON nt_trial50.direct USING btree (recipient, sender, id);
CREATE UNIQUE INDEX direct_sender_client_id_idx ON nt_trial50.direct USING btree (sender, client_id);
CREATE INDEX direct_sender_recipient_id_idx ON nt_trial50.direct USING btree (sender, recipient, id);
CREATE INDEX direct_sender_ts_idx ON nt_trial50.direct USING btree (sender, ts);
CREATE INDEX direct_ts_idx ON nt_trial50.direct USING btree (ts);
CREATE INDEX dm_latest ON nt_trial50.direct USING btree (recipient, id DESC);
CREATE INDEX group_cases_peer_closed_idx ON nt_trial50.group_cases USING btree (peer, closed);
CREATE INDEX group_sends_ts_idx ON nt_trial50.group_sends USING btree (ts);
CREATE UNIQUE INDEX invites094_digest_idx ON nt_trial50.invites094 USING btree (digest);
CREATE INDEX lookup_nickname ON nt_trial50.members USING btree (nickname, id);
CREATE UNIQUE INDEX members_login_idx ON nt_trial50.members USING btree (login);
CREATE INDEX members_session_idx ON nt_trial50.members USING btree (session);
CREATE INDEX members_zone ON nt_trial50.users USING btree (zone, id);
CREATE INDEX msgs_peer_seq_idx ON nt_trial50.msgs USING btree (peer, seq);
CREATE INDEX nt_activity_day ON nt_trial50.activity USING btree (day, uid);
CREATE INDEX nt_followers ON nt_trial50.follows USING btree (target, owner);
CREATE INDEX nt_msg_expire ON nt_trial50.msgs USING btree ("time") WHERE (peer = ANY (ARRAY[(0)::bigint, ('-1'::integer)::bigint]));
CREATE INDEX nt_posts_user ON nt_trial50.social_posts USING btree (author, ts);
CREATE INDEX nt_spam ON nt_trial50.msgs USING btree (id, peer, "time");
CREATE UNIQUE INDEX passes_digest_idx ON nt_trial50.passes USING btree (digest);
CREATE INDEX peer_blocks_target_owner_idx ON nt_trial50.peer_blocks USING btree (target, owner);
CREATE INDEX review_jobs_owner_id_idx ON nt_trial50.review_jobs USING btree (owner, id);
CREATE UNIQUE INDEX review_jobs_owner_kind_nonce_idx ON nt_trial50.review_jobs USING btree (owner, kind, nonce);
CREATE INDEX review_jobs_status_id_idx ON nt_trial50.review_jobs USING btree (status, id);
CREATE INDEX review_text_events_ts_idx ON nt_trial50.review_text_events USING btree (ts);
CREATE UNIQUE INDEX social_comments_author_nonce_idx ON nt_trial50.social_comments USING btree (author, nonce);
CREATE INDEX social_comments_post_id_idx ON nt_trial50.social_comments USING btree (post, id);
CREATE INDEX social_posts_author_id_idx ON nt_trial50.social_posts USING btree (author, id);
CREATE UNIQUE INDEX social_posts_author_nonce_idx ON nt_trial50.social_posts USING btree (author, nonce);
CREATE INDEX thread_page ON nt_trial50.nt_threads USING btree (owner, mid DESC, peer);
CREATE INDEX unread_direct ON nt_trial50.direct USING btree (recipient, sender, id DESC);
CREATE UNIQUE INDEX users_name_idx ON nt_trial50.users USING btree (name);
CREATE UNIQUE INDEX users_session_idx ON nt_trial50.users USING btree (session);
CREATE INDEX zone_messages ON nt_trial50.msgs USING btree (zone, peer, seq DESC);
CREATE TRIGGER nt_cases AFTER UPDATE OF report ON nt_trial50.msgs FOR EACH ROW EXECUTE FUNCTION nt_trial50.nt_cases();
CREATE TRIGGER nt_clear AFTER UPDATE OF status ON nt_trial50.moderation FOR EACH ROW EXECUTE FUNCTION nt_trial50.nt_clear();
CREATE TRIGGER nt_daily_dm AFTER INSERT ON nt_trial50.direct FOR EACH ROW EXECUTE FUNCTION nt_trial50.nt_daily();
CREATE TRIGGER nt_daily_group AFTER INSERT ON nt_trial50.msgs FOR EACH ROW EXECUTE FUNCTION nt_trial50.nt_daily();
CREATE TRIGGER nt_index AFTER INSERT ON nt_trial50.direct FOR EACH ROW EXECUTE FUNCTION nt_trial50.index_thread();
CREATE TRIGGER nt_join AFTER INSERT ON nt_trial50.users FOR EACH ROW EXECUTE FUNCTION nt_trial50.nt_join();
CREATE TRIGGER nt_retire AFTER DELETE ON nt_trial50.nt_files FOR EACH ROW EXECUTE FUNCTION nt_trial50.retire_blob();
ALTER TABLE ONLY nt_trial50.direct_media
    ADD CONSTRAINT direct_media_message_id_fkey FOREIGN KEY (message_id) REFERENCES nt_trial50.direct(id) ON DELETE CASCADE;
ALTER TABLE ONLY nt_trial50.direct_voice
    ADD CONSTRAINT direct_voice_message_id_fkey FOREIGN KEY (message_id) REFERENCES nt_trial50.direct(id) ON DELETE CASCADE;
ALTER TABLE ONLY nt_trial50.nt_state
    ADD CONSTRAINT nt_state_uid_fkey FOREIGN KEY (uid) REFERENCES nt_trial50.users(id);
