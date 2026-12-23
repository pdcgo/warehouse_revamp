import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { EVERY_KIND, WAREHOUSE_META, addByHand, groupsShown, hrefOf, openScan, scan } from "./scanKit";

// PINDAI PAKET ON A PHONE (the-phones-scan-tab-shows-one-status-at-a-time) — no All: one status, the first to begin with; its
// line and its cards lie on the page, and its acts stay at the foot of the screen. The rules both shells share are in
// ./Scan.stories.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Scan on a phone",
  ...WAREHOUSE_META,
  globals: { viewport: { value: "phone390" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const chips = (canvas: ReturnType<typeof within>) => within(canvas.getByTestId("transfer-scan-filter")).getAllByRole("button");
const pressed = (canvas: ReturnType<typeof within>) =>
  chips(canvas)
    .filter((chip) => chip.getAttribute("aria-pressed") === "true")
    .map((chip) => chip.textContent);

/** The bar of acts touches the screen's foot, whole. */
async function atTheFoot(canvas: ReturnType<typeof within>) {
  const foot = canvas.getByTestId("transfer-scan-foot").getBoundingClientRect();
  await expect(Math.abs(foot.bottom - window.innerHeight)).toBeLessThan(2);
  await expect(Math.round(foot.width)).toBe(document.documentElement.clientWidth);
}

/** THE FIRST STATUS, AND NO ALL — the chips wrap; no Outgoing or Incoming over the cards; the act at the foot wherever the list is. */
export const OneStatusAtATime: Story = {
  name: "One status at a time",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);
    await addByHand(canvas, EVERY_KIND);

    await expect(chips(canvas).map((chip) => chip.textContent)).toEqual([
      "Outgoing - Created2",
      "Outgoing - Processed1",
      "Incoming - Shipped1",
      "No action2",
    ]);
    await expect(pressed(canvas)).toEqual(["Outgoing - Created2"]);
    await expect(groupsShown(canvasElement)).toEqual(["outgoing-created"]);
    await expect(canvas.queryByTestId("transfer-scan-side-outgoing")).toBeNull();
    const row = canvas.getByTestId("transfer-scan-filter");
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    await fitsTheScreen(canvasElement);

    await atTheFoot(canvas);
    await expect(canvas.getByTestId("transfer-scan-act-outgoing-created")).toHaveTextContent("Pick 2");
    window.scrollTo(0, document.documentElement.scrollHeight);
    await waitFor(() => atTheFoot(canvas));
    // The last card ends above the bar.
    const last = canvas.getByTestId("transfer-scan-row-609").getBoundingClientRect();
    await expect(last.bottom).toBeLessThanOrEqual(canvas.getByTestId("transfer-scan-foot").getBoundingClientRect().top);

    // Select all, on the status's line.
    const all = canvas.getByTestId("transfer-scan-all-outgoing-created");
    await expect(all).toHaveTextContent("Select all");
    await userEvent.click(all);
    await waitFor(() => expect(canvas.getByTestId("transfer-scan-act-outgoing-created")).toBeDisabled());
  },
};

/** NO ACTION, THE LAST CHIP — each status under its own name, its cards, then the next; nothing to tick, no bar. */
export const NoAction: Story = {
  name: "Those with no action",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);
    await addByHand(canvas, EVERY_KIND);

    await userEvent.click(canvas.getByTestId("transfer-scan-filter-none"));
    await waitFor(() => expect(groupsShown(canvasElement)).toEqual(["outgoing-shipped", "outgoing-arrived"]));
    await expect(canvas.getByTestId("transfer-scan-group-outgoing-shipped")).toHaveTextContent(/^Outgoing - Shipped1/);
    await expect(canvas.getByTestId("transfer-scan-group-outgoing-arrived")).toHaveTextContent(/^Outgoing - Arrived1/);
    await expect(canvas.queryByTestId("transfer-scan-tick-603")).toBeNull();
    await expect(canvas.queryByTestId("transfer-scan-foot")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};

/** WHAT WAS JUST SCANNED IS SEEN — its own status's chip is picked; one already listed moves nothing. */
export const TheChipFollowsTheScan: Story = {
  name: "The chip follows the scan",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    await scan("601");
    await waitFor(() => expect(pressed(canvas)).toEqual(["Outgoing - Created1"]));
    await scan("SCP9988776655");
    await waitFor(() => expect(pressed(canvas)).toEqual(["Incoming - Shipped1"]));
    await scan("JNE7788990011");
    await waitFor(() => expect(pressed(canvas)).toEqual(["No action1"]));
    await userEvent.click(canvas.getByTestId("transfer-scan-filter-outgoing-created"));
    await scan("SCP9988776655");
    await new Promise((r) => setTimeout(r, 400));
    await expect(pressed(canvas)).toEqual(["Outgoing - Created1"]);
  },
};

/** MANUAL INPUT IS A SHEET FROM THE BOTTOM — its field waits for a tap, so no keyboard covers the buttons. */
export const ManualInputSheet: Story = {
  name: "Manual input, a sheet",
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-scan-manual"));
    const sheet = await screen.findByTestId("transfer-manual");
    await waitFor(() => expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    await expect(screen.getByTestId("transfer-manual-text")).not.toHaveFocus();
    const [cancel, add] = [within(sheet).getByRole("button", { name: "Cancel" }), screen.getByTestId("transfer-manual-add")];
    await expect(Math.abs(cancel.getBoundingClientRect().width - add.getBoundingClientRect().width)).toBeLessThan(2);
  },
};

/** TWO ACTS SHARE THE BAR, the next step at the thumb's right — at 320px too, in the longer Indonesian words. */
export const TwoActs: Story = {
  name: "Two acts, at 320px",
  globals: { locale: "id", viewport: { value: "mobile1" } },
  beforeEach: () => {
    WAREHOUSE_META.beforeEach();
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await openScan(canvasElement, "transfer-direction-scan");
    await scan("JNT5544332211");

    const accept = await canvas.findByTestId("transfer-scan-act-incoming-arrived");
    const print = canvas.getByTestId("transfer-scan-print-incoming-arrived");
    await expect(hrefOf(print)).toBe("/inventories/transfer/labels?ids=604");
    const [a, p] = [accept.getBoundingClientRect(), print.getBoundingClientRect()];
    await expect(Math.abs(a.top - p.top)).toBeLessThan(2);
    await expect(p.right).toBeLessThanOrEqual(a.left);
    for (const button of [accept, print]) await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
    await atTheFoot(canvas);
    await fitsTheScreen(canvasElement);
  },
};
