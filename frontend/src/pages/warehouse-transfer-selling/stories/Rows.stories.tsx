import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { FORMER_USER_ID } from "../../../../.storybook/fixtures";
import { transferRaisedByForStory } from "../../../../.storybook/warehouseTransferStub";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_META, loaded, openedByRoot } from "./kit";

// TRANSFER SELLING — what a DESKTOP row shows, what it opens, and its menu (#208: its ⋯ only; no button). The page's stories are grouped by the part of
// the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/List/Rows",
  ...SELLING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE DESKTOP KEEPS ITS TABLE — the phone's blocks are below `md` only; the labelled New Transfer, no phone title.
export const ADesktopReadsATable: Story = {
  name: "A desktop reads a table",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(1440);
    await expect(canvas.getByTestId("transfers-table").tagName).toBe("TABLE");
    await expect(canvasElement.querySelector("[data-layout]")).toBeNull();
    await expect(canvas.getByTestId("open-create-transfer")).toHaveTextContent("New Transfer");
  },
};

// A FORMER USER (erase-keeps-the-row): a transfer raised by somebody since erased still names them — "Former user #69",
// never the synthetic username `erased69`.
export const RaisedByAFormerUser: Story = {
  name: "Raised by a former user",
  beforeEach: () => transferRaisedByForStory(601n, FORMER_USER_ID),
  play: async ({ canvasElement }) => {
    const row = (await loaded(canvasElement)).getByTestId("transfer-row-601");

    await waitFor(() => expect(row).toHaveTextContent("Former user #69"));
    await expect(row).not.toHaveTextContent("erased69");
  },
};

// The team's own transfers, newest first, and only its own — another team's leaving the same warehouse is not here.
export const OnlyTheTeamsOwn: Story = {
  name: "Only the team's own",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("transfer-row-608")).toBeInTheDocument();
    await expect(canvas.queryByTestId("transfer-row-609")).toBeNull();
    // The route by NAME, once the lookup lands.
    await waitFor(() =>
      expect(canvas.getByTestId("transfer-route-601")).toHaveTextContent(/Gudang Pusat.*Gudang Cabang/),
    );
  },
};

// Broken and missing units are the team's loss, so the row says so without opening it — a badge each under the status,
// as the restock list's.
export const ProblemsAreOnTheRow: Story = {
  name: "Problems are on the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("transfer-missing-605")).toHaveTextContent("1 missing");
    await expect(canvas.getByTestId("transfer-broken-605")).toHaveTextContent("1 broken");
    await expect(canvas.queryByTestId("transfer-missing-601")).toBeNull();
    await expect(canvas.queryByTestId("transfer-broken-601")).toBeNull();
  },
};

// ASAL → TUJUAN — one warehouse icon on its tile, then the two names as text; the shipping its own column, a dash
// while none is typed.
export const TheRouteAndTheShipping: Story = {
  name: "The route and the shipping",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("transfer-from-603")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("transfer-to-603")).toHaveTextContent("Gudang Cabang");
    await expect(canvas.getByTestId("transfer-cost-603")).toHaveTextContent(/^Rp\s?18\.000$/);
    await expect(canvas.getByTestId("transfer-cost-601")).toHaveTextContent("—");
  },
};

// A row's ⋯ menu offers what its status allows: a shipped transfer can be given up, never cancelled.
export const ShippedRowOffersMarkLost: Story = {
  name: "A shipped row offers Mark Lost",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(canvas.getByTestId("transfer-actions-603"), "transfer-menu-603");
    await expect(rowMenuOrder(menu)).toEqual(["transfer-menu-603-title", "transfer-action-edit-cost-603", "transfer-action-mark-lost-603"]);
    await expect(within(menu).queryByTestId("transfer-action-cancel-603")).toBeNull();
  },
};

// a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click (backlog #208, owner's 🔄 *"three dot in right is
// better than right click"*): the next step of a transfer is the warehouses', so no row has a button — the Aksi column
// holds the row's ⋯ (`transfer-actions-<id>`), opening the menu under it — its first line naming the transfer, Batalkan
// Transfer last in red after a rule; neither it nor an item opens the transfer, and the item's dialog stands beside the
// row. A right-click on the row opens nothing of ours (owner "B").
export const NoButtonTheDotsOpenTheMenu: Story = {
  name: "No button: the ⋯ opens the menu, a right-click nothing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = canvas.getByTestId("transfers-table");

    await expect(within(table).getByRole("columnheader", { name: /actions/i })).toBeVisible();
    await rightClickOpensNothing(canvas.getByTestId("transfer-row-601"), "transfer-menu-601");
    const menu = await openRowSheet(canvas.getByTestId("transfer-actions-601"), "transfer-menu-601");
    await expect(within(menu).getByTestId("transfer-menu-601-title")).toHaveTextContent("Transfer #601");
    await expect(rowMenuOrder(menu)).toEqual([
      "transfer-menu-601-title",
      "transfer-action-edit-cost-601",
      "transfer-menu-601-rule",
      "transfer-action-cancel-601",
    ]);
    const color = (testId: string) => getComputedStyle(within(menu).getByTestId(testId)).color;
    await expect(color("transfer-action-cancel-601")).not.toBe(color("transfer-action-edit-cost-601"));
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();

    // Its dialog opens beside the row: closing it leaves the list where it was.
    await pickRowMenuItem(menu, "transfer-action-cancel-601");
    const confirm = await screen.findByTestId("confirm-action");
    await escapeFrom(confirm);
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
  },
};

export const OpensTheDetail: Story = {
  name: "A row opens the transfer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-row-601"));
    await canvas.findByTestId("at-transfer-detail");
  },
};

export const OpensTheCreateForm: Story = {
  name: "New Transfer opens the form",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-transfer"));
    await canvas.findByTestId("at-transfer-new");
  },
};

// OPENED BY ROOT FROM OUTSIDE (an-override-shows-a-platform-badge): the row names Fajar under its number with the "by
// Root team" badge. No other row carries one.
export const OpenedByRootFromOutside: Story = {
  name: "Opened by Root from outside",
  beforeEach: openedByRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const created = await canvas.findByTestId("transfer-created-by-601");

    await waitFor(() => expect(created).toHaveTextContent("by Fajar Nugroho"));
    await expect(within(created).getByTestId("root-team-badge")).toHaveTextContent("by Root team");
    await expect(within(canvas.getByTestId("transfers-table")).getAllByTestId("root-team-badge")).toHaveLength(1);
    await expect(within(canvas.getByTestId("transfer-row-602")).queryByTestId("root-team-badge")).toBeNull();
  },
};

/**
 * EDIT COST'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 601's ⋯ → Edit Cost, then Esc, three times
 * over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const EditCostGivesTheFocusBack: Story = {
  name: "Desktop — Edit Cost's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("transfer-row-601"), "transfer-menu-601", "transfer-action-edit-cost-601");
  },
};
