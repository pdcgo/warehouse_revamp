import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { orders } from "../../../../.storybook/fixtures";
import { DESKTOP, PHONE, TAG_VIEWPORTS } from "../../../../.storybook/restockTagKit";
import { channelTrackingUrls, trackingLinksForStory } from "../../../../.storybook/trackingLinkStub";
import {
  DELIVERED,
  IN_TRANSIT,
  trackingForStory,
  trackingScenario,
  type StoryTrackingAnswer,
} from "../../../../.storybook/shipmentTrackingStub";
import { ORDER_DETAIL_META, Routed, SELLER, WAREHOUSE } from "./kit";

// ONE ORDER — ITS PARCEL'S TRACKING, READ THROUGH BITESHIP (an-orders-tracking-is-read-through-biteship; the look:
// the-biteship-tracking-design-is-accepted, the pictures in accepts/229). Every state the read answers, on both pages:
//
//   seller's detail   a chip `<latest status> · <time>` after Info's resi and ↗; the courier's trail in Pengiriman,
//                     newest first, then *Read HH.MM from Biteship* — the chip NOT repeated there
//   warehouse detail  the same chip after RESI's ↗; the trail as a field JEJAK PENGIRIMAN under RESI, pinned to its
//                     column so no existing field moves (on a phone it follows ID PESANAN)
//   states            not trackable / not found / failed (nothing kept): a line in the trail's place, no chip · failed
//                     with a kept copy: the kept chip and trail, ⚠ *showing the data from HH.MM* · NOT CONFIGURED (no
//                     Biteship key): EXACTLY the screen before tracking, ⚠ mark and strip included
//
// Against the real stub (.storybook/shipmentTrackingStub.ts): order 101 ships by JNE (91, Biteship code `jne`); every story
// here turns tracking on for its own resi, except *Not configured*, which reads as every other story does.

const At101 = Routed("/outbound/orders/101");

const order101 = () => orders.find((o) => o.id === 101n)!;
const RESI = () => order101().receiptCode;
const JNE_LINK = channelTrackingUrls.find((c) => c.code === "jne")!.trackingUrl;

/** A `beforeEach` answering 101's resi with `answer` (and, optionally, couriers' codes by channel id). */
const tracked101 = (answer: StoryTrackingAnswer, codes: Record<string, string> = {}) => () =>
  trackingForStory({ [RESI()]: answer }, codes);

/** A `beforeEach` giving 101 another resi for one story; the fixture is put back after. */
const resiOf101 = (resi: string) => () => {
  const row = order101();
  const saved = row.receiptCode;
  row.receiptCode = resi;
  return () => {
    row.receiptCode = saved;
  };
};

const meta = {
  title: "Pages/Selling/Outbound/Orders/Detail/Tracking",
  ...ORDER_DETAIL_META,
  parameters: { ...ORDER_DETAIL_META.parameters, viewport: { options: TAG_VIEWPORTS } },
  beforeEach: [ORDER_DETAIL_META.beforeEach, () => trackingLinksForStory()],
  globals: DESKTOP,
  render: () => <At101 />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The seller's page has drawn its tracking: the leg's trail area holds the rail, a line, or today's empty note. */
async function sellerLeg(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const leg = await canvas.findByTestId("shipment-outbound", {}, { timeout: 4000 });
  return { canvas, leg };
}

/** Neither the trail's ⚠ mark nor the page's *not implemented* strip — tracking is read. */
async function expectNoGapMarks(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
  await expect(canvas.queryByTestId("not-implemented-shippingTracking")).toBeNull();
}

// ── The seller's page ───────────────────────────────────────────────────────────────────────────

/**
 * IN TRANSIT — the chip after Info's resi and ↗ (`In transit · <day> <time>`, the time of the courier's newest event);
 * Pengiriman's trail newest first, the courier's note under each status, then *Read … from Biteship*. The chip is not
 * repeated in Pengiriman, the ⚠ mark and the strip are gone, and the page open made ONE read.
 */
export const SellerInTransit: Story = {
  name: "Seller — in transit: the chip after the resi, the trail in Pengiriman",
  beforeEach: tracked101({ state: "tracked", history: IN_TRANSIT, readMinutesAgo: 10 }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    const reference = canvas.getByTestId("order-reference-receipt");
    const chip = await within(reference).findByTestId("tracking-chip", {}, { timeout: 4000 });
    await expect(chip).toHaveAttribute("data-status", "in_transit");
    await expect(chip.textContent).toMatch(/^In transit · \d{1,2} \w{3}/);

    const trail = await within(leg).findByTestId("shipment-outbound-trail", {}, { timeout: 4000 });
    await expect(within(trail).getAllByTestId(/^shipment-outbound-trail-event-/)).toHaveLength(3);
    await expect(within(trail).getByTestId("shipment-outbound-trail-event-0")).toHaveTextContent("In transit");
    await expect(within(trail).getByTestId("shipment-outbound-trail-event-0")).toHaveTextContent(IN_TRANSIT[0]!.note);
    await expect(within(trail).getByTestId("shipment-outbound-trail-event-2")).toHaveTextContent("Picked up by the courier");
    await expect(within(leg).getByTestId("shipment-outbound-trail-read")).toHaveTextContent(/^Read .+ from Biteship$/);

    await expect(within(leg).queryByTestId("tracking-chip")).toBeNull();
    await expect(within(leg).queryByTestId("empty-note")).toBeNull();
    await expectNoGapMarks(canvasElement);
    await waitFor(() => expect(trackingScenario.asked).toEqual([{ channelId: 91n, resi: RESI() }]));
  },
};

/** DELIVERED — a green chip (`Delivered · …`), and the courier's whole trail, its newest row the delivery. */
export const SellerDelivered: Story = {
  name: "Seller — delivered: the chip and the whole trail",
  beforeEach: tracked101({ state: "tracked", history: DELIVERED, readMinutesAgo: 10 }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    const chip = await canvas.findByTestId("tracking-chip", {}, { timeout: 4000 });
    await expect(chip).toHaveAttribute("data-status", "delivered");
    await expect(chip).toHaveTextContent(/^Delivered · /);
    await expect(within(leg).getAllByTestId(/^shipment-outbound-trail-event-/)).toHaveLength(5);
    // The courier's notes as the courier wrote them — upper case and all.
    await expect(within(leg).getByTestId("shipment-outbound-trail-event-0")).toHaveTextContent("DELIVERED TO BU ANI (YBS)");
    // Biteship has no *arrived in the city*: that row reads *In transit*, with the courier's own note.
    await expect(within(leg).getByTestId("shipment-outbound-trail-event-2")).toHaveTextContent(/^In transit.* · RECEIVED AT DESTINATION BANDUNG$/);
  },
};

/**
 * NOT TRACKABLE — the courier has no Biteship code: no chip, and the trail's place says the courier is not tracked in
 * the app, with the courier's own page (its #103 link) to open instead.
 */
export const SellerNotTrackable: Story = {
  name: "Seller — not trackable: a line pointing at the courier's site",
  beforeEach: tracked101({ state: "notFound" }, { "91": "" }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    const message = await within(leg).findByTestId("shipment-outbound-trail-message", {}, { timeout: 4000 });
    await expect(message).toHaveAttribute("data-state", "notTrackable");
    await expect(message).toHaveTextContent("This courier is not tracked in the app — open on the courier's site");
    const link = within(message).getByTestId("shipment-outbound-trail-courier-link");
    await expect(link).toHaveAttribute("href", JNE_LINK.replace("{resi}", encodeURIComponent(RESI())));
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");

    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expectNoGapMarks(canvasElement);
  },
};

/** NOT TRACKABLE, AND THE COURIER HAS NO LINK EITHER — the line alone, no ↗. */
export const SellerNotTrackableNoLink: Story = {
  name: "Seller — not trackable, no courier link: the line alone",
  beforeEach: [tracked101({ state: "notFound" }, { "91": "" }), () => trackingLinksForStory({})],
  play: async ({ canvasElement }) => {
    const { leg } = await sellerLeg(canvasElement);

    const message = await within(leg).findByTestId("shipment-outbound-trail-message", {}, { timeout: 4000 });
    await expect(message).toHaveTextContent(/^This courier is not tracked in the app$/);
    await expect(within(message).queryByTestId("shipment-outbound-trail-courier-link")).toBeNull();
  },
};

/** NOT FOUND YET — Biteship does not know the resi: no chip, and a line saying it usually shows a few hours after handover. */
export const SellerNotFound: Story = {
  name: "Seller — not found yet: a line in the trail's place",
  beforeEach: tracked101({ state: "notFound" }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    const message = await within(leg).findByTestId("shipment-outbound-trail-message", {}, { timeout: 4000 });
    await expect(message).toHaveAttribute("data-state", "notFound");
    await expect(message).toHaveTextContent("usually shows a few hours after the parcel is handed over");
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expectNoGapMarks(canvasElement);
  },
};

/**
 * THE LOOKUP FAILED, A COPY KEPT — the kept chip and trail, and in the *Read* line's place ⚠ *Could not read the latest —
 * showing the data from HH.MM*.
 */
export const SellerLookupFailedKeptCopy: Story = {
  name: "Seller — lookup failed: the kept trail, and a ⚠ line",
  beforeEach: tracked101({ state: "failed", kept: { history: IN_TRANSIT, readMinutesAgo: 45 } }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    await expect(await canvas.findByTestId("tracking-chip", {}, { timeout: 4000 })).toHaveAttribute("data-status", "in_transit");
    await expect(within(leg).getAllByTestId(/^shipment-outbound-trail-event-/)).toHaveLength(3);
    await expect(within(leg).getByTestId("shipment-outbound-trail-stale")).toHaveTextContent(
      /^Could not read the latest — showing the data from .+$/,
    );
    await expect(within(leg).queryByTestId("shipment-outbound-trail-read")).toBeNull();
  },
};

/** THE LOOKUP FAILED, NOTHING KEPT — no chip, and a line saying the courier's data could not be read. */
export const SellerLookupFailedNothingKept: Story = {
  name: "Seller — lookup failed, nothing kept: a line, no chip",
  beforeEach: tracked101({ state: "failed" }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    const message = await within(leg).findByTestId("shipment-outbound-trail-message", {}, { timeout: 4000 });
    await expect(message).toHaveAttribute("data-state", "failed");
    await expect(message).toHaveTextContent("Could not read the courier's data — try opening it again later");
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
  },
};

/** THE READ ITSELF FAILED (the service is down) — the same line as a failed lookup with nothing kept. */
export const SellerReadError: Story = {
  name: "Seller — the read fails: the failed line",
  beforeEach: tracked101({ state: "readError" }),
  play: async ({ canvasElement }) => {
    const { leg } = await sellerLeg(canvasElement);

    const message = await within(leg).findByTestId("shipment-outbound-trail-message", {}, { timeout: 8000 });
    await expect(message).toHaveAttribute("data-state", "failed");
  },
};

/**
 * NOT CONFIGURED — no Biteship key on the server (every other story's default): EXACTLY the screen before tracking — no
 * chip, *No tracking trail recorded*, the trail's ⚠ mark and the page's strip.
 */
export const SellerNotConfigured: Story = {
  name: "Seller — not configured: the screen as before tracking",
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    await waitFor(() => expect(within(leg).getByTestId("not-implemented-shippingTracking")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
    await expect(within(leg).getByTestId("empty-note")).toHaveTextContent("No tracking trail recorded");
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expect(within(leg).queryByTestId("shipment-outbound-trail")).toBeNull();
  },
};

/** A SEAT THE READ REFUSES (PermissionDenied) — the screen as before tracking, without the ⚠ (nothing is missing). */
export const SellerReadRefused: Story = {
  name: "Seller — the read is refused: today's empty note, no mark",
  beforeEach: tracked101({ state: "readError", denied: true }),
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    await waitFor(() => expect(trackingScenario.asked.length).toBeGreaterThan(0), { timeout: 4000 });
    await waitFor(() => expect(within(leg).getByTestId("empty-note")).toHaveTextContent("No tracking trail recorded"));
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expectNoGapMarks(canvasElement);
  },
};

/** NO RESI — nothing to read: no read is made, and the trail's place says a resi comes first. */
export const SellerNoResi: Story = {
  name: "Seller — no resi: no read, a line saying so",
  beforeEach: [tracked101({ state: "tracked", history: IN_TRANSIT }), resiOf101("")],
  play: async ({ canvasElement }) => {
    const { canvas, leg } = await sellerLeg(canvasElement);

    await waitFor(() => expect(within(leg).getByTestId("empty-note")).toHaveTextContent("No resi yet"));
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expectNoGapMarks(canvasElement);
    await expect(trackingScenario.asked).toHaveLength(0);
  },
};

/** ON A PHONE (390): the chip takes its own line under the resi — the row wraps, nothing runs off the reference. */
export const SellerPhone: Story = {
  name: "Seller — phone: the chip on its own line",
  globals: PHONE,
  beforeEach: tracked101({ state: "tracked", history: IN_TRANSIT, readMinutesAgo: 10 }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reference = await canvas.findByTestId("order-reference-receipt", {}, { timeout: 4000 });
    const chip = await within(reference).findByTestId("tracking-chip", {}, { timeout: 4000 });
    const copy = within(reference).getByRole("button", { name: new RegExp(RESI()) });

    await expect(chip.getBoundingClientRect().top).toBeGreaterThanOrEqual(copy.getBoundingClientRect().bottom - 1);
    await expect(reference.scrollWidth).toBeLessThanOrEqual(reference.clientWidth + 1);
    await expect(await canvas.findByTestId("shipment-outbound-trail")).toBeInTheDocument();
  },
};

// ── The warehouse's page ────────────────────────────────────────────────────────────────────────

/** RESI's field (its label and value) — the box the trail's field is pinned under. */
const resiField = (canvasElement: HTMLElement) =>
  within(canvasElement).getByTestId("order-detail-resi").parentElement!.parentElement!;

/**
 * THE WAREHOUSE — the chip after RESI's ↗, and JEJAK PENGIRIMAN as a field under RESI, in RESI's column (beside ID
 * PESANAN MARKETPLACE); no existing field moves.
 */
export const WarehouseInTransit: Story = {
  name: "Warehouse — the chip beside RESI, the trail under it",
  beforeEach: [asTeam(WAREHOUSE.id), tracked101({ state: "tracked", history: IN_TRANSIT, readMinutesAgo: 10 })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const resi = await canvas.findByTestId("order-detail-resi", {}, { timeout: 4000 });
    await expect(await within(resi).findByTestId("tracking-chip", {}, { timeout: 4000 })).toHaveAttribute("data-status", "in_transit");

    const field = await canvas.findByTestId("order-detail-tracking", {}, { timeout: 4000 });
    await expect(field).toHaveTextContent(/^Tracking trail/i);
    await expect(within(field).getAllByTestId(/^order-detail-tracking-trail-event-/)).toHaveLength(3);
    await expect(within(field).getByTestId("order-detail-tracking-trail-read")).toHaveTextContent(/from Biteship$/);

    // Pinned to RESI's column, under it — and beside ID PESANAN MARKETPLACE, which stays where it was.
    const box = field.getBoundingClientRect();
    const resiBox = resiField(canvasElement).getBoundingClientRect();
    await expect(Math.abs(box.left - resiBox.left)).toBeLessThanOrEqual(1);
    await expect(box.top).toBeGreaterThan(resiBox.bottom - 1);
    const externalRef = canvas.getByTestId("order-detail-external-ref").parentElement!.parentElement!.getBoundingClientRect();
    await expect(externalRef.left).toBeLessThan(box.left);
    await expect(Math.abs(externalRef.top - box.top)).toBeLessThanOrEqual(1);
  },
};

/** THE WAREHOUSE, AN ORDER WITH NO ID PESANAN — the trail still sits UNDER RESI in its column, never in the empty slot
 *  the auto layout would hand it (the first column). */
export const WarehouseTrailStaysUnderResi: Story = {
  name: "Warehouse — no ID PESANAN: the trail stays under RESI",
  beforeEach: [
    asTeam(WAREHOUSE.id),
    tracked101({ state: "tracked", history: IN_TRANSIT, readMinutesAgo: 10 }),
    () => {
      const row = order101();
      const saved = row.orderExternalRefId;
      row.orderExternalRefId = "";
      return () => {
        row.orderExternalRefId = saved;
      };
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId("order-detail-tracking", {}, { timeout: 4000 });

    await expect(canvas.queryByTestId("order-detail-external-ref")).toBeNull();
    const box = field.getBoundingClientRect();
    const resiBox = resiField(canvasElement).getBoundingClientRect();
    await expect(Math.abs(box.left - resiBox.left)).toBeLessThanOrEqual(1);
    await expect(box.top).toBeGreaterThan(resiBox.bottom - 1);
  },
};

/** THE WAREHOUSE, NOT FOUND YET — the field with the line, no chip. */
export const WarehouseNotFound: Story = {
  name: "Warehouse — not found yet: the field with the line",
  beforeEach: [asTeam(WAREHOUSE.id), tracked101({ state: "notFound" })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId("order-detail-tracking", {}, { timeout: 4000 });

    await expect(within(field).getByTestId("order-detail-tracking-trail-message")).toHaveAttribute("data-state", "notFound");
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
  },
};

/** THE WAREHOUSE, NOT CONFIGURED — exactly the screen before tracking: no chip, no field. */
export const WarehouseNotConfigured: Story = {
  name: "Warehouse — not configured: no chip, no field",
  beforeEach: asTeam(WAREHOUSE.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("order-detail-resi-track", {}, { timeout: 4000 });

    await waitFor(() => expect(trackingScenario.asked.length).toBeGreaterThan(0), { timeout: 4000 });
    await expect(canvas.queryByTestId("order-detail-tracking")).toBeNull();
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
  },
};

/** THE WAREHOUSE ON A PHONE (one column): RESI with its chip on its own line, then ID PESANAN, then JEJAK PENGIRIMAN. */
export const WarehousePhone: Story = {
  name: "Warehouse — phone: the trail follows ID PESANAN",
  globals: PHONE,
  beforeEach: [asTeam(WAREHOUSE.id), tracked101({ state: "tracked", history: IN_TRANSIT, readMinutesAgo: 10 })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId("order-detail-tracking", {}, { timeout: 4000 });
    const externalRef = canvas.getByTestId("order-detail-external-ref");

    await expect(field.getBoundingClientRect().top).toBeGreaterThan(externalRef.getBoundingClientRect().bottom - 1);
    const resi = canvas.getByTestId("order-detail-resi");
    await expect(resi.scrollWidth).toBeLessThanOrEqual(resi.clientWidth + 1);
  },
};

/** THE SELLER'S PAGE STANDS AS THE SELLING TEAM — for the record: the warehouse's trail field is not on it. */
export const SellerHasNoWarehouseTrailField: Story = {
  name: "Seller — the warehouse's trail field is not on the seller's page",
  beforeEach: [asTeam(SELLER.id), tracked101({ state: "tracked", history: IN_TRANSIT })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("tracking-chip", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("order-detail-tracking")).toBeNull();
  },
};
