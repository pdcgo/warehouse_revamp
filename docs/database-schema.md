# Database schema

The authoritative schema is the goose migrations under
`backend/services/<service>/db_migrations/` — this document mirrors them for humans. **Keep it in
sync: any migration that changes the schema updates this file in the same commit** (HARD RULE 3).

Each service owns its own tables. **There are no cross-service foreign keys** — a service refers to
another's rows by an *opaque id* it never joins on (it resolves them over RPC, e.g.
`team_service.TeamByIds`). Those logical links are described in the prose and are not enforced by
the database.

---

## team_service

`backend/services/team_service/db_migrations/`

```mermaid
erDiagram
    teams ||--o| team_infos : "has 1 to 1"
    teams ||--o{ team_former_codes : "the codes it held once, ON DELETE CASCADE (00011)"

    teams {
        bigserial   id          PK
        text        type        "root admin warehouse or selling"
        text        name        "required"
        text        team_code   UK "required unique - a SELLING team's changes through TeamCodeUpdate (#149)"
        text        description
        text        image_url   "compact team picture, empty if none"
        boolean     priority_product "set by Root or the Administrator (TeamPrioritySet) — the team's WHOLE catalogue is priority"
        boolean     research    "a research team (00012, TeamResearchSet) — only its products can be marked Riset"
        boolean     deleted     "soft delete"
        timestamptz created_at
        timestamptz updated_at
    }

    team_infos {
        bigserial   id                  PK
        bigint      team_id             FK "unique, on delete cascade"
        bigint      default_warehouse_id "nullable, the warehouse a SELLING team ships from by default (#145)"
        text        contact_number "no bank — dropped by 00008, a team's bank is a financial account"
        timestamptz created_at
        timestamptz updated_at
    }

    team_former_codes {
        text        team_code  PK "a code the team moved on from - never given to another team"
        bigint      team_id    FK "-> teams(id), ON DELETE CASCADE - team_former_codes_team_idx"
        timestamptz retired_at
    }

```

- **`teams`** — one row per team (a warehouse *is* a team). Root-ness is
  structural: `CHECK ((type = 'root') = (id = 1))` ties `id = 1` and `type = 'root'` together so the
  hardcoded root-team scope in the access interceptor can never drift from the data. Indexes:
  `UNIQUE (team_code)`, a partial `(type) WHERE deleted = FALSE`, a partial
  `(id) WHERE priority_product AND NOT deleted`, and a partial `(id) WHERE research AND NOT deleted` (00012).
  - **`priority_product`** — the priority-product feature, set by **Root or the Administrator**, applying to the team's
    **whole catalogue**: every product it owns is a priority product to everybody discovering products.
    It backs the product picker's *Priority Product* tab and Discover's *Prioritas* chip.

    On the **team** rather than on each product, because the decision is about a team — one write,
    and automatically true of everything the team adds later, with no backfill when a team is granted
    the feature. In **`teams`** rather than `team_infos` for a policy reason, not a layout one:
    `TeamInfoUpdate` is callable by `ROLE_SELLING_OWNER`, so a capability granted by root must not live
    in a message a team owner can write, or a team could grant itself the feature.

    ⚠ **`product_service` never reads this column** — it cannot, because `teams` belongs to
    `team_service` and cross-service joins are forbidden (HARD RULE 3). The caller reads the priority
    **team ids** from `TeamList(filter.priority_product_only)` and passes them to `ProductDiscover` as
    `owner_team_ids` / `exclude_owner_team_ids`, so `product_service` filters by ids it was handed and
    never learns what "priority" means. One flag, one owner, two independent schemas. Discover's own
    *division* chips read the same ids through the composition root (`product_team_marks.go`, below).

    **Set through `TeamPrioritySet`** (backlog #342,
    [an-administrator-marks-a-team-prioritas](technical/frontend/products_decision.md#an-administrator-marks-a-team-prioritas)):
    Root and the Administrator only, unscoped, selling teams only; one conditional `UPDATE … WHERE priority_product <>
    <value>`, so the mark the team has already writes nothing and a change moves `updated_at`, as every team edit does.
  - **`research`** (`00012`, backlog #342,
    [a-research-team-marks-its-research-products](technical/frontend/products_decision.md#a-research-team-marks-its-research-products))
    — a research team: only its products can be marked *Riset* (`products.research`, below), and a product reads Riset
    only while its team is one — switched off, the products keep their marks stored and none reads as Riset. Set through
    `TeamResearchSet`, `TeamPrioritySet`'s policy and rules; in `teams`, never `team_infos`, for `priority_product`'s
    reason. `product_service` reads the research team ids through `TeamList(filter.research_only)` at the composition
    root, never this column.
- **`team_infos`** — 1:1 with `teams` (`UNIQUE (team_id)`, which is what makes `TeamInfoUpdate` a
  real `ON CONFLICT` upsert).
  - **No return warehouse and no return user (00009).** The return warehouse is the order context's
    `team_return_configurations` (selling_service, below), which order create reads without calling
    this service; the return user was read by nothing. Both columns were dropped, not copied — nothing
    had read them.
  - **`default_warehouse_id`** (#145) — the warehouse a SELLING team ships from by default. Every
    order must name a warehouse (#72), and a team almost always ships from the same building, so this
    is that answer held once rather than asked every time.
    It is a **default, not a rule**: the order form pre-fills an *untouched* field with it, the person
    may still choose another, and the server keeps refusing an order that names none. A server-side
    fallback would quietly undo that refusal — which exists so a warehouse-less order cannot reach the
    database at all.
- **`team_former_codes`** (`00011`, backlog #149) — the codes a team **once held**
  ([a-team-code-change-recomposes-its-product-codes](business/product/context_decision.md#a-team-code-change-recomposes-its-product-codes)):
  a selling team's code can be edited (`TeamCodeUpdate`, which recomposes its products in the same transaction), and the
  code it moved on from stays taken — *a team code once used is never given to another team*, so an old sticker can
  only mean this team's product. `TeamCreate` and `TeamCodeUpdate` refuse a code another team holds (`teams.team_code`)
  or once held (here), naming that team; the team may take its OWN former code back, and its row then leaves this table
  (the code is current again — a code is never current and former at once). Keyed by the code; `team_former_codes_team_idx
  (team_id)` serves `team_v1.FormerCodesOf`, the `san product recompose-codes` guard and `san seed`'s team lookup.
- **`warehouse_infos`** — ⛔ **dropped** (`00010`): the warehouse profile moved to warehouse_service
  ([the-warehouse-profile-lives-in-warehouse-service](business/teams/warehouse/context_decision.md#the-warehouse-profile-lives-in-warehouse-service)).

---

## user_service

`backend/services/user_service/db_migrations/`

```mermaid
erDiagram
    users ||--o{ user_team_roles : "member of"
    users ||--o{ team_member_logs : "whose membership changed"
    users |o--o{ team_member_logs : "who changed it"
    users ||--o{ agent_credentials : "connected an AI agent"
    users ||--o{ agent_oauth_codes : "allowed an agent"
    agent_oauth_clients ||--o{ agent_oauth_codes : "client_id, no FK"
    agent_oauth_clients ||--o{ agent_credentials : "client_id, no FK"

    users {
        bigserial   id                  PK
        text        name
        text        username            UK "unique on lower, required"
        text        password            "bcrypt hash, empty means cannot log in"
        text        email               UK "unique on lower when set"
        text        phone_number        UK "+ and country code, unique when set"
        boolean     is_suspended        "default false"
        text        avatar_url          "profile picture thumbnail url"
        timestamptz last_password_reset "nullable"
        timestamptz erased_at           "nullable, set once by UserErase"
        timestamptz created_at
        timestamptz updated_at
    }

    user_team_roles {
        bigserial   id         PK
        bigint      team_id    "opaque cross-service id, no FK to teams"
        bigint      user_id    FK "on delete cascade"
        bigint      role       "role_base.v1.Role enum number"
        timestamptz created_at
        timestamptz updated_at
    }

    team_member_logs {
        bigserial   id            PK
        bigint      team_id       "opaque cross-service id, no FK to teams"
        bigint      actor_user_id FK "nullable, null when actor_agent is set"
        text        actor_agent   "a tools/san developer, else empty"
        bigint      user_id       FK
        smallint    action        "1 add, 2 change role, 3 remove"
        bigint      role_before   "0 before an add"
        bigint      role_after    "0 after a removal"
        boolean     is_override   "Root or the Administrator, not a member"
        timestamptz created_at
    }

    agent_oauth_clients {
        bigserial   id            PK
        text        client_id     UK "agent_ + random"
        text        client_name   "what the agent calls itself"
        jsonb       redirect_uris "exact match only"
        timestamptz created_at
    }

    agent_oauth_codes {
        bigserial   id             PK
        text        code_hash      UK "SHA-256, the code is never stored"
        text        client_id
        bigint      user_id        FK
        bigint      team_id        "opaque, 0 = every team"
        text        name
        text        redirect_uri
        text        code_challenge "PKCE S256"
        timestamptz expires_at     "5 minutes"
        timestamptz used_at        "spent once"
        timestamptz created_at
    }

    agent_credentials {
        bigserial   id           PK
        text        token_hash   UK "SHA-256, the bearer is never stored"
        bigint      user_id      FK
        bigint      team_id      "opaque, 0 = every team"
        text        name         "named by the person"
        text        client_id
        text        client_name
        timestamptz created_at
        timestamptz expires_at   "90 days"
        timestamptz last_used_at "stamped at most once a minute"
        timestamptz revoked_at
    }

    team_agent_policies {
        bigint      team_id             PK "opaque"
        boolean     members_may_connect "CS and staff, off by default"
        bigint      updated_by_user_id  FK
        timestamptz updated_at
        boolean     is_override         "the last setter was Root or the Administrator, not a member (00012)"
    }
```

- **`users`** — the identity table. An empty `password` is a deliberate "cannot log in" marker
  (bcrypt never matches an empty hash), used by the seeded root account until a password is set.
  Case-insensitive uniqueness on both `username` and (non-empty) `email`. `erased_at` marks an account erased on
  request ([an-erased-account-is-final](business/user/context_decision.md#an-erased-account-is-final)): set once, never
  cleared, and a CHECK (`users_erased_is_suspended`) keeps such an account suspended for good. `phone_number` is
  stored in ONE form, `+` and the country code (`+6281234567890`), and **unique when set** — `users_phone_unique` (`00008`)
  ([a-phone-is-saved-in-international-form](business/user/context_decision.md#a-phone-is-saved-in-international-form),
  [a-phone-or-email-belongs-to-one-account](business/user/context_decision.md#a-phone-or-email-belongs-to-one-account)). The
  handlers write that form (`normalizePhone`); `00008` rewrote the stored ones with `user_phone_international(text)`, its
  SQL twin, which stays for that test. A number it could not read was left as it was. `00007`'s `user_phone_key` and its
  index are dropped by `00008`.
- **`user_team_roles`** — a user's role within a team. `role` stores the raw proto `Role` enum
  *number* (not a Postgres enum — proto enums are open). `UNIQUE (team_id, user_id)` is load-bearing:
  the authorization read takes one row, and it is what makes `TeamUserUpdate` an upsert. `team_id`
  is opaque — **no FK to `team_service.teams`** (that would couple the two services' databases);
  team display data is resolved over RPC, never joined. Its `alias` column was dropped in `00009`
  ([a-user-is-name-username-email-phone-and-photo](business/user/context_decision.md#a-user-is-name-username-email-phone-and-photo)).
- **`team_member_logs`** — the membership log
  ([every-role-change-is-logged](business/user/context_decision.md#every-role-change-is-logged)): one row per add,
  role change and removal, written in the **same transaction** as the `user_team_roles` change, so a membership
  never changes without its row. **Append-only** — never updated, never deleted. A CHECK makes each row a real
  change (an add has no role before it, a removal none after, a role change two different roles); nothing
  changing writes nothing. Read newest first per team, and per person within a team — indexes
  `(team_id, id DESC)` and `(team_id, user_id, id DESC)`.
- **`agent_oauth_clients`, `agent_oauth_codes`, `agent_credentials`, `team_agent_policies`** (`00011`) — the AI
  agents a person connects to read through the MCP ([our-server-hosts-the-mcp](business/mcp/context_decision.md#our-server-hosts-the-mcp)).
  A **client** is an agent that registered itself (RFC 7591) — public, no secret, PKCE instead; its redirects match
  **exactly**. A **code** is the connect page's one-time grant — 5 minutes, spent by the `UPDATE … WHERE used_at IS NULL`
  that reads it, so a code mints one credential. A **credential** is the agent's own
  ([an-agent-gets-its-own-team-credential](business/mcp/context_decision.md#an-agent-gets-its-own-team-credential)) — named, one team or every team
  (`team_id = 0`, root's, [a-roots-agent-reads-every-team](business/mcp/context_decision.md#a-roots-agent-reads-every-team)), 90 days, revoked one by
  one; codes and bearers are kept as SHA-256 only. Indexed `(user_id, id DESC)` for /profile and `(team_id, id DESC)` for
  the owner's list. **`team_agent_policies`** is the owner's switch for CS and staff
  ([the-owner-decides-who-connects-an-agent](business/mcp/context_decision.md#the-owner-decides-who-connects-an-agent)) — no row reads as off.
- **`is_override`** — Root or the Administrator wrote it inside a team they hold no role in
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
  `team_member_logs` has it from `00005`; `team_agent_policies` from `00012`, where it follows the last setter as
  `updated_by_user_id` does. Every service stamps the same answer, `san_auth.IsOverride`: a person, a scoped request, and
  no role in that team. Rows from before the column read false. `agent_credentials` is not stamped — `AgentConnect` is
  unscoped (team `0` is "every team"), so there is no team for the rule to read.

---

## shipment_service

`backend/services/shipment_service/db_migrations/` — design: [business/shipment/context_decision.md](business/shipment/context_decision.md)

```mermaid
erDiagram
    shipment_channels {
        bigserial   id         PK "what an order's shipment_channel_id holds"
        text        code       UK "unique over ALL rows, deleted included — never changes, CHECK a-z 0-9 _"
        text        name       "required, display label"
        text        desc       "default empty"
        boolean     is_deleted "default false — soft delete"
        timestamptz created_at
        timestamptz updated_at "set on edit, delete, restore"
        text        tracking_url "default empty = none — https, holds {resi}, CHECK"
        text        biteship_courier_code "00004 - the code Biteship knows the courier by, default empty = not trackable, CHECK a-z 0-9 _ up to 50"
    }
    shipment_trackings {
        bigserial   id           PK
        text        courier_code "a channel's biteship_courier_code - UNIQUE with resi"
        text        resi         "trimmed, case kept - UNIQUE with courier_code"
        text        status       "Biteship's latest status, snake_case"
        text        link         "Biteship's link to the courier page, default empty"
        jsonb       history      "the events as Biteship sent them - at, status, note - default empty array"
        timestamptz read_at      "when Biteship answered - the 30-minute window counts from it"
        timestamptz created_at
        timestamptz updated_at
    }
    shipment_channels ||..o{ shipment_trackings : "biteship_courier_code = courier_code, no FK"
```

- **`shipment_channels`** — the courier catalogue, one row per COURIER (never courier + service level).
  Seeded with `jne`, `jnt`, `sicepat` (00001) and `spx`, `grabexpress`, `jntcargo`, `idexpress`, `lex`, `anteraja`,
  `gosend`, `pos` (00002, the-channels-are-what-orders-ship-by), because it must exist in production too.
  Curated by root only. No relations — it stands alone; other services hold its `id` (or, until the
  order redesign, its `code`) with no FK.
- **The unique index on `code` is PLAIN, not partial.** A deleted channel keeps its code, and creating
  that code again is refused in favour of restore — a partial index would let a second `jne` split the
  orders and the third-party app's mapping between two ids.
- **`tracking_url`** (00003, [the-tracking-link-prototype-is-accepted](business/shipment/context_decision.md#the-tracking-link-prototype-is-accepted))
  — the courier's own tracking page, `{resi}` where the number goes; `''` = none (the order's resi stays copy-only).
  CHECK `shipment_channels_tracking_url_shape`: `''`, or starting `https://` (any case) AND holding `{resi}`
  ([a-tracking-link-must-carry-the-resi](business/shipment/context_decision.md#a-tracking-link-must-carry-the-resi)); the
  handler also refuses a link that is no address. No backfill — every courier starts with none, root types each.
- **`biteship_courier_code`** (00004, [an-orders-tracking-is-read-through-biteship](business/shipment/context_decision.md#an-orders-tracking-is-read-through-biteship))
  — the code Biteship knows the courier by; `''` = Biteship cannot track it (its orders keep the link only). Seeded by
  the migration, deleted rows included: `jne`, `jnt`, `sicepat`, `anteraja`, `idexpress`, `pos`, `jntcargo` under the
  same code, `gosend` → `gojek`, `grabexpress` → `grab`; `spx`, `lex` and every other row `''`. CHECK
  `shipment_channels_biteship_courier_code_shape`: lower-case letters, digits and `_`, up to 50. Root keeps it.
- **`shipment_trackings`** (00004) — Biteship's last answer for one courier code + resi, and when it was read: a copy
  read in the last 30 minutes, or one whose status is final, answers `ShipmentTrackingGet` without a lookup. UNIQUE
  `shipment_trackings_courier_resi_key (courier_code, resi)` is both the read's one lookup and the upsert's `ON
  CONFLICT` target, so two opens at the same second leave one row. Keyed by the Biteship CODE, not the channel id — no
  FK; two channels mapped to one code share a copy. `history` is a JSON array, `[]` when empty, read with its line and
  never searched. Grows with every resi looked up (one row each); nothing deletes it yet.

## shipping_service — REMOVED

⚠ **The service is gone; its TABLE is not.** `shipping_service` was replaced by `shipment_service` on
2026-09-16 — see [the-old-catalogue-bridges-by-code](business/shipment/context_decision.md#the-old-catalogue-bridges-by-code).
No drop migration was written: one service's migration never touches another's table (HARD RULE 3), so
an existing database keeps an unused `shippings` table and `shipping_service_version`, and a fresh one
never creates them. Rows that still store a courier code outside the new seed (`anteraja`, `tiki`, …)
render as the raw code until root creates that channel.

---

## product_service

`backend/services/product_service/db_migrations/`

```mermaid
erDiagram
    products ||--o{ product_images : "product_id"
    bundles ||--o{ bundle_products : "bundle_id"
    products ||--o{ bundle_products : "product_id"
    products ||--o{ product_tag_links : "product_id, ON DELETE CASCADE (00010)"
    product_tags ||--o{ product_tag_links : "tag_id, ON DELETE CASCADE (00010)"
    products ||--o{ product_logs : "product_id, ON DELETE CASCADE (00011)"
    products ||--o{ product_reprint_waits : "product_id, ON DELETE CASCADE (00011)"

    products {
        bigserial   id                          PK
        bigint      team_id                     "owning team, opaque cross-service id, no FK"
        text        product_code                "composed on write, team_code-part, UNIQUE over every row (00008)"
        text        name                        "required"
        text        description
        bigint      category_id                 "required on write, opaque cross-service id, no FK"
        text        default_image_url           "denormalised cover, mirrors images[0]"
        text        default_image_thumbnail_url "denormalised cover thumbnail"
        int         cross_markup_bps            "CROSS: markup another team pays over our cost, basis points (1250 = 12.50%), 0 = none"
        boolean     cross_locked                "CROSS: true = ours only, absent from ProductDiscover so no other team can order it"
        int         reserved_stock              "hold-back buffer in units, available = on_hand - reserved_stock, 0 = none"
        boolean     research                    "the product's own Riset switch (00014) - reads Riset only while its team is a research team"
        boolean     archived                     "out of the list and the pickers, still read by id (00007, was deleted)"
        timestamptz created_at
        timestamptz updated_at
    }

    product_images {
        bigserial   id            PK
        bigint      product_id    FK "-> products(id), ON DELETE CASCADE"
        text        url           "required, public URL from document_service"
        text        thumbnail_url "best-effort thumbnail"
        int         position      "gallery order, 0 = cover"
        timestamptz created_at
        timestamptz updated_at
    }

    bundles {
        bigserial   id                 PK
        bigint      team_id            "owning selling team, opaque cross-service id, no FK"
        text        name               "required, MAY REPEAT within a team"
        text        description
        bigint      created_by_user_id "who made it, user_service id, no FK"
        boolean     is_override        "the maker was Root or the Administrator, not a member (00009)"
        timestamptz created_at
        timestamptz updated_at
    }

    bundle_products {
        bigserial id         PK
        bigint    bundle_id  FK "-> bundles(id), ON DELETE CASCADE"
        bigint    product_id FK "-> products(id)"
        int       quantity   "units in ONE bundle, 1 to 9999"
    }

    product_tags {
        bigserial   id                     PK
        text        name                   "the products' ONE list: unique on lower(name); trimmed, inner spaces folded (CHECK), at most 60"
        text        type                   "system / custom - CHECK"
        text        app_task               "the app's task owning a SYSTEM tag; '' otherwise - unique where set, only on system (CHECK)"
        bigint      created_by_user_id     "0 = the migration / the app"
        boolean     created_by_is_override
        timestamptz created_at
        timestamptz updated_at             "a rename"
    }

    product_tag_links {
        bigint      product_id           PK "FK products"
        bigint      tag_id               PK "FK product_tags - also product_tag_links_tag_idx (tag_id, product_id)"
        bigint      added_by_user_id     "who put it on; 0 = the app"
        boolean     added_by_is_override "Root or the Administrator from outside"
        timestamptz added_at
    }

    product_logs {
        bigserial   id          PK
        bigint      product_id  FK "-> products(id), ON DELETE CASCADE - product_logs_product_idx (product_id, id DESC)"
        text        kind        "code_changed or updated (00013) - product_logs_kind_shape_check"
        text        old_code    "code_changed: the code it carried, whole - product_logs_old_code_idx (lower(old_code)) (00012); updated: empty"
        text        new_code    "code_changed: the code it took, whole; updated: empty"
        bigint      actor_id    "who changed the team code or saved the edit, user_service id, no FK; 0 = none recorded"
        boolean     is_override "Root or the Administrator from outside - always true on an updated line"
        jsonb       changes     "updated: each changed field, field + old + new, never empty; code_changed: [] (00013)"
        timestamptz created_at
    }

    product_reprint_waits {
        bigint      product_id   PK "FK products, ON DELETE CASCADE"
        bigint      warehouse_id PK "a warehouse team, opaque cross-service id, no FK - product_reprint_waits_warehouse_idx"
        timestamptz since
    }
```

- **`products`** — a team's catalogue items. Every RPC is team-scoped (`team_id` carries
  `use_scope`), so a product is only ever reachable within its owning team. **`product_code`** (00008, renamed from
  `sku`) is the product's one code, **composed on write**: the team sends its part and product_service stores
  `<team_code>-<part>`, the team code read from team_service ([the-field-is-product-code-composed-on-write](business/product/context_decision.md#the-field-is-product-code-composed-on-write)).
  It is **unique over every row** (`products_product_code_unique`) — an archived product keeps its code, so Unarchive
  cannot collide; only a Delete, of a never-used product, frees one. 00008 replaced the partial per-team index
  `(team_id, sku) WHERE archived = FALSE`, suffixing `-<id>` onto every row but the oldest of a code two rows shared,
  and `san product recompose-codes` puts each team's code in front of the rows written before. **`archived`** (00007, renamed from `deleted`): a product
  with any HISTORY — a stock movement, an order line, a restock line — is archived, never deleted; one with none is
  removed for good by `ProductDelete` ([a-used-product-is-archived-never-deleted](business/product/context_decision.md#a-used-product-is-archived-never-deleted)). `team_id` is opaque — no FK to
  `team_service.teams`. `category_id` is likewise an **opaque cross-service id** (a `category_service`
  node, no FK); it is **required on write** (the handler rejects 0), `DEFAULT 0` only so pre-existing
  rows survive the migration. `default_image_url` / `default_image_thumbnail_url` are the
  **denormalised cover** (mirror of the first `product_images` row) so a list renders a picture
  without a join.
  **`research`** (`00014`, backlog #342,
  [a-research-team-marks-its-research-products](technical/frontend/products_decision.md#a-research-team-marks-its-research-products))
  is the product's own *Riset* switch, set through `ProductUpdate` (its roles) and only CHANGED while its team is a
  research team (`teams.research`, read from team_service at the write); a team switched off keeps the marks stored.
  It is never the product's division: Discover computes that from it and the team marks the composition root hands
  over — Prioritas `team_id = ANY(<priority teams>)`, Riset `research AND team_id = ANY(<research teams>)`, Umum
  neither — on `products_team_active_idx`; no index of its own (a partial index on the marked rows, measured in
  `discover_division_perf_test.go` with and without in one process, gained −1.7 ms in one run and nothing in a second).
- **`product_images`** — a product's gallery, **up to 5** (enforced by the handler + proto, not the
  DB), ordered by `position` (0 = cover). `url`/`thumbnail_url` are produced by the two-phase
  `document_service` upload (resource type `PRODUCT_IMAGE`, served at a stable public URL) and stored
  verbatim. `ProductUpdate` replaces the whole set when its `images` wrapper is present. `ON DELETE
  CASCADE` covers `ProductDelete`, which removes only a never-used product; an archived one keeps its images.
- **`bundles`** (`00006`) — a selling team's **picking recipes** ([product_bundle.md](business/product/product_bundle.md)):
  no stock, no price. The name **may repeat** within a team, so there is no unique index on it. A bundle is
  **hard-deleted**, because no order refers to one — the order form expands it into product lines and keeps no link
  back. `bundles_team_updated_idx (team_id, updated_at DESC, id DESC)` serves BundleList's default order.
  **`is_override`** (`00009`) is set once at create, beside the creator: Root or the Administrator made it inside a team
  they hold no role in ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
- **`bundle_products`** — one product per bundle and how many go into one bundle: `UNIQUE (bundle_id, product_id)`,
  `CHECK (quantity BETWEEN 1 AND 9999)`. Whose product it is comes from `products.team_id` — **no copy** on the line.
  `product_id` is a real FK (same service); a product is only ever archived, so the FK never blocks, and an archived
  product's line keeps naming it. `bundle_products_product_idx (product_id)` serves the search's join.
- **`product_tags`** (`00010`, backlog #147) — **the products' own tag list**
  ([products-have-their-own-tag-list](business/product/context_decision.md#products-have-their-own-tag-list)), apart
  from the orders' (`order_tags`) and the restocks' (`tags`): one list for every team, the same rules —
  `product_tags_name_key ON product_tags (lower(name))` makes a name one tag (a create is `INSERT … ON CONFLICT
  ((lower(name))) DO NOTHING`, then the holder is read; a rename onto a taken name is AlreadyExists), and the name's
  shape is a CHECK. **`need_reprint_code`** is seeded by `00010` with `app_task` `product.code.reprint`
  (`product_tags_app_task_key`), found by its task, never by name, and locked for everyone — the app puts it on and
  takes it off (backlog #149, #151).
- **`product_tag_links`** — the pair is the key, so a tag is on a product once and a second put-on is no change
  (`ON CONFLICT DO NOTHING`). Its PK leads with `product_id` (a page's tags in one read; the lists' `EXISTS (…
  l.tag_id = ANY(…))` filter, ANY of — never a duplicated row); `product_tag_links_tag_idx (tag_id, product_id)` serves a
  rare tag's filter, the admins' per-tag count and the delete's take-off. Both FKs cascade: a tag delete takes it off
  every product, a `ProductDelete` (a never-used product) takes its links. A put-on holds the product and the tag `FOR
  KEY SHARE`, so neither delete can slip between its check and its link (`product_tags_race_test.go`). No trail rows.
- **`product_logs`** (`00011`, backlog #149) — a product's **history**, one line per change, append-only: today
  `code_changed`, written for every product a team code change recomposes (`ABC-SHOE-42` → `XYZ-SHOE-42`, archived
  ones too), with who changed it and whether they were an override
  ([a-team-code-change-recomposes-its-product-codes](business/product/context_decision.md#a-team-code-change-recomposes-its-product-codes)).
  `ProductLogList` reads it newest first, paged, by `product_logs_product_idx (product_id, id DESC)`; `old_code` is the
  product's FORMER code: the pick pages' item scan takes it (`ProductCodesByIds`, #152) and the product search finds
  it whole (`lower(old_code) = lower(q)`, by `product_logs_old_code_idx (lower(old_code))` — `00012`, a pure index,
  [the audit](../audits/services/product_service/performances/ProductList.md)). `ProductDelete` (a never-used product)
  takes its lines by the cascade.
  Since `00013` (backlog #179 part B,
  [a-root-edit-of-a-product-writes-a-riwayat-line](business/product/context_decision.md#a-root-edit-of-a-product-writes-a-riwayat-line))
  a second kind, `updated`: `ProductUpdate` called by Root or the Administrator from OUTSIDE the team
  (`san_auth.IsOverride`) writes one in the edit's own transaction when something changed — `changes` holds each changed
  field (`product_code`, `name`, `description`, `category`, `images`, `cross_markup`, `cross_locked`, `reserved_stock`,
  `research` — #342) with
  its old and new value as text (ids, basis points and units in decimal, a lock as true/false), the description and the
  pictures named only (both empty); the codes are empty and `is_override` true. The team's own edits write none. ⚠ Build
  detail: the changes are a JSONB array ON the line, not a child table — only ever read with it (the page read above),
  never searched or joined. One shape CHECK per kind replaces the column CHECKs: a `code_changed` line needs both codes
  and `changes = []`; an `updated` line no codes and a non-empty array — so a code correction never reads as a former code
  (every former-code read keeps `kind = 'code_changed'`).
- **`product_reprint_waits`** (`00011`) — one row per (product, warehouse) whose shelves held units of the product at the
  change (`product_placements.stock_count > 0`, read from inventory in the same transaction): its printed stickers no
  longer match the code. While a product has a row, it carries `need_reprint_code`; #151's reprint deletes a warehouse's
  row and the tag comes off with the last. A product on no shelf gets no row and no tag. A second change before the
  reprint re-sets the rows to the warehouses holding stock then. `product_reprint_waits_warehouse_idx (warehouse_id,
  product_id)` is #151's per-warehouse list and count.
  **Built 2026-11-27 (#151):** inventory's `ProductReprintRecord` deletes the printing warehouse's rows for the products
  printed with their LIVE code, then takes `need_reprint_code` off each that has no row left (`NOT EXISTS`, same
  transaction); a transfer accepted while a product still has a row adds the receiving warehouse's (`INSERT … SELECT …
  ON CONFLICT DO NOTHING`, only for lines that shelved units). Every writer of the rows — the code change, the record,
  the arrival — takes the owning team's product-code advisory lock first, so they serialize per team. No migration.

---

## selling_service

`backend/services/selling_service/db_migrations/`

```mermaid
erDiagram
    shops ||--o{ shop_users : "shop_id"
    shops ||--o{ orders : "shop_id"
    orders ||--|| order_addresses : "order_id, exactly one"
    orders ||--o{ order_items : "order_id"
    orders ||--o{ order_timeline_logs : "order_id"
    orders ||--o{ order_tag_links : "order_id, ON DELETE CASCADE (00055)"
    order_tags ||--o{ order_tag_links : "tag_id, ON DELETE CASCADE (00055)"
    order_drafts ||--|| order_draft_addresses : "order_draft_id, exactly one"
    order_drafts ||--o{ order_draft_items : "draft_id"
    team_return_configurations
    product_return_maps

    shops {
        bigserial   id          PK
        bigint      team_id     "owning SELLING team, opaque cross-service id, no FK"
        text        name        "required"
        text        shop_code   "required, unique per team among OPEN shops (00043)"
        text        marketplace "Marketplace enum as text (shopee, tokopedia, …); no CHECK"
        text        description
        text        url         "the storefront's link, '' = none (00059)"
        text        status      "open or closed - CHECK; replaced deleted (00043)"
        timestamptz closed_at   "set exactly while closed - CHECK"
        timestamptz created_at
        timestamptz updated_at
    }

    shop_users {
        bigserial   id         PK
        bigint      shop_id    FK "-> shops(id), ON DELETE CASCADE"
        bigint      user_id    "opaque user_service id, no FK, indexed (user_id, shop_id) (00039)"
        boolean     is_primary "the shop's primary CS, at most one per shop, partial unique (00014)"
        timestamptz created_at
    }

    orders {
        bigserial   id               PK
        bigint      team_id          "owning SELLING team, opaque, no FK"
        bigint      shop_id          FK "-> shops(id)"
        text        status           "OrderStatus as text, twelve: the eleven of 00015 and picked (00066) — default pending; no CHECK"
        text        buyer_username   "the buyer's marketplace username (00021), trimmed. Optional — '' = none, NOT NULL. The customer and the address are its order_addresses row since 00045"
        bigint      shipment_channel_id "the COURIER - an opaque shipment_service channel id, no FK, nothing else about it stored (00044, shipment-channel-is-an-id-into-shipment-service). Required at create, checked in code (no-order-without-a-courier). 0 only on a dev row from before 00044 - shipping_code dropped, no fill"
        double      goods_cost         "the owner's goods_cost - sum of the lines' frozen total, a borrowed line WITH its markup; the warehouse fee's basis. Exact, never rounded; 0 = unknown, not free (cogs until 00027). A double since 00042"
        double      total_cost         "the owner's total_cost - goods_cost + warehouse_fee, frozen at create (00027). Unrounded, CHECK >= 0; back-filled with a NULL fee as 0"
        double      platform_total     "the owner's platform_total - what the buyer paid on the platform (marketplace_total until 00026). Required at placement since 00022, checked in code; 0 only before that. A double since 00041, frozen exact at placement"
        double      income_sub_total   "the marketplace's income breakdown (00065) - its subtotal, Shopee's Subtotal Pesanan, the order's Harga jual once set. Kept from its draft at create (the draft row as its DELETE RETURNING read it). NULL = none - CHECK orders_income_breakdown_whole with the two below"
        double      income_total       "what the marketplace says it will pay out (00065) - Shopee's ESCROW_AMOUNT. income_sub_total + the deductions' amounts = it, checked at the push. NULL with the other two"
        jsonb       income_deductions  "the breakdown's lines (00065) - an array of name, code, signed amount in the marketplace's order. NULL with the other two, an empty array = a breakdown with no line"
        text        order_external_ref_id "the MARKETPLACE'S own id for this order, verbatim; '' = none. Indexed with team_id for the statement lookup (00014). NOT unique — a duplicate is warned by the order form, never refused (a-duplicate-ref-is-warned-not-refused)"
        text        idempotency_key     "UK - the key the submit that created it minted (00035). NOT NULL, UNIQUE. Older dev rows filled as order:id. The key its stock take is filed under"
        bigint      transaction_id      "the inventory transaction its stock take wrote (00036) - no FK, another service's id. NULL = none recorded, no backfill"
        bigint      return_transaction_id "the inventory return transaction its accepted return was put back on the shelf in (00049) - no FK, another service's id. NULL = not accepted back, no backfill. Partial index orders_return_transaction_idx on the non-NULLs (00050)"
        timestamptz settlement_opened_at "when its settlement account opened (00040) - stamped once by settlement in-process at the first initial_total. NULL = NOT YET. Partial index orders_settlement_not_opened_idx on the NULLs"
        timestamptz label_printed_at   "when the print page's Print last put its label in a PDF (00054) - OrderLabels record_print, included orders only. NULL = never printed there; no backfill"
        timestamptz receipt_changed_at "when Edit Resi last changed its number or file (00054). NULL = never. After label_printed_at, on pending/processed/picked/packed = Cetak ulang label (partial index orders_reprint_label_idx, recreated by 00057 and 00066)"
        bigint      created_by_user_id  "who created it — from the TOKEN at placement, never the request (00013). settlement copies it onto the account; 0 = not recorded"
        boolean     is_override         "the creator was Root or the Administrator, not a member - set at placement, never updated (00033)"
        text        receipt_document_id "the shipping receipt — an opaque document_service id, no FK; '' = none"
        text        receipt_filename    "snapshot of what the receipt was called when attached"
        text        receipt_mime_type   "image/* or application/pdf — how to render it without fetching it"
        text        receipt             "the TRACKING NUMBER printed on that slip (00018), verbatim — the owner's orders.receipt, Order.receipt_code on the wire. '' = not recorded. Searched with ILIKE through the GIN trigram index orders_ref_receipt_trgm_idx (00048)"
        double      warehouse_fee       "the warehouse's fee, FROZEN at create from WarehouseFeeCalculate on goods_cost (00019, step 3 of the-flat-rate-is-dropped-last). Unrounded. NULL = never priced, placed before 00019. 0 = a warehouse charging nothing. CHECK >= 0"
        timestamptz platform_created_at        "when the BUYER ordered on the storefront (00020) — required at placement, checked in code. NULL only before 00020"
        timestamptz platform_shipment_deadline "the marketplace's own ship-by time, its kirim sebelum (00020). Optional, NULL = none"
        timestamptz created_at
        timestamptz updated_at
    }

    order_addresses {
        bigserial   id             PK
        bigint      order_id       FK "-> orders(id), ON DELETE CASCADE, UNIQUE (order_addresses_order_unique) - exactly one per order, written in its transaction (00045)"
        text        customer_name  "required - CHECK order_addresses_customer_present, moved from orders_customer_present. Searched with ILIKE through the GIN trigram index order_addresses_customer_trgm_idx (customer_name, customer_phone) (00048)"
        text        customer_phone
        text        provinsi_name  "NAMES ONLY (an-address-is-plain-names) - no region codes kept"
        text        kabupaten_name
        text        kecamatan_name
        text        desa_name
        text        postal_code    "as chosen in the picker - kode_pos until 00045, still kode_pos on the wire"
        text        address_line   "jalan, no. rumah, RT/RW - free text"
        timestamptz created_at
        timestamptz updated_at
    }

    order_items {
        bigserial   id         PK
        bigint      order_id   FK "-> orders(id), ON DELETE CASCADE"
        bigint      product_id "opaque product_service id, no FK"
        text        product_code "snapshot at order time, sku until 00032"
        text        name       "snapshot"
        int         quantity   ">= 1"
        double      unit_cost     "the owner's unit_cost - the take's drawn cost per unit, frozen exact (#74); server-set, 0 = unknown. A double since 00042"
        double      total         "the owner's total - the line's FROZEN total as the take priced it, goods plus the product's own markup (00023). Unrounded, CHECK >= 0. NULL = never frozen, placed before 00023"
        double      unit_cost_with_markup "the owner's unit_cost_with_markup - one unit after the owner's markup, as the take returned it; the unit cost on an own line (00025). Unrounded, CHECK >= 0. NULL = never frozen"
        double      markup_total  "the owner's markup_total - what the markup added, total minus the drawn cost; 0 on an own line (00025). Unrounded, CHECK >= 0. NULL = never frozen"
        timestamptz created_at
    }

    order_timeline_logs {
        bigserial   id         PK
        bigint      order_id   FK "-> orders(id), ON DELETE CASCADE"
        text        status     "OrderStatus as text, the status moved into; '' = a NOTE row, no move (00017, a-note-is-a-timeline-row)"
        text        note       "why a move needed a reason, or the note itself - the order's only notes since 00029 dropped orders.note"
        text        from       "warehouse or selling — the side that wrote it; quoted, an SQL keyword"
        bigint      actor_id   "who wrote it — opaque user_service id, no FK; 0 = not recorded"
        boolean     is_override "the actor was Root or the Administrator, not a member of the scoped team (00033)"
        bigint      accepting_warehouse_id "the warehouse that accepted the return - on the return_completed row only, 0 elsewhere; opaque, no FK (00034)"
        boolean     forced     "Paksa Dikemas - the warehouse moved processed to packed without the item scan; true on such a packed row only (00058)"
        timestamptz created_at "when it happened — the row is written at that moment"
    }

    order_drafts {
        bigserial   id             PK
        bigint      team_id        "the scope, carries use_scope"
        bigint      author_user_id "personal — only the author lists it; opaque, no FK"
        boolean     is_override    "the author pushed it as Root or the Administrator, not a member - follows the push (00033)"
        text        source         "which app pushed it"
        text        external_id    "the marketplace's own id — UNIQUE with team_id and source; indexed (team_id, shop_id, external_id) for the duplicate-ref lookup (00037) and (team_id, external_id) for the side panel's marks (00060); searched with ILIKE through the GIN trigram index order_drafts_search_trgm_idx (00064)"
        jsonb       touched_fields "field names a human has edited; the push writes only what is absent here"
        bigint      shop_id        "0 until known — no FK, can go stale"
        bigint      warehouse_id   "0 until known — no FK, can go stale"
        text        buyer_username "the buyer's marketplace username (00021), trimmed — '' = none. Promote copies it. The customer and the address are its order_draft_addresses row since 00046. Searched with ILIKE through order_drafts_search_trgm_idx (00064)"
        bigint      shipment_channel_id "the courier as the app converted it or a person picked it (00044) - 0 = not known yet, allowed on a draft. Its own touched mark"
        double      platform_total "what the buyer paid on the platform, as pushed or typed (a double since 00041, kept as typed) (00022; marketplace_total until 00026). 0 allowed on a draft — Promote copies it, and refuses a 0"
        double      income_sub_total  "the marketplace's income breakdown as the app last pushed it (00065) - its subtotal. Push writes the three whole, only when sent - never touched, OrderDraftUpdate does not take it. NULL = none - CHECK order_drafts_income_breakdown_whole with the two below"
        double      income_total      "what the marketplace says it will pay out (00065) - subtotal + the deductions' amounts = it, else the push is refused. NULL with the other two"
        jsonb       income_deductions "the lines (00065) - an array of name, code, signed amount in the marketplace's order. NULL with the other two. Create copies the three onto the order"
        timestamptz platform_created_at        "when the buyer ordered on the storefront, as pushed or corrected (00020). NULL allowed on a draft — Promote refuses it"
        timestamptz platform_shipment_deadline "the marketplace's ship-by time (00020). Optional everywhere"
        text        receipt_code   "the resi - the courier's tracking number as the app read it or a person corrected it (00061), trimmed, up to 64 - '' = none. Push writes it only when sent; its own touched mark. The order form opened from the draft starts with it. Not unique - searched with ILIKE through order_drafts_search_trgm_idx (00064)"
        text        receipt_document_id "the LABEL FILE the resi is printed on (00062) - a document_service id, no FK, not verified - '' = none. Push writes it only when sent, the resi's rules; its own touched mark (receipt). The order form's File resi starts with it"
        text        receipt_filename    "its name when uploaded - a snapshot, '' with no file (00062)"
        text        receipt_mime_type   "image or PDF - a snapshot, '' with no file (00062)"
        text        marketplace         "the marketplace the app read it on (00063) - the shops table's codes, '' = not known, filled from the draft's shop by 00063. Push writes it only when sent - never touched, OrderDraftUpdate does not take it. The order form's Marketplace starts with it"
        timestamptz created_at
        timestamptz updated_at
    }

    order_draft_addresses {
        bigserial   id             PK
        bigint      order_draft_id FK "-> order_drafts(id), ON DELETE CASCADE, UNIQUE (order_draft_addresses_draft_unique) - exactly one per draft, written in its transaction (00046)"
        text        customer_name  "best effort - '' allowed, a draft is incomplete by definition; Create requires it. Searched with ILIKE through the GIN trigram index order_draft_addresses_customer_trgm_idx (customer_name, customer_phone) (00064)"
        text        customer_phone
        text        provinsi_name  "NAMES ONLY (an-address-is-plain-names), as the app read them - no region codes kept"
        text        kabupaten_name
        text        kecamatan_name
        text        desa_name
        text        postal_code    "kode_pos until 00046, still kode_pos on the wire"
        text        address_line   "jalan, no. rumah - and the whole text when the app cannot split the tiers"
        timestamptz created_at
        timestamptz updated_at
    }

    order_draft_items {
        bigserial   id            PK
        bigint      draft_id      FK "-> order_drafts(id), ON DELETE CASCADE"
        text        external_sku  "what the app scraped, never overwritten"
        text        external_name "what the app scraped, never overwritten. NO product_id since 00047 - a draft stores no mapping (a-draft-stores-no-mapping). Searched with ILIKE through the GIN trigram index order_draft_items_name_trgm_idx (00064)"
        int         quantity      "no CHECK, unlike order_items — a scrape may not have read it"
        double      unit_price    "what the marketplace charged per unit, as scraped — the owner's platform_price; kept as read, not rounded (00042); deleted with the draft"
        timestamptz created_at
        timestamptz updated_at
    }

    team_return_configurations {
        bigserial   id           PK
        bigint      team_id      "the SELLING team — UNIQUE, opaque, no FK (00016)"
        bigint      warehouse_id "where its returns are received — any warehouse, CHECK > 0, opaque, no FK"
        timestamptz created_at
        timestamptz updated_at
    }

    product_return_maps {
        bigserial   id                PK
        bigint      team_id           "the SELLING team that maps it — opaque, no FK (00024)"
        bigint      shared_product_id "the BORROWED product, another team's — UNIQUE with team_id, CHECK > 0, opaque"
        bigint      own_product_id    "the team's own product a return comes back as — CHECK > 0, never equal to shared"
        timestamptz created_at
        timestamptz updated_at        "mirrors created_at — the row is written once"
    }

    order_shop_changes {
        bigserial   id              PK "a fix of the order's shop (00051) - append-only"
        bigint      order_id        FK "-> orders(id), ON DELETE CASCADE"
        bigint      team_id         "the order's selling team - the re-fold's day read"
        bigint      from_shop_id    FK "-> shops(id) - the shop it was filed under"
        bigint      to_shop_id      FK "-> shops(id) - CHECK <> from_shop_id"
        bigint      timeline_log_id FK "-> order_timeline_logs(id) - the note row the fix wrote"
        bigint      actor_id        "opaque user id, 0 = not recorded"
        boolean     is_override
        timestamptz created_at
    }

    order_event_logs {
        text        id         PK "the EVENT id - order-placed:N, order-status-changed:LOG (00030)"
        bytea       raw        "the event as received, protojson"
        date        day        "the Jakarta day its figures went to"
        timestamptz created_at "when it was received"
    }

    order_daily_reports {
        bigserial        id           PK
        date             day          "the move s Jakarta day (00030)"
        text             metric       "created, cancelled, return_created, return_arrived, lost_created, warehouse_fee (00038), moves_confirmed, moves_back_to_pending, moves_packed (moves_picked until 00057), moves_handed_over, moves_shipped, moves_problem, moves_completed (00052), moves_disputes_resolved (00053)"
        bigint           team_id      "the seller - UNIQUE with day, metric, shop, warehouse, user"
        bigint           shop_id
        bigint           warehouse_id
        bigint           user_id      "the order s creator, 0 = none recorded"
        bigint           order_count  "warehouse_fee - signed fee transactions"
        double_precision total        "sum of total_cost - warehouse_fee - signed fee amount - moves_* 0"
        double_precision mp_total     "sum of platform_total - 0 on warehouse_fee and moves_* (double since 00041)"
        timestamptz      last_updated
    }

    order_tags {
        bigserial   id                     PK
        text        name                   "THE ORDERS' OWN list (00055): unique on lower(name); kept trimmed, inner spaces folded (CHECK), at most 60"
        text        type                   "system / custom - CHECK; no app task (no app-owned order tags)"
        bigint      created_by_user_id
        boolean     created_by_is_override
        timestamptz created_at
        timestamptz updated_at             "a rename"
    }

    order_tag_links {
        bigint      order_id             PK "FK orders"
        bigint      tag_id               PK "FK order_tags - also order_tag_links_tag_idx (tag_id, order_id)"
        bigint      added_by_user_id     "who put it on"
        boolean     added_by_is_override "Root or the Administrator from outside"
        timestamptz added_at
    }
```

- **`order_tags`**, **`order_tag_links`** (`00055`, built 2026-11-20, backlog #100) — an order's TAGS
  ([orders-have-their-own-tag-list](business/order/context_decision.md#orders-have-their-own-tag-list),
  [the-order-tags-prototype-is-accepted](technical/frontend/order_list_decision.md#the-order-tags-prototype-is-accepted)).
  **The orders' own list**, apart from the restocks' (inventory's `tags`): the same name may sit in both, and one list
  serves every team. `order_tags_name_key ON order_tags (lower(name))` makes a name one tag — a create is `INSERT … ON
  CONFLICT ((lower(name))) DO NOTHING` and then reads the holder, so two people making one new name at once get one tag
  (`order_tags_race_test.go`); a rename onto another tag's name fails on it (AlreadyExists). The name's shape — trimmed,
  inner white space folded — is a CHECK. `type` is `system` (Root / the Administrator make, put on and take off) or
  `custom`; there is **no app task** — the app owns no order tag for now. A link is one tag on one order (the pair is the
  key), with who put it on; deleting a tag cascades off every order (`OrderTagDelete` locks the tag row FOR UPDATE first,
  a put-on holds it FOR KEY SHARE). **`order_tag_links_tag_idx (tag_id, order_id)`** — a pure index
  ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
  the lists' Tag filter from a rare tag, the admins' per-tag count and the delete's take-off. Over 50 000 orders
  (`order_tags_perf_test.go`, tags on 1/7, 1/53 and 1/503 of the orders) a rare tag's list reads 4.7 ms instead of
  7.8 ms for a seller and its count 1.6 instead of 2.3 ms; every case stays under 31 ms, generic plans included. The
  Down drops both tables.
- **`order_addresses`** *(00045, 2026-11-06)* — an order's buyer and where the parcel goes, as plain names
  ([an-address-is-plain-names](business/order/context_decision.md#an-address-is-plain-names)): exactly one row per order,
  `order_id` UNIQUE, written in the order's own transaction by `placeOrder`
  ([one-address-per-order-and-per-draft](business/order/context_decision.md#one-address-per-order-and-per-draft)). The
  customer's name is required here (`order_addresses_customer_present`, the CHECK `orders` carried). The four region
  `_code` columns were dropped, not moved; `kode_pos` is `postal_code`. The migration copied every existing order's
  customer and address into its row.
- **`order_draft_addresses`** *(00046, 2026-11-06)* — a draft's buyer and address, mirroring `order_addresses` field for
  field ([a-draft-carries-the-scraped-address](business/order/context_decision.md#a-draft-carries-the-scraped-address)),
  as plain names: exactly one row per draft, `order_draft_id` UNIQUE, written in the draft's own transaction —
  `OrderDraftPush` creates it with the draft, a re-push and `OrderDraftUpdate` update the one row
  ([one-address-per-order-and-per-draft](business/order/context_decision.md#one-address-per-order-and-per-draft)).
  Unlike an order's, no field is required (best effort). The migration copied every draft's customer and address names
  into its row and dropped the twelve columns from `order_drafts` (the four codes not moved). The order form's region
  pre-fill is read-time only — `OrderDraftDetail` asks region_service's `RegionMatch` and stores nothing
  ([the-cs-edits-the-whole-address-before-create](business/order/context_decision.md#the-cs-edits-the-whole-address-before-create)).
- **`order_draft_items.product_id` dropped** *(00047, 2026-11-06)* — a draft stores no mapping
  ([a-draft-stores-no-mapping](technical/frontend/order_draft_decision.md#a-draft-stores-no-mapping)); the CS maps each
  line in the order form, straight into `order_items`. Its down migration brings the column back as `0` (the mapping is
  not recoverable).
- **The order search's trigram indexes** *(00048, 2026-11-06)* — `CREATE EXTENSION IF NOT EXISTS pg_trgm` (the schema's
  first extension; trusted since Postgres 13) and two GIN indexes for OrderList's `ILIKE '%term%'` search:
  `order_addresses_customer_trgm_idx (customer_name gin_trgm_ops, customer_phone gin_trgm_ops)` and
  `orders_ref_receipt_trgm_idx (order_external_ref_id gin_trgm_ops, receipt gin_trgm_ops)` — the OrderList audit's
  finding 1, split over the two tables since 00045. The down migration drops the indexes and keeps the extension (the
  database's, not this service's).
- **The drafts list's search indexes** *(00064, 2026-12-11)* — three GIN trigram indexes for OrderDraftList's
  `ILIKE '%term%'` search
  ([the-drafts-list-searches-and-filters-by-shop](technical/frontend/order_draft_decision.md#the-drafts-list-searches-and-filters-by-shop)):
  `order_drafts_search_trgm_idx (external_id, buyer_username, receipt_code)`,
  `order_draft_addresses_customer_trgm_idx (customer_name, customer_phone)` and
  `order_draft_items_name_trgm_idx (external_name)`, each `gin_trgm_ops`. The search reads them ids first for a term
  with a run of three letters or digits: 600–920 ms → 4–11 ms at 50 000 drafts × 3 lines
  ([audit](../audits/services/selling_service/performances/OrderDraftList.md)). A pure index: every writer stays within
  noise. An edit of a searched column (the buyer's name, phone, username, resi) is no longer a HOT update. `CREATE
  EXTENSION IF NOT EXISTS pg_trgm` again (00048 made it); the down migration drops only the three indexes.
- **`shops`** — a selling team's marketplace storefronts (#66). Team-scoped (`team_id` carries
  `use_scope`), so a shop is only ever reachable within its owning team. 🔄 *(00043, 2026-11-06)* a shop
  is **closed, never deleted**
  ([a-shop-is-closed-never-deleted](business/shop/context_decision.md#a-shop-is-closed-never-deleted)):
  `status` (`open` | `closed`, CHECK `shops_status_known`) and `closed_at` (non-null exactly while closed,
  CHECK `shops_closed_at_when_closed`) replaced the `deleted` flag — the migration filled every deleted
  shop in as `closed` at its `updated_at`. `shop_code` is unique per team **among open shops only**
  (`shops_team_code_open_unique (team_id, shop_code) WHERE status = 'open'`), so a closed shop frees its
  code and two teams may share one; the fill renamed no code, so a deleted shop whose code was since
  reused reopens only after one is renamed. `shops_team_status_idx (team_id, status)` serves ShopList's
  status filter (open by default). `marketplace` stores the shared
  `warehouse.marketplace.v1.Marketplace` enum **as text**, mapped via `pkgs/san_marketplace` — the
  same helper `supplier_service.supplier_channels` uses, so the two domains cannot drift to different
  encodings (#120). Deliberately **without** a `CHECK` IN-list: the mapper + proto validation guard
  the value, and an IN-list is just one more place to drift when the enum grows (the trap behind #80).
  No credentials are stored — "just shop info". selling_service also owns orders (the #23
  decomposition). 🔄 *(00059, 2026-12-01)* `url` — the storefront's link on its marketplace, for a person to open
  ([a-shop-has-an-optional-url](business/shop/context_decision.md#a-shop-has-an-optional-url)): `TEXT NOT NULL
  DEFAULT ''`, `''` = none. ShopCreate / ShopUpdate write it trimmed, and only an absolute `http://` or `https://`
  link with a host, up to 500 characters (`selling_v1/shop_url.go`) — no CHECK, the rule is the service's. No index,
  not unique, not searched by ShopList's `q`.
- **`shop_users`** — which users may work on a shop (#86); one row per (shop, user) grant, `UNIQUE
  (shop_id, user_id)`. `user_id` is an **opaque** user_service id (no FK). The RPCs are scoped
  through the shop's team (the request carries the team_id, and the handler verifies the shop
  belongs to it); the frontend resolves the ids to names via `UserByIDs`. `ON DELETE CASCADE` drops
  the grants when a shop is hard-deleted.
  - **`is_primary`** (`00014`) — the shop's **primary CS**
    ([the-primary-cs-is-a-flag-on-a-grant](business/shop/context_decision.md#the-primary-cs-is-a-flag-on-a-grant)):
    a flag on ONE grant, so a primary is never someone without access, and removing the grant removes the
    flag. `UNIQUE (shop_id) WHERE is_primary` holds it to one; every change to it takes the shop's row
    `FOR UPDATE` first. The migration flagged each shop's earliest grant. It is read onto
    `Shop.primary_user_id` and by `ShopAccessCheck` — a shop with none cannot import a statement.
  - **`shop_users_user_shop_idx`** (`00039`) — `(user_id, shop_id)`: a person's grants, by person. Serves `ShopList`'s
    `writable` filter (the order form's picker for a CS, [a-write-needs-a-grant-or-a-manager](business/shop/context_decision.md#a-write-needs-a-grant-or-a-manager)),
    which scanned every grant of every team without it, and the member-removed listener's delete by user. Both columns,
    so the filter's probe needs no heap column ([ShopList.md](../audits/services/selling_service/performances/ShopList.md)).
- **`orders_team_external_ref_idx`** (`00014`) — `(team_id, order_external_ref_id) WHERE
  order_external_ref_id <> ''`, for `OrderByExternalRefs`: the settlement importer resolves a whole
  statement's refs to orders in one query. **Not unique, by decision** — two live orders may share a ref, and the
  form warns instead ([a-duplicate-ref-is-warned-not-refused](business/order/context_decision.md#a-duplicate-ref-is-warned-not-refused)).
- **`order_timeline_logs`** (00017) — the order's timeline, the owner's own table
  ([order-timeline-logs-replaces-order-events](business/order/context_decision.md#order-timeline-logs-replaces-order-events)):
  one **append-only** row per status change, or per **note** written while working the order (*no goods on Rak A*),
  with who wrote it and **from which side**. Read by the order detail — its status rows by the Timeline, its note rows by *Catatan*.
  - **It replaced `order_events`, which 00017 DROPPED, not migrated** — the owner's decision carries nothing over,
    so an order placed before 00017 starts its timeline empty.
  - **The timeline and `orders.status` are BOTH kept, and neither derives the other.** The column says where the
    order is NOW — what the list filters, sorts and counts on — while the timeline says what happened, when, by whom
    and from which side.
  - **Written at ONE choke point.** Every move passes through `setOrdersStatus`, which stamps the status and appends
    the rows under one timestamp, in the same transaction; a batch move is one multi-row INSERT
    ([a-batch-move-saves-in-one-transaction](technical/frontend/warehouse_order_list_decision.md#a-batch-move-saves-in-one-transaction)).
    Placement appends its own `pending` row in `placeOrder`, from `selling`.
  - **`from`** is the end of the order that made the move — `selling` for placement and cancel, the warehouse's moves
    `warehouse`. A team that is both ends, making a move either may make, writes `warehouse`. `from` is an SQL
    keyword, so a hand-written query quotes it.
  - **`CHECK (status <> '' OR note <> '')`** — a row is a move, a note, or both; never nothing.
  - **`actor_id = 0` means "not recorded"**, never "nobody".
  - **`accepting_warehouse_id`** (`00034`) — on the `return_completed` row, the warehouse whose staff accepted the return:
    the scope of `OrderReturnAccept`, asked of nobody
    ([the-accept-records-where-it-was-accepted](business/order/context_decision.md#the-accept-records-where-it-was-accepted)).
    Not always `orders.warehouse_id` — the parcel comes back to the configured return warehouse, or to whichever an old
    label names — so a mismatch with `team_return_configurations` is visible here. 0 on every other row, and on none
    written before the column.
  - **`forced`** (`00058`) — *Paksa Dikemas*: the warehouse moved a confirmed order to `packed` WITHOUT the item scan
    ([a-warehouse-may-force-an-order-to-picked-without-scanning](business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning),
    its 🔄 *Stored as a mark*). Written by `OrderStatusChange` with `forced`, which allows it only on a warehouse's
    `processed → packed`; true on that `packed` row only, false on every other row and on every row before the column.
    The history reads *Dikemas · dipaksa, tanpa scan · oleh <who>*. No index: nothing reads by it yet.
  - **`order_timeline_logs_status_created_idx (status, created_at)`** (`00067`, #579 — OrderList audit finding 5, the
    owner's A) — the order list's and OrderStat's status dates (*the first time the order entered X, within a week*,
    `dateEnteredWindow`) read one status's rows in a window; without it they read every team's whole timeline. It also
    serves the other reads by a status and a time: `OrderSaleEventsOn`'s day of cancels and the order metrics' move rule
    (`teamMovesSQL`) over a day or a month. A note row (`status = ''`) lands in one bucket no read asks for. Cost: one
    b-tree write per row, measured +1.6 µs a row (~1 % of a 100-order batch move). The table's first index,
    `order_timeline_logs_order_idx (order_id, created_at, id)`, still serves every per-order read.
  - **Statuses repeat**: a warehouse hands an order back to `pending` and confirms it again, so `pending` and
    `processed` can each appear twice. No unique key on `(order_id, status)`.
  - **A NOTE IS A ROW WITH NO STATUS** ([a-note-is-a-timeline-row](technical/frontend/order_detail_decision.md#a-note-is-a-timeline-row)):
    `status = ''`, the trimmed `note`, `from`, `actor_id`, `created_at`. Either end writes one with `OrderNoteCreate`
    (`from` follows the scope: the order's team `selling` — a team that is both ends included — its warehouse
    `warehouse`). **Never edited, never deleted** — a correction is a new note.
    - **The create form's note is the order's FIRST NOTE ROW**, written by `placeOrder` in the same INSERT as the
      placement row: from `selling`, by the person placing it, at the order's `created_at` — so it reads straight after
      `pending` in `(created_at, id)` order.
    - **`orders.note` is GONE** (`00029`): each non-blank note moved into its order's first note row the same way — from
      `selling`, `actor_id = created_by_user_id`, `created_at = orders.created_at`, trimmed — and the column was dropped.
      The Down puts each order's earliest note row back into a re-added column and deletes no row.
    - **A note row moves nothing**: the list's `status_at` subquery matches `status = orders.status`, which a note row
      never does.
- **`orders.idempotency_key`** (`00035`) — the key the browser minted inside the submit that created the order
  ([the-frontend-mints-the-idempotency-key](business/order/context_decision.md#the-frontend-mints-the-idempotency-key),
  [every-submit-mints-a-new-key](business/order/context_decision.md#every-submit-mints-a-new-key)), kept on the order
  ([the-order-stores-its-idempotency-key](business/order/context_decision.md#the-order-stores-its-idempotency-key)).
  `NOT NULL`, and **`orders_idempotency_key_idx`** makes it **UNIQUE**
  ([the-idempotency-key-is-unique](business/order/context_decision.md#the-idempotency-key-is-unique)): `OrderCreate`
  looks the key up first and refuses a used one, and the index is the backstop for two submits of one key in the same
  second — its violation is the same refusal ([the-order-refuses-a-used-key](business/order/context_decision.md#the-order-refuses-a-used-key)).
  Rows already in a developer's database were filled `order:<id>` only so the constraints apply
  ([revamp-has-no-real-orders-yet](business/order/context_decision.md#revamp-has-no-real-orders-yet)); a new key
  starting `order:` is refused, so it never meets one. The Down drops the index and the column.
- **`orders.transaction_id`** (`00036`, backlog #10 slice 3) — the inventory transaction the order's stock take wrote,
  stored in the transaction that inserts the order. The take runs BEFORE the order row, under `idempotency_key`, so the
  row is written knowing it. `BIGINT NULL`, no FK (inventory_service's id, HARD RULE 3) and no index (nothing reads orders
  by it); what the placement page reads the order's racks by
  ([the-placement-page-reads-racks-by-transaction-id](business/inventory/order_decision.md#the-placement-page-reads-racks-by-transaction-id)).
  NULL = none recorded; no backfill ([revamp-has-no-real-orders-yet](business/order/context_decision.md#revamp-has-no-real-orders-yet)).
  The Down drops the column.
- **`orders.return_transaction_id`** (`00049`, backlog #40, 2026-11-09) — the inventory `return` transaction the order's
  accepted return was put back on the shelf in (inventory's `OrderTransactionReturn`,
  [return_decision.md](business/inventory/return_decision.md)), stored by `OrderReturnAccept` in the same transaction as
  the move to `return_completed`, beside `transaction_id` (the take's). `BIGINT NULL`, no FK (inventory_service's id, HARD
  RULE 3) and no index (nothing reads orders by it); on the wire as `Order.return_transaction_id`. NULL = not accepted
  back — a developer's order accepted before the stock half names none, no backfill
  ([revamp-has-no-real-orders-yet](business/order/context_decision.md#revamp-has-no-real-orders-yet)). The Down drops the
  column. Indexed since `00050` (below), when the batch screens began reading orders by it.
- **`orders.settlement_opened_at`** (`00040`) — when the order's settlement account OPENED
  ([a-missing-account-is-found-by-its-opened-at](business/settlement/context_decision.md#a-missing-account-is-found-by-its-opened-at)).
  `TIMESTAMPTZ NULL`; **NULL = not yet** — the open failed, is dead-lettered, or never ran, and the order committed all the
  same. Stamped by settlement through an in-process seam (`settlement_v1.OrderOpenedMarker` →
  `cmd/app_development/settlement_opened_marker.go` → `selling_v1.SettlementOpened`) after the first `initial_total`
  commits — from Order Placed, by hand on the order page, or from an imported statement — with that row's `created_at`;
  `WHERE settlement_opened_at IS NULL` makes every later stamp a no-op, so the first opening wins. Selling writes it,
  settlement never touches `orders` (HARD RULE 3). **`orders_settlement_not_opened_idx`** — `(id) WHERE
  settlement_opened_at IS NULL`, partial: it holds only the backlog, so OrderList's `settlement_not_opened` filter reads
  that short list newest first (1.6 ms over 50 000 orders with 500 missing; 4.5–17 ms without it —
  [OrderList finding 6](../audits/services/selling_service/performances/OrderList.md)). **The fill** (developer databases
  only, [revamp-has-no-real-orders-yet](business/order/context_decision.md#revamp-has-no-real-orders-yet)): an existing
  order with an `initial_total` in settlement's `settlement_logs` gets that row's earliest `created_at`, so NULL means
  missing on a dev database too — a one-off READ of settlement's table, guarded by `to_regclass` so a fresh database
  (selling migrated before settlement) applies it as a no-op. The Down drops the index and the column.
- **`orders.label_printed_at`**, **`orders.receipt_changed_at`** (`00054`) — *Cetak ulang label*
  ([a-changed-label-asks-the-warehouse-to-reprint](business/inventory/order_decision.md#a-changed-label-asks-the-warehouse-to-reprint)).
  `TIMESTAMPTZ NULL` both, both the database's clock. `label_printed_at` is the print page's Print (`OrderLabels` with
  `record_print`) on each order its PDF included — the moment the label files were read, never moved back;
  `receipt_changed_at` is `OrderReceiptUpdate` changing the number or the file. An order is marked while
  `label_printed_at IS NOT NULL AND receipt_changed_at > label_printed_at AND status IN ('pending', 'processed',
  'picked', 'packed')` (recreated by 00057, and by 00066 with the new `picked`) — on the wire `Order.reprint_label`, and the handover refuses it
  ([a-parcel-marked-for-reprint-is-not-handed-over](business/inventory/order_decision.md#a-parcel-marked-for-reprint-is-not-handed-over)).
  **No backfill**: nothing printed before `00054` carries a record, so nothing is marked until a print is recorded.
  **`orders_reprint_label_idx`** — `(id) WHERE` that condition, partial: it holds only the marked orders, newest first, so
  OrderList's `reprint_label` filter reads 3.7 ms instead of 27.3 ms over 50 000 orders with 38 marked (OrderStat 10.7 →
  1.5 ms; [OrderList](../audits/services/selling_service/performances/OrderList.md) History). The Down drops the index
  and both columns.
- **`orders_return_team_idx`** (`00034`) — `(team_id) WHERE status IN ('return', 'return_completed')`, partial: the index of
  the third reader every order read now has, the selling team's configured return warehouse, which reads that team's
  returns only (`orderReaders`, [a-return-may-land-in-another-warehouse](business/order/context_decision.md#a-return-may-land-in-another-warehouse)).
  Without it that arm read every order of the configured teams and the planner fell back to a sequential scan of
  `orders` on every warehouse's list; with it the scope is one BitmapOr of three index scans.
- **`orders_return_transaction_idx`** (`00050`, backlog #62, 2026-11-16) — `(return_transaction_id) WHERE
  return_transaction_id IS NOT NULL`, partial: only an order whose return was accepted names one. The read is inventory's
  batch screens naming a return's batch *Retur · order #<id>*
  ([a-returns-batch-opens-its-order](technical/frontend/batches_decision.md#a-returns-batch-opens-its-order)) — selling's
  `OrderIDsByReturnTransactions`, one statement per page of batches. 200 return transactions over 200 000 orders: 0.62 ms
  with it, 43 ms (a parallel sequential scan of `orders`) without (`TestPerf_ReturnOrders`). A pure index
  ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)).
  The Down drops it.
- **An order freezes what its goods COST** (#74) — `order_items.unit_cost` per line, and `orders.goods_cost` (`cogs`
  until `00027`) as what the goods cost the SELLER: Σ the lines' frozen `total`, so a borrowed line counts WITH its
  owner's markup ([the-cross-charge-lives-on-the-line](business/order/context_decision.md#the-cross-charge-lives-on-the-line)).
  A line carries no price of its own: `order_items.unit_price` was dropped by `00028`
  ([an-order-line-carries-no-marketplace-price](business/order/context_decision.md#an-order-line-carries-no-marketplace-price),
  corrected 2026-10-23); what the marketplace charged lives on `order_draft_items.unit_price` only, and lines Promote
  placed before 2026-10-23 lost the marketplace price they held (dev data only — accepted).
  - **Server-set, ignored on input.** The cost is what the take draws (since the tenth order pass, not `StockCost`'s
    read), because a client supplying it would be writing its own margin — the one number nobody placing an order
    should get to choose. `orderItemModels` deliberately reads no money from the request, the same way it ignores
    `id`.
  - **The cost is the batches' — what the goods cost TO GET HERE** (#155, ledgers stage 3). `StockCost` answers the
    WEIGHTED AVERAGE of the units the warehouse holds, Σ `stock_valuation` ÷ Σ `stock_count` over the product's
    `batches` there, and a product with none left reads its newest batch's price. Each batch was minted at the
    accept's LANDED price — the line total ÷ the ordered count, plus (shipping + the courier's charge) ÷ every unit
    ordered in the restock (unit-price-is-line-price-plus-costs-per-unit, all-qty-is-every-unit-ordered) — so freight
    is in the COGS, and a broken unit costs what a good one does. Only arrived stock counts: a restock not yet accepted
    has no batch. The order take itself charges oldest batch first, so this is the preview a form freezes.
  - It is safe to change because the answer is **frozen onto the line**: a new rule changes future orders and never
    rewrites what past ones recorded. The read is UNROUNDED `double` (no `ROUND::bigint` since inventory's part 2 of
    every-ledger-moves-to-double-rounded-when-frozen); the order freezes it exact onto the line — nothing rounds it
    (the-backend-never-rounds-money, 2026-11-06).
  - **0 means UNKNOWN, not free.** A product never restocked has no recorded cost, and every row
    predating this column is in that position. A margin computed over an unknown cost reads as pure
    profit, so treat 0 as a flag rather than a figure. `StockCost` omits unknown products entirely
    rather than returning zero for them, precisely to keep the two apart.
  - `goods_cost` is denormalised onto the header because `OrderList` returns a summary **without** lines; it
    cannot drift, because the lines it was computed from are frozen too. It is the EXACT sum of the line totals, never
    rounded (the-backend-never-rounds-money), so Σ line totals and the header agree within the tolerance. ⚠ An order placed before `00027` keeps the drawn cost
    it was frozen with (no markup) — the same figure on any order with no borrowed line; not recomputed
    ([a-lines-money-is-frozen-at-finalize](business/order/context_decision.md#a-lines-money-is-frozen-at-finalize)).
- **What the order cost the seller** — `orders.total_cost` (`00027`), the owner's "goods + warehouse fee": `goods_cost`
  + `warehouse_fee`, frozen beside them in the order's transaction. `DOUBLE PRECISION`, unrounded like the fee, `CHECK >= 0`.
  Back-filled for existing rows as `goods_cost + COALESCE(warehouse_fee, 0)` — a NULL fee still says "never priced", and
  every reader that needs that (the margin) reads the fee, not this. `margin = platform_total − total_cost`
  ([an-order-records-no-shipping-cost](business/order/context_decision.md#an-order-records-no-shipping-cost)).
- **Dropped by `00027`**: `orders.subtotal`, `orders.total` (our quote, which was not the same figure on the two doors)
  and `orders.shipping_cost` / `order_drafts.shipping_cost` — an order records no shipping
  ([an-order-records-no-shipping-cost](business/order/context_decision.md#an-order-records-no-shipping-cost),
  [cod-and-shipping-are-the-platforms](business/order/context_decision.md#cod-and-shipping-are-the-platforms)). A
  draft's `shipping_cost` touched mark was dropped with it. The Downs re-add the columns at 0: the values are gone.
- **An order freezes what the WAREHOUSE charges for it** (`00019`, step 3 of the-flat-rate-is-dropped-last) —
  `orders.warehouse_fee`, priced once at create by warehouse_service's `WarehouseFeeCalculate` on `goods_cost`
  (the-fee-is-priced-on-goods-cost — a borrowed line's markup is in the basis) and never recomputed, so a rate changed
  later cannot rewrite what an order cost.
  - **Priced after the take, inside the order's transaction**, because its basis is the draw
    (an-order-is-costed-at-what-leaves-the-shelf): a warehouse that never set its fee fails the transaction
    (a-warehouse-with-no-rate-takes-no-orders) and the take is given back. The form refuses such a warehouse first.
  - **`DOUBLE PRECISION`, unrounded** (rupiah-is-floating-point) — when a frozen fee is rounded is not decided.
  - **NULL is NEVER PRICED, 0 is a price.** Every order before `00019` is NULL and is not back-filled: the flat fee
    those orders paid is a liability row the order cannot read. The list's money and the census treat NULL as an
    unknown total beli, exactly as a `goods_cost` of 0.
  - **What the ledger posts** (step 4, the-event-carries-the-warehouse-fee): `OrderPlaced.warehouse_fee` carries this
    column as stored, and liability posts it EXACT (`PostEntry`, its freeze point; `double precision` since liability
    `00014`, never rounded since the-backend-never-rounds-money) — and reads no rate. NULL posts nothing.
- **Each line freezes its TOTAL** (`00023`) — `order_items.total`, what inventory's take priced the line at: the goods
  it drew plus, on another team's product, that product's own `cross_markup_bps`
  ([inventory-computes-the-markup](business/order/context_decision.md#inventory-computes-the-markup)). The order
  applies nothing; it freezes what the take returned.
  - **It is the product fee.** `OrderPlaced` carries each line's total, and liability posts Σ the owning team's totals
    with no markup of its own
    ([the-ledger-charges-the-frozen-line-total](technical/balance/team_balance_design_decision.md#the-ledger-charges-the-frozen-line-total)).
  - **Written once, complete.** `placeOrder` inserts the header, picks, then inserts the lines with the take's answer —
    in the order's one transaction, so a line is never stored short and patched
    ([a-lines-money-is-frozen-at-finalize](business/order/context_decision.md#a-lines-money-is-frozen-at-finalize)).
  - **`DOUBLE PRECISION`, unrounded** (rupiah-is-floating-point), like `warehouse_fee`. Liability rounds the SUM, once,
    at its own edge.
  - **NULL is NEVER FROZEN**: every line before `00023`, and a product the take named no total for. Not back-filled —
    the take's figures for those orders were never kept.
  - **The same draw as `unit_cost`** — both come from the take's oldest-first answer
    ([an-order-is-costed-at-what-leaves-the-shelf](business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf));
    the weighted average is no line's figure any more.
- **The rest of the line's money** (`00025`) — `order_items.unit_cost_with_markup` and `markup_total`, the owner's last
  two money columns of a line (§Table That Must Have). Frozen beside `unit_cost` and `total` from the same take answer,
  in the same INSERT; the order applies nothing ([inventory-computes-the-markup](business/order/context_decision.md#inventory-computes-the-markup)).
  - **An own line has no markup**: `unit_cost_with_markup` is the drawn unit cost and `markup_total` is exactly 0. The
    take prices the markup ON the draw's value (value × rate), so float noise never lands it under the `CHECK >= 0`.
  - **`markup_total` = `total` − `unit_cost` × `quantity` within the tolerance** — all four are frozen exact, never
    rounded (the-backend-never-rounds-money), and all four are `DOUBLE PRECISION` (rupiah-is-floating-point; `unit_cost`
    since `00042`).
  - **NULL is NEVER FROZEN** — every line before `00025`, and a product the take named no draw for. Not back-filled.
  - Exposed read-only on `OrderItem` (`total`, `unit_cost_with_markup`, `markup_total`, absent when NULL). No screen
    shows the two new ones yet.
- **The platform's two dates** (`00020`), on `orders` and `order_drafts` — the owner's `platform_created_at` and
  `platform_shipment_deadline`. Both NULL on every row before the column; not back-filled.
  - **`platform_created_at` is required to PLACE** (platform-created-at-is-required-at-finalize), by `placeOrder`'s
    shared rule, so both doors meet it. A draft may hold it NULL while it is worked on.
  - **`platform_shipment_deadline` is optional** (the-shipment-deadline-is-the-platforms-and-optional): the marketplace's
    promise, never computed.
  - The order list's date window reads either `created_at` or `platform_created_at`
    (the-date-filter-switches-created-or-platform). Neither is indexed — the window is read over rows the team scope
    has already narrowed.
  - On a draft each date is its own `touched_fields` name, so a person's correction survives the app's next push.
- **The buyer's username** (`00021`), on `orders` and `order_drafts` — the name the buyer goes by on the marketplace,
  which is not `customer_name` (who the parcel is addressed to). `TEXT NOT NULL DEFAULT ''`: `''` is the one way to say
  none, and every row before the column reads as it; not back-filled.
  - **Optional everywhere** (the-buyers-username-is-optional) — no rule on either door refuses an empty one.
  - **Trimmed by the handlers** (create, push, update), so spaces alone are stored as `''`. Promote copies the draft's.
  - On a draft it is its own `touched_fields` name (`buyer_username`). No index: nothing searches or joins on it.
- **What the buyer paid** — `orders.platform_total` (`00008`, as `marketplace_total`), and since `00022`
  `order_drafts.platform_total` (`BIGINT NOT NULL DEFAULT 0`, whole rupiah; both `double precision` since `00041` —
  [every-ledger-moves-to-double-rounded-when-frozen](business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen):
  a draft keeps what was typed, and since [the-backend-never-rounds-money](business/order/context_decision.md#the-backend-never-rounds-money) placement freezes the order's EXACT, as typed — it rounded to
  whole rupiah before). The owner's `platform_total`: `00026`
  renamed both columns at once, values kept
  ([the-total-is-ours-the-platform-total-is-theirs](business/order/context_decision.md#the-total-is-ours-the-platform-total-is-theirs)).
  - **Required to PLACE** (platform-total-is-required-at-finalize), by `placeOrder`'s shared rule, so both doors meet
    it: an order refused at 0 names what is missing. Settlement opens the order's account on it, and still skips a 0 —
    the guard for orders placed before the rule, which carry none.
  - **A draft may hold 0** while it is worked on. The app pushes it; a person types it on the draft page; Promote
    COPIES it rather than recomputing it from the lines, because no line can say what the buyer paid.
  - On a draft it is its own `touched_fields` name (`platform_total` — `00026` renamed the mark in every stored array,
    so a person's typed figure stays protected). Not back-filled; no index.
- **`orders.receipt`** (`00018`) — the TRACKING NUMBER printed on the slip, beside the `receipt_*` columns that name
  the FILE it is printed on. The owner's `orders.receipt`; on the wire `Order.receipt_code`, because the proto's
  `receipt` is the file. Written at create; the seller's *Edit Resi* (pending, processed, picked, packed —
  the-seller-edits-the-resi-until-handover) is built: OrderReceiptUpdate (2026-10-29).
  The list's search reaches it with ILIKE, which no b-tree serves (see audits/…/OrderList.md).
- **`is_override`** (`00033`) on `orders`, `order_timeline_logs` and `order_drafts` — the actor beside it was Root or the
  Administrator, writing inside a team they hold no role in
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)),
  read from `san_auth.IsOverride`, never sent. Each row carries its OWN actor's answer: a timeline row says whether THAT
  move or note was an override, an order whether its placement was, a draft whether its last push was. Rows from before
  the column read false. The placement's answer rides `OrderPlaced.actor_is_override` and the cancel's own rides
  `OrderCancelled.actor_is_override`, so the rows liability and settlement write from them say so too. ⚠ Moves made by the order-import STREAMS (`ShopeeOrderImport`, `TiktokOrderImport`) read
  false even for Root: a server stream's ctx carries no scope or role, so the rule has nothing to read.
- **`orders`** / **`order_items`** — the SELLING side of an order (#67): who ordered, from which
  shop, and the frozen money (exact, never rounded). Team-scoped (`team_id` opaque); `shop_id` is a real FK
  (same service). `status` is the `OrderStatus` enum as text — the eleven of the status diagram
  and `picked` (`pending`, `processed`, `picked`, `packed`, `shipping`, `shipped`, `completed`, `problem`, `lost`, `return`,
  `return_completed`, `cancel`), default `pending` since 00015, which moved every old row:
  `placed → pending`, `confirmed`/`picking → processed`, `packed → picked`, `shipped → shipping` (the old
  `shipped` was the handover), `cancelled → cancel`. **00057** renamed `picked` back to **`packed`** in `orders.status`,
  `order_timeline_logs.status`, `order_daily_reports.metric` (`moves_picked → moves_packed`, its CHECK) and the
  claimed `OrderStatusChanged` events in `order_event_logs.raw`, and recreated `orders_reprint_label_idx`
  ([the-picked-status-is-renamed-packed-inside-too](business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too)).
  **00066** gives `picked` a meaning of its own — the goods are off the racks, not packed yet, between `processed` and
  `packed` ([picked-stands-between-confirmed-and-packed](technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed)).
  No stored order moves; only `orders_reprint_label_idx` is recreated. Its Down puts a picked order back to `processed` and
  makes its `picked` timeline row a note. No `CHECK` (mapper + proto guard it). `order_items` snapshots each line (`product_id` opaque; `product_code` — `sku` until 00032 — and `name` frozen
  at order time, and the take's money — no marketplace price), `ON DELETE CASCADE`. `OrderCreate` does **not** touch inventory (that is #69), and
  COGS/margin are the revenue side (#74). The UI is #68.
- **The order's delivery address is a SNAPSHOT** (#118) — the ten `provinsi_*` … `address_line`
  columns, which replaced the old free-text `customer_address` (the migration carries that text into
  `address_line`, since the street detail is exactly what it held). Both the **codes and the names**
  are frozen: `region_service`'s rows change (a desa is renamed, merged, split) and a historical order
  must keep reading what was agreed — so rendering a past order never touches `region_service`, and
  there is **no FK** to it (HARD RULE 3; each consumer keeps its own snapshot). Flat columns rather
  than one JSONB blob: an address is a fixed 4-tier shape, and "which orders ship to this kecamatan"
  is a question worth being able to ask. The whole address is **optional** — as the free text it
  replaced was.
- **`order_drafts`** / **`order_draft_items`** — an incomplete order **pushed in by a third-party
  app** (#190), finished by a person here and promoted
  into a real order. A draft is not a quotation, not a reservation, not an unpaid marketplace order,
  and it holds no stock.
  - **Its own table, not an `ORDER_STATUS_DRAFT` on `orders`.** The reason is not tidiness: on one
    table, *every* reader of `orders` becomes responsible for excluding drafts — the list, the pick
    queue, the revenue chain, every count — and one forgotten `AND status <> 'draft'` puts an
    unfinished scrape into somebody's revenue report. Apart, `orders` keeps every `NOT NULL` it has
    (a real order always has a shop, a warehouse, a customer) while this table carries almost none,
    because incompleteness is what a draft **is**. A draft never publishes `OrderCreatedEvent` —
    placement does, and a draft was never placed.
  - **`UNIQUE (team_id, source, external_id)` is what makes the push idempotent.** An external caller
    on a flaky network will retry, and without this one bad connection quietly fills the list with
    near-identical drafts nobody can tell apart. Per **team**, not per author, so the same marketplace
    order cannot become two drafts because two people's logins pushed it. The `CHECK` that both are
    non-empty exists because empty strings would make that index collide across unrelated drafts.
  - **`touched_fields` is how a re-scrape cannot destroy someone's work.** `OrderDraftPush` writes
    only fields absent from this list; `OrderDraftUpdate` (a person, in our UI) always wins and adds
    to it. The app and the person authenticate as the *same user*, so identity cannot tell them
    apart — the **RPC** is what carries the distinction.
  - **A line keeps the scrape, never a mapping.** `external_sku`/`external_name` are what the
    marketplace said and are never overwritten, even by a person editing the line: they are the
    evidence of what the buyer ordered. 🔄 *(00047, 2026-11-06)* `product_id` is gone — a draft stores no
    mapping ([a-draft-stores-no-mapping](technical/frontend/order_draft_decision.md#a-draft-stores-no-mapping)); the
    CS maps each line in the order form, straight into `order_items`.
  - **No `quantity >= 1` CHECK**, unlike `order_items` — a scrape can arrive with a quantity it could
    not read, and refusing the whole push over one unreadable line would lose the other nine. Promote
    is where every requirement lands, by running the same validation `OrderCreate` runs.
  - `author_user_id` makes a draft **personal**, as a *handler filter* — the request still carries
    `team_id` with `use_scope`, because a team-level policy without a scope is a dead letter.
    `shop_id` / `warehouse_id` / a mapped `product_id` have **no FK** and can go stale underneath a
    draft; promote re-checks them and names which reference died.
  - **`order_drafts_team_shop_external_idx` (`team_id, shop_id, external_id`, `00037`)** is the order form's
    duplicate-ref lookup (`OrderDraftByExternalRefs`): a team's drafts in one shop on the refs being typed. That ask
    carries no `source`, so the unique key above could not seek on `external_id` and the read walked the team's whole
    backlog. Not unique — two apps may push one ref into one shop
    ([audit](../audits/services/selling_service/performances/OrderDraftByExternalRefs.md)).
  - **`order_drafts_team_external_idx` (`team_id, external_id`, `00060`)** is the same read asked WITHOUT a shop — the
    San Warehouse Extension's side panel marking each Shopee order it shows
    ([the-panel-marks-what-is-already-in-our-system](technical/frontend/san_warehouse_extension_decision.md#the-panel-marks-what-is-already-in-our-system)):
    the 00037 key puts `shop_id` between the team and the ref, so with no shop the read walked every draft. Not unique;
    00037's index stays for the form's per-shop ask
    ([audit](../audits/services/selling_service/performances/OrderDraftByExternalRefs.md)).
  - **`receipt_code`** (`00061`, `TEXT NOT NULL DEFAULT ''`) — the draft's RESI, the courier's tracking number as the app
    read it off the marketplace or a person corrected it
    ([the 2026-12-08 line of its-parts-talk-through-connectrpc-service-worker](technical/frontend/san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker)
    — the draft carries the resi after all). Trimmed, up to 64 characters — the order's own rule
    (`OrderCreateRequest.receipt_code`, `orders.receipt`) — kept in the service, no `CHECK`. `OrderDraftPush` writes it
    only when the request SETS it (unset keeps it — unlike the draft's other fields), under the untouched-only rule;
    `OrderDraftUpdate` writes it and marks `receipt_code` touched. The order form opened from the draft starts with it in
    its Resi field, and placing sends what that field holds. Not unique and no index: nothing reads drafts by their resi,
    and placing keeps whatever the order form checks. Rows from before it read `''`. 🔄 *(00064, 2026-12-11)* the drafts
    list's search reads it now — through the GIN trigram index `order_drafts_search_trgm_idx`, an infix `ILIKE`, never an
    equality; still not unique.
  - **`receipt_document_id`, `receipt_filename`, `receipt_mime_type`** (`00062`, each `TEXT NOT NULL DEFAULT ''`) — the
    draft's LABEL FILE, the document the resi is printed on, as the extension's side panel uploaded it or a person
    replaced it
    ([the-panel-uploads-the-label-file](technical/frontend/san_warehouse_extension_decision.md#the-panel-uploads-the-label-file)).
    The order's own shape (`orders.receipt_document_id` and its two labels, `00010`): an opaque document_service id, no
    FK and not verified (as `OrderCreateRequest.receipt` is not), plus a snapshot of its name and kind. Written under
    the resi's rules: `OrderDraftPush` only when the request SETS `receipt` (unset keeps the draft's file), untouched
    only; `OrderDraftUpdate` writes it and marks `receipt` touched; an empty document id clears all three. The order
    form opened from the draft starts its File resi with it, and placing sends it as `OrderCreateRequest.receipt`. No
    index: nothing reads drafts by their file. Rows from before it read `''`.
  - **`marketplace`** (`00063`, `TEXT NOT NULL DEFAULT ''`) — which marketplace the app read the order on: the
    extension's side panel sends its tab's, Shopee or TikTok Shop
    ([an-extension-draft-carries-its-marketplace](technical/frontend/san_warehouse_extension_decision.md#an-extension-draft-carries-its-marketplace)).
    The shops table's own codes (`shops.marketplace`, `san_marketplace`), `''` = not known — kept in the service and the
    enum's `defined_only`, no `CHECK` (the #80 drift trap). `OrderDraftPush` writes it on a new draft and on a re-push
    only when the request sends one (not `UNSPECIFIED`) — the resi's presence rule — and never marks it touched: it is
    the tab's fact, not a person's edit, and `OrderDraftUpdate` does not take it. `00063` filled it from `shops` for every
    draft that names a shop; one with no shop, or whose shop is gone, read `''`. The order form opened from the draft
    starts its Marketplace filter with it (the draft's shop's marketplace winning when they disagree). Not the order's:
    an order's marketplace is its shop's. No index: nothing reads drafts by it.
- **The marketplace's income breakdown** *(00065, 2026-12-21)* — `income_sub_total`, `income_total` (`double
  precision NULL`) and `income_deductions` (`jsonb NULL`) on BOTH `order_drafts` and `orders`: what the marketplace says
  it will pay out for the order — its subtotal (Shopee's *Subtotal Pesanan*), each line it takes or adds as
  `[{"name","code","amount"}]` in the marketplace's order (the amount SIGNED as given, exact), and the total
  ([an-order-carries-its-marketplace-deductions](business/settlement/context_decision.md#an-order-carries-its-marketplace-deductions)).
  - **All three NULL = no breakdown** — an order typed by hand, one from before `00065`, a file import, a marketplace not
    read yet: today's behaviour, so nothing was backfilled. `CHECK <table>_income_breakdown_whole` keeps the three set
    together; an empty array is a breakdown whose marketplace listed no line, never NULL.
  - **Written** by `OrderDraftPush` only, whole, when the request sets `income_breakdown` (unset keeps the stored one),
    after its check `sub_total + Σ amount = total` (`san_money.Equal` — a 4-place tolerance no CHECK can share); never a
    touched field, and `OrderDraftUpdate` does not take it. `OrderCreate` with `order_draft_id` copies the three onto the
    order from its draft's `DELETE … RETURNING`, in the order's transaction — the draft row as it stands when deleted.
  - **Read** with the row (OrderDraftList / Detail, OrderList / Detail, Order Placed, `OrderSaleEventsOn`) — never
    searched, filtered or joined, so the lines ride on the row rather than in a child table, and no index. Once set,
    `income_sub_total` is the order's Harga jual
    ([harga-jual-is-the-subtotal-when-the-order-has-its-deductions](business/settlement/context_decision.md#harga-jual-is-the-subtotal-when-the-order-has-its-deductions),
    `Order.Sale()`).
- **`team_return_configurations`** (00016) — where a selling team's returned parcels are received
  ([the-return-warehouse-lives-in-team-return-configurations](business/order/context_decision.md#the-return-warehouse-lives-in-team-return-configurations)).
  One row per team; **no row = not set**, the state order create will refuse once its check is on
  ([create-refuses-a-team-with-no-return-warehouse](business/order/context_decision.md#create-refuses-a-team-with-no-return-warehouse)).
  - **In the order context, not in `team_infos`**, because order create is what reads it — its own
    table, no call to team_service. It replaced `team_infos.return_warehouse_id` (dropped by team 00009).
  - **`UNIQUE (team_id)` is what makes the Set one `INSERT … ON CONFLICT DO UPDATE`**, so two managers
    saving at once leave one row holding the later warehouse.
  - **Any warehouse** ([a-team-may-pick-any-return-warehouse](business/order/context_decision.md#a-team-may-pick-any-return-warehouse)):
    nothing checks the pair. `CHECK (warehouse_id > 0)` because there is no clear — a team without one
    has no row.
  - Starts **empty**: the rollout is the table and its screen, a row for every team, then the check.
- **`product_return_maps`** (00024) — which of a selling team's **own** products a **borrowed** product (another
  team's, sold by this one) comes back as when its order is returned
  ([the-return-map-is-selling-services-and-read-by-ids](technical/frontend/order_create_decision.md#the-return-map-is-selling-services-and-read-by-ids),
  the owner's [order_return.md](business/order/order_return.md) §Table Must Have item 2).
  - **`UNIQUE (team_id, shared_product_id)` — on the source, not the pair**
    ([the-map-is-unique-on-its-source](business/order/context_decision.md#the-map-is-unique-on-its-source)): one own
    product per borrowed product per team. It is the write's `ON CONFLICT … DO NOTHING` arbiter, so two people mapping the
    same product at once leave one row and both are handed it; and it is the index both reads use (`ProductReturnMapByIds`,
    and order create's check).
  - **Written once** ([a-return-map-is-written-once](business/order/context_decision.md#a-return-map-is-written-once)):
    nothing updates a row, so `updated_at` mirrors `created_at`. Moving a team off a pair is a stock transfer, not an
    `UPDATE`.
  - **Order create refuses a borrowed line with no row**
    ([a-borrowed-line-needs-its-map-at-create](business/order/context_decision.md#a-borrowed-line-needs-its-map-at-create)),
    on both doors; an own line never reads the table
    ([an-own-line-never-touches-the-map](business/order/context_decision.md#an-own-line-never-touches-the-map)).
  - Both product ids are opaque product_service ids with no FK. Ownership — the borrowed one is another team's, the own
    one is this team's — is checked by the write against product_service; the table only refuses a product mapped to
    itself (`CHECK (shared_product_id <> own_product_id)`). No `warehouse_id`: a map is a catalogue fact.
- **`order_daily_reports`** / **`order_event_logs`** (00030) — the ORDER METRICS' report and its fold's dedup
  ([order_statistic_metric.md](business/order/order_statistic_metric.md)). ⚠ **Both are derived**: built by
  selling_service's own webhook from `OrderPlaced`, `OrderCancelled` and `OrderStatusChanged`
  ([a-report-is-fed-by-events-only-for-now](business/analytic/context_decision.md#a-report-is-fed-by-events-only-for-now));
  nothing on a write path reads them.
  - **One row per (day, metric, seller, shop, warehouse, creator)** — the upsert target, so two moves on one day ADD.
    The day is the move's own instant as a Jakarta date
    ([a-fact-counts-on-the-day-it-happened](business/order/order_statistic_metric_decision.md#a-fact-counts-on-the-day-it-happened));
    everything else is read off the order, which does not change after it is placed.
  - **`created_at` is indexed** (00031): every order metric answers *as of* the newest claim, `MAX(created_at)`
    ([a-money-metric-says-as-of-when](business/analytic/rpc_provide_decision.md#a-money-metric-says-as-of-when)).
  - **The claim is the dedup**: `order_event_logs`' `INSERT … ON CONFLICT (id) DO NOTHING` in the fold's own transaction,
    on the EVENT id, so a redelivery counts nothing. Raced: 40/40, no increment lost, no event counted twice.
  - **Two scope indexes**, `(team_id, metric, day)` and `(warehouse_id, metric, day)` — a seller's and a warehouse's reads
    ([a-warehouse-reads-the-orders-it-ships](business/order/order_statistic_metric_decision.md#a-warehouse-reads-the-orders-it-ships)).
    Root reads every row; over 100 000 rows a year of it is a 13–30 ms scan.
  - **Not backfilled.** Orders placed before the fold ran have no row
    ([are-past-orders-folded](business/order/order_statistic_metric_decision.md#the-order-metrics-count-from-the-fold-onward)).
  - **`warehouse_fee` rows are SIGNED** (00038 widens the `metric` CHECK): Warehouse Fee
    ([the-warehouse-fee-prototype-is-accepted](business/analytic/rpc_provide_decision.md#the-warehouse-fee-prototype-is-accepted))
    is net, each on its own day — a placement adds +1 / + the order's frozen `warehouse_fee` on the placement day, a cancel
    −1 / − the fee on the cancel's day
    ([a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day](business/analytic/rpc_provide_decision.md#a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day)).
    `order_count` is the fee transactions, `total` the fee amount, `mp_total` 0. Written in the same claim as the
    `created` / `cancelled` row; orders folded before 00038 are not refolded.
  - **A move counts under the shop the order was in AT the move** (00051): the from-shop of the first
    `order_shop_changes` row after the move's timeline row, else `orders.shop_id` — so a fix of the order's shop never
    re-files a past day, in the fold or the re-fold.
  - **`moves_*` rows are Order status moves' eight COUNTS** (00052 widens the `metric` CHECK, 00053 adds
    `moves_disputes_resolved`;
    [the-order-status-moves-prototype-is-accepted](business/analytic/rpc_provide_decision.md#the-order-status-moves-prototype-is-accepted)):
    one value per status an order moved INTO — `moves_confirmed` (processed), `moves_back_to_pending` (pending, after the
    placement's own row), `moves_packed` (`moves_picked` until 00057; a move into the new `picked` of 00066 has no count yet), `moves_handed_over` (shipping), `moves_shipped`, `moves_problem`,
    `moves_completed` (from shipped or a resolved problem), and `moves_disputes_resolved` (00053 — a resolve, problem →
    completed, counted BESIDE its `moves_completed`, which keeps every resolve; the previous status row on the order's
    timeline tells a resolve) — folded from `OrderStatusChanged` on the move's own day under
    the order's creator; `order_count` the moves, `total` and `mp_total` always 0 (counts only). Same key and indexes as
    the five; not backfilled — a move made before 00052 has no row, a resolve before 00053 its `moves_completed` only
    ([the-order-metrics-count-from-the-fold-onward](business/order/order_statistic_metric_decision.md#the-order-metrics-count-from-the-fold-onward)).
- **`order_shop_changes`** (00051) — one row per FIX OF AN ORDER'S SHOP
  ([an-orders-shop-is-fixed-and-counted-on-the-day](business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day),
  `OrderShopUpdate`): the shop it was filed under, the one it moved to, and the note row (`Toko: A → B`) it wrote, all
  under the order's row lock. **Append-only.** Read by the order metrics: the as-of lookup `(order_id, timeline_log_id)`
  — which shop a past move counts under — and the re-fold's `(team_id, created_at)` day read; the fix itself counts on
  its own day, every metric the order had counted −1 under the old shop and +1 under the new.
  `CHECK (from_shop_id <> to_shop_id)`: naming the shop it is in writes nothing.

`backend/services/category_service/db_migrations/`

```mermaid
erDiagram
    categories ||--o{ categories : "parent_id self-referential"

    categories {
        bigserial   id          PK
        text        name        "required, unique per parent among active"
        bigint      parent_id   FK "nullable self-referential, null means top-level"
        boolean     deleted     "soft delete"
        timestamptz created_at
        timestamptz updated_at
    }
```

- **`categories`** — a **global**, nested product-category taxonomy. Unlike `products`, it is **not
  team-scoped** (there is no `team_id`): root/admin curate one shared tree and every authenticated
  user reads it. `parent_id` is a **self-referential FK** to `categories(id)` — `NULL` marks a
  top-level category — so the table is a single tree the client assembles from the flat list. `name`
  is unique among **active** siblings (`UNIQUE (COALESCE(parent_id, 0), name) WHERE deleted = FALSE`,
  which folds the NULL top-level parent into one bucket), so a soft delete frees the name for reuse.
  A category with active children cannot be deleted.

---

## document_service

`backend/services/document_service/db_migrations/`

```mermaid
erDiagram
    documents ||--o{ document_shares : "may be read by"

    documents {
        text        id            PK "uuid"
        bigint      team_id       "owning team, opaque cross-service id, no FK"
        text        resource_type "general | profile_picture | product_image | order_receipt | payment_proof | settlement_statement | order_export | table_export | order_labels | app_file | app_icon (CHECK)"
        text        object_key    "storage path, incoming then assets on confirm"
        text        mime_type
        bigint      size_bytes
        text        filename
        bigint      created_by_id "uploader, best-effort audit"
        boolean     is_override   "the uploader was Root or the Administrator, not a member (00009)"
        text        status        "pending or active"
        text        public_url    "public resource types only"
        text        thumbnail_key "generated thumbnail path for images"
        text        thumbnail_url "public thumbnail url for public images"
        timestamptz created_at
        timestamptz updated_at
    }

    document_shares {
        bigserial   id          PK
        text        document_id FK "-> documents(id) ON DELETE RESTRICT — a shared file cannot be deleted by accident"
        bigint      team_id     "the team that may now read it, opaque, no FK"
        bigint      granted_by  "who granted it, opaque user id"
        boolean     is_override "the granter was Root or the Administrator, not a member of the OWNER team (00009)"
        timestamptz created_at
    }
```

- **`documents`** — metadata for one stored file; the bytes live in object storage, not the DB.
  Team-scoped (`team_id` opaque, no FK). `status` goes `pending` → `active` on ConfirmUpload, which
  also moves `object_key` from the `incoming/` prefix to `assets/`. `public_url`/`thumbnail_url` are
  set only for public resource types (`profile_picture`, `product_image`); an image upload also gets
  a generated thumbnail. `order_receipt` (an order's courier slip or the marketplace's PDF) is
  **private** like `general` — it names a buyer and an address, so it is read through a short-lived
  signed URL rather than a stable public one. So is `payment_proof` (a-payment-must-carry-proof): a
  transfer slip names an account number. And `settlement_statement` (`00006`) — the .xlsx the settlement
  importer stores under the hash of its bytes before it reads it: it lists every order and what the
  platform took. And `order_export` (`00008`) — an order list exported as .xlsx
  ([one-export-is-the-list-as-a-file](technical/frontend/warehouse_order_list_decision.md#one-export-is-the-list-as-a-file)),
  stored as the person who exported it: it names buyers and their phone numbers. And `table_export` (`00010`) — a
  screen's table exported as .xlsx the same way, a supplier page tab's
  ([each-supplier-tab-exports-its-own-table](technical/frontend/suppliers_decision.md#each-supplier-tab-exports-its-own-table)).
  And `order_labels` (`00011`) — several orders' shipping labels merged into ONE PDF for the warehouse that prints them
  ([a-warehouse-prints-the-labels-of-orders-it-ships](technical/frontend/warehouse_order_list_decision.md#a-warehouse-prints-the-labels-of-orders-it-ships)):
  written ACTIVE by the order service's `OrderLabels` under the WAREHOUSE's team (never uploaded — `RequestUpload`
  refuses the type), its object straight under `assets/`; private, since every label on it names a buyer. And `app_file`
  (`00013`) — one version's file of an app the root team publishes, e.g. the San Warehouse Extension's .zip
  ([root-publishes-apps-and-the-teams-download-them](business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them)):
  private, filed under the ROOT TEAM, uploaded only by Root, up to 50 MiB (every other type 15 MiB), read by the teams the
  app is shown to through the app service's in-process door (`AppFileURL`), never a share, and kept until Root deletes it. And
  `app_icon` (`00014`) — an app's icon
  ([apps-get-a-detail-page-an-icon-and-a-markdown-guide](business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide)):
  PUBLIC like a profile picture (its `public_url` set at confirm and copied onto the app), filed under the ROOT TEAM,
  uploaded only by Root, a PNG, JPEG or WebP up to 1 MiB, never swept — deleted when Root replaces or removes it or
  deletes the app. A partial index on `created_by_id` WHERE `resource_type = 'profile_picture'` (`00007`) serves
  `ProfilePictureErase` ([erase-deletes-the-photo-file](business/user/context_decision.md#erase-deletes-the-photo-file)),
  which deletes every photo one person uploaded — removing their share rows first, deliberately, since `RESTRICT`
  would otherwise refuse it. The three GENERATED types (`order_labels`, `table_export`, `order_export`) are swept
  seven days after they are made — the object and the row, never a shared one
  ([generated-files-are-kept-seven-days](technical/architecture/context_decision.md#generated-files-are-kept-seven-days)):
  a partial index on `(created_at, id)` WHERE `resource_type` is one of the three (`00012`) serves the sweep's
  oldest-first pick, and holds about a week of rows however large the table grows.

- **`document_shares`** — the ONE way a document is readable outside the team that owns it
  ([a-payment-must-carry-proof](business/balance/context_decision.md#a-payment-must-carry-proof)).
  `GetDownloadUrl` matches the owning team **OR** a share row, and nothing else.
  - **The grant is made by the OWNER, in the owner's scope.** No service asks another service for
    permission, and `document_service` never learns what a payment is — it learns *"team X may read
    document D"*, which the owner is entitled to assert about their own file.
  - ⚠ **The alternative was rejected and is worth not re-proposing**: an internal, non-team-scoped
    signing path so `liability_service` could vouch for the reader. It works, and it replaces *there
    is no read without a row saying you may* with *trust that service* — one bug in its relation
    check would leak every private file in the system.
  - ⚠ **`ON DELETE RESTRICT` is the point, not a default.** A creditor accepted or rejected a payment
    by looking at the file, so evidence for a decision somebody may be asked about later cannot be
    withdrawn by the party who supplied it. **There is no unshare** for the same reason.
  - Unique on `(document_id, team_id)`: granting twice is the same fact, so a retry is a no-op rather
    than a second row or an error.
- **`is_override`** (`00009`) on `documents` and `document_shares` — the uploader, or the granter, was Root or the
  Administrator inside a team they hold no role in
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
  A share is judged in the OWNER's scope, never the reader's. A repeated grant is a no-op, so the first granter's answer
  stays. Rows from before the column read false.

---

## inventory_service

`backend/services/inventory_service/db_migrations/`

```mermaid
erDiagram
    placements {
        bigserial   id           PK "the screen says Racks (00028 renamed racks)"
        bigint      warehouse_id "the WAREHOUSE team it stands in, opaque, no FK"
        text        code         "the label on the shelf, saved trimmed and lowercase (a-01-3) - CHECK; unique per warehouse among those in use"
        text        name         "optional human name"
        text        description
        timestamptz deleted_at   "soft delete, only at zero stock; NULL = in use"
        timestamptz created_at
        timestamptz updated_at
    }

    restocks ||--o{ restock_items : "restock_id"
    restocks ||--o{ restock_logs : "restock_id"
    restock_logs ||--o{ restock_log_changes : "what an edit changed (00049)"
    restock_items ||--o{ restock_problem_items : "restock_id, product_id"
    restock_items ||--o{ restock_count_corrections : "corrected after accept (00043)"

    restocks {
        bigserial   id                 PK
        bigint      team_id            "SELLING team that raised it, opaque, no FK (requesting_team_id until 00030)"
        bigint      warehouse_id       "target WAREHOUSE team that accepts it, opaque, no FK"
        text        status             "ongoing / arrived / accepted / lost / cancelled (mapper-guarded, #80)"
        text        kind               "00076: restock / create_batch (a created batch - no account, parcel or money), DEFAULT restock"
        text        invoice_ref_id     "the store's INVOICE reference (order_ref until 00030), held by one restock of the team not cancelled (00048)"
        text        receipt            "optional: courier tracking number (resi), held by one restock of the team not cancelled (00048)"
        text        receipt_file       "a photo of the label; '' = none"
        bigint      shipment_id        "the courier, opaque shipment_service id, no FK; 0 = not named"
        bigint      finance_account_id "the account that paid, opaque financial_account_service id; 0 = raised before it was required"
        bigint      transaction_id     "the accept's inventory transaction; 0 until accepted. Indexed (00041)"
        float8      shipment_cost      "the freight the selling team paid, CHECK >= 0 (shipping_cost until 00030)"
        float8      subtotal           "00030: sum of line totals, written by every create and edit"
        float8      total              "00030: subtotal + shipment_cost, never the courier's charge"
        float8      warehouse_additional_cost "the courier's ONE charge at the door, CHECK >= 0; outside the total, inside the unit price"
        text        warehouse_additional_cost_note "what the charge was for — optional, '' = none"
        text        warehouse_additional_cost_file "the courier's slip photo (00052): the warehouse's document_service upload id, kept by the accept only beside a charge above 0; '' = none"
        text        payment_type       "RestockPaymentType as text (shopee_pay/bank_account); read-only history"
        bigint      created_by_user_id "who RAISED it, opaque user_service id, no FK; 0 = not recorded"
        bigint      arrived_by_user_id "who SIGNED for the box; 0 = not signed"
        bigint      accepted_by_user_id "who COUNTED it; 0 = not accepted yet"
        bigint      lost_by_user_id    "who GAVE IT UP as lost; 0 = not lost"
        bigint      cancelled_by_user_id "who CALLED IT OFF; 0 = not cancelled"
        timestamptz arrived_at         "nullable: when the box was signed for"
        timestamptz accepted_at        "nullable: when the warehouse accepted"
        timestamptz lost_at            "nullable: when it was given up as lost"
        timestamptz cancelled_at       "nullable: when the selling team called it off"
        timestamptz created_at
        timestamptz updated_at
    }

    restock_logs {
        bigserial   id                 PK
        bigint      restock_id         FK "-> restocks(id), ON DELETE CASCADE"
        text        from_status        "status words as restocks stores them; '' = the create"
        text        to_status          "the same as from_status for an edit"
        bigint      actor_user_id      "who did it, opaque user_service id, no FK; 0 = not recorded"
        boolean     is_override        "the actor was Root or the Administrator, not a member of the scoped team (00034)"
        text        description        "what moved it; an edit's is the bare word edited, its changes under it"
        timestamptz created_at         "WHEN IT HAPPENED, set by the writer; 00030 folded the backfill's at into it"
    }

    restock_log_changes {
        bigserial   id                 PK "the order the edit wrote them in"
        bigint      restock_log_id     FK "-> restock_logs(id), ON DELETE CASCADE"
        text        field              "CHECK: warehouse, receipt, receipt_file, shipment, invoice_ref, finance_account, shipment_cost, note, warehouse_note (00053), line_added, line_removed, line_count, line_total, line_note, line_supplier, line_store"
        bigint      product_id         "the line's product; 0 for the restock's own field (CHECKed against field)"
        text        product_name       "the line's name as the restock carried it at the edit; empty for the restock's own"
        text        before_value       "decimal count or amount, decimal id, or words; empty = none"
        text        after_value        "the same; empty = none"
    }

    restock_items {
        bigserial   id                 PK
        bigint      restock_id         FK "-> restocks(id), ON DELETE CASCADE; UNIQUE with product_id"
        bigint      product_id         "opaque product_service id, no FK; once per restock"
        text        product_code       "snapshot at raise time, sku until 00033"
        text        name               "snapshot"
        bigint      count              "how many were ORDERED, CHECK > 0 (quantity until 00030)"
        float8      total              "THE LINE TOTAL, the truth, CHECK >= 0 (total_price until 00030)"
        float8      price_unit         "00030: total / count, for display, rewritten whenever either changes"
        bigint      received_count     "what was IN THE BOX, broken included; 0 until accepted (received_quantity, good units only, until 00030)"
        bigint      supplier_id        "the line's supplier, opaque supplier_service id, nullable"
        bigint      supplier_channel_id "the line's store, opaque supplier_service id, nullable"
        text        note               "the selling team's note on the line"
        timestamptz created_at
        timestamptz updated_at
    }

    restock_problem_items {
        bigserial   id                  PK
        bigint      restock_id          FK "with product_id -> restock_items(restock_id, product_id), ON DELETE CASCADE"
        bigint      product_id          "the line's product — a product IS its line"
        bigint      supplier_channel_id "the line's store, copied at accept, nullable"
        text        problem_type        "broken | missing, CHECKed; UNIQUE with restock_id, product_id"
        bigint      count               "CHECK > 0"
        float8      price_unit          "the LANDED unit price, filled at accept, CHECK >= 0"
        float8      total               "price_unit x count, CHECK >= 0"
        text        note                "the warehouse's optional note"
        text        photo_file          "the broken units' photo (00052): the warehouse's document_service upload id at Terima; '' = none; CHECK only a broken row holds one"
        timestamptz created_at
    }

    restock_count_corrections {
        bigserial   id              PK
        bigint      restock_id      FK "indexed with id - the detail's read"
        bigint      restock_item_id FK "the line"
        bigint      product_id
        bigint      warehouse_id    "the receiving warehouse"
        bigint      team_id         "the selling team - the goods' owner"
        bigint      transaction_id  FK "the adjustment - indexed, the history's label"
        bigint      batch_id        FK "the line's batch the units moved in - indexed"
        bigint      placement_id    FK "the named rack"
        bigint      from_count      "the line's received count before"
        bigint      to_count        "and after"
        bigint      units_out       "from minus to - CHECKed, never 0; below 0 = units in"
        double      price_unit      "the batch's price, exact"
        double      total           "signed like units_out"
        text        reason          "required, not blank"
        bigint      actor_user_id
        boolean     is_override     "Root or the Administrator from outside"
        timestamptz created_at
    }

    warehouse_products {
        bigserial   id            PK
        bigint      warehouse_id  "opaque team_service id (a WAREHOUSE team), no FK"
        bigint      product_id    "opaque product_service id, no FK"
        bigint      owner_team_id "the product's owner, its selling team - NOT NULL, above 0, no FK"
        timestamptz created_at
    }
```

- **`warehouse_products`** (#142) — WHICH PRODUCTS A WAREHOUSE HANDLES. A warehouse must not see the
  whole catalogue: it holds no products of its own (products belong to selling teams), so a
  team-scoped product list shows it nothing useful. This is the list it should see instead.
  - **Written by `RestockRequestCreate`**, in the same transaction as the request (owner,
    2026-07-20): asking a warehouse to stock something is what makes that product visible there, and a
    request whose products the crew cannot see is one nobody can act on. A transfer's create links its products to the
    receiving warehouse the same way (a-transfer-links-its-products-to-the-receiver).
  - **Not derivable from the rack rows**, which is why it is its own table rather than a query over
    them. A product asked for but not yet received has no stock level at all, and the crew
    expecting it still have to be able to find it. "Handles" and "currently holds" are two facts.
  - `UNIQUE (warehouse_id, product_id)` — the arrangement exists once. Writers upsert with
    `ON CONFLICT DO NOTHING`, because a second restock request for a product a warehouse already
    stocks is the normal case, not an error worth failing the request over.
  - **`owner_team_id`** (inventory 00047, [the-warehouse-link-names-its-owner-team](business/inventory/context_decision.md#the-warehouse-link-names-its-owner-team))
    — the team that OWNS the product, its selling team. Every writer names it: a restock's create and update (the
    restock's team), a transfer's create (the transfer's team, for the receiver's link), an order's return (the selling
    team its batches are minted for). A product has one owner, so the key stays `(warehouse_id, product_id)` and an
    upsert never overwrites a stored owner: a writer naming ANOTHER team is logged as a warning and the row kept. The
    migration filled existing rows from inventory's own rows naming the product (batches, restock lines, transfer lines,
    stock lines) and refuses while any link has two owners or none. No index: nothing reads the column yet.
  - **The warehouse's product list reads it** (inventory 00077, backlog #563,
    [a-warehouses-product-list-is-its-links](business/inventory/context_decision.md#a-warehouses-product-list-is-its-links)):
    `WarehouseStockList` lists every link of the warehouse, at 0 too, through `warehouse_products_warehouse_idx`. 00077
    is data only — one link per `(warehouse_id, product_id)` a batch names, its owner the batch's `team_id`,
    `ON CONFLICT DO NOTHING` — so every product listed before stays listed. Nothing unlinks by itself.
  - It lives in **inventory_service** because this service already owns warehouse×product facts
    (`batches` and `product_placements` are keyed on that pair) and owns the restock flow that writes it — so no
    cross-service write is needed to maintain it (HARD RULE 3).
- **Stock lives in the decided ledgers** — see [The decided ledgers](#the-decided-ledgers-00025-00026) below. `00029`
  **dropped** the tables they replaced: `stock_levels` and `stock_movements` (→ `product_placements` and their log),
  `stock_batches` and `stock_shelf_batches` (→ `batches` and their log — a rack counts units per product, never per
  batch), `stock_owner_movements` (→ the owner's `batch_logs`, the owner being `batches.team_id`) and
  `restock_received_placements` (→ the restock accept's own rack rows). Its down half is not reversible: nothing is in
  production and development data is reseeded (no-switch-over-the-ledgers-replace-todays-tables).
- **`legacy_suppliers`** / **`legacy_supplier_channels`** — **DROPPED** (`00046_drop_legacy_suppliers`). They were
  `suppliers` and `supplier_channels`; `00023_legacy_suppliers` renamed them — and their indexes and sequences, whose
  names are schema-wide — so supplier_service's `00001` could create its own under the decided names (every service
  shares one database; the-supplier-gets-its-own-service), and `san supplier move` copied their rows into
  supplier_service with the ids kept (existing-suppliers-move-with-their-ids). Once the move had run on every database,
  `00046` dropped both, with their keys, indexes and sequences, and the command was retired. ⚠ Its guard REFUSES —
  nothing dropped — on a database holding a legacy row that is not in supplier_service as the move writes it (a
  supplier under its id, same team and `created_at`; an online store under its id, same supplier and `created_at`;
  an offline store was folded into its supplier, never a row): *"run san supplier move first"*, from a checkout before
  `00046`. A fresh database has no legacy row and passes. Its Down recreates the two tables EMPTY under 00023's names,
  so 00023's own Down still works. inventory_service stays pinned before supplier_service in every apply order
  (00023 still frees the names).
- **`placements`** (`racks` until `00028`) — the physical places inside one warehouse (#129); the screen still says
  Racks (the-racks-page-is-the-placement-list). Scoped to the `warehouse_id`, which **is** a team, carrying
  `use_scope`; opaque, no FK. `code` is the label someone reads off the shelf, saved **trimmed and lowercase**
  (rack-codes-are-saved-lowercase, `CHECK (code = lower(btrim(code)))`), unique per warehouse **among those in use**
  (`WHERE deleted_at IS NULL`) — a soft-deleted rack frees its label for re-use. Soft delete is `deleted_at`, allowed
  only at zero stock (a-placement-deletes-at-zero-stock). `00028` lowercased the existing codes; two that differed only
  by case in one warehouse keep the later one's id as a suffix. What a rack holds is its `product_placements` rows.
- **`restocks`** / **`restock_items`** / **`restock_problem_items`** — a SELLING team's parcel to a WAREHOUSE
  (restock.md §Table Should We Have In Restock). They were `restock_requests`, `restock_request_items` and
  `restock_damaged_units` until **`00030`** gave them the owner's names and turned their money `DOUBLE PRECISION`
  (money-is-double-in-the-api-too) in one migration. Two-sided: `team_id` (the selling team, `use_scope` on create,
  update, cancel, mark lost) raises it to a `warehouse_id` (`use_scope` on arrive, accept, labels); either side lists
  and reads it. `status` is text, mapped in the handler (no `CHECK` IN-list, cf. #80). The **accept** is one
  transaction: the row locked, the problem rows, the decided ledgers' `restock` transaction (a batch per line with good
  units, their rack rows) and the status — so the ledger and the restock never diverge.
- **The money** is double and stored as typed. A line's `total` is the truth (a-line-is-typed-as-its-total); its
  `price_unit` is `total ÷ count`, rewritten with it, for display. `restocks.subtotal` (Σ line totals) and `total`
  (`subtotal + shipment_cost`) are written by every create and every edit, never the courier's charge
  (the-couriers-charge-stays-out-of-total), which is `warehouse_additional_cost`, one per restock with its note.
- **`count` is what was ORDERED; `received_count` is what was IN THE BOX**, broken units included
  (any-warehouse-member-counts-what-arrived). Both are kept: the gap is what somebody chases the supplier about. The
  good units are `received_count − broken`; more in the box than ordered is refused
  (accept-refuses-more-than-the-line-says). Until `00030` the column was `received_quantity` and held only the good
  units; the migration added the broken back.
- **`restock_problem_items` is what never became stock** — `broken` as typed, `missing` worked out as
  `count − received_count` (a-short-unit-at-the-door-is-missing), each with the landed unit price filled by the system
  (the-problem-price-is-filled-by-the-system) and the warehouse's optional note. Keyed by **restock and product**: a
  product appears once per restock, so the product finds its line, and the composite FK to
  `restock_items (restock_id, product_id)` says so. One row per kind (`UNIQUE (restock_id, product_id, problem_type)`);
  `00030` merged the older rows of one kind on one line.
- **The photos taken at the door** (`00052`, built 2026-11-16) — `restock_problem_items.photo_file` is a line's broken
  units' photo, on its BROKEN row, so one per line (a-broken-product-carries-a-photo; the CHECK
  `restock_problem_items_photo_is_broken` refuses one on a missing row); `restocks.warehouse_additional_cost_file` is the
  courier's slip, kept with the charge it belongs to and only with a charge above 0 (the-courier-slip-has-an-optional-photo).
  Each is a document_service document id of the RECEIVING WAREHOUSE's upload (an `order_receipt`, the label photo's
  type, uploaded the moment it is picked); '' = none, and old rows read ''. Never opened by the id: `RestockDoorPhotos`
  checks the caller is a side of the restock and asks document_service, in-process, to sign it for the warehouse that
  uploaded it.
- **`restock_count_corrections`** (`00043`) — KOREKSI JUMLAH TERIMA: the receiving warehouse corrects an ACCEPTED line's
  `received_count` (the-received-count-prototype-is-accepted). One append-only row per line per correction, never a
  problem row (those hold one missing row per product and are the accept's) and never a trail row (it must not read as
  the selling team's edit). The stock record is its `adjustment` transaction's `restock_correction` batch and rack rows;
  a line's *Kurang* = its accept's missing row + Σ `units_out`; `from_count` of its first row is the accept's count
  (*dikoreksi dari*). Money at the batch's price (a-stock-in-correction-keeps-the-batch-price).
- **Where the good units went** is the accept's own rack rows in `product_placement_logs` — there is no unplaced pile
  (there-is-no-unplaced-pile). `restock_received_placements` held this until `00029` dropped it.
- **`restock_logs`** — the trail, one append-only row per status change and per edit, from and to status
  (every-status-change-is-logged, edits-are-in-the-same-trail), written in the same transaction as the change with the
  same instant. It replaced `restock_request_events` in `00024`; `00030` keyed it by `restock_id` and folded its `at`
  into `created_at` (the backfilled rows keep their moment). The columns on `restocks` stay too: the list filters and
  sorts on them, and a filter cannot reach into a child table cheaply.
- **`restock_log_changes`** (`00049`) — WHAT AN EDIT CHANGED, one append-only row per field it moved, before and after,
  under the edit's `restock_logs` row and written in the edit's transaction
  ([edits-are-in-the-same-trail](business/inventory/restock_decision.md#edits-are-in-the-same-trail)): *Kaos 10 → 12, extra
  stock* is a `line_count` and a `line_note` row. A line is named by its product and the name the restock carried for it
  (its own snapshot — a line removed later still reads); the restock's own fields have product 0. Values are text (a count
  or an amount in decimal, an id in decimal, words verbatim; empty = none). A new table, so `restock_logs` itself is
  untouched; NO backfill — an edit written before `00049` has no rows here and reads as the bare *edited* it always did.
  Read by `RestockRequestDetail` only, one preload over the trail's ids on `restock_log_changes_log_idx (restock_log_id, id)`.
- **`restock_logs.is_override`** (`00034`) — the row's actor was Root or the Administrator, inside the team the call was
  scoped to (the seller's for a create or an edit, the warehouse's for an arrive or an accept) with no role there
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
  ⚠ It is on the TRAIL, not on `restocks`: that row carries one actor column per act, so one flag could not say which
  act it meant, and every act that stamps a `*_by_user_id` writes its own trail row. The ACCEPT's row is what
  `RestockAccepted.actor_is_override` is read from, beside `accepted_by_user_id` — the live publish and the supplier
  backfill alike — so liability's courier charge says so too.
- **Who handled it, and when**: the `*_by_user_id` columns are stamped from the caller's identity, never the request
  body; opaque user_service ids with no FK, names resolved at read time. Nothing is backfilled — a restock raised
  before `00018` keeps `0` / `NULL`. The timestamps are what the list's date-range filter ranges on
  (`RestockDateField`); partial indexes on `(team_id, accepted_at)` and `(team_id, cancelled_at)` serve it.
- **A restock keeps no note of its own** (`00069`, backlog #218 —
  [a-restocks-notes-are-a-timeline-added-to-never-edited](business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)):
  its notes are its timeline, [`restock_notes`](#a-restocks-notes-a-timeline-00068). The old one-per-writer notes —
  `note` (`00006`) with `note_by_user_id` / `note_by_is_override` / `note_at` (`00050`), and `warehouse_note` with its
  three (`00053`) — were dropped by `00069`. The trail's old *note* / *warehouse_note* change rows stay: `00053`'s word in
  `restock_log_changes_field_check` is kept, and the Riwayat still reads them.
- **A resi or an Order ID is held by ONE restock of the team** (`00048`,
  [a-reference-in-use-stops-the-restock-form](technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form))
  — two partial unique expression indexes, `restocks_receipt_in_use_idx ON restocks (team_id, lower(btrim(receipt)))`
  and `restocks_invoice_ref_in_use_idx ON restocks (team_id, lower(btrim(invoice_ref_id)))`, each `WHERE status <>
  'cancelled' AND btrim(<column>) <> ''`: each reference on its own, letter case and the spaces around it aside, any status
  but cancelled, an empty one holding nothing, another team's restock not compared. A create or an ongoing edit that
  would make a second holder fails at its own write — of two concurrent saves the second waits on the first and fails —
  and inventory_v1 answers AlreadyExists naming the holder (`restock_reference_in_use.go`). The migration REFUSES on a
  database already holding such a pair and lists each (team, reference, value, restocks with their status).
- **A resi ANOTHER team's restock holds is found, never refused** (`00070`, backlog #344 — the 🔄 2026-12-09 of
  [a-reference-in-use-stops-the-restock-form](technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form))
  — [`restocks_receipt_any_team_idx`](#a-resi-another-team-holds-found-in-one-probe-00070), the resi alone under
  00048's predicate; not unique.
- **A line's supplier and store** (`supplier_id`, `supplier_channel_id`) are opaque supplier_service ids, both
  optional, the store one of the supplier's (a-line-may-name-a-supplier-without-a-channel). The handler asks
  supplier_service that a newly named one is live; one a line already holds is not re-checked, so deleting a supplier
  never bricks the restocks that name it.
- **`product_code` / `name`** (`product_code` was `sku` until `00033`) are snapshots at raise time — the product may be renamed later, and the restock must keep reading
  as it was raised.
- `payment_type` is read-only history from before paying accounts (a-restock-must-name-the-account-that-paid).
  `shipping_code` (a free-text courier code from `00003`) was never on the contract's restock, and `00030` dropped it.

### The decided ledgers (`00025`, `00026`)

Stage 1 of [the ledger build](development_state/inventory/ledgers.md): the tables that replace `stock_levels`,
`stock_movements`, `stock_batches`, `stock_shelf_batches` and `stock_owner_movements` outright
([no-switch-over-the-ledgers-replace-todays-tables](technical/stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables)).
They are written only through `inventory_service/inventory_ledgers`; `00029` dropped the old tables (stage 5).

```mermaid
erDiagram
    inventory_transactions {
        bigserial   id                PK
        bigint      warehouse_id      "opaque team id, no FK"
        bigint      team_id           "the ORDERING team for an order, the owner otherwise"
        text        tx_type           "order restock return sample transfer_in transfer_out adjustment revaluation problem found move"
        bigint      create_by_user_id
        boolean     is_override       "the creator was Root or the Administrator, not a member of the scoped team (00034)"
        boolean     is_rollback       "set once by a rollback; only a take is rolled back"
        text        description
        text        recipient         "a sample's only"
        timestamptz updated_at
        timestamptz created_at
    }
    inventory_transaction_items {
        bigserial   id               PK
        bigint      warehouse_id
        bigint      transaction_id   FK
        bigint      product_id       "UNIQUE with transaction_id - one item per product"
        bigint      product_team_id  "the product's owner"
        boolean     is_owned         "owner = the transaction's team"
        bigint      quantity         "positive; the type gives the direction"
        float8      total            "= its batch rows' value"
        timestamptz created_at
    }
    batches {
        bigserial   id                   PK
        bigint      warehouse_id
        bigint      team_id              "the owner, never changed"
        bigint      product_id
        bigint      transaction_id       FK "the transaction that minted it - indexed (00044)"
        float8      price_unit
        bigint      stock_count          "CHECK >= 0"
        float8      stock_valuation      "the truth; exactly 0 at 0 units"
        bigint      init_stock_count
        float8      init_stock_valuation
        bigint      supplier_id
        bigint      supplier_channel_id
        timestamptz expired_at           "read by the expiry report only"
        timestamptz updated_at
        timestamptz created_at
    }
    batch_logs {
        bigserial   id                    PK "append-only, read in id order"
        bigint      batch_id              FK
        bigint      transaction_id        FK
        text        change_type           "the tx type, or broken or lost for a problem"
        bigint      change_count          "signed"
        float8      change_valuation      "signed"
        bigint      stock_count_after
        float8      stock_valuation_after
        float8      price_unit_after
        bigint      actor_id
        timestamptz created_at
    }
    batch_price_logs {
        bigserial   id               PK
        bigint      batch_id         FK
        float8      new_price_unit
        float8      delta_price_unit "a mint's is the whole price"
        bigint      actor_id
        timestamptz created_at
    }
    product_placements {
        bigserial   id           PK
        bigint      team_id      "the owner"
        bigint      warehouse_id
        bigint      product_id   "UNIQUE with placement_id"
        bigint      placement_id FK "-> placements (00028)"
        bigint      stock_count  "CHECK >= 0"
        timestamptz updated_at
        timestamptz created_at
    }
    idempotency_order_check {
        bigserial   id              PK
        text        idempotency_key "UNIQUE - the order form's K"
        bigint      transaction_id  FK "NULL = released before anything was taken. Indexed (00041)"
        timestamptz created_at
    }
    product_placement_logs {
        bigserial   id             PK "append-only, read in id order"
        bigint      product_id
        bigint      placement_id   FK
        bigint      transaction_id FK
        text        change_type    "the tx type, or broken or lost for a problem"
        bigint      stock_change   "signed"
        bigint      stock_after    "CHECK >= 0"
        bigint      actor_id
        timestamptz created_at
    }
    inventory_transactions ||--|{ inventory_transaction_items : "lists"
    inventory_transactions ||--o{ batches : "mints"
    inventory_transactions ||--o{ batch_logs : "moves"
    inventory_transactions ||--o{ product_placement_logs : "moves"
    batches ||--o{ batch_logs : "state of"
    batches ||--o{ batch_price_logs : "prices"
    product_placements ||--o{ product_placement_logs : "state of"
    inventory_transactions |o--o| idempotency_order_check : "claimed by K"
```

- **Money is `double precision`**, compared at 4 places through `pkgs/san_money`, never with `=`
  ([stock-money-is-float64-compared-at-4-digits](technical/stock/design_decision.md#stock-money-is-float64-compared-at-4-digits)).
- **Logs are append-only** — no `updated_at`, no UPDATE, no DELETE
  ([ledger-logs-are-append-only](technical/ledger/mutation_and_ledger_decision.md#ledger-logs-are-append-only)).
- **Two invariants**, checked by `inventory_ledgers.Verify` in every mutation's test: both ledgers move the same units
  per product, and an item equals its batch rows.
- **Each log is indexed by its transaction alone** — `batch_logs_transaction_idx` and, since `00031`,
  `product_placement_logs_transaction_idx (transaction_id)`, which replaced `(warehouse_id, transaction_id)`: every
  reader asks by transaction and none names the warehouse
  ([placement-logs-are-indexed-by-transaction](technical/stock/design_decision.md#placement-logs-are-indexed-by-transaction)).
- **The reserve read has its own index** — `00032` `batches_owner_product_idx ON batches (team_id, product_id) WHERE
  stock_count > 0`: the take and `StockTakeQuote` sum an owner's stock of a product across EVERY warehouse in one grouped
  read, and every other batches index leads with `warehouse_id`
  ([the-reserve-is-read-once-for-every-line](business/inventory/order_decision.md#the-reserve-is-read-once-for-every-line)).
- **A supplier's goods are read by supplier** — `00039` `batches_supplier_idx ON batches (supplier_id, supplier_channel_id,
  warehouse_id)`: `SupplierGoods` (the supplier pages' Terjual / Siap / Gudang terkait) sums the batches minted with a
  supplier's id, grouped by store or warehouse; without it every read scanned every batch.
- **A supplier's goods of one product are found by store** — `00063` `batches_supplier_product_idx ON batches
  (supplier_id, supplier_channel_id, product_id, warehouse_id)`, beside `batches_supplier_idx`: a supplier page's Produk tab
  (`SupplierStoreProductGoods`) looks each row's batches up by supplier, store and product (and the Gudang terkait chip's
  warehouse); without the product every row walked all the store's batches — a big supplier's 200 rows 0.7–1.3 s → 41–77 ms.
  Full, not partial: Siap sums emptied batches too. Under a chip the cached generic plan still picks `batches_supplier_idx`
  (a pure index — `a-pure-index-is-added-without-asking`;
  [SupplierGoods.md](../audits/services/inventory_service/performances/SupplierGoods.md) Finding 3).
- **A product's every batch is read by its owner** — `00062` `batches_owner_product_all_idx ON batches (team_id,
  product_id)`, beside the take's partial `batches_owner_product_idx`: Pemasok (`ProductSupplierGoods`) and Riwayat Stok
  (`OwnerStockHistory`, `DiscoverStockHistory`) read a product's batches across EVERY warehouse, emptied ones included;
  without it the read was a seq scan or a non-leading index scan (a pure index — `a-pure-index-is-added-without-asking`;
  [OwnerStockHistory.md](../audits/services/inventory_service/performances/OwnerStockHistory.md) Finding 2).
- **What a history row came from is found by transaction** — `00041` `idempotency_order_check_transaction_idx ON
  idempotency_order_check (transaction_id)` and `restocks_transaction_idx ON restocks (transaction_id)`: every stock
  history row names its order key or restock receipt (`ledger_history.go`'s `refExpr`), and the owner's history works
  that out for every row of the product; without them each row scanned both tables — 12.5 s for a product with 3 000
  takes, ~19 ms with them ([OwnerStockHistory.md](../audits/services/inventory_service/performances/OwnerStockHistory.md)).
- **A warehouse's accepted restocks are read by month** — `00051` `restocks_warehouse_accepted_at_idx ON restocks
  (warehouse_id, accepted_at) WHERE accepted_at IS NOT NULL`, the warehouse side's twin of `restocks_accepted_at_idx
  (team_id, accepted_at)`: the warehouse list's *Ongkir COD dibayar* card (`RestockCodPaidStat`,
  [the-warehouse-sees-the-cod-it-paid](technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)) sums
  the courier's charge over the restocks a warehouse accepted this month; with only `restocks_warehouse_idx` it read every
  restock ever sent there — 21.7 ms → 0.56 ms for a month at 50 000 restocks into one warehouse. A pure index
  ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)).
- **Written set-based** — a write locks each ledger's rows in one statement, works the rows out in memory, and stores
  each table with one `UPDATE … FROM unnest(…)` or one multi-row `INSERT`, however many lines
  ([ledger-writes-are-set-based](technical/stock/design_decision.md#ledger-writes-are-set-based)).
- **An override is stamped on the transaction** — `inventory_transactions.is_override` (`00034`): its creator was Root
  or the Administrator inside the team the call was scoped to, with no role there
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
  `batch_logs`, `product_placement_logs` and `batch_price_logs` are the transaction's lines and read it through
  `transaction_id`. ⚠ Except a ROLLBACK's rows: they are written under the original transaction with the releaser in
  `actor_id`, so whether the RELEASE was an override is recorded nowhere in inventory (a transfer's cancel is still
  stamped, on its `warehouse_transfer_logs` row; an order's release is not).

### Warehouse transfers (`00027`)

A selling team moving its own stock from warehouse A to warehouse B
([warehouse_transfer_decision.md](business/inventory/warehouse_transfer_decision.md)). Its two legs are ledger
transactions — `transfer_out` at create, `transfer_in` at accept — so these tables hold only what the ledgers cannot:
the trip, the lifecycle, and what went wrong at B's door. **A line's pick list and B's put-away are not stored here**:
they are the legs' `product_placement_logs`, read back.

```mermaid
erDiagram
    warehouse_transfers {
        bigserial   id                             PK
        bigint      team_id                        "the selling team that owns the goods"
        bigint      from_warehouse_id              "A - CHECK not to_warehouse_id"
        bigint      to_warehouse_id                "B"
        text        status                         "created process shipped arrived accepted cancel lost - in transit: created to arrived and lost, partial index (00045)"
        text        note
        float8      total                          "sum of the items' totals"
        bigint      shipment_id                    "0 = none"
        text        receipt                        "optional"
        text        receipt_file                   "optional"
        float8      shipment_cost                  "the team's expense - CHECK 0 or an account"
        bigint      finance_account_id             "0 when the cost is 0"
        bigint      cost_revision                  "bumped by each edit that moves money - the edit's event id"
        float8      warehouse_additional_cost      "the courier's charge at B - its note optional since 00065"
        text        warehouse_additional_cost_note
        bigint      outbound_transaction_id        FK "the transfer_out"
        bigint      inbound_transaction_id         FK "the transfer_in, NULL until accepted"
        bigint      created_by_user_id
        bigint      processed_by_user_id           "and processed_at - likewise shipped, arrived, accepted, cancelled, lost"
        timestamptz updated_at
        timestamptz created_at
    }
    warehouse_transfer_items {
        bigserial   id            PK
        bigint      transfer_id   FK
        bigint      product_id    "UNIQUE with transfer_id"
        text        product_code  "snapshot at create, sku until 00033"
        text        name          "snapshot at create"
        bigint      count         "sent - CHECK above 0"
        float8      price_unit    "total over count, display only"
        float8      total         "what the out-leg took"
        bigint      arrived_count "in the box at B, broken included - CHECK not above count"
        timestamptz created_at
    }
    warehouse_transfer_problem_items {
        bigserial   id           PK
        bigint      transfer_id  FK
        bigint      product_id   "UNIQUE with transfer_id and problem_type"
        text        problem_type "broken missing"
        text        note
        bigint      count
        float8      price_unit   "total over count, display only"
        float8      total        "priced from the layers it came off, newest first"
        timestamptz created_at
    }
    warehouse_transfer_count_corrections {
        bigserial   id               PK
        bigint      transfer_id      FK "indexed with id"
        bigint      transfer_item_id FK
        bigint      product_id
        bigint      warehouse_id     "B, the receiver"
        bigint      team_id          "the owning team"
        bigint      transaction_id   FK "the adjustment - indexed"
        bigint      batch_id         FK "B's batch this piece moved in - indexed"
        bigint      layer_batch_id   FK "the source batch at A it stands for"
        bigint      placement_id     FK
        bigint      from_count       "the LINE's count before"
        bigint      to_count         "and after"
        bigint      units_out        "THIS piece's - one row per batch moved"
        double      price_unit
        double      total
        text        reason
        bigint      actor_user_id
        boolean     is_override
        timestamptz created_at
    }
    warehouse_transfer_logs {
        bigserial   id            PK
        bigint      transfer_id   FK
        text        from_status   "empty on the first row"
        text        to_status
        bigint      actor_user_id
        boolean     is_override   "the actor was Root or the Administrator, not a member of the scoped team (00034)"
        text        description
        timestamptz created_at
    }
    warehouse_transfers ||--|{ warehouse_transfer_items : "sends"
    warehouse_transfers ||--o{ warehouse_transfer_problem_items : "found wrong at B"
    warehouse_transfer_items ||--o{ warehouse_transfer_count_corrections : "corrected at B (00043)"
    warehouse_transfers ||--|{ warehouse_transfer_logs : "trail"
    warehouse_transfers }o--|| inventory_transactions : "out-leg"
    warehouse_transfers }o--o| inventory_transactions : "in-leg"
```

- **Money is `double precision`** like the ledgers', and the contract carries it as `double`, unrounded
  (money-is-double-in-the-api-too).
- **`warehouse_transfer_count_corrections`** (`00043`) — the transfer's KOREKSI JUMLAH TERIMA at B, as
  `restock_count_corrections`, but a line may move SEVERAL of B's batches (one per source layer), so one correction of
  a line is one row per batch it moved: `from_count` / `to_count` are the line's, `units_out` the piece's, and
  `layer_batch_id` the source batch the piece's batch stands for — so a batch a correction minted for a layer that had
  none at the accept is found again by the next. `transfer_correction` batch and rack rows.
- **Indexed for each side's list**, newest first: `(team_id, id DESC)`, `(from_warehouse_id, id DESC)`,
  `(to_warehouse_id, id DESC)`.
- **The team's transfers in transit have their own index** — `00045` `warehouse_transfers_in_transit_idx ON
  warehouse_transfers (team_id, to_warehouse_id) WHERE outbound_transaction_id IS NOT NULL AND status IN ('created',
  'process', 'shipped', 'arrived', 'lost')`, partial: the in-transit figure of `OwnerStockByIds` / `OwnerStockStat`
  ([the-transfer-is-where-goods-in-transit-are](business/inventory/warehouse_transfer_decision.md#the-transfer-is-where-goods-in-transit-are))
  reads a team's few open transfers, under the receiving warehouse with the lens; without it every read walked the
  team's whole transfer history, and the stat's sum scanned the table (4–5 ms → 1–2 ms at 10 000 transfers a team,
  [rpc.md](services/inventory_service/rpc.md#in-transit)).
- **The courier's charge needs no note** (`00065`) — `warehouse_transfers_charge_has_note` (`00027`: a charge above 0
  carried a note) is dropped: what the charge was for is optional
  ([the-couriers-charge-note-is-optional](business/balance/context_decision.md#the-couriers-charge-note-is-optional)),
  as on `restocks` and `custom_shipments`, whose note columns never had a CHECK.
- **`warehouse_transfer_logs.is_override`** (`00034`) — that act's actor was Root or the Administrator with no role in
  the team the call was scoped to
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
  On the TRAIL, not on `warehouse_transfers`, for the reason `restock_logs` carries it: one actor column per act there.
  ⚠ `WarehouseTransferUpdate` writes no trail row and no actor at all, so an edit has neither.

### The stock count (`00035`)

A count of one warehouse as a session ([opname.md](business/inventory/opname.md), accepted 2026-11-02 —
[the-count-prototype-is-accepted](business/inventory/opname_decision.md#the-count-prototype-is-accepted)). The snapshot
copies `product_placements`; an **open** snapshot row (`released_at` NULL) **is** the lock on that product on that rack
([the-lock-is-the-open-snapshot-row](business/inventory/opname_decision.md#the-lock-is-the-open-snapshot-row)). Staff
count blind and write each difference as a draft with its reason; finalize turns the drafts into the stock-problem
register and the ledgers, in up to three transactions per owning team — `problem`, `found`, `move` — which the session
lists. The register has a second door: a broken or lost unit reported on the Adjust screen.

```mermaid
erDiagram
    opname_sessions {
        bigserial   id              PK
        bigint      warehouse_id    "UNIQUE where status is active - one-active-count-per-warehouse"
        text        status          "active finish cancel"
        text        plan            "all team product placement - the target is only a filter, not kept"
        bigint      created_by_id
        bigint      finalized_by_id "NULL until finish - CHECK set exactly when finished"
        timestamptz finalized_at
        timestamptz created_at
    }
    opname_session_snapshots {
        bigserial   id                    PK
        bigint      warehouse_id
        bigint      team_id               "the product's owner"
        bigint      product_id            "UNIQUE with placement_id while released_at is NULL - THE LOCK"
        bigint      placement_id          FK
        bigint      opname_session_id     FK
        text        status                "created counted"
        bigint      system_stock_count    "the book at the snapshot"
        bigint      recounted_stock_count "the count that stands - NULL until counted, which is revealed"
        boolean     recounted             "the one recount is used - not in opname.md"
        boolean     found_here            "added by a counter - not in opname.md"
        bigint      counted_by_id         "whoever entered the count that stands"
        text        product_code          "snapshot - not in opname.md"
        text        product_name          "snapshot - not in opname.md"
        timestamptz released_at           "set at finalize or cancel"
        timestamptz created_at
    }
    opname_problems_drafts {
        bigserial   id                  PK
        bigint      opname_session_id   FK "UNIQUE with product, placement, problem_type"
        bigint      warehouse_id
        bigint      team_id
        bigint      product_id
        bigint      placement_id        FK
        text        problem_type        "broken lost"
        bigint      problem_stock_count "broken - the counter's; lost - the shortage less the broken, the system's"
        text        note                "the reason - required before the row is counted"
        timestamptz created_at
    }
    opname_surplus_drafts {
        bigserial   id                  PK
        bigint      opname_session_id   FK "UNIQUE with product, placement"
        bigint      warehouse_id
        bigint      team_id
        bigint      product_id
        bigint      placement_id        FK
        bigint      surplus_stock_count "count less book - the system's"
        text        note                "the reason"
        timestamptz created_at
    }
    warehouse_stock_problems {
        bigserial   id                    PK
        bigint      warehouse_id
        bigint      team_id
        bigint      product_id
        bigint      transaction_id        FK "the problem transaction"
        bigint      batch_id              FK "one row per type per batch"
        bigint      placement_id          FK "NULL when netted over several racks"
        text        note                  "rack code and note, joined"
        text        problem_type          "broken lost"
        bigint      problem_stock_count
        float8      price_unit            "the batch's"
        bigint      claimable_stock_count "lost - every unit, broken - 0 - CHECK"
        bigint      claimed_stock_count   "CHECK not above claimable"
        timestamptz created_at
    }
    problem_claimed_transactions {
        bigserial   id                  PK
        bigint      warehouse_id
        bigint      problem_id          FK "UNIQUE with transaction_id"
        bigint      transaction_id      FK "the found transaction"
        bigint      claimed_stock_count
        timestamptz created_at
    }
    opname_session_final_transactions {
        bigserial   id                PK
        bigint      opname_session_id FK
        bigint      transaction_id    FK "UNIQUE"
        timestamptz created_at
    }
    opname_sessions ||--|{ opname_session_snapshots : "counts"
    opname_sessions ||--o{ opname_problems_drafts : "broken and lost"
    opname_sessions ||--o{ opname_surplus_drafts : "over"
    opname_sessions ||--o{ opname_session_final_transactions : "lists"
    opname_session_final_transactions |o--|| inventory_transactions : "problem, found, move"
    placements ||--o{ opname_session_snapshots : "on"
    inventory_transactions ||--o{ warehouse_stock_problems : "writes"
    batches ||--o{ warehouse_stock_problems : "lost or broken from"
    warehouse_stock_problems ||--o{ problem_claimed_transactions : "claimed by"
    inventory_transactions ||--o{ problem_claimed_transactions : "claims"
```

- **One active count per warehouse** is the partial unique index `opname_sessions_one_active`; **one open count per
  product per rack** is `opname_session_snapshots_open_lock` on `(product_id, placement_id) WHERE released_at IS NULL`.
- **Every mutation that moves units reads the lock after locking its shelf rows, in a statement of its own**
  (`inventory_ledgers.RefuseCounted`): a put-away (restock and transfer accept), a move, a sample and an adjustment are
  refused, naming the count — and so are a take's rollback (a cancel) and a rack delete; a take (an order's, a transfer's
  out-leg) runs only over the racks no count holds. A count is planned under `FOR SHARE OF pp, p` on the same shelf rows
  and their racks, so the two queue — proved both ways in `opname_race_test.go`.
- **A draft is keyed by its row** — `(opname_session_id, product_id, placement_id)`, the snapshot row's own grain; there
  is no snapshot id on it, as opname.md draws it.
- **The register's open losses** are indexed for the claim, oldest first: `(warehouse_id, team_id, product_id,
  created_at, id) WHERE problem_type = 'lost' AND claimed_stock_count < claimable_stock_count`.
- **Which door a problem came through** is whether `opname_session_final_transactions` lists its transaction: listed, a
  count's finalize; not listed, a report at the shelf
  ([a-session-lists-its-final-transactions](business/inventory/opname_decision.md#a-session-lists-its-final-transactions)).
- **A recount's shortfall is a third writer** (backlog #226): `StockAdjust`'s recount writes a count's `lost` rows, one
  per batch it took, on its own `adjustment` transaction (not listed — a report at the shelf); `transaction_id` is then
  not a `problem` transaction.
- **No override flag on the session** ([finalizing-is-the-agreement](business/inventory/opname_decision.md#finalizing-is-the-agreement)):
  a finalize by Root is stamped on every transaction it writes (`inventory_transactions.is_override`).
- **"Last counted"** on the rack, placement and batch screens is the later of a recount's `adjustment` rack row and the
  `finalized_at` of a finished count holding a row there (index `(placement_id, product_id)`).

### Found stock waiting for approval (`00036`)

A unit found on a rack outside a count waits as a request
([an-adjust-found-waits-for-the-owner-or-admin](business/inventory/opname_decision.md#an-adjust-found-waits-for-the-owner-or-admin),
built 2026-11-03). `FoundRequestCreate` writes one row and posts nothing; the approval — the warehouse Owner or Admin,
never the reporter — posts one `found` transaction through the count's own claim and mint; a rejection, or the
reporter's withdrawal, posts nothing; a count that finalizes over the product on the rack **settles** it, posting
nothing more ([a-count-settles-the-found-it-counted](business/inventory/opname_decision.md#a-count-settles-the-found-it-counted)).

```mermaid
erDiagram
    found_requests {
        bigserial   id                             PK
        bigint      warehouse_id
        bigint      team_id                        "the product's owner - whose loss is claimed, whose batch is minted"
        bigint      product_id
        text        product_code                   "snapshot at the report"
        text        product_name                   "snapshot at the report"
        bigint      placement_id                   FK "the rack it was found on"
        bigint      stock_count                    "CHECK above 0"
        text        note                           "the reporter's - at most 200"
        bigint      reported_by_id                 "a person, never the approver"
        timestamptz reported_at
        text        status                         "waiting approved rejected settled"
        bigint      decided_by_id                  "approver, rejecter, the reporter withdrawing, or the finalizer"
        timestamptz decided_at                     "CHECK set exactly when not waiting"
        text        reject_reason                  "CHECK required when rejected"
        bigint      transaction_id                 FK "the found transaction - CHECK set exactly when approved"
        bigint      minted_batch_id                FK "the batch the approval minted, if any"
        bigint      settled_by_counting_session_id FK "CHECK set exactly when settled"
        bigint      order_id                       "the LOST order whose parcel it is - selling's, no FK (00054)"
        bigint      order_take_transaction_id      FK "that order's take - prices the mint; CHECK both or neither"
    }
    placements ||--o{ found_requests : "found on"
    inventory_transactions |o--o| found_requests : "approved as"
    batches |o--o{ found_requests : "minted by"
    opname_sessions |o--o{ found_requests : "settled by"
```

- **The list** reads `(warehouse_id, id DESC)` for every status and `(warehouse_id, status, id DESC)` for one; the
  menu's count is the second on a one-row page.
- **What a finalize settles** is read by `found_requests_waiting_idx` on `(product_id, placement_id) WHERE status =
  'waiting'`, locked `FOR UPDATE` in id order after the session and before the register, the batches and the racks —
  the order an approval takes them in.
- **The request row is the approval's first lock**: two approvals, or an approval and a rejection, queue on it and the
  second finds it no longer waiting.
- `team_id`, `product_id`, `warehouse_id` and the people are other services' ids — no FK, as everywhere in this service.
- **A found naming a lost order** (`00054`, 2026-11-18,
  [a-found-lost-parcel-is-a-found-stock-in](business/order/context_decision.md#a-found-lost-parcel-is-a-found-stock-in)):
  `order_id` (no FK — selling's) and `order_take_transaction_id` (FK to the order's take, `ON DELETE RESTRICT`) are set
  together or not at all (`found_requests_order_names_its_take`). `found_requests_order_idx` on `(order_id, product_id)
  WHERE order_id IS NOT NULL` reads the founds already naming the order — what bounds the next one by what the take
  drew. The approval locks the take's row, so two approvals of one order's founds queue there.

### Lost stock, by day (`00037`)

The report `metrics/inventory/lost` reads (built 2026-11-05 —
[inventory-lost-counts-the-warehouses-custody-losses](business/analytic/rpc_provide_decision.md#inventory-lost-counts-the-warehouses-custody-losses),
[inventory-lost-is-gross](business/analytic/rpc_provide_decision.md#inventory-lost-is-gross)). Every **lost**
`warehouse_stock_problems` row — a count's shortage, a Stock Adjust "lost" — adds its units and their value at the
batch's price to its Jakarta day's row, **in the same transaction** (`inventory_mutations.foldLost`, the transaction's
last lock). A broken row never does; a transfer or restock lost on the way writes other tables and never reaches it. A
Found claim never lowers it — rows only grow.
A Stock Adjust **recount's shortfall** writes the count's own `lost` rows — one per batch taken, on the recount's
`adjustment` transaction — and folds them the same way (backlog #226,
[a-recount-shortfall-is-written-off-and-owed](business/inventory/adjustment_decision.md#a-recount-shortfall-is-written-off-and-owed)).

```mermaid
erDiagram
    inventory_lost_daily_reports {
        bigserial   id           PK
        date        day          "the Jakarta day the loss was written"
        bigint      warehouse_id "the warehouse that held the stock"
        bigint      team_id      "the stock's owner - the batch's team, the Seller group"
        bigint      product_id
        bigint      supplier_id  "the batch's supplier, 0 when none"
        bigint      lost_count   "CHECK 0 or more"
        double      lost_amount  "units x the batch's price, the exact sum the fold writes; NUMERIC(20,2) until 00038"
        timestamptz last_updated
    }
    warehouse_stock_problems ||--o{ inventory_lost_daily_reports : "a lost row folds into"
```

- **Unique** `(day, warehouse_id, team_id, product_id, supplier_id)` — the fold's `ON CONFLICT DO UPDATE` target: two
  losses into one row queue on it and both add.
- **The readers**: `(warehouse_id, day)` for the warehouse that held the stock, `(team_id, day)` for the seller owning
  it — one `warehouse_id = T OR team_id = T` condition, a BitmapOr of the two (a-warehouse-sees-its-lost-amount).
- Logical link only to `warehouse_stock_problems` (no FK): the report is derived and its sums equal the register's lost
  rows (asserted by `TestRace_LostFold_EveryLossAddsToTheDaysRow`).
- **`lost_amount` is `double precision`** since `00038` (numeric-money-moves-to-double-too) — `NUMERIC(20,2)` before. The
  fold writes each row's units × price EXACT ([the-backend-never-rounds-money](business/order/context_decision.md#the-backend-never-rounds-money); it rounded to whole rupiah before); the cast was exact
  and nothing was backfilled.

### An order's return (`00040`)

An accepted return's parcel back on the return warehouse's shelves (backlog #40, built 2026-11-09 —
[return_decision.md](business/inventory/return_decision.md)). The return itself is an `inventory_transactions` row of type
`return` (already in every CHECK list) with the ledgers' own batches, items and rack rows; two tables are new — the
once-only key and the return's door table.

```mermaid
erDiagram
    order_return_checks {
        bigint      take_transaction_id PK "-> inventory_transactions(id), the order's take - one return per take"
        bigint      transaction_id      FK "-> inventory_transactions(id), UNIQUE - the return it bought. CHECK not the take"
        timestamptz created_at
    }
    order_return_problem_items {
        bigserial   id             PK
        bigint      transaction_id FK "-> inventory_transactions(id), the return"
        bigint      product_id     "the product the take drew - the order line's. UNIQUE with transaction_id and problem_type"
        text        problem_type   "broken missing - CHECK"
        text        note           "the crew's optional note, '' = none"
        bigint      count          "CHECK above 0"
        float8      price_unit     "total over count, display only"
        float8      total          "priced from the layers it came off, newest first, at what the selling team paid"
        timestamptz created_at
    }
    inventory_transactions ||--o| order_return_checks : "a take returned once"
    inventory_transactions ||--o| order_return_checks : "the return it bought"
    inventory_transactions ||--o{ order_return_problem_items : "broken or missing at the return's door"
```

- **`order_return_checks`** — the take is the **primary key**, claimed LAST in the return's own transaction, after the
  take's row lock: a retried or raced accept reads it and is answered with the first one's return, never a second
  stock-in; a twin that slipped past both reads meets the key at commit. `transaction_id` is UNIQUE (one return claims one
  take), and `order_return_checks_not_itself` keeps it from naming the take. Both FKs `ON DELETE RESTRICT`.
- **`order_return_problem_items`** — shaped like `warehouse_transfer_problem_items`, keyed by the return transaction instead
  of a transfer: one row per product and kind (`order_return_problem_items_one_per_kind`). The units are the **selling
  team's** loss ([a-short-return-is-missing-at-the-door](business/inventory/return_decision.md#a-short-return-is-missing-at-the-door),
  [a-broken-returned-unit-is-thrown-away-at-the-door](business/inventory/return_decision.md#a-broken-returned-unit-is-thrown-away-at-the-door)) —
  so, unlike `warehouse_stock_problems`, nothing posts from it: no payable, no claim, no Inventory Lost fold. The note
  ([a-return-door-row-carries-an-optional-note](business/inventory/return_decision.md#a-return-door-row-carries-an-optional-note))
  is also copied onto the order's warehouse timeline note by selling.
- **The minted batches** are ordinary `batches` rows of the return transaction, owned by the selling team at the return
  warehouse, one per layer the take drew with sound units — each keeping that layer's price (× 1 + the markup paid, on a
  borrowed line), expiry and suppliers
  ([a-return-mints-one-batch-per-batch-the-order-took](business/inventory/return_decision.md#a-return-mints-one-batch-per-batch-the-order-took)).
- **No index added**: the claim is read by its primary key, the door rows by `transaction_id` through the one-per-kind
  unique index, whose leading column it is.

### The four inventory metrics' reports (`00042`)

What Restock, Transfer, Returned stock and Ready stock read (built 2026-11-12 —
[the-inventory-metrics-prototype-is-accepted](business/analytic/rpc_provide_decision.md#the-inventory-metrics-prototype-is-accepted),
[a-transfer-counts-each-side-on-its-own-day](business/analytic/rpc_provide_decision.md#a-transfer-counts-each-side-on-its-own-day),
[ready-stock-is-folded-in-the-stock-changes-own-step](business/analytic/rpc_provide_decision.md#ready-stock-is-folded-in-the-stock-changes-own-step)).
Keyed like Lost stock's: Jakarta day × warehouse × owning team × product × supplier. Both are written **in the stock
change's own transaction, as its last statements** (`inventory_ledgers.StockTransaction`): every `batch_logs` row the
ledger writes is noted on the transaction's report and summed per key, then one upsert per table, keys sorted, door
rows first. A ledger write outside a stock transaction is refused, so no writer can skip it.

```mermaid
erDiagram
    inventory_stock_daily_changes {
        date        day          PK "the Jakarta day of the stock transaction - its log rows carry the same instant"
        bigint      warehouse_id PK "where the batch sits"
        bigint      team_id      PK "the batch's owner - the Seller group"
        bigint      product_id   PK
        bigint      supplier_id  PK "the batch's own, 0 when none"
        text        change_type  PK "batch_logs' own CHECK list"
        bigint      change_count "signed - out is negative"
        double      change_value "signed, the exact sum of the log rows"
        timestamptz last_updated
    }
    inventory_door_daily_reports {
        date        day           PK "the accept's Jakarta day"
        bigint      warehouse_id  PK "the receiving or the return warehouse"
        bigint      team_id       PK "the restocking team, or the ordering team of a return"
        bigint      product_id    PK "a borrowed return line under its mapped own product"
        bigint      supplier_id   PK "the restock line's, or the return layer's batch's"
        text        source        PK "restock return - CHECK"
        bigint      broken_count  "CHECK 0 or more"
        bigint      missing_count "signed since 00043 - a received-count correction's own day"
        timestamptz last_updated
    }
    batch_logs }o--|| inventory_stock_daily_changes : "every row sums into"
    restock_problem_items }o--|| inventory_door_daily_reports : "a restock's door"
    order_return_problem_items }o--|| inventory_door_daily_reports : "a return's door"
```

- **`inventory_stock_daily_changes`** — Σ `change_count` / `change_value` = Σ `batch_logs` per key, day and type, by
  construction (asserted after every writer: `ledgerMatchesReport`). Restock reads `restock` and `restock_correction`,
  Transfer `transfer_out` (negated — a cancel's reversal nets on its own day), `transfer_in` and `transfer_correction`
  (a received-count correction on ITS day, signed — `00043`), Returned stock `return`, Ready stock every type:
  a past day's position is **today's batches − the changes after it**. The supplier list's Terjual band (2026-11-15,
  `SupplierIDsByFigure`) reads its `order` rows per `supplier_id` — the ledger's Terjual to the unit. The migration replays the ledger's changes so far
  into it (exact — the same sums), so a past day reads right; door rows count from the build, as Lost stock's.
- **Primary keys**, no surrogate id: the fold's `ON CONFLICT DO UPDATE` target, one index fewer on every stock write. Two
  writers into one row queue on it and both add.
- **The readers**: `(warehouse_id, day, change_type)` and `(team_id, day, change_type)` — one
  `warehouse_id = T OR team_id = T` condition, a BitmapOr of the two; the type rides last so a movement's read is judged
  in the index. The door table has `(warehouse_id, day)` and `(team_id, day)`.
- **In transit** has no table: it is read live from `warehouse_transfers` and the out-leg's `batch_logs` rows (created
  on or before the edge, accepted or cancelled after it) — since #524 by the Neraca alone (`WarehouseTransferInTransitAsOf`);
  Warehouse Transfer reads its own report ([`00074`](#warehouse-transfers-sixteen-fields--the-transfers-own-report-00074)).
- **A return's door rows** went in [`00075`](#a-returns-door-rows-dropped-00075): the door table holds a restock's door
  alone; a return's broken and missing are `order_return_problem_items` and Return Stock's own report (`00073`).
- Logical links only (no FK): the reports are derived.

### Restock tags (`00055`)

Built 2026-11-18, backlog #87 —
[a-restock-tag-is-system-or-custom](business/inventory/restock_decision.md#a-restock-tag-is-system-or-custom),
[custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](business/inventory/restock_decision.md#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps),
[a-restock-problem-is-a-system-tag](business/inventory/restock_decision.md#a-restock-problem-is-a-system-tag),
[the-restock-tags-prototype-is-accepted](technical/frontend/restock_decision.md#the-restock-tags-prototype-is-accepted).

```mermaid
erDiagram
    tags ||--o{ restock_tags : "tag_id, ON DELETE CASCADE"
    restocks ||--o{ restock_tags : "restock_id, ON DELETE CASCADE"

    tags {
        bigserial   id                     PK
        text        name                   "ONE app-wide list: unique on lower(name); kept trimmed, inner spaces folded (CHECK), at most 60"
        text        type                   "system / custom - CHECK"
        text        app_task               "the app's task owning a SYSTEM tag; '' otherwise - unique where set, only on system (CHECK)"
        bigint      created_by_user_id     "0 = the migration / the app"
        boolean     created_by_is_override
        timestamptz created_at
        timestamptz updated_at             "a rename"
    }
    restock_tags {
        bigint      restock_id           PK "FK restocks"
        bigint      tag_id               PK "FK tags - also restock_tags_tag_idx (tag_id, restock_id)"
        bigint      added_by_user_id     "who put it on; 0 = the app (Terima's problem tags)"
        boolean     added_by_is_override "Root or the Administrator from outside"
        timestamptz added_at
    }
```

- **One tag list for the app**, not one per team: a custom tag made by any team is every team's, and a restock's tags are
  the restock's — both sides see, filter and tag them. `tags_name_key ON tags (lower(name))` is what makes a name one tag:
  a create is `INSERT … ON CONFLICT ((lower(name))) DO NOTHING` and then reads the holder, so two people making the same
  new name at once get one tag (`restock_tags_race_test.go`); a rename onto another tag's name fails on it
  (AlreadyExists). The name's shape — trimmed, inner white space folded — is a CHECK, so "  lebaran   2026" can only be
  stored as "lebaran 2026".
- **The app's problem tags** are seeded by `00055`: *Barang kurang* (`app_task` `restock.problem.missing`) and *Barang
  rusak* (`restock.problem.broken`), found by their task through `tags_app_task_key`, never by name. Locked for everyone
  (the handlers refuse a hand on them); `RestockRequestAccept` writes their `restock_tags` rows in its own transaction.
  `00055`'s data step gave them to the restocks already accepted with a problem row (count > 0), as of the accept (0 rows
  on the test database).
- **`restock_tags`** — the pair is the key, so a tag is on a restock once and a second put-on is no change (`ON CONFLICT
  DO NOTHING`). Its PK leads with `restock_id` (a page's tags in one read, `withRestockTags`; the list's
  `EXISTS (… WHERE rt.restock_id = restocks.id AND rt.tag_id IN (…))` filter, ANY of — never a duplicated row);
  `restock_tags_tag_idx (tag_id, restock_id)` serves a rare tag's filter, the admins' per-tag count and the delete's
  take-off (EXPLAIN in `restock_tags_perf_test.go`: at 50 000 restocks a rare tag's list 7.7 → 3.7 ms, the take-off
  1.69 → 0.11 ms; a pure index — a-pure-index-is-added-without-asking).
- **Delete** locks the tag `FOR UPDATE` and removes it; the cascade takes it off every restock. A put-on holds the tag
  `FOR KEY SHARE` first, so a delete waits for it and takes that row off too — never a row left on a deleted tag.
- No trail rows: putting a tag on or taking it off is not an edit of the restock (its row says who and when).

### A restock's notes, a timeline (`00068`)

Built 2026-12-01, backlog #209 (P1, additive) —
[a-restocks-notes-are-a-timeline-added-to-never-edited](business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited).

```mermaid
erDiagram
    restocks ||--o{ restock_notes : "restock_id, ON DELETE CASCADE"

    restock_notes {
        bigserial   id                 PK "the order the notes were added in - the timeline reads id DESC"
        bigint      restock_id         "FK restocks - restock_notes_restock_idx (restock_id, id DESC)"
        text        side               "selling / warehouse - CHECK: the raising team or the receiving warehouse"
        text        note               "never empty, at most 1000 characters - CHECK"
        bigint      created_by_user_id "opaque user_service id, no FK - 0 = not recorded (before 00050)"
        boolean     is_override        "Root or the Administrator from outside"
        timestamptz created_at
    }
```

- **Added once, never edited or removed** — by anyone, Root included. A restock has any number; both teams read both
  sides' notes newest first (`RestockRequestNoteList`, one count + one page on `restock_notes_restock_idx`). Adding one
  (`RestockRequestNoteAdd`) writes no `restock_logs` row: the timeline is its own history, writer and time included.
- **P1 was ADDITIVE** (#209): the old `restocks` note columns stayed and every write of them also added a row here, so
  the table holds every note written since `00068`. Since `00069` (#218) it is a restock's ONLY notes: the raise's note
  (trimmed, a blank one adds none) is the first row, `RestockRequestNoteAdd` adds the rest; no edit adds one.
- **`00068`'s data step** moved the notes already written: each non-empty `note` → a *selling* row and each non-empty
  `warehouse_note` → a *warehouse* row, with the stored writer, override mark and `COALESCE(<note>_at,
  restocks.created_at)` — a note from before `00050` keeps writer 0 and the restock's raise time; nothing is invented.
  Inserted oldest first (then selling before warehouse), so id order is time order. Down: `DROP TABLE` (run after
  `00069`'s Down, the old columns hold each side's latest note again).
- `restock_notes_restock_idx` is the decision's own index: at 2 000 restocks × 20 notes the timeline's count and page
  read ~0.2 ms each on it vs a 4–6 ms scan without it; the add's INSERT stays inside the noise
  (`restock_request_note_list_perf_test.go`).

### A restock's old notes dropped (`00069`)

Built 2026-12-02, backlog #218 (P3) —
[a-restocks-notes-are-a-timeline-added-to-never-edited](business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited).

- **Up** drops the 8 `restocks` note columns — `note`, `note_by_user_id`, `note_by_is_override`, `note_at`,
  `warehouse_note`, `warehouse_note_by_user_id`, `warehouse_note_by_is_override`, `warehouse_note_at` — with their two
  CHECKs (`restocks_note_by_user_id_check`, `restocks_warehouse_note_by_user_id_check`); no index named them. Nothing is
  copied: `00068` moved every note already written into `restock_notes`, and every later write of the old notes was also
  added there (#209's dual write).
- **Down** re-adds them as `00006`, `00050` and `00053` defined them and fills each side from its LATEST timeline note
  (the highest `id` — the order they were added in): the words, the writer, the override mark and the time; a side with
  no note reads `''` / `0` / `false` / `NULL`. Pinned by `TestRestockNotesMigration_DownPutsEachSidesLatestNoteBack`
  (the statements cut from the file and run in the test's transaction).

### A resi another team holds, found in one probe (`00070`)

Built 2026-12-09, backlog #344 — the 🔄 2026-12-09 (owner B, *warn but allow*) of
[a-reference-in-use-stops-the-restock-form](technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form).

- **Up** `CREATE INDEX restocks_receipt_any_team_idx ON restocks (lower(btrim(receipt))) WHERE status <> 'cancelled'
  AND btrim(receipt) <> ''` — 00048's expression and predicate word for word, without `team_id`, and NOT unique: two
  teams may hold one resi (the per-team rule stays 00048's). `RestockReceiptHeldByOtherTeam` asks *every team but this
  one*, which 00048's index (leading with `team_id`) could only answer by walking it whole; this one answers in one
  probe (200 000 restocks: 0.03–0.07 ms with it, a Seq Scan of 9–235 ms without —
  [rpc.md](services/inventory_service/rpc.md#a-resi-another-teams-restock-holds--a-warning-built-2026-12-09)). It indexes
  only columns 00048 already does, so no HOT update stops being HOT; the writers timed with and without it are within
  noise.
- **Down** drops the index.

### Restock before the accept, on the door report (`00056`)

Built 2026-11-19, backlog #85 —
[the-restock-before-the-accept-prototype-is-accepted](business/analytic/rpc_provide_decision.md#the-restock-before-the-accept-prototype-is-accepted),
[a-cancelled-restock-takes-its-ordered-back-on-its-day](business/analytic/rpc_provide_decision.md#a-cancelled-restock-takes-its-ordered-back-on-its-day),
[a-lost-box-that-turns-up-takes-its-lost-back-on-its-day](business/analytic/rpc_provide_decision.md#a-lost-box-that-turns-up-takes-its-lost-back-on-its-day).
Analytic's Restock reads a restock's facts that are not stock — what is ORDERED, what is LOST ON THE WAY, the courier's
COD — from the door report `00042` already keeps for the accept, keyed the same (day × warehouse × owning team × product
× supplier × `source`): no second report, no second fold. `00056` adds five columns, all 0 on the rows already there.

```mermaid
erDiagram
    inventory_door_daily_reports {
        date        day           PK "the restock write's Jakarta day - its stock transaction's clock"
        bigint      warehouse_id  PK "where the restock goes - an edit moving it writes the old and the new"
        bigint      team_id       PK "the restocking team"
        bigint      product_id    PK
        bigint      supplier_id   PK "the restock line's, 0 when none"
        text        source        PK "restock return - the five columns below are 0 on a return row - CHECK"
        bigint      broken_count  "the accept's door"
        bigint      missing_count "the accept's door, signed since 00043"
        bigint      ordered_count "signed - create plus, each edit its difference, a cancel minus"
        double      ordered_value "signed - the lines' share of the restock's total, goods and shipping"
        bigint      lost_count    "signed - mark lost plus, a lost box signed for as arrived minus"
        double      lost_value    "signed - as ordered"
        double      cod_amount    "the accept's courier charge, Terima's final figure - CHECK 0 or more"
        timestamptz last_updated
    }
    restocks ||--o{ inventory_door_daily_reports : "create, edit, cancel, lost, sign, accept add to"
```

- **Who writes**: `RestockRequestCreate` (+ ordered), `RestockRequestUpdate` (− ordered as stored, + as written — they
  net per key, so an unchanged line adds nothing and a warehouse change moves the line from the old warehouse's row to
  the new one's, both on the edit day), `RestockRequestCancel` (− ordered), `RestockRequestMarkLost` (+ lost),
  `RestockRequestArrive` from lost (− lost), `RestockRequestAccept` (+ COD, beside broken / missing). Each now runs in
  `inventory_ledgers.StockTransaction` and notes its facts (`NoteRestockFacts`), written as the transaction's last
  statement — one upsert, keys sorted; a key that nets to nothing is not written.
- **A line's value** is its share of the restock's total: its goods plus the shipping over the units ORDERED
  (`total + shipment_cost × count / Σ count`), the landed price's spread; the COD spreads the same way, so the lines of
  one restock add up to its total and every Restock row's sum is the headline. Never the courier's charge in the total
  (`the-couriers-charge-stays-out-of-total`). Exact doubles.
- **No history replayed**: like the door rows of `00042` and Lost stock (`lost-stock-is-not-backfilled`), the five count
  from the build — a restock raised before it and edited, cancelled, lost or accepted after shows only that later step.
- 🔄 *(2026-12-23, `00072`)* lost on the way is dropped, a cancel no longer lowers ordered (it has cancel columns of its
  own), and the restock rows are re-folded from the restocks:
  [below](#restocks-fourteen-fields--the-doors-amounts-cancel-and-the-transaction-marks-00072).
- **No index added**: Restock reads its door rows through the same `(warehouse_id, day)` / `(team_id, day)` indexes
  (perf: [MetricData.md](../audits/services/inventory_service/performances/MetricData.md)).

### Custom shipments (`00057`, `00058`, `00059`)

Built 2026-11-19, backlog #88 P1 (the tables), P2 (the lists' indexes, `00058`) and P6 (the goods-missing note, `00059`) —
[a-custom-shipment-is-a-parcel-that-is-not-an-order](business/custom_shipments/context_decision.md#a-custom-shipment-is-a-parcel-that-is-not-an-order),
[the-selling-team-asks-the-warehouse-ships](business/custom_shipments/context_decision.md#the-selling-team-asks-the-warehouse-ships),
[the-courier-is-paid-by-the-team-or-by-the-warehouse](business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse),
[the-custom-shipments-prototype-is-accepted](business/custom_shipments/context_decision.md#the-custom-shipments-prototype-is-accepted).
A parcel the warehouse sends that is not a marketplace order: a **sample** of the owning team's units, or a **reship** of
a received restock's broken units back to its supplier. Three new tables; no existing table altered.

```mermaid
erDiagram
    custom_shipments ||--o{ custom_shipment_items : "custom_shipment_id"
    custom_shipments ||--o{ custom_shipment_logs : "custom_shipment_id"
    custom_shipment_logs ||--o{ custom_shipment_missing_lines : "a goods-missing row's lines - custom_shipment_log_id"
    custom_shipment_items ||--o{ custom_shipment_missing_lines : "custom_shipment_item_id"
    inventory_transactions |o--o| custom_shipments : "a sample's take - transaction_id"
    restock_items |o--o{ custom_shipment_items : "a reship's line - restock_item_id"

    custom_shipments {
        bigserial   id                     PK
        bigint      team_id                "the owning selling team - custom_shipments_team_idx (team_id, id DESC), custom_shipments_team_status_idx (team_id, status, id DESC)"
        bigint      warehouse_id           "ships from, a reship's is its restock's - custom_shipments_warehouse_idx (warehouse_id, id DESC), custom_shipments_warehouse_status_idx (warehouse_id, status, id DESC)"
        text        kind                   "sample / restock_reship - CHECK"
        text        status                 "requested / picked / handed_over / cancelled - CHECK"
        bigint      restock_id             "a reship's restock, 0 on a sample - CHECK by kind"
        bigint      supplier_id            "a reship's lines' supplier, 0 = none, 0 on a sample"
        text        recipient_name         "free text, required"
        text        recipient_phone
        text        recipient_address
        bigint      shipment_channel_id    "the courier - shipment_service's, no FK"
        text        payer                  "team / warehouse - CHECK"
        bigint      finance_account_id     "team payer's account, required - 0 for warehouse (CHECK)"
        double      shipping_cost          "team - its cost, warehouse - typed at the handover"
        bigint      cost_revision          "bumped by each money-moving cost edit"
        text        resi
        text        note
        bigint      transaction_id         "FK inventory_transactions - a sample's take, NULL on a reship"
        double      total                  "a sample's taken value, 0 on a reship"
        text        idempotency_key        "unique per team - custom_shipments_idempotency_key"
        bigint      created_by_user_id
        bigint      picked_by_user_id
        timestamptz picked_at
        bigint      handed_over_by_user_id
        timestamptz handed_over_at
        bigint      cancelled_by_user_id
        timestamptz cancelled_at
        timestamptz updated_at
        timestamptz created_at
    }
    custom_shipment_items {
        bigserial   id                 PK
        bigint      custom_shipment_id "FK - unique with product_id"
        bigint      product_id
        text        product_code       "snapshot at create - custom_shipment_items_search_trgm_idx, GIN trigram on LOWER(product_code), LOWER(name)"
        text        name               "snapshot at create"
        bigint      quantity           "above 0"
        double      total              "a sample line's taken value, 0 on a reship"
        bigint      restock_item_id    "FK restock_items - a reship's line, partial index where set"
        text        broken_note        "the line's Terima note, copied"
        timestamptz created_at
    }
    custom_shipment_logs {
        bigserial   id                 PK
        bigint      custom_shipment_id "FK - custom_shipment_logs_shipment_idx (custom_shipment_id, id)"
        text        from_status        "empty on the create's row - CHECK"
        text        to_status          "CHECK - a cost edit has from = to"
        text        kind               "status / cost_edit / goods_missing - 00059, CHECK custom_shipment_logs_kind_shape"
        bigint      actor_user_id
        boolean     is_override        "Root or the Administrator from outside"
        text        description        "a goods-missing row - the warehouse's optional note"
        timestamptz created_at
    }
    custom_shipment_missing_lines {
        bigserial   id                      PK
        bigint      custom_shipment_log_id  "FK custom_shipment_logs - unique with item and rack"
        bigint      custom_shipment_item_id "FK custom_shipment_items - custom_shipment_missing_lines_item_idx"
        bigint      rack_id                 "the take's rack, 0 - a reship's line, never on a rack"
        bigint      quantity                "above 0 - at most what the take drew there, a reship at most the line"
        timestamptz created_at
    }
```

- **A sample's stock is NOT here**: its units leave in ITS `sample` transaction at create (`transaction_id`) — the
  ledgers hold the batches and racks it drew, `StockPickLocations` reads the racks back. `total` and each line's `total`
  are what the take drew (a-sample-is-a-stock-out-at-batch-value).
- **A reship moves no ledger**: broken units never entered a batch or a rack. A line is counted against its restock
  line's broken row; `custom_shipment_items_restock_item_idx (restock_item_id) WHERE restock_item_id IS NOT NULL`
  serves the create's *units live reships carry* sum, taken under the restock row's lock.
- **CHECKs carry the shape**: a sample names no restock and no supplier; a reship names its restock and has no take and
  no value (`custom_shipments_kind_shape`); a team payer names its account, a warehouse payer none
  (`custom_shipments_payer_account`).
- **One key per team** (`custom_shipments_idempotency_key`, unique `(team_id, idempotency_key)`): a double tap cannot take
  a sample's stock twice — the create refuses the used key (AlreadyExists) before any take.
- **List indexes**: each side's newest first, the transfer's shape (`(team_id, id DESC)`, `(warehouse_id, id DESC)`).
  `00058` (P2, a-pure-index-is-added-without-asking, measured in `custom_shipment_list_perf_test.go` at 70 000 parcels)
  adds the status to both keys — `(team_id, status, id DESC)`, `(warehouse_id, status, id DESC)` — so a status tab's
  count reads only that tab (the warehouse's queue 7.2 → 1.8 ms; without them the count seq-scanned the table), and a
  pg_trgm GIN index over the lines' `LOWER(product_code)`, `LOWER(name)` for the list's free text (3+ characters
  144–241 → 19–40 ms; a shorter term has no trigram and keeps the old plan —
  [audit](../audits/services/inventory_service/performances/CustomShipmentList.md)). `CREATE EXTENSION IF NOT EXISTS
  pg_trgm` — the database's extension, which selling `00048` may have made first; its Down keeps it.
- **The goods-missing note (`00059`, P6 —
  [missing-goods-leave-a-note-on-the-custom-shipment](business/custom_shipments/context_decision.md#missing-goods-leave-a-note-on-the-custom-shipment))**
  is a trail row of its own kind and nothing else: the parcel stays `requested`, no stock, no status, no money. A cost
  edit and a note are both from = to, so `custom_shipment_logs.kind` says which — back-filled from the shape (from = to →
  `cost_edit`, every other row `status`), held by `custom_shipment_logs_kind_shape` (a step moves, a cost edit does not,
  a note only `requested → requested`). Its lines are `custom_shipment_missing_lines`, one per parcel line and rack
  (`custom_shipment_missing_lines_once`); codes and names are read from the line and the placement at read time.
- **A cancelled reship's noted units are gone**
  ([missing-reship-units-are-not-offered-again](business/custom_shipments/context_decision.md#missing-reship-units-are-not-offered-again)):
  the create's cap and the reship choices add, per restock line, the most any one note on a CANCELLED reship named of
  it — `custom_shipment_missing_lines_item_idx (custom_shipment_item_id)`, read under the restock row's lock. The list's
  open note (the latest goods-missing row of a requested parcel) reads the trail's own key
  `custom_shipment_logs_shipment_idx`; a partial index on `kind = 'goods_missing'` was measured and gave nothing
  (543 vs 552 µs a queue page) — not added.

### Restock resolutions and the inbound parcel (`00060`)

Built 2026-11-20, backlog #101 P1 —
[a-restock-problem-is-settled-by-resolution-rows](business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows),
[a-suppliers-reshipping-comes-in-as-a-custom-shipment](business/custom_shipments/context_decision.md#a-suppliers-reshipping-comes-in-as-a-custom-shipment)
(each with its 🔄 lines). Two new tables (the owner's, restock.md §*Table Should We Have In Restock* item 4, and the
link); `restocks`, `custom_shipments`, `custom_shipment_items` and `custom_shipment_logs` altered — every new column
defaulted or NULL, every widened CHECK still true of the old rows.

```mermaid
erDiagram
    restocks ||--o{ restock_resolutions : "restock_id"
    restock_resolutions ||--o| restock_custom_shipments : "resolution_id - unique"
    custom_shipments ||--o| restock_custom_shipments : "custom_shipment_id - unique"
    restocks ||--o{ restock_custom_shipments : "restock_id"
    inventory_transactions |o--o| restock_custom_shipments : "a reshipping's Terima stock-in"

    restock_resolutions {
        bigserial   id                     PK
        bigint      restock_id             "FK restocks - unique with idempotency_key (restock_resolutions_restock_key)"
        text        resolution_type        "refund / return / reshipping - CHECK"
        double      refund_amount          "a refund's money above 0, else 0 - CHECK restock_resolutions_refund_shape"
        bigint      finance_account_id     "a refund's account (financial_account_service, no FK), else 0"
        text        note
        text        idempotency_key        "the form's key - a double tap is AlreadyExists"
        bigint      created_by_user_id
        boolean     created_by_is_override
        timestamptz created_at
    }
    restock_custom_shipments {
        bigserial   id                       PK
        bigint      restock_id               "FK restocks"
        bigint      resolution_id            "FK restock_resolutions - one per row"
        bigint      custom_shipment_id       "FK custom_shipments - one per parcel"
        bigint      inventory_transaction_id "FK inventory_transactions - a reshipping's stock-in at Terima, NULL until then and on a return"
        timestamptz created_at
    }
```

- **`restocks`** + `settled_at` (NULL = not settled), `settled_by_user_id`, `settled_by_is_override` — *Tandai Selesai*;
  an inbound Terima with short or broken units sets them back to NULL / 0 / false (the reopen).
- **`custom_shipments`** goes both ways: kind `supplier_reshipping` (the INBOUND parcel), statuses `on_the_way`,
  `arrived`, `received`, `lost`; + `charge_note`, `arrived_by_user_id` / `arrived_at`, `received_by_user_id` /
  `received_at`, `lost_by_user_id` / `lost_at`, `lost_reason`. `custom_shipments_kind_shape` now holds each kind's
  statuses too (outbound kinds the outbound four and a recipient — the old `recipient_name <> ''` moved into it; the
  inbound kind its restock, no take, payer `warehouse`, the inbound four). The door charge is `shipping_cost` (noted at
  Tiba, final at Terima).
- **`custom_shipment_items`** + `price_unit` (the seller's, values the stock-in, moves no money), `received` / `broken`
  (NULL until Terima — `custom_shipment_items_count_shape`: both or neither, received ≤ quantity, broken ≤ received) and
  `rack_id` (the good units' rack, 0 when none).
- **`custom_shipment_logs`**: from / to take the inbound statuses; two more kinds — `resi_edit` (on_the_way, from = to)
  and `price_edit` (on_the_way or arrived, from = to).
- **No new list index**: a page's resolution counts are one grouped read on `restock_resolutions_restock_key`
  (restock_id leads it); the parcels' links one read on the link's unique `custom_shipment_id`.

---

### A supplier's running sold totals (`00066`)

Built 2026-11-28, backlog #116 P1 —
[a-supplier-keeps-running-sold-totals](business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals). One new
table, nothing else altered. Written **in the order take's and every rollback's own stock transaction, as its very last
statements** (`inventory_ledgers.StockTransaction`, after the two report tables above): every `order` batch row the
ledger writes is noted per order transaction and key, then ONE upsert, keys sorted, and — when a rollback removed a
key's last order — one re-read of it ([rpc.md](services/inventory_service/rpc.md#a-suppliers-running-sold-totals--the-last-statement-of-every-take-and-rollback-built-2026-11-28-backlog-116-p1)).
Read since #132 (2026-11-28) by the sold figures (`SupplierGoods`), the Produk tab's sold half (`SupplierStoreProductGoods`)
and the Terjual band (`SupplierIDsByFigure`) — the first two by the primary key (`supplier_id` first), the band in one
pass over the table — never the order rows.

```mermaid
erDiagram
    inventory_supplier_sold_totals {
        bigint      supplier_id     PK "the batch's supplier - CHECK above 0, a batch naming none is not counted"
        bigint      store_id        PK "the batch's supplier_channel_id - 0 = no store"
        bigint      product_id      PK "the batch's product"
        bigint      warehouse_id    PK "where the batch sits - a take draws in one warehouse"
        bigint      sold_units      "units the standing orders took - Terjual"
        bigint      orders          "standing orders on this key"
        bigint      orders_store    "the same, counted once per order on the first product of its supplier, store and warehouse"
        bigint      orders_supplier "the same, counted once per order on the first store and product of its supplier and warehouse"
        timestamptz last_order_at   "the newest standing order's take time - Pesanan terakhir, NULL when none stands"
    }
    batch_logs }o--|| inventory_supplier_sold_totals : "its order rows sum into"
```

- **The figures are the old reads'**: per ORDER TRANSACTION its `order` rows on the key's batches net below 0 while it
  stands and to 0 once rolled back; `sold_units` = − Σ those nets, `orders` = the transactions still below 0. A take
  of two products of one supplier is ONE of its *transaksi*: summing per-key `orders` over a store or the supplier
  would count it twice, so `orders_store` / `orders_supplier` count it once, on the lowest product of its (supplier,
  store, warehouse) and the lowest (store, product) of its (supplier, warehouse). A take draws in ONE warehouse, so a
  store's or a supplier's whole count is these summed over warehouses.
- **The backfill** (in the migration, once): the same netting over the order rows already in the ledger, the same marks
  — equal to the writer's rows (`TestSoldTotals_TheBackfillEqualsTheWriter` runs the migration's own statement). A key
  whose every order was rolled back keeps a row of zeros and no last order, as the writer leaves it.
- **Primary key only**, no surrogate id and no second index: one index on every take's and rollback's path; the
  updated columns are in no index, so its updates are HOT (8 371 of 8 382 in the committed probe). No CHECK on the
  counters: a report row never refuses a cancel.
- **The last order** only rises on a take (`GREATEST`); a rollback whose take was a key's last order re-reads that key's
  newest standing order from the ledger, in its own statement after the upsert holds the row
  (`batches_supplier_product_idx`, then each batch's order rows by `batch_logs_batch_idx`).

### Custom shipment tags (`00067`)

Built 2026-12-01, backlog #192 (the backend; the screens are #193) —
[custom-shipments-have-their-own-tag-list](business/custom_shipments/context_decision.md#custom-shipments-have-their-own-tag-list),
on the rules of [orders-have-their-own-tag-list](business/order/context_decision.md#orders-have-their-own-tag-list) and
[custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](business/inventory/restock_decision.md#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps).
The custom shipments' OWN tag list — apart from the restocks' `tags` above, selling's `order_tags` and product's
`product_tags` — and one parcel's tags. Two new tables; no existing table altered, nothing seeded.

```mermaid
erDiagram
    custom_shipment_tags ||--o{ custom_shipment_tag_links : "tag_id, ON DELETE CASCADE"
    custom_shipments ||--o{ custom_shipment_tag_links : "custom_shipment_id, ON DELETE CASCADE"

    custom_shipment_tags {
        bigserial   id                     PK
        text        name                   "ONE list for every team: unique on lower(name); kept trimmed, inner spaces folded (CHECK), at most 60"
        text        type                   "system / custom - CHECK"
        text        app_task               "the app's task owning a SYSTEM tag; '' otherwise - unique where set, only on system (CHECK); none yet"
        bigint      created_by_user_id     "0 = the app"
        boolean     created_by_is_override
        timestamptz created_at
        timestamptz updated_at             "a rename"
    }
    custom_shipment_tag_links {
        bigint      custom_shipment_id   PK "FK custom_shipments"
        bigint      tag_id               PK "FK custom_shipment_tags - also custom_shipment_tag_links_tag_idx (tag_id, custom_shipment_id)"
        bigint      added_by_user_id     "who put it on; 0 = the app"
        boolean     added_by_is_override "Root or the Administrator from outside"
        timestamptz added_at
    }
```

- **One list for every team**, the order tags' shape on another domain: `custom_shipment_tags_name_key ON (lower(name))`
  makes a name one tag — a create is `INSERT … ON CONFLICT ((lower(name))) DO NOTHING` and then reads the holder, so two
  people making one new name at once get one tag (`custom_shipment_tags_race_test.go`); a rename onto another tag's name
  fails on it (AlreadyExists). The name's shape — trimmed, inner white space folded — is a CHECK. A restock, order or
  product tag's name is free here.
- **`app_task`** is kept as the restocks' and the products' lists keep it (`custom_shipment_tags_app_task_key`, unique
  where set, only on a system tag) — but the app puts no tag on a parcel yet (the decision's ⚠ row *app tags*), so the
  migration seeds nothing and every tag reads `''`. A tag with one would be locked for everyone, admins included.
- **`custom_shipment_tag_links`** — the pair is the key, so a tag is on a parcel once and a second put-on is no change
  (`ON CONFLICT DO NOTHING`; two sides putting one tag on at once write one row — race-tested). Its PK leads with
  `custom_shipment_id`: a page's tags in one read (`withCustomShipmentTags`, 17 rows in 0.04 ms at volume) and the
  list's `EXISTS (… WHERE cstl.custom_shipment_id = custom_shipments.id AND cstl.tag_id IN (…))` filter, ANY of — never a
  duplicated row. `custom_shipment_tag_links_tag_idx (tag_id, custom_shipment_id)` (a-pure-index-is-added-without-asking)
  serves a rare tag's filter from the tag, the admins' per-tag count and the delete's take-off — measured in
  `custom_shipment_tags_perf_test.go` (60 000 parcels, 51 900 links), dropped and re-made in one process on one seed:
  a rare tag's count 5.9 → 0.78 ms (the seller) and 4.7 → 0.57 ms (the warehouse), its page 1.3 → 0.28 ms; the
  delete's take-off of ~1 100 links 11.4 → 3.8 ms; its one writer, a put-on + take-off pair, 5.6 → 5.0 ms (no write cost
  past the noise).
- **Delete** locks the tag `FOR UPDATE` and removes it; the cascade takes it off every parcel. A put-on holds the tag
  `FOR KEY SHARE` first, so a delete waits for it and takes that row off too — never a row left on a deleted tag.
- No trail rows: putting a tag on or taking it off is not a move of the parcel (its row says who and when).

### Returns on the way (`00071`)

Built 2026-12-22, backlog #517 —
[analytic-gains-an-assets-category](business/analytic/rpc_provide_decision.md#analytic-gains-an-assets-category): an
order's returned parcel is Ongoing Stock (`metrics/inventory/ongoing`) from the order's `return` mark until the return
warehouse accepts it, or the parcel is marked lost. Inventory does not own orders and reads no selling table
([a-composite-metric-reads-another-services-metric-through-rpc](business/analytic/rpc_provide_decision.md#a-composite-metric-reads-another-services-metric-through-rpc)),
so it keeps ONE row per order of its own, written only by its listeners of selling's events
(`inventory_v1/ongoing_return_listener.go`). One new table; nothing altered, no backfill (returns marked before it have
no row — revamp is undeployed).

```mermaid
erDiagram
    inventory_ongoing_returns {
        bigint      order_id            PK "selling's order - one row per order, no FK"
        bigint      team_id             "the SELLING team that owns the order - the Penjual, from whichever event made the row"
        bigint      warehouse_id        "the selling team's return warehouse at the mark, as the event named it - 0 = none configured"
        bigint      take_transaction_id "the order's take - inventory_transactions.id, 0 = not known yet or none recorded"
        timestamptz marked_at           "the move into return - NULL = the mark has not arrived, the row counts nowhere"
        timestamptz ended_at            "the accept, or the move return to lost - NULL = still on the way"
        timestamptz created_at
        timestamptz updated_at
    }
    inventory_ongoing_returns }o--o{ batch_logs : "the take's own rows - its units, products, suppliers and batch price"
```

- **Written from two subscriptions** — `inventory-order-moved` (topic `order-status-changed`: a move INTO `return` is the
  MARK and names the take and the return warehouse, OrderStatusChanged fields 7–8; a move `return → lost` is an END;
  every other move writes nothing) and `inventory-order-return-accepted` (topic `order-return-accepted`: the accept is an
  END). `marked_at` / `ended_at` are the envelope's `occurred_at` — the move's own timeline row's time.
- **Any order, any number of times** (ordering-is-each-services-job): each writer is ONE `INSERT … ON CONFLICT (order_id)
  DO UPDATE … WHERE <its own column> IS NULL` — the mark fills `warehouse_id`, `take_transaction_id`, `marked_at`, the end
  `ended_at`, each once. A redelivery writes no new row version at all; an end before its mark leaves a row with the team
  and the end that counts nowhere until the mark lands. Two at once meet on the primary key — the second waits on the
  first's row and fills its own columns beside it (`ongoing_return_race_test.go`, Race and Interleave). No event_id
  claim: the order's row is the claim.
- **On the way at T** = `marked_at <= T AND (ended_at IS NULL OR ended_at > T)`. The units and value are NOT copied: they
  are the take's own `batch_logs` rows (`transaction_id = take_transaction_id`) and their batches, read by the metric
  ([rpc.md](services/inventory_service/rpc.md)).
- **Primary key only**: every write goes by the order; how the metric reads the table is its own section of
  [rpc.md](services/inventory_service/rpc.md).

### Restock's fourteen fields — the door's amounts, cancel and the transaction marks (`00072`)

Built 2026-12-23, backlog #520 —
[the-restock-metric-is-the-owners-fourteen-fields](business/analytic/rpc_provide_decision.md#the-restock-metric-is-the-owners-fourteen-fields).
Analytic's Restock becomes the owner's fourteen fields: created · accepted (with the COD) · missing · broken · cancel,
each count with its amount, and the created / accepted / cancel transactions. The door report (`00042`, `00056`) gains
the door's amounts and the cancel and loses lost on the way (a restock lost on the way is in no field, the owner's B);
created (`ordered_*`) is no longer lowered by a cancel (the owner's A). A count of restocks cannot ride the door report
— one restock lands in a row per product and supplier there — so a new table keeps each restock's transaction MARKS.

```mermaid
erDiagram
    inventory_door_daily_reports {
        date        day           PK "the restock write's Jakarta day - its stock transaction's clock"
        bigint      warehouse_id  PK
        bigint      team_id       PK
        bigint      product_id    PK
        bigint      supplier_id   PK
        text        source        PK "restock return"
        bigint      broken_count  "the accept's door"
        bigint      missing_count "the accept's door, a correction's signed"
        double      broken_value  "NEW - the broken units' share of the restock's total"
        double      missing_value "NEW - the missing units' share, signed like the count"
        bigint      ordered_count "CREATED - create plus, each edit its difference; a cancel no longer minus"
        double      ordered_value "CREATED - the lines' share of the restock's total, goods and shipping"
        bigint      cancel_count  "NEW - the cancel day's units - CHECK 0 or more, restock only"
        double      cancel_value  "NEW - their share of the total - restock only"
        double      cod_amount    "the accept's courier charge"
        timestamptz last_updated
    }
    inventory_metric_transactions {
        date        day          PK "the write's Jakarta day"
        text        source       PK "restock - CHECK"
        bigint      ref_id       PK "the restock"
        bigint      warehouse_id PK "where the restock goes"
        bigint      team_id      PK "the restocking team"
        bigint      product_id   PK "a line's product"
        bigint      supplier_id  PK "the line's supplier, 0 when none"
        bigint      created      "plus 1 the create day - a warehouse change minus 1 the old, plus 1 the new"
        bigint      accepted     "plus 1 the accept day"
        bigint      cancelled    "plus 1 the cancel day"
        timestamptz last_updated
    }
    restocks ||--o{ inventory_door_daily_reports : "create, edit, cancel, accept, correction add to"
    restocks ||--o{ inventory_metric_transactions : "create, warehouse change, accept, cancel mark"
```

- **Dropped**: `lost_count`, `lost_value` (the restock-only CHECK re-made without them, with the cancel columns).
- **Who writes the marks**: `RestockRequestCreate` (created +1 per line's key), `RestockRequestUpdate` only on a
  warehouse change (every key the created transaction sits under now −1, the same product and supplier under the new
  warehouse +1 — read from the table under the restock's row lock), `RestockRequestAccept` (accepted +1),
  `RestockRequestCancel` (cancelled +1). Mark lost and the sign of a lost box write nothing. `inventory_ledgers.NoteMetricTransactions`,
  written by the stock transaction after the door rows and before the change rows, one upsert, keys sorted.
- **How the metric counts them**: per row of the asked group and per restock, the SIGN of the marks' sum — a restock
  counts once in each row it touches (by product or supplier the rows need not add up to the headline; by day, team or
  warehouse they do), −1 where a warehouse change took it out.
- **Indexes**: the primary key leads with the day; `(team_id, day)` and `(warehouse_id, day)` for a reader's window, as
  the door report's; `(source, ref_id)` for a warehouse change's read.
- **The re-fold** (revamp is undeployed): the Up deletes every `restock` door row and rebuilds both tables from the
  restocks as they stand — created on the create day (an earlier edit's difference and a warehouse change land there,
  under the warehouse as it is now), cancel on the cancel day, broken / missing (the accept's problem rows) with their
  amounts and the COD on `accepted_at`'s day, each received-count correction's missing on its own day; the marks the same
  way. `restock_metric_refold_migration_test.go` proves a book with no edit re-folds to exactly what its writes folded.
- **Down** drops the table and the new columns and brings lost back empty; the re-folded rows stay.

### Return Stock's fourteen fields — the return's own report (`00073`)

Built 2026-12-23, backlog #522 —
[return-stock-is-the-owners-fourteen-fields](business/analytic/rpc_provide_decision.md#return-stock-is-the-owners-fourteen-fields).
Analytic's Return Stock becomes the owner's fourteen fields: created · accepted (with the COD) · missing · broken ·
cancel, each count with its amount, and the created / accepted / cancel transactions — by team, shop, user (the order's
creator), product, warehouse and time; no supplier (his B). The shop, the creator, the lost move and the courier's ask
are selling's: inventory learns them from selling's events into its OWN return-on-the-way row (`00071`), never from
selling's tables. Return Stock no longer reads the `return` rows of `inventory_stock_daily_changes` or
`inventory_door_daily_reports` — it reads one report of its own.

```mermaid
erDiagram
    inventory_ongoing_returns {
        bigint      order_id            PK
        bigint      shop_id             "NEW - the order's shop, named by the move into return (OrderStatusChanged 9)"
        bigint      user_id             "NEW - the order's creator, named by the move into return (OrderStatusChanged 10)"
        timestamptz lost_at             "NEW - the move return to lost, Return Stock's cancel - ended_at keeps either end"
        double      cod_amount          "NEW - the courier's ask at the return door (OrderReturnAccepted 7)"
    }
    order_return_problem_items {
        bigint      return_product_id   "NEW - the product the units come back as, a borrowed line's own mapped one - CHECK above 0"
    }
    inventory_return_reports {
        date        day                 PK "the fact's Jakarta day"
        bigint      take_transaction_id PK "the return - the order's take, one per order"
        bigint      warehouse_id        PK "the return warehouse - created and cancel - or the accepting one - the door"
        bigint      product_id          PK "the product taken - created and cancel - or come back as - the door"
        bigint      team_id             "the ordering team"
        bigint      shop_id             "the order's shop - 0 until the mark arrives"
        bigint      user_id             "the order's creator - 0 until the mark arrives"
        bigint      created_count       "the mark day - the take's units netted per batch"
        double      created_value       "at the batch price the order took"
        bigint      accepted_count      "the accept day - the sound units minted back"
        double      accepted_value      "at their batches' price - a borrowed line's markup paid"
        double      cod_amount          "the courier's ask, spread over the accept's products by their units"
        bigint      missing_count       "the accept day - the door's rows"
        double      missing_value
        bigint      broken_count        "the accept day - the door's rows"
        double      broken_value
        bigint      cancel_count        "the day it is marked lost - the take's units again"
        double      cancel_value
        bigint      created             "1 on the rows the return was created on - CHECK 0 or more"
        bigint      accepted            "1 on the rows it was accepted on"
        bigint      cancelled           "1 on the rows it was cancelled on"
        timestamptz last_updated
    }
    inventory_ongoing_returns ||--o{ inventory_return_reports : "the mark, the lost end and the COD fold into"
    inventory_transactions ||--o{ inventory_return_reports : "the take - every writer holds its row lock"
    order_return_problem_items }o--o{ inventory_return_reports : "the accept's missing and broken"
```

- **Who writes the report** (`inventory_v1/return_metric_fold.go`), each in ONE transaction and under the TAKE's row
  lock, so the four never lose or double a fact whatever order they meet in: the accept (`OrderTransactionReturn`, in its
  stock transaction — accepted, missing, broken and the accepted mark, the shop and creator off the order's row when the
  mark has arrived); the mark (`OrderStatusChanged` into `return` — created and its mark; a lost end or a COD that
  arrived first; and it names the accept's earlier rows with the shop and creator); the lost end (`return → lost` —
  cancel and its mark); the accept end (`OrderReturnAccepted` — the COD over the accept's rows). A redelivery changes no
  order row, so it folds nothing (`return_metric_race_test.go`, Race and Interleave).
- **Ongoing Stock is unchanged**: `ended_at` still ends a return on the way at either end; `lost_at` only tells which.
- **How the metric counts a transaction**: the DISTINCT takes with the mark in the row asked — a return counts once in
  each row it touches (by day, team, shop, user or warehouse the rows add up to the headline; by product a return of two
  products counts in both).
- **Indexes**: the primary key leads with the day; `(team_id, day)` and `(warehouse_id, day)` for a reader's window, as
  the door report's; `(take_transaction_id)` for a return's own rows (the COD, the late mark's naming). The order's row
  gains `(take_transaction_id) WHERE take_transaction_id > 0` — the accept knows only the take.
- **The re-fold** (revamp is undeployed): the Up reads every end recorded before it as LOST when its take was never
  accepted, deletes the report and rebuilds it from the returns on the way, the takes' `batch_logs`, the accepts
  (`order_return_checks` → the return transaction's own day, rows and door rows) and the COD.
  `return_metric_refold_migration_test.go` proves a book of four returns (events in every order) re-folds to exactly what
  its writes folded. Returns marked before `00071` have no row, so no created or cancel (no backfill). Door rows written
  before `00073` carry their own product as `return_product_id`.
- **Down** drops the report, the new columns and the index; the re-filled `lost_at` goes with its column.

### Warehouse Transfer's sixteen fields — the transfer's own report (`00074`)

Built 2026-12-23, backlog #524 —
[warehouse-transfer-is-the-owners-sixteen-fields](business/analytic/rpc_provide_decision.md#warehouse-transfer-is-the-owners-sixteen-fields).
Analytic's Warehouse Transfer becomes the owner's sixteen fields: transfer out created · transfer in created · transfer
out accepted · transfer in accepted, each a count, an amount and a transaction, then missing and broken, a count and an
amount each — by team, product, warehouse and time; no supplier, no in transit (Assets ▸ Ongoing Stock). It no longer
reads the transfer rows of `inventory_stock_daily_changes` (they stay: Ready stock reads them) — it reads one report of
its own.

```mermaid
erDiagram
    inventory_transfer_reports {
        date        day                PK "the act's Jakarta day - its stock transaction's clock"
        bigint      transfer_id        PK "the transfer - every writer holds its row lock"
        bigint      warehouse_id       PK "the SENDING warehouse for out, the RECEIVING one for in, missing and broken"
        bigint      product_id         PK "the line's product"
        bigint      team_id            "the team owning the goods - the transfer's"
        bigint      out_created_count  "the create day - the units the out-leg took, a cancel's reversal negative on its day"
        double      out_created_value  "at the price they left with - the out-leg's batch rows"
        bigint      in_created_count   "the same under the receiver"
        double      in_created_value
        bigint      out_accepted_count "the accept day - the good units the receiver minted, a correction signed on its day"
        double      out_accepted_value "at their batches' price - the price they left with"
        bigint      in_accepted_count  "the same under the receiver"
        double      in_accepted_value
        bigint      missing_count      "the accept day - the door's rows, a correction against accepted on its day"
        double      missing_value
        bigint      broken_count       "the accept day - the door's rows"
        double      broken_value
        bigint      out_created        "the mark - 1 on the create day's rows, -1 on the cancel day's"
        bigint      in_created         "the same under the receiver"
        bigint      out_accepted       "1 on the accept day's rows - CHECK 0 or more"
        bigint      in_accepted        "1 on the accept day's rows - CHECK 0 or more"
        timestamptz last_updated
    }
    warehouse_transfers ||--o{ inventory_transfer_reports : "the create, the cancel, the accept and a correction fold into"
    batch_logs }o--o{ inventory_transfer_reports : "the out-leg, the in-leg and a correction's rows - units and their price"
    warehouse_transfer_problem_items }o--o{ inventory_transfer_reports : "the accept's missing and broken"
```

- **Who writes the report** (`inventory_v1/transfer_metric_fold.go`), each ONE statement in its own stock transaction,
  after the stock it moved and under the TRANSFER's row lock (the create inserts the row, so nobody sees it before it
  commits): the create (created, both sides, a mark each), the cancel (the out-leg's reversal takes created back on the
  cancel day, a −1 mark each), the accept (accepted both sides with a mark each, the door's missing and broken under the
  receiver), a received-count correction (accepted both sides and missing against it, signed, no mark). Mark lost,
  process, ship, arrive and an edit write nothing — a lost transfer is in no field (`transfer_metric_race_test.go`).
- **How the metric counts a transaction**: a transfer's marks in the row are summed and the row counts their SIGN — once
  in each row it touches; by product a transfer of two lines counts in both rows.
- **Indexes**: the primary key leads with the day; `(team_id, day)` and `(warehouse_id, day)` for a reader's window, as
  Return Stock's report.
- **The re-fold** (revamp is undeployed): the Up rebuilds the report from the transfers, the out-legs' `batch_logs`
  (the take on its day, a cancel's reversal on its day), the accepts (`accepted_at`, the in-leg's rows, the door's
  `warehouse_transfer_problem_items`) and the corrections' rows (`warehouse_transfer_count_corrections` → their
  transaction). `transfer_metric_refold_migration_test.go` proves a book of five transfers (accepted with missing and
  broken, cancelled, open, corrected twice, lost) re-folds to exactly what its writes folded.
- **In transit** still has no table: the Neraca's Persediaan reads it live (`WarehouseTransferInTransitAsOf` — the
  transfers and their out-legs' take rows), as the Transfer metric did.
- **Down** drops the report.

### A return's door rows dropped (`00075`)

Built 2026-12-23, backlog #547 — `audits/services/inventory_service/performances/MetricData.md` finding 7 (owner A).
A return's accept wrote its broken and missing into `inventory_door_daily_reports` under `source = 'return'` for the
old Returned stock; Return Stock reads its own report since `00073` and Restock reads `source = 'restock'` only, so
the accept stops writing them and the migration deletes the rows written so far (dev data).

```mermaid
erDiagram
    inventory_door_daily_reports {
        text        source              "CHECK restock only - was restock or return"
    }
```

- **`source`** — `CHECK (source IN ('restock'))`; the column stays in the primary key, as
  `inventory_metric_transactions.source` does (`00072`).
- **`inventory_door_daily_reports_restock_only_check` stays** — it kept a return's rows free of a restock's created,
  cancel and COD (`00056`, `00072`); with one source left it holds on every row, and `00072`'s Down (run by the
  Restock re-fold test) still drops it by name.
- `order_return_problem_items` (the return's own door table) is untouched.
- **Down** lets `return` in again; the deleted rows stay gone.

### A created batch — `restocks.kind` and its own ledger kind (`00076`)

Built 2026-12-29, backlog #560 phase A —
[the-selling-owner-creates-a-batch](business/inventory/batch_decision.md#the-selling-owner-creates-a-batch). The selling
team's Owner and up create a batch: a restock of its own kind that names no paying account, has no parcel and moves no
money; the warehouse receives it at Terima as any restock (phase B writes its Terima).

```mermaid
erDiagram
    restocks {
        text        kind                "restock or create_batch, DEFAULT restock - CHECK, and no money or parcel on a created batch"
    }
    inventory_transactions {
        text        tx_type             "CHECK + create_batch - a created batch's Terima"
    }
    batch_logs {
        text        change_type         "CHECK + create_batch, create_batch_correction"
    }
    product_placement_logs {
        text        change_type         "CHECK + create_batch, create_batch_correction"
    }
    inventory_stock_daily_changes {
        text        change_type         "CHECK + create_batch, create_batch_correction"
    }
```

- **`restocks.kind`** — `TEXT NOT NULL DEFAULT 'restock' CHECK (kind IN ('restock', 'create_batch'))`; every existing
  row a restock. A created batch is raised at `arrived`, by its creator, at the create's instant.
- **`restocks_create_batch_no_money_check`** — `kind = 'restock' OR` every one of `finance_account_id`, `payment_type`,
  `receipt`, `receipt_file`, `shipment_id`, `shipment_cost`, `invoice_ref_id`, `warehouse_additional_cost` and
  `warehouse_additional_cost_file` empty ('' / 0). The courier charge's NOTE is left out: Terima keeps a note as typed
  even with no charge, and a note moves no money.
- **`tx_type` / `change_type`** — `00025`'s and `00043`'s lists plus `create_batch` (its Terima's transaction and its
  batch and rack rows) and `create_batch_correction` (a received-count correction of one) — never `restock` /
  `restock_correction`, which Analytic's Restock reads.
- **Down** restores `00043`'s and `00025`'s lists and drops the column; a database holding a created batch's ledger rows
  refuses it (they break the old CHECKs) rather than lose stock.

---

## region_service

`backend/services/region_service/db_migrations/`

```mermaid
erDiagram
    regions ||--o{ regions : "parent_code (self-referential)"

    regions {
        varchar     code        PK "dotted kode wilayah, e.g. 32.04.14.2001"
        varchar     parent_code FK "-> regions(code); NULL for a provinsi"
        smallint    level       "1=provinsi 2=kabupaten/kota 3=kecamatan 4=desa; CHECK 1..4"
        text        name        "required"
        varchar     kode_pos    "level 4 only (CHECK), nullable"
    }
```

- **`regions`** — Indonesia's administrative hierarchy (provinsi → kabupaten/kota → kecamatan →
  desa/kelurahan) with a kode pos on each desa (#112/#114). **Global reference data**: unlike almost
  every other table here there is **no `team_id`** and no `use_scope` — regions are the same for
  everyone, so the reads are unscoped and open to any authenticated user.
- **One self-referential table, not four typed ones** (owner call). `code` — the government's dotted kode wilayah — **is** the identity, and the hierarchy is
  derivable from it (`11` → `11.01` → `11.01.01` → `11.01.01.2001`), so the upstream source loads
  near-verbatim and "children of X" is a single indexed predicate (`WHERE parent_code = ?`).
  `parent_code` is a **real self-FK** (`ON DELETE CASCADE`) — an orphan is a picker that dead-ends.
- `level` carries a range `CHECK (1..4)`: a 4-tier structure fixed by law, so unlike an enum IN-list
  it cannot drift as the data grows (cf. #80). `kode_pos` is `CHECK`-confined to level 4 — officially
  one postcode per desa, so it is a column, not a table.
- **Indexes:** `parent_code` (the cascading picker's only query), `LOWER(name) text_pattern_ops`
  (case-insensitive **prefix** typeahead — a leading-wildcard "contains" search would need `pg_trgm`),
  and `level` (a scoped search: "find a kecamatan named X").
- **The 91 599 rows ARE a migration** — `00003_seed_regions.sql`, generated from the pinned upstream
  dumps' CSV by `go run ./tools/san region build-seed` and never hand-edited, so every database
  `migrate up-all` reaches has them ([the-regions-are-seeded-by-a-migration](technical/development/workflow_decision.md#the-regions-are-seeded-by-a-migration)).
  Batched `INSERT … ON CONFLICT (code) DO UPDATE` that skips an unchanged row (a database
  `region load-seed` filled first changes nothing); its down deletes exactly those codes, and
  `00001`'s down still drops the table. **A new edition is a NEW migration**, never an edit of
  `00003`. The **test databases** migrate the same way and then empty `regions` (the templates load a
  five-row fixture with `load-seed --replace`, `san_testdb` truncates), so no test sees the whole
  country. ~6–7 s of a fresh `migrate up-all`. See
  [the seed README](../backend/services/region_service/db_migrations/seed/README.md).
- **Consumers snapshot, they do not FK.** A saved address (an order's customer address, a warehouse
  address) freezes the codes **+** names **+** kode pos on its own record, so history cannot mutate
  when a desa is renamed or merged. `region_service` is reached only via its RPCs — no cross-service
  FK (HARD RULE 3).

---

## Cross-service links (logical, not enforced)

```mermaid
erDiagram
    teams ||--o{ user_team_roles : "team_id, opaque via RPC"
    teams ||--o{ products : "team_id, opaque via RPC"
    teams ||--o{ shops : "team_id, opaque via RPC"
    teams ||--o{ documents : "team_id, opaque via RPC"
    categories ||--o{ products : "category_id, opaque via RPC"
    teams ||--o{ suppliers : "team_id, opaque via RPC"
    suppliers ||--o{ restock_items : "supplier_id, opaque via RPC"
    documents ||--o| app_versions : "document_id, opaque via the in-process app-file door"
```

`user_team_roles.team_id`, `products.team_id`, `documents.team_id`,
`team_return_configurations.team_id` / `.warehouse_id`, and `product_return_maps.team_id` / `.shared_product_id` /
`.own_product_id` point at rows owned by other services. They carry no database foreign key by design (HARD RULE 3 — services stay independent);
the owning service resolves them over Connect RPC.

---

## revenue_service — REMOVED

⚠ **The service is gone; its TABLE is not.** `revenue_service` was deleted on 2026-08-28 with its
statistics deferred — see
[revenue-service-is-removed-and-statistics-deferred](business/settlement/context_decision.md#revenue-service-is-removed-and-statistics-deferred).

**No drop migration was written, deliberately.** `order_revenues` and every row in it remain in the
database, so a future statistics service can backfill the history instead of starting at zero. Its
goose version table `revenue_service_version` remains too, and a fresh database simply never creates
either — the migrations were deleted with the service, so `migrate up-all` no longer knows about them.

⚠ **A fresh database and an existing one therefore differ here**, and that is the accepted cost of
keeping the history: an old database has an orphaned table, a new one has nothing. Whichever service
picks the statistics back up owns the decision about which shape to standardise on.

The columns it held — `revenue`, `cogs`, `shipping_cost`, `expected_margin`, `cost_known`,
`voided_at` — are all still carried by `OrderPlacedEvent` / `OrderCancelledEvent`, which
`selling_service` keeps publishing with no consumer for exactly this reason.

## expense_service

`backend/services/expense_service/db_migrations/`

```mermaid
erDiagram
    expense_records {
        bigserial   id          PK
        bigint      team_id     "the scope, opaque cross-service id; ONE team per row"
        bigint      shop_id     "the shop an ADS expense ran for, opaque - required on ADS, refused on every other kind; 0 = none"
        int         kind        "ExpenseKind enum number — mapped in the handler, no DB CHECK; the type's GROUP, written from it"
        int         type        "ExpenseType enum number, no DB CHECK; 0 = recorded before the types, or a STOCK_LOSS (00007)"
        double      amount      "stored exact as written — > 0 on an expense, signed and never 0 on an adjustment. A double since 00005"
        date        occurred_at "the date the cost BELONGS TO, chosen by the person"
        text        note        "what it actually was"
        bigint      created_by  "who typed it, opaque user_service id"
        boolean     is_override "the typist was Root or the Administrator, not a member (00003)"
        bigint      adjusts_expense_id "0 on an expense; on an adjustment, the expense it corrects — never another adjustment"
        bigint      finance_account_id "the account that paid, opaque financial_account id - an adjustment copies its expense's; 0 = before Paid from, or a STOCK_LOSS (00004)"
        smallint    origin      "ExpenseOrigin - 0 typed on Biaya, 1 the account page's Setor / Tarik Modal; CHECK 0-1 (00008)"
        bigint      account_log_id "the by-hand capital row an origin-1 expense IS, opaque financial_account_logs id; UNIQUE when set, 0 otherwise (00008)"
        timestamptz created_at
        timestamptz updated_at
    }
    expense_event_logs {
        text        event_id         PK "the claim - a redelivered event records nothing"
        bigint      occurred_at_unix
        timestamptz received_at
    }
    expense_metric_daily_reports {
        bigserial   id           PK
        date        day          "a Jakarta day - an expense's occurred_at, a correction's day of making"
        bigint      team_id      "whose expense, opaque - the reader's scope"
        bigint      seller_id    "team_id when the team sells, else 0 - the Seller group"
        bigint      warehouse_id "team_id when the team is a warehouse, else 0 - the Warehouse group"
        int         kind         "a TYPED ExpenseKind only - ADS 1 to OTHER 4, CHECK, never STOCK_LOSS"
        smallint    flow         "0 spending, 1 money in, 2 capital out (Prive), 3 capital in (Setoran modal) - part of the key, CHECK 0-3 (00007)"
        int         type         "ExpenseType - one field per type in Analytic, 0 = a row from before the types - part of the key, CHECK >= 0 (00009)"
        bigint      shop_id      "an ads expense's shop, 0 on every other kind"
        bigint      user_id      "who made the entry - the typer, or the corrector"
        double      amount       "the signed exact sum of the rows that count here"
        timestamptz last_updated
    }
    expense_records ||--o{ expense_metric_daily_reports : "each typed row adds to one, in its own transaction"
```

- **`expense_records`** (#161/#167) — money the business spent that **no order caused**: ads budget,
  payroll, rent. `revenue_service` already knows what an order earned; this is everything else.
  - **`type`** (`00007`, #99 — [expense-types-sit-under-groups](business/financial_account/context_decision.md#expense-types-sit-under-groups))
    is the type a person picked; `kind` is its group, written from it. Each type's group, direction (out / in), capital
    flag and shop rule are `expense_v1/expense_types.go`'s fixed table, never a column. The amount stays positive and
    the type says the direction: money in (Piutang luar diterima, Setoran modal, Uang masuk lain) counts minus in the
    totals. Old rows keep `type = 0` — no backfill. `expense_metric_daily_reports.flow` keeps spending, money in and the
    two capital flows on rows of their own, so the metric's group fields stay spending only.
  - **A PERSON TYPES IT**, and every decision here follows from that. A revenue row is written by the
    system from an order and frozen (#153); a cost row is entered by hand about a period, so it can be
    wrong — hence correctable, hence `created_by`. It is corrected by a **new row**, never an edit
    ([every-correction-is-a-signed-adjustment](business/analytic/context_decision.md#every-correction-is-a-signed-adjustment)): a row never changes after it is saved, and void is not a concept.
  - **An ADJUSTMENT is a row of this table** with `adjusts_expense_id` set. It copies its expense's team, shop, kind and
    day, so every total, the per-kind split and the daily statement just sum rows, and the correction lands in the month
    that holds the mistake. Its `created_by` and `created_at` say who corrected it and when.
  - **`is_override`** (`00003`) — the row's own typist was Root or the Administrator, inside a team they hold no role in
    ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
    An expense and each of its adjustments carry their own answer. Rows from before the column read false.
  - **`amount` is CHECK'd per kind of row** (`expense_records_amount_sign`): `> 0` on an expense — the `kind` already
    says the money is going out, so a signed amount would let a negative cost silently become revenue — and `<> 0` on
    an adjustment. That an expense and its adjustments never sum below 0 is `ExpenseAdjust`'s, under the expense row's
    lock: a CHECK cannot see the other rows.
  - **`occurred_at` is a DATE the person picks**, not the insert timestamp. Payroll is paid on the 5th
    for the month before, and filing it under the 5th puts it in the wrong month for every report that
    matters. A date, not a timestamp — nobody records the hour the rent was paid.
  - **ONE team per row.** A warehouse *is* a team, so warehouse payroll is a cost on that warehouse's
    `team_id` — and it is **never recharged onward** to the selling teams it fulfils for (owner,
    2026-07-21). A recharge would have been a second team here, which is why it was settled before
    this table was written rather than migrated in later.
  - **`shop_id` is for ADS only, and ADS must name one**
    ([an-expense-names-a-shop-only-for-ads](business/financial_account/context_decision.md#an-expense-names-a-shop-only-for-ads)),
    checked by `ExpenseCreate` — it reverses the earlier *optional on every kind* (owner, 2026-07-21). Rows made before
    keep whatever shop they carry; an adjustment copies its expense's.
  - **`finance_account_id`** (`00004`) — the account that paid
    ([an-expense-must-name-the-account-that-paid](business/financial_account/context_decision.md#an-expense-must-name-the-account-that-paid)):
    one of the team's ACTIVE OPERATIONAL accounts, asked of financial_account_service in-process before the insert (no
    FK across services). An adjustment copies its expense's
    ([a-correction-follows-the-expenses-account](business/financial_account/context_decision.md#a-correction-follows-the-expenses-account)).
    `0` on every row made before the column and on a `STOCK_LOSS` (inventory's internal call, no cash moved) — nothing
    posts for 0. Each new row is published (`ExpenseCreated` / `ExpenseAdjusted`) and financial_account_service posts it
    as `expense`, or `ads_expense` for ADS.
  - **`origin` and `account_log_id`** (`00008`, #99 P2 — capital's second door,
    [prive-and-deposit-on-pengeluaran-are-the-accounts-capital](business/financial_account/context_decision.md#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)):
    a SELLING team's Setor / Tarik Modal made on the account page is a row here too — Setoran modal / Prive, `origin = 1`
    (the Biaya row's *Dicatat di halaman akun*), written by the capital listener (`expense_v1/capital_from_account.go`)
    from financial_account's `FinancialAccountCapitalRecorded`, or brought in once by `san expense import-capital`.
    `account_log_id` names the account's by-hand capital row it IS (no FK across services): a partial UNIQUE index
    (`WHERE account_log_id > 0`) makes one account row one expense whoever brings it, and the listener inserts
    `ON CONFLICT DO NOTHING`. CHECK `(origin = 1) = (account_log_id > 0)`. Nothing is published for such a row — the
    account row is the act's own — while its corrections publish `ExpenseAdjusted` as any typed row's. Every row before
    reads `origin = 0`.
  - **`amount` is `double precision`** since `00005` (every-ledger-moves-to-double-rounded-when-frozen) — `BIGINT` before.
    `ExpenseCreate` / `ExpenseAdjust` store it EXACT ([the-backend-never-rounds-money](business/order/context_decision.md#the-backend-never-rounds-money)), a stock loss's FIFO fraction included; Create
    refuses one that is not finite and above 0, Adjust a correction of 0 (float dust counts as 0). Sums equal their rows
    within the tolerance.
  - **`kind` has no DB `CHECK`** (cf. #80). Proto enums are open and append-only, so a check
    constraint would reject a kind the contract already allows on the day one is added.
  - Indexed on `(team_id, occurred_at DESC, id DESC)` — every screen and every total asks for one team's rows over a
    period — and on `adjusts_expense_id` where it is set, for an expense's net and the floor. Migration `00002` turned
    every row voided until then into its expense plus an adjustment of minus its amount.
  - **`expense_records_team_expense_idx`** (`00010`, #460) on `(team_id, (CASE WHEN adjusts_expense_id > 0 THEN
    adjusts_expense_id ELSE id END))` — the EXPENSE a row belongs to (`expenseOfRow` in `expense_v1/expense_list.go`):
    Biaya's note search brings an expense and its corrections together by matching on it, and the index turns an
    all-time search's semi join into one lookup per row (540–580 → 145 ms at 548 000 rows, `TestPerf_ExpenseListShape`;
    its writers within noise). A pure index ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking));
    the expression must stay the query's byte for byte or the planner stops using it.
- **`expense_metric_daily_reports`** (`00006`, 2026-11-06) — the Analytic expense metrics, *Ads expense* `metrics/ads` and
  *Expenses* `metrics/expenses`, served by `ExpenseAnalyticService`
  ([expense-has-ads-and-expenses](business/analytic/rpc_provide_decision.md#expense-has-ads-and-expenses),
  [the-expense-prototype-is-accepted](business/analytic/rpc_provide_decision.md#the-expense-prototype-is-accepted)).
  - **Written in the expense row's own transaction** (`expense_v1/metric_fold.go`, called by `ExpenseCreate` and
    `ExpenseAdjust`) — never from the events, which a STOCK_LOSS and an expense made before *Paid from* never publish
    ([expense-figures-are-read-from-its-own-records](business/analytic/rpc_provide_decision.md#expense-figures-are-read-from-its-own-records)).
    One `INSERT … ON CONFLICT (day, team_id, kind, flow, type, shop_id, user_id) DO UPDATE SET amount = amount +
    EXCLUDED.amount` (`flow` joined the key in `00007`, `type` in `00009`).
  - **The day.** An expense counts on its own `occurred_at`; a correction — a cancel too — on the Jakarta day it is
    MADE ([an-expense-correction-counts-on-the-day-it-is-made](business/analytic/rpc_provide_decision.md#an-expense-correction-counts-on-the-day-it-is-made)),
    so a past day never changes here, while `expense_records` keeps the correction on the expense's day for the Expenses
    page, the statement and the paying account. **The person**: the typer, or the corrector
    ([an-expense-correction-counts-for-who-made-it](business/analytic/rpc_provide_decision.md#an-expense-correction-counts-for-who-made-it)).
  - **Typed kinds only** — `CHECK (kind BETWEEN 1 AND 4)`
    ([stock-loss-stays-out-of-analytic-expenses](business/analytic/rpc_provide_decision.md#stock-loss-stays-out-of-analytic-expenses)).
  - **`seller_id` / `warehouse_id`** — the team on its side of the composer
    ([the-warehouse-is-its-own-group](business/analytic/rpc_provide_decision.md#the-warehouse-is-its-own-group)): a selling
    team's expense under Seller, a warehouse team's under Warehouse, the root team's under neither; CHECK'd to be the team
    itself, on one side at most. Which side is team_service's answer, asked before the transaction through the
    composition root (`cmd/app_development/expense_team_sides.go`).
  - Indexed on the upsert key (which starts with `day`, so root's read of every team over a window uses it) and on
    `(team_id, day)` for a team's own read. No backfill (revamp-has-no-real-orders-yet).
  - **`type`** (`00009`, backlog #107 — acceptance [analytic/expense_metric.md](acceptances/analytic/expense_metric.md)
    givens 6–22) — the ExpenseType of the row's expenses, so *Expenses* reads one field per type; part of the key. Every
    row written before `00009` is type 0: it counts in its group and the total, in no type field. No backfill in the
    migration — `san report refold --report expense-daily --team <id> --date <day>` rebuilds a team's day from
    `expense_records` with the fold's own key ([san.md](tools/san.md#report-refold)). Down merges the types back into
    one row per old key.
- **`expense_event_logs`** (`00008`) — the capital listener's claims, `san_event.NewDedup`'s shape (one row per event
  handled, indexed on `received_at` for a retention sweep): a redelivered `FinancialAccountCapitalRecorded` records
  nothing, and a warehouse team's is claimed and dropped.

---

## liability_service

`backend/services/liability_service/db_migrations/`

> ⚠ **These tables were called `settlement_*` until 2026-08-28.** The service renamed because the word
> `settlement` now means the MARKETPLACE PAYOUT — see
> [the-name-settlement-moves-to-the-payout](business/settlement/context_decision.md#the-name-settlement-moves-to-the-payout).
>
> Migrations 00001–00003 create the tables under the new names. **`00004_adopt_legacy_settlement_tables.sql`**
> then copies any rows a database still holds under the old names and drops them — including the old
> `settlement_service_version` goose table, which would otherwise hand a future (real) `settlement_service`
> a migration history that was never its own. On a fresh database every step of 00004 is a no-op.

```mermaid
erDiagram
    liability_logs }o--|| liability_balances : "projected into"
    liability_payments ||--o{ liability_logs : "a CONFIRMED one posts"
    liability_payment_requests |o--o| liability_balances : "asks about one ordered pair"
    liability_terms ||--o{ liability_terms_logs : "every change to it is recorded"
    liability_terms {
        bigserial   id                PK
        bigint      team_id           "the CREDITOR who set these terms"
        bigint      counterparty_id   "the debtor — 0 IS THE DEFAULT ROW for every other team"
        double      credit_limit      "NULL = UNLIMITED, 0 = no credit at all; exact as set"
        timestamptz created_at
        timestamptz updated_at
    }

    liability_logs {
        bigserial   id              PK
        bigint      team_id         "whose books this leg is in, opaque, no FK"
        bigint      counterparty_id "the other side"
        double      amount          "signed — receivable positive, payable negative; stored exact by PostEntry"
        text        source_type     "order_fee / product_fee / payment / incidental_fee / broken_good / lost_good / found / return_incidental_fee / transfer_fee; no CHECK"
        bigint      source_id       "opaque id in the service that owns the cause, no FK"
        boolean     reversal        "undoes an earlier leg — part of the idempotency key"
        bigint      group_id        "both legs of one movement share it"
        double      balance_after   "derived; the log rows stay the truth"
        bigint      actor_id        "WHO caused it — 0 is unattended, or a row older than the column"
        boolean     is_override     "the actor was Root or the Administrator, not a member (00013) - an event's leg takes the event's actor_is_override"
        timestamptz created_at
    }

    liability_balances {
        bigserial   id                  PK
        bigint      team_id             "one row per ORDERED pair — two per relationship"
        bigint      counterparty_id
        double      balance             "same sign convention; positive = they owe you"
        timestamptz oldest_unsettled_at "when the current run of debt began, NULL when square"
        timestamptz created_at
        timestamptz updated_at
    }

    liability_payment_requests {
        bigserial   id                   PK
        bigint      creditor_team_id     "who asks - UNIQUE with the debtor"
        bigint      debtor_team_id       "who is asked"
        double      amount               "what the debtor owed when asked, exact, CHECK > 0"
        bigint      requested_by_user_id "opaque user id"
        boolean     is_override          "the asker was Root or the Administrator, not a member - follows a re-send (00013)"
        timestamptz created_at           "when asked - replaced by a second request"
    }

    liability_payments {
        bigserial   id               PK
        bigint      payer_team_id    "who paid — NOT interchangeable with the creditor"
        bigint      creditor_team_id "who was paid, and the ONLY team that may confirm"
        double      amount           "stored exact as recorded, ALWAYS POSITIVE — direction is the two ids"
        text        status           "recorded, confirmed, rejected, cancelled or reversed"
        text        note             "the payers hint for the human confirming"
        text        reason           "why it was REJECTED or REVERSED — the status says which"
        bigint      recorded_by      "who claimed it — opaque user id"
        boolean     recorded_is_override  "the claimer was Root or the Administrator, not a member of the payer (00013)"
        bigint      confirmed_by     "who agreed — opaque user id"
        boolean     confirmed_is_override "the agreer was Root or the Administrator, not a member of the creditor (00013)"
        bigint      from_account_id  "the payers account the transfer left, financial_account id, 0 before 00009"
        bigint      to_account_id    "the creditors account it landed in, named on accept, 0 until then"
        timestamptz created_at
        timestamptz confirmed_at     "NULL until confirmed; SURVIVES a reversal. STAYS NULL on a reject"
        timestamptz updated_at
        bigint      decided_by       "who decided it - accept, reject or cancel, 0 while waiting (00016)"
        boolean     decided_is_override "the decider was Root or the Administrator, not a member of their side (00016)"
        timestamptz decided_at       "when it was decided, NULL while waiting or decided before 00016 unless accepted"
    }

    liability_terms_logs {
        bigserial   id                    PK
        bigint      team_id               "the CREDITOR whose terms changed"
        bigint      counterparty_id       "0 IS THE DEFAULT ROW, as in liability_terms"
        bigint      actor_id              "WHO changed it — opaque user id, 0 when unattended"
        double      old_credit_limit      "NULLABLE — NULL unlimited, 0 frozen, n a ceiling"
        double      new_credit_limit      "NULLABLE, for the same three-way reason"
        double      old_handling_fee      "HISTORY - the flat fee until 00011 dropped it, never written since"
        double      new_handling_fee      "HISTORY, as old_handling_fee"
        text        reason                "required by the app when override is true"
        boolean     override              "the actor held no role in the creditor team"
        timestamptz changed_at
    }

    liability_order_cancels {
        bigint      order_id    PK "one per order - the FIRST cancel kept, a redelivery inserts nothing (00019)"
        bigint      team_id        "the SELLING team, the debtor - only a placement of the same team reads it"
        bigint      actor_id       "who cancelled - the reversals name them"
        boolean     is_override    "the cancel's own flag"
        timestamptz created_at
    }
```

- **Every rupiah column is `double precision`** since `00014` (every-ledger-moves-to-double-rounded-when-frozen) — the
  ten that were `BIGINT`: `liability_logs.amount` / `balance_after`, `liability_balances.balance`,
  `liability_payment_requests.amount`, `liability_payments.amount`, `liability_terms.credit_limit` and the four
  `liability_terms_logs` limit/fee columns. ⚠ **Frozen exact** ([the-backend-never-rounds-money](business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06 — it rounded to whole
  rupiah before): `PostEntry` is the freeze point — it refuses NaN/Inf and anything not above 0 (float dust counts as 0,
  `san_money.Positive`) and stores the figure as handed in — so a 2,5% fee of Rp 316,67475 is that leg, and a balance
  equals the sum of its logs within the tolerance. "Square" is tested with a tolerance in SQL too
  (`abs(balance) < 0.00005`, `san_money.ZeroBelow`). A payment's claim and a credit limit are stored as written. The CHECKs carry over; the casts were exact and nothing was backfilled.
- **`liability_logs`** — the ledger of what teams owe each other (#183). Immutable and
  append-only: a correction is a
  **compensating entry**, never an update or delete, because a ledger you can edit is not evidence of
  anything.
  - **Every movement writes TWO legs in one transaction**, one per side, holding exact negatives —
    posting half a movement is impossible by construction rather than by discipline. `group_id` (from
    `liability_group_seq`) is what lets "show me both sides of this posting" be a query instead of a
    heuristic match on amount, opposite sign and a near timestamp.
  - **One sign convention, stated once**: from `team_id`'s side, a receivable is **positive** and a
    payable is **negative**. Nothing anywhere returns an `abs()` of it under another name — two fields
    called "payable" that disagree in sign is a bug that reaches the screen. The UI renders direction
    as **words** from this one signed number.
  - **`(source_type, source_id)` rather than a note.** "Why do I owe this?" is the first question
    anyone asks a balance, and a note cannot be joined, filtered or counted. It is also what lets an
    order's fee and its cancellation reversal read as one story.
  - **`UNIQUE (team_id, counterparty_id, source_type, source_id, reversal)` is load-bearing.** The
    order fees arrive on Pub/Sub, which delivers **at least once**, so a redelivered order is normal
    rather than an error — the consumer can only safely ACK a duplicate because this index makes the
    duplicate harmless. `counterparty_id` is in the key because **one order posts several entries** (a
    handling fee plus one product fee per owning team), and `reversal` is in it because a compensating
    entry shares the other four values with the entry it undoes.
  - `CHECK (team_id <> counterparty_id)` — a team owing itself could only come from a bug upstream,
    and a ledger is the wrong place to discover one quietly.
  - **`liability_logs_team_created_idx (team_id, created_at)`** (`00015`) — the daily statement's period read
    (`LiabilityDaily`, `team_id = ? AND created_at` in a Jakarta window, at a day, month or year grain); the pair index
    cannot narrow by time. A pure index ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
    a month's read 22.6 → 2.5 ms at 575 000 legs ([audit](../audits/services/liability_service/performances/LiabilityDaily.md)).
  - **`liability_logs_pair_covering_idx (team_id, counterparty_id, id DESC) INCLUDE (created_at, balance_after)`**
    (`00018`) — the position probe's index: a pair's position at a moment is its last leg (by id) before it
    (`LiabilityPositionAsOf`, every Hutang & Piutang figure). On the pair index the probe fetched each newer leg's heap
    row to test its `created_at`; with the two columns included it walks the index alone (an index-only scan, once
    autovacuum has set the visibility map). The pair index stays. A pure index ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
    the root team's headline 2.9 s → 0.18 s at 1 096 000 legs, every writer within noise
    ([audit](../audits/services/liability_service/performances/MetricData.md)).
  - **`liability_logs_team_source_idx (team_id, source_id)`** (`00020`) — one order's fees on the selling team's side,
    the read of every cancel (`ReverseOrder`) and of a placement that finds its cancel kept (#549). The read knows the
    order and the team, not who was billed, and every index above puts the counterparty or the time second: it walked
    every leg the team was ever charged. A pure index ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
    the read 1.1 → 0.03 ms at a seller's 10 000 orders and 11.5 → 0.03 ms at 100 000, every writer within noise
    ([audit](../audits/services/liability_service/performances/OrderFees.md)).
- **The override stamps** (`00013`, beside `liability_terms_logs.override` from `00008`) — each actor column says
  whether that actor was Root or the Administrator inside a team they hold no role in
  ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)).
  All of them read `san_auth.IsOverride`, the terms log included. Rows from before the column read false.
  - **`liability_logs.is_override`** — on both legs of every posting, beside its actor. A posting a PERSON made (a
    payment's confirm, a stock damage the warehouse recorded) reads `san_auth.IsOverride`. A leg posted from an EVENT has
    no caller, so it takes the event's **`actor_is_override`**, beside the event's `actor_id`: an order's fees the
    placement's (`OrderPlaced`, from `orders.is_override`), their reversal the CANCEL's own (`OrderCancelled` — never the
    placement's), a restock's courier charge the accept's (`RestockAccepted`, from the accept's `restock_logs` row). A leg
    posted from an event published before the field existed reads false.
  - **`liability_payments`** carries **one flag per actor column** — `recorded_is_override` beside `recorded_by`,
    `confirmed_is_override` beside `confirmed_by` — because the row records two acts by two people. The confirm's
    flag is also on the legs it posts, and rides `LiabilityPaymentAccepted` as `actor_is_override` to the financial
    accounts' `team_payment` rows.
  - **`liability_payment_requests.is_override`** follows the sender, as `requested_by_user_id` does: a re-send replaces
    both.
- **`liability_balances`** — a **projection** of the entries, kept because "what do we owe each
  other" is asked far more often than it changes. Every balance must stay recomputable by summing the
  entries alone, or the ledger cannot be audited; there is a test that does exactly that.
  - **`UNIQUE (team_id, counterparty_id)` is in the FIRST migration, deliberately.** Lock-then-read
    cannot protect a row that does not exist yet: two concurrent first-postings for a new pair both
    find nothing, both insert, and one update is lost. Only a database constraint prevents it, and
    the posting path upserts against this index (`ON CONFLICT … DO UPDATE … RETURNING`) so the
    database serialises them.
  - **Two rows per relationship**, one from each side. Both teams then read their own position with
    the same query and the same sign convention, and neither has to know which way round the pair was
    stored.
  - **`oldest_unsettled_at` is the age of the current NON-ZERO RUN** — set as the balance leaves zero,
    cleared as it returns. Ageing is the point of the position screen ("Rp 2.4m, oldest unsettled 47
    days" is actionable in a way a balance alone is not). A per-entry FIFO age would be truer under
    partial payments and needs an allocation model — which payment settled which entry — that nothing
    here has; see §5.3 of the brainstorming doc.
- **`liability_terms`** — a **creditor's terms toward one debtor** (#186/#189): how far it will let them run.
  - **`counterparty_id = 0` IS the default row**, applying to every team without one of their own.
    That is the whole override mechanism, and it is why 0 is not a valid team id anywhere else. The
    lookup is "this debtor's row, else the default, else nothing".
  - ⚠ **`credit_limit` NULL is UNLIMITED; `0` is NO CREDIT AT ALL.** They are opposites, and encoding
    unlimited as 0 is the trap — the day somebody wants to freeze a team they will type 0 and grant
    infinite credit instead. Removing a limit **deletes the row**, which is why the API has a delete.
  - ⛔ **No markup** (`00010` dropped `product_markup_bp`, and the logs' `old_/new_product_markup_bp` with it —
    [the-ledger-charges-the-frozen-line-total](technical/balance/team_balance_design_decision.md#the-ledger-charges-the-frozen-line-total)).
    The markup is the product's, applied by inventory's take and frozen on `order_items.total`; the product fee
    posts those totals and reads nothing here. `liability_terms_non_negative` was rebuilt over the fee and the limit,
    since dropping the column would have dropped the whole CHECK.
  - ⛔ **No fee** (`00011` dropped `handling_fee` — step 5 of
    [the-flat-rate-is-dropped-last](business/teams/warehouse/context_decision.md#the-flat-rate-is-dropped-last)). The
    warehouse's fee is warehouse_service's rate, frozen on `orders.warehouse_fee` and posted from `OrderPlaced`.
    `liability_terms_non_negative` is rebuilt again, over the limit alone. The log keeps `old_/new_handling_fee` as
    history: unlike the markup's, they recorded real money.
  - **The two fees default differently, deliberately.** An order with no frozen `warehouse_fee` charges the warehouse
    nothing — it is a *price*, frozen on the order, and liability guesses none. The product fee
    needs no row at all: it is a *cost transfer* — the goods left the owner's stock and do not come back — and
    it is the lines' frozen totals. See `docs/services/liability_service/rpc.md`.
  - Created with #186 rather than #189, because the order fees have to READ it before anything writes
    it. #189 added the RPCs that write it — until then every row was absent, so every fee was 0 and
    every credit limit unlimited.
- **`liability_terms_logs`** — WHO changed a limit, when, and why
  ([a-limit-change-is-recorded](business/balance/context_decision.md#a-limit-change-is-recorded)).
  The threshold is the ONLY control this design has — no cycle, no due date, no overdue state — so
  lowering one is the most consequential act in this context: it stops a team trading. An unrecorded
  override is the difference between a supervisor and a back door.
  - ⚠ **BOTH limit columns are NULLABLE, and that is the entire point of the table.** `NULL`, `0` and
    a number are three different acts — unlimited, frozen, a real ceiling — and a NOT NULL column
    flattens the first into the second, recording *"they removed the limit"* as *"they froze the
    team"*. Those are opposites, and the wrong one of the two is the one that stops a team trading.
  - **`override` is DERIVED BY THE SERVER** from the role the access interceptor resolved: it is true
    when the actor held **no role in the creditor team**, i.e. they were let in by the root-team
    bypass. Never sent by the caller — whether a write was an override is a fact about who made it,
    and the caller is the one party with a reason to misreport it. It reads `san_auth.IsOverride`, the rule every
    service's stamp shares, so a call with no person or no scope (a test, a direct domain call) reads false.
  - **A DELETE is logged as a removal**, with `new_credit_limit` NULL rather than 0. Deleting a pair's
    terms lifts the ceiling entirely, so recording 0 would say the act froze the team it freed.
  - **A no-op delete logs nothing.** The RPC still succeeds — the caller asked for a state and it
    holds — but nothing changed, and a history full of no-ops is one nobody reads.
  - ⚠ **It is NOT `liability_logs`, and the two must never merge**
    ([two-logs-two-names](technical/balance/team_balance_design_decision.md#two-logs-two-names)). This
    is a RULE that changed; that one is MONEY that moved. They appear on the same page because
    somebody asking *"why is this team blocked"* needs both, and only one of them is a ledger.
- **`liability_payment_requests`** (`00012`) — a creditor asking its debtor to pay
  ([a-creditor-may-request-payment](business/balance/context_decision.md#a-creditor-may-request-payment)). A NOTICE, never an entry: it posts nothing, blocks nothing and
  has no due date. **One per pair** (`UNIQUE (creditor_team_id, debtor_team_id)`) — sending again replaces it with the
  moment's figure, and the debtor RECORDING a payment to that creditor deletes it in the same transaction. Indexed on
  `debtor_team_id` for the debtor's side of `LiabilityPositionList`.
- **`liability_payments`** — one team's claim that it paid another, and the creditor's agreement that
  the money arrived (#188). **Liability is two-phase**: the payer RECORDS, the creditor CONFIRMS, and
  only the confirm posts to the ledger.
  - ⚠ **It is NOT the ledger.** This table holds the claim; `liability_logs` holds what moved. A payment
    sitting at `recorded` has changed no balance at all — one side asserting a transfer is not evidence
    that it landed, and only the creditor can see the money arrive. That asymmetry is also why
    counterparties are teams only: an external party has no account and could never confirm.
  - **`amount` is always POSITIVE**; direction lives in the two team columns. A negative payment would be
    a refund, which is a different thing and is not modelled.
  - ⚠ **`rejected` AND `reversed` ARE DIFFERENT FAILURES.** Rejecting refuses a CLAIM and posts
    **nothing**; reversing undoes a CONFIRMATION with a compensating entry. Only the second ever
    touched the ledger. Before `rejected` existed, a creditor facing a payment that never landed could
    only leave it pending forever or confirm-then-reverse — two real movements for money that never
    moved. `balance_context.md` §Payment Flow draws both arms and the lifecycle makes both terminal.
  - **`cancelled` is the PAYER taking a pending claim back** (`LiabilityPaymentCancel`,
    [a-pending-payment-is-cancelled-by-its-selling-team](business/balance/context_decision.md#a-pending-payment-is-cancelled-by-its-selling-team)):
    only from `recorded`, and like `rejected` it posts **nothing** and leaves `reason`, `confirmed_by` and
    `confirmed_at` empty. No migration — `status` has no CHECK.
  - **One `reason` column serves both**, because the `status` already says which act filled it. Two
    columns would leave one permanently NULL on every row. It was `reversal_reason` while only one act
    could write it (migration `00007`).
  - **A reject leaves `confirmed_by` / `confirmed_at` empty.** Borrowing them to record who refused
    would make every *"when was this agreed"* query count refusals as agreements.
  - **A reversal is a compensating entry, never an edit.** The confirmation stays and an
    equal-and-opposite entry joins it — "it was briefly settled" is what an audit needs to see.
    `confirmed_at` / `confirmed_by` SURVIVE a reversal: when it was agreed, and by whom, are facts.
  - **`liability_payments_awaiting_idx` is the badge query** — `(creditor_team_id, status, id DESC)`, the
    creditor's inbox of what is waiting on them. A payment nobody notices is a debt that stays open for
    no reason. It also serves the RECEIVED side of the payment list's status tabs.
  - **`liability_payments_payer_status_idx (payer_team_id, status, id DESC)`** (`00017`) — its mirror for the PAID side:
    *Pembayaran Saya*'s status tabs (`LiabilityPaymentListFilter.status`,
    [each-payment-tab-splits-by-status](technical/frontend/liability_list_decision.md#each-payment-tab-splits-by-status)).
    A pure index ([a-pure-index-is-added-without-asking](technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)):
    Ditolak 25.2 → 2.1 ms, Dibatalkan 23.6 → 2.5 ms at 200 000 payments, every writer within noise
    ([audit](../audits/services/liability_service/performances/LiabilityPaymentList.md)).
  - **`decided_by` / `decided_is_override` / `decided_at` — who decided the claim, and when** (`00016`,
    [a-payment-opens-in-a-popup](technical/frontend/liability_list_decision.md#a-payment-opens-in-a-popup)): EVERY
    decision stamps them — the creditor's accept or reject, the payer's cancel — in the same UPDATE as the status, so the
    row lock that settles two racing acts settles the stamp with them (`payment_decided_race_test.go`); the status says
    which act it was. `confirmed_*` stay the ACCEPTANCE's alone — an accept fills both sets, a reject or a cancel only
    these. `00016` backfilled the `confirmed` rows from their acceptance's stamp; a payment rejected or cancelled before
    it reads `0` / `false` / `NULL` — who and when were never recorded, so they are not guessed (the popup shows its
    outcome without a name).
  - ⚠ **Confirm locks the row `FOR UPDATE`.** It is a check-then-act on money, and two managers clicking
    Confirm in the same second is ordinary here — without the lock both reads see `recorded`, both post,
    and the debt is paid off twice. Proven against a real Postgres in `payment_confirm_race_test.go`
    (8 concurrent confirms → exactly one succeeds, balance lands on 0).
  - **`from_account_id` / `to_account_id` say where the money LEFT and where it LANDED**
    ([a-team-payment-posts-on-accept](business/financial_account/context_decision.md#a-team-payment-posts-on-accept),
    migration `00009`) — opaque financial_account_service ids, no FK. The payer names `from` when recording,
    the creditor names `to` when accepting; each is checked as one of that team's active, named accounts
    before it is written. On accept both ride `LiabilityPaymentAccepted`, and the accounts post one
    `team_payment` row on each. `0` = not named: `to` until accepted, and `from` on every payment recorded
    before `00009` — that one's acceptance posts only the `to` leg.
- **`liability_order_cancels`** (`00019`, #549) — one row per order liability was told *Order Cancelled* for
  ([ordering-is-each-services-job](technical/event_architecture/context_decision.md#ordering-is-each-services-job)):
  the placement and the cancel ride two topics with no ordering key, so the cancel can arrive first and find no fee to
  reverse. Written by EVERY cancel (`ReverseOrder`), its own committed statement, BEFORE it reads the charged fees;
  every placement (`ChargeOrder`) reads it — by the primary key, with the placement's selling team — AFTER posting its
  fees and, when there is one, reverses them, named by the canceller and the cancel's flag. A reversal is keyed like
  the fee it undoes, so whichever side runs second meets `ErrAlreadyPosted` and writes nothing: a cancelled order ends
  with every fee charged once and reversed once, in either arrival order. ON CONFLICT DO NOTHING keeps the first
  cancel. Holds no money — the ledger stays `liability_logs`.

---

## settlement_service

`backend/services/settlement_service/db_migrations/`

The ledger of **what the marketplace pays us** for an order.

> ⚠ **Not `liability_service` above**, which is what TEAMS OWE EACH OTHER. That service held this name
> until 2026-08-28 — see
> [the-name-settlement-moves-to-the-payout](business/settlement/context_decision.md#the-name-settlement-moves-to-the-payout).
> The two are easy to confuse: both are order-aware ledgers with a state projection. Only this one is
> **allowed to never balance**.

**The one idea.** `initial_total` is a frozen copy of `order.platform_total` — what the buyer
actually paid, a fact rather than a prediction. The running balance is therefore not drift from a
guess, it is exactly *how much of what the buyer paid never reached us*: the platform's take, which the
platform never itemises. So the balance **never reaches zero, and that is correct** — there is no
`settled` flag and no outstanding figure anywhere in this schema.

**Every rupiah here is `double precision` since `00010`** (2026-11-06,
[every-ledger-moves-to-double-rounded-when-frozen](business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)) —
the log's `change` and its two running balances (`order_balance`, `shop_balance` — `00014`), both accounts, both daily reports' sixteen figures and both state reports' `close_balance`;
never `numeric`. `SettlementPost` stores `change` **exact** as it posts ([the-backend-never-rounds-money](business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06 — it rounded to
whole rupiah before), so every column below is a sum of exact doubles and the reports equal the log within the tolerance.
Comparisons in code go through `san_money.Equal` / `IsZero`, never `==`; an unrecorded sale is `abs(initial_total) <
0.00005` in SQL (`san_money.ZeroBelow`).

```mermaid
erDiagram
  settlement_logs {
    bigserial id PK
    bigint order_id "THE GRAIN — NULLABLE. NULL means SHOP-ADDRESSED"
    bigint shop_id "denormalised, frozen"
    bigint team_id "denormalised, frozen"
    bigint actor_id "the human accountable, even on machine rows"
    boolean is_override "posted by Root or the Administrator, not a member (00007). An order event's row takes the event's actor_is_override"
    bigint user_id "who the per-user report counts it for, when not the actor — an imported shop row's primary CS (00006). 0 otherwise"
    text source_type "importer, manual, order, extension, or order_create_deduction since #497"
    text settlement_type "one of fourteen - deduction since #497"
    double change "signed. POSITIVE IS MONEY TOWARD US. Exact as posted, never rounded (00010)"
    double order_balance "the ORDER's running position after this row - the gap in the profit. NULL on a shop row (00014, was balance)"
    double shop_balance "the SHOP's running total after this row over every row of the shop but the estimate - initial_total, its cancel and the order create deductions carry it unchanged (00014, #497)"
    text unique_id "caller-generated. UNIQUE across the whole log"
    date occurred_on "the Jakarta day the money belongs to"
    date posted_on "the Jakarta day we learned it — CURRENT_DATE on a session pinned to Asia/Jakarta (00009)"
    bigint reverses_id "points BACKWARDS, or NULL"
    text note
    timestamptz created_at
  }

  order_settlements {
    bigint order_id PK "the row a writer LOCKS"
    double initial_total "the LIVE sale, stored POSITIVE. 0 means NOT RECORDED"
    double deduction_total "the LIVE create deductions in the marketplace sign - 0 without a breakdown (00016)"
    double last_balance "the current position"
    bigint team_id
    bigint shop_id
    bigint created_by_user_id "who created the order — stamped ONCE by the opening post (00004)"
    timestamptz created_at
    timestamptz updated_at
  }

  shop_settlements {
    bigint shop_id PK "the row EVERY writer of the shop LOCKS - after the order's row (00014)"
    bigint team_id
    double last_balance "the shop balance now - every row of the shop but the estimate (00014); not its position"
    timestamptz created_at
    timestamptz updated_at
  }

  order_settlement_shop_moves {
    bigint change_id PK "selling's order_shop_changes id - opaque, no FK - THE CLAIM (00012)"
    bigint order_id
    bigint team_id
    bigint from_shop_id "the shop the ACCOUNT was on"
    bigint to_shop_id "the shop it is on now - equal when nothing moved"
    bigint order_from_shop_id "the shop the ORDER left, as selling made the fix - 0 unknown (00013)"
    bigint order_to_shop_id "the shop the ORDER was filed under - 0 unknown (00013)"
    timestamptz created_at
  }

  order_settlement_cancels {
    bigint order_id PK "one per order - the FIRST cancel kept, a redelivery inserts nothing (00017)"
    bigint team_id "the cancel's team - only a placement of the same team reads it"
    bigint shop_id "the shop the cancel named"
    date occurred_on "the cancel's ACT day, Jakarta - its rows' day and the date in their keys"
    bigint actor_id "who cancelled - its rows name them"
    boolean is_override "the cancel's own flag"
    timestamptz created_at
  }

  order_settlements ||--|{ settlement_logs : projects
  shop_settlements ||--|{ settlement_logs : projects
  order_settlements |o--o| order_settlement_cancels : "a late placement closes it by"
```

### Two grains, and why there are two accounts

A row is addressed to an **order** or to a **shop** (`an-entry-names-an-order-or-a-shop`). Both carry
`shop_id` and `team_id`, so both fold into the same daily report — but only the order grain has an
account keyed by order.

| | order-addressed | shop-addressed |
| --- | --- | --- |
| `order_id` | set | **NULL** |
| the account | `order_settlements` | `shop_settlements` |
| what it is for | one order's payout | a platform **withdrawal**, a **system adjustment** — things that name no order |
| `initial_total` | yes | — a sale belongs to an order, and the handler refuses one without |
| on `OrderSettlementDetail` | yes | **never** — that panel is one order's log |

⚠ **BOTH ACCOUNTS EXIST TO BE LOCKED**, not merely read. Each is a read-modify-write on a running
balance, so without a row to take `FOR UPDATE` two concurrent posts read the same previous value and
the second erases the first. Proven absent for both grains in `post_entry_race_test.go`. Since `00014` **every** row
moves its shop's balance, so every post locks the shop's row — an order row AFTER its order's row, an order's shop move
both shops' rows in shop-id order: one lock order everywhere, so two writers never deadlock.

⛔ **`shop_settlements.last_balance` IS NOT THE SHOP'S POSITION.** Since `00014`
([the-log-keeps-an-order-balance-and-a-shop-balance](business/settlement/context_decision.md#the-log-keeps-an-order-balance-and-a-shop-balance))
it is the **shop balance** — Σ `change` over every row of the shop, order rows and shop entries alike, **leaving out the
estimate** (`initial_total`, `initial_total_cancel`): the flow of money in the shop. The report's
`shop_settlement_daily_reports.close_balance` (*Position to date*) folds the estimate too, so it is a different number.
Each row keeps both running figures: `order_balance` (the order's, NULL on a shop row) and `shop_balance` (the shop's).

`00014` renamed `balance` to `order_balance` (NULL on a shop row), added `shop_balance` and recomputed it for every
existing row (running per shop, by id), and set every shop's account to its last row's value — a shop with only order
rows got an account too.

### The sign convention, and the one place it flips

| | |
| --- | --- |
| `settlement_logs.change` | **positive is money toward us** — so `initial_total` is NEGATIVE (the platform owes us the sale) and `fund` is POSITIVE |
| `order_settlements.initial_total` | the sale as a **person** says it, **POSITIVE** |
| `order_settlements.deduction_total` | the order's create deductions as the **marketplace** states them — *Biaya Platform* −8.000 is −8.000 here, +8.000 on its row (`00016`) |
| where they meet | the projection, and nowhere else — no screen negates by hand |

Every state figure is recomputable from the log alone, which is what makes the ledger auditable:

```
order  last_balance    =  SUM(change) over the order's rows
order  initial_total   = −SUM(change) over { initial_total, initial_total_cancel }
order  deduction_total = −SUM(change) over { deduction }                                (00016)
shop   last_balance    =  SUM(change) over the shop's rows but the estimate
                          { initial_total, initial_total_cancel, deduction }

what reached the order = last_balance + initial_total + deduction_total
```

⚠ **What reached the order leaves the create deductions out** (`00016`,
[an-order-carries-its-marketplace-deductions](business/settlement/context_decision.md#an-order-carries-its-marketplace-deductions)):
a deduction is part of the estimate — it moves `last_balance` and never `initial_total` — so `last_balance + initial_total`
alone would count it as received (Dana cair 88.000 read as 100.000). `00016` added the column and filled it from the
log; the post keeps it, and the cancel's opposite rows bring it back to 0.

The second line is why a **cancel needs no special case**: its `change` is the exact opposite of the
sale's, so the running sum returns to zero on its own.

### Indexes, and what each is for

| index | answers |
| --- | --- |
| `settlement_logs_unique_idx` (unique_id) | ⚠ **the idempotency key, GLOBAL** (`00002`). All three writers retry; this is what makes a retried cancel absorb instead of crediting twice. Scoped to `(order_id, unique_id)` until `order_id` became nullable — Postgres treats NULL as distinct from NULL, so the scoped form would have admitted a shop-addressed key twice, silently |
| `settlement_logs_order_idx` (order_id, id) **WHERE order_id IS NOT NULL** | the panel's running balance, oldest first. ⚠ **Partial** (`00003`): with the column nullable, every shop-addressed row would otherwise sit in this index under one NULL group the panel never reads |
| `settlement_logs_team_occurred_idx` / `_shop_occurred_idx` | a period's movement for a team or a shop |
| `settlement_logs_shop_rows_idx` (team_id, posted_on DESC, id DESC) **WHERE order_id IS NULL** | Shop Entries (`ShopSettlementEntryList`, `00011`) — a team's SHOP rows, newest learned first; partial, since every order writes several rows of its own (1.7 ms vs 68 ms at 200 000 rows a team) |
| `settlement_logs_reverses_idx` (reverses_id) **WHERE reverses_id IS NOT NULL** | a row is reversed once (`00011`) — SettlementPost looks the reversal up under the account's lock, and Shop Entries marks each row of a page with the row that reversed it |
| `order_settlements_team_balance_idx` (team_id, last_balance) | the list screen, ranked by loss |
| `order_settlements_shop_idx` (shop_id, last_balance) | the same, narrowed to one shop |

### The reports — folded from the log, never written by the ledger (`00005`)

The daily tables are built by settlement's own webhook consuming `SettlementLogPosted`
([the-fold-owns-the-report-not-the-writer](business/settlement/context_decision.md#the-fold-owns-the-report-not-the-writer)).
**Every table below is DERIVED** — `AnalyticReplayCompute` can rebuild it — and nothing on the ledger's
write path reads or writes one.

```mermaid
erDiagram
  settlement_event_logs {
    text id PK "the EVENT id settlement-log:N — never the broker message id"
    bytea raw "the event as received"
    date day "the folded row's posted_on — what a replay deletes on"
    timestamptz created_at "when RECEIVED — what retention prunes on"
  }

  shop_settlement_daily_reports {
    bigserial id PK
    date day "UNIQUE with shop_id and team_id"
    bigint shop_id
    bigint team_id
    double initial_total "one column per settlement_type, the log's sign"
    double fund "and eleven more tracked movements"
    double withdrawal "one of the five of 00006 — counts in the position like every column"
    double deduction "the order create deductions (00015) — part of the estimate, in the position"
    double change "the day's net movement"
    double open_balance "STORED carry — the position before the day"
    double close_balance "the position after it"
    timestamptz last_updated
  }

  user_settlement_daily_reports {
    bigserial id PK
    date day "UNIQUE with user_id and team_id"
    bigint user_id "the ORDER creator; for a shop row its written user_id, else its actor. 0 = not recorded"
    bigint team_id
    double change "same tracked columns as the shop grain"
    double open_balance
    double close_balance
    timestamptz last_updated
  }

  shop_settlement_reports {
    bigserial id PK
    bigint shop_id "UNIQUE with team_id"
    bigint team_id
    double close_balance "the NEWEST daily close — derived, never incremented"
    timestamptz last_updated
  }

  user_settlement_reports {
    bigserial id PK
    bigint user_id "UNIQUE with team_id"
    bigint team_id
    double close_balance
    date last_day "00008 - the newest day the person has a daily row on. NULL only mid-replay"
    timestamptz last_updated
  }

  settlement_service_metadata {
    bigserial id PK
    text key "UNIQUE — process_event_lock"
    text value "lock is true or false, as JSON. Unparseable is an ERROR, never unlocked"
    timestamptz updated_at
  }

  settlement_event_logs ||--o{ shop_settlement_daily_reports : "claims the fold of"
  settlement_event_logs ||--o{ user_settlement_daily_reports : "claims the fold of"
  shop_settlement_daily_reports ||--|| shop_settlement_reports : "newest day is"
  user_settlement_daily_reports ||--|| user_settlement_reports : "newest day is"
```

| | |
| --- | --- |
| **the tracked columns** | `initial_total`, `initial_total_cancel`, `other`, `fund`, `external_ads_fee`, `affiliate_fee`, `marketplace_adjustment`, `system_adjustment`, and since `00006` `withdrawal`, `shipment_adjustment`, `logistic_reimbursement`, `platform_reimbursement`, `marketplace_program`, and since `00015` `deduction` (the order create deductions, part of the estimate — not a field of SettlementTypeMetric, so out of `received`) — the settlement_type TEXT is the column name — plus `change`. ⚠ **Widened WITH `SettlementPost`, never after**: the fold refuses a type it has no column for |
| **`withdrawal` is in the position** | summed into `change` and the carry like every column ([withdrawal-counts-in-the-position](business/settlement/context_decision.md#withdrawal-counts-in-the-position)) — so `close_balance` is the shortfall PLUS what was withdrawn, and the report calls it *Position to date* |
| **who a shop row counts for** | the user grain folds an order row for its creator, and a shop row for its `settlement_logs.user_id` when set — an imported shop row's primary CS, carried on the event — else for its actor ([settlement-asks-the-shop-for-its-primary-cs](business/settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs)) |
| **the carry** | `open(D) = Σ change before D`, `close(D) = Σ change up to D` ([the-carry-materialises-the-day-boundary-position](business/settlement/context_decision.md#the-carry-materialises-the-day-boundary-position)). Maintained by increment: a late event shifts every later day |
| **a quiet day has NO row** | a position read falls back to the last row at or before the date |
| **the dedup and the fold share ONE transaction** | a failure rolls the claim back with the compute, so the redelivery is really reprocessed |
| **no genesis row** | the fold opens a new scope at 0, true for a log with nothing older ([genesis-is-not-needed-when-the-log-starts-empty](business/settlement/context_decision.md#genesis-is-not-needed-when-the-log-starts-empty)) |
| **retention** | `settlement_event_logs` is pruned at **45 days** from receipt by `AnalyticMaintenanceRun` — longer than the broker's 31, or a redelivery would fold twice |

| index | answers |
| --- | --- |
| `*_daily_reports_scope_day_idx` (scope, team_id, day) UNIQUE | the fold's upsert target, its `prev` lookup and its later-day shift — equality on the scope, a range on day |
| `*_daily_reports_team_day_idx` (team_id, day) | a team's series and its ranking over a window |
| `*_daily_reports_day_idx` / `settlement_event_logs_day_idx` | the replay's delete — three tables, one predicate |
| `settlement_event_logs_created_idx` | the retention prune |
| `user_settlement_reports_team_last_day_idx` (team_id, last_day, user_id) | `SettlementPersonList`'s page, `ORDER BY last_day, user_id` either way (`00008` — replaced `user_settlement_reports_team_idx`) |

### Every date is a Jakarta day (`00009`)

- **Column comments only**, no DDL: `settlement_logs.posted_on` / `occurred_on`, `settlement_event_logs.day`, both daily
  tables' `day` and `user_settlement_reports.last_day` say they are Jakarta (WIB) days
  ([the-system-runs-on-jakarta-time](technical/architecture/context_decision.md#the-system-runs-on-jakarta-time): *"`DATE`
  columns are Jakarta dates by definition, and the column comment should say so"*). `posted_on`'s `DEFAULT CURRENT_DATE`
  is the Jakarta day because every session is: the DSN the server, `san` and the tests connect with carries
  `TimeZone=Asia/Jakarta`, which sets the session's zone. Rows written before are not rewritten — there is no real data
  yet.

### The person's last day (`00008`)

- **`user_settlement_reports.last_day`** — the newest report day the person has a daily row on, so the *Created by*
  picker reads one row per (user, team) instead of every day of the team
  ([the-person-list-reads-the-last-day-from-the-user-report](business/settlement/context_decision.md#the-person-list-reads-the-last-day-from-the-user-report)).
  The fold sets it from the same newest daily row it derives `close_balance` from and only RAISES it (`GREATEST`), so a
  late event on an older day leaves it. `AnalyticReplayCompute` recomputes it as `MAX(day)` of the rows its cut left
  (NULL when none are — the redelivery raises it again). The migration backfilled it from the daily table.

### The override stamp (`00007`)

- **`settlement_logs.is_override`** — a `SettlementPost` row whose actor was Root or the Administrator inside a team
  they hold no role in ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)),
  read from `san_auth.IsOverride`. The importer's posts reach `SettlementPost` through a Connect client that forwards
  the bearer, so settlement's own interceptor resolves their scope and they are stamped too. A row opened or cancelled
  from an order's EVENT has no caller, so it takes the event's **`actor_is_override`** beside the event's actor: the
  opening row the placement's (`OrderPlaced`), the `initial_total_cancel` row the cancel's own (`OrderCancelled`).
  Every row publishes its stamp on as `SettlementLogPosted.actor_is_override`, which the financial accounts' withdrawal
  listener reads. Rows from before the column, or opened from an event published before the field, read false.
- **`order_settlements` is not stamped.** Its `created_by_user_id` is the ORDER's creator copied from selling, not who
  acted here — that act's stamp is selling's `orders.is_override`.

### An order's account moves with its shop (`00012`)

- **`order_settlement_shop_moves`** — one row per `OrderShopChanged` settlement applied
  ([an-orders-shop-is-fixed-and-counted-on-the-day](business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day)).
  The key is the CLAIM: a redelivery inserts nothing and moves nothing, and a fix whose id is below one already applied
  for the order moves nothing either. Indexed `(order_id, change_id)` — the *later fix applied?* read under the account's
  lock.
- **`order_settlements.shop_id` is no longer frozen by the first post**: `MoveOrderShop` moves it to the order's new
  shop. `settlement_logs.shop_id` stays frozen per row — the move is a pair of rows per settlement type (out of the old
  shop, into the new), never an UPDATE of a row.
- **The order's own move on every claim (`00013`, #222)** — `order_from_shop_id` / `order_to_shop_id`, the event's
  `from_shop_id` / `to_shop_id` as selling made the fix, kept whatever the account did (a fix before the account
  existed, an older fix overtaken). The order event that OPENS the account opens it under the latest claim's
  `order_to_shop_id` (by `change_id`); an order event naming a shop the account is not on lands on it when that shop is
  any claim's `order_from_shop_id`. Both reads go by `(order_id, change_id)`. Existing claims were filled from the
  account's from / to; one written before its account existed holds 0 / 0 (unknown).

### An order's cancel is kept (`00017`, #549)

- **`order_settlement_cancels`** — one row per order settlement was told *Order Cancelled* for
  ([ordering-is-each-services-job](technical/event_architecture/context_decision.md#ordering-is-each-services-job)):
  the placement and the cancel ride two topics with no ordering key, so the cancel can arrive first and find no live
  sale. Written by EVERY cancel, its own committed statement, BEFORE the cancel reads the live sale and the deductions;
  every placement reads it (by the primary key, with the placement's team) AFTER posting its own rows and, when there is
  one, posts the cancel's rows itself — `initial_total_cancel` and the deductions' opposites, on the cancel's day, by
  the cancel's actor and flag, under the cancel's keys. A cancel first therefore ends exactly as a cancel in order:
  the same rows, and the second to run finds the first's keys and writes nothing. ON CONFLICT DO NOTHING keeps the first
  cancel of an order. No money lives here — it is never read by a report or a screen.

### Two things the schema deliberately does NOT hold

- **A non-null `order_id`.** It WAS `NOT NULL` until
  [an-entry-names-an-order-or-a-shop](business/settlement/context_decision.md#an-entry-names-an-order-or-a-shop)
  made it nullable (`00003`), which is what gives a platform **withdrawal** or a `system_adjustment` a
  shop-addressed home.
- **The shop's primary CS as a table.** An imported shop row's `user_id` is ASKED of the shop
  (`ShopAccessCheck`) before the write and kept on the row — settlement stores the answer, never the shop.
  The `00006` migration also rewrote any `source_type` `exporter` to `importer`
  ([the-source-is-named-importer](business/settlement/settlement_importer_decision.md#the-source-is-named-importer)).
- **No `order_ref`, names or `goods_cost`.** Settlement keys on our internal order id and never sees the
  marketplace's reference; the names and the cost live in `selling_service`, and a service does not
  read another's tables. The screens supply all four from where they already are.

---

## settlement_importer_service

`backend/services/settlement_importer_service/db_migrations/`

A platform statement, uploaded as a file and posted to the settlement ledger line by line
([settlement_importer.md](business/settlement/settlement_importer.md)). **It owns no ledger** — the rows it
posts are `settlement_logs` rows, written by `SettlementPost` under the uploader's token. These two tables
say what an upload DID: the import screen pages over the first, one file's page over the second.

```mermaid
erDiagram
  uploaded_files ||--o{ uploaded_file_lines : "one per line read, ON DELETE CASCADE"
  uploaded_files {
    bigserial id PK
    bigint team_id "the scope — opaque, no FK"
    bigint shop_id "the shop picked — opaque selling_service id"
    text platform "shopee or tiktok — the shop's marketplace picks it"
    text kind "file or extension — an extension sync stores no document - 00006"
    text document_id "document_service's stored bytes — opaque, no FK. Empty for an extension sync"
    text content_sha256 "the stored file's name. NOT unique — the same file twice is two rows"
    date period_from "the statement's own range, NULL until read"
    date period_to
    text status "running, done or failed — INTERRUPTED is worked out when read, never stored"
    text failure "why a failed file failed — its ERROR line"
    int rows_total "the stream's count"
    int rows_posted
    int rows_existing "already in the ledger — the row key's own dedupe"
    int rows_held
    int rows_skipped
    int rows_posted_to_shop "of rows_posted, whose ref found no order or several live ones"
    bigint created_by_user_id "the uploader — the actor on every row it posts"
    boolean is_override "Root or the Administrator, outside the team - 00002"
    bigint primary_user_id "the shop's primary CS when the file was checked"
    timestamptz created_at
    timestamptz updated_at "moves after every line — a running row that stops moving reads interrupted"
    timestamptz finished_at
  }
  uploaded_file_lines {
    bigserial id PK
    bigint uploaded_file_id FK "uploaded_files"
    int line_no "the order read — the stream's step"
    text sheet "Rincian Transaksi, Order details, Withdrawal records - or Saldo Saya / Transaksi for a synced Shopee / TikTok row"
    text unique_id "the ledger key — platform, sheet and the reader's hash, or shopee:wallet:<transaction_id> / tiktok:statement:<statement_detail_id>"
    text order_ref "as the file wrote it"
    text platform_type
    text description
    text settlement_type "settlement's text — empty when unmapped"
    double change "the reader's figure as a double (00004), never rounded - a real fraction is held, stored 0"
    date occurred_on
    timestamptz occurred_at "the moment itself - the two sources' date line compares it - 00006, older lines carry 23:59:59 WIB of their day"
    bigint order_id "0 means the shop"
    text outcome "posted, existing, held or skipped"
    text reason "no_order, unmapped_type, fractional_amount, refused, repeats_order_details, failed_withdrawal, several_orders, before_file_line, other_shop, synced_by_extension"
    text detail "a refusal's message, a fraction as written, a withdrawal's status"
    bigint settlement_log_id "the ledger row it posted or found — 0 when held or skipped"
    text found_order_ids "several_orders - the live orders the ref found, comma-joined ascending, else empty - 00003"
    timestamptz created_at
  }
```

| | |
| --- | --- |
| **nothing unique but the ids** | duplicates are caught row by row, by the ledger's key — never file by file ([the-row-key-is-the-only-dedupe](business/settlement/settlement_importer_decision.md#the-row-key-is-the-only-dedupe)). The same file twice is a second row whose lines read `existing` |
| **INTERRUPTED is derived** | a `running` row whose `updated_at` is over two minutes old — the server stopped mid-file ([an-import-finishes-whether-anyone-watches](business/settlement/settlement_importer_decision.md#an-import-finishes-whether-anyone-watches)). The list filters it in SQL on the same line; nothing sweeps it |
| **every line is kept** | not only the ones worth a look — the file page's three views (held · skipped · posted to the shop) are filters over all of them |
| **no FK across services** | `team_id`, `shop_id`, `order_id`, `document_id`, `settlement_log_id` are other services' ids, kept as given |
| **`found_order_ids` is a record, not a key** (`00003`) | a ref on two or more live orders posts to the shop and names them ([two-live-orders-on-a-ref-post-to-the-shop](business/settlement/settlement_importer_decision.md#two-live-orders-on-a-ref-post-to-the-shop)). TEXT, comma-joined ascending, `''` otherwise — selling's ids, never joined or filtered on; the file page filters by `reason` |
| **no override stamp yet** | the import RPCs are server STREAMS, whose ctx carries no scope or role, so [an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service) has nothing to read here. The rows it posts are stamped by `SettlementPost` (`settlement_logs.is_override`) |
| **an extension sync is kept like an upload** (`00006`) | each `ShopeeWalletSync` call is an `uploaded_files` row of `kind = 'extension'` — no stored document, so `document_id` and `content_sha256` are `''` (the empty value the file page already reads as "no original"); its lines carry `sheet = 'Saldo Saya'` and the key `shopee:wallet:<transaction_id>` ([the-extension-syncs-shopee-wallet-transactions](business/settlement/settlement_importer_decision.md#the-extension-syncs-shopee-wallet-transactions)). `kind` is CHECKed to `file` / `extension`, default `file`. A `TiktokStatementSync` call is the same, `platform = 'tiktok'`, its lines on `sheet = 'Transaksi'` under `tiktok:statement:<statement_detail_id>` — an order's commission beside it under the key plus `:affiliate_fee` ([the-extension-syncs-tiktok-statement-transactions](business/settlement/settlement_importer_decision.md#the-extension-syncs-tiktok-statement-transactions), no column changed) |
| **the two sources' date line** (`00006`) | `occurred_at` is a line's moment. The shop's FILE line = the newest `occurred_at` of its Shopee `file` lines that posted or were already there — a synced transaction at or before it is refused; the SYNC line = the earliest of its `extension` lines that posted or were already there — a Shopee file row at or after it is skipped (`synced_by_extension`). A line written before `00006` was backfilled to 23:59:59 WIB of its `occurred_on`, the latest it can have been, so a file line is never drawn earlier than the truth. **TikTok's line is drawn the same way BY JAKARTA DAY** (its file gives a date only — `occurred_at` is midnight in the file's stated UTC+7): the file line reads only the `Order details` lines, a synced row on or before its day is refused, and a TikTok file's `Order details` rows on or after the sync line's day are skipped — its `Withdrawal records` never |

| index | answers |
| --- | --- |
| `uploaded_files.is_override` (`00002`) | the upload was Root's or the Administrator's, in a team they hold no role in ([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)) — read off the stream's `san_auth.StreamScope` |
| `uploaded_files_team_created_idx` (team_id, created_at DESC, id DESC) | the import screen — a team's uploads, newest first |
| `uploaded_files_team_shop_created_idx` (team_id, shop_id, created_at DESC, id DESC) | the same, one shop's |
| `uploaded_file_lines_file_outcome_idx` (uploaded_file_id, outcome, line_no) | one file's page — its lines by outcome, in the file's order |
| `uploaded_file_lines_settlement_log_idx` (settlement_log_id, id) **WHERE settlement_log_id <> 0** | the statement a ledger row came from (`00005`) — `StatementLinesBySettlementLogIds`, asked in-process by settlement's Shop Entries, one page of ids at a time |
| `uploaded_file_lines_file_at_idx` (uploaded_file_id, occurred_at) **WHERE outcome IN ('posted', 'existing') AND occurred_at IS NOT NULL** (`00006`) | the date line's two reads — one probe per upload of the shop (a LATERAL `ORDER BY occurred_at LIMIT 1`); measured 31–36 → 5.6–9.1 ms (file line) and 11.0 → 6.0 ms (sync line), no cost on a line's insert ([audit](../audits/services/settlement_importer_service/performances/ShopeeWalletSync.md)) |
| `uploaded_file_lines_wallet_key_idx` (unique_id) **WHERE sheet = 'Saldo Saya'** (`00006`) | `ShopeeWalletSyncState`'s "synced already" — the rows on screen by key, among synced lines only; 61.5 → 1.1–2.4 ms for 200 keys |
| `uploaded_file_lines_tiktok_statement_key_idx` (unique_id) **WHERE sheet = 'Transaksi'** (`00008`) | `TiktokStatementSyncState`'s "synced already" — the TikTok rows on screen by key, among the TikTok sync's lines only; the key read 45.5 → 0.6 ms for 200 keys (Parallel Seq Scan → index scan), the whole state call 71.9 → 7.2 ms at 2,006 sync calls; every writer of the table (both imports, both syncs) within noise — a TikTok sync line's insert 651 → 679 µs |
| `uploaded_file_lines_shop_ref_idx` (uploaded_file_id) INCLUDE (order_ref, settlement_log_id) **WHERE outcome = 'posted' AND reason IN ('no_order', 'several_orders')** (`00007`) | Entri Toko's search over a line's order ref ([shop-entries-search-the-reference](technical/frontend/settlement_report_decision.md#shop-entries-search-the-reference)) — `SettlementLogIdsByOrderRef`, only the lines that posted their row to the shop for their ref (~9%); 640–700 → 52–71 ms for a ref at a year of a big team's lines; the import and the sync (lines are written once, never updated) within noise |

---

## financial_account_service

`backend/services/financial_account_service/db_migrations/`

The money a team actually HOLDS — its bank accounts, ShopeePay wallet and cash box
([context_decision.md](business/financial_account/context_decision.md)). `financial_accounts` is the ledger's
STATE and `financial_account_logs` its LOG: a balance moves only with a log row, in the same transaction
([the-accounts-are-one-ledger](business/financial_account/context_decision.md#the-accounts-are-one-ledger)).
Money is `double precision` since `00003` (`NUMERIC(20,2)` before —
[numeric-money-moves-to-double-too](business/order/context_decision.md#numeric-money-moves-to-double-too)), stored exact
as it posts ([the-backend-never-rounds-money](business/order/context_decision.md#the-backend-never-rounds-money)), so a balance equals the sum of its logs within the tolerance; the wire is `double`
([rupiah-is-floating-point](business/order/context_decision.md#rupiah-is-floating-point)).

```mermaid
erDiagram
  financial_accounts ||--o{ financial_account_logs : "every move of its balance"
  financial_accounts ||--o{ shop_accounts : "the shops that withdraw into it"
  financial_accounts ||--o{ financial_account_daily_reports : "one row per day it moved"
  financial_accounts {
    bigserial id PK
    bigint team_id "the scope — opaque, no FK"
    text type "wallet, bank_account, cash or unknown"
    text provider "cash, bca, bni, jago, shopeepay, other_bank, other_wallet or unknown"
    text status "active or archived — archived only at zero"
    text account_number "a bank number or a wallet phone — empty for cash and unknown"
    text name "unique in the team, case-blind"
    text holder_name "atas nama"
    text description
    double balance "moves ONLY with a log row — may go below zero"
    timestamptz reconciled_at "last checked against the bank — NULL is never"
    timestamptz created_at
    timestamptz updated_at
  }
  financial_account_logs {
    bigserial id PK
    bigint team_id
    bigint account_id FK "financial_accounts — the scope of balance_after"
    text change_type "expense, ads_expense, adjustment, withdrawal, restock, opening_balance, transfer, team_payment, capital, money_in (00004)"
    double change "signed — positive is money INTO the account"
    double balance_after "the previous row's plus this change, in ENTRY order"
    text description "the cause in words — no source id"
    bigint actor_id "who — 0 for a listener with no person behind it"
    boolean is_override "the actor was Root or the Administrator, not a member (00002). A listener's row takes the event's actor_is_override"
    timestamptz occurred_at "when the money MOVED — the analytics day, in Jakarta"
    bigint group_id "both legs of one transfer — 0 for a single-leg row"
    bigint counter_account_id "a transfer's other account — 0 otherwise"
    bigint expense_id "the expense_records id the expense listener posted it from, no FK — 0 otherwise (00004)"
    text settlement_source "a withdrawal's settlement source in settlement's words — manual, importer, extension; empty otherwise and before 00006 (no CHECK: a later app is one enum value)"
    timestamptz created_at "when it was recorded"
  }
  shop_accounts {
    bigserial id PK
    bigint team_id
    bigint shop_id "UNIQUE — a shop names one account; opaque selling_service id"
    bigint account_id FK "financial_accounts"
    timestamptz updated_at
    timestamptz created_at
  }
  financial_account_daily_reports {
    bigserial id PK
    date day "the Jakarta day of the rows' occurred_at"
    bigint account_id "UNIQUE with day"
    bigint team_id
    double expense "one signed sum per change type"
    double ads_expense
    double adjustment
    double withdrawal
    double restock
    double opening_balance
    double transfer
    double team_payment
    double capital
    double money_in "money in typed on Biaya (00004)"
    double change "the day's net — close minus open"
    double open_balance "the account's balance as the day opened — SHIFTED by a late row"
    double close_balance
    timestamptz last_updated
  }
  financial_account_event_logs {
    text event_id PK "the listener's claim — a redelivered event posts once"
    bigint occurred_at_unix
    timestamptz received_at
  }
```

### One write path

Every row goes through the ledger's `post`, on an account its caller has locked `FOR UPDATE`: the log row,
the balance and the day's report row in one transaction — the report row is upserted and every LATER day of
the account shifted, so a row dated last week moves every day since and the report is never behind the
balance ([the-daily-row-is-written-with-the-log-row](business/financial_account/context_decision.md#the-daily-row-is-written-with-the-log-row)).
A transfer locks both accounts in id order. The lock order is `audits/services/financial_account_service/concurrency/lock-order.md`.

**`is_override`** (`00002`) rides into `post` beside `actor_id`: a hand row (opening balance, capital, reconcile,
transfer — both legs — and identify's move) whose actor was Root or the Administrator inside a team they hold no role in
([an-override-is-stamped-in-every-service](business/user/context_decision.md#an-override-is-stamped-in-every-service)),
read from `san_auth.IsOverride`. A listener's row has no caller, so it takes its event's **`actor_is_override`**, beside
the event's `actor_id`: a `withdrawal` the settlement row's stamp (`SettlementLogPosted`), both `team_payment` legs the
confirmer's (`LiabilityPaymentAccepted`, from `liability_payments.confirmed_is_override`). Rows from before the column,
or from an event published before the field, read false.

**`other_bank` / `other_wallet`** (`00005`) — *Bank lain* and *Dompet lain*, a bank or a wallet outside the list ([bank-and-wallet-offer-other](business/financial_account/context_decision.md#bank-and-wallet-offer-other)): `financial_accounts_provider_known` widened to take them. Each goes with its own type only (`other_bank` with `bank_account`, `other_wallet` with `wallet`) — the server's `checkIdentity` refuses any other pair, as it refuses half of the `unknown` pair; the table checks the vocabulary, not the pairs. The number stays unique per provider, so every bank outside the list shares `other_bank`.

**`operational_accounts` is gone** (`00007`, backlog #248) — the table `00001` made for the accounts a team marked as paying for its operations. Every form naming the account that paid offers every active account of the team ([any-active-account-pays](business/financial_account/context_decision.md#any-active-account-pays)), so nothing marks one; the table was dropped with its rows (dev data only). The migration's Down recreates it empty, so `00001`'s own Down still finds it.

| index | answers |
| --- | --- |
| `financial_accounts_provider_number_unique` (provider, account_number) WHERE account_number <> '' | one real account, one row, across ALL teams — a cash box and an unknown account exempt ([a-real-account-is-recorded-once](business/financial_account/context_decision.md#a-real-account-is-recorded-once)) |
| `financial_accounts_team_name_unique` (team_id, lower(name)) | a picker never shows two of the same |
| `financial_accounts_team_status_idx` (team_id, status) | the accounts page and every picker |
| `financial_account_logs_account_id_idx` (account_id, id) | one account's statement newest first — and the previous row a post reads |
| `shop_accounts_shop_unique` (shop_id) | a shop names one account ([a-shop-has-one-account](business/financial_account/context_decision.md#a-shop-has-one-account)) — also what makes two first withdrawals of a new shop make ONE unknown account |
| `financial_account_daily_reports_account_day_unique` (account_id, day) | the upsert's conflict target, the previous-day lookup and the later-day shift |
| `financial_account_daily_reports_team_day_idx` (team_id, day) | a team's series and its rankings |

`shop_accounts.shop_id` is an opaque `selling_service` id — `FinancialAccountShopSet` asks the shop's service
whether it is the team's before linking it, and the withdrawal listener trusts settlement's event.

---

## supplier_service

`backend/services/supplier_service/db_migrations/` — the suppliers a selling team buys from, and the online stores
each sells through (docs/business/supplier/context_decision.md, the-supplier-gets-its-own-service).

```mermaid
erDiagram
    suppliers ||--o{ supplier_channels : "supplier_id"
    suppliers ||--o{ supplier_channel_products : "supplier_id, no FK"
    supplier_channels |o--o{ supplier_channel_products : "channel_id, NULL = no store, no FK"
    supplier_sale_orders ||--o{ supplier_sale_order_parts : "order_id, no FK - written together"

    suppliers {
        bigserial   id          PK "moved rows keep their inventory_service id"
        bigint      team_id     "the SELLING team that keeps it, opaque, no FK"
        text        name        "required"
        text        contact
        text        address     "city and province folded in by the move"
        text        description
        boolean     archived    "00007 - its OWN archive flag, out of every live list and picker"
        timestamptz deleted_at  "NULL = live, soft delete"
        timestamptz created_at
        timestamptz updated_at
    }

    supplier_channels {
        bigserial   id           PK
        bigint      supplier_id  FK "-> suppliers(id), no ON DELETE: rows are never removed"
        text        channel_type "shared marketplace code via san_marketplace, other = custom"
        text        name         "required, the store's name"
        text        uri          "optional link to the store"
        text        description
        boolean     archived     "00007 - the store's OWN flag, never its supplier's"
        timestamptz deleted_at   "NULL = live, soft delete"
        timestamptz created_at
        timestamptz updated_at
    }

    supplier_channel_products {
        bigserial   id                 PK
        bigint      team_id            "the RESTOCKING team - the product owner, opaque"
        bigint      supplier_id        "the LINE supplier, no FK"
        bigint      channel_id         "the line store, NULL = the supplier with no store, no FK"
        bigint      product_id         "the restocking team product, opaque"
        timestamptz first_restocked_at "the EARLIEST accept naming it - LEAST"
        timestamptz last_restocked_at  "the LATEST accept naming it - GREATEST, never lowered"
        bigint      last_restock_id    "that latest accept restock, opaque"
        timestamptz created_at
        timestamptz updated_at
    }

    supplier_product_daily_reports {
        bigserial   id                        PK
        date        day                       "the accept, Jakarta day"
        bigint      supplier_id               "the LINE supplier, no FK, a deleted one kept"
        bigint      product_id                "the RESTOCKING team product, opaque"
        bigint      team_id                   "the RESTOCKING team, not the supplier owner"
        bigint      warehouse_id              "received at, 00006 - 0 = folded before it was recorded"
        bigint      restock_count             "units accepted as good stock"
        double      restock_valuation         "at the line price, exact as the fold values it - a double since 00003"
        bigint      shipping_lost_count       "short in an accepted parcel"
        double      shipping_lost_valuation
        bigint      shipping_broken_count     "arrived broken"
        double      shipping_broken_valuation
        timestamptz last_updated
    }

    supplier_sale_daily_reports {
        bigserial   id           PK
        date        day          "the order or the cancel, Jakarta day"
        bigint      supplier_id  "the batch supplier, no FK"
        bigint      product_id   "the batch product, opaque"
        bigint      team_id      "the batch team - the RESTOCKING team"
        bigint      warehouse_id "taken from, the take's - 00006"
        bigint      sales_count  "units sold, SIGNED - a cancel subtracts on its day"
        double      sales_value  "their share of the platform total, exact"
        timestamptz last_updated
    }

    supplier_sale_orders {
        bigint      order_id      PK "selling's order, opaque - the sales fold claim"
        date        placed_day    "NULL until OrderPlaced is folded"
        date        cancelled_day "NULL while the order stands"
        timestamptz created_at
        timestamptz updated_at
    }

    supplier_sale_order_parts {
        bigint      order_id    PK "with the three ids below"
        bigint      supplier_id PK
        bigint      product_id  PK
        bigint      team_id     PK
        bigint      warehouse_id PK "taken from - the cancel subtracts there"
        bigint      units       "what the placement added"
        double      value       "taken back exactly by the cancel"
    }

    supplier_event_logs {
        text        id          PK "the EVENT id, restock-accepted:N, the fold dedup"
        bytea       raw         "the event as received, protojson"
        date        day         "the figures day, cut by the replay on the same predicate"
        timestamptz created_at  "received, pruned after 45 days"
    }

    supplier_service_metadata {
        bigserial   id          PK
        text        key         "unique, process_event_lock, figures_live_since, figures_backfilled"
        text        value       "each key defines its encoding"
        timestamptz updated_at
    }
```

- **Reads cross teams, writes do not** (another-team-sees-everything-of-a-supplier). Any team reads any live
  supplier and its stores — Discover Supplier is a list across every team; only the team in `team_id` writes. So
  a write's `WHERE` carries `team_id = ?` and a read's does not.
- **Delete is soft, on both** (a-deleted-supplier-is-kept-for-its-figures, a-store-delete-is-soft-too) — a past
  restock names its supplier and store, and the daily figures still read them. Every read states
  `deleted_at IS NULL` itself (not GORM's hidden scope), because `SupplierByIds` deliberately reads deleted
  rows. Deleting a supplier does **not** mark its stores: they hide with it.
- **Archive is a flag of each row** — `archived`, 00007 (a-supplier-and-its-store-can-be-archived). An archived supplier
  or store is out of the live lists, Discover and every picker; `SupplierList` / `SupplierChannelList` read it only when
  asked for the archive (`SUPPLIER_STATUS_ARCHIVED` / `SUPPLIER_CHANNEL_STATUS_ARCHIVED`), and every read of a supplier's
  live stores is `deleted_at IS NULL AND NOT archived`. Its page, the by-ids reads, the writes and the figures read it as
  any other row. Archiving a supplier does **not** mark its stores: each keeps its own flag, so unarchiving brings back
  exactly the stores that were live. Written as literals in SQL, never bound. No index of its own — a partial one was
  probed and the planner never chose it ([SupplierList.md, finding 6](../audits/services/supplier_service/performances/SupplierList.md#6-the-archive--the-status-filter-and-the-live-store-test-)).
- `channel_type` is the shared `warehouse.marketplace.v1.Marketplace` code **as text**, mapped by
  `pkgs/san_marketplace` — the same encoding `selling_service.shops.marketplace` uses; no `CHECK` IN-list (#80).
- Ids: the move (`san supplier move`, retired once inventory `00046` dropped the legacy tables) inserted the legacy rows
  **with their ids**, then set both sequences past the largest id, so a supplier created afterwards never takes one a
  restock already holds.

| index | serves |
| --- | --- |
| `suppliers_team_live_idx` (team_id, id DESC) WHERE deleted_at IS NULL | My Supplier — a team's live suppliers, newest first |
| `supplier_channels_supplier_live_idx` (supplier_id, id DESC) WHERE deleted_at IS NULL | a supplier's live stores — the Channels tab, Discover's badges and its store-name search |

### The figures — `00002_supplier_figures`

A supplier's figures are a FOLD of inventory_service's *Restock Accepted* event (the-report-is-processed-like-settlement,
the-figures-screens-are-accepted) — every table here is DERIVED and rebuilt by `AnalyticReplayCompute`; nothing on a
write path reads them.

- **The key is the owner's** — unique (`day`, `supplier_id`, `product_id`, `team_id`, `warehouse_id`), the fold's upsert
  target (the-report-is-keyed-by-team-not-by-store); the warehouse since 00006, below. All six figures are movements, so the upsert ADDS and no later day
  changes — there is no balance to carry, unlike settlement's.
- **`supplier_id` is each LINE's own** since 2026-11-14 — restock lines record their supplier and store (inventory
  00023/00024) and the event carries both per line, so the fold credits a line's own supplier and a restock mixing
  suppliers credits each (the-supplier-comes-from-the-restock-until-lines-name-a-store, its switch); a line naming no
  supplier credits none. No FK, because a deleted supplier's figures stay.
- **The dedup row is the event's id**, never the broker's message id — a republish, a replay and the backfill all
  collide on `restock-accepted:<id>`. It is pruned 45 days after receipt (`AnalyticMaintenanceRun`).
- **`supplier_service_metadata`** holds three keys: `process_event_lock` (`{"lock":true|false}`, seeded false — the
  replay's switch, and a value that does not parse is an error, never "unlocked"); `figures_live_since` (the earliest
  accept the WEBHOOK has folded, a fixed-width UTC instant — the backfill's cutoff, never pruned); `figures_backfilled`
  (the one-shot backfill has run).

| index | serves |
| --- | --- |
| `supplier_product_daily_reports_key_idx` UNIQUE (day, supplier_id, product_id, team_id, warehouse_id) | the fold's upsert · the replay's delete · every window scan — the ranking |
| `supplier_product_daily_reports_supplier_day_idx` (supplier_id, day) | one supplier over a window — the Statistics tab's series and by-product table; under a warehouse chip, a filter on its rows |
| `supplier_event_logs_day_idx` (day) · `_created_idx` (created_at) | the replay's delete · the prune |

### Penjualan — `00004_supplier_sales`

What a supplier's goods SOLD for (penjualan-is-the-selling-value-on-the-order-day), folded from selling's `OrderPlaced`
and `OrderCancelled` by the sales fold — DERIVED, like the restock figures, and in tables of its own because
`AnalyticReplayCompute` deletes and re-seeks only the restock subscription.

- **`supplier_sale_daily_reports`** is keyed as the restock rows are (`day`, `supplier_id`, `product_id`, `team_id`,
  `warehouse_id`) and read with them as one UNION ALL by `metrics/suppliers`. SIGNED: the order's day adds, the cancel's day subtracts.
- **`supplier_sale_orders`** is the claim — one row per order, locked FOR UPDATE by both events, so either may arrive
  first; **`supplier_sale_order_parts`** keeps what the placement added, so the cancel takes back exactly that.
- The supplier, product and team are the BATCH's that the order's take drew (inventory's ledger, read in-process at the
  fold); no FK across services.

| index | serves |
| --- | --- |
| `supplier_sale_daily_reports_key_idx` UNIQUE (day, supplier_id, product_id, team_id, warehouse_id) | the sales fold's upsert · every window scan |
| `supplier_sale_daily_reports_supplier_day_idx` (supplier_id, day) | one supplier over a window — the Statistics tab |
| `supplier_sale_orders_pkey` (order_id) · `supplier_sale_order_parts_pkey` (order_id, supplier_id, product_id, team_id, warehouse_id) | the claim · the cancel's read of its parts |

### The warehouse — `00006_supplier_reports_carry_the_warehouse`

Both reports and the sale parts carry the WAREHOUSE (the-supplier-reports-carry-the-warehouse), last in every key, so a
supplier page's Gudang terkait chip narrows its Statistik (a-supplier-page-is-scoped-by-its-warehouses) and no chip is
the sum over every warehouse — the figures as they read before.

- **Restock rows: the warehouse the restock was received at** — `RestockAccepted.warehouse_id`; a received-count
  correction files under its own `warehouse_id` (the receiving warehouse). **Sale rows and parts: the warehouse the take
  drew from** — inventory's take (one warehouse per order, read in-process with the batches), else `OrderPlaced`'s
  `warehouse_id`; the cancel subtracts from its parts' warehouse. Values stay at the line price, Penjualan included.
- **Added at 0, never truncated**: the claims a refold reads are pruned after 45 days and the parts need inventory's
  take, so the migration cannot rebuild them — it adds the column with DEFAULT 0, drops the default (every write must
  name a warehouse) and leaves the history to `san supplier backfill-warehouses`, which re-folds every day still holding
  a 0 row from its claims, re-files each sale part from its take, and prints every supplier's totals BEFORE == AFTER.
  A row it cannot place stays at 0 — counted with no chip, under no warehouse's chip.
- **The supplier-day index serves the chip**: one supplier's rows over a window, the warehouse a filter on them — no
  index of its own (perf at volume in `rpc.md`, `metrics/suppliers`).

### The links — `00005_supplier_channel_products`

A supplier's products (products-hang-off-a-channel): one row per product per store it was bought from, and per supplier
with NO store for a line naming the supplier alone (a-line-with-no-store-links-under-the-supplier) — what the Produk tab
lists. Restock lines record their store since inventory 00024 and their supplier since 00023, and `RestockAccepted`
carries both per line.

- **Written only by the accepted restock** (restock-accepted-links-the-product-to-its-channel): the `RestockAccepted`
  fold upserts every line naming a supplier — broken and short lines included (every-accepted-line-links-its-own-product)
  — in the SAME transaction as the figures, behind the same claim, so a redelivery writes nothing; the day re-fold links
  the lost accepts it claims; `san supplier backfill-links` rebuilds the past (repeatable). No RPC writes or removes one.
- **It remembers its accepts** (a-link-remembers-its-last-restock): `first_restocked_at` takes the LEAST and
  `last_restocked_at` (with `last_restock_id`) the GREATEST of every accept naming it, so a late or repeated event never
  lowers it and a backfill after the live fold still dates it right; an upsert that moves no date leaves the row untouched.
- **`team_id` and `supplier_id` are immutable facts of the link** (a product never changes team, a store never changes
  supplier) — the Tim filter and the supplier's page need no other service.
- **No foreign key**, on purpose: the fold must never refuse an accept's figures over a reference check, and suppliers
  and stores are never removed (soft delete) — a link of a deleted store or supplier stays, hidden with it.

| index | serves |
| --- | --- |
| `supplier_channel_products_key` UNIQUE (supplier_id, channel_id, product_id, team_id) NULLS NOT DISTINCT | the fold's upsert (a store-less link conflicts like any other) · the Produk tab's store filter |
| `supplier_channel_products_newest_idx` (supplier_id, last_restocked_at DESC, id DESC) | the Produk tab's page — one supplier's links, newest restock first |

---

## warehouse_service

`backend/services/warehouse_service/db_migrations/`

```mermaid
erDiagram
    warehouse_infos {
        bigserial   id              PK
        bigint      warehouse_id    "UNIQUE, the warehouse team - opaque, no FK"
        jsonb       operating_hours "weekly open-close grid"
        jsonb       receiving_hours "weekly order-receiving grid"
        text        location        "physical address, free text"
        timestamptz created_at
        timestamptz updated_at
    }

    warehouse_closures {
        bigserial   id           PK
        bigint      warehouse_id "the warehouse team - opaque, no FK"
        date        first_day    "Asia/Jakarta, inclusive"
        date        last_day     "inclusive, CHECK first_day <= last_day"
        text        reason       "named by the warning - CHECK not empty"
        timestamptz created_at
    }

    warehouse_fees {
        bigserial        id           PK
        bigint           warehouse_id "the warehouse team - UNIQUE, opaque, no FK"
        double_precision fee_percent  "2.5 = 2.5 percent, 0 to 100"
        double_precision min_fee      "the floor, default 0 = no floor"
        double_precision max_fee      "the cap - NULL = no cap, never 0"
        timestamptz      created_at
        timestamptz      updated_at
    }
```

- **`warehouse_infos`** (`00002`) — the warehouse PROFILE, moved whole from team_service ([the-warehouse-profile-lives-in-warehouse-service](business/teams/warehouse/context_decision.md#the-warehouse-profile-lives-in-warehouse-service)): both weekly grids
  as JSONB (validated by the handler) and the location. One row per warehouse; none (or a receiving grid open on no day) means its hours are not set, which is not closed (a-warehouse-with-no-hours-is-not-closed).
- **`warehouse_closures`** (`00002`) — one-off closures, whole days in Asia/Jakarta with a reason ([a-warehouse-records-its-holidays](business/teams/warehouse/context_decision.md#a-warehouse-records-its-holidays)). Indexed on
  `(warehouse_id, last_day)` — the profile and the receiving status read the ones still to come. They refuse nothing:
  `WarehouseReceivingStatus` only says a warehouse is closed, why and from when ([a-closed-day-warns-and-never-refuses](business/teams/warehouse/context_decision.md#a-closed-day-warns-and-never-refuses)).
- **`warehouse_fees`** (`00001`) — what a warehouse charges per order
  ([warehouse-prices-balance-records](business/teams/warehouse/context_decision.md#warehouse-prices-balance-records)): the
  owner's §Property 3 plus the decided floor. **One row per warehouse**, the same rate for every seller
  ([one-rate-per-warehouse](business/teams/warehouse/context_decision.md#one-rate-per-warehouse)):
  `fee = clamp(goods_cost × fee_percent / 100, min_fee, max_fee)`
  ([the-fee-has-a-floor-and-a-cap](business/teams/warehouse/context_decision.md#the-fee-has-a-floor-and-a-cap)).
  - **`max_fee` NULL is no cap, and 0 is refused** by `CHECK (max_fee > 0)`
    ([an-empty-cap-means-no-cap](business/teams/warehouse/context_decision.md#an-empty-cap-means-no-cap)).
    `CHECK (max_fee IS NULL OR min_fee <= max_fee)`: equal is a flat fee.
  - **No row = the warehouse never set its fee**, and takes no orders
    ([a-warehouse-with-no-rate-takes-no-orders](business/teams/warehouse/context_decision.md#a-warehouse-with-no-rate-takes-no-orders));
    `0%` is a rate, a missing row is not.
  - **`UNIQUE (warehouse_id)`** makes `WarehouseFeeSet` one `INSERT … ON CONFLICT DO UPDATE`, so two managers saving at once
    leave one row.
  - **Money is `DOUBLE PRECISION`** ([rupiah-is-floating-point](business/order/context_decision.md#rupiah-is-floating-point)).
  - **All five steps are built** ([the-flat-rate-is-dropped-last](business/teams/warehouse/context_decision.md#the-flat-rate-is-dropped-last)):
    an order freezes this table's fee and the ledger posts what the order froze; step 5 dropped
    `liability_terms.handling_fee` (liability `00011`). This table is the only fee rate there is.

## app_service

`backend/services/app_service/db_migrations/`

```mermaid
erDiagram
    apps ||--o{ app_versions : "its versions - ON DELETE CASCADE"
    apps |o--o| app_versions : "latest_version_id - its newest, ON DELETE SET NULL"

    apps {
        bigserial   id                PK
        text        name              "trimmed, 1 to 80 - UNIQUE lower(name)"
        text        description       "what it does, up to 300 (00002 - was 1000)"
        text        kind              "download or connector - 00003, set once, never changed"
        text        key               "a connector's fixed key - mcp - empty for an uploaded app, UNIQUE when set"
        boolean     show_root         "shown to the root team type"
        boolean     show_selling      "shown to selling teams"
        boolean     show_warehouse    "shown to warehouses - CHECK at least one tick"
        bigint      latest_version_id "FK app_versions - the newest, NULL = none yet"
        timestamptz latest_version_at "the newest version's created_at"
        integer     version_count     "its versions, kept under the app row lock"
        text        icon_document_id  "document_service's public app_icon - UNIQUE when set, opaque, no FK, NULL = none"
        text        icon_url          "the icon's public URL, copied when set - empty = none, CHECK paired with the id"
        text        usage             "Cara pakai, Markdown, up to 5000 - read only by AppGet"
        bigint      created_by_id     "Root - user_service, opaque, no FK"
        timestamptz created_at
        timestamptz updated_at
    }

    app_versions {
        bigserial   id            PK
        bigint      app_id        FK "ON DELETE CASCADE"
        text        version       "trimmed, 1 to 40 - UNIQUE (app_id, lower(version))"
        text        note          "what changed, up to 1000"
        text        document_id   "document_service's app_file - UNIQUE, opaque, no FK"
        text        filename      "copied from the file"
        bigint      size_bytes    "copied from the file"
        text        mime_type     "copied from the file"
        bigint      created_by_id "the uploader - user_service, opaque, no FK"
        timestamptz created_at    "the upload time - the history's order"
    }
```

- **`apps`** (`00001`) — an app Root publishes
  ([root-publishes-apps-and-the-teams-download-them](business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them)):
  its name (required, trimmed, unique whatever the case — `apps_name_key` on `lower(name)`), description and the team
  types it is shown to as **three booleans**, `CHECK (show_root OR show_selling OR show_warehouse)`. The proto maps them
  to `repeated TeamType show_to`.
  - **The newest version is kept on the row** — `latest_version_id` / `latest_version_at` and `version_count`, recomputed
    from `app_versions` in every version write's transaction while it holds the app row (`FOR UPDATE`). The list reads
    a row and its newest version in ONE query, and a team never sees an app whose `latest_version_id` is NULL — only
    Root in the root team does — unless it is a built-in connector (`00003`, below).
  - **Three partial indexes, one per team type's view** — `apps_root_list`, `apps_selling_list`, `apps_warehouse_list`
    on `(latest_version_at DESC, id DESC) WHERE show_<type> AND latest_version_id IS NOT NULL`. Measured at 300 apps ×
    20 versions: a team's page reads its index (0.05 ms) instead of a scan of every version and a sort (0.69 ms); the
    version write's cost of them stays in the noise (`app_perf_test.go`). 🔄 `00003` rebuilds all three, same names, with
    the built-in connector inside and first: `((kind = 'connector') DESC, latest_version_at DESC, id DESC) WHERE
    show_<type> AND (latest_version_id IS NOT NULL OR kind = 'connector')` — the predicate is the reads' own SQL fragment
    word for word, so a team's list still reads its index.
  - **Two kinds of app** (`00003`,
    [the-mcp-is-a-built-in-app](business/apps/context_decision.md#the-mcp-is-a-built-in-app)): `kind` is `download` —
    Root's uploaded app, every app before `00003` and every app `AppCreate` makes — or `connector`, a BUILT-IN app a
    migration makes, with no file and no versions, shown to its ticked team types although it has none and never
    deleted (the handlers refuse it). `key` is a connector's fixed name the screens find it by — `mcp` — and `''` for an
    uploaded app: `apps_key_kind` holds `(kind = 'connector') = (key <> '')`, `apps_key_valid` a plain lowercase word,
    `apps_key_key` one app per key (UNIQUE, partial on `key <> ''`), `apps_connector_bare` a connector with no newest
    version and a count of 0 (so even a version row inserted by hand can never become its newest — the recompute would
    fail). **`00003` inserts the MCP app** — key `mcp`, *Agen AI (MCP)*, all three ticks, its Cara pakai in Indonesian,
    `created_by_id` 0 (made by the migration) — so every database has it from its first start; a database where an
    uploaded app already holds that name stops the migration with a message to rename it.
  - **The icon and Cara pakai** (`00002`,
    [apps-get-a-detail-page-an-icon-and-a-markdown-guide](business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide)):
    `icon_document_id` names document_service's PUBLIC `app_icon` (opaque, no FK) and `icon_url` keeps its public URL,
    copied when Root sets it (as a profile keeps `avatar_url`), so the list reads the icon off its own row — no join, no
    call per row. `apps_icon_pair` holds both or neither; `apps_icon_document_key` (UNIQUE, partial on `icon_document_id
    IS NOT NULL`) is one icon, one app, so replacing or deleting one app's icon never takes another's. `usage` — the
    Cara pakai guide, Markdown, `apps_usage_len` ≤ 5000 — is read only by `AppGet`; the list's query names every column
    but it. `apps_description_len` is ≤ 300 (was ≤ 1000; not in production, no data step).
- **`app_versions`** (`00001`) — one uploaded version, **never edited** (a fix is a new upload). Its file is
  document_service's private `app_file` of the root team, named by `document_id` (opaque — no FK across services);
  filename, size and type are copied from it at create.
  - `UNIQUE (app_id, lower(version))` — one version text per app, whatever the case.
  - `UNIQUE (document_id)` — one file, one version: deleting a version can never take another version's file.
  - `app_versions_history (app_id, created_at DESC, id DESC)` — the history, newest first, and the newest a version
    write recomputes.
- **Hard delete**, as documents are: a deleted version or app is gone, its file deleted from storage FIRST
  ([app_service rpc.md](services/app_service/rpc.md)). `apps_latest_fk` is `ON DELETE SET NULL` so deleting the newest
  version (or the app, whose versions go by CASCADE) never trips the FK; the handler then recomputes the newest from what
  is left. No events, no `is_override` — the writes are unscoped and Root's alone.

## notification_service

`backend/services/notification_service/db_migrations/`

```mermaid
erDiagram
    notification_heads ||--o{ notifications : "numbers each team's items - seq, under its row lock"
    notifications ||--o{ notification_reads : "who read it - ON DELETE CASCADE"
    notification_heads ||--o{ notification_read_marks : "a person's mark-all reads the committed head"
    notification_push_settings |o--o{ notification_devices : "a person's switch - no row is ON"

    notification_heads {
        bigint      team_id  PK "the RECEIVING team - team_service, opaque, no FK"
        bigint      last_seq    "the last number handed out in the team"
    }

    notifications {
        bigserial   id              PK
        bigint      team_id            "the RECEIVING team - opaque, no FK - CHECK not the actor"
        bigint      seq                "the team's running number - UNIQUE (team_id, seq)"
        smallint    kind               "NotificationKind - CHECK above 0, no list"
        text        event_id           "the domain event's envelope id - UNIQUE (event_id, team_id)"
        bigint      record_id          "the restock, transfer, parcel, order or payment"
        bigint      actor_team_id      "the acting team - opaque, no FK"
        text        actor_team_name    "its name when written - frozen"
        bigint      other_team_id      "a transfer's other warehouse, 0 otherwise"
        text        other_team_name    "its name when written, empty otherwise"
        timestamptz occurred_at        "when the act happened - the order, member-since and the 3-month sweep"
        timestamptz created_at
    }

    notification_reads {
        bigint      notification_id PK "FK notifications ON DELETE CASCADE"
        bigint      user_id         PK "the person - user_service, opaque, no FK"
        timestamptz read_at
    }

    notification_read_marks {
        bigint      team_id          PK "opaque, no FK"
        bigint      user_id          PK "opaque, no FK"
        bigint      read_through_seq    "every item numbered up to it reads as read - only moves forward"
        timestamptz updated_at
    }

    notification_devices {
        bigserial   id           PK
        bigint      user_id         "the person holding the token - user_service, opaque, no FK"
        text        token           "the FCM registration token - UNIQUE, one row per token"
        smallint    platform        "NotificationDevicePlatform - CHECK above 0"
        timestamptz created_at
        timestamptz last_used_at    "the app's last register of it - the 3-month sweep counts from it, in no index"
    }

    notification_push_settings {
        bigint      user_id    PK "the person - opaque, no FK"
        boolean     push_on       "the Notifikasi push switch"
        timestamptz updated_at
    }
```

- **`notifications`** (`00001`) — one item of a RECEIVING team's feed
  ([the-bell-is-a-teams-notification-feed](business/notification/context_decision.md#the-bell-is-a-teams-notification-feed)):
  another team's act that concerns it, written once from one domain event by the service's in-process `Notify`. What it
  shows is frozen at write time — its kind, the record's id, the acting team's id and name, a transfer's other warehouse
  — and **no money**. `notifications_not_the_actor` (`team_id <> actor_team_id`): an act never notifies its own team.
  - `notifications_event_team_key` UNIQUE `(event_id, team_id)` — one event notifies each receiving team once (a
    transfer's A and B are two rows); a redelivery or a replay writes nothing (`ON CONFLICT … DO NOTHING`).
  - `notifications_team_seq_key` UNIQUE `(team_id, seq)` — one number per team, and the unread count's range (`seq`
    past the person's mark).
  - `notifications_team_list (team_id, occurred_at DESC, id DESC)` — the feed's page, newest first.
  - `notifications_occurred_idx (occurred_at, id)` — the daily sweep's oldest-first pick across every team.
- **`notification_heads`** (`00001`) — one row per team ever notified, its last running number. `Notify` takes it
  `FOR UPDATE` before it numbers its rows, so one team's numbers are handed out in COMMIT order — what lets
  `NotificationMarkAllRead` store the committed head as a watermark without ever covering an item whose write had not
  committed (a plain `max(id)` could: a sequence hands id 10 to a write that commits after id 11's). See
  [notification_service rpc.md](services/notification_service/rpc.md#tandai-semua-dibaca--the-committed-head-no-lock).
- **`notification_reads`** (`00001`) — one person read one item (the tap). Read is per PERSON. Deleted with its
  notification (`ON DELETE CASCADE`), so the sweep's one `DELETE` takes them. `notification_reads_user_idx (user_id,
  notification_id)` — a person's own reads in one index scan for the list's `read` and the unread count. Measured at
  110,000 notifications / 170,000 read rows (`notification_perf_test.go`): the list's page 11.1 → 3.4 ms, the worst
  unread count 11.6 → 4.0 ms, a marked member's count 9.1 → 0.7 ms (each a scan of every team's reads before); its
  writers stay in the noise — the tap 0.5 / 0.3 ms, the sweep's 100-row batch 2.9 / 2.9 ms.
- **`notification_read_marks`** (`00001`) — a person's last *Tandai semua dibaca* in one team: every item numbered up to
  `read_through_seq` reads as read for them. Written `GREATEST(old, new)` — it never moves back.
- **Read for a person** = they marked it, OR their mark covers its number, OR it happened before their membership of
  the team began (`user_team_roles.created_at`, user_service's — read in-process by the composition root, never joined
  here). A person who is not a member (Root acting inside the team, the admin team's monitor) reads every item as read.
- **Kept 3 months**
  ([notifications-and-device-tokens-are-cleaned-up-after-three-months](business/notification/context_decision.md#notifications-and-device-tokens-are-cleaned-up-after-three-months)):
  the server's daily sweep deletes every notification that happened more than 3 months ago, read or unread. The heads
  and the marks stay — a team's numbers only grow.
- **`notification_devices`** (`00002`) — one FCM registration token a person's pushes go to
  ([the-notifications-are-pushed-through-fcm](business/notification/context_decision.md#the-notifications-are-pushed-through-fcm)),
  its own row with its platform and **last-used** time
  ([notifications-and-device-tokens-are-cleaned-up-after-three-months](business/notification/context_decision.md#notifications-and-device-tokens-are-cleaned-up-after-three-months)).
  - `notification_devices_token_key` UNIQUE `(token)` — a token belongs to ONE person: `NotificationDeviceRegister`'s
    `ON CONFLICT (token) DO UPDATE` refreshes it, or moves it to whoever registers it next.
  - `notification_devices_user_idx (user_id)` — a team's members' devices for one push, a person's 20-device cap,
    sign-out. `last_used_at` is in no index, so the register on every open changes no indexed column (a HOT update when
    the page has room). Measured at 75,000 devices
    (`push_perf_test.go`): a 200-member team's devices 3.2 ms (a bitmap scan of this index), a register 1.8 ms.
  - Removed at sign-out, at once when FCM reports the token dead, and by the daily sweep once unused for 3 months.
- **`notification_push_settings`** (`00002`) — a person's *Notifikasi push* switch. NO ROW = ON (the default); a row is
  written the first time they set it. A push skips every device of a person whose row says off.
