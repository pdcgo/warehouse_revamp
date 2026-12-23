import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  accept,
  ACCEPT_META,
  B_02_1,
  confirmSummary,
  dismissConfirm,
  KAOS,
  lineOf,
  loaded,
  ORDER,
  pickRack,
  PUTIH,
  submitButton,
  TOPI,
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
    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, PUTIH, 0, A_01_2);
    await pickRack(canvasElement, TOPI, 0, B_02_1);

    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("return-accept-ready")).toBeInTheDocument());
    // Every pcs on a rack, every unit sound — the success tone.
    await expect(canvas.getByTestId("return-accept-count-pcs")).toHaveTextContent("4 of 4 pcs");
    await expect(canvas.getByTestId("return-accept-count")).toHaveAttribute("data-tone", "success");

    // The confirm says the count: all 4 sound, the racks they go onto, nothing borne by anyone.
    const summary = await confirmSummary(canvasElement);
    await expect(summary.getByTestId("return-accept-confirm-sound")).toHaveTextContent("4 pcs");
    await expect(summary.getByTestId("return-accept-confirm-racks")).toHaveTextContent("A-01-1 × 2 · A-01-2 × 1 · B-02-1 × 1");
    await expect(summary.getByTestId("return-accept-confirm-borne")).toHaveTextContent("Every unit is sound");
    await expect(summary.getByTestId("return-accept-confirm-charge")).toHaveTextContent("No courier's charge");
    await dismissConfirm();

    await accept(canvasElement);

    await waitFor(() => expect(returnAcceptScenario.last).toBeDefined());
    await expect(returnAcceptScenario.last).toEqual({
      teamId: WAREHOUSE.id,
      orderId: ORDER.id,
      lines: [
        { orderItemId: KAOS, broken: 0, missing: 0, note: "", placements: [{ rackId: A_01_1, quantity: 2 }] },
        { orderItemId: PUTIH, broken: 0, missing: 0, note: "", placements: [{ rackId: A_01_2, quantity: 1 }] },
        { orderItemId: TOPI, broken: 0, missing: 0, note: "", placements: [{ rackId: B_02_1, quantity: 1 }] },
      ],
      courierCharge: 0,
      courierChargeNote: "",
    });

    // Accepted, the order is `return_completed` for every live read too — and the page goes back to the order.
    await toastSays("Return accepted");
    await expect(returnAcceptScenario.accepted).toContain(ORDER.id);
    await waitFor(() => expect(within(canvasElement).getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/** ACCEPT WAITS FOR EVERY RACK — two lines racked, the third not: held, and the header names the one left. */
export const AcceptWaitsForEveryRack: Story = {
  name: "Waits for every rack",
  play: async ({ canvasElement }) => {
    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, PUTIH, 0, A_01_2);

    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("return-accept-count-pcs")).toHaveTextContent("3 of 4 pcs");
    // The one line left is named — alone, so no "+n" — and it takes you there.
    const progress = within(canvas.getByTestId("return-accept-progress"));
    await expect(progress.getByTestId(`return-accept-ready-line-missing-line-${TOPI}`)).toHaveTextContent("racks · Topi Rajut");
    await expect(progress.queryByTestId("return-accept-ready-line-missing-more")).toBeNull();
    await expect(await submitButton(canvasElement)).toBeDisabled();

    await pickRack(canvasElement, TOPI, 0, B_02_1);
    await waitFor(() => expect(canvas.getByTestId("return-accept-ready")).toHaveTextContent("Every sound unit has a rack"));
    await expect(await submitButton(canvasElement)).toBeEnabled();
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

    await userEvent.click(canvas.getByTestId("return-accept-ready-line-missing-more"));
    const detail = await screen.findByTestId("return-accept-ready-line-missing-detail");
    await waitFor(() => expect(detail).toBeVisible());
    await userEvent.click(within(detail).getByTestId(`return-accept-ready-line-missing-detail-line-${TOPI}-link`));

    const topi = canvas.getByTestId(`return-accept-line-${TOPI}`);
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
    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, PUTIH, 0, A_01_2);
    await pickRack(canvasElement, TOPI, 0, B_02_1);
    await accept(canvasElement);

    const canvas = await loaded(canvasElement);
    await expect(await canvas.findByTestId("return-accept-submit-error")).toHaveTextContent("a stock count is running");
    await expect(returnAcceptScenario.inReturn).toContain(ORDER.id);
  },
};
