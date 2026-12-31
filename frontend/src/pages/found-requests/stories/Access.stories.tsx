import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, confirmOpen, loaded, openDetail, pickFromRowMenu, row, rowIds } from "./kit";

// WHO READS FOUND STOCK, AND WHO DECIDES IT — the rest of the page is read by the warehouse's Admin.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Access",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// STAFF SEE AND WITHDRAW THEIR OWN (staff-may-report-a-found, the-reporter-may-withdraw-their-found): the server hands them
// only what they reported; they approve nothing and may withdraw a waiting one.
export const Staff: Story = {
  name: "Staff, their own only",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "302");

    await expect(rowIds(canvas)).toEqual(["302"]);
    await expect(row(canvas, "302").queryByTestId("found-request-approve-302")).toBeNull();

    await pickFromRowMenu(canvas, "302", "found-request-reject-302");
    const dialog = await confirmOpen();
    await expect(dialog).toHaveTextContent("Withdraw Found Stock #302");
    await layerHears(dialog);
    await fillIn(within(dialog).getByTestId("found-request-reject-reason"), "Counted it twice");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    // Withdrawn, it leaves the Waiting tab.
    await waitFor(() => expect(canvas.queryByTestId("found-request-302")).toBeNull());

    // Their history is their own too: the two Ani reported, nobody else's.
    await userEvent.click(canvas.getByTestId("found-requests-tab-all"));
    await waitFor(() => expect(rowIds(canvas)).toEqual(["302", "288"]));
  },
};

// The admin team monitors read-only: every request and what it would post, and no Approve or Reject — not on the row, not
// in the Rincian, and no Actions column.
export const Monitor: Story = {
  name: "A monitor decides nothing",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("found-request-claimed-301")).toBeInTheDocument();
    await expect(canvas.queryByTestId("found-request-approve-301")).toBeNull();
    await expect(canvas.queryByTestId("found-request-actions-301")).toBeNull();
    await expect(canvas.queryByRole("columnheader", { name: "Actions" })).toBeNull();

    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-lines")).toBeInTheDocument();
    await expect(screen.queryByTestId("found-detail-approve")).toBeNull();
    await expect(screen.queryByTestId("found-detail-reject")).toBeNull();
  },
};

// A selling team's people never read a warehouse's found stock — told so, and nothing is read for them.
export const SellingRole: Story = {
  name: "Not for a selling role",
  beforeEach: asRole(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("found-requests-not-for-you")).toHaveTextContent(
      "Found stock is the warehouse's — its Owner, Admin and Staff read it.",
    );
    await expect(canvas.queryByTestId("found-requests-list")).toBeNull();
    await expect(canvas.queryByTestId("found-requests-tabs")).toBeNull();
  },
};
