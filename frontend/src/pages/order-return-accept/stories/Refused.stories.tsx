import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { withReturnWarehouse } from "../../../../.storybook/returnConfigurationStub";
import { userEvent } from "../../../lib/userEventStory";
import { ACCEPT_META, CABANG, KAOS, loaded, MELATI } from "./kit";

// ACCEPT RETURN — not this warehouse's to accept (only-the-return-warehouse-accepts-a-return): where the parcel goes,
// the way on to the order, and a team with no return warehouse. No Accept, no lines.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Refused",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * NOT THE RETURN WAREHOUSE (only-the-return-warehouse-accepts-a-return): Toko Melati now returns to Gudang Cabang, and the
 * parcel came back to Gudang Pusat on an old label. Gudang Pusat is told where it goes — and has no Accept, no racks.
 */
export const TheWrongWarehouseIsRefused: Story = {
  name: "Another warehouse's",
  beforeEach: withReturnWarehouse(MELATI.id, CABANG.id),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() =>
      expect(canvas.getByTestId("return-accept-refused-title")).toHaveTextContent("This return goes to Gudang Cabang"),
    );
    await expect(canvas.getByTestId("return-accept-refused")).toHaveTextContent("Only Toko Melati's return warehouse");
    await expect(canvas.queryByTestId("return-accept-submit")).toBeNull();
    await expect(canvas.queryByTestId(`return-accept-line-${KAOS}`)).toBeNull();
  },
};

/** …and its way on is the order itself — never an Accept. */
export const TheRefusalOpensTheOrder: Story = {
  name: "Opens the order",
  beforeEach: withReturnWarehouse(MELATI.id, CABANG.id),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("return-accept-open-order"));
    await waitFor(() => expect(within(canvasElement).getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/** A TEAM WITH NO RETURN WAREHOUSE — nobody can accept it (create-refuses-a-team-with-no-return-warehouse keeps it rare). */
export const ATeamWithNoReturnWarehouse: Story = {
  name: "No return warehouse",
  beforeEach: withReturnWarehouse(MELATI.id, 0n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() =>
      expect(canvas.getByTestId("return-accept-refused-title")).toHaveTextContent("Toko Melati has no return warehouse"),
    );
    await expect(canvas.queryByTestId("return-accept-submit")).toBeNull();
  },
};
