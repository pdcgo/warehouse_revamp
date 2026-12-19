import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, spyOn, userEvent, waitFor } from "storybook/test";

import { transferProcessedForStory, transferWire } from "../../../../.storybook/warehouseTransferStub";
import { warehouseTransferClient } from "../../../api/clients";
import { layerHasTheFocus } from "../../../components/chrome/layerStory";
import { toastSays } from "../../../components/feedback/toastStory";
import {
  WarehouseTransferListResponseSchema,
  WarehouseTransferStatus,
} from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WAREHOUSE_META, loaded } from "./kit";

// PINDAI UNTUK DIKIRIM (boxes-are-shipped-by-scanning-their-labels) with three boxes waiting (609, 602, 601) — a transfer
// has no tracking number before it ships, so each scan FILLS the one that is up, then the next is up. Acceptance:
// docs/acceptances/inventory/warehouse_transfer.md given 38 — *Each scan fills the next* (each scan fills the next
// transfer with no number · the same label scanned twice taken once), *Another is put up* (a transfer's own number
// scanned puts it up next).

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Scan to ship",
  ...WAREHOUSE_META,
  beforeEach: () => {
    WAREHOUSE_META.beforeEach();
    transferProcessedForStory(601n);
    transferProcessedForStory(609n);
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function openScan(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  await userEvent.click(canvas.getByTestId("transfer-ship-scan"));
  await screen.findByTestId("ship-scan-row-601", {}, { timeout: 4000 });
  await layerHasTheFocus(screen.getByTestId("ship-scan-input"));
}

const type = (code: string) => userEvent.type(screen.getByTestId("ship-scan-input"), `${code}{Enter}`, { delay: null });
const up = () => [...document.querySelectorAll("[data-testid^='ship-scan-row-'][data-up]")].map((el) => el.getAttribute("data-testid"));

/** Open: the first one waiting is up, and nothing is ready to ship. */
export const SeveralWaiting: Story = {
  name: "Several waiting",
  play: async ({ canvasElement }) => {
    await openScan(canvasElement);

    await expect(up()).toEqual(["ship-scan-row-609"]);
    await expect(screen.getByTestId("ship-scan-hint")).toBeVisible();
    await expect(screen.getByTestId("ship-scan-submit")).toBeDisabled();
  },
};

export const SeveralWaitingOnAPhone: Story = {
  name: "Several waiting, on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await openScan(canvasElement);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

/** EACH SCAN FILLS THE ONE THAT IS UP, then the next; the same label twice fills nothing. One button ships what is filled. */
export const EachScanFillsTheNext: Story = {
  name: "Each scan fills the next",
  play: async ({ canvasElement }) => {
    await openScan(canvasElement);

    await type("JNE0001");
    await waitFor(() => expect(screen.getByTestId("ship-scan-code-609")).toHaveTextContent("JNE0001"));
    await waitFor(() => expect(up()).toEqual(["ship-scan-row-602"]));
    await type("JNE0001");
    await expect(up()).toEqual(["ship-scan-row-602"]);
    await type("JNE0002");
    await waitFor(() => expect(screen.getByTestId("ship-scan-code-602")).toHaveTextContent("JNE0002"));

    await expect(screen.getByTestId("ship-scan-submit")).toHaveTextContent("Ship 2 Transfers");
    await userEvent.click(screen.getByTestId("ship-scan-submit"));
    await toastSays("2 transfers shipped");
    await expect(transferWire(609n).receipt).toBe("JNE0001");
    await expect(transferWire(602n).receipt).toBe("JNE0002");
    // The two that left stay listed as shipped; 601 is still waiting, and up.
    await expect(transferWire(601n).status).toBe(WarehouseTransferStatus.PROCESS);
    await waitFor(() => expect(screen.getByTestId("ship-scan-row-609")).toHaveAttribute("data-state", "sent"));
    await waitFor(() => expect(up()).toEqual(["ship-scan-row-601"]));
  },
};

/** A transfer's own number puts that one up; so does a tap. A number wrongly filled is cleared, and its box is up again. */
export const AnotherIsPutUp: Story = {
  name: "Another is put up",
  play: async ({ canvasElement }) => {
    await openScan(canvasElement);

    await type("#601");
    await waitFor(() => expect(up()).toEqual(["ship-scan-row-601"]));
    await type("JNE0001");
    await waitFor(() => expect(screen.getByTestId("ship-scan-code-601")).toHaveTextContent("JNE0001"));
    await userEvent.click(screen.getByTestId("ship-scan-row-602"));
    await waitFor(() => expect(up()).toEqual(["ship-scan-row-602"]));
    await userEvent.click(screen.getByTestId("ship-scan-clear-601"));
    await waitFor(() => expect(up()).toEqual(["ship-scan-row-601"]));
    await expect(screen.queryByTestId("ship-scan-code-601")).toBeNull();
  },
};

/** Every one filled, a new label has nowhere to go — said, not swallowed. */
export const AllFilled: Story = {
  name: "Every one filled",
  play: async ({ canvasElement }) => {
    await openScan(canvasElement);

    for (const code of ["JNE0001", "JNE0002", "JNE0003"]) await type(code);
    await waitFor(() => expect(screen.getByTestId("ship-scan-code-601")).toHaveTextContent("JNE0003"));
    await type("JNE0004");
    await expect(await screen.findByTestId("ship-scan-problem")).toHaveTextContent("Every transfer has a number");
  },
};

/** EACH IS ITS OWN CALL: one refused says why on its own row and keeps its number; the other leaves. */
export const OneRefused: Story = {
  name: "One refused, the other shipped",
  beforeEach: () => {
    const real = warehouseTransferClient.warehouseTransferShip;
    const spy = spyOn(warehouseTransferClient, "warehouseTransferShip").mockImplementation(async (req, options) => {
      if (req.transferId === 602n) throw new ConnectError("already shipped by a colleague", Code.FailedPrecondition);
      return real(req, options);
    });
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    await openScan(canvasElement);

    await type("JNE0001");
    await type("JNE0002");
    await waitFor(() => expect(screen.getByTestId("ship-scan-submit")).toHaveTextContent("Ship 2 Transfers"));
    await userEvent.click(screen.getByTestId("ship-scan-submit"));
    await waitFor(() => expect(screen.getByTestId("ship-scan-failed-602")).toHaveTextContent("already shipped by a colleague"));
    await expect(screen.getByTestId("ship-scan-code-602")).toHaveTextContent("JNE0002");
    await expect(transferWire(609n).status).toBe(WarehouseTransferStatus.SHIPPED);
    await expect(transferWire(602n).status).toBe(WarehouseTransferStatus.PROCESS);
  },
};

/** Nothing waits: it says so, with no field — and the dialog still has the focus. */
export const NothingWaiting: Story = {
  name: "Nothing waiting",
  beforeEach: () => {
    const real = warehouseTransferClient.warehouseTransferList;
    const spy = spyOn(warehouseTransferClient, "warehouseTransferList").mockImplementation(async (req, options) =>
      req.filter?.status === WarehouseTransferStatus.PROCESS ? create(WarehouseTransferListResponseSchema) : real(req, options),
    );
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-ship-scan"));
    const empty = await screen.findByTestId("ship-scan-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("Nothing is waiting to ship");
    await expect(screen.queryByTestId("ship-scan-input")).toBeNull();
    await layerHasTheFocus(empty);
  },
};
