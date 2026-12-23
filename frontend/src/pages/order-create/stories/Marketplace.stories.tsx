import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { orderDraftClient } from "../../../api/clients";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ORDER_CREATE_META, RoutedFromDraft202, asMelatiWithMaps } from "./kit";

// ORDER CREATE — the Marketplace a draft opens the form with (an-extension-draft-carries-its-marketplace, owner,
// 2026-12-11: *"draft from extension send to marketplace type, so in draft when finalize, it filled"*). The side panel's
// draft says which marketplace's tab it was read on; the form opened from it starts its Marketplace — the filter over
// the team's shops — with it, so the shop list is that marketplace's shops even when the draft names no shop. ⚠ my spec:
// a draft with none takes its shop's; a shop on another marketplace wins (a seeded shop is never cleared).
//
// Draft 202 (MEL-9002, Melati Store) is reshaped HERE, by a spy over its detail read, so every other story opening it
// keeps the stub's draft. Melati's shops: 21 Melati Official (Shopee), 22 Melati Store (Tokopedia), 23 Melati Grosir
// (Lazada), 25 Melati TikTok (TikTok Shop).

const meta = {
  title: "Pages/Selling/Orders/Form/Marketplace",
  ...ORDER_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Draft 202 as the server answers it with this marketplace and shop — the rest of the stub's answer untouched. */
function draft202As(marketplace: Marketplace, shopId: bigint) {
  return () => {
    asMelatiWithMaps();
    const real = orderDraftClient.orderDraftDetail.bind(orderDraftClient);
    const detail = spyOn(orderDraftClient, "orderDraftDetail").mockImplementation((async (
      ...args: Parameters<typeof real>
    ) => {
      const res = await real(...args);
      if (res.draft?.id === 202n) {
        res.draft.marketplace = marketplace;
        res.draft.shopId = shopId;
      }

      return res;
    }) as never);

    return () => detail.mockRestore();
  };
}

/** The form has taken the draft — its buyer is in. */
async function seeded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("order-create-customer-name")).toHaveValue("Pak Mamat"), { timeout: 4000 });

  return canvas;
}

/** The shops the open shop list offers, by id. */
async function offeredShops(canvasElement: HTMLElement): Promise<string[]> {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByTestId("shop-select"));
  await waitFor(() => expect(canvasElement.querySelector('[data-testid^="shop-select-option-"]')).not.toBeNull());

  return Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-testid^="shop-select-option-"]')).map(
    (option) => option.dataset.testid!.replace("shop-select-option-", ""),
  );
}

/** A TikTok Shop draft with no shop: Marketplace reads TikTok, its helper says it narrows the list, and the list is
 *  Melati's one TikTok shop. */
async function fromATiktokDraft(canvasElement: HTMLElement, help: string) {
  const canvas = await seeded(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("marketplace-select")).toHaveTextContent("TikTok"));
  await expect(canvas.getByText(help)).toBeVisible();
  await expect(canvas.getByTestId("shop-select")).toHaveValue("");
  await expect(await offeredShops(canvasElement)).toEqual(["25"]);
}

export const FromATiktokDraftMarketplaceFilled: Story = {
  name: "From a TikTok draft — Marketplace filled, the shop list its shops (en)",
  render: () => <RoutedFromDraft202 />,
  beforeEach: draft202As(Marketplace.TIKTOK, 0n),
  play: async ({ canvasElement }) => {
    await fromATiktokDraft(canvasElement, "Narrows the shop list below.");
  },
};

export const FromATiktokDraftMarketplaceFilledId: Story = {
  name: "Dari draf TikTok — Marketplace terisi, daftar toko hanya tokonya (id)",
  render: () => <RoutedFromDraft202 />,
  beforeEach: draft202As(Marketplace.TIKTOK, 0n),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await fromATiktokDraft(canvasElement, "Mempersempit daftar toko di bawah.");
  },
};

// ⚠ my spec — A DRAFT WITH ONLY A SHOP (pushed before the draft carried its marketplace, or by an app that sends none):
// the form takes the shop's marketplace, and the shop stays.
export const ADraftWithOnlyAShop: Story = {
  name: "A draft with only a shop — Marketplace is the shop's",
  render: () => <RoutedFromDraft202 />,
  beforeEach: draft202As(Marketplace.UNSPECIFIED, 25n),
  play: async ({ canvasElement }) => {
    const canvas = await seeded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("marketplace-select")).toHaveTextContent("TikTok"));
    await waitFor(() => expect(canvas.getByTestId("shop-select")).toHaveValue("Melati TikTok"));
  },
};

// ⚠ my spec — A SHOP ON ANOTHER MARKETPLACE: the draft says TikTok Shop but names Melati Official, a Shopee shop (old or
// hand-made data — the panel offers only the tab's shops). The shop wins: Marketplace reads Shopee and the shop is
// KEPT, never cleared by a filter that disagrees with it.
export const ADisagreeingShopIsKept: Story = {
  name: "A shop on another marketplace — the shop kept, Marketplace the shop's",
  render: () => <RoutedFromDraft202 />,
  beforeEach: draft202As(Marketplace.TIKTOK, 21n),
  play: async ({ canvasElement }) => {
    const canvas = await seeded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("marketplace-select")).toHaveTextContent("Shopee"));
    await waitFor(() => expect(canvas.getByTestId("shop-select")).toHaveValue("Melati Official"));
    // The list is the shop's marketplace's — and the shop is still picked after it opened: no late clear.
    await expect(await offeredShops(canvasElement)).toEqual(["21"]);
    await expect(canvas.getByTestId("shop-select")).toHaveValue("Melati Official");
    await expect(canvas.getByTestId("marketplace-select")).toHaveTextContent("Shopee");
  },
};
