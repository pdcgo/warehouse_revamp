# LiabilityPaymentList — performance audit

**Verdict:** 🔴 heavy — the paying account's name (*Dibayar dari*, backlog #452) is ONE FinancialAccountByIds call per
distinct payer team on the page: a creditor's RECEIVED page of 50 rows from 50 payers is **103 statements, 40.5 ms**.
**Measured:** 2026-12-15 · `liability_service/liability_v1/payment_list.go` + `backend/cmd/app_development/liability_deps.go`
· seed 200 000 rows in `liability_payments` (selling + 10 teams, 400 days), 20 000 `financial_accounts` of other teams ·
warm, median of 5

| page (50 rows, `side` RECEIVED) | median wall | statements | of which the account read |
| --- | --- | --- | --- |
| from 1 payer team | 3.0 ms | 5 | 2 |
| from 5 payer teams | 6.6 ms | 13 | 10 |
| from 50 payer teams | **40.5 ms** | **103** | **100** |

```mermaid
pie showData
    title Statements on a page from 50 payers
    "liability: count, page, documents" : 3
    "financial_accounts by ids, per payer team" : 50
    "shop_accounts extras, per payer team" : 50
```

---

## Queries

| # | What | Rows | Time | Plan | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | `SELECT count(*) FROM liability_payments WHERE … creditor_team_id = ?` | 1 | < 3 ms | `liability_payments_awaiting_idx` | ok |
| 2 | `SELECT * FROM liability_payments WHERE … ORDER BY id DESC LIMIT 50` | 50 | < 1 ms | `liability_payments_awaiting_idx` | ok |
| 3 | `SELECT * FROM liability_payment_documents WHERE payment_id IN (…)` | ≤ 50 | < 1 ms | Index / Seq on an empty table | ok |
| 4 | `SELECT * FROM financial_accounts WHERE team_id = ? AND id IN ?` **× payer teams** | 1 each | 0.03 ms ea (plan) | Index Scan `financial_accounts_pkey` | 🔴 grows with the page's payers |
| 5 | `SELECT * FROM shop_accounts WHERE account_id IN ?` **× payer teams** | 0 | — | — | 🔴 grows with the page's payers |

---

## Findings

### 1. The paying account is read once per payer team 🔴

FinancialAccountByIds is scoped to ONE team (`team_id = ? AND id IN ?`, `use_scope` on `team_id`), so the composition
root's `liabilityAccounts.PaymentAccountLabels` calls it once per distinct payer on the page — built that way by the
#452 brief, so an account is only ever named from its own team's books. Its ACCOUNT slice (the only one carrying the
number) also reads the shop links (`extrasOf`), so each call is 2 statements. Each is fast (an index hit); the cost is
the round trips: 50 payers → 100 statements, ~37 ms over the 1-payer page. *My payments* (PAID) always has ONE payer —
this team — so it pays 2 statements; *Pembayaran Tim Lain* and the team page's *Pembayaran tim* pay per payer.

```
Index Scan using financial_accounts_pkey on financial_accounts  (cost=0.29..8.31 rows=1 width=76) (actual time=0.012..0.013 rows=1 loops=1)
Execution Time: 0.028 ms
```

**→ Recommend (A, my pick):** an in-process method on `financial_account_v1.Service` (not an RPC) answering
`(team_id, id)` pairs in ONE query — `WHERE (team_id, id) IN ((?,?), …)` — name and number only, no shop links; the
adapter calls it once per page: 50 payers → 3 + 1 statements. Trade-off: a second read path beside ByIds in
financial_account_service (HARD RULE 3 holds — it is that service's own method over its own table).
**B:** a `FinancialAccountByIds` GENERAL slice that also carries the number, so each call skips `shop_accounts` — halves
the statements (2 → 1 per team) but keeps the per-team calls; a proto change. **C:** keep it — a real creditor page
names few payers (a warehouse is paid by the selling teams it serves; 5 payers cost 6.6 ms).

### 2. The PAID side's status tabs filtered every payment the team made — ✅ applied (liability `00017`)

*Pembayaran Saya*'s Ditolak / Dibatalkan count read all of this team's payments and filtered the status on the heap (a
parallel seq scan here, where the team is in 2/3 of the table); the RECEIVED side already had
`liability_payments_awaiting_idx (creditor_team_id, status, id DESC)`. Its mirror, `liability_payments_payer_status_idx
(payer_team_id, status, id DESC)`, was added under
[a-pure-index-is-added-without-asking](../../../../docs/technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)
— measured in one process, dropped inside the perf test's transaction for the BEFORE pass:

| every team, *my payments* | before | after |
| --- | --- | --- |
| Semua | 29.3 ms | 22.3 ms |
| Diterima | 30.5 ms | 19.4 ms |
| Ditolak | 25.2 ms | **2.1 ms** |
| Dibatalkan | 23.6 ms | **2.5 ms** |
| (*their payments* Ditolak / Dibatalkan, on `awaiting_idx` — unchanged) | 2.2 / 1.8 ms | 2.5 / 2.7 ms |

Every writer of the table, its whole call timed without / with the index in three alternations (30 calls each, one
process, `payment_writes_perf_test.go`): record 1.44 / 1.92 / 2.67 → 1.38 / 2.04 / 3.48 ms, confirm 3.08 / 4.06 / 5.56 →
3.27 / 4.52 / 5.61 ms, reject 1.20 / 1.35 / 1.29 → 1.27 / 1.57 / 1.38 ms, cancel 1.08 / 1.26 / 1.09 → 1.13 / 1.10 /
1.34 ms — every difference inside the run's own drift between alternations of the SAME condition. The status UPDATEs
were never HOT (`status` is in `awaiting_idx`), so the index adds one index insert to each.

### 3. *Semua* / *Diterima* still count every payment the side holds 🟡

A count over a whole side is linear in the team's payments (19–27 ms at 133 000 / 67 000 rows) — pre-existing since
backlog #34 (the side tabs), not changed by #452.

**→ Recommend:** nothing now — the seed is far past any real team's volume; revisit with the period filter's default.

---

## Not measured

- concurrency (single-caller measurement; the writes' races are `payment_*_race_test.go`)
- cache-cold behaviour
- production distribution — the seed puts one team in 2/3 of the table, which favours the seq scans of finding 3
- the network: the account read is in-process; over Connect it would add a round trip per payer team

---

## Open questions

- [ ] Finding 1 — A (one batched in-process read, my pick), B (a GENERAL slice with the number, a proto change) or C
      (keep the per-team calls)?
