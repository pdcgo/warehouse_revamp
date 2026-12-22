import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { inventoryClient } from "../../api/clients";
import { ownerStockFromByIds } from "../../features/products/adapt";
import { ProductPickerShell } from "./ProductPickerShell";
import type { PickerPage } from "./ProductPickerShell";
import { CATALOGUE_ID_LIMIT, catalogueSearchQuery, noMatches, ownCatalogueIdsQuery, stockedPage } from "./stockedSource";
import type { PickedProduct } from "./ProductSelect";

export interface OwnStockedProductPickerProps {
  /** WHOSE catalogue, and the team the call is authorized as — both, here. Required. */
  teamId: bigint;
  /** The building whose shelves narrow the catalogue. Required by the type. */
  warehouseId: bigint;
  value: bigint[];
  onChange: (products: PickedProduct[]) => void;
  disabled?: boolean;
  trigger?: ReactNode;
}

export const description =
  "Multi-select picker over MY CATALOGUE ∩ WHAT THIS WAREHOUSE HOLDS — the own-team counterpart of AllStockedProductPicker. Laid out as the restock picker's TABLE — product | ongoing | ready — with no team badge: every row is the team's own. EVERYTHING ON IT IS THE BUILDING'S: the rows are what it holds, READY what is on its shelves (the number the list was built from), ONGOING what the team has bought for it and not yet accepted; a phone reads the rows as a list, the figures as badges under the SKU. \"Own\" means own CATALOGUE, not own stock: inventory_service has no owner axis (ownership is derived from the restock a unit arrived on, so a direct receive or a transfer belongs to nobody), so the team's product ids are resolved in product_service and handed to inventory as a narrowing. ⚠ That costs one ProductList page per 200 products on open, and cannot express a catalogue larger than 500 — the dialog says so when the cap bites. `warehouseId` is required by the type.";

// OwnStockedProductPicker exists because "what of MINE is on that shelf" is a real question — but it
// is NOT a question inventory_service can answer on its own, and that shapes the whole component.
//
//   StockedProductListFilter { warehouse_id, product_ids }   ← no owner_team_id, by design
//
// So the intersection is assembled across two services: product_service says which ids are mine,
// inventory_service says which of those the building holds and pages over them. The honest long-term
// fix is an `owner_team_id` on that filter; until then the ceiling below is real and is surfaced
// rather than hidden.
export function OwnStockedProductPicker({
  teamId,
  warehouseId,
  value,
  onChange,
  disabled,
  trigger,
}: OwnStockedProductPickerProps) {
  const { t } = useTranslation();
  const client = useQueryClient();

  // The team's catalogue ids, resolved ONCE and reused for every page turn and every reopen — a fact about a team, not
  // about a page; re-resolving per page would triple the cost of the pager for no new information. Through the query
  // cache (`ownCatalogueIdsQuery`, #121), keyed by the team: a team change can never narrow the new team by the old
  // one's catalogue (which would silently show an empty warehouse) — the component ref this replaces had to be
  // cleared by hand for that.
  return (
    <ProductPickerShell
      scopeTeamId={teamId}
      noTeamMessage={t("productPicker.noTeam")}
      loadKey={`own-stocked:${teamId}:${warehouseId}`}
      // The rows are what the building holds — read always fresh (HARD RULE 10).
      stocked
      // THE RESTOCK PICKER'S TABLE — product, ongoing, ready — and no team badge: every row is the team's own.
      layout="table"
      showTeam={false}
      // Nothing here is YOUR stock lacking — the building may well hold other teams' goods.
      emptyTitle={t("productPicker.emptyOwnStockedTitle")}
      load={async ({ page, q }) => {
        // A SEARCH is already a narrowing to my catalogue — ProductList only ever returns my products
        // — so it replaces the whole-catalogue resolve rather than intersecting with it.
        const resolved = await (q === ""
          ? client.fetchQuery(ownCatalogueIdsQuery(teamId))
          : client.fetchQuery(catalogueSearchQuery({ scopeTeamId: teamId, q, own: true })));

        // My catalogue is empty, or the search matched nothing in it. Either way there is nothing for
        // the warehouse to hold — and an empty `product_ids` would mean "the whole building".
        if (resolved.ids.length === 0) {
          return noMatches(resolved.capped);
        }

        const listed = await stockedPage({
          scopeTeamId: teamId,
          warehouseId,
          productIds: resolved.ids.slice(0, CATALOGUE_ID_LIMIT),
          page,
          capped: resolved.capped,
        });

        return { ...listed, ongoing: await ongoingOf(teamId, warehouseId, listed) };
      }}
      value={value}
      onChange={onChange}
      disabled={disabled}
      trigger={trigger}
    />
  );
}

// ONGOING for a page's products AT THIS BUILDING — what the team has bought for it and not yet accepted
// (OwnerStockByIds in the building's lens), so every figure on the row is the sending warehouse's, as its rows and READY
// are. One read per page. Absent means zero, because the ids were named; a failed read is no figure at all ("—"), never a
// fabricated 0 — stock is decoration in a picker, and the picking goes on without it.
async function ongoingOf(
  teamId: bigint,
  warehouseId: bigint,
  listed: PickerPage,
): Promise<Map<string, bigint> | undefined> {
  const productIds = listed.products.map((p) => p.id).filter((id) => id > 0n);
  if (productIds.length === 0) return new Map();

  const rows = await inventoryClient
    .ownerStockByIds({ teamId, filter: { productIds, warehouseId } })
    .then(ownerStockFromByIds)
    .catch(() => null);
  if (rows === null) return undefined;

  return new Map(productIds.map((id) => [id.toString(), rows.get(id.toString())?.ongoingQty ?? 0n]));
}
