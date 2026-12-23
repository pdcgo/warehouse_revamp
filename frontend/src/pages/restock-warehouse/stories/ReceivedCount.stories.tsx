import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConnectError, Code } from "@connectrpc/connect";
import { expect, mocked, screen, spyOn, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { holdRpc } from "../../../../.storybook/holdRpc";
import { marker, routedPage } from "../../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { restockClient } from "../../../api/clients";
import { layerHears } from "../../../components/chrome/layerStory";
import { dialogGivesTheFocusBack, openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { storedRestockForStory } from "../../../features/restock/storyRestock";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, holdCard, loaded } from "./kit";

// RESTOCK WAREHOUSE — AN ACCEPTED ROW. No button: its work at the door is done (an-accepted-row-has-no-print-button). Its ⋯
// holds Cetak, and Koreksi Jumlah Terima for whoever may correct it (the-list-corrects-a-received-count-from-its-menu) —
// the form itself is *Features/ReceivedCount*'s; here is how it opens from a row, which has not read the restock yet.
//
// Every date (`?range=all`), so 503 and 507 — both accepted — are on the page.

const AllDates = routedPage(
  [
    { path: "/inventories/restock", element: <RestockWarehousePage /> },
    marker("/inventories/restock/labels", "at-restock-labels"),
    marker("/inventories/restock/:requestId", "at-restock-detail"),
  ],
  "/inventories/restock?range=all",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Received Count",
  ...WAREHOUSE_META,
  component: AllDates,
  beforeEach: () => {
    WAREHOUSE_META.beforeEach();
    asRole(Role.WAREHOUSE_OWNER)();
    // The toaster is module-level: a story reading its own toasts clears the last story's first.
    toaster.remove();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const stepsOf = (row: HTMLElement) =>
  [...row.querySelectorAll<HTMLElement>("[data-testid^='restock-action-']")].map((el) => el.dataset.testid);

async function openFromTheRow(canvas: ReturnType<typeof within>) {
  const { menu } = await openRowMenu(canvas.getByTestId("restock-row-503"), "restock-row-menu-503");
  await pickRowMenuItem(menu, "restock-action-correct-count-503");
  return within(await screen.findByTestId("rc-dialog", {}, { timeout: 3000 }));
}

// NO BUTTON, BOTH ACTS IN THE ⋯ — Print opens the labels from there as the button did.
export const AnAcceptedRowHasNoButton: Story = {
  name: "An accepted row — no button, Print and the correction in the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    for (const id of ["503", "507"]) await expect(stepsOf(canvas.getByTestId(`restock-row-${id}`))).toEqual([]);
    // Tiba keeps Accept, and nothing to correct before it is counted.
    await expect(stepsOf(canvas.getByTestId("restock-row-502"))).toEqual(["restock-action-accept-502"]);

    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-503"), "restock-row-menu-503");
    await expect(rowMenuOrder(menu)).toEqual([
      "restock-row-menu-503-title",
      "restock-action-tags-503",
      "restock-action-notes-503",
      "restock-action-labels-503",
      "restock-action-correct-count-503",
    ]);
    await expect(within(menu).getByTestId("restock-action-correct-count-503")).toHaveTextContent("Correct Received Count");
    await pickRowMenuItem(menu, "restock-action-labels-503");
    await expect(await canvas.findByTestId("at-restock-labels")).toBeInTheDocument();
  },
};

export const StaffPrintOnly: Story = {
  name: "Staff — Print, no correction",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-503"), "restock-row-menu-503");
    await expect(rowMenuOrder(menu)).toEqual([
      "restock-row-menu-503-title",
      "restock-action-tags-503",
      "restock-action-notes-503",
      "restock-action-labels-503",
    ]);
  },
};

export const AMonitorPrintsOnly: Story = {
  name: "A monitor — Print, no correction",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(stepsOf(canvas.getByTestId("restock-row-503"))).toEqual([]);
    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-503"), "restock-row-menu-503");
    await expect(rowMenuOrder(menu)).toEqual(["restock-row-menu-503-title", "restock-action-notes-503", "restock-action-labels-503"]);
  },
};

// THE FORM OPENS AT ONCE, ITS LINES WHEN THEY ARE READ — the row has not read the batches and the racks, so the restock's
// card is there first over a skeleton, no figure made up, Save off; then the lines, the first count ready to type over.
export const TheLinesFollowTheForm: Story = {
  name: "The form opens at once, its lines once they are read",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const held = holdRpc(restockClient, "restockRequestDetail");
    try {
      const form = await openFromTheRow(canvas);
      await expect(await form.findByTestId("rc-lines-loading")).toBeInTheDocument();
      await expect(form.getByTestId("rc-identity")).toHaveTextContent("SCP5544332211");
      await expect(form.getByTestId("rc-summary-units-value")).toHaveTextContent("—");
      await expect(form.queryByTestId("rc-reason")).toBeNull();
      await expect(screen.getByTestId("rc-save")).toBeDisabled();
      await layerHears(screen.getByTestId("rc-dialog"));
      held.restore();

      const count = await form.findByTestId("rc-line-5031-real");
      await waitFor(() => expect(count).toHaveFocus());
      await expect(form.queryByTestId("rc-lines-loading")).toBeNull();
      await expect(form.getByTestId("rc-summary-units-value")).toHaveTextContent("29");
      await expect(form.getByTestId("rc-line-5032-holds")).toHaveTextContent("17 left");
      await expect(form.getByTestId("rc-reason")).toHaveValue("");
    } finally {
      held.restore();
    }
  },
};

// CORRECTED WITHOUT LEAVING THE LIST — Teh 20 → 18, its rack already picked, a reason, the confirm. The row's *N missing*
// then counts the 2 the correction took out beside the door's 1 on Beras (restock.md given 86, *missing items shown on
// its row*; a-wrong-stock-in-is-a-received-count-correction — backlog #479: the list row now carries the units).
export const CorrectedFromTheList: Story = {
  name: "Corrected from the list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-missing-503")).toHaveTextContent("1 missing");
    const form = await openFromTheRow(canvas);
    const count = await form.findByTestId("rc-line-5032-real");
    await layerHears(count);

    await typeNumber(count, "18");
    await fillIn(form.getByTestId("rc-reason"), "Isi kotak 18");
    await waitFor(() => expect(screen.getByTestId("rc-save")).toBeEnabled());
    await userEvent.click(screen.getByTestId("rc-save"));
    const confirm = within(await screen.findByRole("alertdialog"));
    await userEvent.click(confirm.getByTestId("confirm-action"));

    await toastSays("Received count corrected");
    await waitFor(() => expect(screen.queryByTestId("rc-dialog")).toBeNull());
    const stored = await storedRestockForStory(503n);
    await expect(stored.items?.find((i) => i.id === 5032n)?.receivedCount).toBe(18n);
    // Still on the list, and the page takes clicks again.
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await expect(canvas.getByTestId("restock-row-503")).toBeVisible();
    await waitFor(() => expect(getComputedStyle(document.body).pointerEvents).not.toBe("none"));
    // The list re-read: Beras's 1 at the door + Teh's 2 by the correction.
    await waitFor(() => expect(canvas.getByTestId("restock-missing-503")).toHaveTextContent("3 missing"));
  },
};

// REFUSED — the server's words where the lines would be, and nothing to save.
export const TheRestockCannotBeRead: Story = {
  name: "The restock cannot be read — said in the form",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    spyOn(restockClient, "restockRequestDetail").mockRejectedValue(new ConnectError("restock request not found", Code.NotFound));
    try {
      const form = await openFromTheRow(canvas);
      await expect(await form.findByTestId("rc-lines-error", {}, { timeout: 8000 })).toHaveTextContent("restock request not found");
      await expect(form.queryByTestId("rc-reason")).toBeNull();
      await expect(screen.getByTestId("rc-save")).toBeDisabled();
    } finally {
      mocked(restockClient.restockRequestDetail).mockRestore();
    }
  },
};

export const TheFormGivesTheFocusBack: Story = {
  name: "Desktop — the form gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("restock-row-503"), "restock-row-menu-503", "restock-action-correct-count-503");
  },
};

// A PHONE'S CARD HOLDS NO ACT (the-phones-restock-card-is-held-to-select) — a hold opens the restock, whose page has the
// correction (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open).
export const OnAPhone: Story = {
  name: "Phone — on the restock's page, not the card",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(stepsOf(canvas.getByTestId("restock-row-503"))).toEqual([]);
    await expect(canvas.queryByTestId("restock-actions-503")).toBeNull();

    await holdCard(canvas.getByTestId("restock-row-503"));
    await expect(await canvas.findByTestId("at-restock-detail")).toBeInTheDocument();
  },
};
