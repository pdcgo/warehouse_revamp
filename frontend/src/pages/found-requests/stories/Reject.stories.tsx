import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { dialogGivesTheFocusBack, openRowMenu, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { FoundRequestStatus } from "../../../gen/warehouse/inventory/v1/found_request_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, confirmOpen, loaded, openTab, pickFromRowMenu, row } from "./kit";

// TOLAK, AND TARIK ON ONE'S OWN — both drop the found and post nothing, so both confirm and both need a reason.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Reject",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The reporter reads the reason, so the button waits for it — the box has the focus as it opens.
export const NeedsAReason: Story = {
  name: "Needs a reason",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickFromRowMenu(canvas, "301", "found-request-reject-301");
    const dialog = await confirmOpen();
    await expect(dialog).toHaveTextContent("Reject Found Stock #301");
    await expect(within(dialog).getByTestId("found-reject-identity")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(within(dialog).getByTestId("found-reject-status")).toHaveTextContent(/Waiting.*Rejected/);
    await expect(dialog).toHaveTextContent("Budi Santoso, who reported it, can read this reason.");
    const confirm = within(dialog).getByTestId("confirm-action");
    await expect(confirm).toBeDisabled();

    await layerHears(dialog);
    const reason = within(dialog).getByTestId("found-request-reject-reason");
    await expect(reason).toHaveFocus();
    await fillIn(reason, "Order parcel, not stock");
    await expect(confirm).toBeEnabled();
    await userEvent.click(confirm);

    await toastSays("Found stock #301 rejected");
    await waitFor(() => expect(canvas.queryByTestId("found-request-301")).toBeNull());

    await openTab(canvasElement, "rejected", "301");
    await expect(row(canvas, "301").getByTestId("found-request-reject-reason-301")).toHaveTextContent(/^Order parcel, not stock$/);
    await expect(row(canvas, "301").queryByTestId("found-request-claimed-301")).toBeNull();
  },
};

// THE REPORTER MAY WITHDRAW THEIR OWN (the-reporter-may-withdraw-their-found): the same act, said as theirs.
export const WithdrawOwn: Story = {
  name: "Withdraw one's own",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("found-request-302"), "found-request-row-menu-302");
    await expect(within(menu).getByTestId("found-request-reject-302")).toHaveTextContent("Withdraw");
    await pickRowMenuItem(menu, "found-request-reject-302");
    const dialog = await confirmOpen();
    await expect(dialog).toHaveTextContent("Withdraw Found Stock #302");
    await expect(within(dialog).getByTestId("found-reject-status")).toHaveTextContent(/Waiting.*Withdrawn/);
    await layerHears(dialog);
    await fillIn(within(dialog).getByTestId("found-request-reject-reason"), "It was Rak A's");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Found stock #302 withdrawn");
    await openTab(canvasElement, "rejected", "302");
    const withdrawn = row(canvas, "302");
    await expect(withdrawn.getByTestId(`found-request-status-${FoundRequestStatus.REJECTED}`)).toHaveTextContent("Withdrawn");
    await expect(withdrawn.getByTestId("found-request-decided-302-by")).toHaveTextContent("by Ani Rahayu");
  },
};

/** Its confirm gives the focus back to the row's ⋯ — every time (#240): 301's ⋯ → Reject, then Esc, three times over. */
export const FocusBack: Story = {
  name: "Gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("found-request-301"), "found-request-row-menu-301", "found-request-reject-301");
  },
};
