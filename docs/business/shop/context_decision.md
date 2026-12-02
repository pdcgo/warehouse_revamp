# Decisions — `shop/context.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later reversed is
renamed and its references grepped (RULE 12), never quietly edited away. The open set is
[context_clarify.md](./context_clarify.md).

🏗 **As built — recorded 2026-09-28, on your instruction:** *"write already coded and implemented in
context_decision.md so we have documentation review later"*. Every decision marked **as built** is what the code
does TODAY, read from the code and linked to it — not a choice you wrote in a doc. It is here to be reviewed.
Where a [clarify](./context_clarify.md) question proposes to change one, the table says so — and recording it here
**closes no question**: if an answer changes the rule, the decision is renamed.

| decision | what it decided | from | under review |
| --- | --- | --- | --- |
| [access-is-given-per-user-per-shop](#access-is-given-per-user-per-shop) | giving a user access to a shop is the shop's own job — one user, one shop, one grant | owner | ✅ who needs one: [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) |
| [superseded-shops-live-in-selling-service](#superseded-shops-live-in-selling-service) | `ShopService` is one of three proto services one `selling_service` serves, and `shops`, `shop_users` are its tables | as built | ⛔ superseded by [the-shop-gets-its-own-service](#the-shop-gets-its-own-service) |
| [every-shop-call-is-scoped-to-its-team](#every-shop-call-is-scoped-to-its-team) | every request names its team and every query is held to it — another team's shop reads as not found | as built | [critique 4](./context_clarify.md#critique) — the team's type |
| [managers-write-shops-and-cs-reads-them](#managers-write-shops-and-cs-reads-them) | owner and admin create, edit, delete and grant · customer service only reads | as built | — |
| [a-shop-is-a-name-a-code-and-a-marketplace](#a-shop-is-a-name-a-code-and-a-marketplace) | the record — a code unique among the team's live shops, a marketplace required | as built | [Q5](./context_clarify.md#question) — no platform name |
| [superseded-every-shop-field-stays-editable](#superseded-every-shop-field-stays-editable) | ⛔ marketplace half superseded by [a-shops-marketplace-and-team-are-fixed](#a-shops-marketplace-and-team-are-fixed) — an edit writes only the fields it sends — the marketplace included | as built | [Q4](./context_clarify.md#question) |
| [superseded-delete-is-soft-and-frees-the-code](#superseded-delete-is-soft-and-frees-the-code) | ⛔ superseded by [a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted) — delete flags the row, frees its code, and hides the shop from every read | as built | [Q3](./context_clarify.md#question) |
| [a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted) | a shop is closed, never deleted — hidden by default, its payouts keep working; the deleted ones become closed | chat, Q3a, 2026-10-19 | — |
| [a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling) | a closed shop refuses an order, a draft push and the picker — money still runs; `ShopAccessCheck` returns the status and each caller decides | chat, Q3b, 2026-10-19 | — |
| [a-close-leaves-the-drafts-waiting](#a-close-leaves-the-drafts-waiting) | the close goes through; its drafts stay listed and cannot be finalized until deleted or the shop reopens | chat, Q3c, 2026-10-19 | — |
| [a-shop-code-is-unique-among-open-shops](#a-shop-code-is-unique-among-open-shops) | closing frees the code; reopening is refused while an open shop holds it | chat, Q3d, 2026-10-19 | — |
| [a-closed-shop-locks-all-but-its-grants](#a-closed-shop-locks-all-but-its-grants) | owner and admin close and reopen; a closed shop keeps its grants and primary CS editable, the rest locked | chat, Q3e, 2026-10-19 | — |
| [a-shops-marketplace-and-team-are-fixed](#a-shops-marketplace-and-team-are-fixed) | marketplace and team are set at creation and never change — a wrong marketplace is closed and re-opened | chat, Q4, 2026-10-19 | — |
| [the-picked-shop-is-trusted-no-platform-ref](#the-picked-shop-is-trusted-no-platform-ref) | no `platform_shop_ref` — the import trusts the picked shop, the ref check is the safety net | chat, Q5, 2026-10-19 | — |
| [a-grant-goes-only-to-a-team-member](#a-grant-goes-only-to-a-team-member) | `ShopUserAdd` refuses a person outside the shop's team — no dormant grants | chat, Q6, 2026-10-19 | — |
| [the-shop-list-is-paged-and-searched](#the-shop-list-is-paged-and-searched) | a team's live shops, newest first, a page at a time, searched by name or code | as built | [critique 8](./context_clarify.md#critique) |
| [a-grant-is-idempotent-and-listed-as-ids](#a-grant-is-idempotent-and-listed-as-ids) | adding or removing a grant twice changes nothing · the list returns user ids | as built | 🔄 a grant now gates writes — [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) · [Q6](./context_clarify.md#question) |
| [an-order-needs-a-live-shop-of-its-team](#an-order-needs-a-live-shop-of-its-team) | an order is placed only on a live shop of its own team, checked before any stock moves | as built | 🔄 gains a grant check — [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) |
| [other-services-keep-a-shop-id-unchecked](#other-services-keep-a-shop-id-unchecked) | expense and settlement store a shop id without asking the shop | as built | ⛔ [critique 6](./context_clarify.md#critique) |
| [the-shop-manages-its-access-list](#the-shop-manages-its-access-list) | managing a shop's access — give it, take it away, see who has it — is the shop's own job | owner | ✅ who needs one: [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) · [Q6](./context_clarify.md#question) — who can hold one |
| [a-shop-has-one-primary-cs](#a-shop-has-one-primary-cs) | a shop has many users and, among them, one primary customer service, shown as a badge | owner | ✅ its rules: [the-primary-cs-is-a-flag-on-a-grant](#the-primary-cs-is-a-flag-on-a-grant) |
| [one-call-answers-the-shop-and-the-access](#one-call-answers-the-shop-and-the-access) | `ShopAccessCheck` — one call gives the importer the shop, its primary CS, and whether a user has access | owner | [critique 10](./context_clarify.md#critique) — its contract · ✅ what access means: [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) |
| [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) | writing on a shop — an order, a draft, an import — needs a grant for it, or the team's owner or admin role · reads stay team-wide · every current CS is granted on rollout | owner | [Q6](./context_clarify.md#question) — a grant outliving its holder is now real access |
| [the-primary-cs-is-a-flag-on-a-grant](#the-primary-cs-is-a-flag-on-a-grant) | the primary CS is one of the shop's granted users, flagged — the first grant becomes it, the owner or admin moves it with Make primary, removing that grant leaves none | owner | [Q6](./context_clarify.md#question) — a primary who left the team |
| [the-shop-gets-its-own-service](#the-shop-gets-its-own-service) | shops and shop access leave `selling_service` for `shop_service` — every other service calls it, and it calls only `user_service` | owner | ⚠ moving the shops that exist — a technical item |
| [the-close-shop-prototype-is-accepted](#the-close-shop-prototype-is-accepted) | the Close Shop prototype is the design; closed shops show by a Status filter | owner, as recommended | — |
| [report-filters-offer-closed-shops](#report-filters-offer-closed-shops) | report and list filters offer closed shops after the open ones, badged Closed | owner, as recommended | — |
| [settlement-and-expense-ask-the-shop-first](#settlement-and-expense-ask-the-shop-first) | settlement and expense ask `ShopAccessCheck` for the team before opening a shop's account or storing an expense's shop; another team's or an unknown shop answers NotFound | owner, as recommended | — |
| [a-shop-has-an-optional-url](#a-shop-has-an-optional-url) | a shop may carry its storefront's link, *URL Toko* — optional, http(s), not unique, not checked against the marketplace; on the form, the shop's page and a ↗ on each list row | owner | — |

## access-is-given-per-user-per-shop

> `context.md` §Responsbility 1 *(owner, 2026-09-28)* — *"give access user to shop"*, added beside create, edit,
> delete and list. It answers the first half of [critique 1](./context_clarify.md#critique): shop access was
> built, and missing from the doc.

> 🔄 *(2026-09-29)* The line now reads *"manage access user to shop"* — widened by
> [the-shop-manages-its-access-list](#the-shop-manages-its-access-list). This verdict still holds.

**The verdict.** Access to a shop is **given to a user, one shop at a time**, and giving it is the shop's own job —
the same one that creates and closes the shop. It is the model already built: `shop_users`, one row per user per
shop, written by `ShopUserAdd` and removed by `ShopUserRemove`.

```mermaid
flowchart LR
  M["the team's owner or admin"] -->|"ShopUserAdd"| G["shop_users — one user, one shop"]
  G --> Q{"who needs one, and what it gates"}
  Q -.->|"still open"| Q1["shop Q1"]
```

### The spec

| | |
| --- | --- |
| the grant | one user, one shop — `shop_users (shop_id, user_id)`, unique |
| who gives it | the team's owner and admin, and root and admin — the built policy on `ShopUserAdd`, unchanged |
| where it lives | with the shop — if the shop gets a service of its own ([Q2](./context_clarify.md#question)), the grants move with it |

### What it does NOT settle

- **Who needs a grant** — only the users listed on the shop, or the team's owner and admin without one:
  [Q1](./context_clarify.md#question).
- **What a grant gates** — the import alone, or every write on the shop: [Q1](./context_clarify.md#question).

## superseded-shops-live-in-selling-service

> ⛔ **SUPERSEDED (2026-09-29) by [the-shop-gets-its-own-service](#the-shop-gets-its-own-service).** It stays what
> the code does until the move is built.

> 🏗 As built — [selling.proto:17](../../../proto/warehouse/selling/v1/selling.proto#L17),
> [register.go](../../../backend/services/selling_service/register.go) (#66). Recorded 2026-09-28 for review.

**The verdict.** The shop is `warehouse.selling.v1.ShopService`, one of three proto services served by a single
`selling_service` implementation — beside `OrderService` and `OrderDraftService`. Its two tables, `shops` and
`shop_users`, are `selling_service`'s own, and an order points at its shop with a real foreign key.

```mermaid
flowchart LR
  subgraph "selling_service — one implementation"
    SS["ShopService — 8 RPCs"]
    OS["OrderService"]
    DS["OrderDraftService"]
    T1[("shops")]
    T2[("shop_users")]
    T3[("orders")]
  end
  SS --> T1
  SS --> T2
  OS --> T3
  DS --> T3
  T3 -->|"shop_id, a foreign key"| T1
  FE["the /shops and /shops/:id screens"] --> SS
```

### The spec

| | |
| --- | --- |
| RPCs | `ShopCreate` · `ShopList` · `ShopDetail` · `ShopUpdate` · `ShopDelete` · `ShopUserList` · `ShopUserAdd` · `ShopUserRemove` — one handler file each, `selling_v1/shop_*.go`, unit tests beside them |
| tables | `shops` ([00001](../../../backend/services/selling_service/db_migrations/00001_create_shops.sql)) · `shop_users` ([00002](../../../backend/services/selling_service/db_migrations/00002_create_shop_users.sql)) — goose, owned by `selling_service` |
| mounted | [register.go](../../../backend/services/selling_service/register.go) — behind the shared interceptor chain, so every RPC is policy- and scope-checked |
| screens | `/shops` and `/shops/:shopId` ([router.tsx:232](../../../frontend/src/router.tsx#L232)) — in the menu of a selling team ([nav.ts:262](../../../frontend/src/layouts/nav.ts#L262)) |

⚠ **Under review** — [Q2](./context_clarify.md#question) recommends a `shop_service` of its own.

## every-shop-call-is-scoped-to-its-team

> 🏗 As built — `use_scope` on every request in [selling.proto](../../../proto/warehouse/selling/v1/selling.proto),
> and the `team_id` clause in every handler ([service.go:111](../../../backend/services/selling_service/selling_v1/service.go#L111)).
> Recorded 2026-09-28 for review.

**The verdict.** Every shop request carries `team_id` — required, and the field the access interceptor scopes the
call to. Every query is then held to that team, so a shop of another team is **not found**, never forbidden: the
caller cannot even learn it exists. Root and admin of the root team pass every scope.

```mermaid
flowchart LR
  R["a request — team_id, shop_id"] --> I{"the interceptor — a member of team_id, in a role the policy lists"}
  I -->|"no"| D["refused — the handler never runs"]
  I -->|"yes"| H{"the handler — WHERE id = shop_id AND team_id = team_id"}
  H -->|"no row"| N["NotFound — shop not found"]
  H -->|"a row"| OK["the shop"]
```

### The spec

| | |
| --- | --- |
| the scope | `team_id` — `gt 0` and `use_scope`, on all eight requests |
| another team's shop | `NotFound` from one shop's RPCs, absent from the list — the same as a shop that does not exist |
| root and admin | pass every scope — the root team's roles |
| moving a shop | impossible — no request changes `team_id` |
| ⚠ the team's type | not checked — `ShopCreate` writes into a warehouse team as readily as a selling one ([critique 4](./context_clarify.md#critique)). Only the menu keeps shops to selling teams |

## managers-write-shops-and-cs-reads-them

> 🏗 As built — the `request_policy` on each request in [selling.proto](../../../proto/warehouse/selling/v1/selling.proto).
> Recorded 2026-09-28 for review.

**The verdict.** A selling team's **owner and admin** manage its shops and who may work on them. Its **customer
service** may read them — the list, one shop, and a shop's users — and nothing more.

```mermaid
flowchart LR
  OW["team owner, team admin — and root, admin"] --> W["ShopCreate · ShopUpdate · ShopDelete · ShopUserAdd · ShopUserRemove"]
  OW --> RD["ShopList · ShopDetail · ShopUserList"]
  CS["customer service"] --> RD
```

### The spec

| RPC | root · admin | team owner · team admin | customer service | anyone else |
| --- | --- | --- | --- | --- |
| `ShopCreate` · `ShopUpdate` · `ShopDelete` | ✅ | ✅ | ❌ | ❌ |
| `ShopUserAdd` · `ShopUserRemove` | ✅ | ✅ | ❌ | ❌ |
| `ShopList` · `ShopDetail` · `ShopUserList` | ✅ | ✅ | ✅ | ❌ |

## a-shop-is-a-name-a-code-and-a-marketplace

> 🏗 As built — the `Shop` message ([selling.proto:30](../../../proto/warehouse/selling/v1/selling.proto#L30)), its create
> rules ([line 40](../../../proto/warehouse/selling/v1/selling.proto#L40)) and
> [00001_create_shops.sql](../../../backend/services/selling_service/db_migrations/00001_create_shops.sql). Recorded
> 2026-09-28 for review.

**The verdict.** A shop is a **name**, a **code** and a **marketplace**, with an optional description. The code is the
team's short handle for it — unique among the team's live shops, so two teams may use the same one. The marketplace
is required, from a shared list of seven.

```mermaid
erDiagram
  shops ||--o{ shop_users : "grants, ON DELETE CASCADE"
  shops {
    bigint id PK
    bigint team_id "the owning team, opaque, no FK across services"
    text name "1 to 128, never empty"
    text shop_code "1 to 32, never empty, unique per team among live shops"
    text marketplace "a lowercase code, no DB CHECK"
    text description "up to 1000, empty by default"
    boolean deleted "false by default"
    timestamptz created_at
    timestamptz updated_at
  }
  shop_users {
    bigint id PK
    bigint shop_id FK
    bigint user_id "opaque user_service id"
    timestamptz created_at
  }
```

### The spec

| field | rule | on the wire |
| --- | --- | --- |
| `name` | required, 1–128 characters | ✅ |
| `shop_code` | required, 1–32 · unique per team among shops not deleted — a partial index, so two teams may share a code · a duplicate answers `AlreadyExists`, *"a shop with this code already exists in the team"* | ✅ |
| `marketplace` | required — Shopee, Tokopedia, Lazada, TikTok, Blibli, Bukalapak or Other ([marketplace.proto](../../../proto/warehouse/marketplace/v1/marketplace.proto) — append-only, shared with supplier channels) · stored as a lowercase code by [san_marketplace](../../../backend/pkgs/san_marketplace/marketplace.go), with no DB CHECK, so a new value needs no migration | ✅ |
| `description` | optional, up to 1000 characters | ✅ |
| `deleted` | set by `ShopDelete` only | ✅ |
| `created_at` · `updated_at` | stamped by the service | ❌ |

⚠ **Under review** — nothing records who the shop is ON the platform: [Q5](./context_clarify.md#question).

🔄 *(2026-12-01, owner *"B"*)* The record gains an optional `url` — the storefront's link: [a-shop-has-an-optional-url](#a-shop-has-an-optional-url).

✅ Built 2026-12-01 (#206) — `url` is on the wire: `Shop.url`, written by ShopCreate / ShopUpdate ([a-shop-has-an-optional-url](#a-shop-has-an-optional-url)), `shops.url` from `00059_shop_url.sql`.

## superseded-every-shop-field-stays-editable

> ⛔ **SUPERSEDED 2026-10-19, the marketplace half** — by [a-shops-marketplace-and-team-are-fixed](#a-shops-marketplace-and-team-are-fixed):
> the marketplace is fixed at creation. This records what the code still does until that is built.

> 🏗 As built — [shop_update.go](../../../backend/services/selling_service/selling_v1/shop_update.go),
> [selling.proto:162](../../../proto/warehouse/selling/v1/selling.proto#L162). Recorded 2026-09-28 for review.

**The verdict.** An edit sends only what changes: a field left out is kept, a field sent is written — the name, the
code, the description, **and the marketplace**. The team is never editable.

```mermaid
sequenceDiagram
  participant P as owner or admin
  participant S as ShopUpdate
  participant DB as shops
  P->>S: team_id, shop_id, and only the fields that change
  S->>DB: a live shop with this id, in this team?
  alt none
    S-->>P: NotFound
  else found
    S->>DB: write the fields sent, and updated_at
    S->>DB: read it back
    S-->>P: the shop as it now is
  end
```

### The spec

| | |
| --- | --- |
| a field left out | kept — the fields are `optional`, so *absent* and *empty* differ |
| the same values sent again | success — existence is checked **before** the write, so a no-op edit is never mistaken for a missing shop |
| a code another live shop holds | `AlreadyExists` |
| a deleted shop | `NotFound` |
| the answer | the shop, read back after the write |

⚠ **Under review** — [Q4](./context_clarify.md#question) recommends the marketplace fixed at creation: it picks the
import's reader and labels every past order.

## superseded-delete-is-soft-and-frees-the-code

> ⛔ **SUPERSEDED 2026-10-19** by [a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted): a shop is closed, never
> deleted. This records what the code still does until the close is built.

> 🏗 As built — [shop_delete.go](../../../backend/services/selling_service/selling_v1/shop_delete.go), and the partial
> index in [00001_create_shops.sql](../../../backend/services/selling_service/db_migrations/00001_create_shops.sql).
> Recorded 2026-09-28 for review.

**The verdict.** Deleting a shop **flags** it — the row stays, so its orders, settlement rows and expenses still point
at a real id. From that moment its code is free for a new shop, and the shop is gone from every read: the list, the
detail, its users and order placement all answer as if it never existed. There is no undo.

```mermaid
stateDiagram-v2
  [*] --> live: ShopCreate
  live --> deleted: ShopDelete — deleted set, code freed
  deleted --> [*]
  note right of deleted
    no RPC reads it or brings it back
    its grants stay in shop_users
    its orders keep its id
  end note
```

### The spec

| after `ShopDelete` | |
| --- | --- |
| the row | kept — `deleted = true`, `updated_at` stamped |
| its code | free — a new shop in the team may take it |
| `ShopList` · `ShopDetail` · `ShopUpdate` · `ShopUserList` · `ShopUserAdd` · `ShopUserRemove` | leave it out, or answer `NotFound` |
| deleting it again | `NotFound` |
| placing an order on it | `NotFound` |
| its grants | kept in `shop_users` — the cascade fires only on a row delete, which nothing does |
| its past orders, settlement rows, expenses | keep its id · nothing can read its name — the settlement report shows `#<id>` |

⚠ **Under review** — [Q3](./context_clarify.md#question) recommends *close, not delete*: a shop is still paid after it
stops selling.

## the-shop-list-is-paged-and-searched

> 🏗 As built — [shop_list.go](../../../backend/services/selling_service/selling_v1/shop_list.go),
> [list_slices.go](../../../backend/services/selling_service/selling_v1/list_slices.go),
> [selling.proto:75](../../../proto/warehouse/selling/v1/selling.proto#L75). Recorded 2026-09-28 for review.

**The verdict.** The list is **one team's live shops, newest first, a page at a time** — searched by name or code, in
the guideline's List shape: the ids in order, plus the slices the caller asks for.

```mermaid
flowchart LR
  R["team_id, q, sort, page"] --> F["the team's shops, not deleted"]
  F --> Q["q — name or code contains it, any case"]
  Q --> C["count — the total"]
  C --> O["sort — newest first by default"]
  O --> P["one page"]
  P --> S["ids in order, plus SHOP or GENERAL slices"]
```

### The spec

| | |
| --- | --- |
| page | required — `page` ≥ 1, `limit` 1–200 (RULE 9) |
| `q` | up to 100 characters, trimmed · matches name **or** code, case-insensitive, anywhere in it · `%` and `_` are searched literally |
| sort | newest first (`id` descending) by default · by name, code or id, ascending or descending |
| slices | `SHOP` — the whole shop, and the default · `GENERAL` — id and name only |
| deleted shops | never listed |
| the picker | `ShopSelect` asks for one large page — a team runs a handful of shops |

⚠ **Under review** — [critique 8](./context_clarify.md#critique): no filter by status, marketplace or granted user.

## a-grant-is-idempotent-and-listed-as-ids

> 🏗 As built — [shop_user_add.go](../../../backend/services/selling_service/selling_v1/shop_user_add.go),
> [shop_user_remove.go](../../../backend/services/selling_service/selling_v1/shop_user_remove.go),
> [shop_user_list.go](../../../backend/services/selling_service/selling_v1/shop_user_list.go). The model it serves is
> [access-is-given-per-user-per-shop](#access-is-given-per-user-per-shop). Recorded 2026-09-28 for review.

**The verdict.** Granting a user a shop twice, or removing a grant that is not there, **succeeds and changes
nothing**. The list answers with user **ids**, newest grant first, and the screen resolves the names. The shop must
be live and the team's — the user is not checked at all.

```mermaid
sequenceDiagram
  participant M as owner or admin
  participant S as ShopService
  participant DB as shop_users
  M->>S: ShopUserAdd — team, shop, user
  S->>S: a live shop of this team? else NotFound
  S->>DB: insert, or nothing if the pair exists
  M->>S: ShopUserRemove — team, shop, user
  S->>DB: delete the pair, if it is there
  M->>S: ShopUserList — team, shop, page
  S-->>M: user ids, newest grant first
  Note over M: the names come from UserByIDs
```

### The spec

| | |
| --- | --- |
| add twice | success, one row — `ON CONFLICT DO NOTHING` on `(shop_id, user_id)` |
| remove a missing grant | success |
| list | user ids only, newest grant first, paged — `GENERAL` is its only slice |
| a deleted or foreign shop | `NotFound`, for all three |
| ⚠ the user | not checked — a grant can name someone outside the team, or no one |
| ⚠ who reads a grant | nothing but these three RPCs — orders, settlement and every screen ignore it |

⚠ **Under review** — [Q1](./context_clarify.md#question): who needs a grant, and what it gates.

## an-order-needs-a-live-shop-of-its-team

> 🏗 As built — [order_place.go:119](../../../backend/services/selling_service/selling_v1/order_place.go#L119),
> [00003_create_orders.sql:9](../../../backend/services/selling_service/db_migrations/00003_create_orders.sql#L9).
> Recorded 2026-09-28 for review.

**The verdict.** An order is placed only on a shop that is **live and belongs to the order's team** — checked first,
before any stock moves, so a bad shop is a refused request and never a stock draw to undo. 🔄 *(2026-10-19)* *Live* now
means **open** — a closed shop is refused here ([a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling)). A draft promoted to an
order passes the same check and, if refused, stays a draft to fix.

```mermaid
flowchart LR
  A["OrderCreate, or a draft promoted"] --> C{"a live shop of this team"}
  C -->|"no"| N["NotFound — no stock moved, the draft kept"]
  C -->|"yes"| S["stock drawn, the order written"]
  S --> O["orders.shop_id — a foreign key to shops"]
```

### The spec

| | |
| --- | --- |
| the check | [`shopExists`](../../../backend/services/selling_service/selling_v1/service.go#L111) — the id, the team, not deleted |
| when | before the stock draw |
| `orders.shop_id` | required, a foreign key to `shops`, indexed |
| `order_drafts.shop_id` | `0` until chosen, no foreign key ([00007](../../../backend/services/selling_service/db_migrations/00007_create_order_drafts.sql#L39)) — checked when the draft is promoted |
| filtering orders | `OrderList` takes a `shop_id`, `0` = every shop ([order.proto:438](../../../proto/warehouse/selling/v1/order.proto#L438)) |
| ⚠ the person | not checked against the shop's grants — [Q1](./context_clarify.md#question) |

✅ Built 2026-11-05 — the person half: the shop check is now the write gate — granted, or the team's owner or admin, or root or admin (`refuseShopWrite` in `placeOrder`, before the take); a deleted shop answers *"the shop is closed"* (FailedPrecondition).

✅ Built 2026-11-06 — a live shop is an OPEN one (`shops.status`, selling `00043`): `refuseShopWrite` refuses a closed shop before the take and `placeOrder` re-reads it `FOR SHARE` inside its transaction (`refuseClosedShopInTx`), so no order commits after its shop's close. Tests `TestOrderCreate_AShopClosedDuringTheTakeIsRefused`, race `TestRace_ShopClose_OrderCreate`.

## other-services-keep-a-shop-id-unchecked

> 🏗 As built — [expense_create.go:30](../../../backend/services/expense_service/expense_v1/expense_create.go#L30),
> [post_entry.go:273](../../../backend/services/settlement_service/settlement_v1/post_entry.go#L273) and
> [:282](../../../backend/services/settlement_service/settlement_v1/post_entry.go#L282). Recorded 2026-09-28 for review.

**The verdict.** Outside `selling_service`, a shop is **just a number**. Expense and settlement store the `shop_id`
they are given and never ask whether it exists or is the team's — there is no RPC for them to ask.

```mermaid
flowchart LR
  EX["ExpenseCreate — shop_id, optional"] -->|"stored as given"| E["the expense"]
  SP["SettlementPost — a row with no order"] -->|"the first row opens the account, under the caller's team"| A["the shop's settlement account"]
  SS["ShopService"]
  EX -.->|"never asked"| SS
  SP -.->|"never asked"| SS
```

### The spec

| service | holds | checked against the shop |
| --- | --- | --- |
| `expense_service` | an expense's `shop_id` — optional, `0` = not one shop's | ❌ — any number is stored |
| `settlement_service` | `shop_id` and `team_id` on every row, frozen · one shop-addressed account per shop | ❌ — the **first** row with no order opens the account under the caller's team. After that, a row naming another team answers `errWrongTeam`, and an order row naming another shop `errWrongShop` |

⛔ **Under review** — [critique 6](./context_clarify.md#critique): one team can claim another team's shop account by
posting to it first.

⛔ **Superseded 2026-11-18** by the owner — [settlement-and-expense-ask-the-shop-first](#settlement-and-expense-ask-the-shop-first); the *under review* above is closed.

## the-shop-manages-its-access-list

> `context.md` §Responsbility 1 *(owner, 2026-09-29)* — *"manage access user to shop"*, in place of *"give access
> user to shop"*.

**The verdict.** The shop's job is not only to **give** a user access but to **manage** it: give it, take it away, and
show who has it. All three are the shop's own, and all three are built
([a-grant-is-idempotent-and-listed-as-ids](#a-grant-is-idempotent-and-listed-as-ids)). It widens
[access-is-given-per-user-per-shop](#access-is-given-per-user-per-shop), and reverses nothing.

```mermaid
flowchart LR
  M["the team's owner or admin"] --> A["give — ShopUserAdd"]
  M --> R["take away — ShopUserRemove"]
  M --> L["see who has it — ShopUserList"]
  A --> G["shop_users — one user, one shop"]
  R --> G
  L --> G
```

### The spec

| manage | RPC | as built |
| --- | --- | --- |
| give | `ShopUserAdd` | idempotent — granting twice is one grant |
| take away | `ShopUserRemove` | idempotent — removing a missing grant succeeds |
| see who has it | `ShopUserList` | user ids, newest grant first, paged — the screen resolves the names |

### What it does NOT settle

- **Who needs a grant, and what a grant gates** — [Q1](./context_clarify.md#question). Managing the list says nothing
  about who must be on it.
- **Who can hold one** — a grant can name someone outside the team, and outlives its holder leaving:
  [Q6](./context_clarify.md#question).

## a-shop-has-one-primary-cs

> `context.md` §Manage User Access In Shop *(owner, 2026-09-29)* — *"shop can have multiple user"* · *"shop have one
> primary customer service. Like Badge in Frontend."*

**The verdict.** A shop has **many users**, and among them **one primary customer service**, shown as a badge
wherever the shop's people are shown. The many users are built (`shop_users`); the primary is new — nothing in the
build marks one grant above the others.

```mermaid
flowchart LR
  S["a shop"] --> U1["a user"]
  S --> U2["a user"]
  S --> P["a user — the PRIMARY customer service"]
  P --> B["a badge in the frontend"]
```

### The spec

| | |
| --- | --- |
| users per shop | many — the built `shop_users`, one row per user |
| primary per shop | one — 🆕 not built |
| shown | as a badge |
| read by | the importer, as `primary_user_id` — [one-call-answers-the-shop-and-the-access](#one-call-answers-the-shop-and-the-access) · 🔄 and settlement, to count an imported shop row ([settlement-asks-the-shop-for-its-primary-cs](../settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs)) |

### What it does NOT settle — [Q7](./context_clarify.md#question)

✅ **Answered 2026-09-29** — [the-primary-cs-is-a-flag-on-a-grant](#the-primary-cs-is-a-flag-on-a-grant): at most one, one of the
shop's granted users, the first grant becomes it. What the list below asked is kept as the record.

- Must a shop always have one — and who may be one: only the shop's own users, only the CS role?
- What happens when the primary is removed from the shop, or leaves the team.
- What the importer does with it. ✅ **Answered in the importer doc** (2026-09-29): a row with no order is counted for
  the shop's primary CS — [user-id-is-the-orders-creator-else-the-shops-primary-cs](../settlement/settlement_importer_decision.md#user-id-is-the-orders-creator-else-the-shops-primary-cs).

✅ **Built 2026-09-29** (verified in code 2026-11-05) — `shop_users.is_primary` (selling `00014`) and `ShopUserSetPrimary`, read by the importer as `primary_user_id`.


## one-call-answers-the-shop-and-the-access

> `context.md` §Rpc That Must Exist that Used by Settlement Importer Service *(owner, 2026-09-29)* —
> `ShopAccessCheck`: in `shop_id`, `user_id` · out `ShopDetail shop`, `primary_user_id`, `is_have_access`.

**The verdict.** The shop gives the importer **one call** for everything its shop check needs: the shop itself — so
the importer can tell it is the right one — its primary CS, and whether a given user has access. It is the call
behind the importer's *"check shop: is caller that access on shop, is shop correct"*
([the-shop-is-checked-before-the-file-is-stored](../settlement/settlement_importer_decision.md#the-shop-is-checked-before-the-file-is-stored)),
which had read it as `ShopDetail`.

```mermaid
sequenceDiagram
  participant I as Importer
  participant S as Shop Service
  I->>S: ShopAccessCheck — shop_id, user_id
  S-->>I: the shop, primary_user_id, is_have_access
  alt no access, or not the right shop
    I-->>I: an ERROR line, the stream ends, nothing stored
  else access, and the right shop
    I-->>I: store the file, then import
  end
```

### The spec — as written

| | |
| --- | --- |
| name | `ShopAccessCheck` |
| in | `shop_id` · `user_id` |
| out | the shop · `primary_user_id` · `is_have_access` |
| called by | the settlement importer, before it stores a file · 🔄 and settlement, for the primary CS of every imported shop row ([settlement-asks-the-shop-for-its-primary-cs](../settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs)) |

### What it does NOT settle

- **Who has access** — what `is_have_access` computes is [Q1](./context_clarify.md#question).
- **What `primary_user_id` is for** — [Q7](./context_clarify.md#question). ✅ Answered —
  [the-primary-cs-is-a-flag-on-a-grant](#the-primary-cs-is-a-flag-on-a-grant).
- 🔨 **Built 2026-09-29 as [critique 10](./context_clarify.md#critique) recommends**, keeping your name `is_have_access`. Was:
- **The contract's shape** — no team to scope it, message names buf refuses, and a `ShopDetail` message that does
  not exist: [critique 10](./context_clarify.md#critique).

## a-write-needs-a-grant-or-a-manager

> Chat *(owner, 2026-09-29)* — *"yes"*, to [Q1](./context_clarify.md#question) as recommended, all four parts: who has
> access is the shop's granted users plus the team's owner and admin · access gates every write on the shop — an
> order, a draft pushed or promoted, an import · reads stay team-wide · every current CS is granted every shop of
> their team when it ships. Re-routed from [importer Q12](../settlement/settlement_importer_clarify.md#question).

**The verdict.** To **write** on a shop, a person must be **granted that shop, or run the team** — its owner or
admin; root and admin pass everywhere. **Reading** stays team-wide: everyone in the team still sees every shop's
orders and reports. The grant stops being a label and becomes the gate — and it is the rule `is_have_access`
computes ([one-call-answers-the-shop-and-the-access](#one-call-answers-the-shop-and-the-access)).

```mermaid
flowchart TD
  W["a write on shop S of team T — an order, a draft, an import"] --> R{"root or admin"}
  R -->|"yes"| Y["allowed"]
  R -->|"no"| M{"owner or admin of T"}
  M -->|"yes"| Y
  M -->|"no"| G{"granted S"}
  G -->|"yes"| Y
  G -->|"no"| N["refused — no access to shop S"]
  RD["a read — lists, details, reports"] --> A["anyone in T, as today"]
```

### The spec

| | |
| --- | --- |
| who may write | root · admin · the team's owner · the team's admin · anyone granted the shop |
| the gated writes | `OrderCreate` · `OrderDraftPush` · `OrderDraftPromote` · the Shopee and TikTok imports — each asks `ShopAccessCheck` before it writes. Today all three order RPCs take any CS of the team, on any shop |
| refused | ⚠ my spec: `PermissionDenied`, naming the shop · an import answers with an `ERROR` line, and stores nothing |
| reads | not gated — `ShopList`, `OrderList`, details and reports, as today |
| the order form's shop picker | offers only the shops the person may write on · a filter still offers every shop |
| managing grants | unchanged — the owner and admin ([the-shop-manages-its-access-list](#the-shop-manages-its-access-list)) |
| the rollout | in the release that turns the gate on, every current CS is granted every shop of their team — nobody loses order-taking on day one, and the owner trims afterwards |
| the check's cost | one grant lookup, plus the user's role in the team from `user_service`, which already caches roles |

### What it does NOT settle

- **Which service runs the check** — [Q2](./context_clarify.md#question).
- **Who can hold a grant** — one still outlives its holder leaving the team, and now that is real access for someone
  who rejoins: [Q6](./context_clarify.md#question).
- **A closed shop** — whether an import still passes on one: [Q3](./context_clarify.md#question).
- ⚠ **An app that pushes drafts** writes too — its login needs a grant, or a manager role.
- ⚠ **Other writes that name a shop** — a hand-posted settlement row, an expense — were not in the question. They stay
  gated by the team role alone unless you extend this.

✅ Built 2026-11-05 — the order writes: `OrderCreate` (a draft's Promote is OrderCreate; `OrderDraftPromote` no longer exists), `OrderDraftPush` naming a shop and `OrderDraftUpdate` setting one ask `ShopAccessCheck`'s rule in-process (`refuseShopWrite`, `selling_v1/shop_write_gate.go`) and refuse `PermissionDenied`, *"You have no access to <shop> — ask the team's owner or admin for it"*; the order form's shop picker (the draft page is the same form) and the statement import's offer only writable shops (`ShopListFilter.writable`), filters still every shop. Tests `shop_write_gate_test.go`, e2e `writes_need_a_shop_grant.spec.ts`. ⛔ Not built: the rollout grant of every current CS. Not gated: the order imports and hand moves — outside the spec's list.

✅ Built 2026-11-05 — the rollout: `san shop grant-current-cs [--dry-run]` (`tools/san/shop.go`, [docs/tools/san.md](../../tools/san.md#shop-grant-current-cs)) grants every current CS (role CS, not suspended or erased) of every live selling team every live shop of that team, through `ShopUserAdd` — owners and admins get none, an existing grant is skipped (a second run adds nothing), an existing primary is untouched and a shop with none gets the first CS granted. Test `tools/san/shop_test.go`. To be run in the release that turns the gate on.

## the-primary-cs-is-a-flag-on-a-grant

> Chat *(owner, 2026-09-29)* — *"Flag on a grant, auto"*, to [Q7](./context_clarify.md#question): how does a shop get
> its primary CS? Without one it cannot import
> ([a-shop-with-no-primary-cs-cannot-import](../settlement/settlement_importer_decision.md#a-shop-with-no-primary-cs-cannot-import)).

**The verdict.** A shop's primary CS is **one of its granted users, flagged** — never someone without a grant. The
**first user granted** becomes it; the team's **owner or admin** moves it to another of the shop's users with **Make
primary**; **removing** the primary's grant leaves the shop with **none**, shown as a warning until another is chosen.
Any granted user may be primary, not only the CS role. It is my recommendation, and it answers
[a-shop-has-one-primary-cs](#a-shop-has-one-primary-cs)'s open rules.

```mermaid
stateDiagram-v2
  [*] --> none: a shop with no grants
  none --> flagged: ShopUserAdd — the grant that finds no primary
  flagged --> flagged: ShopUserSetPrimary — another granted user
  flagged --> none: ShopUserRemove — the primary's own grant
```

### The spec

| | |
| --- | --- |
| stored | `shop_users.is_primary` — boolean, false by default · at most one per shop, by a partial unique index on `shop_id WHERE is_primary` |
| becomes primary | `ShopUserAdd` flags the new grant when the shop has no primary — ⚠ my reading of *first*: a shop left with none takes its next grant the same way · the owner or admin, with **Make primary** — 🆕 `ShopUserSetPrimary`, whose user must already hold a grant |
| none | the primary's grant removed (`ShopUserRemove`) — the flag goes with the row, and nothing picks a successor |
| on the wire | `Shop.primary_user_id` — 0 means none · `ShopAccessCheckResponse.primary_user_id` |
| the screens | `/shops/:id` — a **Primary CS** badge on that user's row, **Make primary** in every other row's menu, a warning when there is none · `/shops` — a warning badge on a shop with none |
| existing shops | the migration flags each shop's earliest grant, so a shop already granted has a primary on day one |
| who may be one | any granted user — not only the CS role |

### What it does NOT settle

- **A primary who leaves the team** keeps the flag — nothing ends a grant then ([Q6](./context_clarify.md#question)).
  🔄 *(2026-10-06)* Settled since, in the user context: leaving ends every grant in the team, and the flag with it —
  [removing-a-member-drops-their-shop-access](../user/context_decision.md#removing-a-member-drops-their-shop-access), built.

## the-shop-gets-its-own-service

> Chat *(owner, 2026-09-29)* — *"for q2, yes"*, to [Q2](./context_clarify.md#question) as recommended: the shop is its
> own `shop_service`, not a piece of `selling_service`. It also answers
> [architecture Q6](../../technical/architecture/context_clarify.md#question), which asked `team_service` or
> `order_service`, and it reverses the as-built
> [superseded-shops-live-in-selling-service](#superseded-shops-live-in-selling-service).

**The verdict.** Shops leave `selling_service` for a service of their own, **`shop_service`**: the shops, who may work
on each, and the one call every other service asks. Orders, settlement, expense and the importer call it; it calls
none of them. That is what stops settlement's call to the shop from being a cycle — `selling_service` calls settlement
on every placed order, and settlement asks the shop for a shop row's primary CS
([settlement-asks-the-shop-for-its-primary-cs](../settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs)).

```mermaid
flowchart LR
  subgraph "before — shops inside selling_service"
    S1["selling_service — shops and orders"] -->|"OpenSale"| T1["settlement_service"]
    T1 -.->|"ShopAccessCheck — a cycle"| S1
  end
  subgraph "after — shop_service"
    SH["shop_service — shops, shop_users, ShopAccessCheck"]
    S2["selling_service — orders"] --> SH
    T2["settlement_service"] --> SH
    E2["expense_service"] --> SH
    I2["settlement_importer_service"] --> SH
    S2 -->|"OpenSale"| T2
  end
```

### The spec

| | |
| --- | --- |
| the service | `backend/services/shop_service/` — its own `shop_service_models/`, `db_migrations/`, a `register.go` and a Wire provider (HARD RULE 2) |
| it owns | `shops` · `shop_users`, with their migrations. `selling_service` keeps orders and drafts |
| its RPCs | the eight `ShopService` has today · `ShopAccessCheck` ([one-call-answers-the-shop-and-the-access](#one-call-answers-the-shop-and-the-access)) · `ShopUserSetPrimary` ([the-primary-cs-is-a-flag-on-a-grant](#the-primary-cs-is-a-flag-on-a-grant)) |
| its contract | ⚠ my spec: `proto/warehouse/shop/v1/`, package `warehouse.shop.v1` — the directory names the domain. A breaking move for the one client that calls it today, the frontend's `shopClient` |
| `orders.shop_id` | loses its foreign key — an opaque id, checked on write through `ShopAccessCheck`, as `warehouse_id` already is |
| who calls it | `selling_service` on an order or a draft · `settlement_service` for a shop row · `expense_service` before it stores a shop · the importer before it stores a file ([a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager)) |
| what it calls | `user_service` only — a user's role in the team, for `ShopAccessCheck` |
| not moved | the `Marketplace` enum — it stays in `warehouse.marketplace.v1`, shared with supplier channels |
| already built, and moving | f6dab3b, inside `selling_service` an hour before this answer: `ShopAccessCheck` · `ShopUserSetPrimary` · `shop_users.is_primary` (its migration 00014, backfilled from each shop's earliest grant) · `Shop.primary_user_id` · the role reader. The contract moves as it is |
| the callers | settlement and the importer each own an interface for the shop, answered by an adapter at the composition root — so the move changes those adapters, not the services |

### What it does NOT settle

- ⚠ **Moving the shops that exist** — which migration creates the tables, how the rows move, and when
  `selling_service` drops its copy. A technical design item: nothing in `docs/technical/` covers the shop yet.
- **What the new service does differently** — close not delete ([Q3](./context_clarify.md#question)), fields fixed at
  creation ([Q4](./context_clarify.md#question)), the platform name ([Q5](./context_clarify.md#question)), grants that
  end with membership ([Q6](./context_clarify.md#question)). The move is the cheapest moment for all four: every shop
  RPC is rewritten anyway.

---

## a-shop-is-closed-never-deleted

> Owner, in chat (2026-10-19): *"yes, i choose 1"* — to [Q3](./context_clarify.md#question) part **3a**, *"close instead of
> delete, or keep a delete for a shop made by mistake?"*, option 1 — close only. As recommended. Supersedes the as-built
> [superseded-delete-is-soft-and-frees-the-code](#superseded-delete-is-soft-and-frees-the-code).

**The verdict.** A shop is never deleted. It is **closed**: `status = closed`, hidden from the default list, and its history
and its payouts keep working — the platform pays a shop's last orders after it stops selling. A shop made by mistake is
closed too. There is no real delete, not even for a shop with no history.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> open: ShopCreate
  open --> closed: Close
  closed --> open: Reopen
  note right of closed
    hidden from the default list
    its payouts, settlement and accounts keep working
  end note
```

**The spec.**

| | |
| --- | --- |
| the row | `status` (`open` · `closed`) and `closed_at` — replacing `deleted` |
| the list | shows `open` by default, `closed` by a filter |
| a real delete | none — *"it has no history"* would mean asking five services while a draft can land mid-check |
| shops already deleted | become `closed`, `closed_at` = their `updated_at` — their payouts unblock, and report rows get their names back |
| still open in Q3 | what a closed shop refuses (3b), its drafts (3c), its code (3d), who closes and what stays editable (3e) |

✅ Built 2026-11-06 — selling `00043`: `status` (`open`·`closed`) + `closed_at` replaced `deleted`, every deleted shop filled in as closed at its `updated_at`; `ShopClose` / `ShopReopen` (owner, admin, root, Administrator; idempotent) replaced `ShopDelete`; `ShopList` `status` (open by default · closed · all); `/shops` and the shop page Close and Reopen, no Delete. Tests `shop_close_test.go`, `shop_reopen_test.go`, `shop_status_migration_test.go`, e2e `the_closed_shop.spec.ts`.

---

## a-closed-shop-refuses-only-new-selling

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — to [Q3](./context_clarify.md#question) part **3b**,
> *"what does a closed shop refuse?"*. As recommended.

**The verdict.** A closed shop refuses **only new selling** — an order, a draft pushed by the third-party app, and the order
form's shop picker. Everything about money still runs on it: the settlement import of its last statements, settlement and
the accounts, expenses. `ShopAccessCheck` stops answering `NotFound` for a closed shop; it returns the shop **with its
`status`**, and **each caller decides** — what a closed shop may do is that caller's rule.

```mermaid
flowchart LR
  C["ShopAccessCheck - the shop and its status"] --> R["order, draft push, order form picker - refuse closed"]
  C --> A["settlement import, settlement, accounts, expenses - accept closed"]
```

**The spec.**

| caller | a closed shop |
| --- | --- |
| order create | refused — *"the shop is closed"* |
| the third-party app's draft push | refused |
| the order form's shop picker | not listed |
| the settlement importer | accepted — the last payouts arrive after the close |
| settlement, the accounts, expenses | accepted |
| grants and the primary CS | 3e, still open |
| `ShopAccessCheck` | returns a closed shop with `status`; `NotFound` only for a shop that does not exist or is another team's |

✅ Built 2026-11-05 — the `ShopAccessCheck` half: it answers a deleted shop with `deleted = true` (NotFound only for another team's or a missing one); the settlement importer and settlement's primary-CS lookup accept it; order create, a draft push and a draft's shop refuse it, *"<shop>: the shop is closed"*; the order form's picker never lists it. Until the close is built a closed shop is a deleted one — `status`, Close/Reopen and the list's *closed* filter are not built, so the import dialog cannot pick a closed shop yet. Tests `TestShopAccessCheck_ADeletedShopIsAnsweredFlagged`, `TestShopCheckers_AClosedShopImportsButIsNotLinked`.

✅ Built 2026-11-06 — on `status`: the order writes refuse a closed shop; its statements import (the dialog offers it after the open shops, badged), its placed orders still move and the order import accepts it, the expense form offers it badged. e2e `the_closed_shop.spec.ts`, `TestShopeeOrderImport_AClosedShopsOrdersStillMove`.

---

## a-close-leaves-the-drafts-waiting

> Owner, in chat (2026-10-19): *"okay, i follow your recomendation"* — to [Q3](./context_clarify.md#question) part **3c**,
> *"its drafts still waiting?"*. As recommended.

**The verdict.** Closing a shop **goes through** whatever drafts it has. Its drafts stay in the draft list; finalizing one is
refused — *"the shop is closed"* — by [a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling).
Customer service deletes them, or the owner reopens the shop and they are finalized.

```mermaid
flowchart LR
  C["Close - 3 drafts waiting"] --> OK["closed"]
  OK --> D["the drafts stay listed"]
  D -->|"finalize"| R["refused - the shop is closed"]
  D -->|"customer service"| X["deleted"]
  D -->|"the owner"| RO["reopen - then finalize"]
```

**The spec.**

| | |
| --- | --- |
| the close | never refused for drafts — one forgotten draft does not keep a shop open |
| the drafts | kept, never deleted by the close — nothing a buyer paid for disappears unseen |
| finalizing one | refused while the shop is closed |
| the way out | customer service deletes the draft, or the owner reopens the shop |

✅ Built 2026-11-06 — the close touches no draft; the order form keeps a waiting draft's closed shop (`ShopSelect keepClosed`, badged), says it is closed and holds Create; after a reopen it promotes. Tests `shop_close_test.go` (drafts wait, then promote), story `ADraftOnAClosedShopKeepsItAndRefusesCreate`.

---

## a-shop-code-is-unique-among-open-shops

> Owner, in chat (2026-10-19): *"i follow you recomedation"* — to [Q3](./context_clarify.md#question) part **3d**, *"its
> `shop_code`?"*. As recommended.

**The verdict.** A `shop_code` is unique among the team's **open** shops, as it was among its live ones. Closing a shop frees
its code; a new shop may take it. Reopening a shop is **refused** while an open shop of the team holds its code — rename one,
then reopen.

```mermaid
flowchart LR
  A["MLT-SHP - closed"] --> F["the code is free"]
  F --> N["a new shop takes MLT-SHP"]
  N --> R{"reopen the old one?"}
  R -->|"an open shop holds MLT-SHP"| X["refused - rename one, then reopen"]
```

**The spec.**

| | |
| --- | --- |
| unique | `(team_id, shop_code)` among `status = open` — the partial index moves from `deleted = false` |
| closing | frees the code |
| reopening | refused while an open shop of the team holds the code, naming that shop |
| why a label may be reused | orders, settlement and expenses keep the shop's id, never its code; `ShopUpdate` already edits it |
| the migration | rewrites no codes — those reused after a delete stay as they are |

✅ Built 2026-11-06 — `shops_team_code_open_unique (team_id, shop_code) WHERE status = 'open'` (selling `00043`); a reopen is refused while an open shop holds the code, FailedPrecondition naming it, the index the backstop for two at once. The fill renamed no code. Tests `shop_reopen_test.go`, race `TestRace_ShopReopen_TwoShopsOneCode`.

---

## a-closed-shop-locks-all-but-its-grants

> Owner, in chat (2026-10-19): *"yes, agree"* — to [Q3](./context_clarify.md#question) part **3e**, *"who closes it, and what
> still works on it?"*. As recommended. It closes Q3.

**The verdict.** The **owner and admin** close and reopen a shop — the roles that deleted one. On a closed shop, its **grants
and its primary CS stay editable**, so someone can still import its last statements
([a-shop-with-no-primary-cs-cannot-import](../settlement/settlement_importer_decision.md#a-shop-with-no-primary-cs-cannot-import)).
Everything else — name, code, marketplace, description — is locked until it is reopened: a closed shop is being paid out,
not changed.

```mermaid
flowchart LR
  M["owner or admin"] -->|"Close, Reopen"| CL["closed shop"]
  CL --> G["grants and the primary CS - editable"]
  G --> I["its last statements can still be imported"]
  CL --> N["name, code, marketplace, description - locked until reopened"]
```

**The spec.**

| | |
| --- | --- |
| Close · Reopen | owner, admin — [managers-write-shops-and-cs-reads-them](#managers-write-shops-and-cs-reads-them) |
| grants, the primary CS | editable on a closed shop |
| `ShopUpdate` on a closed shop | refused — *"reopen the shop first"* |
| Q3, whole | [a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted) · [a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling) · [a-close-leaves-the-drafts-waiting](#a-close-leaves-the-drafts-waiting) · [a-shop-code-is-unique-among-open-shops](#a-shop-code-is-unique-among-open-shops) · this |

✅ Built 2026-11-06 — `ShopUpdate` refuses a closed shop, *"the shop is closed — reopen the shop first"*; the grants and the primary CS stay editable; the pages offer Reopen only. Tests `TestShopUpdate_AClosedShopIsRefused`, `shop_user_test.go`, race `TestRace_ShopUpdate_ShopClose`.

---

## a-shops-marketplace-and-team-are-fixed

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — to [Q4](./context_clarify.md#question), *"are a shop's
> marketplace and team fixed once it exists?"*. As recommended. Supersedes the marketplace half of the as-built
> [superseded-every-shop-field-stays-editable](#superseded-every-shop-field-stays-editable).

**The verdict.** A shop's **marketplace** and **team** are fixed when it is created. `ShopUpdate` stops accepting
`marketplace`; a shop never moves between teams — already true in the build, now a rule. A marketplace picked wrongly is fixed
by closing the shop ([a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted)) and opening the right one.

```mermaid
flowchart LR
  C["ShopCreate - marketplace and team set"] --> F["fixed for the shop's life"]
  F --> I["the import reads the marketplace - which statement format"]
  F --> S["settlement freezes shop_id and team_id on every row"]
  W["marketplace picked wrongly"] --> X["close it, open the right one"]
```

**The spec.**

| field | after creation |
| --- | --- |
| `marketplace` | fixed — `ShopUpdate` no longer takes it |
| `team_id` | fixed — no RPC moves a shop between teams |
| name, code, description | editable on an open shop ([a-closed-shop-locks-all-but-its-grants](#a-closed-shop-locks-all-but-its-grants)) |
| a wrong marketplace | close the shop, open a new one |

---

## the-picked-shop-is-trusted-no-platform-ref

> Owner, in chat (2026-10-19): *"no need platform shop_ref, shop_id already covered it right ?"* — to [Q5](./context_clarify.md#question),
> *"does a shop record who it is on the platform?"*, after *"when importing, we also select shop_id"*. As my revised
> recommendation — against my first, *add `platform_shop_ref`*.

**The verdict.** A shop does **not** record its name on the platform. The import trusts the **shop the person picks**
(`shop_id`), and the importer's existing check — the file's order refs against the shop's orders — catches a wrong pick
whenever the file has refs to compare.

```mermaid
flowchart LR
  P["the person picks shop 57"] --> R{"the file's refs match shop 57's orders?"}
  R -->|"yes"| OK["imported"]
  R -->|"refs of another shop"| X["caught"]
  R -->|"no refs to compare"| G["trusted - the accepted gap"]
```

**The spec.**

| | |
| --- | --- |
| `platform_shop_ref` | not added — no field on the shop, its forms or the import |
| the import | trusts the picked `shop_id`; the ref check is the safety net |
| the accepted gaps | a wrong pick on a file with no order refs to compare · one storefront registered by two teams. Both rare; if either turns up in practice, this is renamed and the field added |

---

## a-grant-goes-only-to-a-team-member

> Owner, in chat (2026-10-19): *"yes, refuse outside team member"* — to [Q6](./context_clarify.md#question), *"may a grant be
> made to somebody who is not in the shop's team?"*. As recommended. The other half —
> [removing-a-member-drops-their-shop-access](../user/context_decision.md#removing-a-member-drops-their-shop-access) — was
> decided and built earlier.

**The verdict.** `ShopUserAdd` refuses a person who is not a member of the shop's team. A shop's access list is always people
who can work there, and a grant never waits dormant to wake up the day someone joins.

```mermaid
flowchart LR
  G["owner grants Budi on Melati Store"] --> Q{"Budi is a member of Melati's team?"}
  Q -->|"yes"| OK["granted"]
  Q -->|"no"| R["refused - add Budi to the team first"]
  L["Budi leaves the team"] --> D["his grants are dropped - built"]
```

**The spec.**

| | |
| --- | --- |
| `ShopUserAdd` | checks team membership first; a non-member is refused, naming the person |
| leaving the team | drops the person's grants in it — already built |
| rejoining | starts with no grants; access is given again, on purpose |
| *Make primary* | the primary CS is a grant, so the same rule holds |

---

## order-moves-stay-team-wide

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: should importing orders and moving an order by hand also need a grant on its shop?

**The verdict.** No. The shop grant of [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager) gates **creating** selling on a shop — `OrderCreate` (and so a draft's promote), `OrderDraftPush`, setting a draft's shop — and the statement imports. Writes on orders that already exist stay gated by **team role alone**: `ShopeeOrderImport`, `TiktokOrderImport`, `OrderStatusChange`, `OrderCancel`, `OrderReceiptUpdate`. An import makes the same moves a CS can already make by hand on any shop of the team, so gating only the import would add nothing.

---

## a-closed-shop-takes-no-new-account-link

> In chat *(owner, 2026-11-05)* — *"A"*, as recommended, to: can a financial account be newly linked to a deleted (closed) shop?

**The verdict.** No. Linking an account to a closed shop is refused — financial_account's shop check (`ShopOfTeam`) reads a closed shop as one that does not exist. Links made while the shop was open stay, and payouts on them keep working ([a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling)).

✅ **Built 2026-11-05** — `backend/cmd/app_development/financial_account_deps.go` (`ShopOfTeam` treats a deleted shop as NotFound); test `shop_checkers_test.go`.

✅ Built 2026-11-06 — `ShopOfTeam` reads `status`: `SHOP_STATUS_CLOSED` is NotFound; the shop page offers no link on a closed shop.

---

## the-close-shop-prototype-is-accepted

> In chat *(owner, 2026-11-06)* — *"A"*, replying to the Storybook screenshots of Close Shop (`Pages/Shops/CloseShop`: the list with All, the Status filter, the Close confirm, a closed shop's page, the import picker, phone list and confirm). Asked with one confirm-or-reverse: [a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted) shows closed shops *"by a filter"*, while the account archive later became its own view (`the-archive-is-its-own-view`) — **confirmed: a filter.**

**The verdict.** The prototype is the design for [a-shop-is-closed-never-deleted](#a-shop-is-closed-never-deleted), [a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling), [a-close-leaves-the-drafts-waiting](#a-close-leaves-the-drafts-waiting), [a-closed-shop-locks-all-but-its-grants](#a-closed-shop-locks-all-but-its-grants), [a-shop-code-is-unique-among-open-shops](#a-shop-code-is-unique-among-open-shops) and [a-closed-shop-takes-no-new-account-link](#a-closed-shop-takes-no-new-account-link):

| | |
| --- | --- |
| the list | a **Status** filter — Open (default), Closed, All — kept in the URL; a *Closed · date* badge |
| Close | replaces Delete, for the team's owner and admin (and root / the Administrator); a confirm naming what stops and what keeps working, that the code is freed, and a warning when the shop has no primary CS |
| Reopen | no confirm (not destructive); refused while an open shop of the team holds the code, naming it |
| a closed shop's page | a badge and a banner; Reopen Shop only; access and primary CS stay editable; no account link offered |
| statement import | closed shops offered after the open ones, badged |
| the order form | never offers a closed shop; a waiting draft **keeps** its closed shop, badged, and Create is refused (the shop is no longer silently cleared) |
| also offering closed shops, badged | the expense form and the order-import dialog — expenses and placed orders keep running (assistant's reading, from the decisions above) |

✅ Built 2026-11-06 — the prototype is the app: the story-only seam (`closePrototype.tsx`) is gone, the screens call `ShopList` `status`, `ShopClose` and `ShopReopen`; the *TheLive…* stories pin the live Close.

---

## report-filters-offer-closed-shops

> In chat *(owner, 2026-11-06)* — *"A"*, as recommended, to: should the shop filters on the report and list screens also offer closed shops? (Proposed in [context_clarify](./context_clarify.md) §The screens — *"every report and filter: closed shops too, marked closed"* — but not adopted by a decision until now.)

**The verdict.** Every **filter** that picks a shop to read by — Orders, Returns, Order Settlement, Statement Imports, Analytic, Financial Accounts, and any later report — offers **closed shops too, after the open ones, badged *Closed***, so a closed shop's history stays reachable. Forms that **write** new selling still offer open shops only ([a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling)). ⚠ Not built.

✅ Built 2026-11-06 — `ShopSelect asFilter` (closed shops after the open ones, badged; a picked closed shop keeps its badge in the field) on the Orders, Returns, Order Settlement, Statement Imports, Analytic and Financial Accounts filters; the order form and an account's shop link stay open-only.

---

## settlement-and-expense-ask-the-shop-first

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to [critique 6](./context_clarify.md#critique): settlement and expense take a `shop_id` on trust, so team A can open team B's shop settlement account by posting to it first (then B's own posts answer `errWrongTeam`), and an expense stores any shop id. A: both ask `ShopAccessCheck` for the team before opening a shop's settlement account and before storing an expense's shop — another team's or an unknown shop answers NotFound; who in the team may post is unchanged (imports already need a grant, [a-write-needs-a-grant-or-a-manager](#a-write-needs-a-grant-or-a-manager)); B: A plus a grant or a manager for every manual settlement entry and expense naming a shop; C: left on trust.

**The verdict.** Before `settlement_service` opens a shop's settlement account (a row with no order naming a shop) and before `expense_service` stores an expense's `shop_id`, each asks [`ShopAccessCheck`](#one-call-answers-the-shop-and-the-access) scoped to the caller's team ([every-shop-call-is-scoped-to-its-team](#every-shop-call-is-scoped-to-its-team)): a shop that is not the team's, or does not exist, answers **NotFound** and nothing is written. Who in the team may post or spend is unchanged. Supersedes [other-services-keep-a-shop-id-unchecked](#other-services-keep-a-shop-id-unchecked). *(Not asked — the build's: a closed shop still takes money rows, per [a-closed-shop-refuses-only-new-selling](#a-closed-shop-refuses-only-new-selling); an account another team already opened is not re-homed.)* ⛔ Not built — backlog #78.

✅ Built 2026-11-18 — backlog #78. **Settlement:** every shop-addressed row (imported or by hand) asks `ShopAccessCheck` for the caller's team before its transaction (`settlement_v1/shop_primary.go` `askShop`, the existing `ShopPrimary` seam over the shop client); another team's or an unknown shop is NotFound *"shop #N is not one of this team's shops"*, no row and no account — NotFound also wins over `errWrongTeam` when the account already exists under another team (`post_entry.go`). A closed shop is answered and posts; an account opened under another team before the check stays where it is (its shop's own team still meets PermissionDenied, the opener adds nothing new). **Expense:** `ExpenseCreate` asks the shop for a non-zero `shop_id` after the ads-only rule and before the account (`expense_v1/shops.go` `Shops` seam, `cmd/app_development/expense_shops.go` adapter, wire); the same NotFound, nothing stored, a closed shop taken. Tests `post_entry_shop_scope_test.go` (the claim, unknown shop, another team's open account, own shop, not re-homed), `expense_create_shop_test.go`, and over the real `ShopAccessCheck` `cmd/app_development/settlement_shop_scope_test.go` + `expense_shops_test.go` (closed shop taken).

---

## a-shop-has-an-optional-url

> Owner, in chat (2026-12-01): *"is shop have url shop ?"* — none today — then *"B"*: an optional URL on the shop, shown
> on its page AND as a small link on each row of the shops list (my recommendation was A, the page only).

**The verdict.** A shop may carry the link to its storefront on the marketplace. It is optional, and nothing else reads
it: the import still trusts the picked shop ([the-picked-shop-is-trusted-no-platform-ref](#the-picked-shop-is-trusted-no-platform-ref) holds — a link is for a person to open the store, not an identity the system checks).

```
/shops
Nama                Kode     Marketplace  CS utama
Melati Official ↗   MEL-SHP  [Shopee]     (AR) Ani Rahayu      ← ↗ only when the shop has a URL; opens a new tab
                                               @ani

/shops/:id — Detail Toko
Kode         MEL-SHP ⧉
Marketplace  [Shopee]
URL Toko     shopee.co.id/melati.official ↗ ⧉                ← none: —
Deskripsi    —
```

### The spec

| | |
| --- | --- |
| the field | `url` on the shop — empty is none |
| ⚠ *my spec* the rule | optional · up to 500 characters · trimmed · when given, an absolute `http://` or `https://` link with a host — anything else `InvalidArgument` |
| ⚠ *my spec* not checked | not unique (two shops may share a link) · not matched to the marketplace's domain · not searched by the list's search |
| create · edit | `ShopCreate` takes it; `ShopUpdate` writes it only when sent (*absent = leave alone*), sent empty clears it. A closed shop's edit stays refused ([a-closed-shop-locks-all-but-its-grants](#a-closed-shop-locks-all-but-its-grants)) |
| the form | *URL Toko* after Marketplace, placeholder `https://shopee.co.id/nama-toko`, its error under it |
| the shop's page | a *URL Toko* line in Detail Toko, between Marketplace and Deskripsi: the link without its `https://`, opening a new tab, and a copy button; none reads — |
| the list *(owner, B)* | a small ↗ beside the shop's name, only when set; opens the store in a new tab without opening the shop's page; the same on a phone's block |
| what is given up | nothing — a new optional field |

**What it amends** — [a-shop-is-a-name-a-code-and-a-marketplace](#a-shop-is-a-name-a-code-and-a-marketplace) (the record gains `url`);
[a-shops-page-is-two-panels-detail-and-access](../../technical/frontend/shops_decision.md#a-shops-page-is-two-panels-detail-and-access) (Detail Toko gains a line).

**What it does NOT settle** — the link as the shop's identity on the platform (Q5's accepted gaps stay accepted).

⛔ Not built. Today `Shop` (`proto/warehouse/selling/v1/selling.proto` ~62) has no link, and neither has the `shops` table.

✅ Built 2026-12-01 (#206) — `Shop.url` and `ShopCreateRequest.url` / `ShopUpdateRequest.url` (`optional`: absent leaves it, `""` clears it), `max_len: 500` ([selling.proto](../../../proto/warehouse/selling/v1/selling.proto)); `selling_v1/shop_url.go` trims it and refuses anything but an absolute `http://` / `https://` link with a host, up to 500 characters — InvalidArgument; a closed shop's edit is still refused. `shops.url TEXT NOT NULL DEFAULT ''` (`00059_shop_url.sql`), no index, not unique, not searched. Every `Shop` answer carries it (ShopDetail, ShopList, ShopAccessCheck, each write's) through the one converter; `ShopByIds` answers `ShopBasic`, the basic fields only, and does not. Screens: the form's *URL Toko* after Marketplace (`shop-form-url`, its error `shop-form-url-error`, checked before sending; an edit sends it only when it changed), Detail Toko's *URL Toko* line (`shop-detail-url` — `shop-detail-url-link`, `shop-detail-url-copy`; none reads —), the list's ↗ (`shop-url-<code>`, a new tab, never opens the row; the phone's block too). Tests `shop_url_test.go`; stories `Pages/Shops/Shops/StoreLink`, `Pages/Shops/ShopDetail/Details` *URL Toko* · *No link*.
