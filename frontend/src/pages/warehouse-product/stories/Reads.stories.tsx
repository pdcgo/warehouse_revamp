import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { inventoryClient, orderClient, productClient, rackClient, restockClient, teamClient, userClient } from "../../../api/clients";
import { pickOption } from "../../../components/chrome/layerStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { AtBeras, berasAsDrawn, besideTheSidebarOnADesktop, loaded, settled } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE PAGE'S READS (the-speed-audits-old-findings-are-fixed-smallest-first) — the page of sections (#446) makes exactly
// the reads the six tabs made, each once: no read was added for the shape. Its racks are read once and handed to Move and
// Adjust; its reads that need only the address go out side by side.

const meta = {
  title: "Pages/Warehouse/Products/Detail/Reads",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    berasAsDrawn();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Every read the page makes, by client — the tabs' set, unchanged.
const READS = [
  [productClient, "productByIds", 1],
  [productClient, "productTagsByIds", 1],
  [teamClient, "teamByIds", 1],
  [userClient, "userByIDs", 1],
  [rackClient, "rackList", 1],
  [inventoryClient, "productPlaces", 1],
  [inventoryClient, "stockCost", 1],
  // the whole ledger, the placement ledger, the last stock-take
  [inventoryClient, "stockHistory", 3],
  [inventoryClient, "costLayerList", 1],
  [inventoryClient, "batchList", 1],
  [inventoryClient, "placementList", 1],
  [inventoryClient, "productStockSummary", 1],
  [orderClient, "orderList", 1],
  // the fulfilled restocks and the ones still on their way
  [restockClient, "restockRequestList", 2],
] as const;

/** NO READ ADDED — one load asks exactly the reads the tabs asked, each as often (README: the page needs nothing new). */
export const NoReadIsAdded: Story = {
  name: "No read added — the tabs' reads, each once",
  beforeEach: () => {
    const spies = READS.map(([client, method]) => spyOn(client as unknown as Record<string, () => unknown>, method));

    return () => {
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    // A beat for the last reads (the owner, the people) to land — then nothing more is asked.
    await new Promise((resolve) => setTimeout(resolve, 300));

    const asked = Object.fromEntries(READS.map(([client, method]) => [method, callsOf((client as unknown as Record<string, unknown>)[method]).length]));
    await expect(asked).toEqual(Object.fromEntries(READS.map(([, method, n]) => [method, n])));
  },
};

// THE PRODUCT'S RACKS ARE READ ONCE (#133) — the page's own ProductPlaces gives Move and Adjust each rack's figure; the
// two dialogs, mounted closed beside the page, read the same ProductPlaces again on every load.
export const TheRacksAreReadOnce: Story = {
  name: "Racks read once",
  beforeEach: () => {
    const spy = spyOn(inventoryClient, "productPlaces");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await userEvent.click(canvas.getByTestId("wp-action-adjust"));
    await waitFor(() => expect(screen.getByTestId("adjust-dialog")).toBeVisible());

    // A-01-1 reads the page's figure: a recount to 3 is 5 before, down 2 (the-adjust-preview-shows-its-working). The rack
    // is picked once the list takes the click and the count typed once the shut list has handed the focus back to its
    // trigger (`pickOption`) — typed at once, the key went to the trigger a frame later (#588, red under the late-frame
    // probe) — the count a key at a time, the box settled.
    const trigger = screen.getByTestId("rack-select");
    const root = trigger.closest<HTMLElement>('[data-scope="select"][data-part="root"]')!;
    await userEvent.click(trigger);
    await waitFor(() => expect(within(root).getByTestId("rack-select-option-41")).toBeVisible(), { timeout: 5000 });
    await pickOption(trigger, within(root).getByTestId("rack-select-option-41"));
    await typeNumber(screen.getByTestId("adjust-amount"), "3");
    await waitFor(() => expect(screen.getByTestId("adjust-delta-before")).toHaveTextContent(/^5$/));
    await expect(screen.getByTestId("adjust-delta-diff")).toHaveTextContent(/^Decreased\s*−2$/);

    await expect(callsOf(inventoryClient.productPlaces)).toHaveLength(1);
  },
};

// THE PRODUCT'S READS GO OUT SIDE BY SIDE (#134) — where it sits, what it cost, its ledgers and the warehouse's rack codes
// need only the address, so they are asked with the product itself, not after it. The owner's name still waits for the
// product (it is the product's team), and the page still draws once all of it is in.
let productHeld: HeldRpc | undefined;

export const ItsReadsGoOutSideBySide: Story = {
  name: "Reads side by side",
  beforeEach: () => {
    // The catalogue entry answers late — the reads that used to queue behind it go out meanwhile.
    productHeld = holdRpc(productClient, "productByIds");
    const spies = [
      spyOn(inventoryClient, "productPlaces"),
      spyOn(inventoryClient, "stockCost"),
      spyOn(inventoryClient, "stockHistory"),
      spyOn(rackClient, "rackList"),
      spyOn(teamClient, "teamByIds"),
    ];

    return () => {
      productHeld?.restore();
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Held: the product. Asked all the same — its places, its cost, its last count and both ledgers, the rack codes.
    await waitFor(
      () => {
        expect(callsOf(inventoryClient.productPlaces).length).toBeGreaterThan(0);
        expect(callsOf(inventoryClient.stockCost).length).toBeGreaterThan(0);
        expect(callsOf(inventoryClient.stockHistory).length).toBeGreaterThanOrEqual(3);
        expect(callsOf(rackClient.rackList).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    // The owner is the PRODUCT's team: that one waits for it. And nothing is drawn by halves.
    await expect(callsOf(teamClient.teamByIds)).toHaveLength(0);
    await expect(canvas.queryByTestId("warehouse-product-page")).toBeNull();

    productHeld?.release();
    const page = await loaded(canvasElement);

    await expect(page.getByTestId("warehouse-product-page")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await waitFor(() => expect(callsOf(teamClient.teamByIds).length).toBeGreaterThan(0));
  },
};
