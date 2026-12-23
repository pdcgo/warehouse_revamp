import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { AtIncoming, WAREHOUSE_META, loaded } from "./kit";

// MASUK'S BOXES AND CETAK (an-incoming-transfer-prints-its-labels), as Gudang Cabang (14): 603 on its way, 604 at the door,
// 605 counted in. Only what has arrived has labels. The labels themselves are *Pages/Warehouse/Inventories/Transfers/Labels*.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Print",
  ...WAREHOUSE_META,
  component: AtIncoming,
  beforeEach: () => {
    WAREHOUSE_META.beforeEach();
    asTeam(14n)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const boxOf = (canvas: ReturnType<typeof within>, testId: string) =>
  within(canvas.getByTestId(testId)).getByRole("checkbox", { hidden: true });

/** Cetak Label, with these transfers on it. */
async function printsThese(canvas: ReturnType<typeof within>, ids: string[]) {
  await canvas.findByTestId("labels-sheet", {}, { timeout: 5000 });
  for (const id of ids) await expect(canvas.getByTestId(`labels-transfer-${id}`)).toBeInTheDocument();
  await expect(canvas.getByTestId("labels-transfers-rows").querySelectorAll("[data-testid$='-jump']")).toHaveLength(ids.length);
}

/** Ticked, the card opens one print for them all; one still on its way has its box off. */
export const PrintSeveral: Story = {
  name: "Two ticked, one print",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-604");

    await expect(canvas.getByTestId("transfer-bulk-title")).toHaveTextContent("Select transfers to print at once");
    await expect(boxOf(canvas, "transfer-pick-603")).toBeDisabled();
    await userEvent.click(canvas.getByTestId("transfer-pick-604"));
    await userEvent.click(canvas.getByTestId("transfer-pick-605"));
    await expect(canvas.getByTestId("transfer-bulk-count")).toHaveTextContent("2");
    await userEvent.click(canvas.getByTestId("transfer-bulk-print"));
    await printsThese(canvas, ["604", "605"]);
  },
};

/** Cetak is in the ⋯ from the door on: after Accept's button, and alone once the transfer is counted in. */
export const FromTheDots: Story = {
  name: "Print, from the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-604");

    await expect(canvas.getByTestId("transfer-action-accept-604")).toBeInTheDocument();
    const { menu } = await openRowMenu(canvas.getByTestId("transfer-row-604"), "transfer-row-menu-604");
    await expect(rowMenuOrder(menu)).toEqual(["transfer-row-menu-604-title", "transfer-action-print-604"]);
    await pickRowMenuItem(menu, "transfer-action-print-604");
    await printsThese(canvas, ["604"]);
  },
};

/** A print changes nothing, so a monitor has it — and Accept it does not. */
export const AMonitorPrints: Story = {
  name: "Monitor — prints only",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-604");

    await expect(canvas.queryByTestId("transfer-action-accept-604")).toBeNull();
    const { menu } = await openRowMenu(canvas.getByTestId("transfer-row-604"), "transfer-row-menu-604");
    await expect(rowMenuOrder(menu)).toEqual(["transfer-row-menu-604-title", "transfer-action-print-604"]);
    await expect(canvas.getByTestId("transfer-pick-605")).toBeInTheDocument();
  },
};

/** On a phone a card is tapped, as on Keluar. */
export const OnAPhone: Story = {
  name: "Tapped, on a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-604");

    await userEvent.click(canvas.getByTestId("transfer-row-603"));
    await toastSays("Only transfers that have Arrived or been Accepted can be selected to print.");
    await userEvent.click(canvas.getByTestId("transfer-row-604"));
    await waitFor(() => expect(canvas.getByTestId("transfer-row-604")).toHaveAttribute("data-picked"));
    await userEvent.click(canvas.getByTestId("transfer-bulk-print"));
    await canvas.findByTestId("labels-sheet", {}, { timeout: 5000 });
  },
};
