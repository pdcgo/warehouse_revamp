import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { CATEGORIES_META, loaded, openAll, openDialog, pickParent, visibleNames } from "./kit";
import { categoriesForStory, deleteCategoryForStory } from "../../../../.storybook/categoryStub";
import { fileProductsForStory } from "../../../../.storybook/productStub";
import { menuDialogGivesTheFocusBack, nextFrame } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";

// CATEGORIES — the row's ⋯ — Rename, Move, Delete (off while it has sub-categories or live products). The page's stories
// are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is
// ./kit.tsx.

const meta = {
  title: "Pages/Root/Categories/Actions",
  ...CATEGORIES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A row's ⋯, opened — the item it holds. The menu portals. */
async function menuItem(canvas: ReturnType<typeof within>, id: number, item: string) {
  await userEvent.click(canvas.getByTestId(`category-actions-${id}`));
  const el = await screen.findByTestId(`${item}-${id}`);
  await waitFor(() => expect(el).toBeVisible());
  return el;
}

/** Ubah Nama changes the name and nothing else — Dapur stays under Rumah Tangga. */
export const RenameChangesTheNameOnly: Story = {
  name: "Rename",
  play: async ({ canvasElement }) => {
    const canvas = await openAll(canvasElement);

    const dialog = await openDialog(await menuItem(canvas, 55, "rename-cat"));
    const name = within(dialog).getByTestId("edit-category-name");
    await expect(name).toHaveValue("Dapur");
    await expect(within(dialog).queryByTestId("category-select")).toBeNull();
    await userEvent.clear(name);
    await userEvent.type(name, "Dapur dan Makan", { delay: 20 });
    await userEvent.click(within(dialog).getByTestId("submit-edit-category"));

    await waitFor(() =>
      expect(visibleNames(canvasElement)).toEqual(["Elektronik", "Audio", "Headphone", "Rumah Tangga", "Dapur dan Makan"]),
    );
  },
};

/** Pindahkan gives a new parent — Dapur moves under Elektronik, and Rumah Tangga is left with none. */
export const MoveGivesANewParent: Story = {
  name: "Move",
  play: async ({ canvasElement }) => {
    const canvas = await openAll(canvasElement);

    const dialog = await openDialog(await menuItem(canvas, 55, "move-cat"));
    await expect(within(dialog).getByTestId("submit-move-category")).toBeDisabled();
    await pickParent(dialog, "Elektronik");
    await userEvent.click(within(dialog).getByTestId("submit-move-category"));

    await waitFor(() =>
      expect(visibleNames(canvasElement)).toEqual(["Elektronik", "Audio", "Headphone", "Dapur", "Rumah Tangga"]),
    );
    await expect(canvas.getByTestId("category-children-54")).toHaveTextContent("—");
  },
};

/** Moving a category does not offer its own branch — Elektronik cannot go under itself or its children. */
export const TheMovePickerLeavesOutItsOwnBranch: Story = {
  name: "Move skips own branch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const dialog = await openDialog(await menuItem(canvas, 51, "move-cat"));
    await userEvent.click(within(dialog).getByTestId("category-select"));
    const other = await within(dialog).findByTestId("category-node-Rumah Tangga");
    await waitFor(() => expect(other).toBeVisible());
    await expect(within(dialog).queryByTestId("category-node-Elektronik")).toBeNull();
  },
};

/**
 * MOVED UNDER A CATEGORY DELETED SINCE THE PAGE READ (backlog #319) — Kaos is moved under Sepatu, which somebody deleted
 * elsewhere after the page read the tree: the server refuses (the parent was deleted — pick another), the dialog says
 * so, Kaos stays under Pakaian, and the tree re-reads, so Sepatu leaves it.
 */
export const MoveUnderAParentDeletedSinceTheRead: Story = {
  name: "Move — target deleted since the read",
  beforeEach: () => {
    categoriesForStory([
      { id: 91n, name: "Pakaian", parentId: 0n },
      { id: 92n, name: "Sepatu", parentId: 0n },
      { id: 93n, name: "Kaos", parentId: 91n },
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("category-row-91", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("categories-toggle-all"));
    await waitFor(() => expect(canvas.getByTestId("category-name-93")).toBeVisible());

    const dialog = await openDialog(await menuItem(canvas, 93, "move-cat"));
    await pickParent(dialog, "Sepatu");

    // Deleted elsewhere, after this page read the tree and the picker offered it.
    deleteCategoryForStory(92n);
    await userEvent.click(within(dialog).getByTestId("submit-move-category"));

    await waitFor(() => expect(within(dialog).getByTestId("move-category-error")).toHaveTextContent("was deleted"));
    await waitFor(() => expect(canvas.queryByTestId("category-row-92")).toBeNull());
    await expect(visibleNames(canvasElement)).toEqual(["Pakaian", "Kaos"]);
  },
};

/** Hapus is OFF while a category has sub-categories, and says why — the server would refuse it after the confirm. */
export const DeleteIsOffWhileItHasSubCategories: Story = {
  name: "Delete off with children",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const del = await menuItem(canvas, 51, "delete-cat");
    await expect(del).toHaveAttribute("data-disabled");
    await expect(screen.getByTestId("delete-blocked-51")).toHaveTextContent("Delete its sub-categories first");

    // …and OFF means off: a click on it opens no confirm (owner: "hapus disabled masih bisa ku klik").
    await userEvent.click(del, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByRole("alertdialog")).toBeNull();
  },
};

/** Hapus on a leaf confirms first, naming it — and it is gone after, its parent a leaf now. */
export const DeleteConfirmsFirst: Story = {
  name: "Delete confirms",
  play: async ({ canvasElement }) => {
    const canvas = await openAll(canvasElement);

    await userEvent.click(await menuItem(canvas, 53, "delete-cat"));
    const confirm = await screen.findByRole("alertdialog");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(confirm).toHaveTextContent("Headphone");

    await userEvent.click(within(confirm).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.queryByTestId("category-row-53")).toBeNull());
    await expect(canvas.getByTestId("category-children-52")).toHaveTextContent("—");
  },
};

/** A ROW'S ⋯ › RENAME GIVES THE FOCUS BACK TO THE ⋯ — every time (#246): the row's ⋯ menu lets go of the focus as it closes. */
export const RenameGivesTheFocusBack: Story = {
  name: "Rename — its dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await openAll(canvasElement);
    await menuDialogGivesTheFocusBack(canvas.getByTestId("category-actions-55"), "rename-cat-55");
  },
};

// ── A CATEGORY HOLDING PRODUCTS IS NOT DELETED (a-category-holding-products-is-not-deleted) ─────────────────────────
//
// One seeded tree, the products every team's (productStub, the page's own count):
//
//   ▸ Makanan      8 of its own      ▸ Snack 40      Keripik 72 (+ 3 archived)
//     Minuman      1
//     Arsip        none live — 2 archived
//     Kosong       none

function seedProductsTree() {
  categoriesForStory([
    { id: 81n, name: "Makanan", parentId: 0n },
    { id: 82n, name: "Snack", parentId: 81n },
    { id: 83n, name: "Keripik", parentId: 82n },
    { id: 84n, name: "Minuman", parentId: 0n },
    { id: 85n, name: "Arsip", parentId: 0n },
    { id: 86n, name: "Kosong", parentId: 0n },
  ]);
  fileProductsForStory(81n, 8);
  fileProductsForStory(82n, 40);
  fileProductsForStory(83n, 72);
  fileProductsForStory(83n, 3, { archived: true });
  fileProductsForStory(84n, 1);
  fileProductsForStory(85n, 2, { archived: true });
}

/** The seeded tree, every branch open, once the product counts have landed — Hapus reads them. */
async function openTheProductsTree(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("category-row-81", {}, { timeout: 4000 });
  await userEvent.click(canvas.getByTestId("categories-toggle-all"));
  await waitFor(() => expect(canvas.getByTestId("category-name-83")).toBeVisible());
  await waitFor(() => expect(canvas.queryByTestId(/^category-products-loading-/)).toBeNull());
  return canvas;
}

/** Hapus is off, says `hint`, and a click on it opens no confirm. */
async function deleteIsOff(id: number, hint: string, reason: "children" | "products", canvas: ReturnType<typeof within>) {
  const del = await menuItem(canvas, id, "delete-cat");
  // The menu hears Esc once its dismissable layer has armed — in the frame after it opened (zag's `defer`). That frame
  // is asked for now and waited for before the Esc: the 300 ms below cover it at a normal speed; a frame the browser
  // did not draw for seconds left the Esc unheard and the menu open (#437).
  const armed = nextFrame();
  await expect(del).toHaveAttribute("data-disabled");
  const why = screen.getByTestId(`delete-blocked-${id}`);
  await expect(why).toHaveTextContent(hint);
  await expect(why).toHaveAttribute("data-reason", reason);

  // …and OFF means off: a click on it opens no confirm (owner: "hapus disabled masih bisa ku klik").
  await userEvent.click(del, { pointerEventsCheck: 0 });
  await new Promise((r) => setTimeout(r, 300));
  await expect(screen.queryByRole("alertdialog")).toBeNull();
  await armed;
  await userEvent.keyboard("{Escape}");
  // It leaves in a frame (zag's presence): that frame first while it still shows, then the clock (#437).
  if (del.checkVisibility()) await nextFrame();
  await waitFor(() => {
    const item = screen.queryByTestId(`delete-cat-${id}`);
    expect(item === null || !item.checkVisibility()).toBe(true);
  });
}

/** Hapus is OFF while live products are filed on the category, and says how many — 72 on Keripik (its 3 archived ones not counted), 1 on Minuman. */
export const DeleteIsOffWhileItHoldsProducts: Story = {
  name: "Delete off with products",
  beforeEach: seedProductsTree,
  play: async ({ canvasElement }) => {
    const canvas = await openTheProductsTree(canvasElement);

    await deleteIsOff(83, "This category still holds 72 products", "products", canvas);
    await deleteIsOff(84, "This category still holds 1 product", "products", canvas);
  },
};

/** BOTH REASONS — Makanan has a sub-category AND 8 products of its own: the hint names the sub-categories. */
export const SubCategoriesWinTheHint: Story = {
  name: "Delete off — sub-categories win",
  beforeEach: seedProductsTree,
  play: async ({ canvasElement }) => {
    const canvas = await openTheProductsTree(canvasElement);

    await deleteIsOff(81, "Delete its sub-categories first", "children", canvas);
  },
};

/** A leaf with no LIVE product still deletes — Arsip's 2 archived products do not hold it; Kosong has none at all. */
export const ALeafWithNoLiveProductsDeletes: Story = {
  name: "Delete — archived products do not hold it",
  beforeEach: seedProductsTree,
  play: async ({ canvasElement }) => {
    const canvas = await openTheProductsTree(canvasElement);

    for (const [id, name] of [
      [85, "Arsip"],
      [86, "Kosong"],
    ] as const) {
      const del = await menuItem(canvas, id, "delete-cat");
      await expect(del).not.toHaveAttribute("data-disabled");
      await expect(screen.queryByTestId(`delete-blocked-${id}`)).toBeNull();

      await userEvent.click(del);
      const confirm = await screen.findByRole("alertdialog");
      await waitFor(() => expect(confirm).toBeVisible());
      await expect(confirm).toHaveTextContent(name);
      await userEvent.click(within(confirm).getByTestId("confirm-action"));
      await waitFor(() => expect(canvas.queryByTestId(`category-row-${id}`)).toBeNull());
    }
  },
};

/** In Indonesian — *Masih ada 72 produk di kategori ini*. */
export const DeleteIsOffWhileItHoldsProductsIndonesian: Story = {
  name: "Delete off with products — id",
  globals: { locale: "id" },
  beforeEach: seedProductsTree,
  play: async ({ canvasElement }) => {
    const canvas = await openTheProductsTree(canvasElement);

    await deleteIsOff(83, "Masih ada 72 produk di kategori ini", "products", canvas);
    await deleteIsOff(81, "Hapus sub-kategorinya dulu", "children", canvas);
  },
};

/** On a phone — the same ⋯, Hapus off with its reason under it. */
export const DeleteIsOffWhileItHoldsProductsMobile: Story = {
  name: "Delete off with products — phone",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: seedProductsTree,
  play: async ({ canvasElement }) => {
    const canvas = await openTheProductsTree(canvasElement);

    await deleteIsOff(83, "This category still holds 72 products", "products", canvas);
    await expect(canvas.getByTestId("category-children-83")).toHaveTextContent("72 products");
  },
};

/**
 * A PRODUCT FILED SINCE THE PAGE READ — Kosong read empty, so its Hapus was on; somebody files 2 products there, the
 * delete is refused as a toast naming them, and the page re-reads: Hapus is off now, with the reason.
 */
export const ARefusalAfterTheReadIsAToast: Story = {
  name: "Delete refused since the read — a toast, then off",
  beforeEach: () => {
    toaster.remove();
    seedProductsTree();
  },
  play: async ({ canvasElement }) => {
    const canvas = await openTheProductsTree(canvasElement);
    await expect(canvas.getByTestId("category-products-86")).toHaveTextContent("0");

    // Filed elsewhere, after this page read its count.
    fileProductsForStory(86n, 2);

    await userEvent.click(await menuItem(canvas, 86, "delete-cat"));
    const confirm = await screen.findByRole("alertdialog");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(within(confirm).getByTestId("confirm-action"));

    await toastSays(/This category still holds 2 products — file them under another category first\./);
    await expect(canvas.getByTestId("category-row-86")).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("category-products-86")).toHaveTextContent("2"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    await deleteIsOff(86, "This category still holds 2 products", "products", canvas);
  },
};
