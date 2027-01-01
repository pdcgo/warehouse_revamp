import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { shopClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { searchFor } from "../../../components/pickers/serverSearchStory";
import { userEvent } from "../../../lib/userEventStory";
import { AtStore, SHOP_DETAIL_META, loaded } from "./kit";

// SHOP DETAIL — who may work on it — the primary CS, Make Primary, the picker, removing a grant. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Shops/Detail/Access",
  ...SHOP_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The people are a plain list, not a table (owner: "oke"); the primary CS wears the badge — "Primary", the card says
 * whose ("cs utama jadi utama saja"); everyone else can be made primary. */
export const ThePrimaryCsIsMarked: Story = {
  name: "Primary marked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("shop-user-primary-ani")).toBeVisible());
    await expect(canvas.getByTestId("shop-user-primary-ani")).toHaveTextContent(/^Primary$/);
    await expect(within(canvas.getByTestId("shop-users-section")).queryByRole("table")).toBeNull();
    await expect(within(canvas.getByTestId("shop-users-list")).getByTestId("shop-user-row-budi")).toBeVisible();
    await expect(canvas.queryByTestId("make-primary-ani")).toBeNull();
    await expect(canvas.getByTestId("make-primary-budi")).toBeVisible();
    await expect(canvas.queryByTestId("shop-no-primary")).toBeNull();
  },
};

/** Make Primary moves the badge. */
export const MakePrimaryMovesTheBadge: Story = {
  name: "Make primary",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // It confirms first (owner: "utama ada confirmnya"), naming who it moves from and to.
    await userEvent.click(await canvas.findByTestId("make-primary-budi"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(dialog).toHaveTextContent("Budi Santoso");
    await expect(dialog).toHaveTextContent("Ani Rahayu");
    await expect(canvas.getByTestId("shop-user-primary-ani")).toBeVisible();

    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId("shop-user-primary-budi")).toBeVisible());
    await expect(canvas.queryByTestId("shop-user-primary-ani")).toBeNull();
  },
};

/** Cancelling Make Primary leaves the primary where it was. */
export const CancellingMakePrimaryKeepsThePrimary: Story = {
  name: "Cancel make primary",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("make-primary-budi"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await expect(canvas.getByTestId("shop-user-primary-ani")).toBeVisible();
    await expect(canvas.queryByTestId("shop-user-primary-budi")).toBeNull();
  },
};

// THE ☆ CONFIRM MOVES THE PRIMARY THROUGH THE LIST'S OWN WRITE (the-primary-cs-reads-the-same-everywhere) —
// useSetShopPrimary, whose answer waits for its re-read of the shop. So the confirm stays open, busy, until the badge has
// moved; and the save writes ShopUserSetPrimary once, reads the shop once (no onChanged() on top of the hook's re-read)
// and keeps the access list it already had — who holds the shop did not change.
const shopReread = { holding: false, release: () => {} };

export const MakePrimaryIsTheListsWrite: Story = {
  name: "Make primary, shared write",
  beforeEach: () => {
    shopReread.holding = false;
    const gate = new Promise<void>((resolve) => {
      shopReread.release = resolve;
    });
    const real = shopClient.shopDetail.bind(shopClient);
    // The page's first read goes through; the one after the save waits for release().
    const detail = spyOn(shopClient, "shopDetail").mockImplementation((async (...args: Parameters<typeof real>) => {
      if (shopReread.holding) {
        await gate;
      }

      return real(...args);
    }) as typeof real);
    const write = spyOn(shopClient, "shopUserSetPrimary");
    const access = spyOn(shopClient, "shopUserList");

    return () => {
      shopReread.release();
      detail.mockRestore();
      write.mockRestore();
      access.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("shop-user-primary-ani")).toBeVisible());
    const shopReads = callsOf(shopClient.shopDetail).length;
    const accessReads = callsOf(shopClient.shopUserList).length;

    await userEvent.click(canvas.getByTestId("make-primary-budi"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    shopReread.holding = true;
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    // Written once, for Budi; the shop's re-read is out — and the confirm waits for it, busy, Ani still badged.
    await waitFor(() => expect(callsOf(shopClient.shopDetail)).toHaveLength(shopReads + 1), { timeout: 5000 });
    await expect(callsOf(shopClient.shopUserSetPrimary)).toHaveLength(1);
    await expect(callsOf(shopClient.shopUserSetPrimary)[0]![0]).toMatchObject({ teamId: 12n, shopId: 21n, userId: 62n });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(screen.getByRole("alertdialog")).toBeVisible();
    await expect(within(dialog).getByTestId("confirm-action")).toHaveAttribute("data-loading");
    await expect(canvas.getByTestId("shop-user-primary-ani")).toBeVisible();

    // The re-read answers: the badge moves, the confirm closes, the toast says so.
    shopReread.release();
    await waitFor(() => expect(canvas.getByTestId("shop-user-primary-budi")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await expect(canvas.queryByTestId("shop-user-primary-ani")).toBeNull();
    await toastSays("Primary CS changed");

    // Nothing read twice after the save: one shop re-read, the access list kept.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(callsOf(shopClient.shopDetail)).toHaveLength(shopReads + 1);
    await expect(callsOf(shopClient.shopUserList)).toHaveLength(accessReads);
    await expect(callsOf(shopClient.shopUserSetPrimary)).toHaveLength(1);
  },
};

/** No grants, no primary CS — the page says so, and why it matters. */
export const NoPrimaryCsSaysSo: Story = {
  name: "No primary",
  render: () => <AtStore />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("shop-no-primary")).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("shop-users-empty")).toBeVisible());
  },
};

/** The FIRST user granted becomes the primary CS. The picker offers the team's members (Eko is one of Toko Melati's). */
export const TheFirstGrantBecomesPrimary: Story = {
  name: "First grant is primary",
  render: () => <AtStore />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const input = within(canvas.getByTestId("shop-users-section")).getByRole("combobox");
    const eko = () => screen.getByTestId("user-select-option-eko");

    // The word, then its ANSWER: the picker opens on the team's members, Eko among them, and the answer to "eko" draws
    // the list again with new nodes — an Eko held from the members' list leaves the document under the click.
    await userEvent.click(input);
    await searchFor(input, "eko");
    await waitFor(() => expect(eko()).toBeVisible(), { timeout: 3000 });
    await userEvent.click(eko());

    await waitFor(() => expect(canvas.getByTestId("shop-add-user")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("shop-add-user"));
    await waitFor(() => expect(canvas.getByTestId("shop-user-row-eko")).toBeVisible());
    await waitFor(() => expect(canvas.getByTestId("shop-user-primary-eko")).toBeVisible());
    await expect(canvas.queryByTestId("shop-no-primary")).toBeNull();
  },
};

/** The picker shows the team's members on a click, nothing typed (owner: "select user langsung muncul usernya tanpa ketik
 * dulu"). */
export const ThePickerShowsTheMembersAtOnce: Story = {
  name: "Members at once",
  render: () => <AtStore />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(within(canvas.getByTestId("shop-users-section")).getByRole("combobox"));
    const eko = await screen.findByTestId("user-select-option-eko", {}, { timeout: 3000 });
    await waitFor(() => expect(eko).toBeVisible());
    await expect(screen.getAllByRole("option").length).toBeGreaterThan(1);
  },
};

/** A grant GIVES a shop, so the picker never offers a suspended member (a-suspended-user-is-never-picked): Citra is one of
 * Toko Melati's Customer Service, suspended — absent, while Eko is there. */
export const ThePickerNeverOffersASuspendedMember: Story = {
  name: "No suspended member",
  render: () => <AtStore />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(within(canvas.getByTestId("shop-users-section")).getByRole("combobox"));
    const eko = await screen.findByTestId("user-select-option-eko", {}, { timeout: 3000 });
    await waitFor(() => expect(eko).toBeVisible());
    await expect(screen.queryByTestId("user-select-option-citra")).toBeNull();

    // Typed for by name, still not offered.
    await userEvent.type(within(canvas.getByTestId("shop-users-section")).getByRole("combobox"), "cit", { delay: 40 });
    await waitFor(() => expect(screen.queryByTestId("user-select-option-eko")).toBeNull());
    await expect(screen.queryByTestId("user-select-option-citra")).toBeNull();
  },
};

/** Removing a grant confirms first; removing the PRIMARY's leaves the shop with none. */
export const RemovingThePrimaryLeavesNone: Story = {
  name: "Remove the primary",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("remove-shop-user-ani"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(dialog).toHaveTextContent("ani");

    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.queryByTestId("shop-user-row-ani")).toBeNull());
    await waitFor(() => expect(canvas.getByTestId("shop-no-primary")).toBeVisible());
    await expect(canvas.getByTestId("shop-user-row-budi")).toBeVisible();
  },
};

// WHO MAY WORK ON IT IS ASKED WITH THE SHOP (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — the grants
// need only the address's shop, but the access panel mounts only once the shop is drawn, so its read waited for
// ShopDetail. The page asks it beside the shop; the panel draws that answer and asks nothing of its own.
let shopHeld: HeldRpc | undefined;

export const TheGrantsAreAskedWithTheShop: Story = {
  name: "Grants asked with the shop",
  beforeEach: () => {
    // The shop answers late — its grants go out meanwhile.
    shopHeld = holdRpc(shopClient, "shopDetail");
    const spy = spyOn(shopClient, "shopUserList");

    return () => {
      shopHeld?.restore();
      spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(callsOf(shopClient.shopUserList)).toHaveLength(1), { timeout: 5000 });
    await expect(canvas.queryByTestId("shop-detail-page")).toBeNull();

    shopHeld?.release();
    const page = await loaded(canvasElement);

    await waitFor(() => expect(page.getByTestId("shop-user-primary-ani")).toBeVisible());
    await expect(callsOf(shopClient.shopUserList)).toHaveLength(1);
  },
};
