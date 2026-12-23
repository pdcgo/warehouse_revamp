import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { At, PRODUCTS_META, loaded, pickProductAct } from "./kit";

// PRODUCTS — what opens a page: a live row opens the product, Edit its form, New Product an empty one — and none of the
// writes offered to the admin team monitoring. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Products/My Product/List/Actions",
  ...PRODUCTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A live row opens the product's page; Edit opens its form; New Product opens an empty one. */
export const RowsAndActionsOpenTheirPages: Story = {
  name: "Row opens the product",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-product-SL-03-ANG-001"));
    await waitFor(() => expect(canvas.getByTestId("at-product-detail")).toBeInTheDocument());
  },
};

export const EditOpensTheForm: Story = {
  name: "Edit",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickProductAct(canvas, "SL-03-ANG-001", "edit-SL-03-ANG-001");
    await waitFor(() => expect(canvas.getByTestId("at-product-edit")).toBeInTheDocument());
  },
};

export const NewProductOpensTheForm: Story = {
  name: "New Product",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-product"));
    await waitFor(() => expect(canvas.getByTestId("at-product-new")).toBeInTheDocument());
  },
};

/** the-admin-team-monitors-read-only — the admin team READING Toko Anggrek's catalogue (not a member, picked from All
 * teams): every row and figure, the way into the archive — and no New Product, no Edit, no Archive. The list is the
 * same screen; canWrite is what takes the writes away. */
export const MonitoringOffersNoWrite: Story = {
  name: "Monitoring, no writes",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("product-row-SL-03-ANG-003")).toBeVisible();
    await expect(canvas.getByTestId("open-archived-products")).toBeVisible();
    await expect(canvas.queryByTestId("open-create-product")).toBeNull();
    await expect(canvas.queryByTestId("edit-SL-03-ANG-001")).toBeNull();
    await expect(canvas.queryByTestId("archive-SL-03-ANG-001")).toBeNull();
    // No row menu either — a right-click opens nothing of ours, and the lock only reads.
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByTestId("product-row-SL-03-ANG-001").querySelector("td")! });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("product-row-menu-SL-03-ANG-001")).toBeNull();
  },
};

// ── the row's menu (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208) ───────────────────

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

const ORDER_002 = [
  "product-row-menu-SL-03-ANG-002-title",
  "edit-SL-03-ANG-002",
  "edit-lock-SL-03-ANG-002",
  "edit-tags-SL-03-ANG-002",
  "product-row-menu-SL-03-ANG-002-rule",
  "archive-SL-03-ANG-002",
];

/**
 * THE ROW'S ⋯ opens *Product SL-03-ANG-002* under itself: Edit, Change Lock, a rule, Archive last in red — no Edit /
 * Archive button on the row any more, and the Kunci cell plain text (no ✎). A right-click on the row opens nothing of
 * ours (owner "B"). Change Lock opens the lock's editor under the Kunci cell; nothing opens the product.
 */
export const TheRowsMenu: Story = {
  name: "Row menu — the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("product-row-SL-03-ANG-002");
    await expect(within(row).queryByRole("button", { name: "Change Lock" })).toBeNull();
    await expect(canvas.getByTestId("lock-SL-03-ANG-002").tagName).not.toBe("BUTTON");
    await expect(canvasElement.querySelectorAll("[data-testid^='edit-'], [data-testid^='archive-']")).toHaveLength(0);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(row, "product-row-menu-SL-03-ANG-002");

    const dots = within(row).getByTestId("product-actions-SL-03-ANG-002");
    const menu = await openRowSheet(dots, "product-row-menu-SL-03-ANG-002");
    await expect(rowMenuOrder(menu)).toEqual(ORDER_002);
    await expect(isRed(within(menu).getByTestId("archive-SL-03-ANG-002"))).toBe(true);
    await expect(isRed(within(menu).getByTestId("edit-lock-SL-03-ANG-002"))).toBe(false);
    await waitFor(() => expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(dots.getBoundingClientRect().bottom - 2));
    await pickRowMenuItem(menu, "edit-lock-SL-03-ANG-002");
    const panel = await screen.findByTestId("lock-SL-03-ANG-002-panel");
    await waitFor(() => expect(panel).toBeVisible());
    // Under the Kunci cell, and a click in it does not open the product.
    await waitFor(() =>
      expect(panel.getBoundingClientRect().top).toBeGreaterThanOrEqual(canvas.getByTestId("lock-SL-03-ANG-002").getBoundingClientRect().bottom - 2),
    );
    await userEvent.click(within(panel).getByTestId("lock-SL-03-ANG-002-field-mode-always"));
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-product-detail")).toBeNull();
  },
};

/**
 * The list the two focus-back stories open on: searched for *minyak* — three rows, SL-03-ANG-002 the second, so a focus
 * given back to another row's ⋯ still fails. Each of their three round trips draws EVERY row of the list again (the menu
 * closing, the layer opening, the layer closing): on the whole 20-row list the story took 10–11 s on one worker at CPU
 * 3.5× and ran past its 15 s on six; on three rows 5–6 s (#486). Which rows are listed is not what these stories pin.
 */
const AtMinyak = At("/products?q=minyak");

/** The list's rows, top to bottom, by code. */
function listedCodes(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('[data-testid^="product-row-SL-"]')].map((r) => r.getAttribute("data-testid")!.slice("product-row-".length));
}

/** Another row above SL-03-ANG-002: a focus given back to the first row's ⋯ is not this row's. */
async function anotherRowAbove(canvasElement: HTMLElement) {
  await expect(listedCodes(canvasElement).slice(0, 2)).toEqual(["SL-03-ANG-001", "SL-03-ANG-002"]);
}

/**
 * ARCHIVE'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): SL-03-ANG-002's ⋯ → Archive, then Esc,
 * three times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 * (Change Lock opens a popover anchored to the Kunci cell on a desktop, not a dialog.)
 */
export const ArchiveGivesTheFocusBack: Story = {
  name: "Desktop — Archive's confirm gives the focus back to the ⋯",
  render: () => <AtMinyak />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "product-row-SL-03-ANG-002");
    await anotherRowAbove(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("product-row-SL-03-ANG-002"), "product-row-menu-SL-03-ANG-002", "archive-SL-03-ANG-002");
  },
};

/**
 * CHANGE LOCK'S POPOVER GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#246): SL-03-ANG-002's ⋯ → Change Lock, then
 * Esc, three times over; the focus is back on the ⋯ each time, never on the page. (The popover, anchored to the Kunci cell,
 * has no trigger of its own, so on close it gave the focus to nothing and it fell to `<body>`; it now names the row's ⋯.)
 */
export const ChangeLockGivesTheFocusBack: Story = {
  name: "Desktop — Change Lock gives the focus back to the ⋯",
  render: () => <AtMinyak />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "product-row-SL-03-ANG-002");
    await anotherRowAbove(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("product-row-SL-03-ANG-002"), "product-row-menu-SL-03-ANG-002", "edit-lock-SL-03-ANG-002");
  },
};

/**
 * ON A PHONE the block's ⋯ opens the same items as a sheet; Change Lock there opens the lock's modal, not the product.
 * Last in the file: the desktop story run right after it — the viewport changing back — started 5–10 s late on a slow
 * CPU (#486).
 */
export const PhoneSheet: Story = {
  name: "Phone — the block's ⋯",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const block = within(canvas.getByTestId("product-row-SL-03-ANG-002"));
    const sheet = await openRowSheet(block.getByTestId("product-actions-SL-03-ANG-002"), "product-row-menu-SL-03-ANG-002");
    await expect(rowMenuOrder(sheet)).toEqual(ORDER_002);

    await pickRowMenuItem(sheet, "edit-lock-SL-03-ANG-002");
    const dialog = await screen.findByTestId("lock-SL-03-ANG-002-panel");
    await waitFor(() => expect(within(dialog).getByTestId("lock-SL-03-ANG-002-field-mode-open")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-product-detail")).toBeNull();
  },
};
