import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { toastSays } from "../../../components/feedback/toastStory";
import {
  WarehouseTransferProblemType,
  WarehouseTransferStatus,
} from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  ACCEPT_META,
  A_01_1,
  BERAS,
  B_02_1,
  TEH,
  acceptControl,
  confirmAccept,
  count,
  countWhole,
  fillIn,
  loaded,
  openProblemNote,
  place,
  routedFrom,
  saveProblemNote,
} from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Accept/Accept",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const FromTheList = routedFrom(608n, "/inventories/transfer?side=incoming");

// The whole count: Beras 3 sent, 2 arrived, 1 of them broken; Teh all 5 fine. Terima says it in figures first, with no worth
// beside a problem; then the broken and the missing rows are written, every good unit is on a rack, and the page returns to
// the transfer.
export const CountsTheBoxIn: Story = {
  name: "Counts the box in",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await count(canvasElement, BERAS.productId, "2", "1");
    const note = await openProblemNote(canvasElement, "broken", BERAS.productId);
    await fillIn(note.getByTestId(`accept-broken-note-${BERAS.productId}`), "Karung sobek");
    await saveProblemNote("broken", BERAS.productId);
    await place(canvasElement, BERAS.productId, 0, A_01_1);
    await countWhole(canvasElement, TEH.productId, B_02_1);
    await expect(canvas.getByTestId("accept-transfer-count")).toHaveAttribute("data-tone", "warning");
    await expect(canvas.getByTestId("accept-transfer-count-pcs")).toHaveTextContent("7 of 8 pcs");

    await userEvent.click(acceptControl(canvasElement));
    const summary = await screen.findByTestId("accept-confirm-summary");
    await waitFor(() => expect(summary).toBeVisible());
    await expect(screen.getByText("Accept Transfer #608")).toBeVisible();
    await expect(within(summary).getByTestId("accept-confirm-good")).toHaveTextContent("6 pcs");
    await expect(within(summary).getByTestId("accept-confirm-broken")).toHaveTextContent("1 pcs");
    await expect(within(summary).getByTestId("accept-confirm-missing")).toHaveTextContent("1 pcs");
    await escapeFrom(summary);
    await waitFor(() => expect(screen.queryByTestId("accept-confirm-summary")).toBeNull());

    await confirmAccept(canvasElement);
    await canvas.findByTestId("at-transfer-detail", {}, { timeout: 4000 });
    await toastSays("Transfer accepted");

    const done = transferWire(608n);
    await expect(done.status).toBe(WarehouseTransferStatus.ACCEPTED);
    const beras = done.items.find((i) => i.productId === BERAS.productId)!;
    await expect(beras.arrivedCount).toBe(2n);
    await expect(beras.placements).toEqual([{ placementId: A_01_1, quantity: 1n }]);
    await expect(beras.problems.map((p) => [p.type, p.count, p.note])).toEqual([
      [WarehouseTransferProblemType.BROKEN, 1n, "Karung sobek"],
      [WarehouseTransferProblemType.MISSING, 1n, ""],
    ]);
  },
};

// OPENED FROM THE LIST, BACK TO THE LIST (a-form-returns-where-it-was-opened) — the arrow back…
export const FromTheListBackGoesToTheList: Story = {
  name: "From the list · back",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("accept-back"));
    await canvas.findByTestId("at-transfer-list");
  },
};

// …and Terima, once the box is counted in.
export const FromTheListAcceptGoesToTheList: Story = {
  name: "From the list · Terima",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await countWhole(canvasElement, BERAS.productId, A_01_1);
    await countWhole(canvasElement, TEH.productId, B_02_1);

    await confirmAccept(canvasElement);
    await canvas.findByTestId("at-transfer-list", {}, { timeout: 4000 });
  },
};
