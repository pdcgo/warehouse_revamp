import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { InAnOpenDialog, keepsTheFocusOnceTheListLands } from "../../components/pickers/pickerDialogStory";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { userEvent } from "../../lib/userEventStory";
import type { SupplierChannelRecord } from "./adapt";
import { SupplierStoreSelect, description } from "./SupplierStoreSelect";

// The Produk tab's store filter — one of a supplier's stores, searched by name or type; or "no store", the products
// bought with none (a-line-with-no-store-links-under-the-supplier).

const store = (id: number, channelType: Marketplace, name: string): SupplierChannelRecord => ({
  id: BigInt(id),
  supplierId: 1n,
  channelType,
  name,
  uri: "",
  description: "",
});

const STORES = [
  store(1, Marketplace.SHOPEE, "Sumber Makmur Official"),
  store(2, Marketplace.TOKOPEDIA, "Sumber Makmur Store"),
  store(3, Marketplace.OTHER, "sumbermakmur.co.id"),
];

// Real state, so a pick shows in the field and a clear empties it.
function Controlled({ stores, noStoreLabel }: { stores: SupplierChannelRecord[]; noStoreLabel?: string }) {
  const [value, setValue] = useState(0n);

  return (
    <>
      <SupplierStoreSelect stores={stores} value={value} onChange={setValue} placeholder="Every store" noStoreLabel={noStoreLabel} />
      <output data-testid="picked">{value.toString()}</output>
    </>
  );
}

const meta = {
  title: "Features/Suppliers/SupplierStoreSelect",
  component: Controlled,
  args: { stores: STORES },
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof Controlled>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// Each option is the store as it reads in the tables — its name, its type's badge UNDER it.
export const AnOptionIsANameThenItsBadge: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("supplier-store-select"));

    const option = await canvas.findByTestId("supplier-store-select-option-2");
    await waitFor(() => expect(option).toBeVisible());
    const badge = within(option).getByTestId(/^marketplace-badge-/);
    await expect(badge).toHaveTextContent("Tokopedia");
    await expect(badge.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      within(option).getByText("Sumber Makmur Store").getBoundingClientRect().bottom,
    );
  },
};

// Typed by its TYPE — "the Shopee one" finds the Shopee store.
export const SearchesByType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByTestId("supplier-store-select"), "shopee", { delay: 30 });

    await waitFor(() => expect(canvas.getAllByRole("option")).toHaveLength(1));
    await expect(canvas.getByRole("option")).toHaveTextContent("Sumber Makmur Official");
  },
};

// A pick emits the store's id; clearing emits 0n — every store — never nothing (#131).
export const ClearingEmitsNone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("supplier-store-select"));
    const option = await canvas.findByTestId("supplier-store-select-option-3");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent("3"));

    await userEvent.click(canvas.getByRole("button", { name: /clear/i }));
    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent("0"));
  },
};

// "NO STORE" — the Produk tab offers it FIRST, a dash under its label where a store's badge would be; picked, it emits
// NO_STORE (-1n), and it reads back in the field.
export const NoStoreIsTheFirstOption: Story = {
  args: { noStoreLabel: "No store" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("supplier-store-select"));

    const option = await canvas.findByTestId("supplier-store-select-option-none");
    await waitFor(() => expect(option).toBeVisible());
    await expect(canvas.getAllByRole("option")[0]).toBe(option);
    await expect(option).toHaveTextContent("No store—");
    await expect(within(option).queryByTestId(/^marketplace-badge-/)).toBeNull();

    await userEvent.click(option);
    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent("-1"));
    await expect(canvas.getByTestId("supplier-store-select")).toHaveValue("No store");
  },
};

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE STORES LAND (#394, the app's dialog rule — pickerDialogStory). The
// stores are the page's, so the story hands them over late itself, once the field
// has the focus — as the page's own read would. The picker used to draw its field afresh when they landed (a `key`,
// loading → ready) and the focus fell to the page; now the field stays, keeps the focus, and still reads the prefilled
// store's name.
let landStores: (() => void) | undefined;

function StoresLandLater() {
  const [stores, setStores] = useState<SupplierChannelRecord[]>([]);
  const [value, setValue] = useState(2n);

  useEffect(() => {
    landStores = () => setStores(STORES);
    return () => {
      landStores = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="supplier-store-select-dialog">
      <SupplierStoreSelect stores={stores} value={value} onChange={setValue} placeholder="Every store" />
    </InAnOpenDialog>
  );
}

export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the stores land",
  render: () => <StoresLandLater />,
  play: async () => {
    const dialog = await screen.findByTestId("supplier-store-select-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByTestId("supplier-store-select"),
      options: () => within(dialog).queryAllByTestId(/^supplier-store-select-option-/),
      release: () => landStores!(),
    });
    await waitFor(() => expect(within(dialog).getByTestId("supplier-store-select")).toHaveValue("Sumber Makmur Store"));
  },
};
