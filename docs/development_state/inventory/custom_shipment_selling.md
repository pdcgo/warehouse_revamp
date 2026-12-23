# Development state — inventory / custom_shipment_selling

✅ **2026-12-23: the selling team's custom shipment screens, first layout accepted** — screens only, no backend
([custom_shipment_selling_decision.md](../../technical/frontend/custom_shipment_selling_decision.md); the every-screen
rules it produced are in [context_decision.md](../../technical/frontend/context_decision.md) from
`a-phones-bulk-bar-is-at-the-foot` on).

| screen | route | code |
| --- | --- | --- |
| list | `/inventories/custom-shipments` | `pages/custom-shipments` — `components/ParcelEntry` draws both kinds of row, `OutboundParcel` / `InboundParcelEntry` read them; `summary.ts` the statistics |
| a parcel's page | `/inventories/custom-shipments/:id` | `pages/custom-shipment-detail`; `ParcelTitleRow`, `ParcelFacts`, `ParcelLines` (`features/customShipment`) shared with the warehouse's page |
| the form | `/inventories/custom-shipments/new` | `pages/custom-shipment-form` (+ `components/ReshipRestockSelect`, `ReshipSupplierSelect`), `features/customShipment/PayerField` |
| a supplier's reshipping | `/inventories/custom-shipments/in/:id` | `pages/reshipping-detail` (was `custom-shipment-inbound`), both sides |

| ⚠ marked on screen | |
| --- | --- |
| `noFreight` | *Tanpa ongkir* is saved as the warehouse's to pay — the contract knows two payers |
| `payerChange` | Ubah Ongkir shows a changed payer and does not save it |
| `sellingStat` | the statistics are the page's rows only |

**To ask the backend:** can a parcel be made with a freight of 0, paid by the team, without an account? If the account
stays required, *Tanpa ongkir* leaves the form. And may the payer change until the handover, the old account getting its
money back?

⚠ **For the tester — test ids that moved, no e2e spec was adjusted:**

| gone | now |
| --- | --- |
| `order-receipt-upload`, `-attached`, `-pick`, `-remove` in the order form, Ubah Resi and the transfer's Kirim | the drop box's own: `order-create-receipt`, `edit-receipt-file`, … with `-input`, `-name`, `-open`, `-remove`, `-refused` (the extension's label file keeps the old ones) |
| `inbound-title` | the page's title row, as every parcel page |
| `inbound-sign-courier-*` | `sign-courier-*` — the restock's own Tandai Tiba dialog |
| `<list>-tag-filter-select` and a chip per pick | `-pick-<id>` for the first, `-more` for the rest |
| the bulk card on a phone before a pick | nothing; from the first pick on `<list>-bulk-bar` at the foot, `<list>-pick-all` over the cards |
