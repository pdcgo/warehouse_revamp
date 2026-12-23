import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { withReturnWarehouse } from "../../../../.storybook/returnConfigurationStub";
import { userEvent } from "../../../lib/userEventStory";
import { ACCEPT_META, AtReturns, CABANG, loaded, MELATI, ORDER } from "./kit";

// ACCEPT RETURN — where it opens from: Retur's Receive a Return finds the parcel and opens the page; Back is Retur
// again (returns-are-handled-by-retur-not-the-order-list).
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/FromRetur",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens Receive a Return from Retur's header — its button, or a phone's ⋯ menu item, whichever this canvas has. */
async function openReceive(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const opener = await waitFor(
    () => {
      const el = canvas.queryByTestId("return-list-receive") ?? canvas.queryByTestId("return-list-actions");
      if (!el) throw new Error("no Receive a Return in Retur's header yet");
      return el;
    },
    { timeout: 4000 },
  );

  await userEvent.click(opener);
  if (opener.getAttribute("data-testid") === "return-list-actions") {
    const item = await screen.findByTestId("return-list-receive");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);
  }

  const input = await screen.findByTestId("receive-return-input");
  await waitFor(() => expect(input).toBeVisible());
  return input;
}

/** RECEIVE A RETURN'S ACCEPT OPENS THE PAGE — the parcel found by its ref, Accept, the page; Back is Retur again. */
export const ReceiveOpensTheAcceptPage: Story = {
  name: "Receive opens it",
  render: () => <AtReturns />,
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);
    // A scanner's burst — no timer between keys (pick-queue kit.tsx scan's note, #402).
    await userEvent.type(input, `${ORDER.orderExternalRefId}{Enter}`, { delay: null });

    await userEvent.click(await screen.findByTestId(`receive-return-accept-${ORDER.id}`));

    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("return-accept-title")).toHaveTextContent("Accept Return #101");

    await userEvent.click(canvas.getByTestId("return-accept-back"));
    await canvas.findByTestId("return-list-receive", {}, { timeout: 4000 });
  },
};

/** …and a return addressed to another building is shown with where it goes, and no Accept. */
export const ReceiveSaysWhereAnotherBuildingsGoes: Story = {
  name: "Receive says where it goes",
  render: () => <AtReturns />,
  beforeEach: withReturnWarehouse(MELATI.id, CABANG.id),
  play: async ({ canvasElement }) => {
    const input = await openReceive(canvasElement);
    await userEvent.type(input, `${ORDER.orderExternalRefId}{Enter}`, { delay: null });

    const elsewhere = await screen.findByTestId(`receive-return-elsewhere-${ORDER.id}`);
    await waitFor(() => expect(elsewhere).toHaveTextContent("This return goes to Gudang Cabang"));
    await expect(screen.queryByTestId(`receive-return-accept-${ORDER.id}`)).toBeNull();
  },
};
