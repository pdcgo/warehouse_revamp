# financial_report_service — Laporan Keuangan, read live from the services that own each figure

A team's **Laba Rugi** (income statement) and **Neraca** (balance sheet) in SAK EMKM's layout
([the-financial-report-is-laba-rugi-and-neraca](../../business/financial_report/context_decision.md#the-financial-report-is-laba-rugi-and-neraca)),
one read per statement: `FinancialReportIncomeStatement` and `FinancialReportBalanceSheet`. The rows, their order and the
one totals rule are the accepted prototype's
([the-financial-report-prototype-is-accepted](../../business/financial_report/context_decision.md#the-financial-report-prototype-is-accepted)).

**It owns no table** — no models, no `db_migrations`
([ledger-is-retired-as-a-context](../../business/project/member_decision.md#ledger-is-retired-as-a-context)): every figure is
read live, at request time, from the service that owns it, so the report cannot drift from its sources and keeps no copy.
Three files of `financial_report_v1` hold the substance (`sources.go` is the fan-out, `period.go` the period):

| file | holds |
| --- | --- |
| [`ports.go`](../../../backend/services/financial_report_service/financial_report_v1/ports.go) | one Go interface per owning service. Its adapters live in the composition root ([`financial_report_deps.go`](../../../backend/cmd/app_development/financial_report_deps.go)) and call that service's RPC **handler in-process** — the outer RPC already ran its policy against the caller's team, so there is no loopback hop. **An adapter only carries**: each field signed exactly as its service signs it |
| [`lines.go`](../../../backend/services/financial_report_service/financial_report_v1/lines.go) | **every line's formula and every sign flip** — the source map below is this file, restated |
| [`rows.go`](../../../backend/services/financial_report_service/financial_report_v1/rows.go) | each team type's rows in the order drawn, and `statementTotals` — **the one rule** every subtotal, result and the Selisih is computed by. No total is typed anywhere |

## A read

The Neraca, drawn; the Laba Rugi is the same read without the positions and the window before (it still reads the
accounts' summary at each period's end, for `recorded`).

```mermaid
sequenceDiagram
    autonumber
    participant C as the page, or an agent
    participant I as the access interceptor
    participant R as FinancialReportService
    participant T as team_service
    participant S as the owning services, in-process
    C->>I: FinancialReportBalanceSheet - team_id, group_by DAILY, MONTHLY or YEARLY, from
    I->>I: one of the six roles? team_id in scope? root's Root and Administrator read any team
    I->>R: the request
    R->>R: periodsOf - the period and the one before, nothing after this Jakarta day, month or year
    R->>T: TeamByIds - the team's type, which picks the rows and the sources
    alt an unknown or deleted team
        R-->>C: NotFound
    end
    par every source of the read at once, capped, on one errgroup
        R->>S: expense ExpenseDaily - each Laba Rugi window
    and
        R->>S: liability LiabilityDaily - each window, not for root
    and
        R->>S: settlement MetricData, selling OrderGoodsCostTotal, FinancialAccountShippingTotal - each window, a selling team only
    and
        R->>S: financial_account MetricData and MetricSearch - from BooksStart to each period's end
    and
        R->>S: liability LiabilityPositionAsOf - each period's end
    and
        R->>S: settlement OrderSettlementAwaitingAsOf, inventory MetricData, WarehouseTransferInTransitAsOf and CreatedBatchValueAsOf - each period's end, a selling team only
    end
    S-->>R: each field as its own service signs it
    alt any source fails
        R-->>C: that source's error, code and typed refusal (san_refusal.PassOn), the source named - never half a statement
    end
    R->>R: lines.go - each line's figure from its fields, every sign flip
    R->>R: Laba ditahan - the Laba Bersih before the previous period, chained into the current one
    R->>R: statementTotals - every subtotal, result and the Selisih, in drawn order
    R-->>C: team_type, current and previous - every row in drawn order, recorded, no_source
```

| | |
| --- | --- |
| who | ROOT, ADMINISTRATOR, SELLING_OWNER, SELLING_ADMIN, WAREHOUSE_OWNER, WAREHOUSE_ADMIN — the Biaya audience (`ExpenseDailyRequest`'s roles): the statement shows the team's costs, so customer service and warehouse staff are refused. `team_id` is `use_scope`; the root team's Root and Administrator read any team and their own. Both RPCs are `NO_SIDE_EFFECTS`, so the admin team's monitor and an agent may call them ([the-admin-team-monitors-read-only](../../business/user/context_decision.md#the-admin-team-monitors-read-only), [an-agent-only-reads-for-now](../../business/mcp/context_decision.md#an-agent-only-reads-for-now)) |
| the period | `group_by` DAILY, MONTHLY or YEARLY — Harian · Bulanan · Tahunan ([harian-is-a-period-beside-bulanan-and-tahunan](../../business/financial_report/context_decision.md#harian-is-a-period-beside-bulanan-and-tahunan)); unset refused — the page always sends it (`san_period` reads unset as a day, the report does not). `from` = the day itself (any real day) / the 1st of a month / 1 January; nothing after this Jakarta day / month / year — today is answered as it stands so far. `previous` is the day before or the month before (each across a month or year boundary) or the year before. The handler re-checks every rule the CEL states: in-process callers get no validation interceptor, and `2026-02-31` matches a pattern |
| a day (DAILY) | no read of its own: the Laba Rugi's sources over the window `d..d` beside `d−1..d−1`, the Neraca's as-of reads at the END of `d` and `d−1`, Laba ditahan over `BooksStart..d−2` — the same calls, in the same number, as a month's. So the days of a month sum, line by line, to its Bulanan figure, and its last day's Neraca is the month's (`financial_report_day_acceptance_test.go`) |
| a day | a Jakarta day, read at its END. The current period's last day may be today or still to come: each source answers it as it stands now |
| the books' start | `BooksStart = "2020-01-01"` ([`service.go`](../../../backend/services/financial_report_service/financial_report_v1/service.go)) — the earliest day the app can date anything. Modal, Kas & Bank and Laba ditahan are summed from it; a window ending before it is not read at all |
| the fan-out | the sources are independent, so every call one read needs is scheduled on one `errgroup`, bounded by the request's context — and **capped** by `sourcesInFlight` ([`sources.go`](../../../backend/services/financial_report_service/financial_report_v1/sources.go), the group's `SetLimit`): the rest wait their turn in the order scheduled. Uncapped, a selling team's Neraca opens every one of its calls at once, each holding a database connection, and a few reads together run Postgres out of connections. Each call writes its own field (no shared variable). The first error cancels the rest and fails the read with its own code (a cancelled context stays `Canceled`) |
| chunking | an adapter never widens a source's cap — it asks in capped chunks and sums the flows, taking a position from the LAST chunk: the analytic `MetricData`s (settlement, financial_account) at most one calendar year a call ([a-metric-reads-at-most-a-year](../../business/analytic/rpc_provide_decision.md#a-metric-reads-at-most-a-year)); `ExpenseDaily` / `LiabilityDaily` at the YEARLY grain, 20 years a call; `OrderGoodsCostTotal`, the as-of reads and the shipping total in one call (no cap) |
| `recorded` | per period: any row's figure ≠ 0, or any of the team's accounts held a row by the period's `to` (the accounts' summary, read anyway — never a probe of every service). False → the page draws `—` for that column |
| money | `double` rupiah, unrounded ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money)). A cost is POSITIVE under Beban, as drawn; Laba Bersih, Laba ditahan and the Selisih may be negative |

### Calls per read

Port calls, after the one `TeamByIds` and before an adapter's chunking. *Selling* is every team type that is not
WAREHOUSE or ROOT — the admin team takes the selling rows too. A window ending before `BooksStart` is not read.

| read | selling | warehouse | root |
| --- | --- | --- | --- |
| Laba Rugi — per period (2): expense, liability daily, settlement summary, order goods, shipping; + the accounts' summary at each period's end | 12 | 6 (expense, liability daily) | 4 (expense) |
| Neraca — 3 Laba Rugi windows (`[BooksStart, previous.from − 1]`, previous, current) + per period end (2): accounts' summary, liability position, *Belum cair*, stock value (one port call, three inventory reads: Ready stock, in transit, the created batches) | 23 | 10 (no *Belum cair*, no stock) | 7 |

## The source map

Each line × team type → the owning service's read and field(s) → the sign rule in
[`lines.go`](../../../backend/services/financial_report_service/financial_report_v1/lines.go) → its timing. **E** = counted on
the day the order or event happened; **M** = counted on the day the money moved. A window is the period's Jakarta days
(`[from, to]`); a position is at the END of the period's last day `d`. Where the code differs from the #450 design, the
code is what is written here.

### Which rows each team type draws

| statement | selling (and admin) | warehouse | root |
| --- | --- | --- | --- |
| Laba Rugi | Penjualan · Pendapatan lain-lain = **Jumlah Pendapatan** − HPP = **Laba Kotor** − (Biaya marketplace · Admin & komisi · Iklan · Ongkos kirim · Biaya gudang · Gaji · Operasional · Lainnya = **Jumlah Beban**) = **Laba Bersih** | Jasa gudang · Pendapatan lain-lain = **Jumlah Pendapatan** − (Gaji · Operasional · Lainnya · Stok hilang/rusak = **Jumlah Beban**) = **Laba Bersih** — no HPP, no Laba Kotor | the warehouse's, without Jasa gudang (Jumlah Pendapatan = Pendapatan lain-lain) — derived from the warehouse's table (`without`), so the two cannot drift |
| Neraca | Kas & Bank · Saldo marketplace · Piutang antar tim · Piutang marketplace · Persediaan = **Jumlah Aset**; Utang antar tim · Utang pemasok & luar = **Jumlah Kewajiban**; Modal · Laba ditahan · Laba periode ini = **Jumlah Ekuitas**; **Selisih**; **Jumlah Kewajiban dan Ekuitas** | Kas & Bank · Piutang antar tim = **Jumlah Aset**; Utang antar tim (goods it broke or lost) = **Jumlah Kewajiban**; the same Ekuitas, Selisih and bottom line — no Persediaan: the goods it holds are other teams' | the warehouse's |

The computed rows, by `statementTotals` (a term is always a row above it): Jumlah Pendapatan = its lines; Laba Kotor =
Jumlah Pendapatan − HPP; Jumlah Beban = its lines; Laba Bersih = Laba Kotor (warehouse, root: Jumlah Pendapatan) − Jumlah
Beban; Jumlah Aset, Jumlah Kewajiban, Jumlah Ekuitas = their lines; **Selisih = Jumlah Aset − Jumlah Kewajiban − Jumlah
Ekuitas**; Jumlah Kewajiban dan Ekuitas = Jumlah Kewajiban + Jumlah Ekuitas + Selisih — so it equals Jumlah Aset only
with the Selisih ([a-neraca-that-does-not-balance-shows-its-selisih](../../business/financial_report/context_decision.md#a-neraca-that-does-not-balance-shows-its-selisih)).
The Selisih is always sent (0 when the sides meet); the page draws it only when it is not 0.

### Laba Rugi — over the period's window

| line | team | owning read → field(s) | sign rule (`lines.go`) | timing |
| --- | --- | --- | --- | --- |
| Penjualan `PENJUALAN` | selling | settlement `SettlementAnalyticService.MetricData`, `metrics/settlement`, SUMMARY → `sales` | as settlement signs it: positive, a cancel netted | **E** — `posted_on`, the day settlement learned of the row ([posted-on-buckets-the-report](../../business/settlement/context_decision.md#posted-on-buckets-the-report)): the sale row is posted when the order is placed, so the order's day in practice — an order imported later counts on its import day, a cancel on its own posted day |
| Pendapatan lain-lain `PENDAPATAN_LAIN` | selling | expense `ExpenseDaily` → `totals.money_in` (types 14 *Piutang luar diterima*, 18 *Uang masuk lain*) + settlement `metrics/settlement/types` → `logistic_reimbursement + platform_reimbursement + marketplace_program` | `money_in` positive + each type as signed (toward the team positive) | **E** — the expense's own date · `posted_on` |
| | warehouse, root | expense `money_in` | positive | **E** — the expense's own date |
| HPP `HPP` | selling | selling `OrderAnalyticService.OrderGoodsCostTotal` → `created_goods_cost`, `cancel_goods_cost`, `return_arrived_goods_cost` | created − cancelled − return arrived, each a positive Σ of the orders' frozen `goods_cost` — **the goods only, never the warehouse fee** (that is Biaya gudang, counted once) | **E** — the order's placement, its cancel, its return's arrival, each on its Jakarta day |
| Biaya marketplace `BIAYA_MARKETPLACE` | selling | settlement types → `affiliate_fee`, `marketplace_adjustment`, `shipment_adjustment`, `other`, `system_adjustment` + settlement `SettlementAnalyticService.SettlementDeductionTotal` → `deduction_total`: the deductions the marketplace named in an order's breakdown at its placement, a cancel's opposite rows netted (#504) | −(their sum): a fee the platform kept is negative in settlement, and so is a deduction in the marketplace's sign → a positive cost. An order with its breakdown counts its subtotal in Penjualan and its deductions here, so its profit is what the marketplace pays out (Order C: 100.000 − 12.000 = 88.000) | **E** — `posted_on`; the deductions on their placement's posted day, their opposites on the cancel's — the same folded rows as Penjualan |
| Admin & komisi `ADMIN_KOMISI` | selling | ***no source*** — the platform does not itemise them; they stay inside its balance ([hidden-cost-is-left-in-the-balance](../../business/settlement/context_decision.md#hidden-cost-is-left-in-the-balance)) | `no_source`, counted 0 | — |
| Iklan `IKLAN` | selling | expense `by_kind[ADS]` + settlement types → `external_ads_fee` | by_kind[ADS] − `external_ads_fee` (negative in settlement → a positive cost) | **E** — the expense's own date · `posted_on` |
| Ongkos kirim `ONGKOS_KIRIM` | selling | (a) financial_account `FinancialAccountShippingTotal` → `amount`: the shipping posted ONLY on an account, with no Biaya record — a warehouse transfer's and a *Kami bayar* parcel's ([a-transfers-shipping-posts-as-an-expense](../../business/financial_account/context_decision.md#a-transfers-shipping-posts-as-an-expense), [the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse)) + (b) liability `LiabilityDaily` → `by_source[RETURN_INCIDENTAL_FEE 9] + [TRANSFER_FEE 10] + [CUSTOM_SHIPMENT_FEE 11]`: the courier's asks a warehouse paid at its door and bills back (a return's, a transfer's, a *Gudang bayar* parcel's) | `amount` (positive = a cost) − the three sources (payables, negative → a positive cost). **Never `INCIDENTAL_FEE` 5**: a restock's courier ask is inside the goods' landed price ([the-couriers-ask-is-in-the-unit-price](../../business/product/context_decision.md#the-couriers-ask-is-in-the-unit-price)) — HPP and Persediaan carry it | (a) **M** — the account row's Jakarta day · (b) **E** — the ledger leg's Jakarta day |
| Biaya gudang `BIAYA_GUDANG` | selling | liability `LiabilityDaily` → `by_source[ORDER_FEE 2]` | −by_source (a payable) → a positive cost | **E** — the order's placement; taken back on its cancel day |
| Gaji `GAJI` · Operasional `OPERASIONAL` | all | expense `by_kind[PAYROLL]` · `by_kind[OPERATIONAL]` | the group's spending (`groupSpending`): its net less its non-spending types — these two groups have none, so as read. **Never `total`** | **E** — the expense's own date |
| Lainnya `LAINNYA` | all | expense `by_kind[OTHER]` and `by_type` | the group's net less its four non-spending types — 14 *Piutang luar diterima* and 18 *Uang masuk lain* (Pendapatan lain-lain), 15 *Prive* and 16 *Setoran modal* (the accounts' capital: Modal — [prive-and-deposit-on-pengeluaran-are-the-accounts-capital](../../business/financial_account/context_decision.md#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)) — each `by_type` signed as `by_kind` sums it. = *Utang luar dibayar* 13 + *Uang keluar lain* 17 **+ the rows from before the types** (all spending, in `by_kind`, never in `by_type`) | **E** — the expense's own date |
| Jasa gudang `JASA_GUDANG` | warehouse | liability `LiabilityDaily` → `by_source[ORDER_FEE 2]` | +by_source (a receivable): what it EARNS — the income its daily statement shows. The courier asks it bills back (9, 10, 11) are not income | **E** — the order's placement; taken back on its cancel day |
| Stok hilang/rusak `STOK_HILANG` | warehouse, root | expense `by_kind[STOCK_LOSS 5]` (posted by inventory through the composition root's expense poster) | as read | **E** — the write-off's Jakarta day |

### Neraca — at the end of the period's last day `d`

| line | team | owning read → field(s) | sign rule (`lines.go`) | timing |
| --- | --- | --- | --- | --- |
| Kas & Bank `KAS_BANK` | all | financial_account `FinancialAccountAnalyticService.MetricData`, `metrics/financial_accounts`, SUMMARY over `[BooksStart, d]` → `closing_balance` (every account, archived and the shop's *unknown* one included) | as read: a position, from the last chunk | **M** — `occurred_at` ([a-row-counts-on-the-day-the-money-moved](../../business/financial_account/context_decision.md#a-row-counts-on-the-day-the-money-moved)); an expense on its own date ([an-expense-posts-on-its-own-day](../../business/financial_account/context_decision.md#an-expense-posts-on-its-own-day)) |
| Saldo marketplace `SALDO_MARKETPLACE` | selling | ***no source*** — the wallet is not tracked ([superseded-the-position-is-the-shortfall-not-the-wallet](../../business/settlement/context_decision.md#superseded-the-position-is-the-shortfall-not-the-wallet)) | `no_source`, counted 0 | — |
| Piutang antar tim `PIUTANG_ANTAR_TIM` | all | liability `LiabilityPositionAsOf{day: d}` → `total_receivable` | as read, positive: Σ the pairs whose last `balance_after` by the end of `d` is positive | **E** — each ledger leg's Jakarta day; a payment's on its accept |
| Piutang marketplace `PIUTANG_MARKETPLACE` | selling | settlement `OrderSettlementAwaitingAsOf{day: d}` → `total_initial_total + total_deduction_total` — *Belum cair* as it stood at the end of `d`: sold by then, not paid out by then; for an order with the marketplace's breakdown, what the marketplace will pay — its subtotal + its create deductions (the marketplace's sign; Order C 100.000 − 12.000 = 88.000, #505) | summed, positive | **E** — `posted_on` |
| Persediaan `PERSEDIAAN` | selling | inventory `InventoryAnalyticService.MetricData`, a one-day window `[d, d]`, the TEAM filter = the team as the goods' OWNER → `metrics/inventory/ready` `on_hand_value` + `InventoryAnalyticService.WarehouseTransferInTransitAsOf{team_id, day: d}` → `in_transit_value` (since #524 — the Transfer metric's in transit, moved out of that metric with [warehouse-transfer-is-the-owners-sixteen-fields](../../business/analytic/rpc_provide_decision.md#warehouse-transfer-is-the-owners-sixteen-fields); the same rule, a lost box still on the road) | on hand + in transit, both positive positions, each batch at its own landed price. A created batch is stock only from its *Terima*: at *Tiba* it is in neither read (Ready reads batches, in transit transfers) — and from its Terima Modal holds its value (below) | **E** — the stock move's day (never after today) |
| Utang antar tim `UTANG_ANTAR_TIM` | selling | liability `LiabilityPositionAsOf{day: d}` → `total_payable` — warehouse fees, product fees to owning teams, courier asks | as read, a positive magnitude | **E** — each leg's day; a payment's on its accept |
| Utang pemasok & luar `UTANG_PEMASOK` | selling | ***no source*** — a restock is paid at create and no supplier credit exists; a debt outside the system is never booked, only its payment | `no_source`, counted 0 | — |
| Utang antar tim `UTANG_ANTAR_TIM_BARANG` | warehouse, root | liability `LiabilityPositionAsOf` → `total_payable` — the goods it broke or lost | as read | **E** |
| Modal `MODAL` | all | financial_account `MetricData` over `[BooksStart, d]` → `capital` + `account_opening`; a selling team also inventory `InventoryAnalyticService.CreatedBatchValueAsOf{team_id, day: d}` → `created_value` — every created batch received by the end of `d`, at its value at *Terima* (the minted units × the typed price, corrected by its Koreksi Jumlah Terima; a unit its Terima claimed for an open loss went back to its old batch and is not here) ([the-selling-owner-creates-a-batch](../../business/inventory/batch_decision.md#the-selling-owner-creates-a-batch), point 3) | `capital` (setoran +, prive −) + the accounts' opening deposits + the created batches' value — **read, never derived** (B, derive it, was refused: the Neraca would always balance and the check would be lost). ⚠ Not expense's `ExpenseTotals.capital`, which is signed the other way | **M** · the created batches **E** — the Terima's stock day, the one Persediaan takes them on |
| Laba ditahan `LABA_DITAHAN` | all | **computed by this read**, never by the page: previous = the Laba Bersih of `[BooksStart, previous.from − 1]`; current = that + the previous period's Laba Bersih (the periods are contiguous, so one extra window covers both) | as computed; may be negative | the Laba Rugi lines' own |
| Laba periode ini `LABA_PERIODE_INI` | all | the same period's Laba Bersih | as computed | the Laba Rugi lines' own |

### No source yet

Drawn, marked *belum ada sumber*, sent with `no_source` and counted 0 in every total — never left out silently:
**Admin & komisi**, **Saldo marketplace**, **Utang pemasok & luar** (all selling). Not lines, but not read either: a
refund a supplier owes (restock resolutions are rows only), a restock paid but not yet received, a selling team's sample
or revaluation write-down (rows only, in inventory's daily stock changes), and a sale counted on its *completion* (every
money read counts it at placement).

## Why a Neraca can show a Selisih

**Selisih = Jumlah Aset − (Jumlah Kewajiban + Jumlah Ekuitas)** — positive when Aset is over. The Neraca is shown with it,
never withheld and never hidden in Modal
([a-neraca-that-does-not-balance-shows-its-selisih](../../business/financial_report/context_decision.md#a-neraca-that-does-not-balance-shows-its-selisih)).
The sides need not meet because no central book posts both halves of one act: each service books its own half in its
own transaction, on its own date basis, and nothing ties the halves together but a broker event whose publish is trusted
with no outbox ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted)).
These are the pieces a gap is made of — **read from the code, not measured on data**. The sign is the Selisih's when the
case happens alone.

| case | what happens | Selisih |
| --- | --- | --- |
| **Opening balances** | An account's opening balance is money held before the account existed ([an-account-opens-with-a-log-row](../../business/financial_account/context_decision.md#an-account-opens-with-a-log-row)). Modal reads `account_opening`, so it **opens no gap** on its own. What still does is a position that came into the books with no money side: goods counted in (below), a debt or a receivable from outside the system (below) | — |
| **Created batches** | Goods the selling Owner brings in move no account. Modal reads each created batch's value at its *Terima* (`CreatedBatchValueAsOf`) on the day Persediaan takes it, so it **opens no gap**: before its Terima neither moves; after it both rise by the minted value; units its Terima claimed for an open loss come back into Persediaan as Piutang antar tim falls by the debt given back. A later Koreksi Harga, sale or loss moves Persediaan as on any batch (the rows above and below). A received-count correction of a created batch after its Terima (Koreksi Jumlah Terima) fixes the Terima's own count, so Modal moves with Persediaan by the corrected units (⚠ the parent's reading of *value at its Terima*, #560) | — |
| **The marketplace wallet is not read** | Saldo marketplace has no source. A paid-out order leaves Piutang marketplace on its payout's posted day, and its money sits in the platform's wallet until a withdrawal reaches Kas ([revenue-stays-in-settlement](../../business/financial_account/context_decision.md#revenue-stays-in-settlement)). Until then Aset is short by the wallet's balance | − |
| **A sale counted on placement, its cash on settlement** | Penjualan counts when the order is placed (`posted_on`), and Piutang marketplace now holds that sale as of any past day (`OrderSettlementAwaitingAsOf`) until its payout — so the two meet. What is left is the payout's money in the unread wallet (the row above), and a lag: Penjualan comes from settlement's metric fold (its figures trail their posts by the broker's delivery — `as_of_unix`), Piutang marketplace from the logs, so a sale posted but not yet folded is in Aset and not yet in Laba | + while the fold lags |
| **Hidden costs** | Admin and commission are not itemised ([hidden-cost-is-left-in-the-balance](../../business/settlement/context_decision.md#hidden-cost-is-left-in-the-balance)). Laba counts the whole sale less only the named fees; what reaches the wallet, and then Kas, is less by the hidden cost. This one does not wear off. An order pushed WITH the marketplace's breakdown names them (#504): Penjualan counts its subtotal and Biaya marketplace its deductions, so it leaves no hidden cost — and while it awaits its payout, Piutang marketplace holds the total the marketplace will pay (#505: its subtotal + its deductions), so its two sides meet | − |
| **Different date bases** | Each line has its own day (the source map's timing). A base that differs between two lines opens no gap when both halves of ONE act share it — Penjualan and Piutang marketplace both on `posted_on`; HPP and Persediaan both at the take on placement ([an-order-is-costed-at-what-leaves-the-shelf](../../business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf)); a fee and its Utang one ledger leg; an expense and its account row both on the expense's own date — it only moves a figure between periods. A gap opens while an act's two halves sit on either side of the period's end: an event still in flight, or lost (no outbox), leaves one half booked. A withdrawal sits in settlement on `posted_on` and in Kas on its `occurred_on` — moot while the wallet is unread | either |
| **Restocks in flight** | Kas drops by the whole restock — goods and shipping — at its **create** ([`restock_payment_listener.go`](../../../backend/services/financial_account_service/financial_account_v1/restock_payment_listener.go)); Persediaan rises only at its **accept**. Until then Aset is short. A cancel without the money back, or a box lost on the way and never refunded, leaves Kas gone and no Beban line for good; a refund owed by the supplier has no source ([a-restock-problem-is-settled-by-resolution-rows](../../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows)) | − |
| **Stock value with no money side** | Persediaan moves alone on a sample ([a-sample-is-a-stock-out-at-batch-value](../../business/inventory/transaction_decision.md#a-sample-is-a-stock-out-at-batch-value), −), a revaluation ([the-owning-team-revalues-with-a-reason](../../business/inventory/context_decision.md#the-owning-team-revalues-with-a-reason), either), an opname surplus beyond the losses it claims back ([a-surplus-claims-a-lost-unit-first](../../business/inventory/opname_decision.md#a-surplus-claims-a-lost-unit-first), +). And a **short or broken return**: HPP takes back the whole order's goods cost on its return's arrival, but only the sound units go back on the shelf — the broken and the missing are thrown away at the door, the selling team's, with no Beban line ([a-short-return-is-missing-at-the-door](../../business/inventory/return_decision.md#a-short-return-is-missing-at-the-door), [a-broken-returned-unit-is-thrown-away-at-the-door](../../business/inventory/return_decision.md#a-broken-returned-unit-is-thrown-away-at-the-door)) | either; a short return − |
| **Goods sold for another team** | When a seller's order takes an owning team's goods, the OWNER's Persediaan drops by their batches' value and its Piutang antar tim rises by the product fee — the frozen line totals, markup included ([the-ledger-charges-the-frozen-line-total](../../technical/balance/team_balance_design_decision.md#the-ledger-charges-the-frozen-line-total)). No Laba Rugi line reads `PRODUCT_FEE`, so the owner's margin stands in Aset with no Ekuitas side. The seller's side meets (HPP against the Utang) | + (the owner) |
| **Account-only expenses** | A transfer's and a *Kami bayar* parcel's shipping post on the account with no Biaya record. Ongkos kirim (a) reads them, so they **open no gap**. ⚠ Except the rows the expense listener posted between 2026-11-04 and 2026-11-22, before financial_account's `expense_id` marker existed: they kept `expense_id = 0` (no backfill), so Ongkos kirim counts them AND their Biaya group does — Laba is lowered twice for one Kas movement | + |
| **Reconcile adjustments** | An adjustment is money nobody recorded ([adjustment-is-for-reconciling-only](../../business/financial_account/context_decision.md#adjustment-is-for-reconciling-only)) — it moves Kas only. Often it is the other half of a case here (the warehouse's courier outlays, below), which it closes | either |
| **Team payments** | A team payment posts on **accept** ([a-team-payment-posts-on-accept](../../business/financial_account/context_decision.md#a-team-payment-posts-on-accept)): the payer's Kas and Utang drop together, the creditor's Kas rises and its Piutang falls — they meet. But if the money left the bank earlier and the account was reconciled before the accept, the adjustment and the `team_payment` row count it twice | − (payer) · + (creditor) |
| **Debts outside the system** | Utang pemasok & luar has no source. *Utang luar dibayar* (13) is spending — repaying a debt lowers Laba instead of an Utang; *Piutang luar diterima* (14) is Pendapatan lain-lain — collecting raises Laba instead of lowering a Piutang. The Neraca still meets on those rows (Laba carries what Utang or Piutang should), but where the borrowed or collected money first came in or left with no side at all — an adjustment — the gap stays | either |
| **Warehouse — courier asks** | It pays the courier at its door from its own cash and bills the selling team: Piutang antar tim rises. No listener posts that outlay from its account, so Kas stays too high until a reconcile adjustment takes it out. Recorded as a Biaya expense instead, Kas is right but Beban counts a cost that comes back as a receivable — the same gap | + |
| **Warehouse — a write-off on one side only** | The payable for goods it broke or lost posts in the stock transaction; the Stok hilang expense is best-effort AFTER the commit (`_ =` in [`stock_adjust.go`](../../../backend/services/inventory_service/inventory_v1/stock_adjust.go) and [`opname_session_finalize.go`](../../../backend/services/inventory_service/inventory_v1/opname_session_finalize.go)). A failed write leaves Utang with no Beban | − |
| **Warehouse — a found unit** | The find reverses the liability (`FOUND`), never the expense: Utang falls with no Ekuitas side | + |

**What a Selisih would mostly show.** On a selling team: the unread wallet and the hidden cost, then restocks in flight,
stock moved with no money side and reconcile adjustments. On a warehouse: the courier outlays not yet reconciled. The
accounts' opening balances are not part of it — Modal reads them.

## Performance

Measured 2026-12-14 through the REAL wired service — the seven adapters over the owning services' in-process handlers,
on the committing pool — by
[`financial_report_perf_test.go`](../../../backend/cmd/app_development/financial_report_perf_test.go) (`-tags perfaudit`,
its own database). Seed: a year of one busy selling team and one busy warehouse in every source, at the sources' own
perf-test volumes, other teams beside them — 4.67 M rows (settlement 434 704 log rows over 200 000 orders; 120 426 orders
and 686 436 timeline rows; 575 000 ledger legs; 548 000 expense rows; 50 000 account log rows; 1 460 000 stock-change
rows). Warm, median of 5. *Statements* = every SQL statement the read's sources sent.

| read | team | grain | wall | statements | source calls | slowest source |
| --- | --- | --- | --- | --- | --- | --- |
| `FinancialReportIncomeStatement` | selling | MONTHLY | 261 ms (190 ms in a second run) | 35 | 12 | settlement `MetricData`, this month — 251 ms |
| `FinancialReportIncomeStatement` | selling | YEARLY | 2.18 s | 34 | 12 | `OrderGoodsCostTotal`, this year — 2.14 s |
| `FinancialReportBalanceSheet` | selling | MONTHLY | 5.11 s | 66 | 23 | `ExpenseDaily`, the books' start → the month before last — 3.51 s |
| `FinancialReportBalanceSheet` | selling | YEARLY | 6.66 s | 61 | 23 | `OrderSettlementAwaitingAsOf`, the year's end — 3.41 s |
| `FinancialReportIncomeStatement` | warehouse | MONTHLY | 81 ms | 23 | 6 | the accounts' summary, the books' start → the month's end — 69 ms |
| `FinancialReportIncomeStatement` | warehouse | YEARLY | 90 ms | 22 | 6 | `ExpenseDaily`, this year — 66 ms |
| `FinancialReportBalanceSheet` | warehouse | MONTHLY | 1.50 s (1.0–1.9 s across runs) | 28 | 10 | `ExpenseDaily` / `LiabilityDaily`, the books' start → the month before last — ≈ 1.0–1.8 s |
| `FinancialReportBalanceSheet` | warehouse | YEARLY | 895 ms | 27 | 10 | `ExpenseDaily`, the books' start → the year before last — 971 ms |
| `FinancialReportIncomeStatement` | selling | DAILY (a past day · today) | 225 · 259 ms | 35 | 12 | settlement `MetricData`, the day — 200–231 ms |
| `FinancialReportBalanceSheet` | selling | DAILY | 6.43 · 6.35 s | 66 | 23 | `ExpenseDaily`, the books' start → the day before last — 4.3 s |
| `FinancialReportIncomeStatement` | warehouse | DAILY | 91 · 100 ms | 23 | 6 | the accounts' summary, the books' start → the day — 80–97 ms |
| `FinancialReportBalanceSheet` | warehouse | DAILY | 1.22 · 1.31 s | 28 | 10 | `LiabilityDaily`, the books' start → the day before last — 1.2–1.3 s |

The DAILY rows (#455) were measured on 2026-12-15 beside a live tester run — that run's month read 318 ms · 7.30 s
(selling) and 93 ms · 1.66 s (warehouse), above the 12-14 figures. A day costs what a month does: the same statements and
source calls, the Neraca's long Laba ditahan window from the books' start dominating.

**Verdict: 🔴 HEAVY** for a busy selling team, both reads — past the 150 ms wall, a source past 50 ms, more than 5
statements. The warehouse's Laba Rugi is fast (81–90 ms); its Neraca is heavy (0.9–1.5 s) on the long Laba ditahan
window. Written up in [`FinancialReportIncomeStatement.md`](../../../audits/services/financial_report_service/performances/FinancialReportIncomeStatement.md) and
[`FinancialReportBalanceSheet.md`](../../../audits/services/financial_report_service/performances/FinancialReportBalanceSheet.md). The wall is the slowest sources, each audited in its own service:
[`OrderGoodsCostTotal`](../../../audits/services/selling_service/performances/OrderGoodsCostTotal.md) and
[`OrderSettlementAwaitingAsOf`](../../../audits/services/settlement_service/performances/OrderSettlementAwaitingAsOf.md)
(both HEAVY), settlement's metrics, and `ExpenseDaily` / `LiabilityDaily` over the long window from `BooksStart`.

| | |
| --- | --- |
| the cap | `sourcesInFlight` is the smallest cap whose wall stayed within ~10 % of the uncapped one on every read (the sweep, uncapped down to serial, is in its comment in `sources.go`). Fewer calls at once also queue less on the database: on a selling team's Neraca for a year the sources' summed time fell from 57.2 s uncapped to 19.9 s. A warehouse (6–10 sources) is unchanged or faster capped |
| `OrderGoodsCostTotal`'s plan | pinned in its own transaction (`SET LOCAL plan_cache_mode = force_custom_plan`, `jit = off`): on its own perf test a year 462 → 151 ms, the long window 574 → 226 ms, a month 55 → 79 ms (the month's generic plan was the cheap one). In the report's seed it is I/O-bound beside the other sources: serially 2.02 → 1.36 s a year, 2.21 → 1.56 s the long window |
| concurrency | no `san_race` audit: both RPCs write nothing. The fan-out itself runs under `go test -race` (`financial_report_fanout_race_test.go`) |
