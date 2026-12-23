import { Code, ConnectError } from "@connectrpc/connect";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import type { HeldRpc } from "../../../../.storybook/holdRpc";
import { orderDraftClient } from "../../../api/clients";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import type { DraftPush } from "../../shopee/draftPush";
import type { PanelPage, ShopeeOrderRead } from "../../shopee/types";
import { EXTENSION_TEAM_KEY } from "../../team";
import {
  extensionSession,
  inPanelFrame,
  orderMissingFields,
  orderUnmatchedCourier,
  sampleOrder,
  withAuth,
} from "../storyKit";
import { SidePanel } from "./index";

// CHROME'S SIDE PANEL — every state on the stub transport, in a 400px column (its design width; one story at 360).
// The order view is fed a typed Shopee order with MADE-UP values (the Active Tab stories feed it the live way, through
// OrderInfo and Seller Centre's get_one_order). The push goes through the app's own order-draft client — the stub
// answers `created: true`, draft 901; a story that needs another answer spies on the client (as holdRpc does), never on
// the stub.

const orderPage = (read: ShopeeOrderRead): PanelPage => ({ kind: "order", read });

const meta = {
  title: "Extension/Side Panel",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: orderPage(sampleOrder) },
  beforeEach: () => {
    extensionSession(true);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The pushes the panel made, each its request. */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

/** Spies on the push for one story — passing through to the stub unless `answer` replaces it. */
function spyPush(answer?: () => Promise<unknown>) {
  return () => {
    const spy = spyOn(orderDraftClient, "orderDraftPush");
    if (answer) spy.mockImplementation((() => answer()) as never);

    return () => spy.mockRestore();
  };
}

/** The order drawn and Send To filled with its obvious answers: Toko Melati, its one Shopee shop, its default warehouse. */
async function orderReady(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
  await waitFor(
    () => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"),
    { timeout: 5000 },
  );
  await waitFor(
    () => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"),
    { timeout: 5000 },
  );

  return canvas;
}

async function send(canvasElement: HTMLElement) {
  const canvas = await orderReady(canvasElement);

  await userEvent.click(canvas.getByTestId("swx-send"));

  return canvas;
}

// ── Signed out, and no order ──────────────────────────────────────────────────────────────────────────────────────

export const SignedOut: Story = {
  name: "Signed out",
  args: { page: { kind: "other" } },
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The web app's own login page, as it is — under the panel's header, whose ⚙ opens the settings page (the server is
    // set there before signing in); nothing of the order.
    await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByRole("button", { name: i18n.t("account.signIn") })).toBeEnabled();
    // No shop handed in (the live entry reads it — stories/Header.stories.tsx): the title is the extension's name.
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(i18n.t("swx:name"));
    await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "unknown");
    await expect(canvas.getByTestId("swx-panel-settings")).toHaveAttribute("aria-label", i18n.t("swx:panel.settings"));
    await expect(canvas.queryByTestId("swx-panel-not-order")).toBeNull();

    // The login page centres itself in a whole screen; under the header it fills what is left — the panel does not
    // grow past the window (no scroll bar for the header's height).
    await expect(canvas.getByTestId("swx-panel").getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight + 1);
  },
};

export const SigningIn: Story = {
  name: "Signing in",
  args: { page: { kind: "other" } },
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
    await userEvent.type(canvas.getByLabelText(i18n.t("account.username")), "ani", { delay: 20 });
    await userEvent.type(canvas.getByLabelText(i18n.t("account.password")), "hunter22", { delay: 20 });
    await userEvent.click(canvas.getByRole("button", { name: i18n.t("account.signIn") }));

    // Signing in moves the panel on — with the token in the extension's localStorage, which the settings page reads too.
    await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible(), { timeout: 5000 });
    await expect(window.localStorage.getItem("warehouse_revamp.token")).toBe("storybook-token");
  },
};

export const NotAnOrderPage: Story = {
  name: "Not an order page",
  args: { page: { kind: "other" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toHaveTextContent(i18n.t("swx:panel.notOrder.title")), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("swx-order-card")).toBeNull();
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(i18n.t("swx:name"));
    await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "unknown");
    // The header's right end: the language switch and Settings (⚙ — the settings page; Sign Out lives there).
    await expect(canvas.getByTestId("swx-panel-settings")).toHaveAttribute("title", i18n.t("swx:panel.settings"));
    await expect(within(canvas.getByTestId("swx-panel-header")).getByTestId("lang-switch")).toBeVisible();
    await expect(canvas.queryByTestId("swx-settings-sign-out")).toBeNull();
  },
};

// The real build's state on a Shopee order page today: recognised by its address, not read — the reader comes later.
export const ShopeePageNotRead: Story = {
  name: "Shopee page, not read yet",
  args: { page: { kind: "shopee-unread", url: "https://seller.shopee.co.id/portal/sale/order/123456789" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-panel-unread")).toHaveTextContent(i18n.t("swx:panel.unread.title")), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("swx-send")).toBeNull();
  },
};

// ── The order ────────────────────────────────────────────────────────────────────────────────────────────────────

export const Order: Story = {
  name: "Order",
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);

    await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent("261202SWXA0001");
    await expect(canvas.getByTestId("swx-order-username")).toHaveTextContent("pembeli.contoh");
    await expect(canvas.getByTestId("swx-order-customer")).toHaveTextContent("Budi Contoh");
    await expect(canvas.getByTestId("swx-order-phone")).toHaveTextContent("0812 0000 0001");
    await expect(canvas.getByTestId("swx-order-address")).toHaveTextContent("Kebayoran Baru");
    await expect(canvas.getByTestId("swx-order-total")).toHaveTextContent("Rp 187.500");
    await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent("J&T Express");
    await expect(canvas.getByTestId("swx-order-ordered")).not.toHaveTextContent(i18n.t("swx:panel.order.missing"));
    await expect(canvas.getByTestId("swx-order-ship-by")).not.toHaveTextContent(i18n.t("swx:panel.order.missing"));

    // The lines, title + variation, in the web app's own card for a draft's platform lines.
    await expect(canvas.getByTestId("product-list-external-name-0")).toHaveTextContent("Kaos Polos Katun Combed 30s — Hitam, L");
    await expect(canvas.getByTestId("product-list-external-qty-0")).toBeVisible();
    await expect(canvas.getByTestId("product-list-external-price-1")).toHaveTextContent("Rp 89.000");

    // The courier text mapped onto our channel by the extension — J&T, no "not matched".
    await waitFor(
      () => expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("J&T"),
      { timeout: 5000 },
    );
    await expect(canvas.queryByTestId("swx-channel-not-matched")).toBeNull();
    await expect(canvas.getByTestId("swx-send")).toBeEnabled();
  },
};

export const OrderAt360: Story = {
  name: "Order at 360",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);
    const panel = canvas.getByTestId("swx-panel");

    // Nothing runs past the 360px column.
    await expect(canvas.getByTestId("swx-story-frame").getBoundingClientRect().width).toBe(360);
    for (const id of ["swx-panel", "swx-order-card", "product-list-external", "swx-send-card"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
    await expect(panel.getBoundingClientRect().right).toBeLessThanOrEqual(360 + 1);
  },
};

// ── Sending ──────────────────────────────────────────────────────────────────────────────────────────────────────

let held: HeldRpc | undefined;

export const Sending: Story = {
  name: "Sending",
  beforeEach: () => {
    held = holdRpc(orderDraftClient, "orderDraftPush");

    return () => held?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);

    // Busy: the button spins and cannot be pressed twice; the pickers wait with it.
    await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeDisabled());
    await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-loading");
    await expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toBeDisabled();
    await expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toBeDisabled();
    await expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toBeDisabled();
    await expect(canvas.queryByTestId("swx-send-created")).toBeNull();
  },
};

export const Sent: Story = {
  name: "Sent — draft created",
  beforeEach: spyPush(),
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toHaveTextContent(i18n.t("swx:panel.send.created")), {
      timeout: 5000,
    });

    // What went over the wire: this extension's source, the order number as external_id, and the picks.
    const [push] = pushes();
    await expect(push?.source).toBe("san-warehouse-extension");
    await expect(push?.externalId).toBe("261202SWXA0001");
    await expect(push?.teamId).toBe(12n);
    await expect(push?.shopId).toBe(21n);
    await expect(push?.warehouseId).toBe(11n);
    await expect(push?.shipmentChannelId).toBe(92n);
    // The Shopee tab's marketplace (an-extension-draft-carries-its-marketplace): the order form opens with Shopee picked.
    await expect(push?.marketplace).toBe(Marketplace.SHOPEE);
    await expect(push?.buyerUsername).toBe("pembeli.contoh");
    await expect(push?.platformTotal).toBe(187500);
    await expect(push?.items).toHaveLength(2);

    // Open the Draft → the web app's order form seeded from draft 901; Send Again sends the same order once more.
    const link = canvas.getByTestId("swx-send-open-draft");
    await expect(link.tagName).toBe("A");
    await expect(link).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=901");
    await expect(link).toHaveAttribute("target", "_blank");

    await userEvent.click(canvas.getByTestId("swx-send-again"));
    await waitFor(() => expect(pushes()).toHaveLength(2));
    await expect(pushes()[1]?.externalId).toBe("261202SWXA0001");
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
  },
};

export const Updated: Story = {
  name: "Sent again — draft updated",
  beforeEach: spyPush(async () => ({ created: false, draft: { id: 901n } })),
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent(i18n.t("swx:panel.send.updated")), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("swx-send-created")).toBeNull();
    await expect(canvas.getByTestId("swx-send-open-draft")).toBeVisible();
  },
};

export const Refused: Story = {
  name: "Refused",
  beforeEach: spyPush(async () => {
    throw new ConnectError("insufficient role", Code.PermissionDenied);
  }),
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);

    await waitFor(
      () => expect(canvas.getByTestId("swx-send-error-message")).toHaveTextContent(i18n.t("serverError.permissionDenied")),
      { timeout: 5000 },
    );

    // The form is kept as it was: the picks stand and Send as Draft can be pressed again.
    await expect(canvas.getByTestId("swx-send")).toBeEnabled();
    await expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official");
    await expect(canvas.queryByTestId("swx-send-created")).toBeNull();
  },
};

export const Unreachable: Story = {
  name: "API unreachable",
  beforeEach: spyPush(async () => {
    throw new ConnectError("Failed to fetch", Code.Unavailable);
  }),
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);

    await waitFor(
      () => expect(canvas.getByTestId("swx-send-error-message")).toHaveTextContent(i18n.t("serverError.unavailable")),
      { timeout: 5000 },
    );
    await expect(canvas.getByTestId("swx-send")).toBeEnabled();
    await expect(canvas.getByTestId("swx-order-card")).toBeVisible();
  },
};

// ── What the page did not show ───────────────────────────────────────────────────────────────────────────────────

export const MissingFields: Story = {
  name: "Missing phone and courier",
  args: { page: orderPage(orderMissingFields) },
  beforeEach: spyPush(),
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);

    // Said, not blank — and not blocking.
    await expect(canvas.getByTestId("swx-missing-phone")).toHaveTextContent(i18n.t("swx:panel.order.missing"));
    await expect(canvas.getByTestId("swx-missing-courier")).toHaveTextContent(i18n.t("swx:panel.order.missing"));
    await expect(canvas.getByTestId("swx-channel-not-matched")).toBeVisible();
    await expect(canvas.getByTestId("swx-send")).toBeEnabled();

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });

    const [push] = pushes();
    await expect(push?.customerPhone).toBe("");
    await expect(push?.shipmentChannelId).toBe(0n);
  },
};

export const CourierNotMatched: Story = {
  name: "Courier not matched",
  args: { page: orderPage(orderUnmatchedCourier) },
  beforeEach: spyPush(),
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);

    await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent("SPX Standard");
    await expect(canvas.getByTestId("swx-channel-not-matched")).toHaveTextContent(i18n.t("swx:panel.order.notMatched"));

    // The person picks the courier themselves — JNE — and the draft carries it.
    await userEvent.click(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox"));
    const option = await screen.findByTestId("shipment-channel-option-jne");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("JNE"));

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect(pushes()[0]?.shipmentChannelId).toBe(91n);
  },
};

// ── Another team ─────────────────────────────────────────────────────────────────────────────────────────────────

// A CS in two selling teams picks the other one: the shop and warehouse start over for it, the push goes there, and the
// pick is remembered for the settings page (the extension's localStorage).
export const AnotherTeam: Story = {
  name: "Another team",
  beforeEach: spyPush(),
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);

    await userEvent.click(canvas.getByTestId("swx-send-team-trigger"));
    const option = await screen.findByTestId("swx-send-team-option-13");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Kenanga"), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_TEAM_KEY)).toBe("13");
    // Kenanga runs no Shopee shop: nothing to pick, and the order stays on screen throughout.
    await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue(""));
    await expect(canvas.getByTestId("swx-order-card")).toBeVisible();

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect(pushes()[0]?.teamId).toBe(13n);
    await expect(pushes()[0]?.shopId).toBe(0n);
  },
};
