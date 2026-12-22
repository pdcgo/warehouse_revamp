# liability_service — lock order

The service-wide matrix the `audit-sql` skill writes unconditionally. It is not a finding; it is the
reference the **next** write handler is checked against, and the only artefact that can show a lock
inversion — which is invisible from inside any one handler.

**Verdict: one hierarchy, no inversion.** Every path that locks takes `liability_payments` before
`liability_balances`, and no path takes them the other way round. Inside `liability_balances` a posting takes its
pair's two rows **smaller team id first, whatever the direction** *(2026-12-22, #511)* — so two postings on one pair
in opposite directions queue instead of deadlocking. ACROSS pairs, a transaction posting several of them takes
them by the pair's smaller team id, then the larger *(2026-12-22, #514)* — so two such transactions queue too.

| Handler | Lock order | Notes |
| --- | --- | --- |
| `LiabilityPaymentConfirm` | `liability_payments` → `liability_balances` | `lockPayment` (`FOR UPDATE`), then `PostEntry` |
| `LiabilityPaymentReject` | `liability_payments` | a strict PREFIX of confirm's order, so it cannot invert it. Nothing posts |
| `LiabilityPaymentCancel` *(2026-11-18)* | `liability_payments` | the PAYER's twin of reject (a-pending-payment-is-cancelled-by-its-selling-team): `lockPayersPayment` (`FOR UPDATE`, scoped by payer), then one UPDATE — the same prefix of confirm's order, nothing posts. team_service's type answer is asked BEFORE the transaction, so no lock is held across it ([`payment_cancel_race_test.go`](../../../../backend/services/liability_service/liability_v1/payment_cancel_race_test.go)) |
| `LiabilityPaymentRecord` *(2026-11-07)* | `liability_balances` (`FOR SHARE`, the payer's row) | the-debtor-claims-the-creditor-decides made it a check-then-insert: the payer's side of the pair must be negative. The read is `FOR SHARE` inside the claim's transaction, so a confirm squaring the pair (PostEntry's upsert) is waited for and its result read; two claims by one debtor never queue (SHARE locks do not conflict). It takes no `liability_payments` lock — it INSERTs a new row — so it cannot invert confirm's order ([`payment_record_race_test.go`](../../../../backend/services/liability_service/liability_v1/payment_record_race_test.go)) |
| `PostEntry` | `liability_balances` — the pair's two rows, the **smaller team id's first**, whatever the direction *(2026-12-22, #511)* | reached from confirm, or standalone from another service. `movePair` runs both upserts by team id, then the two entries are written creditor's leg first, as before (so a movement's legs keep their id order). Taken creditor-first, A-owes-B locked (B,A) then (A,B) while B-owes-A locked (A,B) then (B,A): 40P01 on 198 of 400 postings. Now 0 ([`post_entry_race_test.go`](../../../../backend/services/liability_service/liability_v1/post_entry_race_test.go)) |
| `postCountDebts` (inventory_service — a stock count's finalize, a found's approval) *(2026-12-22, #514)* | `liability_balances` — one pair per owning team, the **pairs by smaller team id, then larger**, each pair's two rows as `PostEntry` takes them | inside the count's stock transaction, after its stock locks. The ONE caller posting several pairs in one transaction: `StockAdjust` posts one (the batch's owner, `stock_adjust.go:130`, or the recount line's, `:165`), a found's approval one team. A stable sort of the postings, so one pair keeps its order — and a finalize, handed its teams in team order by `PostCountFinalize` (for one warehouse the same order), writes exactly what it wrote before. Posted in the order handed: 230 of 400 deadlocked ([`count_debts_lock_order_race_test.go`](../../../../backend/services/inventory_service/inventory_v1/count_debts_lock_order_race_test.go)) |
| `MetricData` (`LiabilityAnalyticService`) *(2026-12-21, #506)* | none — a `READ ONLY, REPEATABLE READ` snapshot | Analitik's Hutang & Piutang: its two metrics are two statements, read in ONE snapshot so a movement posted between them is in both or neither (the root team's Hutang = its Piutang on 160 of 160 reads beside 160 postings; 88 of 160 broken without the snapshot — [`metric_data_race_test.go`](../../../../backend/services/liability_service/liability_v1/metric_data_race_test.go)). Takes no lock, so it cannot invert the hierarchy. `MetricSearch` is one statement |
| `ChargeTransferCourier` *(2026-11-04)* | `liability_balances` | `PostEntry` on its own transaction, from Warehouse Transfer Accepted. Idempotent by the ledger's unique key (`transfer_fee`, the transfer): 8 deliveries at once → one posting, every one acked; beside a restock courier charge of the same number → both post, no deadlock ([`transfer_courier_charge_race_test.go`](../../../../backend/services/liability_service/liability_v1/transfer_courier_charge_race_test.go)) |
| `ChargeCustomShipmentCourier` *(2026-11-19, #88 P4)* | `liability_balances` | `PostEntry` on its own transaction, from Custom Shipment Handed Over (*Gudang bayar* only). Idempotent by the ledger's unique key (`custom_shipment_fee`, the parcel): 8 deliveries at once → one posting, every one acked; beside a restock's and a transfer's courier charge of the same number → all three post, no deadlock ([`custom_shipment_courier_charge_race_test.go`](../../../../backend/services/liability_service/liability_v1/custom_shipment_courier_charge_race_test.go)) |

> `LiabilityPaymentReverse` was a third locking path (same order as confirm) and was **removed** on
> 2026-10-01 by [an-accepted-payment-is-final](../../../../docs/business/balance/context_decision.md#an-accepted-payment-is-final).
| `LiabilityTermsSet` | *(none)* | read-then-upsert in one transaction — see below |
| `LiabilityTermsDelete` | *(none)* | read-then-delete in one transaction — see below |

## Why the payment lock is the only one

`liability_payments` is the only table in this service where a handler **reads a value, decides on
it, and writes based on that decision** — the check-then-act shape (pattern 2). Everything else
avoids the lock rather than taking it:

| | how it stays safe without a lock |
| --- | --- |
| `liability_balances` | `INSERT … ON CONFLICT (team_id, counterparty_id) DO UPDATE SET balance = balance + EXCLUDED.balance` — one statement, so the database serialises the arithmetic. There is no Go-side read to go stale. A posting moves its pair's TWO rows, so their order matters: smaller team id first, always (#511) |
| `liability_logs` | append-only, and idempotent through its unique key `(source_type, source_id, counterparty, reversal)`. A duplicate posting is refused by the index, not by a check |
| `liability_terms` | `ON CONFLICT (team_id, counterparty_id) DO UPDATE` — "set the rate" is one act whether or not a row exists |

## ⚠ The one thing worth watching — `liability_terms_logs`

`LiabilityTermsSet` and `LiabilityTermsDelete` now read the **before** state and write a log row in
the same transaction. That is a read-then-write, and it is deliberately **not** locked.

**→ Why it is acceptable:** the log is a *record of what happened*, not a value anything is computed
from. Two concurrent edits to one pair produce two log rows whose `old_*` values may both describe
the same prior state — which is a slightly redundant history, not a wrong one, and the `liability_terms`
row itself still lands correctly because the upsert is one statement.

**→ Why it is worth writing down anyway:** if anything ever *derives* from this log — "how many times
was this limit raised", an approval workflow, a rate-of-change alarm — the missing lock stops being
cosmetic. At that point the read must become `FOR UPDATE` on `liability_terms`, taken **before**
`liability_payments` is not an issue (no handler takes both), so the hierarchy would simply gain a
third entry at the top.

## Proved

| | |
| --- | --- |
| `TestRace_LiabilityPaymentConfirm` | 8 concurrent confirms → exactly 1 winner, balance 0 |
| `TestRace_LiabilityPaymentConfirmAgainstReject` | 🆕 8 callers alternating confirm/reject → 1 winner, and the status and the balance tell the SAME story |
| `TestInterleave_RejectBlocksBehindConfirm` | 🆕 **the proof of safety** — B blocked 305ms on A's lock and re-read `confirmed` after acquiring it |
| `TestInterleave_RecordWaitsForTheConfirmThatSquaresThePair` | *(2026-11-07)* a second claim's owes-check blocked 304ms behind a confirm's posting, then read the squared pair and refused — never the 15.000 from before (fails without `FOR SHARE`: returned at once and passed) |
| `TestInterleave_RecordTwoClaimsDoNotQueue` | *(2026-11-07)* two claims by one debtor read the pair at once, neither blocked |
| `TestRace_LiabilityPaymentCancelAgainstConfirm` | *(2026-11-18)* 8 callers alternating cancel/confirm, run both ways round (each side held back 3 ms in turn) → exactly 1 winner each way (confirmed, then cancelled); confirmed = the 2 legs of ONE posting and balance 0, cancelled = no posting and the debt untouched (fails without `FOR UPDATE`) |
| `TestRace_LiabilityPaymentCancelAgainstReject` | *(2026-11-18)* the same against reject → 1 winner each way; nothing posted either way, and a cancelled claim carries no reject reason |
| `TestInterleave_CancelWaitsForAnAcceptAndRefuses` | *(2026-11-18)* with an accept holding the row, the cancel WAITS on it, re-reads `confirmed` after the commit and answers FailedPrecondition — the accept stands (fails without `FOR UPDATE`: the cancel overwrote it) |
| `TestRace_PostEntryOppositeDirectionsOnOnePair` | *(2026-12-22, #511)* 50 rounds × 8 callers released at once on ONE pair, even callers A owes B, odd ones B owes A (from round 2 one caller a reversal) — each ONE `PostEntry`, no retry: **0 deadlocks, 0 failures** of 400; the 800 legs and both balances exactly what the same postings make one after another, every leg's `balance_after` the running sum of its side by id, each movement's creditor leg first. With the old creditor-first order: **198 of 400 deadlocked** (40P01) |
| `TestRace_PostEntryOppositeDirectionsOnANewPair` | *(2026-12-22, #511)* the first posting of a pair INSERTS both rows: 50 new pairs × 4 callers, both directions — 0 of 200 deadlocked (the old order: 22), each pair's side +200 / −200 |
| `TestRace_CountDebtsSeveralPairsInBothOrders` | *(2026-12-22, #514)* 50 rounds × 8 transactions released at once, each posting the SAME three pairs — (A,W), (W,B), (W,C), six postings — even ones handed the teams in team order, odd ones reversed; one `postCountDebts` call in one committed transaction each, no retry: **0 deadlocks, 0 failures** of 400; the 4 800 legs and every balance exactly what the same transactions make one after another, each side's `balance_after` its running sum by id, each team owed its sum. Posted in the order handed: **230 of 400 deadlocked** (40P01). Every writer in team order (what a finalize hands it): 0 of 400 even before — the order was the input's, now it is postCountDebts' own |
| `TestPostCountDebts_AFinalizesOrderIsUnchanged` · `…_PostsThePairsInOneOrderWhateverTheyAreHandedIn` | *(2026-12-22, #514, no tag)* a finalize's transactions (team order, the warehouse's own among them) reach the ledger in exactly the old sequence; the same reversed reach it pair by pair, each pair's postings as handed |

```sh
go test -tags raceaudit -run "TestRace_Liability|TestInterleave_|TestRace_PostEntry" ./backend/services/liability_service/liability_v1/
go test -tags raceaudit -p 1 -run TestRace_CountDebts ./backend/services/inventory_service/inventory_v1/
```

The write is no slower for it ([`post_entry_lock_order_perf_test.go`](../../../../backend/services/liability_service/liability_v1/post_entry_lock_order_perf_test.go), `-tags perfaudit`): the same 5 statements in another order. Each posting on its own committed transaction, before / after / the old code again as a control, in blocks of 20 taken in turn, 1 200 postings each, six processes: before → after +2.3 · +2.7 · −1.8 · +0.7 · −0.9 · −0.3 % (median a block, 2.6–3.2 ms a posting), before → control −1.2 · +1.6 · −1.1 · +1.7 · −1.8 · +1.4 % — the gap is the noise.

A count's write is no slower for #514's order either ([`count_debts_lock_order_perf_test.go`](../../../../backend/services/inventory_service/inventory_v1/count_debts_lock_order_perf_test.go), `-tags perfaudit`): the same postings in the same order, after an in-memory sort. A finalize's debts to 12 teams (36 postings) on its own committed transaction, before (the old loop, verbatim) / after / control, blocks of 5 taken in turn, 150 calls each, six processes: before → after +3.1 · −0.9 · +1.8 · +0.1 · +1.9 · −0.2 % (median a call 57.7–63.1 ms), before → control +0.7 · +0.1 · +2.2 · −1.3 · −0.9 · −0.3 % — the noise. The sort's own cost, no database: 0.6 → 1.4 µs a call, ~0.001 % of it.

## Not proved

- **`PostEntry` called from ANOTHER service** (`inventory_service`'s damage and restock postings) racing
  a payment confirm. Both end at `liability_balances` through the same one-statement upsert, so the
  arithmetic is safe by construction — but the cross-service path has no race test of its own.
- ✅ *(2026-12-22, #511)* **One pair in BOTH directions** is proved now (above) — the item below is what stays open.
- **Two different pairs deadlocking.** Every posting writes two legs, and
  [technical Critique 8](../../../../docs/technical/balance/team_balance_design_clarify.md#critique)
  raises the possibility that `(A,W)` then `(W,A)` in one handler and the reverse in another could
  deadlock. `PostEntry` is the single write path and the legs go through one upsert statement, so the
  window is small — but it has never been raced, and that critique is still open.
  ⚠ *(2026-12-21, #506 — seen, not fixed)*: the Hutang & Piutang race test, posting ONE relationship in BOTH directions
  from two callers at once (`PostEntry` A→B beside B→A, each on its own transaction), hit `deadlock detected (40P01)` on 2
  of 4 writers. Its writers now own one relationship each; the write path's lock order is the owner's question.
  🔄 *(2026-12-22, #511 — owner A)*: fixed — the pair's rows smaller team id first; raced above. **Still not raced:**
  ONE transaction posting SEVERAL pairs (`StockAdjust` posts a damage per owner inside its stock transaction —
  (W,A) then (W,B)) beside another posting the same pairs in the other order. Each pair is now locked in one order,
  but two pairs in one transaction are taken in the caller's order.
  ✅ *(2026-12-22, #514)* **Raced and ordered.** The premise was off: `StockAdjust` posts ONE pair (its batch's
  owner). The one transaction posting several pairs is a stock count's finalize (`postCountDebts`, one pair per
  owning team) — handed its teams in the reverse order, 230 of 400 deadlocked; it now posts them by the pair's
  smaller team id, then the larger, whatever order it is handed (above). It was latent, not live: a finalize hands
  its teams in team order, and a warehouse has one active count at a time
  (`TestRace_OpnameSessionCreate_OneActiveCount`), so two finalizes never post one warehouse's pairs at once.
