import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { asTeam, inTabTitleFrame, marker, markerWithSearch, routedPage, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferWarehouseDetailPage } from "./index";
import { buttonDialogGivesTheFocusBack } from "../../components/chrome/rowMenuStory";

// ⚠ PROTOTYPE for implementation_analysis — the warehouse transfer decisions
// (docs/business/inventory/warehouse_transfer_decision.md). One transfer as a WAREHOUSE reads it: Gudang Pusat (11) is
// A for 601–607, Gudang Cabang (14) is their B. Each story opens the transfer at /inventories/transfer/:id — the one
// path of a transfer, whichever side reads it (the-routes-are-back-under-inventories).

function routedAt(id: bigint) {
  return routedPage(
    [
      { path: "/inventories/transfer/:transferId", element: <WarehouseTransferWarehouseDetailPage /> },
      markerWithSearch("/inventories/transfer", "at-transfer-list"),
      marker("/inventories/transfer/:transferId/accept", "at-transfer-accept"),
      markerWithSearch("/inventories/transfer/pick", "at-transfer-pick"),
      markerWithSearch("/inventories/transfer/labels", "at-transfer-labels"),
    ],
    `/inventories/transfer/${id}`,
  );
}

const At601 = routedAt(601n);
const At602 = routedAt(602n);
const At603 = routedAt(603n);
const At604 = routedAt(604n);
const At605 = routedAt(605n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail",
  component: At601,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A's view of a created transfer: the racks to take each product from, chosen at create — a blue pill per rack, its name
// beside its code and its units in a circle — and the next act, Pick. No values. The browser tab names the transfer by its number
// (the-browser-tab-names-the-page-and-its-record).
export const SenderSeesThePickList: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-side")).toHaveTextContent(/outgoing/i);
    await tabTitleIs("#601 · PDC Warehouse");
    await waitFor(() =>
      expect(canvas.getByTestId("transfer-line-6011-picks")).toHaveTextContent(/A-01-1\s*Aisle A bawah\s*4\s*A-01-2.*6$/),
    );
    await expect(canvas.getByTestId("transfer-action-pick-601")).toBeInTheDocument();
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

// PICK opens the transfer's pick list, for it alone.
export const Pick: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("transfer-action-pick-601"));
    await canvas.findByTestId("at-transfer-pick");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=601");
  },
};

// CETAK opens the labels of a transfer counted in, for it alone (an-incoming-transfer-prints-its-labels).
export const Print: Story = {
  render: () => <At605 />,
  beforeEach: asTeam(14n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("transfer-action-print-605"));
    await canvas.findByTestId("at-transfer-labels");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=605");
  },
};

// THE LABEL PHOTO A attached at ship (receipt_file): A opens it — the link is minted on click by
// WarehouseTransferLabelPhoto (every-side-of-a-transfer-opens-its-label-photo).
export const SenderOpensTheLabelPhoto: Story = {
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    await userEvent.click(await canvas.findByTestId("transfer-detail-label-photo-open"));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.invalid/transfer-photo/doc-transfer-603-label",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    open.mockRestore();
  },
};

// B opens the same photo, to match the parcel at its door — through the same check, never a share of A's document.
export const ReceiverOpensTheLabelPhoto: Story = {
  render: () => <At603 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    await userEvent.click(await canvas.findByTestId("transfer-detail-label-photo-open"));

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.invalid/transfer-photo/doc-transfer-603-label",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    open.mockRestore();
  },
};

// B's view of a box at its door: Accept opens the count.
export const ReceiverAccepts: Story = {
  render: () => <At604 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-side")).toHaveTextContent(/incoming/i);
    await userEvent.click(canvas.getByTestId("transfer-action-accept-604"));
    await canvas.findByTestId("at-transfer-accept");
  },
};

// BACK GOES TO ITS TAB (the-warehouses-transfers-are-one-line-with-two-tabs) — B's Back lands on Masuk,
// `?direction=incoming`; A's on Keluar, the list's own path.
export const BackGoesToItsTab: Story = {
  name: "Back goes to its tab",
  render: () => <At604 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-side")).toHaveTextContent(/incoming/i);
    await userEvent.click(canvas.getAllByTestId("transfer-detail-back")[0]!);
    await canvas.findByTestId("at-transfer-list");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?direction=incoming");
  },
};

// B's view once accepted: where the good units went, and what was broken or missing.
export const ReceiverAfterTheCount: Story = {
  render: () => <At605 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("transfer-line-6051-put-away")).toHaveTextContent(/C-01-1.*4/));
    await expect(canvas.getByTestId("transfer-detail-on-site")).toHaveTextContent("5.000");
  },
};

/** ON A PHONE THE HEADER'S ONE ACT IS ITS ICON, and its dialog gives the focus back to it — every time (#246). */
export const PhoneShipGivesTheFocusBack: Story = {
  name: "Phone — the header's Ship gives the focus back to it",
  render: () => <At602 />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByTestId("transfer-action-ship-602", {}, { timeout: 5000 });
    await buttonDialogGivesTheFocusBack(button);
  },
};

/** A PHONE READS THE SECTIONS AS TABS, one at a time (every-page-has-a-mobile-story); nothing runs past the edge. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("transfer-detail-products", {}, { timeout: 5000 });
    await expect(canvas.queryByTestId("transfer-detail-timeline")).toBeNull();
    const tabs = canvas.getAllByRole("tab");
    await expect(tabs).toHaveLength(3);
    for (const [i, section] of (["products", "delivery", "timeline"] as const).entries()) {
      await userEvent.click(tabs[i]!);
      await waitFor(() => expect(canvas.getAllByTestId(`transfer-detail-${section}`)[0]).toBeVisible());
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    }
  },
};
