import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { inventoryClient, productClient, rpcError } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { AtBeras, berasAsDrawn, besideTheSidebarOnADesktop, routedAt, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

const FAILED = new ConnectError("the shelves could not be read", Code.Internal);

// THE PAGE'S OTHER STATES — while it loads, a product this warehouse does not handle, a read that failed, and a team that
// is not a warehouse. Each keeps the back button (`warehouse-product-back`) where there is somewhere to go back to; none
// draws the sections.

const meta = {
  title: "Pages/Warehouse/Products/Detail/States",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    berasAsDrawn();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

let productHeld: HeldRpc | undefined;

/** While the product is read: the back button and a spinner — no section, no figure drawn by halves. */
export const Loading: Story = {
  name: "Loading",
  beforeEach: () => {
    productHeld = holdRpc(productClient, "productByIds");

    return () => productHeld?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-product-back")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("warehouse-product-page")).toBeNull();
    await expect(canvas.queryByTestId("wp-figures")).toBeNull();

    productHeld?.release();
    await waitFor(() => expect(canvas.getByTestId("warehouse-product-page")).toBeVisible(), { timeout: 5000 });
  },
};

const AtNothing = routedAt(999_999n);

/** A product this warehouse does not handle — said, with the way back. */
export const NotFound: Story = {
  name: "Not found",
  render: () => <AtNothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-product-error")).toHaveTextContent(tr("warehouseProduct.notFound")), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("warehouse-product-page")).toBeNull();
    await userEvent.click(canvas.getByTestId("warehouse-product-back"));
    await waitFor(() => expect(canvas.getByTestId("at-products")).toBeInTheDocument());
  },
};

/** A read of the page's stock half failed — said in the app's words for it, with the way back; no section drawn. */
export const ReadFailed: Story = {
  name: "A read failed",
  beforeEach: () => {
    const spy = spyOn(inventoryClient, "productPlaces").mockRejectedValue(FAILED);

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-product-error")).toHaveTextContent(rpcError(FAILED)), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("warehouse-product-back")).toBeVisible();
    await expect(canvas.queryByTestId("wp-section-racks")).toBeNull();
  },
};

/** A selling team opens a warehouse's product address — the page says it is a warehouse's, and reads nothing. */
export const NotAWarehouse: Story = {
  name: "Not a warehouse",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-product-not-warehouse")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("warehouse-product-page")).toBeNull();
  },
};
