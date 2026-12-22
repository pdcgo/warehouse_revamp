# document_service — complex RPC flows

The upload is a **two-phase** flow across three RPCs; it warrants a diagram even though it has no
cross-service dependency, because the bytes travel a path the API server never sees.

## Two-phase, presigned-PUT upload

```mermaid
sequenceDiagram
    participant UI as Browser
    participant API as document_service
    participant S as Object storage
    UI->>API: RequestUpload(team_id, resource_type, content_type, size, filename)
    API->>API: authorize team, INSERT document (status=pending)<br/>key = incoming/teams/{team}/{uuid}.{ext}
    API-->>UI: signed PUT url + upload_token (HMAC of id:expiry) + headers
    UI->>S: PUT raw bytes to the signed url (echo headers) — bytes SKIP the API
    UI->>API: ConfirmUpload(upload_token)
    API->>API: verify HMAC token → document id (reject if expired/forged)
    API->>S: Stat(incoming key) — the bytes must exist
    API->>S: Move incoming/ → assets/
    opt image upload
        API->>S: Open asset, decode, scale to ≤256px, Put assets/…_thumb.jpg
        Note over API,S: best-effort — a failed thumbnail never fails the confirm
    end
    API->>API: status=active, set public_url + thumbnail_url for public types
    API-->>UI: Document (+ public_url + thumbnail_url for public resource types)
    Note over UI,API: later, on demand…
    UI->>API: GetDownloadUrl(team_id, document_id)
    API->>API: SELECT … WHERE id=? AND team_id=? AND status=active
    API-->>UI: public → stable url, private → fresh short-lived signed url
```

**Why these choices:**
- **Two phases (`pending` → `active`).** A metadata row is written before the bytes exist; it is
  only promoted once `ConfirmUpload` verifies the object is actually in storage. So a half-finished
  upload never leaves a row claiming a file that isn't there. Unconfirmed `incoming/` objects are
  reaped by a storage lifecycle TTL.
- **The `upload_token` is a server-signed HMAC** of `documentID:expiry`. It is how `ConfirmUpload`
  recovers *which* document to promote without trusting a client-supplied id, and it can't be forged
  without the server secret. Verified in constant time.
- **`GetDownloadUrl` is team-scoped** — the `team_id = ?` clause means another team's document reads
  as `NotFound` (`DocumentServiceError.document_not_found`), closing a cross-team read gap. Public resource types (e.g. profile pictures) get a
  stable URL; private ones get a fresh short-lived signed URL each call.
- **Image uploads get a thumbnail** generated on confirm — decoded, scaled so its longest side is
  ≤256px, re-encoded as JPEG, and stored beside the asset. `thumbnail_url` (public types) lets the
  UI load a light preview fast. Generation is best-effort: a non-decodable image just yields no
  thumbnail, never a failed upload.
- **Resource types split public from private.** `PROFILE_PICTURE` and `PRODUCT_IMAGE` are public —
  shown inline from a stable URL. `GENERAL`, `ORDER_RECEIPT`, `PAYMENT_PROOF`, `SETTLEMENT_STATEMENT`, `ORDER_EXPORT`
  and `TABLE_EXPORT` (`00010` — a screen's table as .xlsx, a supplier tab's:
  [each-supplier-tab-exports-its-own-table](../../technical/frontend/suppliers_decision.md#each-supplier-tab-exports-its-own-table),
  uploaded as the person exporting, like the order list's export) are private — a statement is the .xlsx the settlement importer uploads **as a client of this contract**,
  under the uploader's own token, before it reads it. The rest of this point is the receipt's case: an order's courier slip
  (image or PDF) names a buyer and where their parcel went, so it is opened through a signed URL by
  somebody who belongs to the team. `APP_FILE` (`00013`) is private too — Root's app files, see
  [AppFile](#appfile--the-app-files-door-not-an-rpc). `APP_ICON` (`00014`) is PUBLIC, like a profile picture — an
  app's icon, see [APP_ICON](#app_icon--an-apps-public-icon). Adding a type means four edits in step — the proto enum,
  `resourceTypeToText`/`FromText`, `isPublic`, and the `documents_resource_type_valid` CHECK.
- **One size ceiling, 15 MiB, for every resource type but an app's file and icon** ([an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once](../../business/shipment/context_decision.md#an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once),
  raised from 10 MiB on 2026-10-23). `docstore.DefaultMaxSizeBytes`, checked twice: `RequestUpload` on the size the
  client DECLARES (`InvalidArgument` before a byte is sent), and `ConfirmUpload` on the bytes that LANDED (`Stat`), so a
  file larger than it claimed is still refused. Both points ask one function, `maxSizeFor(type)`, and the refusal names
  the type's own cap (`DocumentServiceError.file_too_large` declared, `.uploaded_file_too_large` landed — each carrying
  the cap). The owner raised it for an order's file, and a payment proof, a product image, a profile picture
  and an order export got the same 15 MiB (a settlement statement stays at 10 MB, held by the importer's own `max_len`
  before it gets here). The exceptions are an app's: `app_file`, `docstore.AppFileMaxSizeBytes`, **50 MiB** (an extension's
  .zip, [root-publishes-apps-and-the-teams-download-them](../../business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them)),
  and `app_icon`, `docstore.AppIconMaxSizeBytes`, **1 MiB**.
  Nothing in the dev server or `tools/san` sets `MaxSizeBytes`, so the default is the ceiling everywhere else. The order
  form checks the same number first (`ReceiptUpload`'s `MAX_BYTES`); the other uploaders do not check it client-side.
- **Storage is behind a `Signer`/`ObjectStore` seam** (`docstore`). Dev/tests use a local
  filesystem backend with an unauthenticated `/local-storage` file endpoint (path-traversal
  guarded); a cloud backend implements the same two interfaces and changes nothing else.

Code: `backend/services/document_service/document_v1/{request_upload,confirm_upload,get_download_url}.go`,
`backend/services/document_service/docstore/`.

## ProfilePictureErase — the photos of an erased person

Called by user_service's `UserErase` ([erase-deletes-the-photo-file](../../business/user/context_decision.md#erase-deletes-the-photo-file)),
with the caller's own bearer, so the policy (Root and the Administrator) is checked against the person erasing.

```mermaid
sequenceDiagram
    participant U as user_service
    participant D as document_service
    participant S as object storage
    U->>D: ProfilePictureErase(user_id)
    D->>D: every PROFILE_PICTURE row this person uploaded — partial index on created_by_id
    loop each photo
        D->>S: delete the file, then its thumbnail — a missing one is not an error
    end
    D->>D: one transaction - delete their share rows, then the rows
    D-->>U: how many
```

- **Files first, rows last.** A file that fails to delete stops the call with its row still there, so the next erase
  finds it again. The other order would leave a file no row points to — the one state nothing can clean up.
- **Idempotent.** No rows is `erased = 0`, not an error; a file already gone is skipped. Two erases of one person at
  once both succeed — the local store retries a delete Windows refuses while another one is finishing
  ([lock order](../../../audits/services/document_service/concurrency/lock-order.md)).
- **Every photo, not the current one:** a photo the person replaced is as personal as the one they kept.

Code: `backend/services/document_service/document_v1/profile_picture_erase.go`.

## LabelURL — the one door to a label another team owns (not an RPC)

`document_v1.Service.LabelURL(ctx, ownerTeamID, documentID)` signs a short-lived link to an ORDER RECEIPT for two
in-process callers, each of which has checked the caller's right to it first and names the owner:

| caller | adapter | its check | owner it names |
| --- | --- | --- | --- |
| selling `OrderLabels` ([a-warehouse-prints-the-labels-of-orders-it-ships](../../technical/frontend/warehouse_order_list_decision.md#a-warehouse-prints-the-labels-of-orders-it-ships)) | `cmd/app_development/order_label_linker.go` | the order ships from the caller's warehouse | the order's selling team |
| inventory `RestockReceiptPhoto` ([the-restocks-warehouse-opens-its-label-photo](../../business/inventory/restock_decision.md#the-restocks-warehouse-opens-its-label-photo)) | `cmd/app_development/restock_photo_linker.go` | the restock is going to the caller's warehouse | the restock's selling team |

The restock form's label photo is uploaded through the same ReceiptUpload as an order's label, so it is an
`order_receipt` too — the door did not widen to admit it.
It reads only `documents` (`id`, `team_id` = owner, `resource_type = 'order_receipt'`, `status = 'active'`) and answers
NotFound for anything else — never a payment proof or a statement. No `document_shares` row is written; `GetDownloadUrl`'s
two doors are unchanged. Flow in [selling rpc.md](../selling_service/rpc.md#the-labels-a-warehouse-prints--orderlabels).

**Several labels at once** (2026-11-09) go through two more in-process methods for the same caller, OrderLabels, after the
same check: `LabelFiles(ctx, refs)` reads the BYTES of the asked labels — one `documents` query (`id IN …`, active
`order_receipt`), each row kept only when it is the named owner's, then one store read per file (capped at the upload
limit; a row whose file is gone comes back with no content, which selling reports as *the file can't be read*) — and
`StoreOrderLabels(ctx, team, filename, pdf)` writes the merged PDF straight to the asset prefix and an ACTIVE private
`order_labels` row of the warehouse (`00011`), then signs its link. `RequestUpload` refuses `ORDER_LABELS`
(`DocumentServiceError.order_labels_not_uploaded`): only the order service makes one. Code: `label_files.go`, `order_labels_store.go`.

## AppFile — the app files' door (not an RPC)

[root-publishes-apps-and-the-teams-download-them](../../business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them):
Root publishes apps and uploads their versions; the teams an app is shown to download them. A version's file is a
private `app_file` document (`DOCUMENT_RESOURCE_TYPE_APP_FILE = 10`, `00013`) of the ROOT TEAM, uploaded through the
ordinary two-phase upload, and read by other teams through three in-process methods the app service calls once it has
checked the caller may see the app — Go methods reached through the composition root, like `LabelURL`, never RPCs.

| | |
| --- | --- |
| who uploads | `RequestUpload(team_id = 1, APP_FILE)` by **Root** only: the handler refuses (`PermissionDenied`) anyone else — the root team's Administrator, who passes every request policy through the root-team bypass, Root acting in another team, and every team's own roles. Every other type is unchanged |
| the cap | **50 MiB** (`docstore.AppFileMaxSizeBytes`) at both `RequestUpload` and `ConfirmUpload`, through `maxSizeFor`; every other type keeps 15 MiB |
| `AppFile(ctx, documentID) (AppFileInfo{Filename, SizeBytes, MimeType}, error)` | what the file is, for the app service to check a version's file before it records it. Only an ACTIVE (confirmed) `app_file` of team 1 — **NotFound** for another type, another team, a pending upload, an id nothing holds |
| `AppFileURL(ctx, documentID, downloadName) (url, expiresAt, error)` | the same gate, then a signed GET link (`URLTTL`, 15 min) that carries `downloadName` as the file's name — the app service passes `<app name>-<version>.<ext>`; an empty name keeps the file's own |
| `AppFileDelete(ctx, documentIDs...) error` | only `app_file` rows of team 1 — any other id is skipped, never deleted; pending ones too. **Files first, then rows**, as `ProfilePictureErase`: every key the row may have (where it is now, its `incoming/` and `assets/` keys, a thumbnail) is deleted, then its share rows and the row in one transaction. A store failure stops the call with the row still there for a retry; a missing object is not an error; a second call is a no-op. No lock is held across a store call |
| not a share | a `document_shares` row is one team per call and never withdrawn, so it cannot say "every selling team, including ones made later" or take a tick back — the app service's rule decides, and this door signs |
| never swept | the generated-file sweep's literal type list leaves `app_file` out: a version's file is kept until Root deletes it (`TestSweepGeneratedFiles_NeverTakesAnAppFile`) |

```mermaid
sequenceDiagram
    participant UI as Root's browser
    participant DOC as document_service
    participant S as object storage
    participant APP as app_service (P1b)
    participant T as a team's browser
    UI->>DOC: RequestUpload(team 1, APP_FILE, size up to 50 MiB)
    DOC->>DOC: Root in team 1 only, else PermissionDenied
    DOC-->>UI: signed PUT url + upload token
    UI->>S: PUT the .zip — the bytes skip the API
    UI->>DOC: ConfirmUpload(token) — 50 MiB held on what landed
    UI->>APP: AppVersionCreate(app, version, document_id)
    APP->>DOC: AppFile(document_id) — an active app_file of team 1, else NotFound
    APP-->>UI: the version, its name, size and type copied from AppFile
    Note over T,APP: later, a member of a team type the app is shown to
    T->>APP: AppVersionDownloadUrl(team, version)
    APP->>APP: the team type is ticked, or Root
    APP->>DOC: AppFileURL(document_id, app name-version.zip)
    DOC-->>APP: a 15-minute signed link that downloads under that name
    APP-->>T: the link — the bytes come straight from storage
```

Deleting a version or an app (P1b) calls `AppFileDelete` before its own rows, holding no lock across it. Code:
`backend/services/document_service/document_v1/app_file.go`, `service.go` (`maxSizeFor`, `requireAppFileUploader`).

## APP_ICON — an app's public icon

[apps-get-a-detail-page-an-icon-and-a-markdown-guide](../../business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide):
an app may carry an icon. It is an `app_icon` document (`DOCUMENT_RESOURCE_TYPE_APP_ICON = 11`, `00014`) of the ROOT
TEAM — PUBLIC like a `PROFILE_PICTURE`: `ConfirmUpload` stamps its stable `public_url` from `signer.PublicURL`, and the
app service copies it onto the app. It reuses the app files' gate and seams rather than a second mechanism.

| | |
| --- | --- |
| who uploads | the same gate as `APP_FILE` (`requireAppFileUploader`): `RequestUpload(team_id = 1, APP_ICON)` by **Root** only — the root team's Administrator, Root acting in another team and every team's own roles are refused (`PermissionDenied`), nothing written |
| the types | a PNG, JPEG or WebP (`requireContentType`): the type the browser DECLARES at `RequestUpload` (`image/png`, `image/jpeg`, `image/webp`, any case, parameters ignored), and the bytes that LANDED at `ConfirmUpload` — its first 512 bytes sniffed with `http.DetectContentType` — else `InvalidArgument` (`DocumentServiceError.app_icon_wrong_type`), the row left pending. Every other type takes any content type |
| the cap | **1 MiB** (`docstore.AppIconMaxSizeBytes`) at both points, through `maxSizeFor` |
| `AppIcon(ctx, documentID) (AppIconInfo{PublicURL, MimeType, SizeBytes}, error)` | what the icon is, for the app service to check it before it sets it: an ACTIVE document of team 1 of type `app_icon`. A typed answer otherwise — `NotFound` wrapping `ErrAppIconNotFound` (`DocumentServiceError.app_icon_not_found`; a pending upload, another team's, an id nothing holds) or `InvalidArgument` wrapping `ErrNotAnAppIcon` (`.not_an_app_icon`; a confirmed document of another type — an app's version file); the app service answers either INVALID_ARGUMENT |
| `AppIconDelete(ctx, documentIDs...) error` | `AppFileDelete` GENERALISED, not copied — both call `deleteRootTeamFiles(type, ids)`: only rows of THAT type in team 1 (an icon delete never takes an app file, nor the reverse), every stored key and a thumbnail, files first, then share rows and the row; idempotent; no lock across a store call |
| never swept | the sweep's literal type list leaves `app_icon` out (`TestSweepGeneratedFiles_NeverTakesAnAppIcon`) |

```mermaid
sequenceDiagram
    participant UI as Root's browser
    participant DOC as document_service
    participant S as object storage
    participant APP as app_service
    UI->>DOC: RequestUpload(team 1, APP_ICON, image/png, up to 1 MiB)
    DOC->>DOC: Root in team 1 only, a PNG, JPEG or WebP, else refused
    DOC-->>UI: signed PUT url + upload token
    UI->>S: PUT the image
    UI->>DOC: ConfirmUpload(token) — 1 MiB and the image type held on what landed
    DOC-->>UI: the document with its public_url
    UI->>APP: AppCreate or AppUpdate(icon_document_id)
    APP->>DOC: AppIcon(document_id) — an active app_icon of team 1, else NotFound or InvalidArgument
    APP-->>UI: the app, icon_url copied
    Note over APP,DOC: a replaced or removed icon, after the app row commits — a deleted app's, before its rows
    APP->>DOC: AppIconDelete(old document_id)
```

Code: `backend/services/document_service/document_v1/app_icon.go`, `service.go` (`maxSizeFor`, `requireContentType`).

## The generated-file sweep — a download is kept seven days (not an RPC)

[generated-files-are-kept-seven-days](../../technical/architecture/context_decision.md#generated-files-are-kept-seven-days):
a file the system MADE for a download — `order_labels` (the merged label PDF), `table_export`, `order_export` — is
deleted, object and row, once it is more than **7 days** old. An uploaded file (every other type, an `app_file` included —
kept until Root deletes it) and a generated file
somebody shared are never swept. Built 2026-11-11: `document_v1.Service.SweepGeneratedFiles(ctx, input)` in
`generated_file_sweep.go` — a Go method, no browser can call it. Two callers:

| caller | when |
| --- | --- |
| the server's ticker, `SweepGeneratedFilesEvery` (started by `cmd/app_development/app.go`) | a minute after the server starts, then every `GENERATED_FILE_SWEEP_EVERY` (default `24h`, `0` = off). Nothing else schedules a job in this system, so the ticker lives in the process that runs document_service |
| [`san document sweep-generated`](../../tools/san.md#document-sweep-generated) | by hand, `--dry-run` / `--limit` |

```mermaid
sequenceDiagram
  participant T as the daily ticker or san
  participant DOC as SweepGeneratedFiles
  participant DB as Postgres — documents
  participant ST as the document store
  T->>DOC: now, limit (default 1000), dry-run
  loop one transaction per 100 files, oldest first, until the limit or none left
    DOC->>DB: pg_try_advisory_xact_lock(document_service, generated-file-sweep)
    Note over DOC,DB: taken — another instance sweeps, so this run stops with ErrSweepRunning
    DOC->>DB: SELECT id … generated type, created_at older than now − 7 days, no share — FOR UPDATE SKIP LOCKED
    DOC->>DB: DELETE … WHERE id IN picked AND still no share RETURNING keys and sizes
    DOC->>ST: delete each object and thumbnail — a missing key is not an error
    DOC->>DB: COMMIT — a store error rolls the rows back, so the next run finds them again
  end
  DOC-->>T: swept, bytes, cutoff, more (the limit was hit with older files left)
```

| | |
| --- | --- |
| predicate | `resource_type IN ('order_labels', 'table_export', 'order_export')` written as LITERALS — the partial index `documents_generated_created_idx (created_at, id)` (`00012`) carries the same list, and the planner matches a partial index only against constants — `AND created_at < now − 7 days AND NOT EXISTS (a share)` |
| bounded | at most `limit` files a run (default 1000), 100 per transaction; `More` says older ones are left |
| idempotent | a second run finds nothing; an object already gone still lets its row go |
| a download racing it | `GetDownloadUrl` takes no lock: it reads the row first and signs a link to a file about to go, or reads NotFound — what an expired download answers anyway. `TestRace_SweepGeneratedFiles_ADownloadRacingTheSweep` |
| a share racing it | a share in flight holds the row (its FK check), so the pick SKIPS it and the file stays; a share after the pick waits on the sweep's row lock and is refused once the row is gone (an FK violation, which `ShareDocument` answers **NotFound** — what a document already gone answers, never Internal; 2026-11-20, backlog #102). Never a share left on a deleted file. `TestInterleave_SweepGeneratedFiles_*`, `TestRace_SweepGeneratedFiles_AShareRacingTheSweep` (every loser NotFound), `TestShareDocument_LosingTheRaceToTheSweepAnswersNotFound` (the sweep run between the share's read and write) |
| speed | [performance audit](../../../audits/services/document_service/performances/SweepGeneratedFiles.md) — the index took a 2 000-file run from 1.03 s to 0.14 s at 316 000 documents |
