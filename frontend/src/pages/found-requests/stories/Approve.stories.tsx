import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { withFoundFromLostOrder } from "../../../../.storybook/foundRequestStub";
import { toastSays } from "../../../components/feedback/toastStory";
import { FoundRequestStatus } from "../../../gen/warehouse/inventory/v1/found_request_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, confirmOpen, loaded, openDetail, openTab, row } from "./kit";

// SETUJUI — the losses claimed back and the stock added, at once. Who may not approve, and why, is under the row's status.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Approve",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The confirm names the found and the status it moves to (an-act-names-its-record-and-its-status-move), and what posts: the
// losses claimed back, the rest minted. Approved, the history keeps who decided and what it posted.
export const Confirmed: Story = {
  name: "Confirmed, then posted",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("found-request-approve-301"));
    const dialog = await confirmOpen();
    // A click on the row's button never opens the row.
    await expect(screen.queryByTestId("found-detail")).toBeNull();
    await expect(dialog).toHaveTextContent("Approve Found Stock #301");
    const identity = within(dialog).getByTestId("found-approve-identity");
    await expect(identity).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(identity).toHaveTextContent("Toko Melati");
    await expect(identity).toHaveTextContent("B-02-1");
    await expect(identity).toHaveTextContent("4 pcs");
    await expect(within(dialog).getByTestId("found-approve-status")).toHaveTextContent(/Waiting.*Approved/);
    await expect(within(dialog).getByTestId("found-total-claim")).toHaveTextContent("Rp 189.000");
    await expect(within(dialog).getByTestId("found-total-mint")).toHaveTextContent("Rp 65.000");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Found stock #301 approved — transaction #5100");
    await waitFor(() => expect(canvas.queryByTestId("found-request-301")).toBeNull());

    await openTab(canvasElement, "approved", "301");
    await expect(row(canvas, "301").getByTestId("found-request-decided-301-by")).toHaveTextContent("by Ani Rahayu");
    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-decided")).toHaveTextContent("by Ani Rahayu");
    await expect(detail.getByTestId("found-detail-lines")).toHaveTextContent("Posted in transaction #5100");
    await expect(detail.getByTestId("found-detail-line-2")).toHaveTextContent(/^New stockBatch #100/);
  },
};

// The person who reported it never approves it — checked against the person, not the role. The badge is short; the whole
// reason is its tooltip, and the first thing the Rincian says.
export const OwnReport: Story = {
  name: "Not one's own report",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const own = row(canvas, "302");

    await expect(own.queryByTestId("found-request-approve-302")).toBeNull();
    const badge = own.getByTestId("found-request-block-302");
    await expect(badge).toHaveTextContent(/^Your report$/);
    await userEvent.hover(badge);
    const tip = await screen.findByTestId("found-request-block-302-tip", {}, { timeout: 3000 });
    await expect(tip).toHaveTextContent("You reported it — another Owner or Admin approves it.");
    await userEvent.unhover(badge);

    const detail = await openDetail(canvas, "302");
    await expect(detail.getByTestId("found-detail-block")).toHaveTextContent("You reported it");
    await expect(detail.getByTestId("found-detail-approve")).toBeDisabled();
    await expect(detail.getByTestId("found-detail-reject")).toHaveTextContent("Withdraw");
  },
};

// A count holding the product on the rack: the approval waits for it (a-lock-stops-sales-and-cancels-too).
export const Counted: Story = {
  name: "Not while a count holds it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(row(canvas, "303").queryByTestId("found-request-approve-303")).toBeNull();
    await expect(row(canvas, "303").getByTestId("found-request-block-303")).toHaveTextContent(/^Count #15$/);

    const detail = await openDetail(canvas, "303");
    await expect(detail.getByTestId("found-detail-block")).toHaveTextContent(
      "Stock count #15 is counting this product on A-01-2 — approve it once the count is finalized or cancelled.",
    );
    await expect(detail.getByTestId("found-detail-approve")).toBeDisabled();
  },
};

// A LOST ORDER'S PARCEL, FOUND (a-found-lost-parcel-is-a-found-stock-in): approving #304 posts ONE line back from order
// #106 — no loss is claimed, the unit comes back at the cost the order took it at (Beras's oldest batch, Rp 62.000).
export const LostOrder: Story = {
  name: "A lost order's parcel",
  beforeEach: withFoundFromLostOrder,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "304");

    const link = row(canvas, "304").getByTestId("found-request-order-304");
    await expect(link).toHaveTextContent("Order #106");
    await expect(link).toHaveAttribute("href", "/warehouse-orders/106/detail");
    // Under its status, as every source of a found; one naming no order names none.
    await expect(link.closest("td")).toContainElement(row(canvas, "304").getByTestId(`found-request-status-${FoundRequestStatus.WAITING}`));
    await expect(row(canvas, "301").queryByTestId("found-request-order-301")).toBeNull();

    const detail = await openDetail(canvas, "304");
    await expect(detail.getByText("From a lost order")).toBeInTheDocument();
    await expect(detail.getByTestId("found-detail-order")).toHaveTextContent(/^#106$/);
    await expect(detail.getByTestId("found-detail-order")).toHaveAttribute("href", "/warehouse-orders/106/detail");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent(/^Back from the orderNew batchAt the order's cost/);
    await expect(detail.queryByTestId("found-detail-line-1")).toBeNull();

    await userEvent.click(detail.getByTestId("found-detail-approve"));
    const dialog = await confirmOpen();
    await expect(within(dialog).queryByTestId("found-total-claim")).toBeNull();
    await expect(within(dialog).getByTestId("found-total-mint")).toHaveTextContent("Rp 62.000");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.queryByTestId("found-request-304")).toBeNull());

    await openTab(canvasElement, "approved", "304");
    const posted = await openDetail(canvas, "304");
    await expect(posted.getByTestId("found-detail-line-0")).toHaveTextContent(/^Back from the orderBatch #100At the order's cost/);
  },
};
