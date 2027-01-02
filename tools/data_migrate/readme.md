# data_migrate — moving the old system's DATA into warehouse_revamp

> **Not a schema migration.** This tool does not create or alter tables. Database schema migrations are each
> service's goose files in `backend/services/<service>/db_migrations/`, run with `go run ./tools/san migrate up`
> (CLAUDE.md §3). `data_migrate` copies **rows**: it reads the OLD system's database (warehouse_infra) and creates the
> same people, teams and memberships in warehouse_revamp **through the services' RPCs**, so every rule a screen
> obeys (validation, uniqueness, who may grant what) applies to migrated data too.

| | `tools/san migrate …` | `tools/data_migrate migrate …` |
| --- | --- | --- |
| moves | the schema: tables, columns, indexes | the data: users, teams, team roles, products, shops, shop access, racks, warehouse products, the stock on the racks, the unpaid debts between teams |
| reads | the `.sql` files in `db_migrations/` | the old system's Postgres (warehouse_infra) |
| writes | the new database, directly | the new system, through its RPCs (UserService, TeamService, CategoryService, DocumentService, ProductService, ShopService, RackService, RestockRequestService), as root — except `warehouse-products`, which writes `warehouse_products` in the new database (`revamp_database`) through inventory_service's `WarehouseProductMutation`: no RPC makes that link — and `liabilities`, which posts to Team Balance's ledger in the new database through liability_service's own `PostEntry`: no RPC may post a debt |
| run | on every deploy and every dev setup | once per data move, and again to catch up on what changed since |

## Commands

`tools/data_migrate` is **its own Go module** (`go.mod` here; owner, 2026-12-30): the repository root's `./...` —
build, vet, test, CI — never enters it, and `go run ./tools/data_migrate` from the root no longer works. Its `main`
is `cmd/data_migrate` (owner, 2026-12-31). Run it from THIS folder: `config.NewConfig` reads
`../../configs/data_migrate.yaml`, relative to the working directory, which from here is the repository's `configs/`.

```
cd tools/data_migrate
go build ./cmd/data_migrate                       # → data_migrate.exe here (gitignored); or `go run ./cmd/data_migrate <command>`
./data_migrate.exe migrate all          # users, teams, team-roles, products, shops, shop-users, racks, warehouse-products, product-placements, then liabilities; a failing step stops the rest
./data_migrate.exe migrate users        # old public.users → UserService.CreateUser
./data_migrate.exe migrate teams        # old public.teams → TeamService.TeamCreate
./data_migrate.exe migrate team-roles   # old roles per team → UserService.TeamUserUpdate
./data_migrate.exe migrate products     # old public.products → CategoryService, DocumentService (images), ProductService
./data_migrate.exe migrate shops        # old public.marketplaces → ShopService.ShopCreate
./data_migrate.exe migrate shop-users   # old public.user_marketplaces → ShopService.ShopUserAdd
./data_migrate.exe migrate racks        # old public.racks → RackService.RackCreate
./data_migrate.exe migrate warehouse-products   # old public.warehouse_products → warehouse_products in the new database
./data_migrate.exe migrate product-placements   # old rack stock (public.invertory_histories) → created batches, received onto the racks
./data_migrate.exe migrate liabilities          # old unpaid invoices (public.invoices) → Team Balance system adjustments, kept in step
./data_migrate.exe track list [--schema public]   # what is tracked, rows acknowledged, last ack
./data_migrate.exe track reset <table>            # start one table over: the next run sends every row as new
```

Every `migrate` command logs in once as root (`root_credential`) before it starts.

## Each run carries on from the last one

The old database is read with [`san_table_mirroring`](../../backend/pkgs/san_table_mirroring/README.md): a run is sent
only the rows that are new or changed since the last acknowledged run, and a row is acknowledged once it is handled.
So a run can be repeated safely, and a row that could not be handled yet (its team not migrated, a username set aside)
is simply sent again next time.

⚠ **It writes to the old database.** The tracking state lives there, in the schema `public_track` (one track table per
tracked table, and a view plus track table for `team-roles`' query). The old system's own tables are only read.

## What each step does

**users** — one new account per old user.
- Username: lowercased, and every character the new rule refuses dropped (`Heri.S` → `heris`; `_` is kept).
- Before anything is created, every old username is worked out at once. Accounts whose new usernames collide
  (`heri.s`, `heris`, `Heri.S` → `heris`) are **all** set aside, as is a new username outside 3–100 characters: they
  are not created, a warning names who collides with whom, and they are retried after a rename in the old system.
- `adminsuper` is skipped. An email or phone another account already holds is logged and skipped.
- Tracks only the columns it copies (`id, username, name, email, phone_number`, as the query `migrate_users`), so a
  login in the old system (`last_created`) is not a change. An earlier version tracked the whole `users` table; its
  `public_track.users_track` is no longer read.
- A username the new system already holds:
  - an old user edited after it was migrated → acked as migrated; the edit is not copied;
  - an old user new to this tracking whose account an earlier run made (same name) → acked as migrated;
  - another person's account under that username → not created, a warning, retried next run.
- A user deleted in the old system keeps its new account.
- Every created account is logged with `username` and `old_username`, so a changed login can be told to its owner.

**teams** — one new team per old team.
- Type `admin`, `warehouse`, `selling` map to the same new type; the old `root` team and teams marked `deleted` are
  skipped (the new system has its own root team). Any other type stops the run.
- The first Owner of every migrated team is the **root account** doing the migration (the new system requires one);
  the real owners come in with `team-roles`, and root stays a member until someone removes it.
- A team code the new system already holds counts as migrated.

**team-roles** — each old (user, role, team) becomes the user's role in the new team:

| old key | selling | warehouse | admin team |
| --- | --- | --- | --- |
| `owner` | Owner | Owner | Owner |
| `admin` | Admin | Admin | Administrator |
| `cs` | Customer Service | — | — |
| `packer` | — | Staff | — |

- `root` and `system` are never migrated (Root is granted only through `tools/san`).
- One role per person per team: when the old system gave several, the highest is kept (owner > admin > cs / packer).
- Left for the next run, with a warning: a team not migrated yet, a user not migrated yet or set aside, a key with no
  role in that team type.

**products** — one new product per live old product (not `deleted`, with at least one variation; a product with
several variations is still ONE product).
- Team: the new team with the old team's **name**. Not there yet, or a name two new teams share → waits.
- Code: the old `ref_id` as it is, sent as the team's part; the new system puts the team's code in front, so
  `S1-HERI-P-X-3C` is stored `S1-S1-HERI-P-X-3C` (owner B, 2026-12-26). An old product edited after its migration is
  found by that code and not copied again (the edit is not copied).
- Category: the categories the old product is filed under, by level, found in the new tree by name (any case) or
  made there; the product goes under the last. When they are not a path — no category, two at one level, not starting
  at a top-level category (the old product_service files a product under the one category picked), or a level
  missing — the product goes under `Lain > Lain` (owner, 2026-12-26), with a warning.
- Markup: the same price to another team. The old system charged cost × 100 / (100 − markup), the new one charges
  cost + cost × bps / 10000, so an old 20 is 2500 bps (25%). An old markup of 91 or more (over 1000%) → waits.
- A name over 200 or a description over 1000 characters is cut, with a warning.
- Images (owner, 2026-12-26: fetch and re-upload): each id in `products.image` is fetched from the old system
  (`old_asset.url?id=<id>`) and uploaded through document_service as a product image of the team; the first 5 that
  copy become the gallery, the first the cover. A 5xx, or no answer, is retried 3 times after 1s, 2s and 4s. Still a
  5xx — or a 4xx, or an image over 15 MiB — the image is skipped with a warning; still no answer at all stops the run. Uploads happen only once nothing else can leave
  the row waiting.
- A product already in the new system (same composed code in the team) counts as migrated. If it has no image yet
  and the old one has images, they are copied onto it (`ProductUpdate`) — so products made before images were copied
  get theirs after `track reset public.migrate_products` and a run.
- A product deleted in the old system keeps its new product.

**shops** — one open shop per live old shop (`marketplaces`, not `deleted`).
- Team: the new team with the old team's **name**, as for products. Not there yet → waits.
- Code: the old `mp_username`. The old system let a team hold one username on several marketplaces; the new code is
  unique per team, so those shops get `<username>-<type>` (`herishop-shopee`, `herishop-tokopedia`). Cut to 32
  characters.
- Marketplace: shopee, tokopedia, lazada, tiktok → the same; mengantar and custom → Other, the old type kept as the
  description. Any other type → waits.
- Name: `mp_name` (cut to 128), the code when empty. Link: `uri`, `https://` put in front when written without; one
  that is still not an http(s) address is left out, with a warning.
- A code the team already holds counts as migrated. A shop edited or deleted in the old system after its migration
  is not copied again; the new shop stays open.

**shop-users** — each person's access to a live old shop (`user_marketplaces`) becomes a grant on the new shop.
- The shop: in the team of the old team's name, by the code `migrate shops` gave it (worked out the same way, so a
  username on two marketplaces finds each shop by its type). Not made yet → waits.
- The person: by their new username, as in team-roles. Not migrated yet, set aside, or not a member of the shop's team
  yet → waits; run `users`, `team-roles` and `shops` first.
- Granting is idempotent. The first person granted on a shop becomes its primary CS (the new system's own rule; the old
  system had no primary).
- Access taken away (or the shop deleted) in the old system after its migration: the new grant is kept.

**racks** — one rack per live old rack (`racks`, not `deleted`), in the new warehouse.
- Warehouse: the new team with the old warehouse's **team code** (an old warehouse is its team, same id). Not by name:
  renaming an old warehouse renamed only the warehouse, not the team `migrate teams` carried over. Not migrated yet,
  or the code held by a team that is no warehouse → waits.
- Code: the old name trimmed and lowercase, as inventory_service saves codes; name: the old name. A name over 32
  characters gets its code cut to 32 (the name is kept), unless another rack of the warehouse with a different name
  cuts to the same code — then both wait. No name → waits.
- A code the warehouse already holds counts as migrated: several old racks of one name (any case) become one rack.
- The old `system` rack is copied like any other (the query keeps it).
- A rack renamed or deleted in the old system after its migration is not copied again; the new rack stays.

**warehouse-products** — each old (warehouse, product) link (`warehouse_products`) whose product `migrate products`
copies (not `deleted`, with a variation) becomes the new warehouse's link to the new product: the warehouse handles it.
- Written straight into the new database's `warehouse_products` (`revamp_database`), through
  `inventory_mutations.WarehouseProductMutation.Link`: the owner team is the new product's team; a link already there
  is kept (and one under another owner is logged), so a run can be repeated.
- Warehouse: the new team with the old warehouse's **team code**, as for racks. Not migrated yet, or the code held by
  a team that is no warehouse → waits.
- Product: found in the new database by the code `migrate products` gave it — the new team with the old product
  team's **name**, its code in front of the old `ref_id`. The team not there yet or its name shared by two new teams,
  no code, or the product not migrated yet → waits; run `teams` and `products` first.
- The old `stock` column is not read, so stock moving in the old system sends nothing again.
- A link removed in the old system after its migration: the new link is kept.

**product-placements** — the stock on the old racks comes in as **created batches** (*Buat Batch*, the way the
new system takes opening stock), once, at the cutover.
- What is on a rack: the old `invertory_histories` pieces with no `tx_id`, their count negated, summed per rack, stock
  team and product — and valued at `price + ext_price` a piece, as the old system values its ready stock.
- Per (team, warehouse) **one created batch**, a line per product: its units on every rack together, at the old
  **average** price (old value ÷ units — owner A, 2026-12-30), never rounded. So the batch is worth what the old stock
  was. Created as root through `RestockRequestCreate` (kind `CREATE_BATCH`), then received at once through
  `RestockRequestAccept`: every unit on the new rack it stands on, no expiry (the old system has none). The batch shows
  on the warehouse's *Restok* list with the *Buat Batch* badge, received, its note *Stok dari sistem lama*; its value
  goes into Modal on the selling Neraca.
- Warehouse: by the old warehouse's **team code**, as for racks. Team: the stock's team by **name**; product: by the
  code `migrate products` gave it (its team's name, the code in front of `ref_id`) — it must be the stock team's own,
  and not archived. Rack: by the code `migrate racks` gave it (trimmed, lowercase): old `A-01` and `a-01` are one rack.
- Waits (sent again next run): a warehouse, team or product not migrated yet, a team name two new teams share, a
  product another team owns or archived, no code. A rack not migrated yet makes the **whole product** wait, so its units
  still come in as one line.
- The tracked row's key is `old_placement_key`: a 64-bit hash (`md5`, cut to a `bigint`) of the OLD ids — warehouse,
  rack, stock team, product (owner B, 2026-12-30). Ids never change, so renaming a warehouse, rack or team in the old
  system makes the row *modified* (not copied), never deleted-and-new (brought in twice).
- A rack at 0 is acked with nothing to bring in; one below 0 is skipped with a warning.
- **Once:** a rack's stock that changes in the old system after it was brought in is acked and NOT copied (copying
  would mint the units a second time) — run it when the old warehouse has stopped moving stock. Stock gone from the
  old system: the batch stays.
- A Terima that fails cancels its created batch and the run stops, so the next run brings the units in once.
- Needs #560 (*Buat Batch*'s server) in the new system.

**liabilities** — what one old team still owes another comes into **Team Balance** as **system adjustments**
(*Penyesuaian sistem*, owner A, 2026-12-30), and is **kept in step on every run** until the cutover
(old-debts-come-in-as-system-adjustments in `docs/business/balance/context_decision.md`).
- What is owed: the old `invoices` with `status = 'not_paid'`, summed per direction (`from_team_id` owes
  `to_team_id`; the old system writes an adjustment as a new invoice the other way). `paid`, `not_final` and `cancel`
  count for nothing; a payment submitted in the old system and not accepted yet is still owed.
- Netted per **team pair**, as Team Balance holds one balance per pair: *A owes B* − *B owes A*.
- A pair whose invoices changed gets ONE adjustment: what the old system says is owed now, less the pair's
  system-adjustment total already in Team Balance — so only the **difference** is posted, either way: an invoice
  paid in the old system brings the debt down, a pair paid off comes back to 0, and a debt that turns round is
  posted the other way. What is already in is read from the ledger itself (`liability_logs`, source
  `system_adjustment`), so a run that stopped half-way posts nothing twice. Fees, payments and every other movement
  made in revamp are other causes and are never touched.
- Each adjustment is its own entry (its `source_id` is the pair's adjustment number, 1, 2, 3 …), posted by **root**
  as an override, logged with both teams, the amount and the number.
- Teams: the old team (read through `sideload.TeamSideload`, cached on disk in `cache.sideload_dir`) → its code →
  the new team (`migrate teams` keeps the code). A team not migrated yet → the pair waits (sent again next run). The
  old root team, a deleted team, or a team the old database does not have → skipped with a warning (acked).
- The tracked row's key is the two old team ids themselves, not a hash: a pair paid off leaves the query, and its key
  is all that names the pair to bring back to 0.
- ⚠ Until the cutover this step owns each pair's system-adjustment total: an adjustment posted by anything else under
  the same cause would be undone by the next run. A debt's age (*oldest unsettled*) starts at its first adjustment.

## Configuration

`configs/data_migrate.yaml` (gitignored; values may also come from Google Secret Manager `warehouse_config` in
`$GOOGLE_CLOUD_PROJECT`):

```yaml
database:            # the OLD system's database, through the Cloud SQL connector
  name:
  user:
  password:
  instance:          # project:region:instance
user_service:
  endpoint:          # the new system's address serving UserService and AuthService
team_service:
  endpoint:          # the new system's address serving TeamService
product_service:
  endpoint:          # the new system's address serving ProductService
category_service:
  endpoint:          # the new system's address serving CategoryService
rack_service:
  endpoint:          # the new system's address serving RackService (inventory_service)
shop_service:
  endpoint:          # the new system's address serving ShopService (selling_service)
document_service:
  endpoint:          # the new system's address serving DocumentService (product image uploads)
old_asset:
  url:               # the old system's image address, e.g. https://pdcgudang.et.r.appspot.com/v1/assets/get
seed_config:
  default_password:  # the password every migrated user starts with
root_credential:     # the new system's root account the migration acts as
  username:
  password:
restock_service:
  endpoint:          # the new system's address serving RestockRequestService (inventory_service, as rack_service)
revamp_database:     # the NEW system's database: warehouse-products writes warehouse_products there, liabilities
                     # posts Team Balance's system adjustments there; they and product-placements read the new
                     # teams, products and racks from it
  host:
  port:
  user:
  password:
  database:
cache:
  sideload_dir:      # a folder for the on-disk caches of old rows (sideload/: `team`, `product_category`), kept between runs; empty = the
                     # folder the binary runs in. One run at a time: a cache file is opened by one process only
```

## Code layout

| file | what |
| --- | --- |
| `cmd/data_migrate/main.go` | the command tree — every command is listed there, in one place |
| `migration/` | one file per step, numbered in `migrate all`'s order (owner, 2026-12-30): `001_user.go`, `002_team.go`, `003_team_role.go`, `004_product.go`, `005_shop.go`, `006_shop_user.go`, `007_warehouse.go` (racks), `008_warehouse_product.go`, `009_product_placement.go`, `010_liability.go` — each with its old rows' model and its test beside it (`NNN_<step>_test.go`); `all.go` runs them in that order; `image.go` copies an old image. A new step takes the next number and its place at the end of `all.go` |
| `old_model/`, `sideload/` | old rows as models (`old_model.Team`, `old_model.ProductCategory`); each sideload reads by old id from an on-disk index (`san_btree`) first, the old database on a miss, and keeps what it read: `sideload.TeamSideload` (an old team), `sideload.ProductCategorySideload` (an old product's category path; a product under no category is cached as an empty path). A cached row is not read again — delete the file under `cache.sideload_dir` to refresh it. `InitializeDataMigrateApp`'s cleanup closes the files |
| `cmd/data_migrate/track_command.go` | `track list` / `track reset` |
| `cmd/data_migrate/service.go`, `wire.go` | the clients and the wiring: run `wire gen .` in `cmd/data_migrate` after a provider change (it regenerates `wire_gen.go`); `app_test.go` checks the command tree |
| `cmd/pipeline/` | the owner's second command, *Migration With Pipeline* (in progress): `main.go` (`NewPipelineApp`), `default_action.go`, and its own Wire injector `InitializePipelineApp` in `wire.go` (`actionSet`) — `wire gen .` in `cmd/pipeline` after a provider change; `go build ./cmd/pipeline` → `pipeline.exe` |
| `go.mod` | its own module: requires `github.com/pdcgo/warehouse_revamp` with `replace … => ../..` (this checkout), and repeats the root's three `replace` lines — Go applies only the main module's |
| `config/`, `database/` | the yaml config (`config.NewConfig`); `database.MigrationDatabase` — the old database and the revamp database in one, `Old()` / `New()` — opened by its one provider `database.NewMigrationDatabase(cfg)` (owner, 2027-01-02). Every step, sideload and `track` command takes it; a test wraps its test database as `&database.MigrationDatabase{OldDB: db}` |

Tests: `go test -C tools/data_migrate ./...` (or `go test ./...` in this folder) — scratch copies of the old tables on the local test Postgres, fake
services over HTTP (`warehouse-products`, `liabilities`: the test database's own tables, in a transaction rolled back); nothing
touches the old system.
