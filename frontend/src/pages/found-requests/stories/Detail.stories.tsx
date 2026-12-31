import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { layerTakesTheFocus } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, confirmOpen, loaded, openDetail } from "./kit";

// THE RINCIAN (the-found-list-is-a-table) — a click on the row opens what it leaves out. Whether it may be approved is in
// Approve, who decided it in History, the drawer in Phone.

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Detail",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The reporter's note, and what approving posts line by line: the oldest loss first, back into its batch at its price, then
// the rest minted at the newest price here. Setujui at its foot shuts it and asks to confirm.
export const Opened: Story = {
  name: "Opened from its row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const detail = await openDetail(canvas, "301");
    await expect(screen.getByTestId("found-detail")).toHaveTextContent("Found #301 Details");
    const identity = detail.getByTestId("found-detail-identity");
    await expect(identity).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(identity).toHaveTextContent("B-02-1");
    await expect(identity).toHaveTextContent("4 pcs");
    await expect(detail.getByTestId("found-detail-reported")).toHaveTextContent("by Budi Santoso");
    await expect(detail.queryByTestId("found-detail-decided")).toBeNull();
    await expect(detail.queryByTestId("found-detail-block")).toBeNull();
    await expect(detail.getByTestId("found-detail-note")).toHaveTextContent("Behind the cartons on the bottom shelf");

    // Each line its kind and its batch, two badges — the loss it claims under them.
    await expect(detail.getByTestId("found-detail-lines")).toHaveTextContent("If approved");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent(/^Loss claimBatch #7Loss #91 of/);
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("Rp 62.000");
    await expect(detail.getByTestId("found-detail-line-1")).toHaveTextContent(/^Loss claimBatch #9Loss #95 of/);
    await expect(detail.getByTestId("found-detail-line-2")).toHaveTextContent(/^New stockNew batch/);
    await expect(detail.getByTestId("found-detail-line-2")).toHaveTextContent("Rp 65.000");
    // Two claims under one total.
    await expect(detail.getByTestId("found-total-claim")).toHaveTextContent(/^Total loss claimRp 189.000$/);

    await userEvent.click(detail.getByTestId("found-detail-approve"));
    await expect(await confirmOpen()).toHaveTextContent("Approve Found Stock #301");
    await waitFor(() => expect(screen.queryByTestId("found-detail")).toBeNull());
  },
};

// It opens to be READ: the focus is on its text, never on its first button — Tolak.
export const OpensToBeRead: Story = {
  name: "The focus is not on Reject",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const detail = await openDetail(canvas, "301");
    await layerTakesTheFocus(screen.getByTestId("found-detail"));
    await expect(detail.getByTestId("found-detail-reject")).not.toHaveFocus();
    await expect(document.activeElement).toContainElement(detail.getByTestId("found-detail-identity"));
  },
};
