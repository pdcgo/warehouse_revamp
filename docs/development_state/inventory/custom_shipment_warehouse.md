# Development state — inventory / custom_shipment_warehouse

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
