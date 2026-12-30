import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { orders } from "../../../../.storybook/fixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { withReturnWarehouse } from "../../../../.storybook/returnConfigurationStub";
import {
  asAdminTeam,
  keepStatusMoves,
  returnAcceptScenario,
  statusChangeScenario,
  withOrderStatus,
  withOrdersInReturn,
} from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { layerHears } from "../../../components/chrome/layerStory";
import { openMenuFrom } from "../../../components/chrome/rowMenuStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { confirmMove, moveConfirmDialog } from "../../pick-queue/stories/moveConfirmStory";
import { At101, At103, At106, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — what can be done from it (the-order-pages-acts-are-the-lists): the list's own acts for this
// order, in its words and through its dialogs, the status's next one leading and the way back last; its label while it is in
// the building, Cari Paket once it is handed over; and the pick page's three for a parcel that came back or turned up,
// writers only. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Actions",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const resiOf = (id: bigint) => orders.find((order) => order.id === id)!.receiptCode;

/** The acts the header has, in order — its own buttons, then the ⋯'s lines. */
async function actsOnThePage(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  const ids = (el: Element) =>
    [...el.querySelectorAll("[data-testid^='warehouse-order-']")]
      .map((act) => act.getAttribute("data-testid")!.replace("warehouse-order-", ""))
      .filter((id) => /^(print|open-pick|validate|force|move-.*|find)$/.test(id));
  const dots = canvas.getByTestId("warehouse-order-actions");
  const inline = ids(dots.parentElement!);
  const menu = await openMenuFrom(dots);

  return { menu, acts: { inline, menu: ids(menu) } };
}

// THE ACTS ARE THE LIST'S, BY STATUS — 101 waits to be confirmed: that leads, past it by its pick list or forced in the ⋯.
export const ToConfirmsActs: Story = {
  name: "To confirm: the confirm leads",
  play: async ({ canvasElement }) => {
    await expect((await actsOnThePage(canvasElement)).acts).toEqual({
      inline: ["print", "move-confirm"],
      menu: ["open-pick", "force"],
    });
  },
};

// …103 IS AT PENGAMBILAN: its pick list leads, Validate beside it — it has no label file, so no Print Label takes that place —
// the force and the way back, last, in the ⋯.
export const PickingsActs: Story = {
  name: "Picking: the pick list leads",
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const { menu, acts } = await actsOnThePage(canvasElement);
    await expect(acts).toEqual({ inline: ["open-pick", "validate"], menu: ["force", "move-toConfirm"] });
    await expect(within(menu).getByTestId("warehouse-order-move-toConfirm")).toHaveTextContent("Move back to To confirm");
  },
};

// A MOVE FORWARD ASKS FIRST, as on the list, naming this order; said yes to, it runs and the page reads the new step.
export const AMoveForwardAsksThenRuns: Story = {
  name: "A move forward asks, then runs",
  beforeEach: () => {
    asTeam(11n)();
    keepStatusMoves();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("warehouse-order-move-confirm"));
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-order")).toHaveTextContent(resiOf(101n));
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await confirmMove();

    await waitFor(() => expect(statusChangeScenario.calls).toEqual([{ teamId: 11n, orderIds: [101n], to: OrderStatus.PROCESSED }]));
    // Its next step is the pick now.
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-open-pick")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("warehouse-order-move-confirm")).toBeNull();
  },
};

// A MOVE BACK ASKS ITS REASON and sends nothing until it has one.
export const AMoveBackAsksItsReason: Story = {
  name: "A move back asks its reason",
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const { menu } = await actsOnThePage(canvasElement);
    await userEvent.click(within(menu).getByTestId("warehouse-order-move-toConfirm"));
    const dialog = await screen.findByTestId("step-back-dialog");
    await layerHears(dialog);
    const send = within(dialog).getByTestId("step-back-confirm");
    await expect(send).toBeDisabled();
    await fillIn(within(dialog).getByTestId("step-back-reason"), "Not on the shelf");
    await expect(send).toBeEnabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

// …ON A PHONE the big button is the act, its confirm a drawer from the bottom.
export const AMoveOnAPhone: Story = {
  name: "Phone — the big button, its confirm a drawer",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(within(canvas.getByTestId("warehouse-order-foot")).getByTestId("warehouse-order-move-confirm"));
    const dialog = await moveConfirmDialog();
    await waitFor(() => expect(Math.abs(dialog.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    await expect(Math.round(dialog.getBoundingClientRect().width)).toBe(window.innerWidth);
  },
};

// DAFTAR AMBIL → the pick with this one order, over this page (ambil-pesanan-is-a-dialog-and-its-page-stays).
export const PickListOpensThePick: Story = {
  name: "Pick List",
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-open-pick"));
    const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
    await drawn(pick, "pick-order-row-103");
    await expect(canvas.queryByTestId("at-pick-page")).toBeNull();

    await userEvent.click(screen.getByTestId("order-pick-dialog-close"));
    await waitFor(() => expect(screen.queryByTestId("order-pick-dialog")).toBeNull());
    await expect(canvas.getByTestId("warehouse-order-page")).toBeVisible();
  },
};

// CARI PAKET — a handed-over order's alone (a-handed-over-order-offers-cari-paket): the list's dialog
// (Pages/Warehouse/Orders/List/Find Parcel), so a phone, whose cards have no menu, reaches it from here.
export const AHandedOverOrderOffersFindParcel: Story = {
  name: "Handed over: Find Parcel",
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-find"));
    const dialog = await screen.findByTestId("find-parcel-dialog");
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("find-parcel-stage")).toHaveAttribute("data-state", "looking");
    await expect(within(dialog).getByTestId("find-parcel-ref")).toHaveTextContent("SP-2409-8877");
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-shop")).toHaveTextContent("Melati Official"));

    await userEvent.keyboard("SP-2409-8877{Enter}", { delay: null });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-stage")).toHaveAttribute("data-state", "found"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

// …ON A PHONE it is a sheet from the bottom.
export const FindParcelOnAPhone: Story = {
  name: "Handed over: Find Parcel on a phone",
  globals: { viewport: { value: "mobile1" } },
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-find"));
    const sheet = await screen.findByTestId("find-parcel-dialog");
    await layerHears(sheet);
    await waitFor(() => expect(Math.round(sheet.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(Math.round(sheet.getBoundingClientRect().width)).toBe(window.innerWidth);
  },
};

// PRINT LABEL → the print page with this one order (a-rows-print-label-opens-the-print-page): the same page, switches and
// rules as the list's — opening it prints and moves nothing.
export const PrintLabelOpensThePrintPage: Story = {
  name: "Print Label",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-print"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=101"));
  },
};

// ONCE THE PARCEL HAS LEFT there is no pick, no label and no step: 106 is handed over. It can only be looked for.
export const AHandedOverOrderOffersNoPickOrPrint: Story = {
  name: "Handed over: no pick, no print",
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-open-pick")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-print")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};

// A RETURN'S ONE STEP IS THE ACCEPT (the-return-accept-page-is-accepted) — 101 read in `return`: Accept Return opens its
// page, and opening it accepts nothing.
export const AReturnOpensTheAcceptPage: Story = {
  name: "Return: Accept Return",
  beforeEach: () => {
    asTeam(11n)();
    withOrdersInReturn(101n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-open-pick")).toBeNull();
    await userEvent.click(canvas.getByTestId("warehouse-order-accept-return"));
    await canvas.findByTestId("at-return-accept");
    await expect(returnAcceptScenario.calls).toBe(0);
  },
};

// …ONLY AT THE RETURN WAREHOUSE (only-the-return-warehouse-accepts-a-return): Gudang Pusat shipped 101, but Toko Melati's
// returns go to Gudang Cabang — no Accept Return here, as Retur's row offers no Terima (`acceptsReturnHere`). The same
// page at the return's own address: Pages/Warehouse/Inbound/Returns/Detail/Accept.
export const AReturnBoundElsewhereHasNoAccept: Story = {
  name: "Return bound elsewhere: no Accept Return",
  beforeEach: () => {
    asTeam(11n)();
    withOrdersInReturn(101n)();
    withReturnWarehouse(12n, 14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("warehouse-order-return-panel");
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};

// FORCE RETURN (a-return-is-received-by-search-then-forced) — a shipped order whose parcel is back in hand: confirmed, the
// order re-reads in `return`, and Accept Return takes its place.
export const ForceReturnThenAccept: Story = {
  name: "Shipped: Force Return",
  beforeEach: () => {
    asTeam(11n)();
    withOrderStatus(106n, OrderStatus.SHIPPED)();
  },
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-force-return"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-accept-return")).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.queryByTestId("warehouse-order-force-return")).toBeNull();
  },
};

// A LOST ORDER'S PARCEL TURNED UP HERE (a-found-lost-parcel-is-a-found-stock-in) — Report Found opens prefilled with the
// order's lines; the order stays lost.
export const ALostParcelIsReportedFound: Story = {
  name: "Lost: Report Found",
  beforeEach: () => {
    asTeam(11n)();
    withOrderStatus(106n, OrderStatus.LOST)();
  },
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-report-found"));
    const box = await screen.findByTestId("report-found-order-dialog");
    await waitFor(() => expect(box).toBeVisible());
    await expect(box).toHaveTextContent("Report Found from Order #106");
  },
};

// …ON A PHONE a drawer from the bottom, the order's card at its top.
export const ALostParcelIsReportedFoundOnAPhone: Story = {
  name: "Phone — Lost: Report Found is a drawer",
  globals: { viewport: { value: "mobile1" } },
  beforeEach: () => {
    asTeam(11n)();
    withOrderStatus(106n, OrderStatus.LOST)();
  },
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-report-found"));
    const drawer = await screen.findByTestId("report-found-order-dialog");
    await layerHears(drawer);
    await waitFor(() => expect(Math.abs(drawer.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    await expect(within(drawer).getByTestId("report-found-order-card")).toHaveTextContent(resiOf(106n));
  },
};

// THE ADMIN TEAM MONITORS, READ-ONLY (monitoring-keeps-what-only-reads) — the pick list and the label are reads and stay;
// the notes box is a write and goes.
export const AMonitorKeepsTheReads: Story = {
  name: "Monitor: reads only",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  render: () => <At101 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-order-open-pick")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-order-print")).toBeVisible();
    // Still in the building: nothing to look for.
    await expect(canvas.queryByTestId("warehouse-order-find")).toBeNull();
    await expect(within(canvas.getByTestId("warehouse-order-notes-panel")).queryByTestId("notes-composer")).toBeNull();
  },
};

// …and a monitor offered a return has nothing to press: the accept is a write.
export const AMonitorAcceptsNoReturn: Story = {
  name: "Monitor: no accept",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
    withOrdersInReturn(101n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};
