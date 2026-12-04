# Performance — `OrderDraftService.OrderDraftByExternalRefs`

> 2026-11-05 (re-measured; first audit 2026-11-04) · probe
> `backend/services/selling_service/selling_v1/order_draft_by_external_refs_perf_test.go`
> (`go test -tags perfaudit -run TestPerf_OrderDraftByExternalRefs -v ./backend/services/selling_service/selling_v1/`).

## Verdict

✅ **Fixed 2026-11-05 — an index seek per ref, flat in the team's drafts.** One query, no N+1, bounded input (≤ 50 refs,
one shop). The 2026-11-04 audit found it 🟡 linear in the team's drafts: the only usable index,
`order_drafts_external_ref_idx` UNIQUE `(team_id, source, external_id)`, could not seek on `external_id` because the ask
carries no `source`. Selling migration `00037_order_drafts_external_ref_lookup.sql` adds the lookup's own key:

```sql
CREATE INDEX order_drafts_team_shop_external_idx ON order_drafts (team_id, shop_id, external_id);
```

## Volume

60 000 `order_drafts`: 50 000 in the asked team (ten authors, three sources — two apps and `manual` — five shops) and
10 000 in another team. Drafts never expire, and an app pushing all day is the growth case.

## Numbers

| ask | queries | median wall | plan | before the index (2026-11-04) |
| --- | --- | --- | --- | --- |
| 1 ref (the form's only ask) | 1 | ≈0.52 ms | Index Scan on `order_drafts_team_shop_external_idx`, Index Cond `team_id = 2 AND shop_id = 31 AND external_id = …`, 7 buffers, 0.03 ms execution | ≈6.6 ms · Seq Scan, 59 999 rows removed, 1 269 buffers |
| 50 refs (the cap) | 1 | ≈0.56 ms | the same index, `external_id = ANY(…)` sought; 3 rows removed by the `source <> 'manual'` filter, 160 buffers, 0.11 ms execution | ≈15 ms · range over `team_id` on the unique index, 568 buffers |

Non-SQL time is nil (mapping ≤ 50 rows). The wall is now the loopback round-trip, not the plan.

## Cost of the fix

One more index on every draft push/update (`OrderDraftPush` inserts or updates one row; the index adds one entry). The
`manual` filter stays a row filter — a `manual` draft's external id is a minted form id, so it almost never shares a
marketplace ref, and the filter removes nothing in practice.

## 2026-12-04 — the side panel's ask, with no shop

The San Warehouse Extension's side panel asks this read **without a shop** (0 = every shop of the team,
[the-panel-marks-what-is-already-in-our-system](../../../../docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-marks-what-is-already-in-our-system)):
a Shopee list page's 40 order numbers, team-wide. `order_drafts_team_shop_external_idx` puts `shop_id` between the team
and the ref, so with no shop it cannot seek on `external_id` — measured, the planner took a **Seq Scan** of the whole
table. Selling migration `00060_order_drafts_team_external_lookup.sql` adds that ask's own key (a pure index; 00037's
stays for the form's per-shop ask):

```sql
CREATE INDEX order_drafts_team_external_idx ON order_drafts (team_id, external_id);
```

Same 60 000-draft seed. `TestPerf_OrderDraftTeamExternalIdx_BeforeAfter` times every ask and every writer of
`order_drafts` in ONE process on ONE seed: with the index, then with it dropped under a savepoint (the before), then with
it back — two runs:

| ask / writer | with (run 1 · run 2) | WITHOUT (before) | with again |
| --- | --- | --- | --- |
| 40 refs, no shop (the panel) | 0.53 ms · 0.75 ms — Index Scan on `order_drafts_team_external_idx`, 0.13 / 0.19 ms execution | 22.6 ms · 27.3 ms — Seq Scan, 59 973 rows removed, 20.9 / 37.6 ms execution | 0.75 ms · 1.21 ms |
| 1 ref (the form) | 0.51 · 0.52 ms | 0.57 · 0.51 ms | 0.54 · 0.53 ms |
| 50 refs (the form's cap) | 0.56 · 0.76 ms | 0.85 · 0.60 ms | 0.56 · 1.00 ms |
| OrderDraftPush, create (INSERT) | 1.60 · 2.22 ms | 2.00 · 4.00 ms | 2.13 · 3.00 ms |
| OrderDraftPush, re-push (UPDATE) | 2.45 · 3.12 ms | 4.00 · 4.00 ms | 3.47 · 4.00 ms |
| OrderDraftUpdate | 1.95 · 2.63 ms | 2.84 · 4.00 ms | 3.19 · 3.60 ms |
| OrderDraftDelete | 0.51 · 0.51 ms | 0.64 · 1.00 ms | 0.81 · 1.00 ms |

Medians of 9 reads / 40 writes each. The writers drift upward pass by pass (each pass leaves dead rows in the one
transaction), and the WITHOUT pass is never faster than both "with" passes: the index's write cost is within the noise
of the whole call. An UPDATE here changes neither `team_id` nor `external_id` and the table has no partial index, so a
re-push stays HOT-eligible as before; OrderCreate's finalize deletes its draft with the same one-row DELETE as
OrderDraftDelete. With the index, the planner also takes it for the form's 1-ref ask (team + ref, then the shop as a
row filter) — 7 buffers, as on 00037's key.
