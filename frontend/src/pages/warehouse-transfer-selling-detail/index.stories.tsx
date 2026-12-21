import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { asTeam, inTabTitleFrame, marker, routedPage, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { transferWire } from "../../../.storybook/warehouseTransferStub";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferSellingDetailPage } from "./index";
import { menuDialogGivesTheFocusBack } from "../../components/chrome/rowMenuStory";

// ⚠ PROTOTYPE for implementation_analysis — the warehouse transfer decisions
// (docs/business/inventory/warehouse_transfer_decision.md). One transfer as Toko Melati (12), its owner, reads it.

function routedAt(id: bigint) {
  return routedPage(
    [
      { path: "/inventories/transfer/:transferId", element: <WarehouseTransferSellingDetailPage /> },
      marker("/inventories/transfer", "at-transfer-list"),
    ],
    `/inventories/transfer/${id}`,
  );
}

const At601 = routedAt(601n);
const At602 = routedAt(602n);
const At603 = routedAt(603n);
const At605 = routedAt(605n);
const At609 = routedAt(609n);

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Detail",
  component: At601,
  parameters: { signedIn: true, dataRouter: true, layout: "padded" },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Created: no courier yet, no cost yet — the team may cancel, or type the cost. The browser tab names the transfer by
// its number (the-browser-tab-names-the-page-and-its-record).
export const Created: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-title")).toHaveTextContent("601");
    await tabTitleIs("#601 · PDC Warehouse");
    await expect(canvas.getByTestId("transfer-action-cancel-601")).toBeInTheDocument();
    await expect(canvas.getByTestId("transfer-detail-shipping-cost")).toHaveTextContent(/not yet/i);
    // The value the system filled — the owner reads it.
    await expect(canvas.getByTestId("transfer-detail-total")).toHaveTextContent("890.000");
  },
};

// Shipped: the courier and tracking number A entered, the cost and its account the team entered.
export const Shipped: Story = {
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-tracking")).toHaveTextContent("JNE7788990011");
    // …and as a pill under the title (a-detail-shows-its-references-as-pills).
    await expect(canvas.getByTestId("transfer-detail-resi")).toHaveTextContent("JNE7788990011");
    await expect(canvas.getByTestId("transfer-detail-shipping-cost")).toHaveTextContent("18.000");
    await expect(canvas.getByTestId("transfer-action-mark-lost-603")).toBeInTheDocument();
  },
};

// THE LABEL PHOTO A attached at ship — the owning team opens it too (every-side-of-a-transfer-opens-its-label-photo): a
// link minted on click by WarehouseTransferLabelPhoto, which checks the team is a side of the transfer.
export const TheOwnerOpensTheLabelPhoto: Story = {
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

// Accepted with problems: broken and missing on the lines, what they were worth — the team's loss — and the courier's
// charge B paid at its door.
export const AcceptedWithProblems: Story = {
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-problems")).toHaveTextContent("2");
    await expect(canvas.getByTestId("transfer-detail-loss")).toHaveTextContent("130.000");
    await expect(canvas.getByTestId("transfer-detail-on-site")).toHaveTextContent("5.000");
    await expect(canvas.queryByTestId(/transfer-action-/)).toBeNull();
  },
};

/**
 * warehouse_transfer.md 15 — `selling:owner` wants to call a transfer off, status process (Warehouse 1 is picking it) →
 * cancel not offered; Edit Cost still is (cancel-before-processed-lost-only-in-transit).
 */
export const ProcessOffersNoCancel: Story = {
  render: () => <At602 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-title")).toHaveTextContent("602");
    await waitFor(() => expect(canvas.getByTestId("transfer-action-edit-cost-602")).toBeInTheDocument());
    await expect(canvas.queryByTestId("transfer-action-cancel-602")).toBeNull();
  },
};

// Another team's transfer reads as not found — never "forbidden".
export const AnotherTeamsReadsNotFound: Story = {
  render: () => <At609 />,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId("transfer-detail-error")).toBeInTheDocument();
  },
};

// Marking a shipped box lost reaches the server.
export const MarkLost: Story = {
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("transfer-action-mark-lost-603"));
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await waitFor(() => expect(transferWire(603n).status).toBe(WarehouseTransferStatus.LOST));
    await waitFor(() => expect(canvas.getByTestId("transfer-detail-status")).toHaveTextContent(/lost/i));
  },
};

/** ON A PHONE THE HEADER'S ⋯ › CANCEL GIVES THE FOCUS BACK TO THE ⋯ — every time (#246): the ⋯ menu lets go as it closes. */
export const PhoneCancelGivesTheFocusBack: Story = {
  name: "Phone — the header's ⋯ › Cancel gives the focus back to it",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const dots = await within(canvasElement).findByTestId("transfer-actions-601", {}, { timeout: 5000 });
    await menuDialogGivesTheFocusBack(dots, "transfer-action-cancel-601");
  },
};
