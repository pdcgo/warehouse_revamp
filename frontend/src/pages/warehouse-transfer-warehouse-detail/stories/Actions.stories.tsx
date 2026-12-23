import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { atThePhonesFoot } from "../../../components/chrome/phoneFootStory";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, routedAt } from "./kit";

const At602 = routedAt(602n);
const At604 = routedAt(604n);
const At605 = routedAt(605n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail/Actions",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// PICK opens the transfer's pick list, for it alone.
export const Pick: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("transfer-action-pick-601"));
    await canvas.findByTestId("at-transfer-pick");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=601");
  },
};

// B's view of a box at its door: Accept opens the count.
export const ReceiverAccepts: Story = {
  name: "Accept",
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

/**
 * ON A PHONE ITS ONE ACT IS ACROSS THE FOOT OF THE SCREEN (a-phone-pages-main-act-is-the-big-button-at-the-foot), and its
 * dialog gives the focus back to it — every time (#246).
 */
export const PhoneShipGivesTheFocusBack: Story = {
  name: "Phone — Ship at the foot gives the focus back to it",
  render: () => <At602 />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByTestId("transfer-action-ship-602", {}, { timeout: 5000 });
    await atThePhonesFoot(button);
    await buttonDialogGivesTheFocusBack(button);
  },
};
