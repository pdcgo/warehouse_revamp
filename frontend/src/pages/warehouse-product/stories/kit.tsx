import type { Decorator } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import { productFiguresForStory, productHistoryForStory, productPlacesForStory } from "../../../../.storybook/batchStub";
import { besideTheOpenSidebar, marker, routedPage } from "../../../../.storybook/pageStory";
import i18n from "../../../i18n/config";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { WarehouseProductPage } from "../index";

// THE WAREHOUSE PRODUCT PAGE'S STORY KIT (#446 — one page of sections, live). Gudang Pusat (11) and its crew read Beras
// Pandan Wangi 5kg (74, Toko Melati's) on the stub transport: ProductPlaces / PlacementList / CostLayerList /
// ProductStockSummary / StockHistory from batchStub.ts, its batches 7 and 9 (deliveries #1007 and #1009) from the Adjust
// dialog's BatchList (foundRequestStub.ts), its tags from productTagStub.ts. `berasAsDrawn` stands it where the accepted
// pictures drew it (accepts/446 08–13): 1 unplaced + 5 on A-01-1 + 2 on B-02-1, two cost layers worth Rp 83.000.

export const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

/** The page at `/inventories/products/<id>`, with `/products` (its back) as a marker. */
export const routedAt = (id: number | bigint) =>
  routedPage(
    [{ path: "/inventories/products/:productId", element: <WarehouseProductPage /> }, marker("/products", "at-products")],
    `/inventories/products/${id}`,
  );

export const BERAS = 74n;
export const AtBeras = routedAt(BERAS);

/**
 * The page beside the open sidebar's width on a desktop (as the app draws it); a phone has no sidebar. A story's
 * `screenWidth` parameter draws the sidebar and the page inside a screen that wide (a 1024 screen), whatever the viewport.
 */
export const besideTheSidebarOnADesktop: Decorator = (Story, context) => {
  if (String(context.globals.viewport?.value ?? "").startsWith("mobile")) return <Story />;

  const width = context.parameters.screenWidth as string | undefined;

  return width ? (
    <Box w={width} data-testid="story-screen">
      {besideTheOpenSidebar(Story, context)}
    </Box>
  ) : (
    besideTheOpenSidebar(Story, context)
  );
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("warehouse-product-page", {}, { timeout: 5000 });
  return canvas;
}

/** The page, once its lower reads are in too — the summary's figure and PlacementList's dates (Rak's first rack's). */
export async function settled(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("warehouse-product-ready-value")).not.toHaveTextContent(/^—$/), { timeout: 5000 });
  return canvas;
}

const DAY_MINUTES = 60 * 24;

/** Beras's ledger as the pictures drew it — batches 7 and 9, the unplaced pile (rack 0) received onto, newest first. */
export const BERAS_HISTORY = [
  move(918n, MovementKind.PICK, -1n, 8n, 41n, 60 * 20, 7n),
  move(917n, MovementKind.RECEIVE, 1n, 9n, 0n, DAY_MINUTES, 9n, 62n),
  move(916n, MovementKind.ADJUST, 0n, 8n, 41n, DAY_MINUTES * 3, 7n),
  move(915n, MovementKind.BROKEN, -1n, 8n, 43n, DAY_MINUTES * 4, 9n),
  move(914n, MovementKind.MOVE, 2n, 9n, 43n, DAY_MINUTES * 5, 9n),
  move(913n, MovementKind.MOVE, -2n, 7n, 41n, DAY_MINUTES * 5, 9n),
  move(912n, MovementKind.RECEIVE, 3n, 9n, 41n, DAY_MINUTES * 10, 9n, 62n),
  move(911n, MovementKind.CANCEL, 1n, 6n, 41n, DAY_MINUTES * 12, 7n),
  move(910n, MovementKind.PICK, -1n, 5n, 41n, DAY_MINUTES * 13, 7n),
  move(909n, MovementKind.RECEIVE, 6n, 6n, 41n, DAY_MINUTES * 30, 7n, 62n),
];

export function move(id: bigint, kind: MovementKind, delta: bigint, balance: bigint, rackId: bigint, minutesAgo: number, batchId: bigint, actor = 61n) {
  return { id, kind, delta, balance, rackId, batchId, actorUserId: actor, minutesAgo };
}

/** A `beforeEach`: Beras where the accepted pictures drew it — on the unplaced pile, A-01-1 and B-02-1; two layers. */
export function berasAsDrawn() {
  productPlacesForStory({ "74": [[0n, 1n], [41n, 5n], [43n, 2n]] });
  productFiguresForStory(BERAS, { layers: [[11_000, 3n], [10_000, 5n]] });
  productHistoryForStory(BERAS, BERAS_HISTORY);
}
