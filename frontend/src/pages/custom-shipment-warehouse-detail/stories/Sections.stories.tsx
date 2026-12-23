import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { atThePhonesFoot, isABottomDrawer } from "../../../components/chrome/phoneFootStory";
import { PHONE } from "../../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, opened, parcelAt } from "./kit";

// THE PAGE'S SECTIONS (the-warehouses-parcel-page-is-in-sections) — six cards under a nav on a desktop, four tabs on a
// phone, where the acts are at the foot of the screen.

const At802 = parcelAt("802");
const At805 = parcelAt("805");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Detail/Sections",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function openTab(canvasElement: HTMLElement, key: string) {
  const canvas = await opened(canvasElement);
  await userEvent.click(canvas.getByTestId(`custom-shipment-detail-tab-${key}`));

  return canvas.getByRole("tabpanel");
}

// EACH PART IS A SECTION OF ITS OWN, and each fact is in the one it belongs to: who receives it and the courier in Paket,
// whose it is and its kind in Info, the tags and the team's note in theirs.
export const SixSections: Story = {
  name: "Six sections on a desktop",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    const nav = [...canvasElement.querySelectorAll<HTMLElement>("[data-testid^='section-nav-']")].map((el) => el.textContent);
    await expect(nav).toEqual(["Goods", "Parcel", "Info", "Tags", "Note", "Timeline"]);

    const section = (key: string) => within(canvas.getByTestId(`custom-shipment-detail-${key}`));
    await expect(section("delivery").getByTestId("custom-shipment-detail-recipient")).toHaveTextContent("Rina Kusuma");
    await expect(section("delivery").getByTestId("custom-shipment-detail-courier")).toBeVisible();
    await expect(section("delivery").queryByTestId("custom-shipment-detail-kind")).toBeNull();
    await expect(section("info").getByTestId("custom-shipment-detail-kind")).toHaveTextContent("Sample");
    await expect(section("tags").getByTestId("custom-shipment-tags-box")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-detail-note")).toHaveTextContent("Untuk video ulasan");
    await expect(section("timeline").getByTestId("custom-shipment-timeline")).toBeVisible();
  },
};

// A PHONE'S TABS — Barang, Paket (with Info in it), Tag, Riwayat; the team's note a grey alert on Barang between the
// summary and the lines (a-single-note-is-a-grey-alert-over-the-lines), so it has no tab.
export const PhoneTabs: Story = {
  name: "Phone · four tabs, the note over the lines",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Goods", "Parcel", "Tags", "Timeline"]);
    const note = canvas.getByTestId("custom-shipment-pick-note");
    await expect(note).toHaveTextContent("Untuk video ulasan");
    const after = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(after(canvas.getByTestId("custom-shipment-detail-stats"), note)).toBe(true);
    await expect(after(note, canvas.getByTestId("custom-shipment-lines"))).toBe(true);

    const parcel = within(await openTab(canvasElement, "delivery"));
    await expect(parcel.getByTestId("custom-shipment-detail-recipient")).toHaveTextContent("Rina Kusuma");
    await expect(parcel.getByTestId("custom-shipment-detail-kind")).toHaveTextContent("Sample");
    await expect(parcel.getByTestId("custom-shipment-detail-created")).toBeVisible();
    await fitsTheScreen(canvasElement);
  },
};

// THE ACTS AT THE FOOT, ON BARANG ONLY (a-phone-pages-main-act-is-the-big-button-at-the-foot) — Ambil the big button,
// Barang Tidak Ketemu its icon beside it; the title's row has no act, its two badges beside the number
// (a-phone-titles-badges-sit-beside-it).
export const PhoneActs: Story = {
  name: "Phone · the acts at the foot",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    const pick = canvas.getByTestId("custom-shipment-pick-open");
    await atThePhonesFoot(pick);
    await expect(pick).toHaveTextContent("Pick");
    await expect(canvas.getByTestId("custom-shipment-goods-missing-open").getBoundingClientRect().right).toBeLessThan(
      pick.getBoundingClientRect().left,
    );

    const middle = (el: HTMLElement) => {
      const box = el.getBoundingClientRect();
      return (box.top + box.bottom) / 2;
    };
    const title = canvas.getByTestId("custom-shipment-title");
    await expect(Math.abs(middle(canvas.getByTestId("custom-shipment-detail-status")) - middle(title))).toBeLessThan(6);

    await openTab(canvasElement, "delivery");
    await expect(canvas.queryByTestId("custom-shipment-detail-foot")).toBeNull();
  },
};

// ONCE PICKED the one act is Serahkan, the whole width.
export const PhoneActsOncePicked: Story = {
  name: "Phone · picked, Hand Over alone",
  globals: PHONE,
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await atThePhonesFoot(canvas.getByTestId("custom-shipment-handover-open"));
    await expect(within(canvas.getByTestId("custom-shipment-detail-foot")).getAllByRole("button")).toHaveLength(1);
  },
};

// HANDED OVER — nothing left to do, and no empty bar.
export const PhoneNoActs: Story = {
  name: "Phone · handed over, no act",
  globals: PHONE,
  render: () => <At805 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Handed over");
    await expect(canvas.queryByTestId("custom-shipment-detail-foot")).toBeNull();
  },
};

// THE TAG TAB IS THE RESTOCK'S (a-phone-adds-a-tag-in-a-sheet) — the chips in a card, Tambah Tag at the foot of the
// screen opening a drawer of the parcels' tags; a tap puts one on and shuts it.
export const PhoneTags: Story = {
  name: "Phone · Add Tag at the foot, in a drawer",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const panel = within(await openTab(canvasElement, "tags"));

    await expect(panel.queryByTestId("custom-shipment-tag-add-input")).toBeNull();
    const before = panel.getAllByTestId(/^custom-shipment-tag-\d+$/).length;
    const add = panel.getByTestId("custom-shipment-tag-add-open");
    await atThePhonesFoot(add);

    await userEvent.click(add);
    const sheet = await screen.findByTestId("custom-shipment-tag-add-sheet");
    await isABottomDrawer(sheet);
    const [option] = await within(sheet).findAllByTestId(/^custom-shipment-tag-add-option-\d+$/);
    await waitFor(() => expect(option).toBeVisible());
    const name = option!.textContent!;
    await userEvent.click(option!);

    await waitFor(() => expect(screen.queryByTestId("custom-shipment-tag-add-sheet")).toBeNull());
    await waitFor(() => expect(panel.getAllByTestId(/^custom-shipment-tag-\d+$/)).toHaveLength(before + 1));
    await expect(panel.getByTestId("custom-shipment-tags")).toHaveTextContent(name);
  },
};
