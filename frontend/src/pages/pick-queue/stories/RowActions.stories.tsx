import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asAdminTeam, orderLabelScenario } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickRow, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { PickQueuePage } from "../index";
import { confirmMove, moveConfirmDialog } from "./moveConfirmStory";

// THE WAREHOUSE'S ORDER LIST — A ROW'S ACTIONS (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
// At most ONE button at the row's right end — the crew's next step, a short label, the full name in its tooltip — then
// a ⋯ opening every action (owner, 2026-12-01: *"three dot in right is better than right click"*; a right-click on the
// row opens the same menu as a shortcut); on a phone the block keeps the button and its ⋯ opens the same menu as a bottom
// sheet. The row's own click opens the order's page (/warehouse-orders/:id/detail), so Ambil Pesanan — the one pick
// page with this order (the-pick-page-takes-any-number-of-orders) — closes the menu's plain items.
//
//   Gudang Pusat (11), tab Semua      the button          the menu
//   101 Perlu konfirmasi              Konfirmasi          Pindah ke Dikonfirmasi · Cetak Resi
//   103 Dikonfirmasi, a label file    Cetak Resi          Cetak Resi · ── · Kembalikan ke Perlu konfirmasi
//   104 Dikonfirmasi, no label file   —                   Tidak Ada File Resi (greyed) · ── · Kembalikan ke …
//   105 Dikemas                       Serah Kurir         Pindah ke Sudah diserahkan · Cari Paket · Cetak Resi · ── · Kembalikan ke …
//   106 Sudah diserahkan              —                   Cari Paket · Cetak Resi
//
// The Status badge's popup (StatusPopup.stories) and the bulk bar are unchanged. Since #233 every menu of a crew that may
// tag ends its plain items with *Edit Tags* (`pick-queue-tags-<id>` — stories/TagEdit.stories.tsx); a monitor's has none.

const Routed = routedPage(
  [
    {
      path: "/warehouse-orders",
      element: (
        <>
          <PickQueuePage />
          <LocationProbe hidden />
        </>
      ),
    },
    marker("/warehouse-orders/print", "at-print-page"),
    marker("/warehouse-orders/:orderId", "at-pick-order"),
  ],
  "/warehouse-orders?step=all",
);

const DESKTOP = { viewport: { value: "desktop1440" } };
const PHONE = { viewport: { value: "phone390" } };

const meta = {
  title: "Pages/Warehouse Order/List/RowActions",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    // 103 carries a label file on its row; 104, at the same step, none.
    orderLabelScenario.labelled = [103n, 105n, 106n];
    toaster.remove();
  },
  globals: DESKTOP,
  render: () => <Routed />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, testId = "pick-queue-row-101") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(testId, {}, { timeout: 5000 });
  return canvas;
}

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

const headers = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent?.trim());

/**
 * THE BUTTON IS THE STEP'S — *Confirm* on 101 (its tooltip the full *Move to Confirmed*), *Print Label* on 103,
 * *Hand Over* on 105 (*Move to Handed over*); none on 104 (no label file) nor 106 (handed over). Every row ends with its
 * ⋯ (`pick-queue-actions-<id>`), after the button; the last column stays unlabelled.
 */
export const TheButtonIsTheSteps: Story = {
  name: "Desktop — one button, the step's",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(headers(canvasElement).at(-1)).toBe("");
    for (const id of ["101", "103", "104", "105", "106"]) {
      const cells = [...canvas.getByTestId(`pick-queue-row-${id}`).querySelectorAll("td")];
      await expect(cells.at(-1)!.contains(canvas.getByTestId(`pick-queue-actions-${id}`))).toBe(true);
    }
    // The button stands before the ⋯.
    const step = canvas.getByTestId("pick-queue-step-105").getBoundingClientRect();
    await expect(step.right).toBeLessThanOrEqual(canvas.getByTestId("pick-queue-actions-105").getBoundingClientRect().left);

    await expect(canvas.getByTestId("pick-queue-step-101")).toHaveTextContent(/^Confirm$/);
    await expect(canvas.getByTestId("pick-queue-step-103")).toHaveTextContent(/^Print Label$/);
    await expect(canvas.getByTestId("pick-queue-step-105")).toHaveTextContent(/^Hand Over$/);
    // The handover carries the courier's truck wherever it is offered (hand-over-is-a-line-of-ubah-status).
    await expect(canvas.getByTestId("pick-queue-step-105").querySelector("svg.lucide-truck")).not.toBeNull();
    await expect(canvas.getByTestId("pick-queue-step-101").querySelector("svg.lucide-arrow-right")).not.toBeNull();
    await expect(canvas.queryByTestId("pick-queue-step-104")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-step-106")).toBeNull();
    // The button sits in the row's last cell.
    const last = [...canvas.getByTestId("pick-queue-row-105").querySelectorAll("td")].at(-1)!;
    await expect(last.contains(canvas.getByTestId("pick-queue-step-105"))).toBe(true);

    await userEvent.hover(canvas.getByTestId("pick-queue-step-101"));
    const tip = await screen.findByTestId("pick-queue-step-101-tip", {}, { timeout: 3000 });
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 5000 });
    await expect(tip).toHaveTextContent("Move to Packing");
    await userEvent.unhover(canvas.getByTestId("pick-queue-step-101"));

    await userEvent.hover(canvas.getByTestId("pick-queue-step-105"));
    const handover = await screen.findByTestId("pick-queue-step-105-tip", {}, { timeout: 3000 });
    await waitFor(() => expect(handover).toBeVisible(), { timeout: 5000 });
    await expect(handover).toHaveTextContent("Move to Handed over");
  },
};

/**
 * A RIGHT-CLICK ON A DIKEMAS ROW (105) opens *Order #105*: Move to Handed over (the button's, by its full name), Find
 * Parcel, Print Label, then — after a rule, red — Back to To Confirm. The order does not open.
 */
export const RightClickOpensTheRowsMenu: Story = {
  name: "Desktop — right-click: every action, Back last in red",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await rightClickRow(canvas.getByTestId("pick-queue-row-105"), "pick-queue-row-menu-105");
    await expect(within(menu).getByTestId("pick-queue-row-menu-105-title")).toHaveTextContent("Order #105");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-105-title",
      "pick-queue-move-105-handover",
      "pick-queue-find-105",
      "pick-queue-print-105",
      "pick-queue-tags-105",
      "pick-queue-open-105",
      "pick-queue-row-menu-105-rule",
      "pick-queue-move-105-toConfirm",
    ]);
    await expect(isRed(within(menu).getByTestId("pick-queue-move-105-toConfirm"))).toBe(true);
    await expect(isRed(within(menu).getByTestId("pick-queue-find-105"))).toBe(false);
    await expect(within(menu).getByTestId("pick-queue-open-105")).toHaveTextContent("Pick Order");
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();

    // Back to To Confirm opens the page's reason dialog — beside the rows, so the order still does not open.
    await pickRowMenuItem(menu, "pick-queue-move-105-toConfirm");
    await waitFor(() => expect(screen.getByTestId("step-back-reason")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("step-back-reason"));
    await new Promise((r) => setTimeout(r, 200));
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/**
 * A DIKONFIRMASI ROW WITH NO LABEL FILE (104) has no button; its menu keeps the greyed *No Receipt File* — picking it
 * does nothing — and Back to To Confirm.
 */
export const NoLabelFileNoButton: Story = {
  name: "Desktop — no label file: no button, the greyed item",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("pick-queue-step-104")).toBeNull();
    const { menu } = await rightClickRow(canvas.getByTestId("pick-queue-row-104"), "pick-queue-row-menu-104");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-104-title",
      "pick-queue-print-104",
      "pick-queue-tags-104",
      "pick-queue-open-104",
      "pick-queue-row-menu-104-rule",
      "pick-queue-move-104-toConfirm",
    ]);
    const print = within(menu).getByTestId("pick-queue-print-104");
    await expect(print).toHaveTextContent("No Receipt File");
    await expect(print).toHaveAttribute("data-disabled");
    await userEvent.click(print, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-print-page")).toBeNull();
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/**
 * THE BUTTON ACTS AND NEVER OPENS THE ORDER — 101's *Confirm* moves it (Moved to Packing) once its confirm, naming the
 * order, says yes (a-move-confirms-first-and-a-bulk-one-lists-its-orders); the row stays on the list.
 */
export const TheButtonMovesTheOrder: Story = {
  name: "Desktop — Confirm moves it, the order stays closed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("pick-queue-step-101"));
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-message")).toHaveTextContent("SP-2409-8841");
    await confirmMove();
    await waitFor(() => expect(screen.getByText(/Moved to Packing/)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/** 103's *Print Label* opens the print page with that order — as the menu's Print Label does. */
export const ThePrintButtonOpensThePrintPage: Story = {
  name: "Desktop — Print Label opens the print page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("pick-queue-step-103"));
    await canvas.findByTestId("at-print-page", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/**
 * A MONITOR (the admin team reading Gudang Pusat) moves nothing: no *Confirm* on 101, no *Hand Over* on 105 — but
 * *Print Label* stays on 103 (printing changes nothing); 105's menu holds Find Parcel and Print Label only.
 */
export const AMonitorKeepsOnlyWhatReads: Story = {
  name: "Monitor — only the print button, no move in the menu",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("pick-queue-step-101")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-step-105")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-step-103")).toHaveTextContent("Print Label");
    const { menu } = await rightClickRow(canvas.getByTestId("pick-queue-row-105"), "pick-queue-row-menu-105");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-105-title",
      "pick-queue-find-105",
      "pick-queue-print-105",
      "pick-queue-open-105",
    ]);
  },
};

/**
 * ON A PHONE the block keeps its one button beside a ⋯ (`pick-queue-actions-<id>`), and the ⋯ opens the same menu as a
 * bottom sheet: 101 — Move to Confirmed, Print Label. Nothing runs past the screen's edge.
 */
export const PhoneBlockButtonAndSheet: Story = {
  name: "Phone — the button, and the ⋯ sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-block-101");
    await expect(window.innerWidth).toBe(390);
    const block = canvas.getByTestId("pick-queue-block-101");
    await expect(within(block).getByTestId("pick-queue-step-101")).toHaveTextContent("Confirm");
    await expect(within(canvas.getByTestId("pick-queue-block-104")).queryByTestId("pick-queue-step-104")).toBeNull();

    const sheet = await openRowSheet(within(block).getByTestId("pick-queue-actions-101"), "pick-queue-row-menu-101");
    await expect(within(sheet).getByTestId("pick-queue-row-menu-101-title")).toHaveTextContent("Order #101");
    await expect(rowMenuOrder(sheet)).toEqual([
      "pick-queue-row-menu-101-title",
      "pick-queue-move-101-confirm",
      "pick-queue-print-101",
      "pick-queue-tags-101",
      "pick-queue-open-101",
    ]);
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    for (const b of canvasElement.querySelectorAll<HTMLElement>("[data-testid^='pick-queue-block-']")) {
      await expect(b.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
  },
};

/** THE ⋯ OPENS THE SAME MENU under itself — 105's: Move to Handed over, Find Parcel, Print Label, ── Back to To Confirm. */
export const TheDotsOpenTheSameMenu: Story = {
  name: "Desktop — the ⋯ opens the same menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("pick-queue-actions-105"));
    const menu = await screen.findByTestId("pick-queue-row-menu-105", {}, { timeout: 3000 });
    await waitFor(() => expect(menu).toBeVisible(), { timeout: 5000 });
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-105-title",
      "pick-queue-move-105-handover",
      "pick-queue-find-105",
      "pick-queue-print-105",
      "pick-queue-tags-105",
      "pick-queue-open-105",
      "pick-queue-row-menu-105-rule",
      "pick-queue-move-105-toConfirm",
    ]);
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
    await pickRowMenuItem(menu, "pick-queue-find-105");
    await waitFor(() => expect(screen.getByTestId("find-parcel-dialog")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/**
 * BACK'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 105's ⋯ → Back to To Confirm, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page. (Find
 * Parcel's dialog is not the pin: its scan field's `autoFocus` takes the focus before the dialog records where it came
 * from, so it returns the focus to the page however it was opened — reported apart.)
 */
export const BackGivesTheFocusBack: Story = {
  name: "Desktop — Back's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-row-105");
    await dialogGivesTheFocusBack(canvas.getByTestId("pick-queue-row-105"), "pick-queue-row-menu-105", "pick-queue-move-105-toConfirm");
  },
};
