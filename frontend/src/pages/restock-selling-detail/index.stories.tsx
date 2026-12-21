import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { atThePhonesFoot } from "../../components/chrome/phoneFootStory";
import { SELLING_DETAIL_META, loaded } from "./stories/kit";

// RESTOCK SELLING DETAIL — the screen as it is, on a desktop and on a phone: Default and Mobile sit FIRST, straight
// under RestockSellingDetail (owner: *"default dan mobile taruh di depan saja"*). The same title also holds the folders
// below, so Storybook draws RestockSellingDetail as a folder with these two stories leading it. Its rules are grouped
// by the part of the screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions     the header's acts, by status, and the acts they run
//   Header      the title row — the order ID leading, the references, and a phone's bar and one action
//   Notes       Catatan — one note per writer, edited on the page, on a phone in a sheet
//   Payment     the receipt, the paying account, and the courier's charge on its own
//   Products    the lines — their adjustment, the broken units' photo, where each was bought
//   States      the restock in each status, as it opens
//   Timeline    Riwayat — the trail and its edit rows

const meta = {
  title: "Pages/Selling/Inventories/Restock/Detail",
  ...SELLING_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The browser tab names the restock by the order id its title leads with (the-browser-tab-names-the-page-and-its-record). */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await tabTitleIs("INV/2026/10/1001 · PDC Warehouse");
  },
};

// A PHONE (the-restock-detail-follows-the-screen-rules) — THE SECTIONS ARE TABS, as the warehouse's page
// (the-phones-warehouse-restock-is-in-tabs): every pill in sight, Pembayaran a tab of its own
// (the-phones-payment-is-its-own-tab), Produk picked and its panel the one shown; the acts at the phone's foot, the edit
// the big button (a-phone-pages-main-act-is-the-big-button-at-the-foot); the title at 20px.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const tabs = canvas.getAllByRole("tab");
    await expect(tabs.map((tab) => tab.textContent)).toEqual(["Products", "Payment", "Delivery", "Tags", "Note", "Timeline"]);
    await expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    for (const tab of tabs) await expect(tab.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await expect(canvas.getByRole("tabpanel", { name: "Products" })).toBe(canvas.getByTestId("restock-detail-products"));
    await expect(canvas.queryByTestId("restock-detail-info")).toBeNull();
    await atThePhonesFoot(canvas.getByTestId("restock-action-edit-501"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    // EVERY TITLE ON A PHONE IS 20px, this one too, not 26 (every-phone-title-is-20px) — and the order id reads whole,
    // uncut. The sticky bar's title is the same size.
    const title = canvas.getByTestId("restock-detail-title");
    await expect(getComputedStyle(title).fontSize).toBe("20px");
    const value = [...title.querySelectorAll<HTMLElement>("*")].filter((el) => el.scrollWidth > el.clientWidth + 1);
    await expect(value).toHaveLength(0);
  },
};
