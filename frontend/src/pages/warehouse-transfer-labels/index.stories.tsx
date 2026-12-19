import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { clearSettings } from "../../features/labels/settings";
import { PHONE_VIEWPORTS } from "../../features/warehouseTransfer/storyPhone";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferLabelsPage } from "./index";

// CETAK LABEL FOR TRANSFERS (an-incoming-transfer-prints-its-labels) — printed by Gudang Cabang (14), where 603 is on its way,
// 604 at the door and 605 counted in. What the page does for a restock's labels as for a transfer's is pinned by
// *Pages/Warehouse/Inventories/Restock/Labels*.

const at = (ids: string) =>
  routedPage(
    [
      { path: "/inventories/transfer/labels", element: <WarehouseTransferLabelsPage /> },
      marker("/inventories/transfer", "at-transfers"),
      marker("/inventories/transfer/:transferId", "at-transfer-detail"),
    ],
    `/inventories/transfer/labels?ids=${ids}`,
  );
const At = at("605,604");
const At605 = at("605");
const At603 = at("603");

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Labels",
  component: At,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    clearSettings();
    asTeam(14n)();
    asRole(Role.WAREHOUSE_STAFF)();
    return () => clearSettings();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function sheet(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("labels-sheet", {}, { timeout: 4000 });
  return canvas;
}

/** Two transfers on one print: 605's labels per placement; 604, only at the door, without one — and it says so. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await sheet(canvasElement);

    await expect(canvas.getByTestId("labels-heading")).toHaveTextContent("Labels · 2 Transfers");
    const arrived = within(canvas.getByTestId("labels-group-604"));
    await expect(arrived.getByTestId("labels-arrived-note")).toHaveTextContent("only Arrived");
    await expect(within(canvas.getByTestId("labels-group-605")).queryByTestId("labels-arrived-note")).toBeNull();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    await sheet(canvasElement);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

/** One more is added from those that have labels — never one still on its way — and taken off again. */
export const AddATransfer: Story = {
  name: "Add a transfer",
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const canvas = await sheet(canvasElement);

    await expect(canvas.getByTestId("labels-heading")).toHaveTextContent("Labels · Transfer #605");
    const field = canvas.getByRole("combobox", { name: "Add a transfer" });
    await userEvent.click(field);
    const option = await screen.findByTestId("labels-add-transfer-option-604", {}, { timeout: 4000 });
    await expect(screen.queryByTestId("labels-add-transfer-option-603")).toBeNull();
    await expect(screen.getByTestId("labels-add-transfer-option-605")).toHaveAttribute("data-disabled");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await canvas.findByTestId("labels-group-604", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("labels-transfer-604-remove"));
    await waitFor(() => expect(canvas.queryByTestId("labels-group-604")).toBeNull());
  },
};

/** One still on its way has no labels, said with the way to it. */
export const OnItsWayHasNoLabels: Story = {
  name: "On its way, no labels",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("labels-not-printable", {}, { timeout: 4000 })).toHaveTextContent("Transfer #603 has no labels yet");
    await userEvent.click(canvas.getByTestId("labels-open-transfer"));
    await canvas.findByTestId("at-transfer-detail");
  },
};
