# NearTalk launch hardening (0.9.52 lab baseline)
 
This change is a development candidate, not a production release. Do not merge the
ntlab03 service change without explicit authorization: that branch deploys to
the lab. Preserve package/signing identity and existing data. The existing
lab app offers optional unread snapshot recovery over the authenticated WSS
connection (X-NearTalk-Unread: 1); the service sends ready, then an unread
metadata frame, and then live events. Older clients keep their original
protocol. An older service remains usable but cannot recover background alerts.
 
## Acceptance
- [ ] Isolated server CI and Android build, including the new unread snapshot
      tests. The server-side regression must cover both rooms, private
      isolation, block/delete/read/expiry, reconnect and send retries.
- [ ] Two real phones: lock one, disconnect it, send private and both room
      messages, reconnect using a different mobile network, compare unread,
      notifications, sounds and badges; repeat the reconnect, acknowledge a
      conversation, then reconnect again. No duplicate alert for a previously
      seen sequence. Verify Huawei and Samsung separately, including system
      notification permission and disabled background receiving.
- [ ] Render and inspect all pages at 320 / 360 / 390 / 430 dp; short height,
      large font, keyboard and TalkBack. Keep the current radar and colours
      pending product-owner approval; do not automatically restore older UI.
 
## Launch blockers not solved by this patch
- Lab limits: 200 accounts, 768 connections, 100 authenticated requests/second,
  200 delta baselines, full peer-list queries. Target 5,000 simultaneous users
  requires separate capacity architecture, paginated / spatially scoped
  discovery, bounded per-user cache, realistic HTTP/WSS load tests and measured
  budgets. Do not simply raise caps or remove rate-limiting.
- Image moderation is off. Decide between integrating an approved moderation
  service, an operational human review queue with SLA, or pausing new uploads
  until moderation is available. Preserve existing pictures.
- Account exit currently opens an operator-review ticket. Decide treatment of
  shared conversations, user-owned content, safety evidence and backups, then
  implement verified erasure/anonymization, session revocation, audit trail,
  and completion feedback. No automatic real-account deletion in this patch.
- Publication identity, production registration, privacy and terms, store
  distribution/signing, backup restoration, monitoring and rollout remain
  separate release gates.
