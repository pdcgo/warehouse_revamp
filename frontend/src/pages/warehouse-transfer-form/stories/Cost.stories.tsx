import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { archiveAccountForStory } from "../../../../.storybook/financialAccountStub";
import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { BCA_OPS, FORM_META, NEW_ID, pickBeras, route } from "./kit";

// THE TRIP'S COST — optional now (the courier prices by the packed weight), and a cost needs the account that pays it
// (a-transfer-names-its-paying-account).

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Form/Cost",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A cost needs the account that pays it (a-transfer-names-its-paying-account).
export const ACostNeedsAnAccount: Story = {
  name: "A cost needs an account",
  play: async ({ canvasElement }) => {
    const canvas = await route(canvasElement);
    await pickBeras();

    await userEvent.type(canvas.getByTestId("transfer-form-cost"), "18000", { delay: 20 });
    await waitFor(() => expect(canvas.getByTestId("transfer-form-missing")).toHaveTextContent(/account/i));
    await expect(canvas.getByTestId("transfer-form-submit")).toBeDisabled();
  },
};

// The account paying the trip must be one of the team's ACTIVE accounts, exactly as a restock's
// (a-transfer-names-its-paying-account, any-active-account-pays). BCA Operasional is picked, then an admin archives it
// before Save: the server refuses — FailedPrecondition, naming the account — its words are said, the form stays where it
// is, and nothing is opened.
export const ARefusedPayingAccountIsSaid: Story = {
  name: "A refused account is said",
  play: async ({ canvasElement }) => {
    const canvas = await route(canvasElement);
    await pickBeras();

    const count = await canvas.findByTestId("transfer-form-count-74");
    await userEvent.clear(count);
    await userEvent.type(count, "8", { delay: 40 });
    await userEvent.type(canvas.getByTestId("transfer-form-cost"), "18000", { delay: 20 });

    await userEvent.click(canvas.getByTestId("transfer-form-account"));
    const option = await screen.findByTestId(`transfer-form-account-option-${BCA_OPS}`, {}, { timeout: 4000 });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    archiveAccountForStory(BCA_OPS);

    await waitFor(() => expect(canvas.getByTestId("transfer-form-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("transfer-form-submit"));

    await toastSays("BCA Operasional is archived — pick another of the team's active accounts.");
    await expect(screen.queryByText(/is archived — it is not one of the team.s active accounts/)).toBeNull();
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
    await expect(canvas.getByTestId("transfer-form")).toBeInTheDocument();
    await expect(() => transferWire(NEW_ID)).toThrow();
  },
};
