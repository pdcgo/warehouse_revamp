# Development state — inventory / custom_shipment_warehouse

✅ **2026-12-23: what changed here with the selling team's screens** — the parts of the parcel's page moved to
`features/customShipment` (`ParcelTitleRow`, `ParcelFacts`, `ParcelLines`), the phone list's bulk bar is at the foot, Ubah
Tag leads with the parcel's identity card, and a third payer *Tanpa ongkir* reads on every screen. The rest, and the test ids
that moved, are in [custom_shipment_selling.md](custom_shipment_selling.md).

✅ **2026-12-19 (later): the warehouse's three detail pages on a phone, and the parcel's page in sections** — screens only,
no backend ([the-warehouses-parcel-page-is-in-sections](../../technical/frontend/custom_shipment_warehouse_decision.md#the-warehouses-parcel-page-is-in-sections),
[goods-missing-is-a-dated-line-and-a-count-on-the-row](../../technical/frontend/custom_shipment_warehouse_decision.md#goods-missing-is-a-dated-line-and-a-count-on-the-row);
the every-screen rules are in [context_decision.md](../../technical/frontend/context_decision.md) from
`a-default-story-pins-no-viewport` on). It covers the restock's and the transfer's warehouse pages too.

- New shared: `components/chrome/PhoneFoot` (holds the foot; `layouts/shell.ts` `holdPhoneFoot` / `useHoldsPhoneFoot`
  takes the tab bar away), `FootActions`, `ButtonCount`, `components/feedback/NoteAlert`. Stories measure a foot with
  `components/chrome/phoneFootStory.ts`.
- `RestockTagAdder`'s `TagAddSheet` serves the parcels' tags too (`prefix` is its test id stem). `CustomShipmentTimeline`
  is drawn with the restock's `StepLines` and `TimelineHead`.
- `.storybook/preview.tsx`: a page story's bottom gutter on a phone is the shell's 48px, not 12.

⚠ **Open:** the transfers' *Pindai Paket* tab keeps the tab bar; the selling team's transfer and restock pages are not
reworked; an order's and a payment's history do not have the one format yet.

⚠ **For the tester:** on a phone the warehouse's acts are in `restock-detail-foot`, `transfer-detail-foot`,
`custom-shipment-detail-foot` (same act ids, Produk / Barang tab only), Terima in `accept-foot`, Cetak in `labels-foot`.
The pick lists' button reads *Sudah Diambil* / *Selesai Dikemas* / *Selesai Diproses* with `pick-order-set-count`. Gone:
`custom-shipment-timeline-missing-<id>-stays`, the warehouse's `custom-shipment-goods-missing-notice-{lines,note,next}`.
New: `custom-shipment-missing-<pid>`, `custom-shipment-info-card`, `labels-heading-count`. No e2e spec was adjusted.

✅ **2026-12-19: the warehouse's custom shipment screens, first layout accepted** — screens only, no backend
([custom_shipment_warehouse_decision.md](../../technical/frontend/custom_shipment_warehouse_decision.md); the every-screen
rules it produced are in [context_decision.md](../../technical/frontend/context_decision.md) from
`a-list-counts-the-statuses-still-open` on).

| screen | route | code |
| --- | --- | --- |
| list | `/inventories/custom-shipments` | `pages/custom-shipment-warehouse` (+ `components/ParcelPhoneBlock`, `pending.ts`) |
| pick list | `/inventories/custom-shipments/pick?ids=` | `pages/custom-shipment-pick` — `PickListView` over `features/customShipment/customShipmentPick.ts` |
| parcel's page | `/inventories/custom-shipments/:id` | `pages/custom-shipment-warehouse-detail` (+ `components/ParcelTitleRow`) |
| accept page | `/inventories/custom-shipments/in/:id/accept` | `pages/custom-shipment-accept` (+ `components/ParcelSummary`, `pending.ts`) — `ReceiveBoxView` |

New shared: `components/entity/FromCell`, `features/customShipment/CustomShipmentIdentityCard`, `CustomShipmentItemsCell`,
`handoverPending.ts`. Extended: `ChoiceFilter` (`icon`, option `node`), `ProductLinesDialog` (`identity`),
`CustomShipmentTagFilter` (`icon`), `CustomShipmentRowTags` (`narrow`), `HandoverDialog` (identity card, who-pays alert,
optional cost). Removed: `ReceiveDialog` in `features/restockResolution/InboundActions` (Terima opens the accept page),
`CustomShipmentWarehousePage` in `pages/custom-shipments`.

**Marked on screen** (pending kit): list — `teamFilter` (dropped: the list read takes no team), `stats` (interim: a call
per status); accept — `racks`, `notes`, `photos` (dropped: today's write keeps none); handover — `handoverCost`
(`conflict: true`: the business record refuses an empty cost, the field is optional).

⚠ **Open:**
- `pages/custom-shipments/index.tsx` still carries `side === "warehouse"` branches nothing mounts.
- `pages/custom-shipments/stories/` `Tags`, `TagEdit`, `RowMenu` still hold warehouse stories under the Selling title.
- The accept page borrows the restock's and the transfer's words.

⚠ **For the tester:** the warehouse's parcel page is `custom-shipment-warehouse-page` (the selling team's keeps
`custom-shipment-detail-page`); the list's step buttons and cells are new (`custom-shipment-pay-<id>`,
`custom-shipment-list-tags-add-<id>`, `custom-shipment-stat-*`); picking goes through the pick list's `pick-order-*` ids;
Terima of an incoming parcel is the accept page's `accept-*` ids, not a dialog. No e2e spec was adjusted.
