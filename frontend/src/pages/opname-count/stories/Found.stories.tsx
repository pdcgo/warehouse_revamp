import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_COUNT_META, RackA1, loaded } from "./kit";

// COUNTING — Add Product: one the list does not name.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count/Found",
  ...OPNAME_COUNT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A found is picked from what this warehouse holds or has held (a-warehouse-picks-only-what-it-has-held): "karton" finds
// the two cartons held here, both at 0 now, and not Gula Merah's, whose team never had it here — it is not stock here yet
// (a-unit-never-stocked-here-comes-in-by-restock). Tepung's carton joins the count on this rack.
export const PicksOnlyWhatWasHeldHere: Story = {
  name: "Only what was held here",
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1504");

    await userEvent.click(canvas.getByTestId("opname-count-add-found"));
    const dialog = await screen.findByTestId("opname-found-dialog");
    await layerHears(dialog);
    const input = within(dialog).getByRole("combobox");
    await userEvent.click(input);
    // The word in one go (fillIn), then its ANSWER — the two cartons — before any option is read. The picker opens on
    // its first page (a-product-picker-needs-no-two-letters), which holds Tepung's carton too, and the answer draws the
    // list again: an option held from the first page leaves the document under the read (the 2026-12-31 full run's
    // red, *element is not in the document*) or the click. Typed key by key, every prefix was an answer of its own.
    // So: the answer's count first, then every option found afresh.
    await fillIn(input, "karton");
    await waitFor(() => expect(within(dialog).getAllByRole("option")).toHaveLength(2));
    await waitFor(() => expect(within(dialog).getByTestId("product-select-option-SL-03-ANG-004")).toBeVisible());
    await expect(within(dialog).getByTestId("product-select-option-SL-03-ANG-004")).toHaveTextContent("Toko Anggrek");
    await waitFor(() => expect(within(dialog).getByTestId("product-select-option-SL-03-ANG-002")).toBeVisible());
    await expect(within(dialog).queryByTestId("product-select-option-SL-03-ANG-006")).toBeNull();
    await userEvent.click(within(dialog).getByTestId("product-select-option-SL-03-ANG-004"));

    await waitFor(() => expect(within(dialog).getByTestId("opname-found-submit")).toBeEnabled());
    await userEvent.click(within(dialog).getByTestId("opname-found-submit"));
    await toastSays("Tepung Terigu Serbaguna 1kg — Karton added to A-01-1");
  },
};

// ON A PHONE it is a drawer (a-phones-dialog-is-a-drawer), and its product is picked from a drawer of its own
// (a-phones-pickers-are-drawers).
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1504");

    await userEvent.click(canvas.getByTestId("opname-count-add-found"));
    const sheet = await screen.findByTestId("opname-found-dialog");
    await waitFor(() => expect(sheet).toBeVisible());
    await userEvent.click(within(sheet).getByTestId("product-select"));
    const products = await screen.findByTestId("product-select-sheet");
    await waitFor(() => expect(products).toBeVisible());
    await userEvent.click(await within(products).findByTestId("product-select-option-SL-03-ANG-004", {}, { timeout: 5000 }));
    await waitFor(() => expect(within(sheet).getByTestId("opname-found-submit")).toBeEnabled());
  },
};

/** THE DIALOG GIVES THE FOCUS BACK TO ITS BUTTON — every time (#246). */
export const GivesTheFocusBack: Story = {
  name: "Gives the focus back",
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1504");
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("opname-count-add-found"));
  },
};
