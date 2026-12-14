# Acceptances

write with `Given-When-Then` format

An acceptance file is the owner's checklist for one small feature. It has a few rows, one for each thing a person does. It is
**not** the test suite: the existing unit, story and e2e tests stay, as the agent's regression tests.

```
docs/acceptances/<big>/<small>.md   the same coordinates as docs/business/ and docs/technical/
docs/acceptances/<big>/context.md   the big feature's index: its small features and their statuses
docs/acceptances/progress.md        every given + when by the day it was discussed, with its status counts
```

Start from one big feature. Its other small features can stay an empty template until they are discussed.

## How a file grows

```mermaid
flowchart TD
  pick["pick ONE given + when"] --> list["the agent lists every candidate then, each with a recommendation"]
  list --> decide["the owner and the agent decide which thens go in"]
  decide --> level["each then's test_type: the cheapest level that proves it"]
  level --> write["write the rows, every status untested"]
  write --> next{"every given + when of the big feature written?"}
  next -->|no| pick
  write --> test["test one then, by hand or by the agent"]
  test --> set["the agent sets that status, on the owner's instruction"]
```

```mermaid
stateDiagram-v2
  [*] --> untested: row written
  untested --> ok: every role passes
  untested --> error: one role fails
  untested --> unimplemented: the system does not do it yet
  unimplemented --> ok: built, then tested
  error --> ok: retested on instruction
  ok --> error: retested on instruction
```

| rule | |
| --- | --- |
| [one-row-per-then](#one-row-per-then) | an HTML table `id`, `given`, `when`, `then`, `status`: a given has one when, a when has many thens, each then its own row, id, given and when spanning them |
| [the-seed-comes-before-the-givens](#the-seed-comes-before-the-givens) | a `## seed` before the first table: every item in `<code>`, named by number (`team: Selling 1`, `account: Account 1`), an account at Rp 0 |
| [e2e-tests-one-role](#e2e-tests-one-role) | a `test_type` beside the id — in every table, the roles heading the given, the id numbering tests and each test with its own given — `e2e`, `frontend`, `integration` or `unittest`, set by the owner: e2e tests one role of the given as the example, frontend the roles its screen differs for, integration and unittest every role it names |
| [the-cheapest-test-proves-a-then](#the-cheapest-test-proves-a-then) | each then at the cheapest level that proves it, picked before the scenario is written — `unittest`, then `integration`, then `frontend` for how a screen draws, and `e2e` only for what needs the whole wire, as one sample role; the tester flags an `e2e` row a cheaper level proves |
| [given-is-who-wants-what-in-which-case](#given-is-who-wants-what-in-which-case) | one actor that CAN, what they want, and the case — every fact its thens rest on: `selling:all` wants to restock<br>(2 products · 1 warehouse · operational account · no shipping cost) |
| [when-is-one-action](#when-is-one-action) | the action alone, in lowercase: `create restock`, `accept restock` |
| [every-candidate-is-listed](#every-candidate-is-listed) | the agent lists every candidate then, including the ones it would leave out |
| [a-then-is-one-visible-effect](#a-then-is-one-visible-effect) | one effect a person can see, with no measure in the wording |
| [status-is-per-then](#status-is-per-then) | `✅ ok` / `❌ error` / `🚧 unimplemented` / `⬜ untested`, changed only on the owner's instruction |
| [acceptances-are-markdown](#acceptances-are-markdown) | no Gherkin runner and no test file of its own: the agent's checks live in the feature's regression spec |
| [only-the-discussion-changes-a-row](#only-the-discussion-changes-a-row) | nothing outside this loop edits a row |
| [progress-is-by-day](#progress-is-by-day) | `progress.md` lists each action under its day, with the status counts of all its givens' thens |

## one-row-per-then

The columns are `id`, `given`, `when`, `then`, `status`. A given has one when, and a when has many thens. Each then is its
own row, so each status sits beside its own then, and the id, the given and the when **span** their thens.

The **id numbers the givens** 1, 2, 3 … down the file, across its sections, so a given can be named in a discussion
("given 37") without quoting it. An empty template carries the column too.

**The table is HTML**, because a markdown table cannot span a cell: `rowspan` on the given's and the when's `<td>`, one
`<tr>` per line so a then stays one line of the file.

```html
<table>
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:all</code> wants to restock<br>(1 product · 1 warehouse · operational account · no shipping cost)</td><td rowspan="2" valign="top">create restock</td><td>restock created with 1 product</td><td>⬜ untested</td></tr>
<tr><td>ongoing stock of 1 product increases</td><td>⬜ untested</td></tr>
<tr><td>2</td><td><code>e2e</code></td><td><code>selling:all</code> wants to edit a restock<br>(status: ongoing · 1 product · change shipping cost · 1 warehouse · operational account)</td><td>edit restock</td><td>restock shows new shipping cost</td><td>⬜ untested</td></tr>
</table>
```

🔄 *(2026-11-30, owner)* In a table with a `test_type`, **the id numbers the tests**, not the givens, and the test type
sits beside it: [e2e-tests-one-role](#e2e-tests-one-role).

- ⚠ **`rowspan` is the number of its thens.** A then added or removed changes it, or every row below shifts a column.
  A given with one then has no `rowspan`. A spanning cell is `valign="top"`, so the given reads beside its first then.
- Inside the table markdown is not read: a backtick is `<code>`, a link is `<a href="…">`.

## the-seed-comes-before-the-givens

🆕 *(2026-11-30, owner)* A **`## seed`** before the first table lists what every given starts from, in a team of its own.

- **Each item is `<code>`, with no description**: `team: Selling 1` · `role:owner` · `shop: Shop 1`,
  `account: Account 1` · `bank BCA` · `Rp 0`.
- **Named by number, never a made-up name** — `Shop 1`, not Melati, which reads like a fact of the case. A team is
  named by its type: `Selling 1`, `Warehouse 1`.
- **A seed account opens at Rp 0.** Its balance is the case's, so a total a then names is set by the given, not the seed.
- **The case adds only what differs**, naming the seed's items in `<code>`: `(<code>Account 1</code> −Rp 50.000)`.

First laid in [financial_account/account.md](financial_account/account.md#seed).

## e2e-tests-one-role

🆕 *(2026-11-30, owner)* A **`test_type`** column beside the id says which kind of test checks a when: `e2e`,
`frontend`, `integration` or `unittest`. The owner sets it; the agent never fills it in.

🔄 *(2026-11-30, owner: *"standarize all acceptance table to have test field, and use term test_type not test"*)*
**Every table has `test_type`**, named so — never `test`. The tables written before it got `<code>e2e</code>` on every
given, the kind of test that checks them today, their roles left heading the given as they were; the owner re-types a
given (or splits it into an `e2e` and a `unittest` test) where he wants.

- **The id numbers the TESTS**, 1, 2, 3 … down the file. A test is one type + one when, with its thens.
- **Each test has its own given**, written out again even when another test shares it — the given is split by type.
  Its id, test_type, given and when span its thens.

| test type | roles it tests |
| --- | --- |
| `e2e` | **one** role the given names, as the example |
| `frontend` | the role(s) the screen differs for — one when it draws the same for every role |
| `integration` · `unittest` | every role the given names |

- **The roles head the given**, on one line, then a `<br>` and what is wanted and the case — and since the given is per
  test, they are the roles THAT test runs as: `<code>selling:owner</code><br>wants to …` for an e2e, every role for a
  unittest.
- **A filter has no `e2e`** — it is checked on the RPC that filters, as `unittest`. In the case it reads
  `filter <name>: <code>value</code>`: `filter search: <code>Account 1</code>`, `filter type: <code>digital wallet</code>`,
  a switch `filter operational only: <code>on</code>`.
- **A form field in the case reads `<field>: <code>value</code>`**, its value highlighted: `type: <code>bank</code>`,
  `opening: <code>Rp 500.000</code>`. A then that reads the fields back writes them the same way.
- **Both are `<code>`**: `<code>e2e</code>`, `<code>selling:owner</code>`. Several roles share the line, a space between
  them — never ` · `.
- **The when says what is done, then what it is done to**, with no `frontend:` or `call:` prefix. On the screen: a menu
  by its English path (`open menu <code>Accounts ▸ Accounts</code>`), and an action taken there on a line of its own,
  by the button that starts it (`open menu <code>Accounts ▸ Accounts</code><br>action: <code>New Account</code>`). On the API: `call API` and the service and method
  as the proto names them (`call API <code>FinancialAccountService/FinancialAccountOverview</code>`).

```html
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2">1</td><td rowspan="2"><code>e2e</code></td><td rowspan="2"><code>selling:owner</code><br>wants to know where the money is<ul><li><code>Account 1</code> Rp 1.000.000</li><li>…</li></ul></td><td rowspan="2">open menu <code>Accounts ▸ Accounts</code></td><td>total balance Rp 1.250.000</td><td>✅ ok</td></tr>
<tr><td>bank, wallet and cash each with its own total</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to know where the money is<ul><li><code>Account 1</code> Rp 1.000.000</li><li>…</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountOverview</code></td><td>total per type:<ul><li>bank Rp 1.000.000</li><li>…</li></ul></td><td>⬜ untested</td></tr>
```

The column was laid first in [financial_account/account.md](financial_account/account.md#account-list), then in every table.

## the-cheapest-test-proves-a-then

🆕 *(2026-11-30, owner, in the tester's chat: *"i focused before creating scenario, we think how achive lower effort test
than write all in e2e test"* — then **A**, as recommended)* The owner's *cheap to expensive*
([the-full-e2e-waits-for-a-measured-yes](../development_lifecycle_decision.md#the-full-e2e-waits-for-a-measured-yes))
applied where a scenario is written: **each then is checked at the cheapest level that can prove it**, chosen before the
given is written — never every then in `e2e`.

Walk down the ladder for each then and stop at the first level that proves it:

| # | the then | `test_type` | roles |
| --- | --- | --- | --- |
| 1 | one RPC's rule — a figure, a list, a refusal, who may call it | `unittest` | every role the given names |
| 2 | needs another service's event — a withdrawal reaching an account, a restock reaching a metric | `integration` | every role the given names |
| 3 | how one screen draws its data — a label, a default, a sort, an empty state, a button shown or hidden — or a rule only the page holds (a form's own rule, a filter done in the browser) | `frontend` | the role(s) the screen differs for — one when it draws the same for every role |
| 4 | only what needs the whole wire — the menu, the screen calling the real API, a flow across pages | `e2e` | **one sample role** — the given's first, the owner for `team:all` |

- **Every act done on a screen keeps one `e2e` test** — record, adjust, match, mark, point, export: its outcome then
  (the result the server made, read back on the screen or on another page) stays `e2e` as the sample role, even where a
  `unittest` could prove that then alone; nothing cheaper proves the screen sends the right call. Only how the screen
  draws goes to `frontend`. A filter keeps none ([e2e-tests-one-role](#e2e-tests-one-role): a filter has no `e2e`).
- **One sample role is enough only when the screen is the same for every role.** A screen that differs by role — a button
  hidden for `selling:cs`, a menu missing for `warehouse:staff` — gets its own given as that role: the server's refusal a
  `unittest`, the hidden button a `frontend` test as that role (an `e2e` only when the difference needs the whole wire).
- **Who picks:** the writer of the given sets its `test_type` ([e2e-tests-one-role](#e2e-tests-one-role)). **The tester
  checks every new `e2e` row against the ladder before writing its spec**, and flags to the owner a then a cheaper level
  can prove, instead of writing it into `e2e`.
- `unittest` and `integration` are Go tests on the RPC (who may call one is read from its `request_policy`); `frontend`
  is a test of the frontend alone, no server — a Storybook story drawing the screen from faked answers, or a frontend unit
  test (vitest) of the page's own logic; `e2e` is a Playwright spec.

🔄 *(2026-11-30, owner: **A**, as recommended, to *"a frontend test type for the thens that only check how a screen draws
data, and the rules only the frontend holds?"*)* **`frontend` is the fourth `test_type`**, step 3 of the ladder — before,
those thens stayed in the one-role `e2e`.

🔄 *(2026-11-30, owner: **A**, as recommended, to *"every screen act keeps one e2e — its outcome then as the sample role
— or strict cheapest, no e2e when every then can be proven cheaper?"*, after the financial_account pilot left 9 acts with
no e2e)* **Every screen act keeps one `e2e`** (the first bullet above).

Example — [financial_account/report.md](financial_account/report.md#open) id 1, *open account report*, `selling:all`,
8 thens, runs as three identical `e2e` tests (owner, admin, cs). By the ladder it would be one `e2e` as `selling:owner`
(the report opens from the menu and draws its cards and daily rows), a `unittest` on the report's figures (opening, net
change, closing = opening + net change, one row per day, a transfer nets to zero — with exact amounts in the case), a
`unittest` on its ranking (the biggest account and provider), and every role of `selling:all` may read it as a
`unittest` on its `request_policy`.

## given-is-who-wants-what-in-which-case

- One actor, what they want to get done, and the case, in lowercase:
  `` `selling:all` wants to restock<br>(2 products · 1 warehouse · operational account · no shipping cost) ``,
  `` `warehouse:all` wants to accept a restock<br>(status: ongoing · all received · new product · no COD · multi suppliers) ``.
- **The case goes in brackets on its own line**, after a `<br>`. It holds the state the action starts from and the
  condition it is tested under, so a then carries no brackets of its own.
- **The case names every fact its thens rest on**, short, separated by ` · `: a then about the warehouse needs
  `1 warehouse` in its given, one about the paying account needs `operational account`. Every case of an action names
  all of them, the same ones it shares as well — `no shipping cost` beside `shipping cost` — so the cases read side by
  side. No numbers: the given says WHAT is set up, as a then says what is seen.
- **A then names the given's fact it checks, in the same words**: given `(1 product · 1 warehouse · operational account ·
  no shipping cost)`, thens `1 product recorded at warehouse`, `operational account balance decreases by product total`.
  A fact is the word for what exists before the action — `operational account`, what the form offers — and the then
  keeps it rather than renaming it for its role.
- **What an action changes is a fact of its own**: `` `selling:all` wants to edit a restock<br>(status: ongoing · 1 product ·
  change shipping cost · 1 warehouse · operational account) `` — the status, what the restock holds, the part that changes,
  then the facts its thens rest on.
- **A status as a fact reads `status: <status>`**: `` `warehouse:all` wants to receive a restock<br>(status: ongoing · no
  COD) `` — the status the restock is in before the action, beside the case's other facts.
- **One given, one when.** A different case is a different given, and so is a different goal, even on the same restock:
  editing a restock is not wanting to restock, and accepting it is not receiving it.
- **Each given is tested in its own run**, set up to meet its case.
- **Each given lists all its thens**, even the ones another case of the action shares. A then its case changes says how
  ([a-then-is-one-visible-effect](#a-then-is-one-visible-effect)).
- **A given whose flow is not known yet is one row of `-`**: `-` as its then and `-` as its status. It is a case the owner
  knows exists and has not designed, and it counts in no total until its thens are written.
- The actor is named the way the system names it: `<team type>:<role>`, e.g. `selling:owner`, or `<team type>:all` when
  every role of that team type can. The roles are in [role.proto](../../proto/warehouse/role_base/v1/role.proto).
- **When some roles can and others cannot, the given names each one that can**, in one given:
  `` `warehouse:owner` · `warehouse:admin` wants to correct a received count ``. A given per role would repeat every then.
- **Only a role that CAN do it.** A refused role gets no row, and that includes a read-only role.
- **Root is never written.** It passes every check, so writing it would repeat one global rule in every file.

🔄 *(2026-11-30, owner)* **The given is split by test type** — each test carries its own copy, so a given still has one when,
and its roles are the ones that test runs as. They head the given on one line, a `<br>` before the goal: [e2e-tests-one-role](#e2e-tests-one-role).

## when-is-one-action

- The action alone, in lowercase: `create restock`, `mark arrived restock`, `accept restock`, `edit restock`. Its case lives in the given.
- A read (a list, a detail) is never a when: what a person can read shows up as a then of the action that caused it.
- **A when that is still to be checked says so under it**:
  `cancel restock<br><a href="#cancel-restock-is-still-to-be-checked">⚠ still to be checked</a>`, linked to its entry
  under `## Warnings`, right below the table. The entry says what is still open and why it has no given, because it is
  not the owner's to decide.

## every-candidate-is-listed

When a given + when is discussed, the agent lists **every** candidate then, including the ones it would leave out, each with
a recommendation. The owner and the agent then decide together. The agent bases its recommendation on these criteria:

| recommend IN | recommend OUT |
| --- | --- |
| an effect a person can see, on a screen or as a number | an internal effect, such as an event sent or a table row (the agent's unit test covers that) |
| a consequence of THIS action | what a later action causes, which belongs to that action |
| an effect in another team or service, which a per-screen test never catches | a refusal or a validation |

## a-then-is-one-visible-effect

- One effect per row.
- **Short, like a note.** No `the`, no `a`, and no `is` where the line reads without it: `restock created`,
  `recorded at warehouse`, `recorded in account history`.
- **A case's then says what its case changes**: `ongoing stock of product 1 and product 2 increases`,
  `paying account balance decreases, shipping cost included`. A then the case does not change keeps the plain words.
- **No condition in the wording.** A condition is the case of the given
  ([given-is-who-wants-what-in-which-case](#given-is-who-wants-what-in-which-case)).
- **No measure in the wording.** The expected number is set when the then is tested, by hand or by the agent on the owner's
  instruction.

## status-is-per-then

- `✅ ok`, `❌ error`, `🚧 unimplemented`, or `⬜ untested`. The emoji is part of the value, so a status can be read at a
  glance. A new row is written `⬜ untested`.
- `❌ error` means the system does it, but wrongly. `🚧 unimplemented` means the then is agreed, but the system does not do
  it yet.
- **An `❌ error` links to its entry under `## Errors`**, at the foot of the same file. The entry's heading is a name that
  says what goes wrong, and the entry gives the then, what was expected, what actually happens, the cause, where it was
  seen, and the check that pins it. When the error is fixed and the status changes, the entry is deleted.
- `team:all` is tested with **every** role of that team type, and a given naming several roles with each of them. If one
  role fails, the then is `error`.
- A then observed by another team (*recorded at warehouse*) is checked as any **one** role there that can read it.
- **The agent changes a status only on the owner's instruction, one then at a time.** If the agent's own test later fails, the
  agent reports it in chat and leaves the status alone.
- **The agent's own passing test does not make a then `✅ ok`.** It is reported in chat, and the then stays `⬜ untested`
  until the owner says it has been checked. Only the thens the owner names are written `ok`.

🔄 *(2026-11-20, owner "B")* **The tester sets the status from its green test results** — ✅ when the check passes for every role the given names, ❌ with its Errors entry when it fails on an app bug, 🚧 while the check is a `test.fail` for what is not built. The owner's own word always wins. This replaces the bullets above that keep a passing test at ⬜ and change a status only on the owner's instruction: [the-tester-sets-a-thens-status-from-its-green-results](../development_lifecycle_decision.md#the-tester-sets-a-thens-status-from-its-green-results).

🔄 *(2026-11-30, owner)* **Every role is tested below e2e.** An `e2e` when is tested with one of the given's roles, as the example; `integration` and `unittest` test every role it names. This replaces *"tested with every role"* above for a when whose test type is `e2e`: [e2e-tests-one-role](#e2e-tests-one-role).

## acceptances-are-markdown

Plain markdown and no runner. The owner tests a then by hand, or the agent tests it on the owner's instruction, and the status
records the result.

**An acceptance has no test file of its own** (owner). The agent's check for a then goes in the **regression spec of the
feature its WHEN belongs to**, as one block per given + when. All of create restock's thens go in
`frontend/e2e/inventory/restock.spec.ts`, including the one that shows in the financial account. That spec is the agent's, not the
acceptance's. The status stays the owner's record, and the spec is what keeps that record true.

```
docs/acceptances/inventory/restock.md   the status: the owner's record
frontend/e2e/inventory/restock.spec.ts            the check: the agent's regression test
```

A then that is `❌ error` or `🚧 unimplemented` keeps its check, marked **`test.fail`** with the status in its reason. The
suite stays green while the system is wrong. The day the system gets it right, the check turns red, and that is the sign
to ask the owner to change the status.

🔄 *(2026-11-20, owner "B")* When the system gets a 🚧 then right, its `test.fail` check turns red: the tester then turns it into a real check and sets the status from the green run — no ask ([the-tester-sets-a-thens-status-from-its-green-results](../development_lifecycle_decision.md#the-tester-sets-a-thens-status-from-its-green-results)).

## only-the-discussion-changes-a-row

Acceptances are made semi-automatically: a row exists because one given + when was discussed with the owner. So **nothing
outside that loop changes one**. A code change, a refactor, an updated business or technical doc, or another agent's pass
never rewrites a given, a when, a then or a status. When the code disagrees with a then, that is a failure to report in chat
for the owner to decide on, not a reason to edit the row.

## progress-is-by-day

[progress.md](progress.md) lists every action under the day it was discussed, newest day last. One line holds all the
givens of that action, whatever their case:

```markdown
## 2026-11-11

- `warehouse:all` wants to receive a restock · [mark arrived restock](inventory/restock.md) (5 thens: ✅ 4, 🚧 1)
```

- The counts are the thens' statuses **today**, in the order ✅ ❌ 🚧 ⬜, and a zero is left out.
- It is derived from the small-feature files. When a row is written or a status changes, its line changes in the same edit,
  as the counts in the big feature's `context.md` do.
