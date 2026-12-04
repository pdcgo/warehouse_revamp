# Decisions — Apps (Aplikasi)

The owner's decisions about **Apps** — the menu where the root team publishes apps (first of all the San Warehouse
Extension) and the teams download them. **Append-only** (RULE 12).

| decision | what it decided |
| --- | --- |
| [root-publishes-apps-and-the-teams-download-them](#root-publishes-apps-and-the-teams-download-them) | an **Aplikasi** menu line at the end of the menu: Root publishes apps with the team types they show to (Root · Selling · Warehouse, any mix) and uploads versions kept in the app's storage; members of those team types download them; every version stays in the history until Root deletes it |
| [apps-get-a-detail-page-an-icon-and-a-markdown-guide](#apps-get-a-detail-page-an-icon-and-a-markdown-guide) | every app gets a detail page, an optional icon and a Cara pakai guide in formatted text (Markdown); the description shrinks to a short what-it-does |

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
