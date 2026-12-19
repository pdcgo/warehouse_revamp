import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { boxCardsCarryIconsAndBoldFigures } from "../../features/inventory/boxStatStory";
import {
  ACCEPT_META,
  BERAS,
  TEH,
  acceptControl,
  expectAccept,
  lineOf,
  loaded,
  partsAreSections,
  steppersAtTheEnds,
} from "./stories/kit";

// A TRANSFER COUNTED IN BY THE WAREHOUSE IT CAME TO — on the restock's own accept page
// (terima-transfer-is-the-restocks-accept-page). Default and Mobile sit first; the same title holds the folders below, one
// file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Accept    Terima — what it sends, and where it returns
//   Charge    the courier's charge
//   Count     what differs from a restock's line: against what was sent, no worth, no expiry, a photo only shown
//   PutAway   a rack for every good unit
//   States    a transfer there is nothing to accept of
//
// What the two pages share — the counts, the notes, the put-away — is checked on the restock's stories.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Accept",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * 608 at the door — nothing is counted yet, so Terima is off and the line by it names the first thing to do. The box first,
 * its five figures over it; then the info: the charge, the transfer (whose goods, which warehouse sent them, who opened it)
 * and the parcel. The browser tab reads the page's heading, then the transfer's number
 * (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  name: "Default",
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const line = await lineOf(canvasElement, BERAS.productId);
    await tabTitleIs("Accept Transfer #608 · PDC Warehouse");

    await expect(acceptControl(canvasElement)).toHaveAccessibleName(/Accept Transfer/);
    await expectAccept(canvasElement, false);
    await expect(canvas.getByTestId("accept-back")).toHaveAccessibleName("Back to Transfer");
    await expect(canvas.getByTestId("accept-transfer-count")).toHaveAttribute("data-tone", "info");
    await expect(canvas.getByTestId("accept-transfer-count-pcs")).toHaveTextContent("0 of 8 pcs");
    await expect(canvas.getByTestId(`accept-ready-line-missing-line-${BERAS.productId}`)).toHaveTextContent(
      "received · Beras Pandan Wangi 5kg",
    );

    // THE FIVE FIGURES, against what was SENT.
    await expect(canvas.getByTestId("accept-stat-products-value")).toHaveTextContent("2");
    await expect(canvas.getByTestId("accept-stat-products")).toHaveTextContent("8 pcs sent");
    await expect(canvas.getByTestId("accept-stat-received-value")).toHaveTextContent("—");
    await boxCardsCarryIconsAndBoldFigures(canvasElement, "accept");
    await expect(line.getByTestId(`accept-ordered-${BERAS.productId}`)).toHaveTextContent("Sent");
    await expect(line.getByTestId(`accept-ordered-${BERAS.productId}-pcs`)).toHaveTextContent("3 pcs");
    await expect(canvas.getByTestId(`accept-line-${TEH.productId}`)).toBeInTheDocument();

    // THE BOX, THEN THE INFO.
    const info = canvas.getByTestId("accept-info");
    await expect(
      canvas.getByTestId("accept-lines").compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await expect(within(canvas.getByTestId("accept-transfer")).getByRole("heading", { name: "Transfer #608" })).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("accept-team")).toHaveTextContent("Toko Melati"));
    await waitFor(() => expect(canvas.getByTestId("accept-from-warehouse")).toHaveTextContent("Gudang Cabang"));
    await waitFor(() => expect(canvas.getByTestId("accept-created-by")).toHaveTextContent("Ani Rahayu"));
    await expect(canvas.getByTestId("accept-receipt")).toHaveTextContent("SCP9988776655");
    // Not set arrived yet, and no note: neither is drawn empty.
    await expect(canvas.queryByTestId("accept-signed-for")).toBeNull();
    await expect(canvas.queryByTestId("accept-notes")).toBeNull();
  },
};

/**
 * A PHONE COUNTS THE SAME BOX (every-page-has-a-mobile-story) — Terima its icon on the back arrow's row; each product one card
 * whose parts are sections of it, not cards in it (a-phones-card-holds-no-cards); the − and + at the two ends of
 * their box (the-steppers-sit-at-the-ends-on-a-phone); nothing runs past the edge.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await lineOf(canvasElement, BERAS.productId);

    const middle = (el: HTMLElement) => {
      const box = el.getBoundingClientRect();
      return (box.top + box.bottom) / 2;
    };
    await expect(Math.abs(middle(acceptControl(canvasElement)) - middle(canvas.getByTestId("accept-back")))).toBeLessThan(4);

    await partsAreSections(canvasElement, BERAS.productId);
    await steppersAtTheEnds(canvasElement, `accept-received-${BERAS.productId}`);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};
