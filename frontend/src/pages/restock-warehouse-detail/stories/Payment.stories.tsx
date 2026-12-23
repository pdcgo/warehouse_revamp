import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { signedForWithAChargeForStory } from "../../../features/restock/storyRestock";
import { restockCodPaidForStory } from "../../../../.storybook/restockStub";
import { userEvent } from "../../../lib/userEventStory";
import { At501, At503, WAREHOUSE_DETAIL_META, loaded } from "./kit";

// RESTOCK WAREHOUSE DETAIL — the ongkir this warehouse paid at the door, a fact in Kiriman, and its slip; the label photo
// it opens from Kiriman too.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail/Payment",
  ...WAREHOUSE_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE ONGKIR THIS WAREHOUSE PAID (owner: *"ongkirnya yang dibayar gudang … dibayar selling kita tidak perlu tahu"*,
// the-warehouse-sees-the-ongkir-it-paid) — 503's 5.000, its note, owed back by the selling team: a fact in Kiriman, after
// the courier, not a section of its own. No restock total, and not the selling team's own ongkir. Under it ONE short line
// (owner, 2026-12-17: *"atau kasih saja singkat akan ditagih ke tim"*, the-warehouse-detail-says-its-cod-short).
export const TheCouriersChargeIsOwedBack: Story = {
  name: "Courier's charge owed back",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const delivery = canvas.getByTestId("restock-detail-info");

    await expect(canvas.queryByTestId("restock-detail-total")).toBeNull();
    await expect(canvas.queryByTestId("restock-detail-shipping")).toBeNull();
    await expect(canvas.queryByTestId("restock-detail-courier-charge-card")).toBeNull();
    await expect(within(delivery).getByTestId("restock-detail-courier-charge")).toHaveTextContent("Rp 5.000");
    await expect(within(delivery).getByTestId("restock-detail-courier-charge-note")).toHaveTextContent("Ongkos bongkar di gudang");
    await expect(within(delivery).getByTestId("restock-detail-courier-charge-owed")).toHaveTextContent(
      /^To be billed to the selling team$/,
    );
  },
};

// the-restocks-warehouse-opens-its-label-photo — the warehouse the restock is going to opens the selling team's label
// photo, to match the box at its door: a link minted on click by RestockReceiptPhoto (checked to be this warehouse's
// restock, signed in-process — no share), never an href on the page.
export const TheWarehouseOpensTheLabelPhoto: Story = {
  name: "Label photo",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    const button = canvas.getByTestId("restock-detail-receipt-photo-open");
    await expect(button).toHaveTextContent("Open Label Photo");
    await expect(canvas.getByTestId("restock-detail-tracking").querySelector("a")).toBeNull();
    await userEvent.click(button);

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.invalid/restock-photo/doc-restock-503-label",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    open.mockRestore();
  },
};

// THE CHARGE NOTED AT TANDAI TIBA IS SHOWN, AS NOTED (the-courier-charge-is-noted-at-tiba-and-final-at-terima) — 501
// signed for with Rp 15.000, its note and its slip: Kiriman reads them as it reads Terima's, the slip opens, and the line
// under is the same short one as Terima's (the-warehouse-detail-says-its-cod-short) — it no longer says final at Terima.
export const TheChargeNotedAtTibaIsShown: Story = {
  name: "Ongkir · noted at Tiba",
  render: () => <At501 />,
  beforeEach: () => signedForWithAChargeForStory(501n, 15000, "Biaya COD", "doc-tiba-slip"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const delivery = canvas.getByTestId("restock-detail-info");

    await expect(within(delivery).getByTestId("restock-detail-courier-charge")).toHaveTextContent("Rp 15.000");
    await expect(within(delivery).getByTestId("restock-detail-courier-charge-note")).toHaveTextContent("Biaya COD");
    await expect(within(delivery).getByTestId("restock-detail-courier-charge-owed")).toHaveTextContent(
      /^To be billed to the selling team$/,
    );
    const slip = await within(delivery).findByTestId("restock-detail-courier-photo", {}, { timeout: 4000 });
    await userEvent.click(within(slip).getByTestId("restock-detail-courier-photo-open"));
    const whole = await screen.findByTestId("restock-detail-courier-photo-dialog");
    await waitFor(() => expect(whole).toBeVisible());
    await expect(within(whole).getByRole("img")).toHaveAttribute("src", expect.stringMatching(/#doc-tiba-slip$/));
  },
};

// NO ONGKIR SAYS SO, SHORT (owner, 2026-12-17: *"ongkir cod kosong -> tulisannya tidak ada saja, teksnya sm"*,
// the-warehouse-detail-says-its-cod-short) — before the box is counted, with none noted at Tiba, the fact reads *Tidak ada*
// at `sm` (it read "—"); counted in with none, the same words (they said *Tidak ada — kurir tidak meminta apa pun di pintu*).
const saysNone = async (canvasElement: HTMLElement) => {
  const canvas = await loaded(canvasElement);
  const delivery = canvas.getByTestId("restock-detail-info");

  await expect(within(delivery).getByText("Courier COD")).toBeVisible();
  await expect(canvas.queryByTestId("restock-detail-courier-charge")).toBeNull();
  await expect(canvas.queryByTestId("restock-detail-courier-charge-owed")).toBeNull();
  const none = within(delivery).getByTestId("restock-detail-courier-charge-none");
  await expect(none).toHaveTextContent(/^None$/);
  await expect(getComputedStyle(none).fontSize).toBe("14px");
};

export const BeforeTheCountTheOngkirIsNone: Story = {
  name: "Ongkir · none yet",
  play: async ({ canvasElement }) => saysNone(canvasElement),
};

export const CountedInWithNoOngkirSaysNone: Story = {
  name: "Ongkir · none at Terima",
  render: () => <At503 />,
  beforeEach: () => restockCodPaidForStory(503n, 0, 1_765_000_000n),
  play: async ({ canvasElement }) => saysNone(canvasElement),
};

// THE COURIER'S SLIP (the-detail-pages-show-the-slip-and-the-broken-rack) — under the charge's note, opening whole: the one
// this warehouse kept at Terima, its own link (RestockDoorPhotos), no mark — its Ongkir COD sits with the info, after
// Produk.
export const TheSlipIsShownWithTheCharge: Story = {
  name: "Slip photo",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const slip = await canvas.findByTestId("restock-detail-courier-photo", {}, { timeout: 4000 });

    await expect(within(slip).queryByTestId("not-implemented-courierPhoto")).toBeNull();
    await userEvent.click(within(slip).getByTestId("restock-detail-courier-photo-open"));
    const whole = await screen.findByTestId("restock-detail-courier-photo-dialog");
    await waitFor(() => expect(whole).toBeVisible());
    await expect(within(whole).getByRole("img")).toHaveAttribute(
      "src",
      expect.stringMatching(/^data:image\/svg\+xml.*#doc-restock-503-slip$/),
    );
  },
};
