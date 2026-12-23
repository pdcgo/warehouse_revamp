import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { setShopUrlForStory, shopWrites } from "../../../../.storybook/shopStub";
import { pickOption } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { SHOPS_META, loaded, shopMenu } from "./kit";

// SHOPS — the storefront's link (a-shop-has-an-optional-url): the URL Toko field of New Shop and Edit, and the ↗ beside
// a shop's name on the list and on a phone's block. The page's stories are grouped by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx. The shop's page draws the link in
// Detail Toko — ../../shop-detail/stories/Details.stories.tsx.

const meta = {
  title: "Pages/Selling/Shops/List/StoreLink",
  ...SHOPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const LINK = "https://shopee.co.id/melati.official";

/** Melati Official (21) has a storefront link; the rest have none (the meta's beforeEach still signs in as its owner). */
function withALink() {
  setShopUrlForStory(21n, LINK);
}

/**
 * Keeps a click on a new-tab link in this tab: the browser's default (a new tab) is cancelled, the click itself still
 * bubbles — so a ↗ that forgot to stop it would still open the row. Removed after the story.
 */
function noNewTabs() {
  const stay = (event: MouseEvent) => {
    if ((event.target as Element | null)?.closest?.('a[target="_blank"]')) event.preventDefault();
  };
  window.addEventListener("click", stay, true);
  return () => window.removeEventListener("click", stay, true);
}

async function openNewShop(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByTestId("open-create-shop"));
  const name = await screen.findByTestId("shop-name");
  await waitFor(() => expect(name).toBeVisible());
  await userEvent.type(name, "Melati Blibli", { delay: 20 });
  await userEvent.type(screen.getByTestId("shop-code"), "MEL-BLI", { delay: 20 });
  await userEvent.click(screen.getByTestId("marketplace-select"));
  const option = await screen.findByRole("option", { name: "Blibli" });
  await waitFor(() => expect(option).toBeVisible());
  // The list gives the focus back to its trigger a frame after the pick: a field typed into before that keeps only what
  // came first ("sho" for "shopee.co.id/melati" on a loaded PC, #383).
  await pickOption(screen.getByTestId("marketplace-select"), option);
}

const follows = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** New Shop's URL Toko sits after the marketplace and before the description, optional, with its example; the link
 * typed is sent trimmed and the new row carries its ↗. */
export const TheUrlFieldOnNewShop: Story = {
  name: "URL field",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openNewShop(canvas);

    const field = screen.getByTestId("shop-form-url");
    await expect(field).toHaveAttribute("placeholder", "https://shopee.co.id/nama-toko");
    await expect(follows(screen.getByTestId("marketplace-select"), field)).toBe(true);
    await expect(follows(field, screen.getByTestId("shop-description"))).toBe(true);
    await expect(field).not.toBeRequired();

    await userEvent.click(field);
    await userEvent.paste(`  https://www.blibli.com/merchant/melati  `);
    await userEvent.click(screen.getByTestId("submit-shop"));

    await waitFor(() => expect(canvas.getByTestId("shop-row-MEL-BLI")).toHaveTextContent("Melati Blibli"));
    await expect(shopWrites.creates.at(-1)?.url).toBe("https://www.blibli.com/merchant/melati");
    await expect(canvas.getByTestId("shop-url-MEL-BLI")).toHaveAttribute("href", "https://www.blibli.com/merchant/melati");
  },
};

/** A link that is not a full http(s) address — or is over 500 characters — is refused under the field before anything
 * is sent; typing again clears it, and the corrected link saves. */
export const ABadLinkIsRefusedUnderTheField: Story = {
  name: "Bad link",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openNewShop(canvas);

    const field = screen.getByTestId("shop-form-url");
    await userEvent.type(field, "shopee.co.id/melati", { delay: 10 });
    await userEvent.click(screen.getByTestId("submit-shop"));

    const error = await screen.findByTestId("shop-form-url-error");
    await expect(error).toHaveTextContent("Enter the full link, starting with http:// or https://");
    await expect(shopWrites.creates).toHaveLength(0);
    // The dialog stays, with what was typed.
    await expect(field).toHaveValue("shopee.co.id/melati");

    // Typing again clears the error.
    await userEvent.clear(field);
    await expect(screen.queryByTestId("shop-form-url-error")).toBeNull();

    // Over 500 characters says so.
    await userEvent.click(field);
    await userEvent.paste(`https://shopee.co.id/${"a".repeat(480)}`);
    await userEvent.click(screen.getByTestId("submit-shop"));
    await waitFor(() => expect(screen.getByTestId("shop-form-url-error")).toHaveTextContent("up to 500 characters"));
    await expect(shopWrites.creates).toHaveLength(0);

    await userEvent.clear(field);
    await userEvent.click(field);
    await userEvent.paste("https://shopee.co.id/melati.blibli");
    await userEvent.click(screen.getByTestId("submit-shop"));
    await waitFor(() => expect(canvas.getByTestId("shop-row-MEL-BLI")).toBeInTheDocument());
    await expect(shopWrites.creates.at(-1)?.url).toBe("https://shopee.co.id/melati.blibli");
  },
};

/** Edit opens with the shop's link filled in; an edit that does not touch it sends NO link (absent = leave alone), and
 * the row keeps its ↗. */
export const AnEditLeavesTheLinkAlone: Story = {
  name: "Edit keeps the link",
  beforeEach: withALink,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click((await shopMenu(canvas, "MEL-SHP")).getByTestId("edit-MEL-SHP"));
    const name = await screen.findByTestId("shop-name");
    await waitFor(() => expect(name).toBeVisible());
    await expect(screen.getByTestId("shop-form-url")).toHaveValue(LINK);

    await userEvent.type(name, " Store", { delay: 20 });
    await userEvent.click(screen.getByTestId("submit-shop"));

    await waitFor(() => expect(canvas.getByTestId("open-shop-MEL-SHP")).toHaveTextContent(/^Melati Official Store$/));
    const sent = shopWrites.updates.at(-1);
    await expect(sent?.name).toBe("Melati Official Store");
    await expect(sent?.url).toBe(undefined);
    await expect(canvas.getByTestId("shop-url-MEL-SHP")).toHaveAttribute("href", LINK);
  },
};

/** Clearing the field and saving sends the link empty — the shop has none after, and its ↗ goes. */
export const ClearingTheLinkRemovesIt: Story = {
  name: "Clearing it",
  beforeEach: withALink,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-url-MEL-SHP")).toBeInTheDocument();

    await userEvent.click((await shopMenu(canvas, "MEL-SHP")).getByTestId("edit-MEL-SHP"));
    const field = await screen.findByTestId("shop-form-url");
    await waitFor(() => expect(field).toBeVisible());
    await userEvent.clear(field);
    await userEvent.click(screen.getByTestId("submit-shop"));

    await waitFor(() => expect(canvas.queryByTestId("shop-url-MEL-SHP")).toBeNull());
    await expect(shopWrites.updates.at(-1)?.url).toBe("");
  },
};

/** The ↗ beside the name only when the shop has a link — a new-tab link to the store, named for its marketplace; the name
 * itself reads the name alone. */
export const TheArrowOnlyWhenSet: Story = {
  name: "↗ only when set",
  beforeEach: withALink,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const arrow = canvas.getByTestId("shop-url-MEL-SHP");
    await expect(arrow).toHaveAttribute("href", LINK);
    await expect(arrow).toHaveAttribute("target", "_blank");
    await expect(arrow).toHaveAttribute("rel", "noopener noreferrer");
    await expect(arrow).toHaveAccessibleName("Open the store on Shopee");
    await expect(arrow).toHaveAttribute("title", "Open the store on Shopee");
    await expect(canvas.getByTestId("open-shop-MEL-SHP")).toHaveTextContent(/^Melati Official$/);

    // No link, no ↗ — on every other row.
    for (const code of ["MEL-TOK", "MEL-LAZ", "MEL-TIK"]) {
      await expect(canvas.getByTestId(`shop-row-${code}`)).toBeInTheDocument();
      await expect(canvas.queryByTestId(`shop-url-${code}`)).toBeNull();
    }
  },
};

/** A click on the ↗ opens the store, never the shop's page — the row it sits on does not open. */
export const TheArrowDoesNotOpenTheRow: Story = {
  name: "↗ keeps the row shut",
  beforeEach: () => {
    withALink();
    return noNewTabs();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("shop-url-MEL-SHP"));
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-shop-detail")).toBeNull();
    await expect(canvas.getByTestId("shop-row-MEL-SHP")).toBeInTheDocument();

    // The name beside it still opens the shop.
    await userEvent.click(canvas.getByTestId("open-shop-MEL-SHP"));
    await waitFor(() => expect(canvas.getByTestId("at-shop-detail")).toBeInTheDocument());
  },
};

/** A phone's block carries the same ↗ beside the name; tapping it does not open the block's shop. */
export const ThePhoneBlockCarriesTheArrow: Story = {
  name: "Phone block",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: () => {
    withALink();
    return noNewTabs();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const block = canvas.getByTestId("shop-row-MEL-SHP");
    await expect(within(block).queryAllByRole("columnheader")).toHaveLength(0);
    const arrow = within(block).getByTestId("shop-url-MEL-SHP");
    await expect(arrow).toBeVisible();
    await expect(arrow).toHaveAttribute("href", LINK);
    // Beside the name, on its line.
    const name = within(block).getByTestId("open-shop-MEL-SHP").getBoundingClientRect();
    const box = arrow.getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(name.right);
    await expect(Math.abs(box.top + box.height / 2 - (name.top + name.height / 2))).toBeLessThan(6);
    await expect(within(canvas.getByTestId("shop-row-MEL-TOK")).queryByTestId("shop-url-MEL-TOK")).toBeNull();

    await userEvent.click(arrow);
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-shop-detail")).toBeNull();
  },
};
