import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { atThePhonesFoot } from "../../components/chrome/phoneFootStory";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { userEvent } from "../../lib/userEventStory";
import { DETAIL_META } from "./stories/kit";

// ONE TRANSFER AS A WAREHOUSE READS IT — Default and Mobile sit first; the same title holds the folders below, one file
// each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions    Pick, Ship, Accept and Print from the page's header
//   Delivery   the label photo, opened by either side
//   Header     Back, to the tab the transfer is on
//   Note       the team's note — its own section, a phone's alert over the lines
//   States     a transfer counted in

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A's view of a created transfer: the racks to take each product from, chosen at create — a blue pill per rack, its name
// beside its code and its units in a circle — and the next act, Pick. No values. The browser tab names the transfer by its number
// (the-browser-tab-names-the-page-and-its-record).
export const SenderSeesThePickList: Story = {
  name: "Default",
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-side")).toHaveTextContent(/outgoing/i);
    await tabTitleIs("#601 · PDC Warehouse");
    await waitFor(() =>
      expect(canvas.getByTestId("transfer-line-6011-picks")).toHaveTextContent(/A-01-1\s*Aisle A bawah\s*4\s*A-01-2.*6$/),
    );
    await expect(canvas.getByTestId("transfer-action-pick-601")).toBeInTheDocument();
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

/** A PHONE READS THE SECTIONS AS TABS, one at a time (every-page-has-a-mobile-story); nothing runs past the edge. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("transfer-detail-products", {}, { timeout: 5000 });
    await expect(canvas.queryByTestId("transfer-detail-timeline")).toBeNull();
    // Its act across the foot of the screen, on Produk (a-phone-pages-main-act-is-the-big-button-at-the-foot).
    await atThePhonesFoot(canvas.getByTestId("transfer-action-pick-601"));
    const tabs = canvas.getAllByRole("tab");
    await expect(tabs).toHaveLength(3);
    for (const [i, section] of (["products", "delivery", "timeline"] as const).entries()) {
      await userEvent.click(tabs[i]!);
      await waitFor(() => expect(canvas.getAllByTestId(`transfer-detail-${section}`)[0]).toBeVisible());
      await expect(canvas.queryByTestId("transfer-detail-foot") !== null).toBe(section === "products");
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    }
  },
};
