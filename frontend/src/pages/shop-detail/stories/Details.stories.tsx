import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { unlinkShopForStory } from "../../../../.storybook/financialAccountStub";
import { setShopUrlForStory } from "../../../../.storybook/shopStub";
import { AtStore, SHOP_DETAIL_META, asMelatiOwner, loaded } from "./kit";

// SHOP DETAIL — the Shop Details panel — its fields, the two panels, the withdrawal account. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Shops/ShopDetail/Details",
  ...SHOP_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page's title is the shop's name alone; under it the Detail Toko card (owner: "untuk toko taruh detail di atas",
 * "yang sekarang saja, tapi ui kurang") — its code, its marketplace and its description, each a labelled fact; an absent
 * description reads "—". No primary CS ("di detail tidak perlu ada cs utama"), no badge by the title ("di atas tidak
 * perlu marketplace"). */
export const TheShopsFields: Story = {
  name: "Fields",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("shop-detail-name")).toHaveTextContent(/^Melati Official$/);
    const info = canvas.getByTestId("shop-detail-info");
    await expect(info).toHaveTextContent("Shop Details");
    await expect(within(info).getByTestId("shop-detail-code")).toHaveTextContent("MEL-SHP");
    await expect(within(info).getByTestId("shop-detail-marketplace")).toHaveTextContent("Shopee");
    // No primary CS in the card, and no marketplace beside the title — each said once, where it belongs.
    await expect(within(info).queryByTestId("shop-detail-primary")).toBeNull();
    await expect(canvas.getAllByText("Shopee")).toHaveLength(1);
    await expect(within(info).getByTestId("shop-detail-description")).toHaveTextContent("—");
  },
};

/** URL TOKO (a-shop-has-an-optional-url) — between Marketplace and Deskripsi: the link without its https:// and its
 * trailing /, opening the store in a new tab, and a copy button that copies it whole. */
export const TheShopsLink: Story = {
  name: "URL Toko",
  beforeEach: () => {
    asMelatiOwner();
    setShopUrlForStory(21n, "https://shopee.co.id/melati.official/");
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const info = canvas.getByTestId("shop-detail-info");
    const line = within(info).getByTestId("shop-detail-url");
    await expect(line).toHaveTextContent("Shop URL");
    const link = within(line).getByTestId("shop-detail-url-link");
    await expect(link).toHaveTextContent(/^shopee\.co\.id\/melati\.official$/);
    await expect(link).toHaveAttribute("href", "https://shopee.co.id/melati.official/");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // The copy button copies the WHOLE link, scheme and all.
    const copy = within(line).getByTestId("shop-detail-url-copy");
    await expect(copy).toHaveAccessibleName("Copy: https://shopee.co.id/melati.official/");
    await expect(copy).toHaveTextContent(/^$/);

    // Between Marketplace and Deskripsi.
    const after = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    await expect(after(within(info).getByTestId("shop-detail-marketplace"), line)).toBe(true);
    await expect(after(line, within(info).getByTestId("shop-detail-description"))).toBe(true);
  },
};

/** A shop with no link reads "—" on its URL Toko line, as Deskripsi does — no link, no copy. */
export const NoLinkReadsADash: Story = {
  name: "No link",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const line = within(canvas.getByTestId("shop-detail-info")).getByTestId("shop-detail-url");
    await expect(line).toHaveTextContent("Shop URL");
    await expect(line).toHaveTextContent("—");
    await expect(within(line).queryByTestId("shop-detail-url-link")).toBeNull();
    await expect(within(line).queryByTestId("shop-detail-url-copy")).toBeNull();
  },
};

/** Two panels, detail and access (owner: "space terlalu banyak, coba jadi 2 panel, detail dan akses") — side by side
 * from `lg`, the detail on the left, half and half ("detail terlalu kecil"); narrower, the detail stacks above. */
export const DetailAndAccessAreTwoPanels: Story = {
  name: "Two panels",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const info = canvas.getByTestId("shop-detail-info").getBoundingClientRect();
    const users = canvas.getByTestId("shop-users-section").getBoundingClientRect();
    if (window.matchMedia("(min-width: 64em)").matches) {
      await expect(Math.abs(info.top - users.top)).toBeLessThan(2);
      await expect(info.right).toBeLessThanOrEqual(users.left);
      await expect(Math.abs(users.width - info.width)).toBeLessThan(2);
    } else {
      await expect(info.bottom).toBeLessThanOrEqual(users.top);
    }
  },
};

/** AKUN PENARIKAN under the details (owner: "di bawah detail ada akun penarikan, jika tidak ada kasih link ke
 * rekeningnya") — Melati Official withdraws into BCA Operasional: its name, its number, its holder; Open Account goes
 * to it. */
export const TheWithdrawalAccountIsUnderTheDetails: Story = {
  name: "Withdrawal account",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const card = await canvas.findByTestId("shop-withdrawal-account", {}, { timeout: 3000 });
    await expect(card).toHaveTextContent("BCA Operasional");
    await expect(card).toHaveTextContent("1234567890");
    await expect(card).toHaveTextContent("PT Melati Sejahtera");

    const details = canvas.getByTestId("shop-detail-info").getBoundingClientRect();
    await expect(details.bottom).toBeLessThanOrEqual(canvas.getByTestId("shop-withdrawal-card").getBoundingClientRect().top);

    await userEvent.click(canvas.getByTestId("shop-withdrawal-open"));
    await waitFor(() => expect(canvas.getByTestId("at-account")).toBeInTheDocument());
  },
};

/** A shop that withdraws into no account says so, in the warning role, and links to the accounts — where a shop is
 * linked to one. */
export const NoWithdrawalAccountLinksToTheAccounts: Story = {
  name: "No withdrawal account",
  render: () => <AtStore />,
  beforeEach: () => {
    asMelatiOwner();
    unlinkShopForStory(22n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const none = await canvas.findByTestId("shop-withdrawal-none", {}, { timeout: 3000 });
    await expect(none).toHaveTextContent("No withdrawal account");

    await userEvent.click(canvas.getByTestId("shop-withdrawal-open-accounts"));
    await waitFor(() => expect(canvas.getByTestId("at-accounts")).toBeInTheDocument());
  },
};
