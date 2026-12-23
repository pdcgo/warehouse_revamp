import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { orderDraftClient } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { formatUnixDateTime } from "../../../../lib/datetime";
import { userEvent } from "../../../../lib/userEventStory";
import type { DraftPush } from "../../../shopee/draftPush";
import type { PanelPage, ShopeeOrderRead } from "../../../shopee/types";
import { extensionSession, inPanelFrame, notShippedOrder, shippedOrder, splitShippedOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";

// THE PARCEL'S TRACKING ON THE ORDER CARD (*OrderInfo carries the parcel's tracking*,
// docs/technical/frontend/san_warehouse_extension_decision.md): under the courier, per package "Resi" and its number to
// copy, then the newest tracking line and its time, muted — an order not shipped yet shows none. Fed a typed order with
// MADE-UP values (the Active Tab stories feed one the live way, through OrderInfo and Seller Centre's get_package), in the
// panel's 400px column. Kirim sends the first package's number as the draft's resi (*The draft carries the resi after
// all*; the Send the Resi stories pin each case) — never the tracking line.

const orderPage = (read: ShopeeOrderRead): PanelPage => ({ kind: "order", read });

const meta = {
  title: "Extension/Side Panel/Tracking",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: orderPage(shippedOrder) },
  beforeEach: () => {
    extensionSession(true);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The order card drawn, each of `read`'s packages under the courier — "Resi", the number (a copy button), the newest
 *  line and its time in the panel's date format — and no entry past them. */
async function trackingShown(canvasElement: HTMLElement, read: ShopeeOrderRead, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const parcels = read.tracking ?? [];

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent(read.orderSn);
  const courier = canvas.getByTestId("swx-order-courier");

  for (const [n, parcel] of parcels.entries()) {
    const entry = canvas.getByTestId(`swx-tracking-${n}`);

    // Under the courier, in Shopee's order.
    await expect(courier.compareDocumentPosition(entry) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(entry).toHaveTextContent(i18n.t("swx:panel.order.resi", { lng }));
    await expect(within(entry).getByTestId(`swx-tracking-${n}-number`)).toHaveTextContent(parcel.number);
    await expect(within(entry).getByRole("button", { name: new RegExp(parcel.number) })).toBeVisible();
    await expect(within(entry).getByTestId(`swx-tracking-${n}-latest`)).toHaveTextContent(parcel.latest!);
    await expect(within(entry).getByTestId(`swx-tracking-${n}-at`)).toHaveTextContent(formatUnixDateTime(BigInt(parcel.latestAt!)));
  }

  await expect(canvas.queryByTestId(`swx-tracking-${parcels.length}`)).toBeNull();

  return canvas;
}

/** The pushes the panel made, each its request (the push spied on, passing through to the stub). */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

export const OnePackage: Story = {
  name: "Shipped — one package",
  beforeEach: () => {
    const spy = spyOn(orderDraftClient, "orderDraftPush");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await trackingShown(canvasElement, shippedOrder, "en");
    const [parcel] = shippedOrder.tracking!;

    // Kirim carries the resi (the draft carries the resi after all) — the number as the card shows it, never the line.
    await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
      timeout: 5000,
    });
    await waitFor(() => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"), {
      timeout: 5000,
    });
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(pushes()).toHaveLength(1), { timeout: 5000 });
    const sent = JSON.stringify(pushes()[0], (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value));
    await expect(pushes()[0]?.externalId).toBe(shippedOrder.orderSn);
    await expect(pushes()[0]?.receiptCode).toBe("SWX00000000001T");
    await expect(sent).not.toContain(parcel!.latest!);
  },
};

export const OnePackageId: Story = {
  name: "Shipped — one package (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await trackingShown(canvasElement, shippedOrder, "id");
  },
};

export const TwoPackages: Story = {
  name: "Shipped in two packages",
  args: { page: orderPage(splitShippedOrder) },
  play: async ({ canvasElement }) => {
    await trackingShown(canvasElement, splitShippedOrder, "en");
  },
};

export const TwoPackagesId: Story = {
  name: "Shipped in two packages (id)",
  globals: { locale: "id" },
  args: { page: orderPage(splitShippedOrder) },
  play: async ({ canvasElement }) => {
    await trackingShown(canvasElement, splitShippedOrder, "id");
  },
};

/** Not shipped yet: no resi — no "Resi" row at all, the courier and the rest of the card as before. */
async function noTracking(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = await trackingShown(canvasElement, notShippedOrder, lng);

  await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent(notShippedOrder.courier!);
  await expect(canvas.queryByTestId("swx-tracking-0")).toBeNull();
  await expect(canvas.getByTestId("swx-order-card")).not.toHaveTextContent(i18n.t("swx:panel.order.resi", { lng }));
}

export const NotShipped: Story = {
  name: "Not shipped yet — no resi",
  args: { page: orderPage(notShippedOrder) },
  play: async ({ canvasElement }) => {
    await noTracking(canvasElement, "en");
  },
};

export const NotShippedId: Story = {
  name: "Not shipped yet — no resi (id)",
  globals: { locale: "id" },
  args: { page: orderPage(notShippedOrder) },
  play: async ({ canvasElement }) => {
    await noTracking(canvasElement, "id");
  },
};
