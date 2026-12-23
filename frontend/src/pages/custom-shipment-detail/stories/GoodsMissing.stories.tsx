import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { goodsMissingForStory } from "../../../../.storybook/customShipmentStub";
import { PHONE, SELLING_META, clearToasts, sellingAt } from "../../../features/customShipment/storyKit";
import { noteRowIds, seedGoodsMissing } from "../../../features/customShipment/goodsMissingStoryKit";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";

// *BARANG TIDAK KETEMU* — backlog #88 P6, `missing-goods-leave-a-note-on-the-custom-shipment`, LIVE: the TEAM's side.
// Toko Melati (12), its Owner, on the detail page; the warehouse's notes the server holds are seeded into the stub
// (goodsMissingStoryKit's seedGoodsMissing) and read back as the parcel's `goods_missing` and its GOODS_MISSING trail rows.
//
//   801  sample, Diminta — Gudang Pusat cannot find its 3 Beras on A-01-1
//   803  reship, Diminta — restock 512's 4 broken Kecap already thrown away
//   804  sample, handed over — no note: nothing drawn
//
// What it pins: the notice above the parcel — one dated line — how many on the product's row, and the trail step with each
// product as an identity card (the-goods-not-found-are-identity-cards-in-the-trail), the parcel STILL Diminta with
// Batalkan in the header (a-custom-shipment-is-cancelled-only-while-requested) — the team decides; its cancel is the
// one write, and after it the notice goes while the trail keeps the note.

const At801 = sellingAt("/inventories/custom-shipments/801");
const At803 = sellingAt("/inventories/custom-shipments/803");
const At804 = sellingAt("/inventories/custom-shipments/804");

// The notes the meta seeds, by parcel — filled in before every story.
let seeded: Record<string, bigint> = {};

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/GoodsMissing",
  component: At801,
  ...SELLING_META,
  beforeEach: () => {
    SELLING_META.beforeEach();
    seeded = seedGoodsMissing("801", "803", "806");
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("custom-shipment-detail-page", {}, { timeout: 4000 });
  return canvas;
}

// The trail reads newest first (a-timeline-reads-newest-first), so each list below is latest → oldest.
const kinds = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipment-timeline").querySelectorAll("[data-kind]")).map((row) =>
    row.getAttribute("data-kind"),
  );

const writes = () => customShipmentWrites().map((c) => ({ rpc: c.rpc, ...c.req }));

// THE TEAM READS THE NOTE — at the top, one line: not found, and when it was recorded. The parcel is still Diminta and
// Batalkan is in the header; the trail step says who wrote it, the warehouse's note, and what is missing from which rack.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);
    const row = `custom-shipment-timeline-missing-${seeded["801"]}`;

    const notice = await canvas.findByTestId("custom-shipment-goods-missing-notice");
    await expect(notice).toHaveAttribute("data-side", "selling");
    await expect(canvas.getByTestId("custom-shipment-goods-missing-notice-title")).toHaveTextContent(/^Goods not found, recorded on /);

    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Requested");
    await expect(canvas.getByTestId("custom-shipment-action-cancel-801")).toBeVisible();
    // The warehouse's act is never the team's.
    await expect(canvas.queryByTestId("custom-shipment-goods-missing-open")).toBeNull();

    await expect(kinds(canvasElement)).toEqual(["goods-missing", "created"]);
    await waitFor(() => expect(canvas.getByTestId(`${row}-by`)).toHaveTextContent("Budi Santoso"));
    await expect(canvas.getByTestId(`${row}-title`)).toHaveTextContent("Goods missing");
    await expect(canvas.getByTestId(`${row}-note`)).toHaveTextContent("Sudah cek A-01-1");
    await expect(canvas.getByTestId(`${row}-product-74`)).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(canvas.getByTestId(`${row}-count-74`)).toHaveTextContent("3 pcs");
    await expect(canvas.getByTestId(`${row}-line-74-41`)).toHaveTextContent("A-01-1");
  },
};

export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-goods-missing-notice")).toBeVisible(), { timeout: 5000 });
    // Batalkan is at the foot of Barang on a phone, its icon beside Ubah Ongkir.
    await expect(canvas.getByTestId("custom-shipment-detail-foot")).toContainElement(canvas.getByTestId("custom-shipment-action-cancel-801"));
    await fitsTheScreen(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-detail-tab-timeline"));
    await waitFor(() => expect(canvas.getByTestId(`custom-shipment-timeline-missing-${seeded["801"]}-product-74`)).toBeVisible());
    await fitsTheScreen(canvasElement);
  },
};

// THE TEAM DECIDES: CANCEL — the one write is the team's own CustomShipmentCancel; the parcel reads Dibatalkan, the notice
// goes (nothing waits on the team any more) and the trail keeps the note before the cancel.
export const TheTeamCancelsAfterTheNote: Story = {
  name: "The team cancels after the note",
  play: async ({ canvasElement }) => {
    clearToasts();
    const canvas = await opened(canvasElement);
    await canvas.findByTestId("custom-shipment-goods-missing-notice");

    await userEvent.click(canvas.getByTestId("custom-shipment-action-cancel-801"));
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Cancelled"));
    await expect(writes()).toEqual([expect.objectContaining({ rpc: "CustomShipmentCancel", teamId: 12n, id: 801n })]);
    await expect(canvas.queryByTestId("custom-shipment-goods-missing-notice")).toBeNull();
    await expect(kinds(canvasElement)).toEqual(["status", "goods-missing", "created"]);
  },
};

// A RESHIP'S NOTE — the broken units were never on a rack, so the trail's card says so where a rack would be.
export const AReshipsNote: Story = {
  name: "A reship's note",
  render: () => <At803 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await canvas.findByTestId("custom-shipment-goods-missing-notice");
    const row = `custom-shipment-timeline-missing-${seeded["803"]}`;
    await expect(canvas.getByTestId(`${row}-count-76`)).toHaveTextContent("4 pcs");
    await expect(canvas.getByTestId(`${row}-line-76-0`)).toHaveTextContent("Broken, never on a rack");
    await expect(canvas.getByTestId("custom-shipment-action-cancel-803")).toBeVisible();
  },
};

// A PARCEL WITH NO NOTE draws nothing new — the page is today's.
export const NothingWithoutANote: Story = {
  name: "Nothing without a note",
  render: () => <At804 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.queryByTestId("custom-shipment-goods-missing-notice")).toBeNull();
    await expect(kinds(canvasElement)).toEqual(["status", "status", "created"]);
  },
};

// RECORDED AGAIN — the warehouse may note a parcel again while Diminta (the-goods-missing-prototype-is-accepted's
// default): each note is its own trail step with its own cards, and the notice is the LATEST's date.
export const RecordedAgainTheNoticeReadsTheLatest: Story = {
  name: "Recorded again · a step each",
  beforeEach: () => {
    goodsMissingForStory(801n, {
      lines: [{ itemId: 80101n, rackId: 41n, quantity: 1n }],
      note: "Tinggal satu yang tidak ada.",
      actorUserId: 62n,
      atUnix: BigInt(Math.floor(Date.now() / 1000) - 600),
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await waitFor(() => expect(noteRowIds(canvasElement)).toHaveLength(2));
    await expect(kinds(canvasElement)).toEqual(["goods-missing", "goods-missing", "created"]);
    const latest = noteRowIds(canvasElement).find((id) => id !== `custom-shipment-timeline-missing-${seeded["801"]}`)!;
    await expect(canvas.getByTestId(`${latest}-count-74`)).toHaveTextContent("1 pcs");
    await expect(canvas.getByTestId(`${latest}-note`)).toHaveTextContent("Tinggal satu yang tidak ada.");
    await expect(canvas.getByTestId(`custom-shipment-timeline-missing-${seeded["801"]}-note`)).toHaveTextContent("Sudah cek A-01-1");
  },
};
