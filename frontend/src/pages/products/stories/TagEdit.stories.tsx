import type { Meta, StoryObj } from "@storybook/react-vite";
import { Link } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { NEXT_PRODUCT_TAG_ID, PRODUCT_TAG, productTagScenario } from "../../../../.storybook/productTagScenario";
import { DESKTOP, PHONE, TAG_VIEWPORTS } from "../../../../.storybook/restockTagKit";
import { asAdminTeam, asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { inventoryClient, productClient } from "../../../api/clients";
import { openRowMenu, openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../../components/chrome/layerStory";
import { WarehouseStockList } from "../../../features/inventory/WarehouseStockList";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { ProductDetailPage } from "../../product-detail";
import { ProductsPage } from "../index";

// PRODUCTS — A PRODUCT'S TAGS EDITED FROM ITS ROW (backlog #235, ubah-tag-is-in-every-tagged-lists-row-menu). For whoever
// may tag the product — the product page's own gate (`mayTagProduct`: its writers — the selling Owner and Admin, Root, the
// Administrator — in the team that owns it; never a monitor; the team's CS reads only) — the row's ⋯ offers *Edit Tags*
// with the other edits: after *Change Lock*, before *Archive* (an archived row: after *Unarchive*, before *Delete*). It
// opens the shared row-tag shell (RowTagsPopup): a dialog as the menu's other edits open, titled *Tags · <the product's
// code>*, × and *Done* — a bottom sheet on a phone — holding the product page's Tag box (ProductTagsBox `compact`: no hint,
// no *Manage tags*). The answer is set into the list's cached page, so the row's chips change in place before the list
// re-reads — the stories hold that re-read (holdRpc) to prove it — and into the product page's and the stock lists' caches.
// Nothing of it opens the product. The chips and the filter: Tags.stories.tsx; the stock list's who-sees-it:
// features/inventory/WarehouseStockListTagEdit.stories.tsx.
//
// The scene (productTagScenario.ts): Toko Anggrek's (15) SL-03-ANG-001 (700) carries need_reprint_code (the app's, locked)
// + Laris + Promo Lebaran, -002 (701) none, -003 (702) Promo Lebaran, -004 (703) need_reprint_code + Audit Admin (an
// admin's system tag), -005 (704) Laris; the archived SL-03-ANG-LAMA (791) none. Toko Melati's (12) SKU-BERAS-5K (74),
// held at Gudang Pusat (11), carries Laris.

const ANGGREK = 15n;
const MELATI = 12n;

// Where the stock list's story moves between the two screens — plain links, as the shell's menu would.
function Nav() {
  return (
    <>
      <Link to="/stock" data-testid="go-stock">
        stock
      </Link>{" "}
      <Link to="/products" data-testid="go-products">
        products
      </Link>
    </>
  );
}

const routes = [
  { path: "/products", element: <><ProductsPage /><Nav /><LocationProbe hidden /></> },
  { path: "/products/archived", element: <><ProductsPage archived /><LocationProbe hidden /></> },
  { path: "/products/:productId", element: <ProductDetailPage /> },
  marker("/products/:productId/edit", "at-product-edit"),
  { path: "/stock", element: <><WarehouseStockList warehouseId={11n} /><Nav /></> },
];
// The list the stories open on: SL-03-ANG-001 … 009, searched by their codes' head — every row a story here reads is in
// it. Opening and closing a row's menu or dialog, and the list's re-read after a tag change, draw EVERY row of the list
// again: on the whole 20-row list those draws ran these stories near or past the story run's 15 s on a slow CPU (#486).
// Which rows are listed is not what these stories pin.
const AtFirstRows = routedPage(routes, "/products?q=SL-03-ANG-00");
const AtPromo = routedPage(routes, `/products?tag=${PRODUCT_TAG.promo}`);
const AtArchived = routedPage(routes, "/products/archived");
const AtStock = routedPage(routes, "/stock");
// SL-03-ANG-002's own page (product 701).
const AtProduct002 = routedPage(routes, "/products/701");

const meta = {
  title: "Pages/Selling/Products/My Product/List/TagEdit",
  component: AtFirstRows,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: TAG_VIEWPORTS } },
  beforeEach: () => {
    asTeam(ANGGREK)();
    asRole(Role.SELLING_OWNER)();
  },
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

async function loaded(canvasElement: HTMLElement, first = "product-row-SL-03-ANG-001") {
  await drawn(canvasElement, first);
  return within(canvasElement);
}

/** The row's tags by name — its chips, then the ones its `+N` names — none when the row draws no chips. */
function rowTags(canvas: Canvas, code: string): string[] {
  const chips = canvas.queryByTestId(`product-row-tags-${code}`);
  if (!chips) return [];
  const shown = [...chips.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent ?? "");
  const more = canvas.queryByTestId(`product-row-tags-${code}-more`);

  return more ? [...shown, ...(more.getAttribute("title") ?? "").split(", ")] : shown;
}

const chipNames = (el: HTMLElement) => [...el.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent);

const listed = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='product-row-SL-']")].map((el) => el.getAttribute("data-testid")!.replace("product-row-", ""));

/**
 * The row's ⋯ → *Edit Tags* — the dialog (a sheet on a phone), once it is live: in, holding the focus and hearing Esc and
 * a click outside (layerHears).
 */
async function openRowTags(canvas: Canvas, code: string): Promise<HTMLElement> {
  const menu =
    window.innerWidth < 768
      ? await openRowSheet(canvas.getByTestId(`product-actions-${code}`), `product-row-menu-${code}`)
      : (await openRowMenu(canvas.getByTestId(`product-row-${code}`), `product-row-menu-${code}`)).menu;
  await pickRowMenuItem(menu, `edit-tags-${code}`);
  const popup = await screen.findByTestId(`product-list-tag-popup-${code}`, {}, { timeout: 3000 });
  await layerHears(popup);
  return popup;
}

/** The add box opened (its options are portalled), its list placed — `text` pasted into it when given. */
async function addBox(popup: HTMLElement, text = "") {
  const input = within(popup).getByTestId("product-tag-add-input");
  await userEvent.click(input);
  if (text) await userEvent.type(input, text, { delay: 40 });
  const options = await screen.findByTestId("product-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(options).toBeVisible());
  await comboboxListTakesAClick(options);
}

/** Picks the tag from the add list, and waits until the pick has settled (the list closed, the box's focus back). */
async function pickTag(popup: HTMLElement, tagId: bigint) {
  await addBox(popup);
  const option = screen.getByTestId(`product-tag-add-option-${tagId}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await comboboxPickSettled(screen.getByTestId("product-tag-add-options"));
}

/** Runs `act` with a read HELD — what the screen shows meanwhile came from the cache the write's answer set. */
async function withHeld<C extends object>(client: C, method: keyof C & string, act: (reReads: () => number) => Promise<void>) {
  const held = holdRpc(client, method);
  try {
    await act(() => callsOf((client as Record<string, unknown>)[method]).length);
  } finally {
    held.restore();
  }
}

/** The dialog's backdrop — the page dimmed behind it. */
const backdropOf = () => document.querySelector<HTMLElement>('[data-scope="dialog"][data-part="backdrop"]');

/** No product page opened (the row's click is the only way there). */
const noProductOpened = (canvas: Canvas) => expect(canvas.queryByTestId("product-detail-page")).toBeNull();

/**
 * ADD FROM THE ROW — SL-03-ANG-002 carries no tag. Its ⋯ offers *Edit Tags* after *Change Lock*, before *Archive*; it
 * opens a dialog (modal, over a backdrop) titled *Tags · SL-03-ANG-002* — the row's code, as its menu's title names it —
 * holding the product page's box: its empty line and the add box, no hint, no *Manage tags*. Picking Laris puts it on
 * (ProductTagAdd, 701) and the chip shows in the row AND the dialog while the list's re-read is still out.
 */
export const AddFromTheRow: Story = {
  name: "Desktop — ⋯ → Edit Tags → add, the chip shows in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "SL-03-ANG-002")).toEqual([]);

    const { menu } = await openRowMenu(canvas.getByTestId("product-row-SL-03-ANG-002"), "product-row-menu-SL-03-ANG-002");
    await expect(rowMenuOrder(menu)).toEqual([
      "product-row-menu-SL-03-ANG-002-title",
      "edit-SL-03-ANG-002",
      "edit-lock-SL-03-ANG-002",
      "edit-tags-SL-03-ANG-002",
      "product-row-menu-SL-03-ANG-002-rule",
      "archive-SL-03-ANG-002",
    ]);
    await expect(within(menu).getByTestId("edit-tags-SL-03-ANG-002")).toHaveTextContent("Edit Tags");
    await pickRowMenuItem(menu, "edit-tags-SL-03-ANG-002");

    const dialog = await screen.findByTestId("product-list-tag-popup-SL-03-ANG-002", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(backdropOf()).toBeVisible());
    await expect(within(dialog).getByText("Tags · SL-03-ANG-002")).toBeVisible();
    await expect(within(dialog).getByTestId("product-tags-box")).toHaveTextContent("No tags on this product yet.");
    await expect(within(dialog).queryByTestId("product-tags-hint")).toBeNull();
    await expect(within(dialog).queryByTestId("product-tag-manage")).toBeNull();
    await expect(within(dialog).getByTestId("product-list-tag-done-SL-03-ANG-002")).toHaveTextContent("Done");

    await withHeld(productClient, "productList", async (reReads) => {
      await pickTag(dialog, PRODUCT_TAG.laris);
      await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-002")).toEqual(["Laris"]));
      await expect(within(dialog).getByTestId(`product-tag-${PRODUCT_TAG.laris}`)).toBeVisible();
      await waitFor(() => expect(reReads()).toBeGreaterThan(0));
    });

    await expect(productTagScenario.calls).toEqual([{ rpc: "ProductTagAdd", productId: 701n, tagId: PRODUCT_TAG.laris }]);
    await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-002")).toEqual(["Laris"]));
    await noProductOpened(canvas);
  },
};

/** BUAT TAG FROM THE ROW — a name nobody has used is made (ProductTagCreate, as Anggrek) and put on SL-03-ANG-003 at once. */
export const CreateFromTheRow: Story = {
  name: "Desktop — Create tag from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openRowTags(canvas, "SL-03-ANG-003");

    await addBox(dialog, "Grosir");
    await waitFor(() => expect(screen.getByTestId("product-tag-add-create-custom")).toBeVisible());
    // A custom tag only — a system create is the admins'.
    await expect(screen.queryByTestId("product-tag-add-create-system")).toBeNull();
    await userEvent.click(screen.getByTestId("product-tag-add-create-custom"));
    await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-003")).toEqual(["Grosir", "Promo Lebaran"]), { timeout: 4000 });

    await expect(productTagScenario.calls).toEqual([
      { rpc: "ProductTagCreate", teamId: ANGGREK, name: "Grosir" },
      { rpc: "ProductTagAdd", productId: 702n, tagId: NEXT_PRODUCT_TAG_ID },
    ]);
    await expect(within(dialog).getByTestId(`product-tag-${NEXT_PRODUCT_TAG_ID}`)).toHaveTextContent("Grosir");
  },
};

/**
 * × IN THE DIALOG — Laris comes off SL-03-ANG-001 (ProductTagRemove), in the row at once; the app's need_reprint_code
 * keeps no × for the team's Owner.
 */
export const RemoveFromTheRow: Story = {
  name: "Desktop — × in the dialog takes a tag off",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "SL-03-ANG-001")).toEqual(["need_reprint_code", "Laris", "Promo Lebaran"]);
    const dialog = await openRowTags(canvas, "SL-03-ANG-001");
    await expect(chipNames(within(dialog).getByTestId("product-tags"))).toEqual(["need_reprint_code", "Laris", "Promo Lebaran"]);
    await expect(within(dialog).queryByTestId(`product-tag-${PRODUCT_TAG.reprint}-remove`)).toBeNull();

    await withHeld(productClient, "productList", async () => {
      await userEvent.click(within(dialog).getByTestId(`product-tag-${PRODUCT_TAG.laris}-remove`));
      await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-001")).toEqual(["need_reprint_code", "Promo Lebaran"]));
    });

    await expect(productTagScenario.calls).toEqual([{ rpc: "ProductTagRemove", productId: 700n, tagId: PRODUCT_TAG.laris }]);
  },
};

/**
 * THE DIALOG CLOSES FOUR WAYS, AND NEVER OPENS THE PRODUCT — Esc, *Done*, × and a click on the dimmed page each close
 * SL-03-ANG-005's dialog, and the focus is back on the row's ⋯ each time; its focus starts in the add box. No tag is
 * written, and the product's page never opens. One way a story: each opening and closing draws the whole list again, four
 * in one story ran past the story run's 15 s on a slow CPU (#486).
 */
async function closesOneWay(canvasElement: HTMLElement, how: string, close: (dialog: HTMLElement) => Promise<void>) {
  const canvas = await loaded(canvasElement);
  await expect(window.innerWidth).toBe(1440);
  const dots = canvas.getByTestId("product-actions-SL-03-ANG-005");

  await close(await openRowTags(canvas, "SL-03-ANG-005"));
  await waitFor(() => expect(screen.queryByTestId("product-list-tag-popup-SL-03-ANG-005")).toBeNull());
  await waitFor(() => expect(backdropOf()).toBeNull());
  await waitFor(() => expect(document.activeElement, `after ${how}`).toBe(dots), { timeout: 3000 });

  await noProductOpened(canvas);
  await expect(productTagScenario.calls).toEqual([]);
}

export const DialogClosesAndNeverOpensTheProduct: Story = {
  name: "Desktop — Esc closes it; the product stays closed",
  play: async ({ canvasElement }) =>
    closesOneWay(canvasElement, "Esc", async (dialog) => {
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByTestId("product-tag-add-input")));
      await userEvent.keyboard("{Escape}");
    }),
};

export const DoneClosesTheDialog: Story = {
  name: "Desktop — Done closes it; the product stays closed",
  play: async ({ canvasElement }) =>
    closesOneWay(canvasElement, "Done", (dialog) => userEvent.click(within(dialog).getByTestId("product-list-tag-done-SL-03-ANG-005"))),
};

export const TheXClosesTheDialog: Story = {
  name: "Desktop — × closes it; the product stays closed",
  play: async ({ canvasElement }) =>
    closesOneWay(canvasElement, "×", (dialog) => userEvent.click(within(dialog).getByTestId("product-list-tag-close-SL-03-ANG-005"))),
};

export const TheBackdropClosesTheDialog: Story = {
  name: "Desktop — the backdrop closes it; the product stays closed",
  play: async ({ canvasElement }) =>
    closesOneWay(canvasElement, "the backdrop", async (dialog) => {
      await waitFor(() => expect(backdropOf()).toBeVisible());
      const corner = document.elementFromPoint(8, 8) as HTMLElement;
      await expect(dialog.contains(corner)).toBe(false);
      await userEvent.click(corner);
    }),
};

/**
 * THE TEAM'S CS TAGS NOTHING — ProductUpdate's roles write; CS is not among them: its ⋯ keeps the list's other items and
 * holds no *Edit Tags*, on any row. The chips stay.
 */
export const TheTeamsCsHasNoEditTags: Story = {
  name: "CS — the chips, no Edit Tags",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "SL-03-ANG-001")).toEqual(["need_reprint_code", "Laris", "Promo Lebaran"]);
    const { menu } = await openRowMenu(canvas.getByTestId("product-row-SL-03-ANG-002"), "product-row-menu-SL-03-ANG-002");
    await expect(rowMenuOrder(menu)).toEqual([
      "product-row-menu-SL-03-ANG-002-title",
      "edit-SL-03-ANG-002",
      "edit-lock-SL-03-ANG-002",
      "product-row-menu-SL-03-ANG-002-rule",
      "archive-SL-03-ANG-002",
    ]);
    await expect(screen.queryAllByTestId(/^edit-tags-/)).toHaveLength(0);
  },
};

/** A MONITOR TAGS NOTHING — the admin team reading Toko Anggrek: no row draws a ⋯ (it offers nothing); the chips stay. */
export const AMonitorHasNoEditTags: Story = {
  name: "Monitor — the chips, no Edit Tags",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(ANGGREK)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "SL-03-ANG-001")).toEqual(["need_reprint_code", "Laris", "Promo Lebaran"]);
    await expect(canvas.queryByTestId("product-actions-SL-03-ANG-001")).toBeNull();
    await expect(screen.queryAllByTestId(/^edit-tags-/)).toHaveLength(0);
  },
};

/**
 * A TAG-FILTERED LIST (`?tag=802`, Promo Lebaran: -001 and -003) — Promo Lebaran comes off -003 from its row: at the
 * list's re-read -003 no longer carries the picked tag and leaves the list, its open dialog with it.
 */
export const AFilteredListDropsTheRow: Story = {
  name: "Tag filter — the row leaves at the re-read, its dialog with it",
  render: () => <AtPromo />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(listed(canvasElement)).toEqual(["SL-03-ANG-001", "SL-03-ANG-003"]));

    const dialog = await openRowTags(canvas, "SL-03-ANG-003");
    await userEvent.click(within(dialog).getByTestId(`product-tag-${PRODUCT_TAG.promo}-remove`));
    await waitFor(() => expect(listed(canvasElement)).toEqual(["SL-03-ANG-001"]), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId("product-list-tag-popup-SL-03-ANG-003")).toBeNull());
    await expect(productTagScenario.calls).toEqual([{ rpc: "ProductTagRemove", productId: 702n, tagId: PRODUCT_TAG.promo }]);
  },
};

/**
 * ROOT MAKES A SYSTEM TAG FROM THE ROW — Root, in Toko Anggrek, is offered *Create system tag* beside the custom one
 * (ProductTagSystemCreate, then ProductSystemTagAdd as the owning team); the row shows it first, locked. Still no
 * *Manage tags* in the popup — it stays on the product's page.
 */
export const RootMakesASystemTag: Story = {
  name: "Root — Create system tag from the row",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [ANGGREK])();
    asTeam(ANGGREK)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openRowTags(canvas, "SL-03-ANG-005");
    await expect(within(dialog).queryByTestId("product-tag-manage")).toBeNull();

    await addBox(dialog, "Musiman");
    await waitFor(() => expect(screen.getByTestId("product-tag-add-create-system")).toBeVisible());
    await userEvent.click(screen.getByTestId("product-tag-add-create-system"));
    await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-005")).toEqual(["Musiman", "Laris"]), { timeout: 4000 });

    await expect(productTagScenario.calls).toEqual([
      { rpc: "ProductTagSystemCreate", name: "Musiman" },
      { rpc: "ProductSystemTagAdd", productId: 704n, tagId: NEXT_PRODUCT_TAG_ID },
    ]);
    await expect(canvas.getByTestId(`product-row-tags-SL-03-ANG-005-${NEXT_PRODUCT_TAG_ID}`)).toHaveAttribute("data-tag-type", "system");
  },
};

/**
 * A SYSTEM TAG COMES OFF, THE APP'S STAYS LOCKED, FOR ROOT TOO — on SL-03-ANG-004 need_reprint_code keeps no × while the
 * admin's Audit Admin has one, and Audit Admin comes off (ProductSystemTagRemove); Done closes the dialog.
 */
export const TheAppTagStaysLocked: Story = {
  name: "Root — the app's tag stays locked; a system tag comes off",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [ANGGREK])();
    asTeam(ANGGREK)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openRowTags(canvas, "SL-03-ANG-004");
    await expect(within(dialog).getByTestId(`product-tag-${PRODUCT_TAG.reprint}-lock`)).toBeInTheDocument();
    await expect(within(dialog).queryByTestId(`product-tag-${PRODUCT_TAG.reprint}-remove`)).toBeNull();

    await withHeld(productClient, "productList", async () => {
      await userEvent.click(within(dialog).getByTestId(`product-tag-${PRODUCT_TAG.audit}-remove`));
      await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-004")).toEqual(["need_reprint_code"]));
    });
    await expect(productTagScenario.calls).toEqual([{ rpc: "ProductSystemTagRemove", productId: 703n, tagId: PRODUCT_TAG.audit }]);
    await userEvent.click(within(dialog).getByTestId("product-list-tag-done-SL-03-ANG-004"));
    await waitFor(() => expect(screen.queryByTestId("product-list-tag-popup-SL-03-ANG-004")).toBeNull());
    await waitFor(() => expect(backdropOf()).toBeNull());
  },
};

/**
 * …AND IS NEVER PUT ON BY HAND — on SL-03-ANG-002, typed toward, the app's tag is offered only greyed as *Put on by the
 * app*, to Root too.
 */
export const TheAppTagIsNeverPutOnByHand: Story = {
  name: "Root — the app's tag is offered greyed, never put on by hand",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [ANGGREK])();
    asTeam(ANGGREK)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const other = await openRowTags(canvas, "SL-03-ANG-002");
    await addBox(other, "need");
    const app = screen.getByTestId(`product-tag-add-option-${PRODUCT_TAG.reprint}`);
    await waitFor(() => expect(app).toBeVisible());
    await expect(app).toHaveAttribute("data-disabled");
    await expect(app).toHaveTextContent("Put on by the app");
  },
};

/** AN ARCHIVED PRODUCT IS TAGGED TOO (the server and its page tag either): Unarchive, Edit Tags, then Delete. */
export const AnArchivedRowIsTaggedToo: Story = {
  name: "Archive — the ⋯ holds Edit Tags",
  render: () => <AtArchived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "product-row-SL-03-ANG-LAMA");
    const { menu } = await openRowMenu(canvas.getByTestId("product-row-SL-03-ANG-LAMA"), "product-row-menu-SL-03-ANG-LAMA");
    await expect(rowMenuOrder(menu)).toEqual([
      "product-row-menu-SL-03-ANG-LAMA-title",
      "restore-SL-03-ANG-LAMA",
      "edit-tags-SL-03-ANG-LAMA",
      "product-row-menu-SL-03-ANG-LAMA-rule",
      "delete-SL-03-ANG-LAMA",
    ]);
    await pickRowMenuItem(menu, "edit-tags-SL-03-ANG-LAMA");
    const dialog = await screen.findByTestId("product-list-tag-popup-SL-03-ANG-LAMA", {}, { timeout: 3000 });
    await layerHears(dialog);

    await pickTag(dialog, PRODUCT_TAG.laris);
    await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-LAMA")).toEqual(["Laris"]));
    await expect(productTagScenario.calls).toEqual([{ rpc: "ProductTagAdd", productId: 791n, tagId: PRODUCT_TAG.laris }]);
  },
};

/**
 * THE PRODUCT PAGE OPENS WITH THE ROW'S NEW TAG — SL-03-ANG-002's page was opened before (its answer cached); back on the
 * list, Laris goes on from the row; opened again, the page's Tag card shows it while the page's own re-read is still out.
 * The story opens ON that page (its address) — the list is drawn once, after Back, not twice (#486).
 */
export const TheProductPageFollows: Story = {
  name: "Desktop — the product's page opens with the row's new tag",
  render: () => <AtProduct002 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await drawn(canvasElement, "product-tags-box");
    await userEvent.click(canvas.getByTestId("product-detail-back"));
    await loaded(canvasElement);

    const dialog = await openRowTags(canvas, "SL-03-ANG-002");
    await pickTag(dialog, PRODUCT_TAG.laris);
    await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-002")).toEqual(["Laris"]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("product-list-tag-popup-SL-03-ANG-002")).toBeNull());
    await waitFor(() => expect(backdropOf()).toBeNull());

    await withHeld(productClient, "productDetail", async () => {
      await userEvent.click(canvas.getByTestId("open-product-SL-03-ANG-002"));
      const box = await drawn(canvasElement, "product-tags-box");
      await waitFor(() => expect(chipNames(box)).toEqual(["Laris"]));
    });
  },
};

/**
 * THE STOCK LIST FOLLOWS — Root reads Gudang Pusat's stock (SKU-BERAS-5K: Laris), then Toko Melati's products, and puts
 * Promo Lebaran on it from its row; back on the stock list, its row shows it while the list's re-read is out.
 */
export const TheStockListFollows: Story = {
  name: "Root — the stock list's row follows",
  render: () => <AtStock />,
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [MELATI])();
    asTeam(MELATI)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stockTags = () => chipNames(canvas.getByTestId("stock-tags-SKU-BERAS-5K"));
    await waitFor(() => expect(stockTags()).toEqual(["Laris"]), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("go-products"));
    await loaded(canvasElement, "product-row-SKU-BERAS-5K");
    const dialog = await openRowTags(canvas, "SKU-BERAS-5K");
    await pickTag(dialog, PRODUCT_TAG.promo);
    await waitFor(() => expect(rowTags(canvas, "SKU-BERAS-5K")).toEqual(["Laris", "Promo Lebaran"]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("product-list-tag-popup-SKU-BERAS-5K")).toBeNull());
    await waitFor(() => expect(backdropOf()).toBeNull());

    await withHeld(inventoryClient, "warehouseStockList", async () => {
      await userEvent.click(canvas.getByTestId("go-stock"));
      await waitFor(() => expect(stockTags()).toEqual(["Laris", "Promo Lebaran"]), { timeout: 5000 });
    });
    await expect(productTagScenario.calls).toEqual([{ rpc: "ProductTagAdd", productId: 74n, tagId: PRODUCT_TAG.promo }]);
  },
};

/**
 * ON A PHONE — SL-03-ANG-002's ⋯ opens the row's menu as a sheet, whose *Edit Tags* opens a bottom sheet holding the same
 * box (the menu's sheet gone); Laris goes on and the block shows it; *Done* closes the sheet; the product never opened.
 */
export const PhoneSheet: Story = {
  name: "Phone — ⋯ then Edit Tags opens a sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const sheet = await openRowTags(canvas, "SL-03-ANG-002");
    await waitFor(() => expect(screen.queryByTestId("product-row-menu-SL-03-ANG-002")).toBeNull());
    await expect(sheet.getAttribute("role")).toBe("dialog");
    await expect(within(sheet).getByText("Tags · SL-03-ANG-002")).toBeVisible();
    // A BOTTOM sheet — standing on the screen's bottom edge, across its whole width (never the desktop's dialog).
    await waitFor(() => expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1));
    await expect(sheet.getBoundingClientRect().width).toBeGreaterThanOrEqual(window.innerWidth - 1);

    await withHeld(productClient, "productList", async () => {
      await pickTag(sheet, PRODUCT_TAG.laris);
      await waitFor(() => expect(rowTags(canvas, "SL-03-ANG-002")).toEqual(["Laris"]));
    });

    await userEvent.click(within(sheet).getByTestId("product-list-tag-done-SL-03-ANG-002"));
    await waitFor(() => expect(screen.queryByTestId("product-list-tag-popup-SL-03-ANG-002")).toBeNull());
    await noProductOpened(canvas);
  },
};
