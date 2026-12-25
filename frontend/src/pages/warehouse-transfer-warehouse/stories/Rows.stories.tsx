import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { asTeam } from "../../../../.storybook/pageStory";
import { userNamedForStory } from "../../../../.storybook/userStub";
import { transferCorrectedForStory } from "../../../../.storybook/warehouseTransferStub";
import { warehouseTransferClient } from "../../../api/clients";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import {
  buttonDialogGivesTheFocusBack,
  openRowMenu,
  pickRowMenuItem,
  rightClickOpensNothing,
  rightClickRow,
  rowMenuOrder,
} from "../../../components/chrome/rowMenuStory";
import { formatUnixDateTime } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { AtIncoming, WAREHOUSE_META, loaded, openedByRoot } from "./kit";

// TRANSFER WAREHOUSE — what a DESKTOP row shows and the acts it runs: ONE button, this side's next step, then a ⋯ opening
// the OTHER acts — never the button's own again, and no ⋯ when there is no other (the-dots-never-repeat-the-rows-button).
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Rows",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE DESKTOP KEEPS ITS TABLE — the phone's blocks are below `md` only.
export const ADesktopReadsATable: Story = {
  name: "A desktop reads a table",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(1440);
    await expect(canvas.getByTestId("transfers-table").tagName).toBe("TABLE");
    await expect(canvasElement.querySelector("[data-layout]")).toBeNull();
  },
};

export const Outgoing: Story = {
  name: "Outgoing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Two owners' goods leave this building…
    await expect(canvas.getByTestId("transfer-row-609")).toBeInTheDocument();
    // …and the one coming IN is not on the outgoing list.
    await expect(canvas.queryByTestId("transfer-row-608")).toBeNull();
    // The next act is on the row: pick a created one, ship a processed one.
    await expect(canvas.getByTestId("transfer-action-pick-601")).toHaveTextContent(/^Pick$/);
    await expect(canvas.getByTestId("transfer-action-ship-602")).toBeInTheDocument();
  },
};

// KIRIMAN TRANSFER — the incoming line (a-warehouses-incoming-transfers-are-their-own-line): 608 only.
export const Incoming: Story = {
  name: "Incoming",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    await waitFor(() => expect(canvas.queryByTestId("transfer-row-601")).toBeNull());
    await expect(canvas.getByTestId("transfer-row-608")).toBeInTheDocument();
    // A shipped box's step is signing for it (the same as Restok Masuk's); the ⋯ holds Accept, and not the button's own.
    await expect(canvas.getByTestId("transfer-action-arrive-608")).toHaveTextContent(/^Set Arrived$/);
    await expect(canvas.queryByTestId("transfer-action-accept-608")).toBeNull();
    const { menu } = await rightClickRow(canvas.getByTestId("transfer-row-608"), "transfer-row-menu-608");
    await expect(within(menu).getByTestId("transfer-row-menu-608-title")).toHaveTextContent("Transfer #608");
    await expect(rowMenuOrder(menu)).toEqual([
      "transfer-row-menu-608-title",
      "transfer-action-accept-608",
    ]);
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
  },
};

// Accepting is counting, line by line — a page, not a dialog.
export const AcceptOpensTheCount: Story = {
  name: "Accept opens the count",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    // Accept is in the row's menu, behind its ⋯.
    const { menu } = await openRowMenu(await canvas.findByTestId("transfer-row-608"), "transfer-row-menu-608");
    await pickRowMenuItem(menu, "transfer-action-accept-608");
    await canvas.findByTestId("at-transfer-accept");
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
  },
};

// A ROW ON MASUK OPENS ITS TRANSFER TOO (the-routes-are-back-under-inventories) — at /inventories/transfer/:id, the same
// path as a Keluar row's: the menu's one Transfer Stok line is lit on both.
export const AnIncomingRowOpensItsTransfer: Story = {
  name: "An incoming row opens its transfer",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    await userEvent.click(canvas.getByTestId("transfer-row-608"));
    await canvas.findByTestId("at-transfer-detail");
  },
};

// PICK FROM THE ROW — the button opens the transfer's pick list, for it alone; the row is not opened by it.
export const PickFromTheRow: Story = {
  name: "Pick from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-action-pick-601"));
    const page = await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
    await expect(within(page).getByTestId("pick-order-row-601")).toBeInTheDocument();
    await expect(page.querySelectorAll("[data-testid^='pick-order-row-']")).toHaveLength(1);
  },
};

// The crew counts boxes; another team's values are not its business.
export const NoValues: Story = {
  name: "No values",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

// A RECEIVED COUNT CORRECTED DOWN COUNTS ON THE ROW'S MISSING (backlog #480; warehouse_transfer.md given 39, *missing
// items shown on its row*; a-wrong-stock-in-is-a-received-count-correction: the transfer's *Kurang* word, marked
// (koreksi)). Gudang Cabang, B of 605, corrected its Teh 10 → 8: the row on its Masuk tab reads the door's 1 missing Beras
// AND the 2 taken out — *3 missing*; the broken stays 1. The list serves the units for every reader, no money.
export const ACorrectedCountCountsOnTheRowsMissing: Story = {
  name: "Incoming — a received count corrected down counts on the row's missing",
  render: () => <AtIncoming />,
  beforeEach: () => {
    transferCorrectedForStory(605n, [{ itemId: 6052n, to: 8n, rackId: 44n }], "Dihitung ulang — isi kotak 8, terketik 10");
    asTeam(14n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-605");

    await waitFor(() => expect(canvas.getByTestId("transfer-missing-605")).toHaveTextContent("3 missing"));
    await expect(canvas.getByTestId("transfer-broken-605")).toHaveTextContent("1 broken");
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

// THE ROW SAYS WHO OPENED IT, UNDER WHEN (the-inbound-row-says-who-and-when) — the owning team is its name over its code
// (a-lists-team-is-its-name-over-its-code), the person small under the date they opened it. Two lines each, never three.
export const TheRowSaysWhoOpenedIt: Story = {
  name: "The row says who opened it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const owner = canvas.getByTestId("transfer-owner-601");
    await waitFor(() => expect(owner).toHaveTextContent("Toko Melati"));
    const name = within(owner).getByText("Toko Melati");
    const code = within(owner).getByTestId("transfer-owner-code-601");
    await expect(code.getBoundingClientRect().top).toBeGreaterThanOrEqual(name.getBoundingClientRect().bottom - 1);
    await expect(owner.querySelector("button, svg")).toBeNull();
    await expect(within(owner).queryByTestId("transfer-created-by-601")).toBeNull();

    const cell = canvas.getByTestId("transfer-when-601").closest("td")!;
    const created = within(cell).getByTestId("transfer-created-by-601");
    await waitFor(() => expect(created).toHaveTextContent(/^by Ani Rahayu$/));
    await expect(within(cell).queryByTestId("root-team-badge")).toBeNull();
    const when = canvas.getByTestId("transfer-when-601").firstElementChild!;
    await expect(created.getBoundingClientRect().top).toBeGreaterThanOrEqual(when.getBoundingClientRect().bottom - 1);
    await expect(Math.abs(created.getBoundingClientRect().left - when.getBoundingClientRect().left)).toBeLessThan(2);
    // Two lines, not three: when, and the person.
    const lineHeight = parseFloat(getComputedStyle(created).lineHeight) || 16;
    await expect(cell.getBoundingClientRect().height).toBeLessThan(lineHeight * 2 + 40);
    // The other team's transfer leaving this building names its own opener too.
    await waitFor(() => expect(canvas.getByTestId("transfer-created-by-609")).toHaveTextContent(/^by /));
  },
};

// A TRANSFER OPENED PAST THE 6-MONTH LINE drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and its cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027. The
// fixtures are dated when their module loads, on the real clock, so the story sets the two it reads itself, as the list
// answers them: 601 was opened on 14 Jun 2026 at 09:10 WIB, past the line; 602 on 30 Dec at 10:00, inside it.
const OPENED_IN_JUNE = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const OPENED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** June's transfer reads `14 Jun 2026`, its full moment on hover; last week's reads `30 Dec 10:00`, nothing on hover. */
export const AnOldTransferGivesItsClockOnHover: Story = {
  name: "A transfer past 6 months — its year, the clock on hover",
  beforeEach: () => {
    const realClock = moveTheClock("2027-01-02T03:00:00Z");
    const real = warehouseTransferClient.warehouseTransferList;
    const spy = spyOn(warehouseTransferClient, "warehouseTransferList").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      for (const it of res.items) {
        if (it.d.case !== "warehouseTransfer") continue;
        const transfers = it.d.value.mapData;
        if (transfers["601"]) transfers["601"].createdAtUnix = OPENED_IN_JUNE;
        if (transfers["602"]) transfers["602"].createdAtUnix = OPENED_LAST_WEEK;
      }

      return res;
    });

    return () => {
      spy.mockRestore();
      realClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const old = canvas.getByTestId("transfer-when-601");
    await expect(old.firstElementChild).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(OPENED_IN_JUNE));
    await expect(formatUnixDateTime(OPENED_IN_JUNE)).toMatch(/09:10/);

    const recent = canvas.getByTestId("transfer-when-602");
    await expect(recent.firstElementChild).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

// OPENED BY ROOT FROM OUTSIDE (an-override-shows-a-platform-badge): Fajar with the "by Root team" badge after his name,
// on his line, whole — even when his name is long. No other row carries one.
export const OpenedByRootFromOutside: Story = {
  name: "Opened by Root from outside",
  beforeEach: () => {
    openedByRoot();
    userNamedForStory(66n, "Fajar Nugroho Wicaksono Adiputra Prasetyo");
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const created = await canvas.findByTestId("transfer-created-by-601");

    await waitFor(() => expect(created).toHaveTextContent("by Fajar Nugroho Wicaksono Adiputra Prasetyo"));
    const badge = within(created).getByTestId("root-team-badge");
    await expect(badge).toHaveTextContent("by Root team");
    await expect(badge).toBeVisible();
    await expect(badge.getBoundingClientRect().top).toBeGreaterThanOrEqual(created.getBoundingClientRect().top - 1);
    await expect(badge.getBoundingClientRect().bottom).toBeLessThanOrEqual(created.getBoundingClientRect().bottom + 4);
    await expect(within(canvas.getByTestId("transfers-table")).getAllByTestId("root-team-badge")).toHaveLength(1);
  },
};

// AN OUTGOING ROW'S ONE ACT IS ITS BUTTON — no ⋯ after it: the menu would hold the same act alone. The button ends the
// row, filled, and neither it nor a right-click opens the transfer.
export const OneActNoDots: Story = {
  name: "Outgoing — one act, its button, no ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("transfer-row-601");
    const button = canvas.getByTestId("transfer-action-pick-601");
    await expect([...row.querySelectorAll("td")].at(-1)!.contains(button)).toBe(true);
    await expect(canvasElement.querySelectorAll("[data-testid^='transfer-actions-']")).toHaveLength(0);
    await rightClickOpensNothing(row, "transfer-row-menu-601");
    await userEvent.click(canvas.getByTestId("transfer-action-ship-602"));
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await new Promise((r) => setTimeout(r, 200));
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
  },
};

// A MONITOR (the admin team reading this warehouse) has no act: no button, and the row's right-click is the browser's own.
export const AMonitorHasNoActs: Story = {
  name: "Monitor — no button, no menu",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvasElement.querySelectorAll("[data-testid^='transfer-action-']")).toHaveLength(0);
    await expect(canvasElement.querySelectorAll("[data-testid^='transfer-actions-']")).toHaveLength(0);
    // Nothing to tick and nothing to scan either.
    await expect(canvas.queryByTestId("transfer-bulk-bar")).toBeNull();
    await expect(canvas.queryByTestId("transfer-pick-all")).toBeNull();
    await expect(canvas.queryByTestId("transfer-direction-scan")).toBeNull();
    await expect(canvas.getByTestId("transfer-row-601")).not.toHaveAttribute("tabindex");
  },
};

/**
 * A DIALOG GIVES THE FOCUS BACK TO WHAT OPENED IT — every time (#240, #246): outgoing 602's Ship button, three times
 * over; the focus is back on the button each time, never on the page.
 */
export const ShipGivesTheFocusBack: Story = {
  name: "Outgoing — Ship's dialog gives the focus back to its button",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("transfer-action-ship-602"));
  },
};

/** …and incoming 608's Set Arrived button. */
export const ArriveGivesTheFocusBack: Story = {
  name: "Incoming — Set Arrived's dialog gives the focus back to its button",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("transfer-action-arrive-608"));
  },
};

// ── The products and their racks (TransferProducts) ──────────────────────────────────────────────────────────────

/** THE PRODUCT CELL OPENS THE PRODUCTS — one product too: each with the racks to take it from, code over name, its units. */
export const TheProductsAndTheirRacks: Story = {
  name: "The product cell opens the products, with their racks",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-products-open-601"));
    const dialog = within(await screen.findByTestId("transfer-products-601-dialog"));
    await waitFor(() => expect(dialog.getByTestId("transfer-products-601-6011-racks")).toHaveTextContent("A-01-1"));
    const racks = within(dialog.getByTestId("transfer-products-601-6011-racks"));
    await expect(racks.getAllByTestId("transfer-products-601-6011-rack-count").map((el) => el.textContent)).toEqual(["4", "6"]);
    await expect(racks.getAllByTestId("transfer-products-601-6011-rack-name")[0]).toHaveTextContent(/\S/);
    // No values, and the row under it is not opened.
    await expect(dialog.queryByText(/Rp\s/)).toBeNull();
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
  },
};

/** The receiver cannot name the sender's racks: until it has counted the box, its list names none. */
export const TheReceiverReadsNoSendersRacks: Story = {
  name: "Incoming — the products name no racks before the count",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    await userEvent.click(canvas.getByTestId("transfer-products-open-608"));
    const dialog = await screen.findByTestId("transfer-products-608-dialog");
    await waitFor(() => expect(within(dialog).getByTestId("transfer-products-608-intro")).toBeVisible());
    await expect(dialog.querySelectorAll("[data-testid$='-racks']")).toHaveLength(0);
  },
};

/** SHIP ASKS ONLY WHAT THE LABEL SAYS — the courier, the number, its photo; the products are the row's own dialog. */
export const ShipAsksForTheLabel: Story = {
  name: "Ship asks for the label only",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-action-ship-602"));
    await expect(await screen.findByTestId("transfer-ship-tracking")).toHaveAttribute("placeholder", "Example: JNE0123456789");
    await expect(screen.getByTestId("transfer-ship-label")).toBeInTheDocument();
    await expect(screen.queryByTestId("transfer-ship-products")).toBeNull();
  },
};
