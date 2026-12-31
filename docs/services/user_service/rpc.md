# user_service — complex RPC flows

Only RPCs with a non-trivial flow or a cross-service dependency are here (HARD RULE 3). The plain
CRUD (`UpdateUser`, `UserList`, `SearchUser`, …) is single-table and needs no diagram. There is no
`DeleteUser`: a user is never deleted (docs/business/user/context_decision.md — `a-user-is-never-deleted`).

## TeamUserUpdate, CreateUser, SuspendUser — a grant is CHECKED, and fails CLOSED

Giving, changing or taking a role, and suspending an account, pass the decided rules in
[`member_rules.go`](../../../backend/services/user_service/user_v1/member_rules.go): never Root, the
Administrator only by Root, otherwise only below the caller's own role, and a role only of its team's type
(docs/business/user/context_decision.md — `change-role-only-below-your-own`,
`an-owner-never-makes-another-owner`, `no-admin-makes-another-admin`, `root-is-granted-only-through-san`,
`root-grants-the-administrator`, `only-root-and-the-administrator-suspend`, `every-role-has-a-code-name`).

```mermaid
sequenceDiagram
    participant C as Caller
    participant U as user_service
    participant T as team_service
    C->>U: TeamUserUpdate(team, person, role)
    U->>U: the caller's reach — Root, the Administrator, or their role in the team (cached)
    U->>T: TeamByIds(team) — its TYPE (cached a minute)
    alt type unknown, or team_service down
        U-->>C: failed_precondition — a grant is never made on an unchecked type
    else type known
        U->>U: BEGIN, lock the person's users row FOR UPDATE, reading is_suspended with it
        U->>U: read their current role in the team
        U->>U: check — current and next both below the caller, next of the team's type
        U->>U: a NEW member — refused if suspended
        U->>U: upsert or delete the membership
        U->>U: write the membership log row, unless nothing changed — COMMIT
        U->>U: evict the person's cached roles
        U-->>C: ok
    end
```

- **The opposite of `TeamAccessList` below.** A name may degrade to blank. A grant that cannot check the
  team's type is **refused** — a selling team must not end up holding an admin-team role.
- **The team type is fetched BEFORE the transaction**, so no lock is held across the network call.
- **The lock is on the person, not the membership.** Every membership write and every suspend for one
  person queues on their `users` row, so a role read under it cannot be overtaken — proved in
  [the lock-order matrix](../../../audits/services/user_service/concurrency/lock-order.md).
- **`TeamCreate` calls this** with the creator's token to grant the **named** Owner — the creator is not
  made a member ([the-create-team-form-names-the-first-owner](../../business/user/context_decision.md#the-create-team-form-names-the-first-owner)).
  Root and the Administrator may still add **themselves** to a team they are not in (the form may name
  them), while nobody changes a membership they already hold.
- **A suspended person is never added** ([a-suspended-user-is-never-picked](../../business/user/context_decision.md#a-suspended-user-is-never-picked)):
  `failed_precondition`, read under the lock `SuspendUser` also takes. A suspended **member** keeps their
  membership and may still be changed or removed.
- **The membership log is written in the same transaction**
  ([every-role-change-is-logged](../../business/user/context_decision.md#every-role-change-is-logged)), so a
  membership never changes without its row, and a refused or rolled-back change leaves none. `CreateUser` logs its
  membership the same way.
- `CreateUser` checks the new person's role the same way (a new person holds none), and `SuspendUser`
  locks the same row and judges the target by its **root-team role**, never its id.

## TeamUserUpdate's removal — announced to the shops

[removing-a-member-drops-their-shop-access](../../business/user/context_decision.md#removing-a-member-drops-their-shop-access): a person removed from a team loses that team's shop
access. user_service does not own the grants, so it announces the removal and selling_service drops them.

```mermaid
sequenceDiagram
    participant C as the Owner, an Admin, Root
    participant U as user_service
    participant P as Pub/Sub, member-removed
    participant S as selling_service
    C->>U: TeamUserUpdate remove(user)
    U->>U: BEGIN, lock the person's users row, check the rank, delete the membership, log the row, COMMIT
    U->>P: MemberRemoved(team, user, actor) — id team-member-log:<id>, dated by the row
    U-->>C: ok — a failed publish is logged, never undoes the removal
    P->>S: push /event/selling-member-removed/push
    S->>S: delete their grants on the team's shops made before the removal — the primary flag goes with them
```

- **After the commit.** No lock is held across the publish, and a broker that is down does not keep a person in a team.
  A lost publish leaves their grants; the log line names the team and the person.
- **Only grants older than the removal.** Delivery is at least once, in any order: a late one must not take a grant made
  after the person was added back.

## UserErase — blank the account, then delete its photos

[erase-keeps-the-row](../../business/user/context_decision.md#erase-keeps-the-row): a former user's personal data is
blanked and the row stays. Since [erase-deletes-the-photo-file](../../business/user/context_decision.md#erase-deletes-the-photo-file)
it reaches document_service too — **after** its own transaction commits.

```mermaid
sequenceDiagram
    participant C as Root or the Administrator
    participant U as user_service
    participant D as document_service
    C->>U: UserErase(user_id)
    U->>U: BEGIN, lock the person's users row, reading their root-team role, suspension and erased_at
    alt already erased
        U->>U: nothing to blank — COMMIT
    else suspended, and the caller may suspend them
        U->>U: blank name, email, phone, photo link, password - username erased + id - erased_at now - COMMIT
    end
    U->>D: ProfilePictureErase(user_id), with the caller's bearer
    alt deleted
        D-->>U: how many
        U-->>C: ok
    else failed
        D--xU: error
        U-->>C: the account is erased, the photos are not - erase it again to retry
    end
```

- **The network call is outside the transaction**, so no lock is held across it. A failure therefore cannot undo the
  erase — it is reported, and erasing again skips straight to the photos.
- [an-erased-account-is-final](../../business/user/context_decision.md#an-erased-account-is-final): once `erased_at`
  is set, `SuspendUser` refuses to unsuspend, both password writers and `applyUserUpdates` refuse in their UPDATE's
  own WHERE, and `TeamUserUpdate` refuses to add the person.

## TeamAccessList — a cross-service read that DEGRADES, never fails

`TeamAccessList` returns the teams the caller belongs to, each with a display name and type. The
memberships live in user_service (`user_team_roles`); the **name and type live in team_service**.
So it must reach across the service boundary — and if team_service is down, it degrades rather than
failing the whole call.

```mermaid
sequenceDiagram
    participant C as Caller
    participant U as user_service
    participant T as team_service
    C->>U: TeamAccessList()
    U->>U: SELECT team_id, role FROM user_team_roles WHERE user_id = me
    U->>T: TeamByIds(team_ids)
    alt team_service healthy
        T-->>U: {id: Team{name, type}}
        U-->>C: items with name + type filled
    else team_service down / errors
        T--xU: error
        Note over U: DEGRADE — keep team_id + role,<br/>leave name/type blank. Do NOT cache<br/>the degraded value.
        U-->>C: items with ids + roles, blank names
    end
```

**Why:** authorization never depends on this call — roles come straight from `user_team_roles`, and
the interceptor resolves them without ever reading team names. So a team_service outage must not
lock users out; it should only blank the display label. The frontend falls back to `Team #<id>`
when the name is empty. The degraded result is **never cached**, or a brief outage would poison the
cache with blank names past the outage.

`UserTeams` is the **same flow pointed at another user**: instead of the token holder, it takes a
`user_id` and returns that user (as a `PublicUser`) plus their memberships. It is **root/admin only**
(unscoped roles-policy) — it backs the admin user-detail view, where an admin inspects which teams a
given user has joined. It reuses `teamResolver` and degrades to blank names identically; an unknown
`user_id` is `NotFound`.

## The forgot-password flow (RequestPasswordResetOtp → ResetPasswordWithOtp)

Two RPCs that together reset a password via a one-time code, using an external OTP provider
(`san_verification`, Twilio in prod / mock in dev).

```mermaid
sequenceDiagram
    participant C as Client
    participant U as user_service
    participant O as OTP provider
    C->>U: RequestPasswordResetOtp(username)
    U->>U: look up user by LOWER(username)
    opt user exists AND has a phone
        U->>O: Send(code, phone)
    end
    U-->>C: success ALWAYS (no account enumeration)
    C->>U: ResetPasswordWithOtp(username, code, new_password)
    U->>O: Verify(code, phone)
    alt code valid
        U->>U: writePassword(user) — bcrypt, bump last_password_reset
        U-->>C: ok (no token issued)
    else unknown user OR bad code
        U-->>C: Unauthenticated — the SAME error for both
    end
```

**Why:** `RequestPasswordResetOtp` always returns success and is a no-op for an unknown user or one
with no phone, so it can't be used to enumerate accounts. `ResetPasswordWithOtp` returns the *same*
`Unauthenticated` error for "no such user" and "wrong code", for the same reason. It issues no token
— the user logs in fresh.

Code: `backend/services/user_service/user_v1/{team_access_list,user_teams,request_password_reset_otp,reset_password_with_otp}.go`.

## Connecting an AI agent — OAuth, then its own credential

An agent (ChatGPT, Claude) connects to the MCP by URL ([our-server-hosts-the-mcp](../../business/mcp/context_decision.md#our-server-hosts-the-mcp)). Its OAuth is ours: the endpoints
are plain HTTP in `user_service/agent_oauth`, the rules in `agent_credentials`, the person's half is `AgentService`.

```mermaid
sequenceDiagram
  participant A as the agent
  participant O as agent_oauth - /oauth, /.well-known
  participant P as the app - /connect-agent
  participant S as AgentService
  participant DB as agent_* tables
  A->>O: POST /mcp with no bearer — 401 names the resource metadata
  A->>O: GET the metadata, POST /oauth/register
  O->>DB: a public client — its exact redirects
  A->>O: the browser opens /oauth/authorize — PKCE S256
  O->>P: 302 — an unknown client or redirect gets a page, never a redirect
  P->>S: AgentClientDetail — who asks, and is the redirect its own
  P->>S: AgentConnect — the person names it and picks the team
  S->>S: may this person connect this team — owner and admin, CS and staff once allowed, every team for root alone
  S->>DB: a one-time code, 5 minutes
  S-->>P: the agent's redirect with the code and its state
  A->>O: POST /oauth/token — the code and the PKCE verifier
  O->>DB: spend the code and mint the credential, one transaction
  O-->>A: its own bearer, wha_…, 90 days
```

| | |
| --- | --- |
| the bearer | `wha_` + 32 random bytes; only its SHA-256 is kept. A JWT never starts with it, so the interceptor knows which check to run |
| read-only | the access interceptor refuses any RPC not declared `idempotency_level = NO_SIDE_EFFECTS` for an agent's bearer — before the handler ([an-agent-only-reads-for-now](../../business/mcp/context_decision.md#an-agent-only-reads-for-now)) |
| one team | a credential's calls must scope its team; root's every-team credential reads while its person still holds the bypass ([a-roots-agent-reads-every-team](../../business/mcp/context_decision.md#a-roots-agent-reads-every-team)) |
| a code | spent once, by the statement that reads it; a wrong verifier spends it too |
| revoke | `AgentConnectionRevoke` (mine) or `AgentConnectionTeamRevoke` (the owner's) stamp `revoked_at`; the next call is a 401 — no cache in between |
| no refresh | 90 days, then the person connects again |

## ProfileDetail, UserList's grant filter, SearchUser's monitor guard (built 2026-11-04)

Three narrow rules, each a single read, written down because each closes a bug.

| RPC | rule | why |
| --- | --- | --- |
| `ProfileDetail` (new, `allow_only_authenticated`, a marked read) | the caller's OWN `User` row — email and phone included. No `user_id` | the profile form loaded only `UserByIDs`' `PublicUser` (no email, no phone), started both blank and saved them blank, wiping the phone a password reset goes to. It now loads this, and sends only the fields that changed — `UpdateProfile` reads an absent field as "leave alone" |
| `UserList` `filter.exclude_suspended` | leaves out `is_suspended` and `erased_at IS NOT NULL` accounts, in the count too | asked by the shop-grant picker only ([a-suspended-user-is-never-picked](../../business/user/context_decision.md#a-suspended-user-is-never-picked)); the member list and "who" filters keep them, badged ([a-filter-keeps-former-and-suspended-people](../../business/user/context_decision.md#a-filter-keeps-former-and-suspended-people)) |
| `SearchUser` | a MONITOR (`san_auth.IsMonitor`) passes only when its admin-team role is in the request's own `request_policy` roles — the admin team's Owner yes, its Admin no | the interceptor's step 8b lets a monitor through any marked read without reading that read's roles; the admin team's Admin could probe any account's existence and phone ending ([only-member-managers-open-the-search](../../business/user/context_decision.md#only-member-managers-open-the-search)). Other monitored reads are unchanged |

```mermaid
flowchart LR
  M["a monitor calls SearchUser in a team it is not in"] --> P{"its admin-team role is in SearchUserRequest's policy?"}
  P -->|"ADMIN_OWNER - yes"| OK["searched, as an Owner - exact match only"]
  P -->|"ADMIN_ADMINISTRATOR - no"| R["PermissionDenied"]
```

## Step 8c — the admin team's supplier writes (built 2026-12-31)

[the-admin-team-manages-every-teams-suppliers](../../business/supplier/context_decision.md#the-admin-team-manages-every-teams-suppliers)
(#569). The admin team monitors every team read-only (step 8b); step 8c is its ONE write outside itself, declared in the
proto like every other rule: `RequestPolicy.admin_team_manages_selling`, set on the six supplier writes alone (a test
walks the whole contract for it; `ValidateDescriptors` refuses it on an unscoped message).

| the request | step 8c |
| --- | --- |
| the policy sets `admin_team_manages_selling`, the caller holds role 11 or 12, no role in the scoped team, a scope other than the root team, a person's token | asks `TeamKinds.Selling` last — SELLING: passed, ctx marked `san_auth.IsAdminTeamWrite` |
| a warehouse, an admin-type team, the root team (named, or by leaving `team_id` unset) | refused (step 10) |
| a team they ARE in | their own role governs — never shadowed |
| an AI agent's credential | refused at step 3a — an agent only reads |
| any other write (no flag) | refused, as before |

`san_auth.IsOverride` answers **false** for the mark: an override is Root's bypass, and the owner picked no mark for the
admin team's changes. A server stream carries the mark in its `StreamScope`, as it carries the monitor mark.
