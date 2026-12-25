import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  ACCEPT_META,
  B_02_1,
  confirmAccept,
  dismissConfirm,
  expectAccept,
  KAOS,
  KAOS_LINE,
  lineOf,
  loaded,
  openConfirm,
  ORDER,
  place,
  placeAll,
  PUTIH,
  PUTIH_LINE,
  TOPI,
  TOPI_LINE,
  WAREHOUSE,
} from "./kit";

// ACCEPT RETURN — Terima itself: what it waits for (the ready line, and where it takes you), what it sends, the confirm
// that says the count, and a refusal from the server.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Accept",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A WHOLE PARCEL GOES ON THE SHELF: a rack per line, Accept, and the request carries the racks and no door rows. */
export const AWholeParcelGoesOnTheShelf: Story = {
  name: "Whole parcel accepted",
  play: async ({ canvasElement }) => {
    await placeAll(canvasElement);

    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-ready-line-ready")).toBeInTheDocument());
    // Every pcs on a rack, every unit good — the success tone.
    await expect(canvas.getByTestId("accept-return-count-pcs")).toHaveTextContent("4 of 4 pcs");
    await expect(canvas.getByTestId("accept-return-count")).toHaveAttribute("data-tone", "success");

    // THE CONFIRM — which return, what becomes of it (an-act-names-its-record-and-its-status-move), then the count: all 4
    // good, the racks they go onto, nothing borne by anyone, no charge.
    const confirm = await openConfirm(canvasElement);
    await expect(confirm.getByTestId("return-accept-confirm-order")).toHaveTextContent(ORDER.receiptCode);
    await expect(confirm.getByTestId("return-accept-confirm-status")).toHaveTextContent(/Waiting.*Accepted/);
    await expect(confirm.getByTestId("accept-confirm-good")).toHaveTextContent("4 pcs");
    await expect(confirm.getByTestId("return-accept-confirm-racks")).toHaveTextContent(/A-01-1 × 2.*A-01-2 × 1.*B-02-1 × 1/);
    await expect(confirm.queryByTestId("return-accept-confirm-labels")).toBeNull();
    await expect(confirm.getByTestId("return-accept-confirm-borne")).toHaveTextContent("Every unit is good");
    await expect(confirm.getByTestId("accept-confirm-charge")).toHaveTextContent("No COD charge");
    await dismissConfirm();

    await confirmAccept(canvasElement);

    await waitFor(() => expect(returnAcceptScenario.last).toBeDefined());
    await expect(returnAcceptScenario.last).toEqual({
      teamId: WAREHOUSE.id,
      orderId: ORDER.id,
      lines: [
        { orderItemId: KAOS_LINE, broken: 0, missing: 0, note: "", placements: [{ rackId: A_01_1, quantity: 2 }] },
        { orderItemId: PUTIH_LINE, broken: 0, missing: 0, note: "", placements: [{ rackId: A_01_2, quantity: 1 }] },
        { orderItemId: TOPI_LINE, broken: 0, missing: 0, note: "", placements: [{ rackId: B_02_1, quantity: 1 }] },
      ],
      courierCharge: 0,
      courierChargeNote: "",
    });

    // Accepted, the order is `return_completed` for every live read too — and the page goes to the return's own.
    await toastSays("Return accepted");
    await expect(returnAcceptScenario.accepted).toContain(ORDER.id);
    await waitFor(() => expect(within(canvasElement).getByTestId("at-return-page")).toBeInTheDocument());
  },
};

/** ACCEPT WAITS FOR EVERY RACK — two lines racked, the third not: held, and the header names the one left. */
export const AcceptWaitsForEveryRack: Story = {
  name: "Waits for every rack",
  play: async ({ canvasElement }) => {
    await place(canvasElement, KAOS, 0, A_01_1);
    await place(canvasElement, PUTIH, 0, A_01_2);

    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-return-count-pcs")).toHaveTextContent("3 of 4 pcs"));
    // The one line left is named — alone, so no "+n".
    await expect(canvas.getByTestId(`accept-ready-line-missing-line-${TOPI}`)).toHaveTextContent("placement · Topi Rajut");
    await expect(canvas.queryByTestId("accept-ready-line-missing-more")).toBeNull();
    await expectAccept(canvasElement, false);

    await place(canvasElement, TOPI, 0, B_02_1);
    await waitFor(() => expect(canvas.getByTestId("accept-ready-line-ready")).toHaveTextContent("Ready to accept"));
    await expectAccept(canvasElement, true);
  },
};

/**
 * THE READY LINE TAKES YOU TO WHAT IT NAMES — Accept Delivery's (the-ready-line-jumps-to-what-it-names): the Topi, picked
 * from the popover, scrolls into view clear of the sticky header and blinks (a-nav-jump-blinks-where-it-lands).
 */
export const TheReadyLineJumpsToTheLine: Story = {
  name: "Jumps to the line",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await lineOf(canvasElement, TOPI);

    await userEvent.click(canvas.getByTestId("accept-ready-line-missing-more"));
    const detail = await screen.findByTestId("accept-ready-line-missing-detail");
    await waitFor(() => expect(detail).toBeVisible());
    await userEvent.click(within(detail).getByTestId(`accept-ready-line-missing-detail-line-${TOPI}-link`));

    const topi = canvas.getByTestId(`accept-line-${TOPI}`);
    await waitFor(() => expect(topi).toHaveAttribute("data-flash"), { timeout: 2000 });
    // It lands clear of the sticky header, which publishes its height for the jump.
    const page = canvas.getByTestId("return-accept-page");
    await expect(parseFloat(page.style.getPropertyValue("--accept-header-h"))).toBeGreaterThan(0);
    await expect(getComputedStyle(topi).scrollMarginTop).not.toBe("0px");
  },
};

/** A REFUSED ACCEPT IS SAID — e.g. a stock count running here refuses the put-away; the order stays in `return`. */
export const AServerRefusalIsSaid: Story = {
  name: "Server refusal said",
  beforeEach: () => {
    returnAcceptScenario.refusal = "a stock count is running in this warehouse — racks are locked until it is posted";
  },
  play: async ({ canvasElement }) => {
    await placeAll(canvasElement);
    await confirmAccept(canvasElement);

    const canvas = await loaded(canvasElement);
    await expect(await canvas.findByTestId("accept-error")).toHaveTextContent("a stock count is running");
    await expect(returnAcceptScenario.inReturn).toContain(ORDER.id);
  },
};
