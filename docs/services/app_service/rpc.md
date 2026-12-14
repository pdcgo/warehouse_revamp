# app_service — RPC flows

app_service owns the **apps Root publishes and the teams download**
([root-publishes-apps-and-the-teams-download-them](../../business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them)):
an app's name, description and ticks (Root · Selling · Warehouse), its versions, and who may see them. The FILES are
document_service's — private `app_file`s of the root team — reached in-process through its app-file door
([AppFile — the app files' door](../document_service/rpc.md#appfile--the-app-files-door-not-an-rpc)), never an RPC a browser can call.
Each app also carries an optional **icon** — a PUBLIC `app_icon` of the root team, its URL copied onto the row — and a
**Cara pakai** guide in Markdown, read only by its detail page's `AppGet`
([apps-get-a-detail-page-an-icon-and-a-markdown-guide](../../business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide)).
An app is one of **two kinds** ([the-mcp-is-a-built-in-app](../../business/apps/context_decision.md#the-mcp-is-a-built-in-app)):
Root's uploaded **download** app, or a **built-in connector** a migration makes under a fixed `key` — the first is
`mcp`, *Agen AI (MCP)* (app_service `00003`) — with no file and no versions, shown to its ticked team types although it
has none, first in every list, and never deleted. Both reach the screen as `App.kind` and `App.key`; a screen finds the
connector by its key.

| RPC | access | what |
| --- | --- | --- |
| `AppList` | scoped `team_id`, the 8 team roles, `NO_SIDE_EFFECTS`; a monitor is refused | the apps the scoped team sees — the built-in connectors first, then newest version first (an app with no version — Root's — first of those); each row carries its kind, key, icon URL and its newest version, read with it — never the guide (`usage` is `""`) |
| `AppGet` | as `AppList` | ONE app for its detail page — the list's row plus its Cara pakai (`usage`); NOT_FOUND when the app is not shown to the caller (the list's own rule, the same SQL fragment) |
| `AppVersionList` | as `AppList` | an app's history, newest first; NOT_FOUND when the app is not shown to the caller |
| `AppVersionDownloadUrl` | as `AppList` | a short-lived signed link to a version's file, named `<app name>-<version>.<ext>`; NOT_FOUND when not shown |
| `AppCreate` | unscoped `roles: [ROLE_ROOT]`; the handler refuses anyone but Root | an app, no version yet, with an optional icon and Cara pakai; ALREADY_EXISTS on a taken name (any case) or another app's icon; INVALID_ARGUMENT when the icon is not a confirmed `app_icon` |
| `AppUpdate` | as `AppCreate` | name, description, ticks and Cara pakai replaced WHOLE; the icon kept, replaced or removed ([three ways](#the-icon--three-ways)); a tick taken off holds from the next read — a built-in connector included (its kind and key never change) |
| `AppDelete` | as `AppCreate` | the app, every version, every file, its icon; FAILED_PRECONDITION for a built-in connector, before anything is touched |
| `AppVersionCreate` | as `AppCreate` | a version from a confirmed app file; ALREADY_EXISTS on a taken version text (any case) or a file already a version; FAILED_PRECONDITION on a built-in connector (its upload deleted, as any refusal's) |
| `AppVersionDelete` | as `AppCreate` | one version and its file — the newest included; the one before becomes the newest; FAILED_PRECONDITION for a version row of a built-in connector (none is ever made — a hand insert), before its file is touched |

## Who sees what — the scoped team's TYPE, never the role

The reads filter by the scoped team's type (`teams.type`, read by the composition root's `teamKinds` — the same cached
reader the interceptor's monitoring uses), so Root acting inside a selling team sees exactly what that team sees.

| caller | AppList | an app not shown — AppGet, its history or link |
| --- | --- | --- |
| Root in the root team (`ROLE_ROOT`, scope 1) | **every** app, a draft with no version included | — (shown) |
| the root team's Administrator (scope 1) | apps ticked **Root** with ≥ 1 version, and the connectors ticked **Root** | NOT_FOUND |
| selling owner · admin · CS | apps ticked **Selling** with ≥ 1 version, and the connectors ticked **Selling** | NOT_FOUND |
| warehouse owner · admin · staff | apps ticked **Warehouse** with ≥ 1 version, and the connectors ticked **Warehouse** | NOT_FOUND |
| Root / the Administrator acting inside a selling or warehouse team | that team's view | NOT_FOUND |
| Root / the Administrator acting inside an admin team | nothing | NOT_FOUND |
| the admin team in its own team | PERMISSION_DENIED (the policy) | PERMISSION_DENIED |
| the admin team monitoring a selling or warehouse team | PERMISSION_DENIED (the handler, `san_auth.IsMonitor`) | PERMISSION_DENIED |
| a non-member | PERMISSION_DENIED (the policy) | PERMISSION_DENIED |

**Who manages:** the writes are unscoped `roles: [ROLE_ROOT]`. The interceptor's root-team bypass (step 8) lets the root
team's Administrator through every policy, so each write handler refuses `san_auth.GetCallerRole(ctx) != ROLE_ROOT`
with PERMISSION_DENIED (the decision's *who manages* row). The pinning test is
[`app_access_matrix_test.go`](../../../backend/cmd/app_development/app_access_matrix_test.go): 12 callers × 9 RPCs through
the real interceptor.

## The detail page — `AppGet`

`AppGet` answers exactly whoever sees the app in `AppList`, from the SAME code: `viewOf` (the scoped team's type, a
monitor refused) and `view.apps` — the one SQL fragment the list's count and page read — narrow a single query for the
app joined to its newest version. A hidden app is NOT_FOUND, never PERMISSION_DENIED, so its existence does not leak.
It is the one read that fills `usage`; the list selects every column but it.

```mermaid
sequenceDiagram
    autonumber
    participant M as a member - the detail page
    participant G as AppGet
    participant T as teamKinds - teams.type, cached
    participant DB as apps, app_versions

    M->>G: team_id, app_id
    G->>T: the scoped team's type - a monitor is refused
    alt the type sees no app - an admin or unknown team
        G-->>M: NOT_FOUND
    else a view
        G->>DB: one query - the app, its newest version - WHERE id AND the view's fragment, as AppList
        alt no row - another type's app, a draft for anyone but Root in team 1, an unknown id
            G-->>M: NOT_FOUND
        else shown
            G-->>M: the app - icon_url, newest version, count, usage
        end
    end
```

## The icon — three ways

The icon is a PUBLIC `app_icon` of the root team (PNG / JPEG / WebP, ≤ 1 MiB, uploaded only by Root —
[APP_ICON](../document_service/rpc.md#app_icon--an-apps-public-icon)). `AppCreate` / `AppUpdate` name it; its public URL
is COPIED onto the row (`icon_url`, as a profile keeps its `avatar_url`), so the list never asks document_service per
row.

| `AppUpdate` sends | the icon |
| --- | --- |
| neither `icon_document_id` nor `remove_icon` | kept |
| `icon_document_id` | replaced — a confirmed `app_icon`, else INVALID_ARGUMENT and nothing written; the app's own icon again is a keep; another app's is ALREADY_EXISTS |
| `remove_icon: true` | taken off |
| both | INVALID_ARGUMENT, nothing written |

```mermaid
sequenceDiagram
    autonumber
    participant R as Root - Ubah aplikasi
    participant U as AppUpdate
    participant F as document_service's icon door - in-process
    participant DB as apps

    R->>U: app_id, name, description, ticks, usage, icon_document_id or remove_icon
    opt a new icon
        U->>F: AppIcon(document_id) - a confirmed app_icon of team 1, else INVALID_ARGUMENT, nothing written
    end
    U->>DB: one transaction - the app row FOR UPDATE, read the OLD icon, write the row
    U-->>U: the row has committed - it names the new icon or none
    opt the old icon is no longer named
        U->>F: AppIconDelete(old) - a failure is logged, never fails the write
    end
    U-->>R: the app
```

The OLD file goes AFTER the commit, unlike a version delete's files-first order: the app row stays and already names the
new icon (or none), so a failed delete leaves only an unreferenced file — never a row naming a deleted one. The row lock
runs two replacements of one app one after the other, so each reads the icon the other left: one icon stays, the other
two files go (`TestRace_AppUpdate_TwoIconReplacements`). One icon, one app (`apps_icon_document_key`): deleting one app's
icon never takes another's. A refused create or update leaves its uploaded icon in storage (the screen may send it
again).

**Cara pakai** (`usage`): Markdown, ≤ 5000 (the contract and `apps_usage_len`), stored as typed — only blanks is `""`.
`AppGet` alone returns it; `AppList` and the writes' answers leave it `""`.

## Publishing a version — upload, confirm, `AppVersionCreate`, download

The browser uploads straight to storage, as every document does; the domain never signs an upload.

```mermaid
sequenceDiagram
    autonumber
    participant R as Root - the Aplikasi screen, team 1
    participant D as DocumentService
    participant S as object storage
    participant A as AppVersionCreate
    participant F as document_service's app-file door - in-process
    participant DB as apps, app_versions

    R->>D: RequestUpload(team 1, APP_FILE, size up to 50 MiB) - Root in team 1 only
    D-->>R: a signed PUT and an upload token
    R->>S: PUT the zip
    R->>D: ConfirmUpload(token) - the row becomes active
    R->>A: AppVersionCreate(app_id, version, note, document_id)
    A->>F: AppFile(document_id) - a confirmed app_file of team 1, else INVALID_ARGUMENT
    A->>DB: one transaction - the app row FOR UPDATE, insert the version, recompute the newest and the count
    alt refused - the app gone, the version text taken, the file already a version
        A->>F: AppFileDelete(document_id) after the transaction - unless a version holds the file
        A-->>R: NOT_FOUND or ALREADY_EXISTS
    else recorded
        A-->>R: the version, its file's name and size copied
    end
```

```mermaid
sequenceDiagram
    autonumber
    participant M as a member - selling, warehouse or root team
    participant L as AppVersionDownloadUrl
    participant T as teamKinds - teams.type, cached
    participant DB as apps, app_versions
    participant F as document_service's app-file door - in-process
    participant S as object storage

    M->>L: team_id, version_id
    L->>T: the scoped team's type
    L->>DB: the version, then its app
    alt the app is not ticked for the type, or has no version - and the caller is not Root in team 1
        L-->>M: NOT_FOUND
    else shown
        L->>F: AppFileURL(document_id, app name - version . ext)
        F-->>L: a link signed for 15 minutes
        L-->>M: url, expires_at
        M->>S: GET - the bytes never pass through the server
    end
```

| | |
| --- | --- |
| the file check | `AppFile` answers NotFound for anything but an ACTIVE `app_file` of the root team — a pending upload, a receipt, another team's file — and the create answers INVALID_ARGUMENT. Its filename, size and type are copied onto the version row |
| the newest | `apps.latest_version_id / latest_version_at` and `version_count` are recomputed from `app_versions` (the first row of the history: `created_at DESC, id DESC`, and `count(*)`) inside the version write's transaction, under the app row lock — so a create beside a delete of the newest always leaves the true newest |
| a refused create | deletes its uploaded file after the transaction, so no 50 MB file is left that no version holds — **unless a version holds it**: naming a file that is already a version (a double submit) is ALREADY_EXISTS and the file stays with the version that holds it |
| the download name | `<app name>-<version>.<ext>`, the extension from the stored filename (`.tar.gz`-style kept whole; one longer than 16 characters dropped). Each of `/ \ : * ? " < > \|` and every control character becomes `-`, and spaces and dots come off the ends of the base name: `Tools: A/B` + `v2` + `x.zip` → `Tools- A-B-v2.zip` |
| a link already handed out | lives out its 15 minutes after a tick is taken off or the version deleted (the decision's *a change of ticks* row) |

## Deleting — files first, then rows

No row lock is held across a store call. The files go first: a file that fails to delete stops the call with its row
still in place, so a retry finds it again (`AppFileDelete` is idempotent).

```mermaid
sequenceDiagram
    autonumber
    participant R as Root
    participant H as AppVersionDelete or AppDelete
    participant F as document_service's app-file door - in-process
    participant DB as apps, app_versions

    R->>H: AppVersionDelete(version_id)
    H->>DB: read the version - NOT_FOUND when none - and its app's kind - a connector's is FAILED_PRECONDITION
    H->>F: AppFileDelete(its file) - files, then their rows
    H->>DB: one transaction - the app row FOR UPDATE, delete the version, recompute the newest and the count
    H-->>R: done - the one before it is the newest

    R->>H: AppDelete(app_id)
    H->>DB: the app - NOT_FOUND when none, FAILED_PRECONDITION for a built-in connector - every version's file and its icon
    H->>F: AppFileDelete(those files), AppIconDelete(the icon)
    H->>DB: one transaction - the app row FOR UPDATE, re-read the files and the icon, delete the app - its versions go by CASCADE
    H->>F: AppFileDelete and AppIconDelete(the LATE ones - a version created or an icon set between the first read and the lock)
    H-->>R: done
```

A version create racing an app delete either lands before the delete's lock — its file is then LATE and deleted after
the commit — or waits on the lock, finds the app gone (NOT_FOUND) and deletes its own upload. Either way no version row
and no live file is left ([lock-order](../../../audits/services/app_service/concurrency/lock-order.md)).

**A built-in connector is never deleted and takes no version**
([the-mcp-is-a-built-in-app](../../business/apps/context_decision.md#the-mcp-is-a-built-in-app)): `AppDelete` and
`AppVersionDelete` answer FAILED_PRECONDITION before any file or row is touched; `AppVersionCreate` answers it under the
app row lock and deletes the refused upload, as every refused create does. Its kind is written once by the migration and
never changed, so the delete checks need no lock; the database holds it too — `apps_connector_bare` refuses a connector
with a newest version or a count.

No events: nothing consumes an app change, and the version row is its own trail (uploader and time).
