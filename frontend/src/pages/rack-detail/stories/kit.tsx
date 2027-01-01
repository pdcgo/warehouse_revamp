import { Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";
import { screen, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import type { RackHistoryRow } from "../../../features/racks/queries";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { pickOption } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { RackDetailPage } from "../index";

// WHAT EVERY RACK-DETAIL STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// Rack detail as Gudang Pusat's staff read it, one page of sections (a-rack-page-is-one-page-of-sections), with its writes:
// Move Goods, Record Sample and Report Found; rackStub.ts plays the decided rules.
//
// The shelves (rackStub.ts): A-01-1 (41) holds Kopi Arabika 71 ×12 (team 11), Gula Pasir 73 ×5 (Kenanga, 13) and
// Beras 74 ×8 (Melati, 12). A-01-2 (42) holds Kopi ×6 and Teh Melati 72 ×3, which a count is holding. B-02-1 (43) is
// empty.

/** The product's page, a stub that says which product it was opened on and from where. */
function AtProduct() {
  const { productId } = useParams();
  const { state } = useLocation();

  return (
    <Text data-testid="at-product" data-product-id={productId} data-from={(state as { from?: string } | null)?.from}>
      product {productId}
    </Text>
  );
}

export function routedAt(rackId: bigint) {
  return routedPage(
    [
      { path: "/inventories/racks/:rackId", element: <RackDetailPage /> },
      marker("/inventories/racks", "at-rack-list"),
      { path: "/inventories/products/:productId", element: <AtProduct /> },
      marker("/inventories/restock/503", "at-restock"),
      marker("/inventories/transfer/27", "at-transfer"),
      marker("/warehouse-orders/106/detail", "at-order"),
    ],
    `/inventories/racks/${rackId}`,
  );
}

export const At41 = routedAt(41n);
export const At42 = routedAt(42n);
export const At43 = routedAt(43n);
// Opened from the list narrowed to "a-01" — the back goes there (a-form-returns-where-it-was-opened).
export const FromTheList = routedPage(
  [
    { path: "/inventories/racks/:rackId", element: <RackDetailPage /> },
    { path: "/inventories/racks", element: <LocationProbe /> },
  ],
  { pathname: "/inventories/racks/41", state: { from: "/inventories/racks?q=a-01" } },
);

// A DAY AT A-01-1, one row of each kind a record can be behind, ending at what the shelf holds: Kopi 12, Gula 5, Beras 8
// (withHistoryRecords). A move between racks has no record.
const DAY: [MovementKind, bigint, bigint, bigint][] = [
  [MovementKind.PICK, 71n, -3n, 12n],
  [MovementKind.MOVE, 74n, -4n, 8n],
  [MovementKind.TRANSFER_OUT, 73n, -10n, 5n],
  [MovementKind.RETURN, 71n, 1n, 15n],
  [MovementKind.TRANSFER_IN, 73n, 15n, 15n],
  [MovementKind.RECEIVE, 74n, 12n, 12n],
];

/** Riwayat's rows, that day. */
export const dayOf = (like: RackHistoryRow): RackHistoryRow[] =>
  DAY.map(([kind, productId, delta, balance], i) => ({ ...like, id: BigInt(900 - i), kind, productId, delta, balance }));

/** Everything in a file's meta but its title. */
export const RACK_DETAIL_META = {
  component: At41,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

/** The page, its shelf read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("rack-detail-stock", {}, { timeout: 4000 });
  return canvas;
}

export async function type(el: HTMLElement, value: string) {
  await userEvent.clear(el);
  await userEvent.type(el, value, { delay: 40 });
}

// The dialog portals and every RackSelect in it renders its options inline, so an option is looked up inside ITS
// picker's root — a dialog with one picker per line has the same option ids several times over. Picked once the list
// takes the click (`pickOption`), which returns once the shut list has handed the focus back to its trigger: a count
// typed after a bare click went to the trigger a frame later — the list opened again and took the key (History's
// *Penempatan lens*, #588, the late-frame probe).
export async function pickRack(triggerTestId: string, rackId: bigint) {
  const trigger = await screen.findByTestId(triggerTestId);
  const root = trigger.closest<HTMLElement>('[data-scope="select"][data-part="root"]')!;
  await userEvent.click(trigger);
  await pickOption(trigger, await within(root).findByTestId(`rack-select-option-${rackId}`));
}

// The shelf's table (Produk) — its rows by product.
export const stock = (canvas: ReturnType<typeof within>) => within(canvas.getByTestId("rack-detail-stock"));

export async function openMove() {
  await userEvent.click(await screen.findByTestId("rack-action-move"));
  await screen.findByTestId("move-goods-dialog");
  await screen.findByTestId("move-line-71");
}

export async function openSample() {
  await userEvent.click(await screen.findByTestId("rack-action-sample"));
  await screen.findByTestId("record-sample-dialog");
}
