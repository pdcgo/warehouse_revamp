# app_service — lock order

The service-wide matrix the `audit-sql` skill writes unconditionally. Not a finding — the reference the next
write handler is checked against.

**Verdict: safe.** Every VERSION write takes ONE row lock — the app row, `SELECT … FOR UPDATE` — and holds no lock across
a store call: the file check runs before the transaction, file deletes before or after it. The app writes take no
explicit lock (one row each, the unique name index serialises two creates).

| Handler | What it writes | Notes |
| --- | --- | --- |
| `AppCreate` | one `apps` row, in its own transaction | two creates of one name in any case: the `lower(name)` unique index lets one in, the rest ALREADY_EXISTS |
| `AppUpdate` | one `apps` row by id (name, description, ticks, `updated_at`) | its row lock is the UPDATE's own; a taken name is ALREADY_EXISTS. ⚠ not raced in this pass (one row, whole-row replace — the later of two wins, as a form save does) |
| `AppVersionCreate` | `AppFile` (document_service, no lock, before) → one transaction: `apps` row `FOR UPDATE` → `app_versions` insert → `apps` newest + count recomputed → after it, a refused create's file (`AppFileDelete`) unless a version holds it | lock order: the app row, then `app_versions` keys (the `(app_id, lower(version))` and `document_id` unique indexes) |
| `AppVersionDelete` | the version read (no lock) → its file (`AppFileDelete`, outside any transaction) → one transaction: `apps` row `FOR UPDATE` → `app_versions` delete → `apps` newest + count recomputed | lock order: the app row, then the version row; the FK's `SET NULL` touches only the app row already held |
| `AppDelete` | the versions' files read and deleted (no lock, outside any transaction) → one transaction: `apps` row `FOR UPDATE` → the files re-read → `apps` delete (versions by CASCADE) → after it, the LATE files deleted | lock order: the app row, then its version rows (CASCADE); the same first lock as every version write, so no cycle |

Evidence: [`app_race_test.go`](../../../../backend/services/app_service/app_v1/app_race_test.go) (`raceaudit`).

| proved | how |
| --- | --- |
| two uploads of one version text: one wins, the loser is ALREADY_EXISTS and its file is deleted | `TestRace_AppVersionCreate_OneVersionText`: 5 rounds × 8 simultaneous creates of `1.0.0`, each its own file → one version, 7 ALREADY_EXISTS, exactly the winner's file live, newest and count true |
| a create beside a delete of the newest leaves the TRUE newest | `TestRace_AppVersionCreate_VsDeleteNewest`: 10 rounds of `3.0` created while `2.0` (the newest) is deleted → kept newest = the history's first row = `3.0`, count = rows |
| the app row serialises them | `TestInterleave_AppVersionCreate_DeleteNewestWaits`: A has inserted `3.0` uncommitted → B's delete BLOCKS on the app row, then recomputes from A's commit |
| an app delete beside a version create leaves no version row and no live file | `TestRace_AppDelete_VsAppVersionCreate`: 10 rounds; `TestInterleave_AppDelete_VsAppVersionCreate` both orders — create first: B's delete blocks, then finds the file LATE and deletes it after commit; delete first: B's create blocks, finds the app gone (NOT_FOUND) and deletes its own upload |
| two creates of `Foo` / `foo` / … make one app | `TestRace_AppCreate_OneNameAnyCase`: 5 rounds × 8 spellings → one row, 7 ALREADY_EXISTS |

Mutation-checked: without the `FOR UPDATE` the newest-race, the delete-race and the delete interleave fail; without the
late-file delete or the refused create's file delete, the delete race / interleave and the version-text race fail.

**Residual, not a finding:** a refused create deletes its upload when no version holds it at that moment. A second,
simultaneous create naming the SAME new file under another version text (two different submits of one upload) could
still be in flight; the store would then lose a file a version is about to hold. One upload is one submit in the
screen's flow, so this is noted, not built against.

| History | |
| --- | --- |
| 2026-12-02 | first matrix — app_service built (#241b): `AppVersionCreate`, `AppVersionDelete`, `AppDelete`, `AppCreate` raced: safe |
