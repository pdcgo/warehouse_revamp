import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { expect, screen, waitFor, within } from "storybook/test";

import { restockAsCreatedBatchForStory, restockWire } from "../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../.storybook/restockWriteScenario";
import { asRole } from "../../../.storybook/sessionScenario";
import { RestockKind, RestockRequestSchema, RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { SellingRestockActions } from "./SellingRestockActions";
import { storyRestock } from "./storyRestock";

// WHAT THE SELLING TEAM MAY DO, by status (the-warehouse-signs-and-accepts-the-team-does-the-rest): ongoing → Edit,
// Cancel, Mark Lost; arrived → Edit Lines; anything else → nothing, never a disabled button the server would refuse.
const meta = {
  title: "Features/Restock/SellingRestockActions",
  component: SellingRestockActions,
  parameters: { signedIn: true },
  args: { teamId: 12n, variant: "buttons", request: storyRestock(501n) },
} satisfies Meta<typeof SellingRestockActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ongoing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("restock-action-edit-501")).toBeInTheDocument();
    await expect(canvas.getByTestId("restock-action-cancel-501")).toBeInTheDocument();
    await expect(canvas.getByTestId("restock-action-mark-lost-501")).toBeInTheDocument();
  },
};

export const Arrived: Story = {
  args: { request: storyRestock(502n) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("restock-action-edit-lines-502")).toBeInTheDocument();
    await expect(canvas.queryByTestId("restock-action-cancel-502")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-mark-lost-502")).toBeNull();
  },
};

export const AcceptedHasNone: Story = {
  args: { request: storyRestock(503n) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId(/restock-action-/)).toBeNull();
  },
};

// The list's row menu (#208) is the page's right-click menu now (SellingRestockRowMenu); a phone header draws the acts as icons.
export const AsAPhoneHeader: Story = { args: { variant: "compact" } };

// A CREATED BATCH (the-selling-owner-creates-a-batch — 502 read as one, at Tiba): the Owner and up may change its lines
// and cancel it until Terima (⚠ the decision's readings); the selling Admin and CS get neither — the server refuses them
// (create_batch_owner_only) — and never Tandai Hilang, which a created batch never meets.
const createdBatch502 = () => create(RestockRequestSchema, { ...restockWire(502n), kind: RestockKind.CREATE_BATCH, financeAccountId: 0n });

export const TheOwnersCreatedBatch: Story = {
  name: "Created batch · the Owner",
  args: { request: createdBatch502() },
  beforeEach: () => {
    asRole(Role.SELLING_OWNER)();
    restockAsCreatedBatchForStory(502n);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-action-edit-lines-502")).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.getByTestId("restock-action-cancel-502")).toBeInTheDocument();
    await expect(canvas.queryByTestId("restock-action-mark-lost-502")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-edit-502")).toBeNull();
  },
};

export const TheAdminsCreatedBatch: Story = {
  name: "Created batch · the Admin",
  args: { request: createdBatch502() },
  beforeEach: asRole(Role.SELLING_ADMIN),
  // Beside it, the same restock read as a plain restock (`-plain`): its Ubah Baris says the Admin's team is read and may
  // write — so the created batch's empty row is the rule, not a team still loading.
  render: (args) => (
    <>
      <SellingRestockActions {...args} request={storyRestock(502n)} idSuffix="-plain" />
      <SellingRestockActions {...args} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("restock-action-edit-lines-502-plain", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-action-edit-lines-502")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-cancel-502")).toBeNull();
  },
};

/**
 * ITS CANCEL ASKS NO MONEY QUESTION — it paid nothing: *Batalkan Buat Batch #502*, the card, the cannot-be-undone warning,
 * one muted line in place of the question, and the status move; *Batalkan* is open at once and sends `moneyReturned` false.
 */
export const ACreatedBatchCancelsWithNoMoneyQuestion: Story = {
  name: "Created batch · cancel, no money question",
  args: { request: createdBatch502() },
  beforeEach: () => {
    asRole(Role.SELLING_OWNER)();
    restockAsCreatedBatchForStory(502n);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("restock-action-cancel-502", {}, { timeout: 4000 }));
    const dialog = within(await screen.findByRole("alertdialog", {}, { timeout: 4000 }));
    await expect(dialog.getByText(i18n.t("restock.createBatch.cancelTitle", { id: "502" }))).toBeInTheDocument();
    await expect(dialog.getByTestId("restock-cancel-no-money")).toHaveTextContent(i18n.t("restock.createBatch.cancelNoMoney"));
    await expect(dialog.queryByTestId("restock-cancel-money")).toBeNull();
    await expect(dialog.getByTestId("restock-cancel-warning")).toBeInTheDocument();
    await expect(dialog.getByTestId("restock-cancel-identity")).toBeInTheDocument();
    await expect(dialog.getByTestId("restock-cancel-status")).toBeInTheDocument();

    const confirm = dialog.getByTestId("confirm-action");
    await expect(confirm).toBeEnabled();
    await userEvent.click(confirm);

    await waitFor(() =>
      expect(restockWriteScenario.cancels).toEqual([{ teamId: 12n, requestId: 502n, moneyReturned: false }]),
    );
    await waitFor(() => expect(restockWire(502n).status).toBe(RestockRequestStatus.CANCELLED));
  },
};
