import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { AtIncoming, WAREHOUSE_META, loaded } from "./kit";

// TRANSFER WAREHOUSE — SEVERAL PICKED AT ONCE (several-transfers-are-picked-in-one-walk): the boxes on Keluar and the card
// over the table. Only a transfer just opened is ticked; the card opens ONE pick list for them all. On a phone the boxes
// are a tap — ./Phone.stories.tsx. What the page's stories share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Bulk",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const boxOf = (canvas: ReturnType<typeof within>, testId: string) =>
  within(canvas.getByTestId(testId)).getByRole("checkbox", { hidden: true });

/** Ticked, the card counts them and *Pick* opens their pick list — the rows are not opened by it. */
export const PickSeveral: Story = {
  name: "Two ticked, one pick list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("transfer-bulk-title")).toHaveTextContent("Select transfers to pick at once");
    await userEvent.click(canvas.getByTestId("transfer-pick-601"));
    await userEvent.click(canvas.getByTestId("transfer-pick-609"));
    await expect(canvas.getByTestId("transfer-bulk-count")).toHaveTextContent("2");
    await expect(canvas.getByTestId("transfer-bulk-of")).toHaveTextContent("of at most 50");
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();

    await userEvent.click(canvas.getByTestId("transfer-bulk-pick"));
    const page = within(await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 }));
    await expect(page.getByTestId("pick-order-row-601")).toBeInTheDocument();
    await expect(page.getByTestId("pick-order-row-609")).toBeInTheDocument();
  },
};

/** ONLY ONE JUST OPENED IS TICKED — every other box is off; the heading's takes the page's two and lets them go. */
export const OnlyTheJustOpened: Story = {
  name: "Only those just opened",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const id of ["602", "603", "604", "605", "606", "607"]) {
      await expect(boxOf(canvas, `transfer-pick-${id}`)).toBeDisabled();
    }
    await userEvent.click(canvas.getByTestId("transfer-pick-all"));
    await waitFor(() => expect(boxOf(canvas, "transfer-pick-601")).toBeChecked());
    await expect(boxOf(canvas, "transfer-pick-609")).toBeChecked();
    await expect(boxOf(canvas, "transfer-pick-602")).not.toBeChecked();

    await userEvent.click(canvas.getByTestId("transfer-pick-all"));
    await waitFor(() => expect(boxOf(canvas, "transfer-pick-601")).not.toBeChecked());
    await expect(canvas.getByTestId("transfer-bulk-title")).toBeInTheDocument();
  },
};

/** Batalkan Pilihan lets them all go; so does moving to the other direction. */
export const LetGo: Story = {
  name: "Let go",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-pick-601"));
    await userEvent.click(await canvas.findByTestId("transfer-bulk-clear"));
    await waitFor(() => expect(boxOf(canvas, "transfer-pick-601")).not.toBeChecked());

    await userEvent.click(canvas.getByTestId("transfer-pick-601"));
    await userEvent.click(canvas.getByTestId("transfer-direction-incoming"));
    await canvas.findByTestId("transfer-row-608", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("transfer-direction-outgoing"));
    await canvas.findByTestId("transfer-row-601", {}, { timeout: 4000 });
    await expect(boxOf(canvas, "transfer-pick-601")).not.toBeChecked();
  },
};

/** NOTHING IS PICKED ON MASUK — no boxes, no card, no scan. */
export const NoneOnIncoming: Story = {
  name: "Incoming — nothing to tick",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    await waitFor(() => expect(canvas.queryByTestId("transfer-bulk-bar")).toBeNull());
    await expect(canvas.queryByTestId("transfer-pick-all")).toBeNull();
    await expect(canvas.queryByTestId("transfer-ship-scan")).toBeNull();
  },
};
