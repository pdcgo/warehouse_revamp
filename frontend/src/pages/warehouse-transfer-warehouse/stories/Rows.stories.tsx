import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import { userNamedForStory } from "../../../../.storybook/userStub";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowMenu, pickRowMenuItem, rightClickRow, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { AtIncoming, WAREHOUSE_META, loaded, openedByRoot } from "./kit";

// TRANSFER WAREHOUSE — what a DESKTOP row shows and the acts it runs: ONE button, this side's next step, then a ⋯ opening
// every act (a right-click opens the same menu), the button's own as `<its id>-menu` (a-rows-crucial-actions-sit-at-its-
// right-the-rest-open-on-right-click, backlog #208). The page's stories are grouped by the part of the
// screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Inventory/WarehouseTransfer/TransferWarehouse/Rows",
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
    // The next act is on the row: process a created one, ship a processed one.
    await expect(canvas.getByTestId("transfer-action-process-601")).toBeInTheDocument();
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
    // A shipped box's step is signing for it (the same as Restok Masuk's); Accept is one right-click away.
    await expect(canvas.getByTestId("transfer-action-arrive-608")).toHaveTextContent(/^Set Arrived$/);
    await expect(canvas.queryByTestId("transfer-action-accept-608")).toBeNull();
    const { menu } = await rightClickRow(canvas.getByTestId("transfer-row-608"), "transfer-row-menu-608");
    await expect(within(menu).getByTestId("transfer-row-menu-608-title")).toHaveTextContent("Transfer #608");
    await expect(rowMenuOrder(menu)).toEqual([
      "transfer-row-menu-608-title",
      "transfer-action-arrive-608-menu",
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

// A ROW OPENS ITS TRANSFER UNDER ITS SIDE'S PATH (a-route-follows-its-menu-group) — one coming here under /inbound, so the
// menu keeps Transfer Masuk lit on its page; one leaving under /outbound.
export const ARowOpensUnderItsSidesPath: Story = {
  name: "A row opens under its side's path",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    await userEvent.click(canvas.getByTestId("transfer-row-608"));
    await canvas.findByTestId("at-transfer-detail-inbound");
  },
};

// PROCESS FROM THE ROW — the act runs: it confirms, the transfer moves to process, and the row now offers Ship. The row
// is not opened by it.
export const ProcessFromTheRow: Story = {
  name: "Process from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-action-process-601"));
    await userEvent.click(await screen.findByTestId("confirm-action"));
    await waitFor(() => expect(transferWire(601n).status).toBe(WarehouseTransferStatus.PROCESS));
    await canvas.findByTestId("transfer-action-ship-601", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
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

// THE ROW SAYS WHO OPENED IT (the-transfer-lists-read-as-blocks-on-a-phone, as the restock inbound row does —
// the-inbound-row-says-who-and-when): the owning team, then the person small under its name. One context, two lines —
// never three.
export const TheRowSaysWhoOpenedIt: Story = {
  name: "The row says who opened it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cell = canvas.getByTestId("transfer-owner-601");
    const created = await within(cell).findByTestId("transfer-created-by-601");

    await waitFor(() => expect(cell).toHaveTextContent("Toko Melati"));
    await waitFor(() => expect(created).toHaveTextContent(/^by Ani Rahayu$/));
    await expect(within(cell).queryByTestId("root-team-badge")).toBeNull();
    // Under the team's name, not beside it.
    const name = within(cell).getByText("Toko Melati");
    await expect(created.getBoundingClientRect().top).toBeGreaterThanOrEqual(name.getBoundingClientRect().bottom - 1);
    const textLeft = created.getBoundingClientRect().left + parseFloat(getComputedStyle(created).paddingLeft);
    await expect(Math.abs(textLeft - name.getBoundingClientRect().left)).toBeLessThan(2);
    // Two lines, not three: the team's line and the person's.
    const lineHeight = parseFloat(getComputedStyle(created).lineHeight) || 16;
    await expect(cell.getBoundingClientRect().height).toBeLessThan(lineHeight * 2 + 40);
    // The other team's transfer leaving this building names its own opener too.
    await waitFor(() => expect(canvas.getByTestId("transfer-created-by-609")).toHaveTextContent(/^by /));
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

// AN OUTGOING ROW'S MENU holds its step by its full name — 601's Process; the row ends with its ⋯ after the button. A
// right-click never opens the transfer.
export const OutgoingRightClick: Story = {
  name: "Outgoing — the right-click menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cells = [...canvas.getByTestId("transfer-row-601").querySelectorAll("td")];
    await expect(cells.at(-1)!.contains(canvas.getByTestId("transfer-actions-601"))).toBe(true);
    const { menu } = await rightClickRow(canvas.getByTestId("transfer-row-601"), "transfer-row-menu-601");
    await expect(rowMenuOrder(menu)).toEqual(["transfer-row-menu-601-title", "transfer-action-process-601-menu"]);
    await pickRowMenuItem(menu, "transfer-action-process-601-menu");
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
    await expect(canvas.getByTestId("transfer-row-601")).not.toHaveAttribute("tabindex");
  },
};

/**
 * PROCESS'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): outgoing 601's ⋯ → Process, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const ProcessGivesTheFocusBack: Story = {
  name: "Outgoing — Process's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("transfer-row-601"), "transfer-row-menu-601", "transfer-action-process-601-menu");
  },
};
