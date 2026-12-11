# Decisions — Apps (Aplikasi)

The owner's decisions about **Apps** — the menu where the root team publishes apps (first of all the San Warehouse
Extension) and the teams download them. **Append-only** (RULE 12).

| decision | what it decided |
| --- | --- |
| [root-publishes-apps-and-the-teams-download-them](#root-publishes-apps-and-the-teams-download-them) | an **Aplikasi** menu line at the end of the menu: Root publishes apps with the team types they show to (Root · Selling · Warehouse, any mix) and uploads versions kept in the app's storage; members of those team types download them; every version stays in the history until Root deletes it |
| [apps-get-a-detail-page-an-icon-and-a-markdown-guide](#apps-get-a-detail-page-an-icon-and-a-markdown-guide) | every app gets a detail page, an optional icon and a Cara pakai guide in formatted text (Markdown); the description shrinks to a short what-it-does |
| [the-mcp-is-a-built-in-app](#the-mcp-is-a-built-in-app) | the MCP becomes a BUILT-IN app in Aplikasi, made by a migration on every database and shown to every team type: its page holds the URL + Salin, *Agen saya* (moved from Profile) and the guide; Settings › Agen AI stays |
| [the-mcp-app-prototype-is-accepted](#the-mcp-app-prototype-is-accepted) | The Agen AI (MCP) prototype is accepted as drawn: first in Aplikasi, its page with Hubungkan Agen, Agen Saya and Cara Pakai, Profile without Agen AI |

---

## root-publishes-apps-and-the-teams-download-them

> Owner, in revamp_dev's desktop chat (2026-12-02): *"can we have menu app at the end of menu ?, root can managing
> app, and selling, warehouse can download it. im planning it for extension"* · *"app can have option show on selling
> or warehouse or root or both"*. Asked where the file comes from (A, recommended: root uploads the zip into the app,
> stored like documents, a download link only for the ticked team types; B: root pastes a link and the page only lists
> it): **"A"**. Then: *"add history version, and root can delete stale version"*.

**Verdict.** An **Aplikasi** (Apps) screen at the END of the menu. The root team publishes apps, each with the team
types it is shown to, and uploads their versions as files kept in the app's own storage; every member of a team type
it is shown to downloads them. Every version stays in the app's history until Root deletes it. First use: the San
Warehouse Extension's zip ([the-san-warehouse-extension-is-a-second-build-of-the-frontend](../../technical/frontend/san_warehouse_extension_decision.md#the-san-warehouse-extension-is-a-second-build-of-the-frontend)).

| point | ruling |
| --- | --- |
| the menu | **Aplikasi** — the LAST line of the sidebar, in a section of its own with no heading, below *Tim*; on a phone the last line of the More sheet. The owner's *"at the end of menu"* is the reason [the-sidebar-stays-short](../../technical/frontend/context_decision.md#the-sidebar-stays-short) asks of a new top-level line. ⚠ my spec: drawn for every member of a root, selling or warehouse team (an empty list when nothing is shown to it); the admin team (`TEAM_TYPE_ADMIN`) gets no line |
| who manages | ⚠ my spec: the root team's **Root** role (owner: *"root can managing app"*) — create, edit, upload a version, delete a version, delete an app. The root team's Administrator does not manage; it sees what is shown to *Root* |
| an app | name (required, trimmed, unique, ≤ 80) · description (optional, ≤ 1000, several lines — where Root writes how to install it) · **Tampilkan untuk** (Show to): ticks **Root · Selling · Warehouse**, any combination, at least one (owner) |
| a version | version text (required, trimmed, unique within the app, ≤ 40, e.g. `1.2.0`) · note (optional, ≤ 1000 — what changed) · ONE file (⚠ my spec: any type, up to 50 MB; a `.zip` for an extension) · who uploaded it and when. A version is never edited — a fix is a new upload |
| the history | owner: *"add history version"* — every version of the app, newest first, each with its version, note, date, uploader and **Unduh**. ⚠ my spec: shown to everyone who sees the app |
| deleting a version | owner: *"root can delete stale version"* — Root only, after a confirm. ⚠ my spec: any version, the newest included (the one before it becomes the newest); its file is deleted from storage with it |
| what a team sees | ⚠ my spec: the apps shown to its team type that have at least one version — name, description, newest version and its date, **Unduh** (the newest) and **Riwayat** (the history). An app with no version yet is Root's alone |
| what Root sees | ⚠ my spec: every app, its ticks as badges, *Belum ada versi* on an app with none; **Tambah aplikasi** above the list; the row menu holds *Unggah versi*, *Riwayat*, *Ubah*, *Hapus* — each a centred dialog ([a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](../../technical/frontend/context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)), a bottom sheet on a phone |
| the download | the server checks the caller's team type against the app's ticks (Root: always) and hands back a short-lived signed link to the file in object storage — the bytes never pass through the server, as with documents. ⚠ my spec: the file downloads as `<app name>-<version>.<ext>` |
| deleting an app | ⚠ my spec: Root only, after a confirm; every version and file goes with it |
| a change of ticks | ⚠ my spec: holds from the next read — a team type that loses its tick no longer sees the app and gets no new link (a link already handed out lives out its few minutes) |
| storage | ⚠ my spec (code structure, settled by the build's scoping): the files go through the document storage's direct upload (`RequestUpload` / `ConfirmUpload`, a signed download) under a resource type of their own, readable by every team the app is shown to |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

**Things to know.** The extension's zip Root uploads must be built against the server people use (`san extension build
san_warehouse_extension --api <address>`) — the default build points at the dev API. An extension installed from a zip
does not update itself: each person downloads the new version and reloads it on `chrome://extensions`.

✅ Built — the backend (#241, 2026-12-02) and the screens (#242, 2026-12-04, [apps-prototype-is-accepted](../../technical/frontend/apps_decision.md#apps-prototype-is-accepted)); both wait on the tester.

🔄 **Prototype built 2026-12-02 18:19** (backlog #242p) — the Aplikasi menu line, Root's page, a team's page, the add / edit, upload-version, history and delete dialogs, the phone sheets, in Storybook on made-up data (`frontend/src/pages/apps/`, `layouts/menuPrototype.tsx`); pictures `D:/hermes/profiles/revamp_dev/accepts/242/`. Awaiting the owner's accept. **P1a built 2026-12-02 17:54** (backlog #241): document_service's private `app_file` type (50 MiB, uploaded only by Root in the root team, migration 00013) and the in-process seams `AppFile` / `AppFileURL` / `AppFileDelete` (`document_v1/app_file.go`); P1b, the `app_service`, building.

✅ **Built 2026-12-02 — the backend (backlog #241).** A new `app_service` (`proto/warehouse/app/v1/app.proto`): **reads** `AppList` · `AppVersionList` · `AppVersionDownloadUrl` — scoped to a team, the 8 team roles, read-only; what comes back follows the SCOPED TEAM'S TYPE, never the caller's role: Root in the root team sees every app (one with no version first), everyone else — the root team's Administrator and Root acting inside another team included — sees the apps ticked for that type that have a version; an app or version it may not see answers *not found*; the admin team monitoring a team is refused. **Writes** `AppCreate` · `AppUpdate` · `AppDelete` · `AppVersionCreate` · `AppVersionDelete` — Root only: the root team's Administrator passes every Root policy, so each handler refuses any role but Root. A version's file is document_service's private `app_file` type (50 MB, uploaded only by Root in the root team, migration document 00013); a refused version deletes its upload unless another version holds that file; a download is a 15-minute link named `<app name>-<version>.<ext>` (`/ \ : * ? " < > |` and control characters become `-`); a version or app delete removes the files first, then the rows. The list orders newest version first, then newest created. Proven by a role × RPC matrix through the real interceptor, 8 race tests, a speed test at 300 apps × 20 versions (every read 0.6–1.7 ms, 2–3 queries) and 17 mutations. [rpc.md](../../services/app_service/rpc.md).

🔄 2026-12-04 — the owner accepted the prototype (**"A"**): the screen's design is [apps-prototype-is-accepted](../../technical/frontend/apps_decision.md#apps-prototype-is-accepted). The live screens, backlog #242, are building.

🔄 *(2026-12-11)* A second kind of app — the built-in connector, [the-mcp-is-a-built-in-app](#the-mcp-is-a-built-in-app): no versions, shown to its team types without one, never deleted. The rows *what a team sees* (an app with no version is Root's alone) and *deleting an app* now hold for uploaded apps only.

---

## apps-get-a-detail-page-an-icon-and-a-markdown-guide

> Owner, in revamp_dev's desktop chat (2026-12-04): **"add app detail, icon, and how to usage"**, then **"B"** to *"How
> should Cara pakai be written? A (recommended): plain text — Root types the steps, line breaks are kept, and links can be
> clicked; no new library · B: formatted text (headings, bold, numbered lists, links); this adds one library to the app ·
> C: steps with pictures — each step is text plus an optional screenshot; the biggest build"*.

**Verdict.** Every app gets a **detail page**, an **icon** and a **Cara pakai** (how to use) guide written in **formatted
text** (Markdown: headings, bold / italic, bulleted and numbered lists, links, code, quotes, tables) — one Markdown library
is added to the frontend. The rest is my spec, as proposed in the same message and not asked:

| point | rule |
| --- | --- |
| the detail page | ⚠ my spec: clicking an app's name opens `/apps/<id>`: icon, name, description, the newest version with **Unduh**, the **Cara pakai** guide, and the version history (newest first, 10 a page). The history moves onto this page, so the row's **Riwayat** becomes **Detail** — this changes point (2) of [apps-prototype-is-accepted](../../technical/frontend/apps_decision.md#apps-prototype-is-accepted) once the detail prototype is accepted |
| who sees it | ⚠ my spec: whoever sees the app in the list sees its page (the same server rule — the scoped team's type, an app with no version Root's alone); anyone else gets *not found*. Root in the root team also gets **Unggah versi · Ubah · Hapus** there |
| the icon | ⚠ my spec: optional; Root adds, replaces or removes it in *Tambah / Ubah aplikasi*; a square PNG, JPG or WebP up to **1 MB**; small in the list row, larger on the detail page; no icon → the app's first letter on a coloured tile. It is a PUBLIC image like a profile picture (anyone holding its link opens it); a replaced or removed icon's file is deleted, and deleting the app deletes it |
| the description | ⚠ my spec: becomes a short *what it does*, **≤ 300** (was ≤ 1000), one line in the list (two on a phone), whole on the detail page. Not in production, so the shorter limit needs no data step |
| Cara pakai | ⚠ my spec: a new optional field, **≤ 5000**, Markdown, stored as typed and drawn only on the detail page. Root writes it with a **Tulis / Pratinjau** (write / preview) switch and a one-line hint of the marks. Drawn SAFELY: no raw HTML, no pictures (an image mark shows as a link — pictures were option C), links open in a new tab. An app with none shows no guide block |

✅ **Built 2026-12-04 — the backend (backlog #250).** document_service has a **public `app_icon` type** (`DOCUMENT_RESOURCE_TYPE_APP_ICON = 11`, document 00014): only Root in the root team uploads one (the `app_file` gate — the root team's Administrator refused), PNG / JPEG / WebP (the declared type checked at `RequestUpload`, the landed bytes sniffed at `ConfirmUpload`), ≤ 1 MiB at both, its stable URL from `signer.PublicURL`; seams `AppIcon` / `AppIconDelete` beside the app-file ones (one `deleteRootTeamFiles(type, ids)` under both). app_service 00002 adds `apps.icon_document_id` (one icon, one app — a partial unique index), `icon_url` (copied when set; a CHECK holds both or neither) and `usage` (Markdown ≤ 5000); the description is ≤ 300 in the proto and the DB CHECK. `AppCreate` takes an optional icon and usage; `AppUpdate`'s icon is keep / replace / `remove_icon` (both → INVALID_ARGUMENT; not an icon → INVALID_ARGUMENT, nothing written; another app's icon → ALREADY_EXISTS); a replaced or removed icon's file is deleted AFTER the row commits (a failed delete logged, never failing the write); `AppDelete` deletes the icon too. A refused write keeps its uploaded icon, so the dialog can send it again. The new **`AppGet`** (AppList's roles and its `viewOf` / `view.apps` SQL) answers a hidden app NOT_FOUND and refuses a monitor; it alone fills `usage` (the list no longer selects it). `AppUpdate` replaces `usage` like the other fields (unsent = ""). The screens are #251 (a prototype first).

🔄 Prototype built 2026-12-04 (backlog #251p, Storybook, made-up data; the live `/apps` unchanged but the description cap 300): the detail page, the icon (a letter tile when none or broken), the Markdown guide (`components/markdown/` — no raw HTML, an image mark as a link) with its Tulis / Pratinjau editor; 34 pictures `D:/hermes/profiles/revamp_dev/accepts/251/` — awaiting the owner's accept.

🔄 2026-12-04 — the owner accepted the prototype (**"A"**): the screens' design is [apps-detail-prototype-is-accepted](../../technical/frontend/apps_decision.md#apps-detail-prototype-is-accepted). The live screens, backlog #251, are building.

✅ Built — the backend (#250) and the screens (#251, 2026-12-04, [apps-detail-prototype-is-accepted](../../technical/frontend/apps_decision.md#apps-detail-prototype-is-accepted)); both wait on the tester.

🔄 *(2026-12-11)* The built-in connector's detail page ([the-mcp-is-a-built-in-app](#the-mcp-is-a-built-in-app)) holds the MCP URL with *Salin* and *Agen saya* in place of *Unduh* and the version history; the icon, the description and the *Cara pakai* guide work as here.

---

## the-mcp-is-a-built-in-app

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11): *"lets discuss about mcp setting"*; shown how the MCP stands (every point built, two settings screens — *Settings › Agen AI*: the switch and every connection reading the team; *Profile › Agen AI*: my connections and the URL — and every connection on the same terms) and asked *"Which part do you want to change? A: what an agent may read · B: who may connect, or how the Settings screen looks · C: the connection itself"*, he answered **"change it part of app, and seed automatically"**, then **"A"**, as recommended, to *"What 'part of app, seeded automatically' means: **A** (recommended): a built-in Agen AI (MCP) app that replaces the Profile section — a migration creates it, so every database has it from the first start, shown to Root, Selling and Warehouse; its detail page holds the MCP URL with a copy button, a *Cara pakai* guide for adding it to ChatGPT or Claude, and the person's own connections with Revoke; *Profile › Agen AI* moves to this page; *Settings › Agen AI* stays, because the owner's switch and the team's full list of connections are team settings. **B**: the same built-in app as a guide only — the page shows the URL and how to connect, and links to the existing Profile and Settings sections, which stay as they are. **C**: you mean something else by 'seed' — `san seed` creates sample agent connections in the dev data so the screens aren't empty."*

**The verdict.** The MCP becomes an app in **Aplikasi** — a BUILT-IN one: no file and no versions, created by a migration so every database has it from its first start, shown to all three team types. Its detail page is where a person connects an agent and manages their own. *Profile* loses its Agen AI section; *Settings* keeps its own.

| point | rule |
| --- | --- |
| the app | owner: built-in, made automatically, shown to Root · Selling · Warehouse. ⚠ my spec: a second KIND of app, *connector* (Root's uploaded ones are *download*) — no versions, no *Unduh*, no history; shown to its team types although it has no version (an uploaded app with none stays Root's alone) |
| how it is made | owner: *"seed automatically"*. ⚠ my spec: an app_service migration inserts it under a fixed key, `mcp` — dev, e2e, the stable build and a deployed database all have it with no step; the screens find it by that key, never by its name or id |
| its name, text, icon | ⚠ my spec: **Agen AI (MCP)** · *Hubungkan ChatGPT atau Claude ke data tim — agen hanya membaca.* · the `Bot` glyph on its tile (no uploaded file) |
| its detail page | owner: the MCP URL with a copy button, the *Cara pakai* guide, my connections with Revoke. ⚠ my spec, top to bottom: the header as for any app (icon, name, description); in place of *Unduh*, the URL (`<API>/mcp`, as Profile shows it today) and **Salin**; **Agen saya** — Profile's list moved whole (each agent, the team it reads, *Semua tim* for Root's, Revoke, its empty and error states); **Cara pakai** |
| the guide | ⚠ my spec: written by the migration, in Indonesian — the steps for ChatGPT and for Claude (written from the providers' current help pages at build time), what an agent can read (the five tools), that it only reads, and that buyer data reaches it whole ([buyer-data-reaches-the-agent](../mcp/context_decision.md#buyer-data-reaches-the-agent)); Root edits it as any app's guide |
| someone who may not connect | ⚠ my spec: CS and staff while the team's switch is off ([the-owner-decides-who-connects-an-agent](../mcp/context_decision.md#the-owner-decides-who-connects-an-agent)) see the page with *Pemilik tim belum mengizinkan CS dan staf menghubungkan agen* in place of the URL and Salin |
| what Root may change | ⚠ my spec: name, description, icon, guide and ticks, as for any app; no *Unggah versi*; no *Hapus* — the server refuses deleting it, so every database keeps it |
| Profile | owner: *Profile › Agen AI* moves to the app's page; Profile keeps *Data diri* and *Kata sandi*. ⚠ my spec: no link left behind |
| Settings | owner: *Settings › Agen AI* stays — the switch and every connection reading the team, each revocable. ⚠ my spec: its hint gains a link to the app's page, *Cara menghubungkan* |
| its place in the list | ⚠ my spec: first, the uploaded apps after it in their own order |
| the MCP itself | unchanged — the URL, the login, the credential, the tools and every rule in [mcp/context_decision.md](../mcp/context_decision.md) |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #365** (the backend: the connector kind and key, the migration that makes the app, the reads that show it with no version, the refused delete and versions), **#366** (the prototype, Storybook — his accept comes first) and **#367** (the live screens — after #365's green and #366's accept).

✅ **Built 2026-12-11 — the backend (backlog #365); waits on the tester.** `App` gains `kind` (`APP_KIND_DOWNLOAD` · `APP_KIND_CONNECTOR`) and `key` (`""` for an uploaded app, `mcp` here) — ⚠ the build's names. app_service **00003** adds both columns (`apps_kind_valid`, `apps_key_valid` a plain lowercase word, `apps_key_kind` a key exactly on a connector, `apps_key_key` UNIQUE where set, `apps_connector_bare` a connector with no newest version and a count of 0) and **inserts the MCP app**: key `mcp`, *Agen AI (MCP)*, *Hubungkan ChatGPT atau Claude ke data tim — agen hanya membaca.*, ticked Root · Selling · Warehouse, no icon, `created_by_id` 0, its Cara pakai in Indonesian (2,672 characters) — the ChatGPT steps from help.openai.com 12584461 (*Plugins* › **+** › *Add custom MCP server*, OAuth, *Create as a plugin*; web, Business and Enterprise/Edu plans) and the Claude steps from support.claude.com 11175166 (*Customize › Connectors* › *+ Add* › *Add custom connector*, OAuth with *Automatic registration (DCR)*; the Team/Enterprise owner's step), both as they read on 2026-12-11, then what the agent reads (the five reads plus its team list — the server's sixth tool, `list_teams`), reads only, buyer data whole, 90 days, *Agen saya* and *Pengaturan › Agen AI*. It runs on a database that already has apps (they become `download` apps, versions kept); one where an uploaded app already holds the name stops with *rename it in Aplikasi, then migrate again*; the guide's carriage returns are taken out, so a Windows checkout stores the same text. **Reads:** `AppList` / `AppGet` show a connector to its ticked types with no version (an uploaded app with none stays Root's alone), the connectors first in every list (Root's drafts after them), with `kind` and `key` on every answer; the three team lists keep reading their own partial index, rebuilt in 00003 with the connector inside and first (same names). **Writes:** `AppDelete` of a connector and `AppVersionDelete` of a connector's version row → FAILED_PRECONDITION before any file or row is touched; `AppVersionCreate` on one → FAILED_PRECONDITION under the app row lock, its upload deleted as every refusal's; `AppUpdate` (name, description, icon, guide, ticks) as for any app, kind and key never moving. Proven by 8 rule tests and a migration test re-applying 00003 from the file (on earlier apps, from a CRLF copy, beside a name clash), 15 mutants killed (every guard, the read fragment, the order, kind/key on the answer, every CHECK, the clash, the CR strip, the index predicate), the 7 race tests under `-race`, and the perf audit at 300 apps + the connector (team page on its partial index as before, 2 statements, ~2 ms). [rpc.md](../../services/app_service/rpc.md) · [database-schema.md](../../database-schema.md#app_service).

🔄 **Prototype built 2026-12-11** (backlog #366, Storybook, made-up data; the live screens unchanged) **and accepted as drawn** — [the-mcp-app-prototype-is-accepted](#the-mcp-app-prototype-is-accepted) (owner *"A"*): the connector first in Aplikasi (Bot glyph, *Bawaan*, no Unduh), its page (Hubungkan Agen — URL + Salin — in Versi Terbaru's place, Agen Saya moved from Profile, Cara Pakai), Root's Ubah alone, CS/staff's line, /profile without Agen AI, Settings' *Cara menghubungkan*; pictures `D:/hermes/profiles/revamp_dev/accepts/366/`. Built live by #367.

---

## the-mcp-app-prototype-is-accepted

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11), on backlog #366's Storybook prototype (pictures
> `D:/hermes/profiles/revamp_dev/accepts/366/` — 01–33 proposed, 90–93 BEFORE, `README.md` lists them; shown 01, 10, 16,
> 30): *"#366 Agen AI (MCP) prototype … Aplikasi list: Agen AI (MCP) comes first, with a robot tile, Bawaan in the version
> column, and no Unduh. Root's ⋯ has only Detail · Ubah; there's no version upload and no Hapus. Its page: Hubungkan Agen
> (the address + Salin) sits on the right, where Versi Terbaru usually is. Agen Saya is the connected-agents list, moved
> whole from Profil with its Cabut buttons. Cara Pakai has the ChatGPT and Claude steps, what the agent can read, and the
> limits. CS/staff, when the owner's switch is off: they see 'Pemilik tim belum mengizinkan CS dan staf menghubungkan
> agen' instead of the address. Profil: the Agen AI section is gone, leaving Data diri, Kata sandi and Notifikasi. Under
> Pengaturan › Agen AI, the hint ends with a Cara menghubungkan link to the app's page. **A** (recommended): accept as
> drawn — #367 then builds it live, once #365, the server side, passes the tester; **B**: change one of these points;
> **C**: more pictures first."*: **"A"**.

**Verdict.** The prototype is accepted as drawn and is THE spec of the live build #367, on #365's backend (the
connector kind, found by key `mcp`). #367 builds on the prototype's files and never redoes them.

| point | as drawn (picture) |
| --- | --- |
| the list row | *Agen AI (MCP)* first; the Bot glyph tile (rose); *Bawaan* (grey) in *Versi terbaru*; uploader —; a member gets **Detail** only, no Unduh; Root's ⋯ **Detail · Ubah** — the uploaded apps keep Unggah Versi · Detail · Ubah · Hapus (01, 02, 03–05) |
| Root's Ubah | the same dialog as any app; the icon picker speaks of the Bot symbol (*Belum ada ikon — simbol Bot yang tampil*); name, description, ticks, guide editable (06, 14, 15) |
| the page — desktop | header as other apps; **Hubungkan Agen** at the right in Versi Terbaru's place — hint, `<API>/mcp`, **Salin**; **Agen Saya** top-left (Profile's list moved whole: each agent with the team it reads, *Semua tim*, Cabut); **Cara Pakai** under it (10) |
| the page — phone | one column: header → Hubungkan Agen → Agen Saya → Cara Pakai (11) |
| Root on the page | *Tampil untuk* Root · Selling · Warehouse; a plain **Ubah** button alone (the Ubah icon on a phone) — no Unggah Versi, no ⋯, no Hapus (12, 13) |
| CS / staff | switch OFF: *Pemilik tim belum mengizinkan CS dan staf menghubungkan agen* as an info box in place of the URL and Salin, Agen Saya and the guide stay; switch ON: the URL and Salin (16, 17, 18) |
| Agen Saya's states | empty: *Belum ada agen yang terhubung* + *Salin URL-nya dan tambahkan di ChatGPT atau Claude — agennya tampil di sini.*; a failed read: the server's words, URL and guide stay; Cabut asks first (*Cabut ChatGPT, Ani's laptop?*) (19, 20, 21, 22) |
| Salin | the brand button under the URL; **✓ Tersalin** for 2 s only when the browser took it (23) |
| /profile | Data diri, Kata sandi, Notifikasi — no Agen AI, no link left behind (30, 31) |
| Settings › Agen AI | as today, the hint ending with **Cara menghubungkan**, a link to the app's page (32, 33) |
| ⚠ the pager | Agen Saya's pager steps aside while every agent fits page 1 (`a-section-cards-pager-steps-aside-when-it-fits`) — the builder's reading |
| ⚠ Salin refused | a browser that refuses the copy gets a line to copy by hand — the builder's reading |
| ⚠ /profile's Notifikasi | kept: the decision names Data diri and Kata sandi, but Notifikasi is its own decision (#335); the move takes only Agen AI |
| ⚠ the guide's text | the picture's guide is a DRAFT (from OpenAI's and Anthropic's connector guides); #365's migration writes the final text |
| ⚠ wording that points at Profile | *Bisa dicabut kapan saja dari Profil Anda* (`agents.connect.factRevoke`) and *Nama ini tampil di Profil Anda* (`agents.connect.nameHelper`) point at the Agen AI (MCP) app instead — my spec, #367 |
| ⚠ *download* wording | the team list's subtitle *…siap diunduh* and the ticks' hint *…melihat dan mengunduhnya* are reworded so they do not claim the connector is downloaded — my spec, #367 |

**The prototype's files** (worktree `D:/pdcgo/warehouse_revamp_cards/366`, in no snapshot until #367's): new
`frontend/src/pages/apps/connector.ts`, `pages/apps/detail/{ConnectCard,MyAgentsSection,ConnectorAppScreen}.tsx`,
`pages/apps/stories/connector/{kit.tsx,List.stories.tsx,Detail.stories.tsx,Elsewhere.stories.tsx}`; behind optional props
`pages/apps/index.tsx`, `pages/apps/detail/AppDetailPage.tsx`, `pages/apps/components/{AppIcon,IconPicker,AppFormDialog}.tsx`,
`pages/profile/index.tsx`, `pages/settings/components/TeamAgentsCard.tsx`; i18n `apps.connector.*` (12 keys, en + id).

⛔ **Not built live** — backlog #367 (after #365's green).

✅ **Built live 2026-12-11 (backlog #367) — waits on the tester.** As drawn, on #365's `kind` and `key`: `frontend/src/features/apps/connector.ts` (shared by Aplikasi and Settings) tells a connector by `kind` CONNECTOR and finds the MCP app by its key `mcp` — never by its name or id. **Aplikasi** draws the server's order (the connector first): the Bot glyph on its tile while it has no icon (by its key), *Bawaan* in *Versi terbaru* (`apps-built-in-<id>`), no Unduh, a member's Detail, Root's ⋯ Detail · Ubah. **Its page** `/apps/<id>` is `pages/apps/detail/ConnectorAppScreen.tsx` once AppGet answers a connector — Hubungkan Agen (URL + Salin), Agen Saya, Cara Pakai, Root's Ubah alone, CS/staff's line while the switch is off — and asks no history once the list already read says it is a connector. ⚠ my spec (the build's): **`/apps/mcp`** finds the app by its key — it reads the team's first page of Aplikasi (the connectors come first) and moves to `/apps/<id>`, the address replaced; a team type Root took the tick off → *not found*. **Settings › Agen AI**'s hint ends with *Cara menghubungkan* → `/apps/mcp` (`settings-agents-connect-link`), so Settings reads nothing more. **/profile** has no Agen AI section: `AgentConnectionsCard` and its stories are deleted (Agen Saya, `MyAgentsSection.tsx`, is its list moved; Profile's speed audit: requests 3 → 2, chain 2 → 1, baseline re-taken). The prototype's optional props (`connector` on the list, `agentsMoved`, `connectHref`, the dialog's `glyph`) are gone — the live screens decide from the app; AppDetailPage keeps a `connector` slot that ConnectorAppScreen fills. The ⚠ wording rows: `agents.connect.factRevoke` / `nameHelper` point at the Agen AI (MCP) app; `apps.subtitleTeam` and `apps.form.showToHelp` no longer say *download*. Storybook's apps stub answers a connector as the server does (shown without a version, first, refused delete and version). Checks: tsc 0; stories 210/210 (apps, profile, settings, connect-agent); unit 1294/1294 (+4, `features/apps/connector.test.ts`); 8 mutants red.
