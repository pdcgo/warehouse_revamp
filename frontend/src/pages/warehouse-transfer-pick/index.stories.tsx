import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../.storybook/sessionScenario";
import { transferWire } from "../../../.storybook/warehouseTransferStub";
import { warehouseTransferClient } from "../../api/clients";
import { toastSays } from "../../components/feedback/toastStory";
import { PHONE_VIEWPORTS, fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { scan } from "../warehouse-order-pick/stories/kit";
import { WarehouseTransferPickPage } from "./index";

// THE TRANSFERS' PICK LIST (the-transfers-are-picked-on-the-orders-page), read by Gudang Pusat's crew (11) — the two
// transfers just opened, and one already processed:
//   601  Beras 10 off two racks, Kopi 6   to Gudang Cabang, Toko Melati's
//   609  Gula 8                           to Gudang Cabang, Toko Kenanga's
//   602  Processed — listed, left out of the walk
//
// What the page does for an order's pick as for a transfer's (the count, the states, the sticky bar) is pinned by
// *Pages/Warehouse/Orders/Pick*; here is what a transfer makes different.

function pickAt(query: string) {
  return routedPage(
    [
      { path: "/inventories/transfer/pick", element: <WarehouseTransferPickPage /> },
      marker("/inventories/transfer", "at-transfers"),
      marker("/inventories/transfer/:transferId", "at-transfer-detail"),
    ],
    `/inventories/transfer/pick${query}`,
  );
}

const At = pickAt("?ids=601,609,602");
const AtNone = pickAt("");
const AtUnknown = pickAt("?ids=999");
const AtProcessed = pickAt("?ids=602");

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Pick List",
  component: At,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
  return canvas;
}

/** ONE CARD PER PRODUCT over every transfer, each rack a pill with its units; 602 is listed and not walked. No values. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-summary-total")).toHaveTextContent(/^24$/);
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent(/^2$/);
    for (const pid of ["71", "73", "74"]) await expect(canvas.getByTestId(`pick-line-${pid}`)).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-line-72")).toBeNull();

    const beras = within(canvas.getByTestId("pick-line-74"));
    await waitFor(() => expect(beras.getByTestId("pick-shelf-74-41")).toHaveTextContent(/^A-01-1.* 4$/));
    await expect(beras.getByTestId("pick-shelf-74-42-count")).toHaveTextContent(/^6$/);

    await waitFor(() => expect(canvas.getByTestId("pick-order-awb-601")).toHaveTextContent("To Gudang Cabang · Toko Melati"));
    await expect(canvas.getByTestId("pick-order-left-out-602")).toHaveTextContent("Not picked here");
    await expect(canvas.getByTestId("pick-order-fulfilled-602")).toHaveTextContent("Processed");
    await expect(canvas.queryByTestId("pick-order-check-602")).toBeNull();
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await fitsTheScreen(canvasElement);
  },
};

/** The grouped view is PER TRANSFER — each one's products under its number, where it goes and whose goods. */
export const PerTransfer: Story = {
  name: "Per transfer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-view-awb")).toHaveTextContent("Per Transfer");
    await userEvent.click(canvas.getByTestId("pick-view-awb"));
    const group = await canvas.findByTestId("pick-awb-601");
    await expect(group).toHaveTextContent("Transfer #601");
    await waitFor(() => expect(group).toHaveTextContent("To Gudang Cabang · Toko Melati"));
    await expect(group.querySelectorAll('[data-testid^="pick-awb-line-601-"][data-total]')).toHaveLength(2);
    await expect(canvas.getByTestId("pick-awb-609")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-awb-602")).toBeNull();
  },
};

/** A SCANNED SKU COUNTS — onto the transfer that wants it. */
export const AScanCounts: Story = {
  name: "A scan counts",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("SKU-GULA-1K");
    await waitFor(() => expect(canvas.getByTestId("pick-order-count-609")).toHaveTextContent(/^1 \/ 8$/));
    await expect(canvas.getByTestId("pick-order-state-609")).toHaveTextContent("Partial");
    await expect(canvas.getByTestId("pick-order-count-601")).toHaveTextContent(/^0 \/ 16$/);
  },
};

/** A TRANSFER IS MARKED ONCE FULFILLED — 601 alone is filled, ticked and marked; the page says its team can cancel no more. */
export const MarkedProcessed: Story = {
  name: "Marked processed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-order-set-note")).toHaveTextContent("can no longer cancel it");
    await userEvent.click(canvas.getByTestId("pick-line-fill-74"));
    await userEvent.click(canvas.getByTestId("pick-line-fill-71"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-row-601")).toHaveAttribute("data-fulfilled", "true"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toBeDisabled();
    await userEvent.click(canvas.getByTestId("pick-order-check-601"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toHaveTextContent("Mark 1 Transfer Processed");
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));

    await toastSays("1 transfer processed");
    await waitFor(() => expect(transferWire(601n).status).toBe(WarehouseTransferStatus.PROCESS));
    await expect(transferWire(609n).status).toBe(WarehouseTransferStatus.CREATED);
    // It stays on the list, out of the walk.
    await waitFor(() => expect(canvas.getByTestId("pick-order-left-out-601")).toBeInTheDocument(), { timeout: 4000 });
  },
};

/** EACH IS ITS OWN CALL, so one refused does not stop the others: 601 is marked, 609 is named with its reason. */
export const OneRefused: Story = {
  name: "One refused, the other marked",
  beforeEach: () => {
    const real = warehouseTransferClient.warehouseTransferProcess;
    const spy = spyOn(warehouseTransferClient, "warehouseTransferProcess").mockImplementation(async (req, options) => {
      if (req.transferId === 609n) throw new ConnectError("the team cancelled it", Code.FailedPrecondition);
      return real(req, options);
    });
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const pid of ["74", "71", "73"]) await userEvent.click(canvas.getByTestId(`pick-line-fill-${pid}`));
    await userEvent.click(await canvas.findByTestId("pick-order-check-all"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toHaveTextContent("Mark 2 Transfers Processed");
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));

    await toastSays(/#609: .*the team cancelled it/);
    await waitFor(() => expect(transferWire(601n).status).toBe(WarehouseTransferStatus.PROCESS));
    await expect(transferWire(609n).status).toBe(WarehouseTransferStatus.CREATED);
  },
};

/** Its number opens the transfer. */
export const ItsNumberOpensIt: Story = {
  name: "Its number opens it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("pick-order-open-601"));
    await canvas.findByTestId("at-transfer-detail");
  },
};

// ── Nothing to pick ──────────────────────────────────────────────────────────────────────────────────────────────

export const NoneSelected: Story = {
  name: "None selected",
  render: () => <AtNone />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("pick-order-empty", {}, { timeout: 4000 })).toHaveTextContent("No transfer selected");
    await userEvent.click(canvas.getByTestId("pick-order-empty-back"));
    await canvas.findByTestId("at-transfers");
  },
};

/** One this warehouse does not send is not read here — said as such, never as an error. */
export const NotThisWarehouses: Story = {
  name: "Not this warehouse's",
  render: () => <AtUnknown />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("pick-order-empty", {}, { timeout: 4000 })).toHaveTextContent("No transfer to pick");
  },
};

export const AllProcessed: Story = {
  name: "Only processed ones",
  render: () => <AtProcessed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-nothing")).toHaveTextContent("none is waiting to be picked");
    await expect(canvas.getByTestId("pick-order-left-out-602")).toBeInTheDocument();
  },
};

// ── Who reads it ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A MONITOR reads the walk: no count, no box, no button. */
export const AMonitorReadsIt: Story = {
  name: "Monitor — reads only",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-line-74")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-line-fill-74")).toBeNull();
    await expect(canvas.queryByTestId("pick-order-check-601")).toBeNull();
    await expect(canvas.queryByTestId("pick-order-set-packed")).toBeNull();
  },
};

/** A selling team has no racks to walk: the page names who it is for. */
export const ASellingTeam: Story = {
  name: "A selling team",
  beforeEach: () => asTeam(12n)(),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId("pick-transfer-not-warehouse")).toHaveTextContent("for the sending warehouse");
  },
};
