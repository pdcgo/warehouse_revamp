# Decisions — Notifications (Notifikasi)

The owner's decisions about **Notifications** — the bell that tells a team what another team did that concerns it.
**Append-only** (RULE 12).

| decision | what it decided |
| --- | --- |
| [the-bell-is-a-teams-notification-feed](#the-bell-is-a-teams-notification-feed) | a bell on both shells opens the team's notifications — another team's act that concerns it, stored by a new `notification_service` fed by the domain events; read/unread per person; the count is the current team's unread |
| [the-notifications-are-pushed-through-fcm](#the-notifications-are-pushed-through-fcm) | every stored notification is also pushed through FCM to the receiving team's members' devices, built with the feed; permission asked from the bell; a per-person switch on the profile page; the Firebase libraries approved |
| [notifications-and-device-tokens-are-cleaned-up-after-three-months](#notifications-and-device-tokens-are-cleaned-up-after-three-months) | a device token unused for 3 months is removed and a notification is deleted 3 months after it happened; a token is its own record with a last-used time; read/unread stays per person |
| [the-notification-prototype-is-accepted](#the-notification-prototype-is-accepted) | the notification prototype (backlog #332 — the bell, its panel, the phone's ☰ dot and More-sheet line, the push row, the profile's push switch) is accepted as drawn: #333 and #335 build on its files |
| [notifications-open-from-a-menu-item-and-their-page](#notifications-open-from-a-menu-item-and-their-page) | Notifications are a sidebar menu item under Beranda with its unread count, opening a full Notifikasi page; the bell icon and its panel are removed |

---

## the-bell-is-a-teams-notification-feed

> Owner, in revamp_dev's desktop chat (2026-12-09): *"did we have notification service ?"* — answered: no; the bell
> was taken off both shells because nothing sent a notification ([the-phone-has-no-bell](../../technical/frontend/context_decision.md#the-phone-has-no-bell),
> [the-desktop-shell-has-no-top-bar](../../technical/frontend/context_decision.md#the-desktop-shell-has-no-top-bar)); the production system (warehouse_infra's
> legacy warehouse service) has one, not ported. Then: *"yes bring it back"*. Asked what the bell is — **A**
> (recommended): a stored feed, each event writes a message (*"Restock R-102 from Toko Melati was received"*) with
> read/unread and history — a new notification service fed by the domain events; **B**: a to-do counter, no stored
> messages and no new service — the bell sums live *waiting on you* counts from each domain, like Kewajiban's
> *awaiting confirmation* count: **"A"**.

**Verdict.** The bell comes back as a **team's notification feed**. A new `notification_service` listens to the
domain events the services already publish and writes one notification for the team that another team's act
concerns; every member of that team sees it, each with their own read/unread. The bell shows the current team's
unread count and opens its latest notifications; a tap opens the record.

| point | ruling |
| --- | --- |
| the backend | ⚠ my spec: a NEW `notification_service`, a push subscriber per topic it listens to, on the events already in `proto/warehouse/events/v1/event.proto` (27 topics) — the publishing services stay unchanged. A redelivered event writes nothing (keyed on the event's natural key); each push subscription has its dead-letter queue |
| what notifies | ⚠ my spec: an act of ANOTHER team that concerns this team — a hand-off between teams: a restock created → the receiving warehouse, accepted → the selling team; a warehouse transfer created → the receiving warehouse, accepted → the sender; a custom shipment, a return accepted, a liability payment accepted alike. Never the actor's own team. The exact topic → team table is drawn by backlog #331's build from the event messages and added here as ⚠ rows |
| who receives it | ⚠ my spec: a **team** — every member sees it in that team's workspace; read/unread is per person (one member reading it does not clear it for the others) |
| a new member | ⚠ my spec: the team's notifications from before they joined show as read |
| the bell — desktop | ⚠ my spec: in the sidebar's logo row, at its right; under the mark when the sidebar is collapsed to its icons ([the-sidebar-collapses-to-its-icons](../../technical/frontend/context_decision.md#the-sidebar-collapses-to-its-icons)). No top bar comes back ([the-desktop-shell-has-no-top-bar](../../technical/frontend/context_decision.md#the-desktop-shell-has-no-top-bar)) |
| the bell — phone | ⚠ my spec: the phone has no top bar ([the-phone-shell-has-no-top-bar](../../technical/frontend/context_decision.md#the-phone-shell-has-no-top-bar)), so: a dot on the **☰** tab while something is unread, and **Notifikasi (N)** as the More sheet's first line under the account ([the-more-sheet-starts-with-the-account](../../technical/frontend/context_decision.md#the-more-sheet-starts-with-the-account)); it opens the list as a bottom sheet ([the-phone-opens-its-panels-from-the-bottom](../../technical/frontend/context_decision.md#the-phone-opens-its-panels-from-the-bottom)) |
| the count | ⚠ my spec: the current team's unread only, `9+` past nine; nothing at all at zero — a mark that never clears is what took the old bell away |
| opening it | ⚠ my spec: on a desktop a panel under the bell with the latest 20, newest first — each item an icon by kind, one line, the record it names, the time ago, unread ones tinted; **Tandai semua dibaca** at the top; an empty state when there is none. A tap opens the record and marks that item read |
| freshness | ⚠ my spec: the count is read again every 60 s and when the window regains focus — no live connection in the first version |
| the text | ⚠ my spec: each item keeps its kind, the ids and the names it shows, frozen at write time; the sentence is built on screen from them, so it follows Bahasa Indonesia / English and a later rename does not rewrite the history |
| a record you can no longer open | ⚠ my spec: the item stays; the tap lands on the record page's normal not-found |
| how long they stay | ⚠ my spec: kept — no clean-up in the first version |

**Things to know**

- The legacy service's three kinds — price change, product deleted, variant broken — have no event in revamp; the first
  version leaves them out. Bringing them means `product_service` publishing those events first: a later ask.
- Telegram, WhatsApp, browser push: not in the first version — each would be one more output of the same stored feed.
- Kewajiban's *awaiting confirmation* count in the sidebar stays as it is
  ([the-sidebar-is-in-sections](../../technical/frontend/context_decision.md#the-sidebar-is-in-sections)).
- My answer in chat put the phone's bell *"back in the top bar"*; the phone has had no top bar since
  [the-phone-shell-has-no-top-bar](../../technical/frontend/context_decision.md#the-phone-shell-has-no-top-bar) — corrected to the ☰ dot and the More-sheet line
  before recording (my wording, not his answer).

⛔ **Not built** — backlog #331 (P1 the backend), #332 (P2a the Storybook prototype — the owner's accept), #333 (P2b the
live bell, after both).

🔄 **2026-12-09** — push comes in this build after all, through FCM ([the-notifications-are-pushed-through-fcm](#the-notifications-are-pushed-through-fcm), owner *"A"*): the *Things to know* line leaving browser push out no longer holds. Telegram and WhatsApp stay out.

🔄 **2026-12-09** — *how long they stay*: no longer kept for good — a notification is deleted 3 months after it happened ([notifications-and-device-tokens-are-cleaned-up-after-three-months](#notifications-and-device-tokens-are-cleaned-up-after-three-months), owner *"A"*).

🔄 **Prototype built 2026-12-09** (backlog #332) — the bell, its panel, the ☰ dot and the More sheet's *Notifikasi* line in Storybook (`Features/Notifications/*`, made-up data, no live wiring — the app draws none of it until #333), awaiting the owner's accept. Pictures: `accepts/332/` in revamp_dev's profile.

⚠ **The topic → team table** (my spec, drawn by backlog #331's build from `proto/warehouse/events/v1/event.proto`,
2026-12-09, under the *what notifies* rule above). Of the 27 topics, **13 notify**; each writes one notification per
receiving team, never for the acting team.

```mermaid
flowchart LR
  EV["a domain event (one of 13 topics)"] --> NS["notification_service — its own push subscription per topic"]
  NS -->|"one row per receiving team, keyed on the event id + team (a redelivery writes nothing)"| DB[("notifications")]
  DB -->|"after the commit, never inside it"| SEND["Sender — a no-op until #334 puts FCM behind it"]
  DB --> BELL["the bell — the team's list and unread count, read per person"]
```

| topic | who acts | who is notified | why it concerns them |
| --- | --- | --- | --- |
| `restock-created` | the selling team | the warehouse it goes to (`warehouse_id`) | a box is on its way to its door |
| `restock-cancelled` | the selling team | the restock's warehouse — read from the restock, the event names none | a box it expected is called off |
| `restock-accepted` | the warehouse | the selling team | its goods are counted in |
| `restock-received-count-corrected` | the warehouse | the selling team | the count it was given changed |
| `warehouse-transfer-created` | the selling team | warehouse A (sends it) **and** warehouse B (receives it) — one each | A must pack it, B will receive it |
| `warehouse-transfer-cancelled` | the selling team | A and B — read from the transfer, the event names neither | the move is off for both |
| `warehouse-transfer-accepted` | warehouse B | the selling team | its goods arrived at B |
| `custom-shipment-created` | the selling team | the warehouse it ships from | a parcel to send |
| `custom-shipment-cancelled` | the selling team | that warehouse | the parcel is off |
| `custom-shipment-handed-over` | the warehouse | the selling team | its parcel left with the courier |
| `custom-shipment-received` | the warehouse | the selling team | an inbound parcel (a supplier's reship) was counted in |
| `order-return-accepted` | the warehouse | the selling team | its returned parcel is back in stock |
| `liability-payment-accepted` | the creditor team | the payer team | its payment was confirmed |

| not notified | why |
| --- | --- |
| `order-placed`, `order-cancelled`, `order-status-changed` | an order is the warehouse's daily queue and a seller's own move — one notification per order would bury the hand-offs above; the pick queue and the order list are where orders are seen |
| `restock-updated`, `warehouse-transfer-updated`, `custom-shipment-cost-updated` | a change to what the selling team paid, or from which account — its own money, which a warehouse never sees |
| `restock-refunded` | money from the supplier into the selling team's own account — its own act |
| `member-removed`, `settlement-log-posted`, `inventory-tx-cancel`, `order-shop-changed`, `expense-created`, `expense-adjusted`, `financial-account-capital-recorded` | inside one team — no other team is concerned |

- ⚠ An act by Root or the Administrator from outside the team (`actor_is_override`) is still the acting side's act: the
  other side is notified as usual. A receiving team equal to the acting team writes nothing.
- ⚠ What an item keeps, frozen at write time: its kind (one per notifying topic), the record's id (restock, transfer,
  parcel, order, payment), the acting team's id and name, and for a transfer the other warehouse's id and name. **No
  money**: a warehouse sees no seller money, and the sentence needs none.
- ⚠ *A member's items from before they joined count as read*: an item that happened before the person's membership of
  the team began reads as read; a person reading a team they are not a member of (Root, the admin team's monitor) sees
  every item as read.
- ⚠ *Tandai semua dibaca* marks read every item the team has when it runs; an item still being written at that instant
  stays unread — the mark never reaches an item that did not exist yet.
- Not in this version: a team payment RECORDED (the creditor's *awaiting confirmation*) publishes no event
  (*Recording and rejecting publish nothing*, `LiabilityPaymentAccepted`), so it cannot notify while the publishing
  services stay unchanged — the sidebar's count keeps showing it.

🔄 **2026-12-09** — the prototype is accepted as drawn ([the-notification-prototype-is-accepted](#the-notification-prototype-is-accepted), owner *"A"*): it is the live build's spec — #333 builds the live bell on its files.

✅ **Built 2026-12-09** (backlog #331, the backend only — no screen draws it until #333): a new `notification_service` with one push subscription per notifying topic of the ⚠ topic → team table (13; the 14 others get none, and a test fails when a new topic is added without deciding whether it notifies). Each event writes one notification per receiving team through `Notify`, keyed on the event id + team, so a redelivery writes nothing; the acting team's name and a transfer's other warehouse are read at write time and frozen (on *warehouse-transfer-accepted* the selling team's item names warehouse A as the other warehouse). Four RPCs, team-scoped for every selling and warehouse role plus Root and the Administrator: `NotificationList` (paged, newest first), `NotificationUnreadCount`, `NotificationMarkRead`, `NotificationMarkAllRead` — the two reads open to the admin team's monitor, who sees every item as read. Read/unread is per person: a person's own tap, their *Tandai semua dibaca* (a per-team number stamped under the team's lock, so an item still being written stays unread), or an item from before they joined. Tests: per RPC, per topic, the access matrix through the real interceptor, races (the same event twice at once; mark-all beside new items), perf at 110,000 items (list and count 1–4 ms). Docs: docs/services/notification_service/rpc.md, docs/database-schema.md.

✅ **Built 2026-12-09** (backlog #333, the live bell — on the accepted prototype's files): the app's shell mounts the team's live feed once, above whichever shell mounts (`frontend/src/layouts/Layout.tsx` → `features/notifications/LiveNotificationFeed.tsx`, reads in `features/notifications/queries.ts`), so the desktop bell, the phone's ☰ dot and the More sheet's *Notifikasi (N)* line read notification_service (#331) for the CURRENT team: the unread count on every screen, asked again every 60 s and when the window regains focus (this read's own opt-in over the app's `refetchOnWindowFocus: false`); the latest 20, newest first, read only while the panel or the sheet is open (and every 60 s while it is); a tap on an unread item marks it read for this person (`NotificationMarkRead`) and opens its record; *Tandai Semua Dibaca* = `NotificationMarkAllRead`; both mark the screen at once, then read the count and the list again (a refused mark says why in a toast). Every one of the 13 kinds gets its sentence and its page. Push is not wired here: the *Aktifkan notifikasi* row and the profile's *Notifikasi push* switch stay undrawn in the app until #335. Storybook: `Features/Notifications/Live` on a stub of the service (`.storybook/notificationStub.ts`).

⚠ **The live bell's details** (my spec, backlog #333's build, under the accepted prototype — nothing drawn changes):

| point | ruling |
| --- | --- |
| the 13 kinds' sentences | the prototype's seven kept as written; added: *membatalkan restok*, *mengoreksi jumlah diterima restok Anda*, *membatalkan transfer stok*, *membatalkan paket*, *menyerahkan paket Anda ke kurir*, *menerima paket masuk Anda* (en alike) |
| a transfer's record line | names the other warehouse the item kept: *Transfer #57 · dengan Gudang Cabang* (created / cancelled, told to A and B), *Transfer #57 · dari Gudang Pusat* (accepted, told to the selling team); a warehouse that no longer exists → *Transfer #57* alone |
| an order's record line | *Pesanan #4476* — the item keeps the order's id, not its invoice |
| where a tap lands | a restock `/inbound/restock/<id>`; a transfer `/inbound/transfer/<id>` (a warehouse's page moves itself to its own side's line); a parcel `/outbound/custom-shipments/<id>`, but a created / cancelled one is READ first and a supplier's reshipping coming in opens `/outbound/custom-shipments/in/<id>` (the item keeps no direction); a received parcel its inbound page; a returned order `/outbound/orders/<id>`; a confirmed payment the pair's page `/liability/<the creditor>` |
| a kind the screen does not know | still listed and counted: a bell icon, *melakukan sesuatu yang menyangkut tim ini*, opening the home page |
| a read item's tap | opens it; nothing is written |
| the list's read failing | the server's words in the panel / the sheet — never the empty state |
| switching team | the count and the list are the new team's; the previous team's items are never kept on screen while the new ones load |

🔄 **2026-12-10** — the bell is gone: notifications open from a sidebar menu item and their own page ([notifications-open-from-a-menu-item-and-their-page](#notifications-open-from-a-menu-item-and-their-page), owner *"A"*). The *the bell — desktop*, *the bell — phone* (its bottom sheet) and *opening it* rows no longer hold; the feed, its rules and the count stay.

---

## the-notifications-are-pushed-through-fcm

> Owner, in revamp_dev's desktop chat (2026-12-09), after [the-bell-is-a-teams-notification-feed](#the-bell-is-a-teams-notification-feed): *"lets discuss first in notification"* —
> *"is we using fcm ?"* — answered: no, nowhere (revamp has no Firebase, no web-app service worker, no install manifest;
> warehouse_infra uses Firebase only as Firestore, for the extension's settings) — then *"can we use fcm ?"*. Asked how
> push is delivered — **A** (recommended): FCM, built together with the saved list — the bell plus push, one backend;
> **B**: plain Web Push (VAPID), no Firebase — the same result in browsers; **C**: the saved list and the bell first,
> push later as its own card: **"A"**.

**Verdict.** Every notification the feed stores is also pushed through **Firebase Cloud Messaging** to the devices of
the receiving team's members, built together with the feed. The bell and its list stay the record; a push is how a
person hears of it while the app is closed. His pick approves the two libraries it needs: Firebase's messaging library
in the web app and the Firebase Admin SDK for Go.

| point | ruling |
| --- | --- |
| Firebase | ⚠ my spec: a Firebase project the owner sets up (warehouse_infra's GCP project already runs Firestore, so Firebase can likely be switched on there). Its keys never go in chat or the repo — the backend reads the runtime's Google credentials; the web app gets its public web config and VAPID key from the build's environment |
| asking permission | ⚠ my spec: from the bell — an *Aktifkan notifikasi* row at the top of the panel (the sheet on a phone) while push is off; never a prompt at sign-in. Blocked in the browser: a one-line how-to in its place |
| devices | ⚠ my spec: each person's browsers and phones; a token belongs to one person (signing in as someone else on that device moves it); sign-out removes it; a token FCM reports dead is deleted |
| who gets a push | ⚠ my spec: every member of the receiving team who has push on, on each of their devices — for every team they belong to, not only the one open; the push names the team |
| sending | ⚠ my spec: after the notification is saved, never inside its write; a failed push never loses the notification — the bell still has it |
| on the device | ⚠ my spec: the list's sentence, in the person's language; a tap opens the app on the record (switching to its team) and marks it read |
| turning it off | ⚠ my spec: a *Notifikasi push* switch on the person's profile page, on by default once the browser allows it; the bell is unaffected |
| dev and e2e | ⚠ my spec: a fake sender records what would be sent; only a deploy with the Firebase keys sends real pushes |

**Things to know**

- An iPhone receives web push only once the app is added to its home screen (iOS 16.4+); the *Aktifkan notifikasi* row
  says so there. Android Chrome and desktop browsers need nothing.
- Telegram and WhatsApp stay out.
- Nothing in the build waits on the Firebase project: dev and e2e run on the fake sender. Real pushes start once the
  owner's project and keys are in the deploy.

⛔ **Not built** — backlog #334 (P1b the push backend, after #331) and #335 (P2c the live push, after #333 and
#334); #332's prototype draws the push states.

🔄 **2026-12-09** — *devices*: each token its own record with a last-used time, removed once unused for 3 months ([notifications-and-device-tokens-are-cleaned-up-after-three-months](#notifications-and-device-tokens-are-cleaned-up-after-three-months), owner *"A"*).

🔄 **Prototype built 2026-12-09** (backlog #332) — the push states in Storybook: the *Aktifkan notifikasi* row at the top of the panel / the sheet (never asked → a button, blocked → the one-line how-to, an iPhone not on the home screen → the hint, gone once allowed) and the profile page's *Notifikasi* section with its *Notifikasi push* switch; awaiting the owner's accept.

🔄 **2026-12-09** — the prototype is accepted as drawn ([the-notification-prototype-is-accepted](#the-notification-prototype-is-accepted), owner *"A"*): it is the live build's spec — #335 builds the live push row and the profile switch on its files.

✅ **Seam built 2026-12-09** (backlog #331) — the *sending* row's seam only: `Notify` hands each saved row to a `Sender` after the commit, never inside it, and a Sender error is logged without touching the saved row. Today the Sender is a no-op; #334 puts FCM behind it.

✅ **Built 2026-12-09** (backlog #334, the backend only — the live push row and the profile switch are #335): the Sender behind #331's seam is now the PUSH. Each written notification goes to every device of every member of the receiving team (any role — read when the push starts) whose switch is on, for every team they belong to, the push naming the team; it runs after the commit on its own 20 s, and a failed push is logged and never fails the notification — the bell has it. It goes through FCM's HTTP v1 API with the Firebase Admin SDK for Go (`firebase.google.com/go/v4` v4.19.0 — the newest whose own requirements upgrade none of the repo's modules) on the runtime's Google credentials, on only when the deploy sets `FIREBASE_PROJECT_ID`; with none (dev, e2e, the stable build) the FAKE sends nothing, logs each push and keeps it readable by a device's token at `GET /dev/notification-pushes?token=…`. A token FCM answers `UNREGISTERED` or `SENDER_ID_MISMATCH` is deleted at once. Devices: `notification_devices` — the person, the token (one row per token), the platform, the last-used time — through `NotificationDeviceRegister` (the app's call on every open; a token registered by another person moves to them) and `NotificationDeviceUnregister` (sign-out; only the caller's own token); the switch: `NotificationPushSettingGet` / `NotificationPushSettingSet`, on until set off. All four: any signed-in person, on themselves only. Tests: per RPC, the fan-out, the dead and failed paths, FCM against a fake endpoint, the access matrix through the real interceptor (every role, the monitor, Root, the Administrator), races (one token registered at once by one person and by two; a member removed mid-send; a register racing the sweep), perf at 75,000 devices (a 200-member team's devices read in 3.2 ms, a register 1.8 ms). Docs: docs/services/notification_service/rpc.md, docs/database-schema.md.

| point | ⚠ my spec (the build's defaults) |
| --- | --- |
| what a push carries | a DATA message: `NotificationPush` — the receiving team's id and name, the item as the list shows it, unread — as protojson under the key `push`, `Urgency: high`; the web app's service worker (#335) builds the sentence in the person's language, as the list does |
| how many devices | a person keeps their 20 most recently used; a 21st register removes the least recently used — a guard on one push's fan-out, never reached by real browsers |
| a dead token | only FCM's `UNREGISTERED` and `SENDER_ID_MISMATCH`; `INVALID_ARGUMENT` is a failed push, never a deletion (it can be the message, not the token) |
| the fake's two failures | a token starting `fake-dead-` is answered dead (its device deleted), one starting `fake-fail-` fails (logged, the notification kept) — so e2e reaches both |
| the platform | `WEB` (a desktop browser), `ANDROID`, `IOS` (the web app on that phone) — recorded, the push is sent the same way |
| a member removed mid-send | still gets that one push (the members were read when it started), never a later one |
| a caller with no person | a system identity is refused the four RPCs |

✅ **Built 2026-12-10** (backlog #335, the live push — on the accepted prototype's push states, [the-notification-prototype-is-accepted](#the-notification-prototype-is-accepted)): the web app's service worker `frontend/public/sw.js` at the root scope (no fetch handler — it never stands between the app and the network) and an install manifest (`public/manifest.webmanifest`, standalone, with the home-screen icons) so an iPhone can add the app to its home screen. The bell's *Aktifkan notifikasi* row and the profile's *Notifikasi push* switch are live (`features/notifications/push/useLivePush.ts`): where the browser stands is read from the browser itself — an iPhone outside its home screen, no push at all, or its Notification permission — and read again when the browser's settings change; *Aktifkan* (or the switch while never asked) opens the browser's own prompt, never at sign-in; allowed, the device's token is registered (`NotificationDeviceRegister`) and the person's switch turned on; the switch itself is `NotificationPushSettingGet` / `Set`, read only while the profile's section is on screen. The app registers its token on every open with push allowed and unregisters it at sign-out (`features/auth/AuthContext.tsx` → `push/device.ts`). The token is Firebase's (`firebase` 13.5.0, messaging only, loaded as its own chunk) when the build carries the five `VITE_FIREBASE_*` values, else the fake sender's (`fake-web-<uuid>`, kept per browser). A push shows the list's sentence in the app's language on this device — the worker fills the list's own words, which the app leaves in the browser's Cache Storage on every open and language change — and its tap opens `/notifications/open?push=…` (`pages/notification-open`): the push's team (the tab switches to it), the item marked read, its record opened as the bell's tap opens it (`features/notifications/recordPath.ts`, shared). Tests: `push/push.test.ts` (the worker's own file run as the browser runs it — every kind's sentence equals the list's in both languages; the browser's states; the token; a tap's step; the worker's messages), `pushState.test.ts`, Storybook `Features/Notifications/Live` (*Desktop · Aktifkan …*, *Block …*, *Allow, but no token*, *allowed: … every open*, *blocked later …*, *a push's tap …*, *Profile · …*) on a fake browser (`.storybook/pushBrowser.ts`).

| point | ⚠ my spec (backlog #335's build defaults) |
| --- | --- |
| a push's look | the title is the list's line — the acting team and what it did; the body is the record line · the RECEIVING team (the push names it); the app's icon; one notification per item, so a push delivered twice replaces itself |
| while the app is open | shown all the same — the person may be on another team's screen — and an open window reads its bell's count again |
| a tap | `/notifications/open?push=<the push>`: an open window is focused and goes there, else a new window opens there; the push's team when it is this tab's → the item read and its record opened; another team the person is in → the tab switches to it (a team switch reloads the app, as the switcher's does) and goes on; a team no longer theirs, or an unreadable push → the home page; signed out → sign in first, then on to the record |
| *Aktifkan*'s yes | the device registered AND the person's switch turned on — they asked for push, also when it was off from another device. Block → the row's how-to; nothing registered |
| registering on every open | once per page load and person, only while the browser allows; a failure there is silent (nothing the person did — the next open tries again); *Aktifkan*'s failure says why in a toast |
| the switch's answer | read only while the profile's section is on screen and this browser allows; while it loads the switch is off and unusable |
| sign-out | unregisters the token this browser registered last, waiting at most 3 s — sign-out never fails |
| the person's language | the app's language on this device (the switcher's choice is per device): the app leaves the list's words for it on every open and language change; a push before any words were left (never in practice) reads in English |
| without the Firebase keys | dev, e2e and the stable build: a fake token `fake-web-<uuid>`, kept per browser (localStorage `warehouse.push.fakeToken` — an e2e plants `fake-dead-…` / `fake-fail-…` there); the service worker still registers; the server's fake records the pushes |
| the Firebase keys | five build variables — `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` — all five or none; from `frontend/.env.local` (git-ignored) or the build's environment, never committed; Firebase's library is fetched only then |
| the install manifest | *PDC Warehouse*, standalone, starting at `/`, a white background and bar; the house mark in white on the brand purple (192 and 512 px, also maskable; 180 px for the iPhone's home screen) |
| the browser's permission changing | read again on the browser's own change event, and on each return to the window (Safari has no such event) |

✅ **Built 2026-12-10** (backlog #355, ⚠ my spec — found by the tester on #335): the profile's *Notifikasi push* switch tells a screen reader what it draws. Its hidden checkbox (the part a screen reader announces) is put back to the drawn state after every render, so a click that asked the browser and was refused — or a prompt closed unanswered — no longer leaves it *checked* under a switch drawn off and locked (`pages/profile/components/PushNotificationsSection.tsx`). Nothing drawn changes. Storybook `Features/Notifications/Live` *Profile · never asked, the prompt refused …* (drawn off AND the checkbox off) and *Profile · never asked: turning it on asks …* (drawn on AND the checkbox on), each with a mutant.

---

## notifications-and-device-tokens-are-cleaned-up-after-three-months

> Owner, in revamp_dev's desktop chat (2026-12-09), after being told the notifications are saved first and kept with
> no clean-up in the first version (⚠ my default, *"delete after 90 days"* offered): *"its per token, and it clean up in
> 1 month"* — *"soory , 3 month"*. Asked what *per token, cleaned up after 3 months* covers — **A** (recommended): each
> device token is its own record with a last-used time; a token unused for 3 months is removed — and saved notifications
> are also deleted after 3 months; read/unread stays per person (reading on the phone clears it on the laptop too);
> **B**: only device tokens are cleaned up after 3 months of no use, saved notifications kept forever; **C**: each
> notification saved per token — every device its own copy and its own read/unread, deleted after 3 months: **"A"**.

**Verdict.** Two clean-ups, both at **3 months**: a device token nobody has used for 3 months is removed, and a saved
notification is deleted 3 months after it happened. Read/unread stays per person
([the-bell-is-a-teams-notification-feed](#the-bell-is-a-teams-notification-feed)).

| point | ruling |
| --- | --- |
| a device token | its own record — the person, the token, the platform, its **last-used** time (owner: *"per token"*) |
| last used | ⚠ my spec: the last time the app registered that token, which it does every time it opens on that device — not the last push sent to it |
| a stale token | removed once unused for **3 months** (owner); a token FCM reports dead is still removed at once ([the-notifications-are-pushed-through-fcm](#the-notifications-are-pushed-through-fcm)) |
| a notification | deleted **3 months** after it happened (owner), read or unread; its read rows go with it |
| the clean-up | ⚠ my spec: once a day, by the scheduled-job mechanism the repo already uses; a person sees nothing of it — an item simply leaves the list at 3 months |
| read/unread | per person, unchanged |

🔄 This replaces the ⚠ *how long they stay — kept* row of [the-bell-is-a-teams-notification-feed](#the-bell-is-a-teams-notification-feed).

⛔ **Not built** — the notifications' clean-up rides backlog #331, the tokens' last-used and clean-up #334, the app
re-registering its token on every open #335.

✅ **Built 2026-12-09** (backlog #331) — the notifications' half: a notification is deleted 3 months after it happened, read or unread, its read rows with it, once a day in-process the way the generated-file sweep runs (`NOTIFICATION_SWEEP_EVERY`, default 24h; a lock keeps two instances from sweeping at once). The device tokens' half is #334.

✅ **Built 2026-12-09** (backlog #334) — the device tokens' half: each token is its own row with `last_used_at`, set by every register (the app registers on every open — #335); `SweepDevices` deletes a token unused for 3 months once a day, first in the same in-process daily run as the notifications' sweep (`NOTIFICATION_SWEEP_EVERY`); a token FCM reports dead is deleted at once by the push. A register racing the delete of its own row waits for it and writes the token anew, so a device in use is never lost. Measured at 75,000 devices: 18,250 stale ones swept in 366 ms.

✅ **Built 2026-12-10** (backlog #335) — the app's half: it registers its token every time it opens with push allowed (once per page load and person), so a device in use keeps its last-used fresh; sign-out unregisters it ([the-notifications-are-pushed-through-fcm](#the-notifications-are-pushed-through-fcm), its ✅ #335 line).

---

## the-notification-prototype-is-accepted

> Owner, in revamp_dev's Telegram chat (2026-12-09), on backlog #332's Storybook prototype (pictures
> `D:/hermes/profiles/revamp_dev/accepts/332/` — 01–16 proposed, 17–18 BEFORE, `README.md` lists them), shown: the bell
> at the right of the sidebar's logo row (under the mark when collapsed), its unread count (`9+`, nothing at 0), a
> 400 px panel under it with *Tandai Semua Dibaca*, the latest 20, unread tinted with a dot and an empty state; on a
> phone a dot on ☰, *Notifikasi (N)* as the More sheet's first line and the list as its own bottom sheet; the
> *Aktifkan notifikasi* row at the top of the panel / sheet (never asked → [Aktifkan], blocked → an amber one-line
> how-to, iPhone in Safari → the add-to-home-screen hint, gone once allowed, not shown again if the person switches
> push off on the profile); Profil Saya's new *Notifikasi* section with the *Notifikasi push* switch and a line on this
> browser's state (locked off when blocked / iPhone). Asked *"do you accept the prototype?"* — **A** (recommended):
> accept as drawn, the live bell (#333) and the live push (#335) follow these pictures; **B**: change something (name
> it); **C**: more pictures first: **"A"**.

**Verdict.** The prototype is accepted as drawn and is THE spec of the live builds: #333 (the live bell) and #335 (the
live push) build on its files — `frontend/src/features/notifications/`, the edits in `layouts/desktop/Sidebar.tsx`,
`layouts/mobile/BottomNav.tsx` and `MenuSheet.tsx`, `pages/profile/components/PushNotificationsSection.tsx` — and never
redo them.

| point | as drawn (picture) |
| --- | --- |
| the bell — desktop | in the sidebar's logo row, at its right before «; collapsed to icons, under the mark, its panel beside the rail (01, 05) |
| the count | the current team's unread; `9+` past nine; nothing at zero (01, 07) |
| the panel | 400 px, hanging from the bell over the page: *Notifikasi* · *Tandai Semua Dibaca*, the latest 20 newest first; unread = rose tint + dot, read = plain with quieter text; an empty state (02, 06) |
| an item | the menu's own icon for the record's screen; the **team** + what it did on ONE line (ellipsis on a long name); *record · time ago* under it (02) |
| the phone | a dot on ☰ while something is unread, no figure (08); *Notifikasi (N)* as the More sheet's first line, above Beranda (09); a tap closes the menu and opens the list as its own bottom sheet — *Notifikasi* · *Tandai Semua Dibaca* · ✕ (10) |
| the push row | at the top of the panel / the sheet: never asked → *Aktifkan notifikasi* + [Aktifkan] (info colour, the brand button) (03, 11); blocked in the browser → amber, the one-line how-to, no button (04); an iPhone in Safari → *Di iPhone: Bagikan → Tambah ke Layar Utama…* (12); gone once the browser allows |
| Profil Saya | a new *Notifikasi* section between *Kata sandi* and *Agen AI*: the *Notifikasi push* switch, one helper line (*"…sampai ke perangkat Anda saat aplikasi tertutup. Lonceng tetap mencatat semuanya."*) and a line on THIS browser — on: ✓ this browser receives (13); never asked: off, *"Menyalakannya akan meminta izin browser ini."* (14); blocked: locked off with the how-to (15); an iPhone not on the home screen: locked off with the hint (16) |
| the panel's behaviour | ⚠ my spec (the A bundle, not drawn): it scrolls inside past ~34rem; it closes on a tap of an item, Escape or a click outside; the focus stays on the bell when it opens |
| the phone sheet's focus | ⚠ my spec: on its ✕ when it opens, as the More sheet does |
| the push row after a switch-off | ⚠ my spec: it stays gone when the person later turns the profile switch OFF — the switch is their choice, the bell does not ask again; no row at all in a browser with no push |
| turning the switch on | ⚠ my spec: never asked → turning the switch on asks the browser, as *Aktifkan* does; blocked / an iPhone not on the home screen / no push → locked off with its line |

**Things to know**

- Found and fixed while building the prototype (no question): the bell's tooltip and its popover shared one button
  as two `asChild` triggers, so the panel drew at the window's top-left — one shared trigger id now; Chakra's drawer
  ✕ sat over *Tandai Semua Dibaca* in the phone sheet — `position="static"`, pinned by the NotificationSheet story.
- The prototype runs on made-up data through a prototype provider; with no provider the live app draws none of it
  until #333 / #335 wire the reads.

⛔ **Not built live** — backlog #333 (the live bell, after #331's green) and #335 (the live push, after #333's and
#334's green).

✅ **Built live 2026-12-09** (backlog #333) — the bell, its panel, the ☰ dot and the More sheet's line read the live feed ([the-bell-is-a-teams-notification-feed](#the-bell-is-a-teams-notification-feed), its ✅ #333 line); the push row and the profile's switch stay prototype-only until #335 (the live feed carries no push state).

✅ **Built live 2026-12-10** (backlog #335) — the push row at the top of the panel / the sheet and Profil Saya's *Notifikasi push* switch read this browser and the person's switch ([the-notifications-are-pushed-through-fcm](#the-notifications-are-pushed-through-fcm), its ✅ #335 line and ⚠ table); nothing drawn changes. Added to the drawing, as build defaults: *Aktifkan* shows it is busy while the browser's prompt is open; the switch is off and unusable while the person's answer loads.

🔄 **2026-12-10** — pictures 01–07, 10 and 11 (the bell, its panel, the phone's list sheet, the push row on them) are replaced by [notifications-open-from-a-menu-item-and-their-page](#notifications-open-from-a-menu-item-and-their-page) (owner *"A"*): a *Notifikasi* menu item under Beranda and a full page; the push row moves to the page's top. The rest stays as drawn.

---

## notifications-open-from-a-menu-item-and-their-page

> Owner, in revamp_dev's desktop chat (2026-12-10): *"im change my mind, notification its just icon in sidebar right ?,
> make it have menu and remove the icon"* — answered: yes, on a desktop only the bell in the sidebar's logo row (its
> count, a panel of the latest 20); on a phone already a *Notifikasi (N)* line in the ☰ sheet and a dot on ☰. Asked what
> the menu item does — **A** (recommended): a **Notifikasi** item right under Beranda, no section heading, its unread
> count as Kewajiban's (`9+`, nothing at zero), opening a full Notifikasi page — all of the team's notifications newest
> first, paged, chips *Semua · Belum dibaca*, *Tandai semua dibaca*, a tap opens the record; the bell and its panel
> removed; on a phone the ☰ sheet's *Notifikasi (N)* opens the same page; **B**: the same item, opening the small panel
> beside the sidebar; **C**: the item in the TIM section, opening the page: **"A"**.

**Verdict.** Notifications are a **menu item and a page**, no longer a bell. The sidebar carries **Notifikasi** right
under Beranda with the team's unread count; it opens **Notifikasi** (`/notifications`), the team's whole feed. The bell,
its count and its 400 px panel leave the sidebar's logo row. What notifies, who receives it, read/unread per person,
push and the 3-month clean-up stay as recorded ([the-bell-is-a-teams-notification-feed](#the-bell-is-a-teams-notification-feed),
[the-notifications-are-pushed-through-fcm](#the-notifications-are-pushed-through-fcm),
[notifications-and-device-tokens-are-cleaned-up-after-three-months](#notifications-and-device-tokens-are-cleaned-up-after-three-months)).

```
▌Beranda
 Notifikasi (3)        ← new: no heading, every team, every role
OPERASIONAL
 …

Notifikasi                                   [Tandai semua dibaca]
(Semua) (Belum dibaca)
● Toko Melati mengirim restok R-102            Restok R-102 · 5 mnt
  Gudang Utama menerima transfer T-88           Transfer T-88 · 2 jam
  …                                             ‹ 1 2 3 ›
```

| point | ruling |
| --- | --- |
| the menu item | **Notifikasi**, right under Beranda, before the first section, no heading; every team and role that has the feed; the menu's own bell glyph as its icon, like every item's |
| the count | the current team's unread at the item's right, as Kewajiban's (`9+` past nine, nothing at zero); collapsed to icons, a dot on the item's icon — ⚠ my spec |
| the page | `/notifications`, titled *Notifikasi*: the team's notifications newest first, paged as the other lists; chips **Semua · Belum dibaca** (default Semua — ⚠ my spec); **Tandai semua dibaca** in the header; each row as the panel's item (the record's screen icon, the team + what it did on one line, *record · time ago*), unread tinted with a dot; a tap opens the record and marks it read; an empty state per chip |
| the bell | removed from the desktop sidebar's logo row, its count and its panel with it |
| the phone | the ☰ sheet's first line *Notifikasi (N)* opens the same page (no longer its own bottom sheet); the dot on ☰ while something is unread stays — ⚠ my spec (it is the menu's mark, not an icon) |
| the push row | *Aktifkan notifikasi* (never asked / blocked / iPhone) moves from the panel's top to the page's top — ⚠ my spec; Profil Saya's *Notifikasi push* section stays, its helper's *Lonceng tetap mencatat semuanya* becomes *Halaman Notifikasi tetap mencatat semuanya* (en *The Notifications page still keeps everything*) — ⚠ my spec |
| freshness | as recorded: the count read again every 60 s and on focus, plus the live feed #333 built |
| a push's tap | unchanged: `/notifications/open` (the push's team, the item read, its record) |

⛔ **Not built** — a prototype first for the owner's accept (Storybook pictures: the sidebar at 1662 / 1181 / collapsed, the
page with unread and read rows, each chip's empty state, the phone's sheet line and page, id + en, with BEFORE shots),
then live in the same card, after #335's green — backlog #353.

🔄 *(2026-12-11)* **The prototype is accepted as drawn — owner A** (#353; pictures `D:/hermes/profiles/revamp_dev/accepts/353/` 01–18 proposed, B1–B6 BEFORE, README). Owner (Heri), `revamp_dev`'s desktop chat: *"A"* — to *"#353 Notifikasi prototype … Sidebar: Notifikasi right under Beranda with a red count (`9+` past nine, gone at zero); the bell beside the logo is gone; the item has its own small bell glyph; collapsed, the count becomes a red dot with the hover *Notifikasi · 3 belum dibaca*. Page: Semua · Belum dibaca chips, Tandai Semua Dibaca at the top right, unread rows pink with a dot, each row the team, the action, the record and the time, paged. Phone: the ☰ sheet's Notifikasi line opens the same page; Tandai semua dibaca is a ✓✓ button there. Also drawn: each chip's empty page, the Aktifkan notifikasi row at the page's top, English, the profile line reworded. **A** (recommended): accept as drawn … **B**: change something. **C**: more pictures first."* **Accepted:** the pictures are THE spec of #353's live build — the server's *Belum dibaca* (unread-only) filter, the page and menu item live, the old bell, its panel and the phone's list sheet removed.

✅ **Built live 2026-12-11** (backlog #353) — as pictures 01–18: *Notifikasi* under Beranda with the team's unread
(`nav-count-/notifications`, `9+`, a dot `nav-dot-/notifications` collapsed), `/notifications` (chips *Semua · Belum
dibaca* in the address as `?show=unread`, *Tandai Semua Dibaca* in the header, unread rows tinted with a dot, paged by
the growing pager, each chip's empty state, the push row at its top), the phone's ☰ line opening the page and lit there;
the bell, its panel and the phone's list sheet deleted (`NotificationBell`, `NotificationSheet`'s sheet, the feed's
latest-20 read); Profil Saya's helper reworded (id + en). *Belum dibaca* is the bell's own list RPC with a new
`unread_only` field (`NotificationList`, no new RPC) — the unread count's own conditions, so its total IS the menu's
figure; none for a non-member. The count stays ONE read on every screen; the page's rows are read only on the page.
