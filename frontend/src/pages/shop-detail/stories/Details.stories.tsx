import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { unlinkShopForStory } from "../../../../.storybook/financialAccountStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { closeShopForStory, setShopUrlForStory } from "../../../../.storybook/shopStub";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { AtStore, SHOP_DETAIL_META, asMelatiOwner, loaded } from "./kit";

// SHOP DETAIL — the Shop Details panel — its fields, the two panels, the withdrawal account. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Shops/Detail/Details",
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

/** AKUN TOKO under the details (owner: "di bawah detail ada akun penarikan, jika tidak ada kasih link ke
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

/** A shop that withdraws into no account says so, in the warning role; to a person who may not set the link (a CS)
 * it links to the accounts — where a shop is linked to one — and offers no Link Account. */
export const NoWithdrawalAccountLinksToTheAccounts: Story = {
  name: "No withdrawal account",
  render: () => <AtStore />,
  beforeEach: () => {
    asMelatiOwner();
    asRole(Role.SELLING_CS)();
    unlinkShopForStory(22n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const none = await canvas.findByTestId("shop-withdrawal-none", {}, { timeout: 3000 });
    await expect(none).toHaveTextContent("No shop account");
    await expect(canvas.queryByTestId("shop-withdrawal-link")).toBeNull();

    await userEvent.click(canvas.getByTestId("shop-withdrawal-open-accounts"));
    await waitFor(() => expect(canvas.getByTestId("at-accounts")).toBeInTheDocument());
  },
};

// ── THE CARD SETS THE LINK ITSELF (the-withdrawal-account-is-set-from-the-shop-side) ────────────────────────────────
// For whoever may already press the account page's *Point a Shop* (canSetShopAccount — the owner and admin), never on a
// closed shop; both open the Shops list's own dialog (Features/FinancialAccount/ShopAccountDialog holds its lines).

/** Opens the card's dialog with `button`, picks `accountId`, and hands the dialog back once the line is under the pick. */
async function setFromTheCard(canvas: ReturnType<typeof within>, button: string, accountId: bigint) {
  await userEvent.click(canvas.getByTestId(button));
  const dialog = await screen.findByTestId("shop-account", {}, { timeout: 4000 });
  await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
  const d = within(dialog);
  await userEvent.click(d.getByTestId("shop-account-select"));
  const option = await d.findByTestId(`shop-account-select-option-${accountId}`);
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
  await d.findByTestId("shop-account-current", {}, { timeout: 4000 });

  return d;
}

/** NONE, for the owner: *Link Account* takes *Open Financial Accounts*' place; the dialog links the shop's first
 * account and the card reads it at once. */
export const NoWithdrawalAccountLinksOneHere: Story = {
  name: "None — Link Account",
  render: () => <AtStore />,
  beforeEach: () => {
    asMelatiOwner();
    unlinkShopForStory(22n);
  },
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("shop-withdrawal-none", {}, { timeout: 3000 });
    await expect(canvas.getByTestId("shop-withdrawal-link")).toHaveTextContent(/^Link Account$/);
    await expect(canvas.queryByTestId("shop-withdrawal-open-accounts")).toBeNull();

    const d = await setFromTheCard(canvas, "shop-withdrawal-link", 1301n);
    await expect(d.getByText("Shop Account for Melati Store")).toBeVisible();
    await expect(d.getByTestId("shop-account-current")).toHaveTextContent("Melati Store names no account yet");
    await waitFor(() => expect(d.getByTestId("shop-account-save")).toBeEnabled());
    await userEvent.click(d.getByTestId("shop-account-save"));

    await waitFor(() => expect(screen.queryByTestId("shop-account")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("shop-withdrawal-name")).toHaveTextContent("BCA Operasional"), { timeout: 5000 });
    await expect(canvas.queryByTestId("shop-withdrawal-none")).toBeNull();
    await toastSays("Melati Store withdraws into BCA Operasional now");
  },
};

/** LINKED, for the owner: *Change Account* sits beside *Open Account* on the account's row; the dialog moves the shop
 * and the card reads the new account. */
export const TheOwnerChangesTheAccount: Story = {
  name: "Linked — Change Account",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("shop-withdrawal-account", {}, { timeout: 3000 });
    const change = canvas.getByTestId("shop-withdrawal-change");
    const open = canvas.getByTestId("shop-withdrawal-open");
    await expect(change).toHaveTextContent(/^Change Account$/);
    // Beside it: one line, Change first.
    await expect(Math.abs(change.getBoundingClientRect().top - open.getBoundingClientRect().top)).toBeLessThan(2);
    await expect(change.getBoundingClientRect().right).toBeLessThanOrEqual(open.getBoundingClientRect().left);

    const d = await setFromTheCard(canvas, "shop-withdrawal-change", 1302n);
    await expect(d.getByTestId("shop-account-current")).toHaveTextContent("it moves to BCA Gaji");
    await waitFor(() => expect(d.getByTestId("shop-account-save")).toBeEnabled());
    await userEvent.click(d.getByTestId("shop-account-save"));

    await waitFor(() => expect(canvas.getByTestId("shop-withdrawal-name")).toHaveTextContent("BCA Gaji"), { timeout: 5000 });
    await expect(canvas.getByTestId("shop-withdrawal-number")).toHaveTextContent("1234567891");
  },
};

/** A CS may not set the link: the linked card keeps *Open Account* alone. */
export const ACsCannotChangeTheAccount: Story = {
  name: "Linked — CS has no Change",
  beforeEach: () => {
    asMelatiOwner();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("shop-withdrawal-account", {}, { timeout: 3000 });
    await expect(canvas.getByTestId("shop-withdrawal-open")).toBeVisible();
    await expect(canvas.queryByTestId("shop-withdrawal-change")).toBeNull();
  },
};

/** A closed shop takes no new link (a-closed-shop-takes-no-new-account-link): its link stays and reads, but no Change
 * Account, even for the owner. */
export const AClosedShopKeepsItsAccountUnchanged: Story = {
  name: "Linked — closed shop has no Change",
  beforeEach: () => {
    asMelatiOwner();
    closeShopForStory(21n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("shop-closed-banner")).toBeInTheDocument(), { timeout: 3000 });
    await expect(await canvas.findByTestId("shop-withdrawal-name", {}, { timeout: 3000 })).toHaveTextContent("BCA Operasional");
    await expect(canvas.getByTestId("shop-withdrawal-open")).toBeVisible();
    await expect(canvas.queryByTestId("shop-withdrawal-change")).toBeNull();
  },
};

/** NONE ON A PHONE, for the owner: *Link Account* under the hint, inside the card. */
export const TheNoneCardOnAPhone: Story = {
  name: "None — phone",
  globals: { viewport: { value: "mobile2" } },
  render: () => <AtStore />,
  beforeEach: () => {
    asMelatiOwner();
    unlinkShopForStory(22n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("shop-withdrawal-none", {}, { timeout: 3000 });
    const card = canvas.getByTestId("shop-withdrawal-card").getBoundingClientRect();
    const link = canvas.getByTestId("shop-withdrawal-link").getBoundingClientRect();
    await expect(link.left).toBeGreaterThanOrEqual(card.left);
    await expect(link.right).toBeLessThanOrEqual(card.right);
    await expect(canvas.queryByTestId("shop-withdrawal-open-accounts")).toBeNull();
  },
};

/** ON A PHONE the two buttons go under the account when they do not fit beside it — nothing runs past the card. */
export const TheCardOnAPhone: Story = {
  name: "Linked — phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("shop-withdrawal-account", {}, { timeout: 3000 });
    const card = canvas.getByTestId("shop-withdrawal-card").getBoundingClientRect();
    for (const id of ["shop-withdrawal-change", "shop-withdrawal-open", "shop-withdrawal-name"]) {
      const box = canvas.getByTestId(id).getBoundingClientRect();
      await expect(box.left).toBeGreaterThanOrEqual(card.left);
      await expect(box.right).toBeLessThanOrEqual(card.right);
    }
    await expect(canvas.getByTestId("shop-withdrawal-name")).toHaveTextContent("BCA Operasional");
  },
};
