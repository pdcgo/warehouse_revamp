import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { asAdminTeam, orderLabelScenario } from "../../../../.storybook/sessionScenario";
import {
  dialogGivesTheFocusBack,
  escapeFromItsField,
  openRowSheet,
  pickRowMenuItem,
  rightClickRow,
  rowMenuOrder,
} from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { confirmMove, moveConfirmDialog } from "./moveConfirmStory";
import { testsAt } from "../../../../.storybook/testViewport";

// THE WAREHOUSE'S ORDER LIST — A ROW'S ACTIONS (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
// At most ONE button at the row's right end — the step's MAIN action (the-rows-button-is-its-steps-main-action), a short
// label, the full name in its tooltip — then
// a ⋯ opening every action (owner, 2026-12-01: *"three dot in right is better than right click"*; a right-click on the
// row opens the same menu as a shortcut); on a phone the block keeps the button and its ⋯ opens the same menu as a bottom
// sheet. The row's own click opens the order's page (/warehouse-orders/:id/detail), so Ambil Pesanan — the one pick
// page with this order (the-pick-page-takes-any-number-of-orders) — closes the menu's plain items.
//
//   Gudang Pusat (11), tab Semua      the button          the menu
//   101 Perlu konfirmasi, a file      Cetak Resi          Pindah ke Dikemas · Cetak Resi
//   102 Perlu konfirmasi, no file     —                   Pindah ke Dikemas · Tidak Ada File Resi (greyed)
//   103 Dikemas, a label file         Ambil               Cetak Resi · … · Ambil Pesanan · ── · Kembalikan ke Perlu konfirmasi
//   104 Dikemas, no label file        Ambil               Tidak Ada File Resi (greyed) · … · ── · Kembalikan ke …
//   105 Selesai dikemas               Serahkan            Pindah ke Sudah diserahkan · Cari Paket · Cetak Resi · ── · Kembalikan ke …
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
    markerWithSearch("/warehouse-orders/pick", "at-pick-page"),
    marker("/warehouse-orders/:orderId", "at-pick-order"),
  ],
  "/warehouse-orders?step=all",
);

const DESKTOP = testsAt("desktop1440");
const NARROW_DESKTOP = { viewport: { value: "desktop1280" } };
const PHONE = { viewport: { value: "phone390" } };

const meta = {
  title: "Pages/Warehouse/Orders/List/RowActions",
  component: PickQueuePage,
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
    viewport: {
      options: {
        ...PHONE_VIEWPORTS,
        desktop1280: { name: "Desktop 1280", styles: { width: "1280px", height: "800px" }, type: "desktop" },
      },
    },
  },
  beforeEach: () => {
    asTeam(11n)();
    // 101 and 103 carry a label file on their rows; 102 and 104, at the same steps, none.
    orderLabelScenario.labelled = [101n, 103n, 105n, 106n];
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
 * THE BUTTON IS THE STEP'S MAIN ACTION (owner: *"perlu konfirmasi actnya cetak resi, dikemas actnya ambil, selesai dikemas
 * actnya serahkan, sudah diserahkan tidak ada selain ellipsisnya"*) — *Print Label* on 101, *Pick* on 103 and 104 (a label
 * file or not — picking needs none; its tooltip *Pick Order*), *Hand Over* on 105 (*Move to Handed over*); none on 102
 * (Perlu konfirmasi with no label file) nor 106 (handed over). Every row ends with its ⋯ (`pick-queue-actions-<id>`), after
 * the button; the last column stays unlabelled.
 */
export const TheButtonIsTheSteps: Story = {
  name: "Desktop — one button, the step's main action",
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

    await expect(canvas.getByTestId("pick-queue-step-101")).toHaveTextContent(/^Print Label$/);
    await expect(canvas.getByTestId("pick-queue-step-103")).toHaveTextContent(/^Pick$/);
    await expect(canvas.getByTestId("pick-queue-step-104")).toHaveTextContent(/^Pick$/);
    await expect(canvas.getByTestId("pick-queue-step-105")).toHaveTextContent(/^Hand Over$/);
    // The handover carries the courier's truck wherever it is offered (hand-over-is-a-line-of-ubah-status).
    await expect(canvas.getByTestId("pick-queue-step-105").querySelector("svg.lucide-truck")).not.toBeNull();
    await expect(canvas.getByTestId("pick-queue-step-101").querySelector("svg.lucide-printer")).not.toBeNull();
    await expect(canvas.getByTestId("pick-queue-step-103").querySelector("svg.lucide-clipboard-list")).not.toBeNull();
    await expect(canvas.queryByTestId("pick-queue-step-102")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-step-106")).toBeNull();
    // The button sits in the row's last cell.
    const last = [...canvas.getByTestId("pick-queue-row-105").querySelectorAll("td")].at(-1)!;
    await expect(last.contains(canvas.getByTestId("pick-queue-step-105"))).toBe(true);

    await userEvent.hover(canvas.getByTestId("pick-queue-step-103"));
    const tip = await screen.findByTestId("pick-queue-step-103-tip", {}, { timeout: 3000 });
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 5000 });
    await expect(tip).toHaveTextContent("Pick Order");
    await userEvent.unhover(canvas.getByTestId("pick-queue-step-103"));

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
 * BELOW 1440 ONLY THE ⋯ (owner: *"di layar bawah 1440 actionnya cuma ellipsis yang 1 per status itu tidak ada karena
 * memakan tempat"*, a-rows-button-shows-only-from-1440) — at 1280 no row has its step button; every row keeps its ⋯ in
 * its last cell, and the ⋯ still holds the step under its full name.
 */
export const Below1440OnlyTheDots: Story = {
  name: "Desktop below 1440 — only the ⋯",
  globals: NARROW_DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1280);
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-queue-step-"]')).toHaveLength(0);
    for (const id of ["101", "103", "105", "106"]) {
      const cells = [...canvas.getByTestId(`pick-queue-row-${id}`).querySelectorAll("td")];
      await expect(cells.at(-1)!.contains(canvas.getByTestId(`pick-queue-actions-${id}`))).toBe(true);
    }

    await userEvent.click(canvas.getByTestId("pick-queue-actions-105"));
    const menu = await screen.findByTestId("pick-queue-row-menu-105", {}, { timeout: 3000 });
    await waitFor(() => expect(within(menu).getByTestId("pick-queue-move-105-handover")).toBeVisible(), { timeout: 5000 });
  },
};

/**
 * A DIKEMAS ROW WITH NO LABEL FILE (104) keeps its *Pick* — picking needs no file; its menu keeps the greyed *No Receipt
 * File* — picking it does nothing — and Back to To Confirm. A Perlu konfirmasi row with none (102) has no button: its main
 * action is printing.
 */
export const NoLabelFileNoButton: Story = {
  name: "Desktop — no label file: no Print Label, the greyed item",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("pick-queue-step-102")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-step-104")).toHaveTextContent("Pick");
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
 * THE BUTTON ACTS AND NEVER OPENS THE ORDER — 103's *Pick* opens the one pick page with that order (the menu's Pick
 * Order), not the order's own page.
 */
export const ThePickButtonOpensThePickPage: Story = {
  name: "Desktop — Pick opens the pick page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("pick-queue-step-103"));
    await canvas.findByTestId("at-pick-page", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=103");
  },
};

/**
 * 105's *Hand Over* moves it once its confirm, naming the order, says yes (a-move-confirms-first-and-a-bulk-one-lists-its-orders);
 * the order stays closed.
 */
export const TheButtonMovesTheOrder: Story = {
  name: "Desktop — Hand Over moves it, the order stays closed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("pick-queue-step-105"));
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-message")).toHaveTextContent("TK-88120388");
    await confirmMove();
    await toastSays(/Moved to Handed over/);
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/** 101's *Print Label* opens the print page with that order — as the menu's Print Label does. */
export const ThePrintButtonOpensThePrintPage: Story = {
  name: "Desktop — Print Label opens the print page",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("pick-queue-step-101"));
    await canvas.findByTestId("at-print-page", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("at-pick-order")).toBeNull();
  },
};

/**
 * A MONITOR (the admin team reading Gudang Pusat) moves nothing: no *Pick* on 103, no *Hand Over* on 105 — but
 * *Print Label* stays on 101 (printing changes nothing); 105's menu holds Find Parcel and Print Label only.
 */
export const AMonitorKeepsOnlyWhatReads: Story = {
  name: "Monitor — only the print button, no move in the menu",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("pick-queue-step-103")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-step-105")).toBeNull();
    await expect(canvas.getByTestId("pick-queue-step-101")).toHaveTextContent("Print Label");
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
 * ON A PHONE the block has only its ⋯ (`pick-queue-actions-<id>`) — a phone is under 1440
 * (a-rows-button-shows-only-from-1440) — and the ⋯ opens the same menu as a bottom sheet: 101 — Move to Packing, Print
 * Label. Nothing runs past the screen's edge.
 */
export const PhoneBlockButtonAndSheet: Story = {
  name: "Phone — only the ⋯, its sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-block-101");
    await expect(window.innerWidth).toBe(390);
    const block = canvas.getByTestId("pick-queue-block-101");
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-queue-step-"]')).toHaveLength(0);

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
 * Parcel's dialog: the stories below, #246.)
 */
export const BackGivesTheFocusBack: Story = {
  name: "Desktop — Back's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-row-105");
    await dialogGivesTheFocusBack(canvas.getByTestId("pick-queue-row-105"), "pick-queue-row-menu-105", "pick-queue-move-105-toConfirm");
  },
};

/**
 * FIND PARCEL GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#246): 105's ⋯ → Find Parcel, its scan field holding the
 * focus while it is open, then Esc, three times over; the focus is back on the ⋯ each time, never on the page. (The
 * field's own `autoFocus` took the focus before the dialog recorded where it was opened from, so the dialog gave it back
 * to the field — gone by then — and it fell to `<body>`; the dialog now hands the field the focus, `initialFocusEl`.)
 */
export const FindParcelGivesTheFocusBack: Story = {
  name: "Desktop — Find Parcel gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-row-105");
    await dialogGivesTheFocusBack(canvas.getByTestId("pick-queue-row-105"), "pick-queue-row-menu-105", "pick-queue-find-105", {
      close: escapeFromItsField("find-parcel-scan"),
    });
  },
};

/** ON A PHONE THE SAME (#245, #246): 105's ⋯ → its sheet → Find Parcel, the scan field focused, Esc — the focus back on the ⋯. */
export const PhoneFindParcelGivesTheFocusBack: Story = {
  name: "Phone — Find Parcel gives the focus back to the block's ⋯",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-block-105");
    const block = canvas.getByTestId("pick-queue-block-105");
    await dialogGivesTheFocusBack(block, "pick-queue-row-menu-105", "pick-queue-find-105", {
      sheetDots: within(block).getByTestId("pick-queue-actions-105"),
      close: escapeFromItsField("find-parcel-scan"),
    });
  },
};
