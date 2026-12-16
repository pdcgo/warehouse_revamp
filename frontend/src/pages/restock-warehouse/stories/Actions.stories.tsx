import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, userEvent, waitFor, within } from "storybook/test";

import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickRow, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { storedRestockForStory } from "../../../features/restock/storyRestock";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — the row's acts at the door — Sign for Box and Accept, by status, and what they run. ONE button on
// the row, the crew's next step (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, backlog #208):
// Tandai Tiba on the way, Terima at Tiba, Cetak once accepted; every act in the row's menu — the ⋯ after the button, a
// right-click as the shortcut, a phone block's ⋯ as a sheet — the button's own there as `<its id>-menu`.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Actions",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function actionsOf(row: HTMLElement): string[] {
  return [...row.querySelectorAll<HTMLElement>("[data-testid^='restock-action-']")].map((el) => el.dataset.testid ?? "");
}

// the-warehouse-signs-and-accepts-the-team-does-the-rest — an ongoing row's button is Sign for Box (Accept is in its
// menu); the arrived one's Accept (Print in its menu). Never Edit, Cancel or Mark Lost — those are the selling team's.
// Ubah Tag leads every menu (#234, ubah-tag-is-in-every-tagged-lists-row-menu — its own stories in TagEdit.stories.tsx).
export const TheRowActionsFollowTheStatus: Story = {
  name: "Acts by status — one button, the rest in the menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(actionsOf(canvas.getByTestId("restock-row-501"))).toEqual(["restock-action-sign-501"]);
    await expect(actionsOf(canvas.getByTestId("restock-row-502"))).toEqual(["restock-action-accept-502"]);
    await expect(actionsOf(canvas.getByTestId("restock-row-506"))).toEqual(["restock-action-sign-506"]);
    await expect(canvas.getByTestId("restock-action-sign-501")).toHaveTextContent(/^Set Arrived$/);
    // Every row with an act ends with its ⋯.
    for (const id of ["501", "502", "506"]) {
      await expect(within(canvas.getByTestId(`restock-row-${id}`)).getByTestId(`restock-actions-${id}`)).toBeVisible();
    }

    const ongoing = await rightClickRow(canvas.getByTestId("restock-row-501"), "restock-row-menu-501");
    await expect(within(ongoing.menu).getByTestId("restock-row-menu-501-title")).toHaveTextContent("Restock #501");
    await expect(rowMenuOrder(ongoing.menu)).toEqual([
      "restock-row-menu-501-title",
      "restock-action-tags-501",
      "restock-action-sign-501-menu",
      "restock-action-accept-501",
    ]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("restock-row-menu-501")).toBeNull());

    // The ⋯ opens the same menu.
    const arrived = { menu: await openRowSheet(canvas.getByTestId("restock-actions-502"), "restock-row-menu-502") };
    await expect(rowMenuOrder(arrived.menu)).toEqual([
      "restock-row-menu-502-title",
      "restock-action-tags-502",
      "restock-action-accept-502-menu",
      "restock-action-labels-502",
    ]);
    // A right-click never opens the restock.
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

// MONITORING KEEPS WHAT ONLY READS (monitoring-keeps-what-only-reads) — the admin team reading this warehouse: Sign for
// Box and Accept are gone (the-admin-team-monitors-read-only), Print stays — the labels read and change nothing. At Tiba
// Print is not the step, so it is in the row's menu, alone; an ongoing row has nothing — no button, no menu.
export const MonitoringKeepsPrint: Story = {
  name: "Monitoring, Print only",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(actionsOf(canvas.getByTestId("restock-row-501"))).toEqual([]);
    await expect(actionsOf(canvas.getByTestId("restock-row-502"))).toEqual([]);
    const { menu } = await rightClickRow(canvas.getByTestId("restock-row-502"), "restock-row-menu-502");
    await expect(rowMenuOrder(menu)).toEqual(["restock-row-menu-502-title", "restock-action-labels-502"]);
    await userEvent.keyboard("{Escape}");
    // 501 offers nothing, so no ⋯, and its right-click is the browser's own: the row takes no menu's focus stop.
    await expect(canvas.queryByTestId("restock-actions-501")).toBeNull();
    await expect(canvas.getByTestId("restock-row-501")).not.toHaveAttribute("tabindex");
  },
};

// Signing for the box confirms, and the row moves to arrived — leaving Accept.
export const SignForBoxFromTheRow: Story = {
  name: "Set arrived",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    const row = canvas.getByTestId("restock-row-501");
    await waitFor(() => expect(within(row).getByTestId(`restock-status-${RestockRequestStatus.ARRIVED}`)).toBeVisible());
    await waitFor(() => expect(actionsOf(row)).toEqual(["restock-action-accept-501"]));
    // The dialog did not navigate the row behind it.
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

// THE COURIER'S CHARGE IN THE ROW'S SIGN DIALOG IS KEPT (the-courier-charge-is-noted-at-tiba-and-final-at-terima) — it
// was this page's last mark, so the page has none now: no strip, no mark in the dialog, no toast saying to enter it again
// at Terima. Signed with a charge, the row moves to arrived and the restock holds the charge for Terima.
export const TheSignDialogKeepsItsCourierCharge: Story = {
  name: "Courier charge, kept",
  // The toaster is module-level: a story reading its own toasts clears the last story's first.
  beforeEach: () => {
    toaster.remove();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();

    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    const charge = await screen.findByTestId("sign-courier");
    await waitFor(() => expect(charge).toBeVisible());
    await expect(within(charge).queryByTestId(/^not-implemented-/)).toBeNull();
    // The dialog's focus trap arms a frame after it opens and takes the focus to its first control: a charge typed before
    // that keeps only its first digits (150 for 15000 on a loaded PC, #383).
    await layerHears(charge);

    await userEvent.click(screen.getByTestId("sign-courier-asked-yes"));
    await userEvent.type(await screen.findByTestId("sign-courier-charge"), "15000", { delay: 20 });
    await userEvent.type(screen.getByTestId("sign-courier-note"), "Biaya COD", { delay: 20 });
    const confirm = screen.getByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);

    const row = canvas.getByTestId("restock-row-501");
    await waitFor(() => expect(within(row).getByTestId(`restock-status-${RestockRequestStatus.ARRIVED}`)).toBeVisible());
    await toastSays("Restock marked as arrived");
    await expect(screen.queryByText(/enter it again at Accept/)).toBeNull();

    const stored = await storedRestockForStory(501n);
    await expect(stored.warehouseAdditionalCost).toBe(15000);
    await expect(stored.warehouseAdditionalCostNote).toBe("Biaya COD");
  },
};

// Accept opens the accept PAGE — counting, placing and pricing is a form with sections.
export const AcceptOpensTheAcceptPage: Story = {
  name: "Accept opens its page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-action-accept-502"));
    await expect(await canvas.findByTestId("at-restock-accept")).toBeInTheDocument();
  },
};

/**
 * TERIMA ON AN ONGOING ROW IS ONE RIGHT-CLICK AWAY — 506's menu offers it after Set Arrived (the button's), and it opens
 * the accept page, as the button does at Tiba. The restock itself never opened.
 */
export const AcceptFromTheMenu: Story = {
  name: "Accept from an ongoing row's menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await rightClickRow(canvas.getByTestId("restock-row-506"), "restock-row-menu-506");
    await pickRowMenuItem(menu, "restock-action-accept-506");
    await expect(await canvas.findByTestId("at-restock-accept")).toBeInTheDocument();
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

/**
 * SET ARRIVED FROM THE MENU opens the same dialog as the button — drawn beside the row, so a click inside it never opens
 * the restock — and Cancel closes it with nothing sent.
 */
export const SetArrivedFromTheMenu: Story = {
  name: "Set Arrived from the menu — the dialog beside the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await rightClickRow(canvas.getByTestId("restock-row-501"), "restock-row-menu-501");
    await pickRowMenuItem(menu, "restock-action-sign-501-menu");
    const charge = await screen.findByTestId("sign-courier", {}, { timeout: 3000 });
    await waitFor(() => expect(charge).toBeVisible(), { timeout: 5000 });
    await userEvent.click(charge);
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("sign-courier")).toBeNull());
    await new Promise((r) => setTimeout(r, 200));
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await expect(within(canvas.getByTestId("restock-row-501")).getByTestId(`restock-status-${RestockRequestStatus.ONGOING}`)).toBeVisible();
  },
};

/** THE BUTTON NEVER OPENS THE RESTOCK — Set Arrived on 501 opens its dialog; the row stays on the list. */
export const TheButtonDoesNotOpenTheRestock: Story = {
  name: "The button does not open the restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-sign-501"));
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

/** ON A PHONE the block keeps its one button beside a ⋯, which opens every act as a bottom sheet. */
export const PhoneButtonAndSheet: Story = {
  name: "Phone — the button and the ⋯ sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const block = canvas.getByTestId("restock-row-501");
    await expect(actionsOf(block)).toEqual(["restock-action-sign-501"]);
    const sheet = await openRowSheet(within(block).getByTestId("restock-actions-501"), "restock-row-menu-501");
    await expect(rowMenuOrder(sheet)).toEqual([
      "restock-row-menu-501-title",
      "restock-action-tags-501",
      "restock-action-sign-501-menu",
      "restock-action-accept-501",
    ]);
    await pickRowMenuItem(sheet, "restock-action-accept-501");
    await expect(await canvas.findByTestId("at-restock-accept")).toBeInTheDocument();
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

/**
 * SET ARRIVED'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 501's ⋯ → Set Arrived, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const SetArrivedGivesTheFocusBack: Story = {
  name: "Desktop — Set Arrived's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("restock-row-501"), "restock-row-menu-501", "restock-action-sign-501-menu");
  },
};

// A CELL WITH A MODAL OPENS IT, NOT THE RESTOCK (owner, 2026-12-15: *"jangan buka detail di kolom aksi dan tag jika punya
// modal, jika tidak buka detail"*, a-cell-with-a-modal-opens-it-not-the-record) — the Tag cell opens Ubah Tag for whoever
// may tag; a click in the Aksi cell beside its button opens nothing. The rest of the row still opens the restock.
export const TheTagCellOpensUbahTag: Story = {
  name: "The Tag cell opens Ubah Tag, not the restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("restock-tags-502"));
    const popup = await screen.findByTestId("restock-list-tag-popup-502", {}, { timeout: 3000 });
    await layerHears(popup);
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());

    // A click on the cell itself, beside the chip, the same.
    fireEvent.click(canvas.getByTestId("restock-tags-cell-506"));
    await layerHears(await screen.findByTestId("restock-list-tag-popup-506", {}, { timeout: 3000 }));
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

export const TheActsCellKeepsItsClick: Story = {
  name: "The Aksi cell beside its button opens nothing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // A click on the cell itself, beside Tandai Tiba and the ⋯ — a near-miss.
    fireEvent.click(canvas.getByTestId("restock-acts-cell-501"));
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await expect(screen.queryByTestId("confirm-action")).toBeNull();

    // The rest of the row still opens it.
    await userEvent.click(canvas.getByTestId("restock-open-501"));
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
  },
};

// EVERY OTHER CELL OPENS THE RESTOCK (owner, 2026-12-16: *"harusnya yang tidak bisa buka detail cuma di aksi dan di tags
// (jika ada modalnya), ini tadi kucoba banyak yang tidak bisa, misal di produk dan pengiriman"*,
// every-cell-but-aksi-and-tag-opens-the-restock) — a click in Produk or Pengiriman opens it; their own controls keep
// theirs: +n lainnya opens the product list, the resi copies — neither leaves the list.
export const TheProductsAndShipmentCellsOpenTheRestock: Story = {
  name: "Produk and Pengiriman open the restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The resi copies, and stays.
    await userEvent.click(canvas.getByTestId("restock-receipt-501"));
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();

    // +n lainnya opens the product list, and stays.
    await userEvent.click(within(canvas.getByTestId("restock-row-501")).getByTestId("restock-items-more"));
    await layerHears(await screen.findByRole("dialog"));
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // The Pengiriman cell itself, beside the courier and the resi, opens the restock.
    fireEvent.click(canvas.getByTestId("restock-shipment-cell-501"));
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
  },
};

export const TheProductsCellOpensTheRestock: Story = {
  name: "Produk opens the restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The products' summary line — not its +n lainnya.
    fireEvent.click(canvas.getByTestId("restock-items-cell-501"));
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
  },
};

// …ON A PHONE the same: a tap on the block's courier opens the restock.
export const OnAPhoneTheCourierOpensTheRestock: Story = {
  name: "Phone · the courier opens the restock",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const courier = await within(canvas.getByTestId("restock-row-501")).findByTestId("shipment-channel-badge-jne");

    await userEvent.click(courier);
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
  },
};

// …AND WITH NO MODAL, THE RESTOCK — a monitor tags nothing, so its Tag cell opens the restock; 501 offers a monitor no
// act at all, so its Aksi cell does too.
export const WithNoModalTheCellsOpenTheRestock: Story = {
  name: "A monitor — the Tag and Aksi cells open the restock",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-tags-cell-502")).not.toHaveAttribute("data-opens");
    await userEvent.click(canvas.getByTestId("restock-tags-502"));
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
    await expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull();
  },
};

export const WithNoActTheActsCellOpensTheRestock: Story = {
  name: "A monitor — an Aksi cell with no act opens the restock",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("restock-actions-501")).toBeNull();
    fireEvent.click(canvas.getByTestId("restock-acts-cell-501"));
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
  },
};
