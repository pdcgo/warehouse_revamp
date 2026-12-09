# Decisions — the Apps screen (Aplikasi)

The owner's decisions about the **Aplikasi** screen and its menu line. What the feature is: [root-publishes-apps-and-the-teams-download-them](../../business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them). **Append-only** (RULE 12).

| decision | what it decided |
| --- | --- |
| [apps-prototype-is-accepted](#apps-prototype-is-accepted) | the Apps prototype is the live design: Aplikasi last with a gap above it, Root's row Unduh + ⋯, a member's row Unduh + Riwayat, one-line descriptions, a history of 10 a page with Terbaru, file name and size, confirmations centred on a phone |
| [apps-detail-prototype-is-accepted](#apps-detail-prototype-is-accepted) | the Apps detail prototype is the live design: a detail page with Versi Terbaru beside the guide (first on a phone), Root's Unggah Versi + ⋯, icons with a name-coloured letter tile, guide headings at card size, the list's Riwayat becomes Detail |
| [the-app-dialog-scrolls-inside-its-box](#the-app-dialog-scrolls-inside-its-box) | the Tambah / Ubah Aplikasi dialog never grows past the window: header and footer stay in view, only the form scrolls inside the box (a phone unchanged) |

---

## apps-prototype-is-accepted

> Owner, in revamp_dev's desktop chat (2026-12-04): **"A"** — to *"do you accept the Apps screens? A (recommended): accept
> them with these small points set as below, and I build the live screens on the new backend — (1) Aplikasi gets a small gap
> above it, no heading; (2) Root's row has Unduh + a ⋯ menu, a member's row Unduh + Riwayat, the uploader column on Root's page
> only; (3) the description cut to one line on desktop, two on a phone; (4) each version in History also shows a Terbaru badge,
> the file name and its size, 10 versions a page; (5) delete confirmations stay a centred dialog on the phone; (6) Aplikasi is
> highlighted while you are on its page · B: change one of these points · C: more pictures first"*. Pictures:
> `D:/hermes/profiles/revamp_dev/accepts/242/` (36, the prototype of backlog #242p).

**Verdict.** The prototype is the live build's design, with the six points as set. The feature's rules stay
[root-publishes-apps-and-the-teams-download-them](../../business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them).

| point | the live build |
| --- | --- |
| the menu line | **Aplikasi**, the LAST line of the sidebar, in a section of its own with **no heading and a small gap above it** (it no longer reads as part of *Tim*); collapsed to icons its icon is last; the last line of the phone's More sheet. Root, selling and warehouse teams; never the admin team. **Highlighted while on `/apps`** like every line |
| Root's page (Root in the root team) | **Tambah aplikasi** above the list; a row: name, description (**one line** on desktop, two on a phone), the ticks as badges, the newest version + date + **uploader**, *Belum ada versi* on an app with none; at its right **Unduh** + **⋯** — *Unggah versi · Riwayat · Ubah · (rule) · Hapus* |
| a member's page (every other caller) | the apps the server returns: name, description, newest version + date, **Unduh** + **Riwayat** buttons; no ticks, no uploader column, no add, no ⋯; an empty hint when nothing is shared |
| History (*Riwayat Versi*) | newest first, **10 a page**; each version: number, a **Terbaru** badge on the newest, note, date, uploader, **file name and size**, **Unduh**; Root also **Hapus** (a confirm saying the file goes too; the newest's confirm names the one that becomes the newest) |
| the dialogs | *Tambah / Ubah aplikasi* (name, description, *Tampilkan untuk* ticks — at least one), *Unggah versi* (version, note, one file ≤ 50 MB refused before upload when bigger, the name it downloads as, upload progress, *versi sudah ada* inside), *Hapus aplikasi* (names the versions that go) — centred dialogs, bottom sheets on a phone; **the delete confirmations stay centred on a phone** (the shared `ConfirmDialog`) |
| the reads | the list and the history come from `AppService` (backlog #241): the server decides who sees what; a download link is asked on the click, never on render |

✅ **Built 2026-12-04 (backlog #242).** **Aplikasi** is the last section of `layouts/nav.ts` `menuSectionsFor` — no heading, for root, selling and warehouse teams, never the admin team; the sidebar draws a small gap above a headless section that is not the lead one (`data-gap-above`, open and collapsed), the line is lit on `/apps`, the More sheet's last line follows `menuFor`. `/apps` (`pages/apps/index.tsx`) reads `AppService` through `features/apps/queries.ts` (`useAppList` on `listQuery`, `useAppVersionList` ten a page, the five writes refreshing `key.apps`, `useAppDownload` asking the link on the click); Unggah versi uploads through the new `features/documents/useDocumentUpload.ts` (RequestUpload → an XHR PUT with real progress → ConfirmUpload, team 1, `APP_FILE`), then `AppVersionCreate`; a version taken, a file refused and an upload failure are said inside the dialog. Who may manage is `canManageApps` (`pages/apps/appsAccess.ts`); who sees which app is the server's alone. The history's file name is the name the click downloads as (`pages/apps/limits.ts`, the server's rule copied and pinned by the same table as the Go test); Hapus aplikasi's confirm reads the version names from `AppVersionList` when it opens; Root's list follows the server's order (a versionless app first, then newest version). Storybook: `.storybook/appStub.ts` + `appScenario.ts`. Pictures: `D:/hermes/profiles/revamp_dev/accepts/242/live/`.

🔄 2026-12-04 — point (2) and the History dialog's entry change with [apps-detail-prototype-is-accepted](#apps-detail-prototype-is-accepted): a member's **Riwayat** becomes **Detail**, Root's ⋯ reads *Unggah Versi · Detail · Ubah · Hapus*, and the history lives on the app's page.

---

## apps-detail-prototype-is-accepted

> Owner, in revamp_dev's desktop chat (2026-12-04): **"A"** — to *"Do you accept the Apps detail screens? A
> (recommended): accept them with these points, and I build the live page on the new backend — (1) on a desktop the newest
> version sits in a card to the right of the guide; on a phone it comes first; (2) on the detail page Root gets Unggah Versi as
> the main button with ⋯ (Ubah · Hapus) beside it, the list keeps everything in ⋯; (3) with no icon, the app's first letter
> shows on a tile whose colour comes from the name, so renaming can change the colour; (4) a `#` heading in a guide is drawn at
> card-title size, never as big as the page title; (5) the newest-version card says "Diunduh sebagai …" (the same as the upload
> dialog) · B: change one of these points · C: more pictures first"*. Pictures: `D:/hermes/profiles/revamp_dev/accepts/251/`
> (34, the prototype of backlog #251p).

**Verdict.** The prototype is the live build's design, with the five points as set. The feature's rules stay
[apps-get-a-detail-page-an-icon-and-a-markdown-guide](../../business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide).

| point | the live build |
| --- | --- |
| the detail page `/apps/<id>` | a back link to Aplikasi; the header — the icon, the name, Root's *Tampil untuk* badges, the whole description; **Versi Terbaru** (number, date, uploader, size, *Diunduh sebagai …*, **Unduh**) in a card at the RIGHT of the guide on a desktop, FIRST on a phone (one column: header, Versi Terbaru, Cara Pakai, Riwayat Versi); **Cara Pakai** (none → no block; Root sees an add-a-guide hint); **Riwayat Versi** newest first, 10 a page (the history dialog's list, shared); a not-found state (deleted, or not shown to this team) with the way back |
| Root on the page | **Unggah Versi** the primary button, ⋯ beside it with *Ubah · Hapus*; a member has no write |
| the list | every row's icon; the name links to the detail page; a member's **Riwayat** becomes **Detail**; Root's ⋯ *Unggah Versi · Detail · Ubah · Hapus* |
| the icon | the picture, or — none, or its file broken — the app's first letter on a tile coloured by ONE pure function of the name (a rename can change it); in *Tambah / Ubah* a picker: preview, *Pilih / Ganti / Hapus*, PNG / JPG / WebP ≤ 1 MB refused inside the dialog before any upload |
| the guide | Markdown through the shared `components/markdown/Markdown.tsx` (headings start at card-title size, lists, tables, task lists, code, quotes, links in a new tab; no raw HTML, an image mark as a link); written in *Tambah / Ubah* with **Tulis / Pratinjau**, a counter n / 5000 and a one-line hint |
| the description | ≤ 300, one line in the list (two on a phone), whole on the page |

✅ **Built 2026-12-04 (backlog #251).** `/apps/:appId` (`pages/apps/detail/index.tsx` → `AppDetailPage`) reads `useAppGet` (`features/apps/queries.ts`, a by-id hook on the plain default per HARD RULE 10, keyed under `key.apps` so every write refreshes it); NOT_FOUND is the page's not-found state, never its error; the history is `useAppVersionList` ten a page (`VersionHistoryList`), Unduh asks the link on the click. Root: Unggah Versi (`UploadVersionDialog`), ⋯ Ubah (`AppFormDialog`) · Hapus (`components/DeleteAppConfirm.tsx`, shared with the list, then back to `/apps`). The newest-version card reads *Diunduh sebagai …* (`apps.upload.savedAs`). The list draws every row's icon (`app.icon_url`, else the letter tile), the name links to the page, a member's Riwayat is **Detail**, Root's ⋯ *Unggah Versi · Detail · Ubah · Hapus*; the History dialog is gone. *Tambah / Ubah* always carry the icon picker and the Cara pakai editor: a picked icon is uploaded on save (APP_ICON, team 1) and sent as `icon_document_id` (a retry after a refused save re-sends that upload, never a second one), Hapus on an existing icon sends `remove_icon`, an untouched one neither; `usage` goes on every write, and Ubah keeps Simpan off (*Memuat Cara pakai…*) until `AppGet` answered, so an edit never wipes a guide. Storybook: `.storybook/appStub.ts` answers `AppGet`, the icon's three ways and the 300 / 5000 caps; RequestUpload knows APP_ICON. Pictures: `D:/hermes/profiles/revamp_dev/accepts/251/live/`.

---

## the-app-dialog-scrolls-inside-its-box

> Owner, in revamp_dev's desktop chat (2026-12-08): **"A"**, as recommended — to *"2 of 8: #258, the Tambah / Ubah Aplikasi dialog on a short screen. With the icon picker and the Cara pakai editor, the dialog is about 964 px tall. On a 1366 × 768 laptop it starts at the top edge, and its button sits below the window. **A** (recommended): the form scrolls inside its own box, and the header and the button stay in view. **B**: leave it as it is today."* — pictures `D:/hermes/profiles/revamp_dev/accepts/q258/` (01, 01b the mock of A; 02, 03 today; README there). Asked first 2026-12-04 16:35 (backlog #258).

**The verdict.** The shared Tambah / Ubah Aplikasi dialog (`AppsPopup`) never grows past the window: its box is the window's height less the dialog's margins, the header (title + ×) stays at the top and the footer (*Siap ditambahkan* · Batal · Tambah Aplikasi / Simpan) at the bottom, and only the form between them scrolls — Chakra's `scrollBehavior="inside"`. A dialog shorter than the window looks as today.

| | |
| --- | --- |
| a phone | unchanged — it is already a bottom sheet (`maxH 90dvh`) with its own scroll |
| ⚠ my spec — scope | this dialog (`AppsPopup`, both Tambah and Ubah) — not a rule for every dialog; another tall dialog is asked on its own |
| ⚠ my spec — a refusal or a field error under the fold | the first invalid field or the refusal scrolls into view inside the box on Simpan |

⛔ Not built — backlog #258.

✅ **Built 2026-12-08 (backlog #258).** `pages/apps/components/AppsPopup.tsx` gives its desktop `Dialog.Root` `scrollBehavior="inside"`: the box is the window less Chakra's margins (`calc(100% - 7.5rem)`), the header and the footer stay, only `Dialog.Body` scrolls (test ids `<testId>-body`, `<testId>-footer`); the phone's bottom sheet is unchanged. It is the shared popup, so Unggah Versi gets it too — shorter than the window, it looks as before. `AppFormDialog` scrolls a server refusal (*name already used*, *icon refused*) into view inside the box (`scrollIntoView({ block: "nearest" })`); the save stays off until the form is complete, so a refusal is the only error a Simpan can raise. Stories (*Pages/Apps/App form*, 1366 × 768): *Laptop · Tambah / Ubah — the form scrolls inside, the save in view*, *Laptop · Tambah — a refusal under the fold scrolls into view*; the kit's `isCentred` now also asserts the foot clears the window (*Each edit — a centred dialog* at 900 px).
