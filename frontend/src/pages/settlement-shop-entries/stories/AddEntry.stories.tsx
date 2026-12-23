import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";
import { fillIn } from "../../../components/inputs/fillInStory";
import { Code } from "@connectrpc/connect";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { settlementRefusal } from "../../../../.storybook/refusalStub";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { closeShopForStory } from "../../../../.storybook/shopStub";
import { shopEntryPostRefusal, shopEntryPosts } from "../../../../.storybook/shopEntriesStub";
import { shopClient } from "../../../api/clients";
import { SHOP_ENTRIES_PATH, SHOP_ENTRY_KINDS } from "../../../features/settlement/shopEntries";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { SettlementType, SourceType } from "../../../gen/warehouse/settlement/v1/settlement_pb";
import { jakartaToday } from "../../../lib/jakartaDay";
import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { comboboxListTakesAClick, comboboxPickSettled, layerHasTheFocus } from "../../../components/chrome/layerStory";
import { layerTakesTheFocus } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { SettlementShopEntriesPage } from "../index";

// TAMBAH ENTRI (a-shop-entry-is-added-by-hand, backlog #297) — Entri Toko's header button opens the order page's own form
// (AddEntryDialog) with a SHOP picker in place of the order and the 11 shop kinds; it posts SettlementPost with no order,
// source Manual, keyed as the order page keys a person's row, and waits for the answer: the list, the cards and the Saldo
// read again and a toast names the shop — or a refusal stays in the dialog in the server's words. Shown to the people
// who Reverse (the-write-set-is-cs-and-up), never the admin team's monitor.
//
// The stub's book (.storybook/shopEntriesStub.ts): in the last month 8 entries, Received +192.765,5, Withdrawn 1.700.000;
// the shops' balance today — Melati Official (21) 1.407.000, Melati TikTok (25) 323.765,5, Melati Store (22) 157.000,
// every shop 1.887.765,5. A hand post lands as row 9000, learned today, by Rina Wijaya. Made-up data.
//
// ⚠ The dialog PORTALS: its fields go through `screen`, the page through the canvas.

// formatRupiah uses a no-break space; toHaveTextContent normalises whitespace, so the expectation is normalised too.
const norm = (s: string) => s.replace(/\s/g, " ");

const at = (search = "") =>
  routedPage(
    [
      {
        path: SHOP_ENTRIES_PATH,
        element: (
          <>
            <SettlementShopEntriesPage />
            <LocationProbe />
          </>
        ),
      },
    ],
    `${SHOP_ENTRIES_PATH}${search}`,
  );

const meta = {
  title: "Pages/Selling/Settlement/Shop Entries/Add Entry",
  component: SettlementShopEntriesPage,
  parameters: { signedIn: true, dataRouter: true },
  // A selling owner — in the write set, so the header offers Tambah Entri.
  beforeEach: [asTeam(12n), asRole(Role.SELLING_OWNER), () => toaster.remove()],
  render: at(),
} satisfies Meta<typeof SettlementShopEntriesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, count = 8) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent(String(count)), { timeout: 4000 });
  return canvas;
}

/**
 * Opens Tambah Entri and waits until its form has the focus (layerHasTheFocus): the dialog's focus trap takes it a frame
 * after it opens, and an amount typed before then loses its keys to that late focus (#422, #442).
 */
async function openForm(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByTestId("shop-entries-add"));
  const dialog = await screen.findByTestId("add-entry-dialog");
  await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
  await layerHasTheFocus(dialog);
  return dialog;
}

/** The shop field's input — the picker's own `shop-select` inside the form's `entry-shop`. */
const shopInput = () => within(screen.getByTestId("entry-shop")).getByTestId("shop-select") as HTMLInputElement;

/**
 * Picks a shop in the form, once the list has landed and takes a click — and returns once the pick has settled
 * (comboboxPickSettled): the shop box takes the focus back a frame after the pick, and keys typed before that frame land
 * in it — the amount then keeps none of its digits, or only the first (#427).
 */
async function pickShop(shopId: bigint) {
  const field = screen.getByTestId("entry-shop");
  await userEvent.click(within(field).getByRole("combobox"));
  await waitFor(() => expect(within(field).getByTestId(`shop-select-option-${shopId}`)).toBeVisible(), { timeout: 5000 });
  const option = within(field).getByTestId(`shop-select-option-${shopId}`);
  const list = option.closest<HTMLElement>('[data-scope="combobox"][data-part="content"]')!;
  await comboboxListTakesAClick(list);
  await userEvent.click(option);
  await comboboxPickSettled(list);
}

/**
 * Picks a kind, then waits for the focus back on the type's trigger (layerTakesTheFocus: its frame first while it is not
 * back yet, then the clock — pickOption's own wait): zag hands it back a frame after the pick, and an amount typed before
 * then loses its keys to it ("-3" for 300000, #427, #442).
 */
async function pickKind(word: string) {
  const trigger = screen.getByTestId("entry-type");
  await userEvent.click(trigger);
  const option = screen.getByTestId(`entry-type-option-${word}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await layerTakesTheFocus(trigger);
}

/** The kinds on offer, in order — read off the type list's own options. */
const offeredKinds = () =>
  screen.getAllByTestId(/^entry-type-option-/).map((o) => o.getAttribute("data-testid")!.replace("entry-type-option-", ""));

/** How many ShopList calls the spied client has had. */
const shopListCalls = () => (shopClient.shopList as unknown as { mock: { calls: unknown[] } }).mock.calls.length;

/**
 * THE FORM — the order page's (its title, direction cards, amount, the day it belongs to, note, the signed preview), with
 * a shop field first, nothing picked when no shop filter is set, and the 11 shop kinds: never the sale or its cancel.
 * It posts nothing until a shop and an amount are given.
 */
export const TheButtonOpensTheShopForm: Story = {
  name: "Tambah Entri opens the order page's form with a shop and the 11 shop kinds",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entries-add")).toHaveTextContent("Add Entry");
    const dialog = await openForm(canvas);

    await expect(dialog).toHaveTextContent("Add Settlement Entry");
    await expect(within(dialog).getByText("Shop", { exact: true })).toBeInTheDocument();
    await waitFor(() => expect(shopInput().value).toBe(""));
    await expect(within(dialog).getByTestId("direction-out")).toBeInTheDocument();
    await expect(within(dialog).getByTestId("entry-date")).toBeInTheDocument();
    await expect(within(dialog).getByTestId("entry-note")).toBeInTheDocument();

    // The 11 shop kinds, in SHOP_ENTRY_KINDS' order, by the wire's names.
    await expect(offeredKinds()).toEqual(SHOP_ENTRY_KINDS.map((kind) => SettlementType[kind].toLowerCase()));
    await expect(offeredKinds()).not.toContain("initial_total");
    await expect(within(dialog).getByTestId("entry-type")).toHaveTextContent("Marketplace adjustment");

    // An amount alone is not enough — the shop is asked for.
    await fillIn(within(dialog).getByTestId("entry-amount"), "5000");
    await expect(within(dialog).getByTestId("entry-preview")).toHaveTextContent(/take Rp\s5\.000 from the shop/i);
    await expect(within(dialog).getByTestId("entry-submit")).toBeDisabled();
    await pickShop(25n);
    await waitFor(() => expect(within(dialog).getByTestId("entry-submit")).toBeEnabled());
    await expect(shopEntryPosts).toHaveLength(0);
  },
};

/** THE FILTER'S SHOP IS PICKED — the page filtered to Melati Official opens the form on it. */
export const TheFiltersShopIsPicked: Story = {
  name: "The filter's shop is picked in the form",
  render: at("?shop=21"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 5);
    await openForm(canvas);
    await waitFor(() => expect(shopInput().value).toBe("Melati Official"), { timeout: 5000 });
  },
};

/** A CLOSED filter shop is NOT picked — the form offers open shops only, so it would sit in the field unseen. */
export const AClosedFilterShopIsNotPicked: Story = {
  name: "A closed filter shop is not picked in the form",
  beforeEach: () => closeShopForStory(22n),
  render: at("?shop=22"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 1);
    const dialog = await openForm(canvas);
    const field = screen.getByTestId("entry-shop");
    await userEvent.click(within(field).getByRole("combobox"));
    await waitFor(() => expect(within(field).getByTestId("shop-select-option-21")).toBeVisible(), { timeout: 5000 });
    // The page's filter offers it, badged; the form offers open shops only.
    await expect(within(field).queryByTestId("shop-select-option-22")).toBeNull();
    await expect(shopInput().value).toBe("");
    await fillIn(within(dialog).getByTestId("entry-amount"), "5000");
    await expect(within(dialog).getByTestId("entry-submit")).toBeDisabled();
  },
};

/**
 * POSTING A FEE — an ads fee taken from Melati TikTok (the filter's shop): SettlementPost with no order, source Manual,
 * keyed `manual-<when>`; the dialog closes, a toast names the shop, and the row reads Manual · Posted by hand · Rina
 * Wijaya, with the count, Received and the shop's Saldo moved by −25.000.
 */
export const PostingAFeeAddsAManualRowAndMovesSaldo: Story = {
  name: "Posting a fee adds a Manual row and moves Saldo",
  render: at("?shop=25"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 2);
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(323_765.5)));
    const dialog = await openForm(canvas);
    await waitFor(() => expect(shopInput().value).toBe("Melati TikTok"), { timeout: 5000 });

    await pickKind("external_ads_fee");
    await userEvent.click(within(dialog).getByTestId("direction-out"));
    await fillIn(within(dialog).getByTestId("entry-amount"), "25000");
    await fillIn(within(dialog).getByTestId("entry-note"), "Top up iklan TikTok");
    await userEvent.click(within(dialog).getByTestId("entry-submit"));

    await waitFor(() => expect(screen.queryByTestId("add-entry-dialog")).toBeNull(), { timeout: 5000 });
    await expect(shopEntryPosts.at(-1)).toMatchObject({
      teamId: 12n,
      orderId: 0n,
      shopId: 25n,
      settlementType: SettlementType.EXTERNAL_ADS_FEE,
      sourceType: SourceType.MANUAL,
      change: -25_000,
      occurredOn: jakartaToday(),
      reversesId: 0n,
      note: "Top up iklan TikTok",
    });
    await expect(shopEntryPosts.at(-1)!.uniqueId).toMatch(/^manual-\d+$/);

    // The list, the cards and the Saldo read again.
    const row = await canvas.findByTestId("shop-entry-9000", undefined, { timeout: 5000 });
    await expect(canvas.getByTestId("shop-entry-kind-9000")).toHaveTextContent("Ads fee");
    await expect(within(row).getByTestId("source-badge-manual")).toBeInTheDocument();
    await expect(canvas.getByTestId("shop-entry-import-9000")).toHaveTextContent("Posted by hand");
    await expect(canvas.getByTestId("shop-entry-by-9000")).toHaveTextContent("Rina Wijaya");
    await expect(canvas.getByTestId("shop-entry-amount-9000")).toHaveTextContent(norm(formatSignedRupiah(-25_000)));
    await expect(canvas.getByTestId("shop-entry-ref-9000")).toHaveTextContent("Top up iklan TikTok");
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("3"));
    await expect(canvas.getByTestId("shop-entries-received")).toHaveTextContent(norm(formatSignedRupiah(-101_234.5)));
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(298_765.5)));
    await expect(canvas.getByTestId("shop-entry-balance-9000")).toHaveTextContent(norm(formatRupiah(298_765.5)));
    // It can be reversed like any other row.
    await expect(canvas.getByTestId("shop-entry-reverse-9000")).toBeInTheDocument();
    await toastSays("Entry posted to Melati TikTok");
  },
};

/**
 * A WITHDRAWAL BY HAND — one of the 11 (a-shop-entry-is-added-by-hand): picked in the form's own shop picker with no
 * filter set, it moves Withdrawn, not Received, and the every-shop Saldo by −300.000.
 */
export const AWithdrawalByHandMovesWithdrawn: Story = {
  name: "A withdrawal by hand moves Withdrawn and the Saldo",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openForm(canvas);
    await pickShop(21n);
    await waitFor(() => expect(shopInput().value).toBe("Melati Official"));
    await pickKind("withdrawal");
    await fillIn(within(dialog).getByTestId("entry-amount"), "300000");
    await userEvent.click(within(dialog).getByTestId("entry-submit"));

    await waitFor(() => expect(screen.queryByTestId("add-entry-dialog")).toBeNull(), { timeout: 5000 });
    await expect(shopEntryPosts.at(-1)).toMatchObject({
      orderId: 0n,
      shopId: 21n,
      settlementType: SettlementType.WITHDRAWAL,
      sourceType: SourceType.MANUAL,
      change: -300_000,
    });
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("9"), { timeout: 5000 });
    await expect(canvas.getByTestId("shop-entries-withdrawn")).toHaveTextContent(norm(formatRupiah(2_000_000)));
    await expect(canvas.getByTestId("shop-entries-received")).toHaveTextContent(norm(formatSignedRupiah(192_765.5)));
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(1_587_765.5)));
    await expect(canvas.getByTestId("shop-entry-kind-9000")).toHaveTextContent("Withdrawal");
  },
};

/**
 * A REFUSAL STAYS IN THE DIALOG — its case in the app's words (the shop's NotFound: no longer the team's), what was typed kept,
 * no row, no success toast.
 */
export const ARefusalShowsInTheDialog: Story = {
  name: "A refusal shows its reason in the dialog",
  beforeEach: () => {
    shopEntryPostRefusal.next = settlementRefusal("shop #21 is not one of this team's shops", Code.NotFound, {
      case: "shopNotTheTeams",
      value: {},
    });
  },
  render: at("?shop=21"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 5);
    const dialog = await openForm(canvas);
    await waitFor(() => expect(shopInput().value).toBe("Melati Official"), { timeout: 5000 });
    await fillIn(within(dialog).getByTestId("entry-amount"), "12000");
    await userEvent.click(within(dialog).getByTestId("entry-submit"));

    await waitFor(() => expect(within(dialog).getByTestId("entry-refusal")).toBeVisible(), { timeout: 5000 });
    await expect(within(dialog).getByTestId("entry-refusal")).toHaveTextContent("The entry was not posted");
    // The typed refusal (each-service-declares-its-refusals-as-one-error-oneof): its case said in the app's words.
    await expect(within(dialog).getByTestId("entry-refusal-reason")).toHaveTextContent(
      "This shop is not one of this team's shops.",
    );
    // Still open, what was typed still there, and the button usable again.
    await expect(screen.getByTestId("add-entry-dialog")).toBeInTheDocument();
    await expect(within(dialog).getByTestId("entry-amount")).toHaveValue("12.000");
    await expect(within(dialog).getByTestId("entry-submit")).toBeEnabled();
    await expect(shopEntryPosts).toHaveLength(1);
    await expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("5");
    await expect(screen.queryByText(/Entry posted to/)).toBeNull();
  },
};

/**
 * THE FORM READS NOTHING NEW — its content mounts only when it opens, and its shop list is the page filter's own open
 * shops (one cached read), so neither opening the page nor opening the form asks ShopList again.
 */
export const TheFormReadsNothingNew: Story = {
  name: "The form asks no shop list of its own",
  beforeEach: () => {
    const spy = spyOn(shopClient, "shopList");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The page's own reads have landed — the rows are named by the team's shops.
    await waitFor(() => expect(canvas.getByTestId("shop-entry-7101")).toHaveTextContent("Melati Official"));
    await new Promise((r) => setTimeout(r, 300));
    const before = shopListCalls();

    await openForm(canvas);
    const field = screen.getByTestId("entry-shop");
    await userEvent.click(within(field).getByRole("combobox"));
    await waitFor(() => expect(within(field).getByTestId("shop-select-option-21")).toBeVisible(), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 300));
    await expect(shopListCalls()).toBe(before);
  },
};

/** THE GATE, refused: the admin team's monitor reads the rows but is offered no Tambah Entri (nor its form). */
export const TheMonitorIsOfferedNoTambahEntri: Story = {
  name: "The monitor is offered no Tambah Entri",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entry-7101")).toBeInTheDocument();
    await expect(canvas.queryByTestId("shop-entries-add")).toBeNull();
    await expect(screen.queryByTestId("add-entry-dialog")).toBeNull();
  },
};

/** THE GATE, allowed: CS is in the write set (the-write-set-is-cs-and-up) — it is offered Tambah Entri. */
export const CsIsOfferedTambahEntri: Story = {
  name: "CS is offered Tambah Entri",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openForm(canvas);
    await expect(screen.getByTestId("entry-shop")).toBeInTheDocument();
  },
};

/** ON A PHONE the button is an icon in the header, as the expense page's — it opens the same form. */
export const OnAPhoneTheButtonIsAnIcon: Story = {
  name: "On a phone Tambah Entri is an icon",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entries-page")).toHaveAttribute("data-layout", "phone");
    const button = canvas.getByTestId("shop-entries-add");
    await expect(button).toHaveAttribute("aria-label", "Add Entry");
    await expect(button).not.toHaveTextContent("Add Entry");
    await openForm(canvas);
    await expect(screen.getByTestId("entry-shop")).toBeInTheDocument();
  },
};
