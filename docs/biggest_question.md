# The 7 Biggest Questions

Every open question in every `_clarify.md`, rolled up to the seven that block the most.

> **Derived file — regenerate, never hand-edit.** Same rule as a `state_report`. The open SET comes
> from `*_clarify.md` only, never from `*_decision.md`, so an answered question leaves here the moment
> it is recorded. Rebuild it whenever any `_clarify.md` changes.
>
> ⚠ **But the RANK is checked against the code, not only against the docs.** A rebuild that reads the
> clarify files alone cannot see that a question has been overtaken by what shipped. Before ranking a row,
> open the file it is about.
>
> **Ranked by what is BLOCKED**, not by how interesting the question is — a question that stops a
> lifecycle pass outranks one that merely matters. Several rows below are **one question asked in several
> docs**, and merging those is most of what this file is for.

**13 open questions across 46 files** on `thoni` — all thirteen are stock_thoni's; `backup/inventory` itself is at **0** across 41. The per-file counts are at the bottom.

🔄 *(2026-12-18)* `adjustment_flow_clarify.md` added with 1 question, [harga-dari-catatan-hilang](business/stock_thoni/adjustment_flow_clarify.md#harga-dari-catatan-hilang) — not ranked: the server already answers it one way and nothing waits on it.

🔄 *(2026-11-12)* **Merged into `thoni` again.** `backup/inventory` closed every question it had (0 across 41). `thoni` adds stock_thoni's four clarify files — `context_clarify.md` 11, `restock_flow_clarify.md` 1, `order_creation_provide_clarify.md` 0, `rack_flow_clarify.md` 0 — so **12** across **45**. None is ranked into the seven: the restock + rack slice they could block is being built against [mulai-dari-restock-dan-rak](business/stock_thoni/context_decision.md#mulai-dari-restock-dan-rak), and none of the twelve is about restock or racks except `penerimaan-tidak-mengabari-supplier`, which does not stop a screen.

▼ *(2026-11-03)* **0**: opname Q31 closed — an archived product held here can be picked
([an-archived-product-held-here-can-be-picked](business/inventory/opname_decision.md#an-archived-product-held-here-can-be-picked)), as recommended. **Every question is answered.** Net −1.

▲ *(2026-11-03)* **+1**: [opname Q31](business/inventory/opname_clarify.md#question) — an archived product this warehouse
holds, raised by building [a-warehouse-picks-only-what-it-has-held](business/inventory/opname_decision.md#a-warehouse-picks-only-what-it-has-held).

*(Answered in chat, as recommended — the row above.)*

▼ *(2026-11-03)* **0**: the last, opname Q30, closed — Found Stock sits after Stock Opname with its count
([found-stock-sits-after-stock-opname-with-its-count](business/inventory/opname_decision.md#found-stock-sits-after-stock-opname-with-its-count)), as recommended. ⛔ Not built. **Every question is answered.** Net −1.

▼ *(2026-11-03)* **1**: the old #1, opname Q28, closed — the reporter may withdraw their found
([the-reporter-may-withdraw-their-found](business/inventory/opname_decision.md#the-reporter-may-withdraw-their-found)), as recommended. ⛔ Not built. Net −1.

▼ *(2026-11-03)* **2**: the old #1, opname Q29, closed — a found never stocked here is refused at the report
([a-found-never-stocked-here-is-refused-at-the-report](business/inventory/opname_decision.md#a-found-never-stocked-here-is-refused-at-the-report)), as recommended. ⛔ Not built. Net −1.

▼ *(2026-11-03)* **3**: the old #1, opname Q27, closed — staff may report a found
([staff-may-report-a-found](business/inventory/opname_decision.md#staff-may-report-a-found)), as recommended. ⛔ Not built. Net −1.

▼ *(2026-11-03)* **4**: the old #1, opname Q26, closed — a count settles the found it counted
([a-count-settles-the-found-it-counted](business/inventory/opname_decision.md#a-count-settles-the-found-it-counted)), as recommended. ⛔ Not built. Net −1.

▲ *(2026-11-03)* **+5** *(0 left — all answered, above)*, all in [the stock count](business/inventory/opname_clarify.md#question), raised by the Storybook
prototype of [an-adjust-found-waits-for-the-owner-or-admin](business/inventory/opname_decision.md#an-adjust-found-waits-for-the-owner-or-admin). Its design is accepted ([the-found-stock-prototype-is-accepted](business/inventory/opname_decision.md#the-found-stock-prototype-is-accepted)); they block
only how parts of its backend step behave — each is built the safe way meanwhile.

*(The five were answered in chat, Q26 to Q30, each as recommended — the rows above.)*

▼ *(2026-11-03)* **0**: the last, opname Q25, closed — a rack a count holds cannot be deleted
([a-rack-a-count-holds-cannot-be-deleted](business/inventory/opname_decision.md#a-rack-a-count-holds-cannot-be-deleted)), as recommended. ⛔ Not built. **Every question is
answered.** Decided today and not built: [a-lock-stops-sales-and-cancels-too](business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too) ·
[an-adjust-found-waits-for-the-owner-or-admin](business/inventory/opname_decision.md#an-adjust-found-waits-for-the-owner-or-admin) · [a-rack-a-count-holds-cannot-be-deleted](business/inventory/opname_decision.md#a-rack-a-count-holds-cannot-be-deleted). Net −1.
🔄 *(2026-11-03, later)* Built: a-lock-stops-sales-and-cancels-too and a-rack-a-count-holds-cannot-be-deleted. Left: an-adjust-found-waits-for-the-owner-or-admin, which needs its Storybook prototype and your design
accept first ([design-accept-blocks](development_lifecycle_decision.md#design-accept-blocks)).

▼ *(2026-11-03)* **1**: the old #1, opname Q23, closed — a count that moves no money is still finalized by a non-counter
([a-quiet-count-is-finalized-by-a-non-counter](business/inventory/opname_decision.md#a-quiet-count-is-finalized-by-a-non-counter)), as recommended, after *"Explain more q23"*. Already built. Net −1.

▼ *(2026-11-03)* **2**: the old #1, opname Q22, closed — an Adjust found is a claim the Owner or Admin approves
([an-adjust-found-waits-for-the-owner-or-admin](business/inventory/opname_decision.md#an-adjust-found-waits-for-the-owner-or-admin)), as recommended; it confirms
[an-adjustment-writes-the-same-problem-row](business/inventory/opname_decision.md#an-adjustment-writes-the-same-problem-row). ⛔ Not built. Net −1.

▼ *(2026-11-03)* **3**: the old #1, opname Q24, closed — a count stops the sale and the cancel too
([a-lock-stops-sales-and-cancels-too](business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)), **against my recommendation** to correct each count by the
movements since it. It reverses the sales half of [superseded-a-lock-stops-units-moving-not-sales](business/inventory/opname_decision.md#superseded-a-lock-stops-units-moving-not-sales). ⛔ Not built.
The rest move up one. Net −1.

▲ *(2026-11-02)* **+4**, all in [the stock count](business/inventory/opname_clarify.md#question), raised by building it after your design accept. None blocks the
count — each was built the safe way — but each changes what it does.

▼ *(2026-11-02, a build pass — no question opened or closed)* Built since the lines below were written, so their
*⛔ Not built* is history: the expense correction, the replay lock lease, the one-year cap, *as of*, product archive and
delete, the product code, the warehouse profile move, closures and the closed-day warning, the recount write-off, the
payment request, the MCP, the override stamp and the admin team's read-only monitoring. Then, on your answers the same day, the return accept (before its stock half) and the finished stock count. Nothing
decided is left unbuilt. Net 0.

▼ *(2026-11-02)* **0**: the overtaken list, closed in one answer — all 16 confirmed and recorded as 13 decisions
(two pairs were one question asked twice): [each-developer-works-on-their-own-branch](business/project/member_decision.md#each-developer-works-on-their-own-branch) ·
[the-workflow-lives-in-the-development-lifecycle](technical/development/workflow_decision.md#the-workflow-lives-in-the-development-lifecycle) · [an-operating-cost-never-moves-a-team-balance](business/balance/context_decision.md#an-operating-cost-never-moves-a-team-balance) ·
[an-orders-warehouse-fee-is-read-on-the-order](business/balance/context_decision.md#an-orders-warehouse-fee-is-read-on-the-order) · [an-operating-cost-is-an-expense-row](technical/cost/design_decision.md#an-operating-cost-is-an-expense-row) ·
[a-cancel-reverses-the-live-sale](business/settlement/context_decision.md#a-cancel-reverses-the-live-sale) · [wderror-is-refused-like-any-unmapped-type](technical/packages/excel_readers/context_decision.md#wderror-is-refused-like-any-unmapped-type) ·
[a-label-is-read-from-a-pdf-only](technical/packages/receipt_readers/context_decision.md#a-label-is-read-from-a-pdf-only) · [the-shared-lock-is-cross-locked](business/product/context_decision.md#the-shared-lock-is-cross-locked) ·
[a-team-has-exactly-one-type](business/business_level_decision.md#a-team-has-exactly-one-type) · [placement-is-a-context-of-its-own](business/business_level_decision.md#placement-is-a-context-of-its-own) ·
[there-is-no-systems-tree](technical/architecture/context_decision.md#there-is-no-systems-tree) · [export-service-is-the-settlement-importer](technical/architecture/context_decision.md#export-service-is-the-settlement-importer).
Two stale lines found on the way are reported, not fixed: CLAUDE.md §Git workflow
([claude-md-still-sends-every-commit-to-dev](business/project/member_clarify.md#claude-md-still-sends-every-commit-to-dev)) and settlement context.md line 34
([the-doc-still-names-export-service](business/settlement/context_clarify.md#the-doc-still-names-export-service)). Net −16.

▼ *(2026-11-02)* **16**: receipt_readers Q14 closed — a reservation label's number is its order id, whatever the label
is for ([a-reservation-number-is-read-as-the-order-id](technical/packages/receipt_readers/context_decision.md#a-reservation-number-is-read-as-the-order-id)), as built. **Every question that is
really open is now answered**; what is left is the overtaken list. Net −1.

▼ *(2026-11-02)* **17**: receipt_readers Q13 closed — a picture label is read from its barcodes only, no OCR
([a-picture-label-is-read-from-its-barcodes-only](technical/packages/receipt_readers/context_decision.md#a-picture-label-is-read-from-its-barcodes-only)), as built. #1 is now Q14 alone. Net −1.

▼ *(2026-11-02)* **18**: the old #1, receipt_readers Q8, Q9 and Q10, closed in one answer, all as built — the phone is
the recipient's, never the sender's ([the-phone-is-the-recipients-never-the-senders](technical/packages/receipt_readers/context_decision.md#the-phone-is-the-recipients-never-the-senders)), a
masked value comes back empty ([a-masked-value-comes-back-empty](technical/packages/receipt_readers/context_decision.md#a-masked-value-comes-back-empty)), the address
is one string ([the-address-is-one-string-joined-by-spaces](technical/packages/receipt_readers/context_decision.md#the-address-is-one-string-joined-by-spaces)). Two rows are left. Net −3.

▼ *(2026-11-02)* **21**: the old #1, settlement analytic Q9, closed — a take rate ranks only the keys that sold at least
Rp 1.000.000 in the range ([a-take-rate-ranks-above-one-million-of-sales](business/settlement/context_decision.md#a-take-rate-ranks-above-one-million-of-sales)), as recommended, not built yet.
Three rows are left. Net −1.

▼ *(2026-11-02)* **22**: the old #1, excel_readers Q5, closed — `san_excel_readers` keeps its name and reads settlement
files only ([the-package-keeps-its-name-and-reads-settlements](technical/packages/excel_readers/context_decision.md#the-package-keeps-its-name-and-reads-settlements)),
against my earlier rename. Four rows are left. Net −1.

▼ *(2026-11-02)* **23**: the old #1, receipt_readers Q11, closed — a KiriminAja label fills no order id; its `OID-…`
is the aggregator's ([a-kiriminaja-label-leaves-the-order-id-empty](technical/packages/receipt_readers/context_decision.md#a-kiriminaja-label-leaves-the-order-id-empty)),
as recommended and as built. Five rows are left. Net −1.

▼ *(2026-11-02)* **24**: the old #1, member Q3 and Q4, closed with Q2 — on each branch its developer decides everything:
Heri on `backup/inventory`, Toni on `thoni` ([each-branch-decides-its-own-design](business/project/member_decision.md#each-branch-decides-its-own-design)).
Which design reaches `main` is left aside, not asked: *"im active develop on this branch"*. Member Q2 leaves the overtaken
list. Six rows are left. Net −3.

▼ *(2026-11-02)* **27**: the old #1, balance Q7, closed — no outsider is ever owed: a supplier is paid at the restock,
a courier at the door, and a monthly courier bill *"not happen"*
([no-outsider-is-owed-in-the-system](business/balance/context_decision.md#no-outsider-is-owed-in-the-system)). The
rest move up one; the overtaken list itself becomes #7. Net −1.

▼ *(2026-11-02)* **28**: the old #1, receipt_readers Q1, closed — `jnttest.pdf` is a TikTok J&T Express label
([jnttest-is-a-tiktok-jnt-express-label](technical/packages/receipt_readers/context_decision.md#jnttest-is-a-tiktok-jnt-express-label)),
as recommended. The rest move up one; receipt_readers Q13 and Q14 enter at #7 — **every open question that is not in
the overtaken list is now in the seven.** Net −1.

▼ *(2026-10-31)* **29**: the old #1, balance Q6, closed — a creditor may send a payment request, a notice that posts
nothing and blocks nothing ([a-creditor-may-request-payment](business/balance/context_decision.md#a-creditor-may-request-payment)),
as recommended. ⛔ Not built. The rest move up one; receipt_readers Q8–Q10 enter together at #7. Net −1.

▼ *(2026-10-31)* **30**: the old #1, the warehouse's *Whats Not*, closed — it owns the profile, the closures and the
fee; stock, money owed, members and orders are not its job
([the-warehouse-service-owns-the-profile-and-the-fee](business/teams/warehouse/context_decision.md#the-warehouse-service-owns-the-profile-and-the-fee)),
as recommended. One contradiction: your §Responsbility 1 still says *manage warehouse teams*. **The warehouse context
has no open question.** The rest move up one; settlement's take rate enters at #7. Net −1.

▼ *(2026-10-31)* **31**: the old #1, architecture Q10, closed — the balance service is `liability_service`, as built
([the-balance-service-is-liability-service](technical/architecture/context_decision.md#the-balance-service-is-liability-service)),
as recommended. One contradiction: your list's line 7 still says `balance_service`. The rest move up one;
excel_readers Q5 enters at #7. Net −1.

▼ *(2026-10-31)* **32**: the old #1, product Q7, closed — the field is `product_code`, composed on write as
`<team_code>-<the team's part>`, globally unique; `sku` goes
([the-field-is-product-code-composed-on-write](business/product/context_decision.md#the-field-is-product-code-composed-on-write)),
as recommended. ⛔ Not built. The rest move up one; receipt_readers Q11 enters at #7. Net −1.

🔄 *(2026-10-31)* **33**: the screen now says *Product code* (*Kode produk*), never "SKU"
([the-screen-says-product-code](technical/frontend/products_decision.md#the-screen-says-product-code)) — built. Product Q7
narrows to the field itself and stays #1. Net zero.

▼ *(2026-10-31)* **33**: the old #1, two buildings, closed — one warehouse team is one building; a second site is a
second team ([one-warehouse-team-is-one-building](business/teams/warehouse/context_decision.md#one-warehouse-team-is-one-building)),
as recommended; nothing changes. The rest move up one; member Q3 and Q4 enter together at #7. Net −1.

▼ *(2026-10-31)* **34**: the old #1, balance Q4, closed — the return half is in scope: at the return accept the
warehouse person may enter the courier's ask, optional, posted like the restock's
([a-return-may-carry-the-couriers-ask](business/balance/context_decision.md#a-return-may-carry-the-couriers-ask)),
against my *later* — *"courrier rarely ask"*. ⛔ Not built. The rest move up one; balance Q7 enters at #7. Net −1.

▼ *(2026-10-31)* **35**: the old #1, receipt_readers Q17, closed — a label that disagrees with the typed resi only
warns at submit, and the five mismatched samples are not investigated, for now
([a-receipt-mismatch-is-only-a-warning](technical/packages/receipt_readers/context_decision.md#a-receipt-mismatch-is-only-a-warning)).
Nothing to build. The rest move up one; receipt_readers Q1 enters at #7. Net −1.

▼ *(2026-10-31)* **36**: the old #1, member Q1's riders, closed — `category` goes with Products, `team` with Users &
Roles ([category-goes-with-products-and-team-with-users](business/project/member_decision.md#category-goes-with-products-and-team-with-users)),
as recommended. Member Q1 is closed in both halves. The rest move up one; balance Q6 enters at #7. Net −1.

▼ *(2026-10-31)* **37**: the old #1, settlement Q2, closed — problem funding is whatever the platform pays, under its
own label; no type of its own and no claim screen ([problem-funding-is-what-the-platform-pays](business/settlement/context_decision.md#problem-funding-is-what-the-platform-pays)),
as recommended, after *"tell more"* — which corrected my claim that your worked example was stale: for Shopee it is
right. Nothing to build. The rest move up one; the warehouse's *Whats Not* enters at #7. Net −1.

▼ *(2026-10-31)* **38**: the old #1, the as-of question, closed — every money metric says *as of* the newest event its
service has folded ([a-money-metric-says-as-of-when](business/analytic/rpc_provide_decision.md#a-money-metric-says-as-of-when)),
as recommended, after *"tell more"* — which corrected my claim that it tells a quiet day from a stuck fold: it cannot.
⛔ Not built. **rpc_provide has no open question.** The rest move up one; architecture Q10 enters at #7. Net −1.

▼ *(2026-10-31)* **39**: the old #1, product Q4, closed — a lock stops new orders only; an order already placed goes on
([a-lock-stops-new-orders-only](business/product/context_decision.md#a-lock-stops-new-orders-only)), as recommended;
nothing changes. The rest move up one; product Q7 enters at #7. Net −1.

▼ *(2026-10-31)* **40**: the old #1, architecture Q8, closed — region_service stays its own service
([region-stays-its-own-service](technical/architecture/context_decision.md#region-stays-its-own-service)), as
recommended; nothing changes. The rest move up one; one warehouse team, two sites, enters at #7. Net −1.

▼ *(2026-10-31)* **41**: the old #1, one-off closures, closed — a warehouse keeps a list of closures, a date range and a
reason, read by the closed-day warning ([a-warehouse-records-its-holidays](business/teams/warehouse/context_decision.md#a-warehouse-records-its-holidays)),
as recommended. ⛔ Not built. The rest move up one; balance Q4 enters at #7. Net −1.

▼ *(2026-10-31)* **42**: the old #1, mcp Q7, closed — buyer data reaches the agent, nothing cleared: *"its company
system"* ([buyer-data-reaches-the-agent](business/mcp/context_decision.md#buyer-data-reaches-the-agent)), against my
clearing; the personal-data exposure is recorded as the accepted cost. **mcp has no open question** — every one of
Q3–Q8 answered today, and the next MCP pass can start. The rest move up one; receipt_readers Q17 enters at #7. Net −1.

🔄 *(2026-10-31)* **43**: mcp Q6 closed — the agent reads through the metric pattern, plus a product search, an order by
its ref and the balance positions ([the-agent-reads-through-the-metric-pattern](business/mcp/context_decision.md#the-agent-reads-through-the-metric-pattern)),
as recommended. #1 is now mcp Q7, the last MCP question. Net −1.

🔄 *(2026-10-31)* **44**: mcp Q5 closed — the owner and admin connect an agent; CS and staff once the owner turns it on
([the-owner-decides-who-connects-an-agent](business/mcp/context_decision.md#the-owner-decides-who-connects-an-agent)),
as recommended. #1 stays, now two questions. Net −1.

🔄 *(2026-10-31)* **45**: mcp Q4 closed — root's agent keeps the bypass and reads every team; everyone else's reads one
([a-roots-agent-reads-every-team](business/mcp/context_decision.md#a-roots-agent-reads-every-team)), against my no-bypass.
#1 stays, now three questions. Net −1.

🔄 *(2026-10-31)* **46**: mcp Q3 closed — the login mints the agent its own credential: named, one team, 90 days, revoked
on its own ([an-agent-gets-its-own-team-credential](business/mcp/context_decision.md#an-agent-gets-its-own-team-credential)),
as recommended. ⛔ Not built. #1 stays, now four questions. Net −1.

▼ *(2026-10-31)* **47**: the old #1, business_level Q5, closed — *transparency accounting* is one claim: every charge a
team bears shows its cause, its frozen amount and who recorded it, never overwritten
([transparency-is-every-charge-traceable](business/business_level_decision.md#transparency-is-every-charge-traceable)),
as recommended. The team balance meets it today; the expense correction is the known gap. A new decision file,
[business_level_decision.md](business/business_level_decision.md). The rest move up one; member Q1's two riders enter
at #7. Net −1.

▼ *(2026-10-31)* **48**: the old #1, the three confirmations of the temporary Adjust port, withdrawn — after your *"why
not direct to finished design ?"*, the port is not refined further and the next inventory pass builds the finished
stock count ([the-finished-count-comes-next-not-a-refined-port](business/inventory/adjustment_decision.md#the-finished-count-comes-next-not-a-refined-port)):
your design accept of the count prototype, then the stock-problem register. **adjustment has no open question.** Also
found: retiring `ledger` leaves your settlement doc posting to the retired book — one contradiction there. The rest
move up one; settlement Q2 enters at #7. Net −3.

▼ *(2026-10-31)* **51**: the old #1, who owns `ledger`, answered by retiring it — no central book; every service keeps
its own ledger and serves its own metrics ([ledger-is-retired-as-a-context](business/project/member_decision.md#ledger-is-retired-as-a-context)),
as recommended. Ledger Q5 closed with the book (it leaves the overtaken list); ledger Q7 moved to the metric pattern
and enters at #7. Member Q1 stays open, narrowed to its two riders — who owns `category` and `team`. One contradiction:
your ledger/context.md still draws the book. **ledger has no open question.** Net −1.

▼ *(2026-10-31)* **52**: the old #1, supplier Q19, closed — a metric reads at most 366 days, on every metric of every
service, and a request with no range is refused too
([a-metric-reads-at-most-a-year](business/analytic/rpc_provide_decision.md#a-metric-reads-at-most-a-year)), recorded
with the metric pattern, as recommended. ⛔ Not built. **supplier has no open question.** The rest move up one;
product Q4 enters at #7. Net −1.

▼ *(2026-10-31)* **53**: the old #1, product Q8, closed and **built** — the four product writes drop the warehouse
roles; no team-type read, because a selling role exists only in a selling team
([the-product-writes-drop-the-warehouse-roles](business/product/context_decision.md#the-product-writes-drop-the-warehouse-roles)).
Checking it found the narrowing decided 2026-09-12 had never been built — a warehouse owner could create a product.
Pinned by `TestProductWrites_AreTheSellingTeamsAlone`. The rest move up one; architecture Q8 enters at #7. Net −1.

▼ *(2026-10-31)* **54**: the old #1, the non-cash payment — balance Q3 and team balance Q2 — closed as one: a payment
always moves money between accounts, with proof — a bank transfer, a wallet transfer or cash from a cash box — never
goods, and no netting method, because the pair balance already nets
([a-payment-always-moves-money](business/balance/context_decision.md#a-payment-always-moves-money)). My `offset` was
wrong. Nothing to build. **team balance has no open question.** The rest move up one; one-off closures enter at #7.
Net −2.

▼ *(2026-10-31)* **56**: the old #1, mcp Q8, closed — C: our server hosts the MCP at a public URL behind an OAuth login,
and the shipped app goes ([our-server-hosts-the-mcp](business/mcp/context_decision.md#our-server-hosts-the-mcp)),
as recommended; it supersedes the local-app decision. Q3's recommendation moved with it (the login mints the
credential). One contradiction: your context.md still ships a local app. ⛔ Not built. The rest move up one; the MCP's
five remaining questions enter together at #7. Net −1.

▼ *(2026-10-31)* **57**: the old #1, product Q9, closed — a product has exactly one category
([a-product-has-one-category](business/product/context_decision.md#a-product-has-one-category)), reversing your
*"categories is plural"*; the link table is cancelled and the built `category_id` stands. One contradiction: your
field list still says `categories`. Nothing to build. The rest move up one; business_level Q5 enters at #7. Net −1.

▼ *(2026-10-31)* **58**: the old #1, adjustment Q2, closed — a recount shortfall is written off and owed, as a stock
count is ([a-recount-shortfall-is-written-off-and-owed](business/inventory/adjustment_decision.md#a-recount-shortfall-is-written-off-and-owed)),
as recommended, after *"tell more"*; its contradiction is resolved. A new decision file,
[adjustment_decision.md](business/inventory/adjustment_decision.md). ⛔ Not built. The rest move up one; the context's
other three — confirmations of the port — enter together at #7. Net −1.

▼ *(2026-10-31)* **59**: the old #1, what a closed day does, closed — it warns and never refuses; the hours gate no
restock ([a-closed-day-warns-and-never-refuses](business/teams/warehouse/context_decision.md#a-closed-day-warns-and-never-refuses)),
against my own first *refuse*: a paid marketplace order must be recorded at any hour. ⛔ Not built. The rest move up
one; member Q1 enters at #7, its recommendation re-asked. Net −1.

▼ *(2026-10-31)* **60**: the old #1, the warehouse profile, closed — location and both weekly grids move whole to
`warehouse_service`; a selling team's default warehouse stays in `team_service`
([the-warehouse-profile-lives-in-warehouse-service](business/teams/warehouse/context_decision.md#the-warehouse-profile-lives-in-warehouse-service)),
as recommended. ⛔ Not built. The rest move up one; supplier Q19 enters at #7. Net −1.

▼ *(2026-10-31)* **61**: the old #1, balance Q5, closed — an entry stays disputable forever, no window
([an-entry-stays-disputable-forever](business/balance/context_decision.md#an-entry-stays-disputable-forever)), against my
window; checking it found no dispute feature anywhere, and a false `found` is bounded by the claim rule once stock
problems are built. Nothing to build. The rest move up one; product Q8 enters at #7. Net −1.

▼ *(2026-10-31)* **62**: the old #1, excel_readers Q2 (Tokopedia), closed — only Shopee and TikTok for now; a Tokopedia
order inside a TikTok file is that TikTok shop's row ([only-shopee-and-tiktok-for-now](technical/packages/excel_readers/context_decision.md#only-shopee-and-tiktok-for-now)).
Nothing to build. The rest move up one; the non-cash payment — two questions in two docs — enters at #7. Net −1.

⏸ *(2026-10-31)* **63**: the old #1, excel_readers Q7 (TikTok's 2026-09 layout), **parked by you** — it needs one period
downloaded again in the new layout, which only you can fetch. ⚠ Until then a re-imported TikTok period may book its
adjustments twice. A parked question is not counted. The rest move up one; mcp Q8 enters at #7. Net −1.

▼ *(2026-10-31)* **64**: the old #1, the picker question, closed — a metric is added whole, every field a column, for
now ([a-metric-is-added-whole-for-now](business/analytic/rpc_provide_decision.md#a-metric-is-added-whole-for-now)),
against my field level. Nothing to build — it is what runs. **rpc_provide has no open question.** The rest move up
one; product Q9 enters at #7. Net −1.

▼ *(2026-10-31)* **65**: the old #1, settlement meta Q2, closed — `process_event_lock` is a one-minute lease, for the
fold and for the next replay, read from the row's own `updated_at`
([a-dead-replays-lock-expires-after-a-minute](business/settlement/meta_context_decision.md#a-dead-replays-lock-expires-after-a-minute)).
Your *"make it 5 minute"* was changed back to one minute once five retries were shown to dead-letter at ~2½ minutes.
Recording it found a second gap — a new replay also refuses a dead one's lock. A new decision file,
[meta_context_decision.md](business/settlement/meta_context_decision.md). ⛔ Not built, in settlement or supplier. The
rest move up one; adjustment Q2 enters at #7. Net −1.

▼ *(2026-10-31)* **66**: the old #1, product Q11, closed and then redesigned by you the same day — *"its lead to over
enginered"*: a never-used product is deleted, a used one is only archived and unarchived, archive allowed even with
stock on a shelf ([a-used-product-is-archived-never-deleted](business/product/context_decision.md#a-used-product-is-archived-never-deleted)).
It supersedes both delete rules, answers product Q12 (an archived product resolves by id — it leaves the overtaken
list) and withdraws Q14 (does a completed order block a delete?), which no longer arises. One contradiction: your
context.md still renames the code on delete. ⛔ Not built — today's Delete is already a soft delete, so it is mostly a
rename to Archive / Unarchive, plus a new Delete with the history check. The rest move up one; what a closed day does
enters at #7. Net −2.

▼ *(2026-10-31)* **68**: the old #1, the expense correction, closed — one kind of correction, a signed adjustment naming
its expense; Void is dropped, Batalkan writes minus the whole amount
([every-correction-is-a-signed-adjustment](business/analytic/context_decision.md#every-correction-is-a-signed-adjustment)),
after your *"whats void, its seems weird"* turned my recommendation. ⛔ **Decided, not built** — `ExpenseUpdate` still
overwrites in place. One contradiction, in [financial_account](business/financial_account/context_clarify.md#an-expense-void-is-now-a-negative-adjustment).
The rest move up one; the warehouse profile enters at #7. Net −1.

▼ *(2026-10-31)* **69**: the old #1, shipment Q1, closed — the eight couriers are channels, seeded by `00002`
([the-channels-are-what-orders-ship-by](business/shipment/context_decision.md#the-channels-are-what-orders-ship-by)),
as recommended, so [no-order-without-a-courier](business/order/context_decision.md#no-order-without-a-courier) can be
built. One contradiction: your §Shipment Channel That Exists still lists three. The rest move up one; balance Q5 enters
at #7. Net −1.

▼ *(2026-10-31)* **70**: the old #1, product Q13, closed — at exactly the reserve a product is open, closed only under
it ([exactly-the-reserve-stays-open](business/product/context_decision.md#exactly-the-reserve-stays-open)), as
recommended; the screens now follow `<` ([a-minimum-closes-only-under-it](technical/frontend/products_decision.md#a-minimum-closes-only-under-it)).
The rest move up one; excel_readers Q2 enters at #7. Net −1.

🔄 **Re-checked question by question** (2026-10-31). Each of the 94 counted questions was read against every
`_decision.md` and, where it claims something about the code, against the code:

| | |
| ---: | --- |
| 22 | **answered** by a recorded decision — closed at source today, each now a ✅ line naming its decision. A 23rd, architecture Q10, was kept open on checking: [liability-stays](technical/balance/team_balance_design_decision.md#liability-stays) calls itself evidence for it, not an answer |
| 1 | **not open**: technical order design's barcode is ⏸ parked, and a parked question is not counted |
| 19 | **look overtaken** by the code or by your docs, with no decision saying so — [listed below](#looks-overtaken) |
| 52 | **really open** |

The old #1 changed meaning on checking: the expense correction does not block "every P&L figure" — no report fed by
expense events exists yet. The round-by-round log that grew above the seven is dropped; up to this rebuild it is in
git: `git show eda0ca92:docs/biggest_question.md`.

**None.** Every question is answered.

Until production every ⛔ above is a risk to dev data, not an incident —
[no-switch-over-the-ledgers-replace-todays-tables](technical/stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables).

**Runners-up:** none.

## looks-overtaken

**None left** — all 16 confirmed on 2026-11-02, each recorded as a decision beside the doc that asked it.

## Where they are

⚠ **This table is every file's FULL open count, not the residue** — the seven above are rolled up *from* these files, so
the column sums to **0**, the whole set. *Overtaken* is how many of a file's open questions are in the
[list above](#looks-overtaken); *Feeds* names the row of the seven a file's questions are part of.

| File | Open | Overtaken | Feeds |
| --- | ---: | ---: | --- |
| [business/stock_thoni/context_clarify.md](business/stock_thoni/context_clarify.md#question) | 11 |  |  |
| [business/stock_thoni/restock_flow_clarify.md](business/stock_thoni/restock_flow_clarify.md#question) | 1 |  |  |
| [business/stock_thoni/adjustment_flow_clarify.md](business/stock_thoni/adjustment_flow_clarify.md#question) | 1 |  |  |
| [business/stock_thoni/order_creation_provide_clarify.md](business/stock_thoni/order_creation_provide_clarify.md#question) | 0 |  |  |
| [business/stock_thoni/rack_flow_clarify.md](business/stock_thoni/rack_flow_clarify.md#question) | 0 |  |  |
| [technical/packages/receipt_readers/context_clarify.md](technical/packages/receipt_readers/context_clarify.md#question) | 0 |  |  |
| [business/product/context_clarify.md](business/product/context_clarify.md#question) | 0 |  |  |
| [business/balance/context_clarify.md](business/balance/context_clarify.md#question) | 0 |  |  |
| [business/mcp/context_clarify.md](business/mcp/context_clarify.md#question) | 0 |  |  |
| [business/teams/warehouse/context_clarify.md](business/teams/warehouse/context_clarify.md#question) | 0 |  |  |
| [business/project/member_clarify.md](business/project/member_clarify.md#question) | 0 |  |  |
| [business/inventory/adjustment_clarify.md](business/inventory/adjustment_clarify.md#question) | 0 |  |  |
| [technical/packages/excel_readers/context_clarify.md](technical/packages/excel_readers/context_clarify.md#question) | 0 |  |  |
| [technical/architecture/context_clarify.md](technical/architecture/context_clarify.md#question) | 0 |  |  |
| [business/business_level_clarify.md](business/business_level_clarify.md#question) | 0 |  |  |
| [technical/development/workflow_clarify.md](technical/development/workflow_clarify.md#question) | 0 |  |  |
| [business/ledger/context_clarify.md](business/ledger/context_clarify.md#question) | 0 |  |  |
| [business/settlement/context_clarify.md](business/settlement/context_clarify.md#question) | 0 |  |  |
| [technical/cost/design_clarify.md](technical/cost/design_clarify.md#question) | 0 |  |  |
| [technical/balance/team_balance_design_clarify.md](technical/balance/team_balance_design_clarify.md#question) | 0 |  |  |
| [business/analytic/context_clarify.md](business/analytic/context_clarify.md#question) | 0 |  |  |
| [business/analytic/rpc_provide_clarify.md](business/analytic/rpc_provide_clarify.md#question) | 0 |  |  |
| [business/settlement/meta_context_clarify.md](business/settlement/meta_context_clarify.md#question) | 0 |  |  |
| [business/settlement/analytic_context_clarify.md](business/settlement/analytic_context_clarify.md#question) | 0 |  |  |
| [business/shipment/context_clarify.md](business/shipment/context_clarify.md#question) | 0 |  |  |
| [business/supplier/context_clarify.md](business/supplier/context_clarify.md#question) | 0 |  |  |
| [technical/order/design_clarify.md](technical/order/design_clarify.md#question) | 0 |  |  |
| [business/order/context_clarify.md](business/order/context_clarify.md#question) | 0 |  |  |
| [business/order/order_creation_clarify.md](business/order/order_creation_clarify.md#question) | 0 |  |  |
| [business/order/order_return_clarify.md](business/order/order_return_clarify.md#question) | 0 |  |  |
| [business/order/order_statistic_metric_clarify.md](business/order/order_statistic_metric_clarify.md#question) | 0 |  |  |
| [business/product/product_bundle_clarify.md](business/product/product_bundle_clarify.md#question) | 0 |  |  |
| [business/inventory/context_clarify.md](business/inventory/context_clarify.md#question) | 0 |  |  |
| [business/inventory/opname_clarify.md](business/inventory/opname_clarify.md#question) | 0 |  |  |
| [business/inventory/order_clarify.md](business/inventory/order_clarify.md#question) | 0 |  |  |
| [business/inventory/placement_clarify.md](business/inventory/placement_clarify.md#question) | 0 |  |  |
| [business/inventory/restock_clarify.md](business/inventory/restock_clarify.md#question) | 0 |  |  |
| [business/inventory/transaction_clarify.md](business/inventory/transaction_clarify.md#question) | 0 |  |  |
| [business/inventory/warehouse_transfer_clarify.md](business/inventory/warehouse_transfer_clarify.md#question) | 0 |  |  |
| [business/financial_account/context_clarify.md](business/financial_account/context_clarify.md#question) | 0 |  |  |
| [business/settlement/settlement_importer_clarify.md](business/settlement/settlement_importer_clarify.md#question) | 0 |  |  |
| [business/shop/context_clarify.md](business/shop/context_clarify.md#question) | 0 |  |  |
| [business/user/context_clarify.md](business/user/context_clarify.md#question) | 0 |  |  |
| [technical/event_architecture/context_clarify.md](technical/event_architecture/context_clarify.md#question) | 0 |  |  |
| [technical/ledger/mutation_and_ledger_clarify.md](technical/ledger/mutation_and_ledger_clarify.md#question) | 0 |  |  |
| [technical/stock/design_clarify.md](technical/stock/design_clarify.md#question) | 0 |  |  |

> **Counted from each file's Question section, at either heading level** — a numbered item or a `###` named one. An
> item marked ✅, moved (➡), withdrawn or ⏸ parked is not open, and **a question whose parts are all answered or moved
> counts as closed** even when its own line carries no ✅. Rows sum to **13** across **46** files (stock_thoni's five rows added on `thoni`).
>
> ⚠ **Stale at source, found on this pass and not fixed** — each is a clarify's own text:
> [product](business/product/context_clarify.md)'s preamble and its decision file cite drifted question numbers (Q9
> for team type is Q8, Q8 for categories is Q9, Q11 for the ByIds one is Q12) ·
> [event_architecture](technical/event_architecture/context_clarify.md) still says the library cannot publish the
> decided envelope, which it now does · [teams/warehouse](business/teams/warehouse/context_clarify.md) links two
> anchors that do not exist (`#does-the-order-freeze-the-fee`, `#who-owns-the-rate-after-this`) and its *already
> built* table predates the fee rollout.
