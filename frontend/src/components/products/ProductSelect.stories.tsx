import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Dialog, Portal, Text } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { products } from "../../../.storybook/fixtures";
import { asRole } from "../../../.storybook/sessionScenario";
import { allProducts } from "../../../.storybook/productStub";
import { heldHere, warehouseProductSearchScenario } from "../../../.storybook/warehouseProductSearchStub";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { nextFrame } from "../chrome/rowMenuStory";
import { searchFor } from "../pickers/serverSearchStory";
import { ProductSelect, type PickedProduct, description } from "./ProductSelect";

const meta = {
  title: "Components/Products/ProductSelect",
  component: ProductSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { teamId: 11n, onChange: fn() },
} satisfies Meta<typeof ProductSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TeamCatalogue: Story = {};

// "all" scope discovers products across EVERY team (ProductDiscover, #110) rather than searching
// this team's catalogue. The team id then only authorizes the request.
export const CrossTeamDiscovery: Story = { args: { scope: "all" } };

export const Disabled: Story = { args: { disabled: true } };

// ONE LETTER IS A SEARCH (a-product-picker-needs-no-two-letters) — no two-letter minimum: "o" narrows the list to Kopi
// alone. (With NOTHING typed it lists the first page — below.) The letter is one the first page does not hold all through:
// team 11's two products both hold a "k" (SKU-…), so the answer to "k" read the same as the first page — the story could
// not tell the search had run, and read "No products found" while the answer was on its way.
export const OneLetterSearches: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "o");

    await expect(screen.getAllByRole("option")).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId(`product-select-option-${products[0]!.productCode}`)).toBeVisible());
    await expect(screen.queryByTestId("product-select-none")).toBeNull();
  },
};

export const SearchesByNameOrProductCode: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const option = () => screen.getByTestId(`product-select-option-${products[0]!.productCode}`);

    await userEvent.click(input);
    await searchFor(input, "kopi");
    await waitFor(() => expect(option()).toBeVisible());

    // Each option reads "sku" over "name", so two similarly-named variants stay distinguishable.
    await expect(option()).toHaveTextContent(products[0]!.productCode);
    await expect(option()).toHaveTextContent(products[0]!.name);
  },
};

// The "team" scope searches only THIS team's catalogue. Product 73 belongs to another team, so it
// must not appear here — while the cross-team story below finds it.
export const TeamScopeExcludesOtherTeamsProducts: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await userEvent.type(input, "gula");

    await expect(await screen.findByText("No products found")).toBeInTheDocument();
  },
};

export const AllScopeFindsOtherTeamsProducts: Story = {
  args: { scope: "all" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "gula");

    await waitFor(() => expect(screen.getByTestId(`product-select-option-${products[2]!.productCode}`)).toBeVisible());
  },
};

// It emits the WHOLE PickedProduct, not just an id — the caller snapshots sku and name onto the
// order line, because those are what was ordered and must not change when the catalogue does (#67).
// Price is deliberately absent: a product has no catalogue price, so the buyer-paid unit price is
// typed on the line itself.
export const EmitsTheSnapshotNotJustAnId: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const option = () => screen.getByTestId(`product-select-option-${products[1]!.productCode}`);

    await userEvent.click(input);
    await searchFor(input, "teh");

    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());

    await expect(args.onChange).toHaveBeenCalledWith({
      id: products[1]!.id,
      productCode: products[1]!.productCode,
      name: products[1]!.name,
    });
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [picked, setPicked] = useState<PickedProduct | null>(null);

    return (
      <>
        <ProductSelect {...args} value={picked?.id} onChange={setPicked} />
        <Text mt="3" fontSize="sm" data-testid="picked">
          {picked ? `${picked.productCode} — ${picked.name}` : "(nothing picked)"}
        </Text>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const option = () => screen.getByTestId(`product-select-option-${products[0]!.productCode}`);

    await userEvent.click(input);
    await searchFor(input, "kopi");

    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());

    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent(products[0]!.name));

    // The picked product must also stay READABLE in the field — the half that broke in
    // SupplierSelect. This picker searches SERVER-side, so on selection the label is written back
    // into the input and searched for; the guard is that the field still shows it afterwards.
    await waitFor(() =>
      expect(input).toHaveValue(`${products[0]!.productCode} — ${products[0]!.name}`),
    );
  },
};

// THE × EMPTIES IT (owner: *"produk close ablenya tidak hilang saat produknya sudah close"*): it says `null` to a caller
// holding the value, the caller lets go, and the × goes with the product. Swallowed, the field was put back to the old
// product and the × stayed.
export const TheClearEmptiesIt: Story = {
  name: "The × empties it",
  render: (args) => {
    const [picked, setPicked] = useState<PickedProduct | null>(null);

    return (
      <>
        <ProductSelect {...args} value={picked?.id ?? 0n} onChange={setPicked} />
        <Text mt="3" fontSize="sm" data-testid="picked">
          {picked ? picked.name : "(nothing picked)"}
        </Text>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const clear = canvas.getByTestId("product-select-clear");
    const option = () => screen.getByTestId(`product-select-option-${products[0]!.productCode}`);
    await expect(clear).not.toBeVisible();

    await userEvent.click(input);
    await searchFor(input, "kopi");
    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());
    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent(products[0]!.name));
    await waitFor(() => expect(clear).toBeVisible());

    // The caller heard `null` and let go — the line under it says so.
    await userEvent.click(clear);
    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent("(nothing picked)"));
    await waitFor(() => expect(clear).not.toBeVisible());
    await expect(input).toHaveValue("");
  },
};

// INSIDE A MODAL DIALOG the list must not portal: a portalled listbox lands outside the dialog, where the modal makes it
// inert. `portalled={false}` renders it inline, so it opens and takes a click (the stock count's found-product dialog).
export const InsideADialog: Story = {
  args: { portalled: false, scope: "all" },
  render: (args) => (
    <Dialog.Root open>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="product-select-dialog">
            <Dialog.Body p="6">
              <ProductSelect {...args} />
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  ),
  play: async ({ args }) => {
    const dialog = await screen.findByTestId("product-select-dialog");
    await waitFor(() => expect(dialog).toBeVisible());

    const input = within(dialog).getByRole("combobox");
    await userEvent.click(input);
    // The option is INSIDE the dialog, not portalled out of it.
    await searchFor(input, "kopi", () => within(dialog).getAllByRole("option"));
    const option = () => within(dialog).getByTestId(`product-select-option-${products[0]!.productCode}`);
    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());
    await waitFor(() => expect(args.onChange).toHaveBeenCalled());
  },
};

// OPENED WITH NOTHING TYPED IT LISTS THE CATALOGUE'S FIRST PAGE — and OPENED AGAIN AFTER A PICK it lists it again, the
// picked product among them, not the one picked alone (owner: *"semua combobox kalau sudah select opsinya munculkan semua
// saat dibuka kembali, selalu bermasalah jika hanya menampilkan satu"*, a-search-select-reopens-whole).
export const AReopenedPickerShowsTheList: Story = {
  render: (args) => {
    const [value, setValue] = useState<bigint | undefined>(undefined);

    return <ProductSelect {...args} value={value} onChange={(p) => setValue(p?.id)} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(1), { timeout: 4000 });
    const browsed = screen.getAllByRole("option").length;

    await searchFor(input, "kopi");
    const option = () => screen.getByTestId(`product-select-option-${products[0]!.productCode}`);
    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());
    await waitFor(() => expect(input).toHaveValue(`${products[0]!.productCode} — ${products[0]!.name}`));

    await userEvent.click(input);
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThanOrEqual(browsed), { timeout: 4000 });
    await expect(screen.getByTestId(`product-select-option-${products[0]!.productCode}`)).toBeInTheDocument();
  },
};

// ── The WAREHOUSE scope (a-warehouse-picks-only-what-it-has-held) ──────────────────────────────────────────────────────
//
// What a warehouse screen picks from — Report Found, a count's product plan and its found: ONLY the products with a batch
// in THIS warehouse, any team's, at 0 or not (WarehouseProductSearch). teamId is the warehouse, Gudang Pusat (11). Its
// batch registers (foundRequestFixtures, opnameFixtures) hold Beras (74, Toko Melati), Gula Pasir (73, Toko Kenanga) and
// four of Toko Anggrek's (700–703, two of them at 0) — and no Kopi Arabika, which is in the catalogue all the same.

export const WarehouseScope: Story = {
  args: { scope: "warehouse" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "gula");

    // Each option names its OWNER — a warehouse holds several teams' goods, and two teams' same-named products are two.
    const option = () => screen.getByTestId(`product-select-option-${products[2]!.productCode}`);
    await waitFor(() => expect(option()).toBeVisible());
    await expect(option()).toHaveTextContent("Gula Pasir 1kg · Toko Kenanga");
  },
};

// A WAREHOUSE'S PICKER NEEDS NO TWO LETTERS EITHER (a-product-picker-needs-no-two-letters) — opened with nothing typed it
// lists its first page: what this warehouse has held, by name, and nothing it has not (Kopi Arabika was never here). It
// asks with nothing typed, and ONE letter is a search that narrows the page to what holds it. No "type two letters" hint,
// no ⚠ mark, never "No products found" while there is something held.
export const WarehouseScopeOpensOnItsFirstPage: Story = {
  name: "Warehouse, opened on its first page",
  args: { scope: "warehouse" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    // What the stub serves: this warehouse's held set, by name then code, ten to a page.
    const held = heldHere(11n);
    const byName = allProducts()
      .filter((p) => held.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name) || a.productCode.localeCompare(b.productCode));
    const optionIds = () => screen.getAllByRole("option").map((o) => o.getAttribute("data-testid"));
    const testIdsOf = (rows: typeof byName) => rows.slice(0, 10).map((p) => `product-select-option-${p.productCode}`);

    await userEvent.click(input);
    await waitFor(() => expect(optionIds()).toEqual(testIdsOf(byName)));
    await expect(screen.getByTestId(`product-select-option-${products[2]!.productCode}`)).toBeVisible();
    await expect(screen.queryByTestId(`product-select-option-${products[0]!.productCode}`)).toBeNull();
    await expect(screen.queryByTestId("not-implemented-warehouseOpensEmpty")).toBeNull();
    await expect(screen.queryByTestId("product-select-none")).toBeNull();
    // It asked with nothing typed — the newest term the stub was sent.
    await expect(warehouseProductSearchScenario.terms.at(-1)).toBe("");

    // One letter: the page narrows to the held products whose name or code holds it.
    await userEvent.type(input, "u", { delay: 20 });
    const withU = byName.filter((p) => p.name.toLowerCase().includes("u") || p.productCode.toLowerCase().includes("u"));
    await expect(withU.length).toBeLessThan(byName.length);
    await waitFor(() => expect(optionIds()).toEqual(testIdsOf(withU)));
    await expect(warehouseProductSearchScenario.terms.at(-1)).toBe("u");
  },
};

// A product this warehouse NEVER had is not offered, however well it matches: "gula" matches Gula Pasir, held here, and
// two of Toko Anggrek's — Gula Merah's carton and the Paket Sembako that names Gula — which never were. A found or a count
// of those would be refused anyway (a-found-never-stocked-here-is-refused-at-the-report).
export const WarehouseScopeNeverOffersWhatWasNeverHere: Story = {
  args: { scope: "warehouse" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "gula");

    // The answer is in — every option names the word — and the held one is the only one.
    await expect(screen.getAllByRole("option")).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId(`product-select-option-${products[2]!.productCode}`)).toBeVisible());
    await expect(screen.queryByTestId("product-select-option-SL-03-ANG-005")).toBeNull();
    await expect(screen.queryByTestId("product-select-option-SL-03-ANG-006")).toBeNull();
  },
};

// Held at 0 is still held: "karton" matches 22 of Toko Anggrek's products, and the two with a batch here — both emptied
// since — are the two offered.
export const WarehouseScopeFindsWhatIsHeldAtZero: Story = {
  args: { scope: "warehouse" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "karton");

    await expect(screen.getAllByRole("option")).toHaveLength(2);
    await waitFor(() => expect(screen.getByTestId("product-select-option-SL-03-ANG-002")).toBeVisible());
    await waitFor(() => expect(screen.getByTestId("product-select-option-SL-03-ANG-004")).toBeVisible());
    // Gula Merah's carton is in the catalogue, never here.
    await expect(screen.queryByTestId("product-select-option-SL-03-ANG-006")).toBeNull();
  },
};

// An ARCHIVED product this warehouse holds is still offered, labelled (an-archived-product-held-here-can-be-picked): Toko
// Anggrek archived the old 2L pack, but its batch is here, so a unit found of it can be reported and a count planned on it.
// The live 2L beside it carries no label.
export const WarehouseScopeOffersAnArchivedProductHeldHere: Story = {
  args: { scope: "warehouse" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "minyak goreng sawit 2l");

    await waitFor(() => expect(screen.getByTestId("product-select-option-SL-03-ANG-001-L")).toBeVisible());
    await expect(screen.getByTestId("product-select-archived-SL-03-ANG-001-L")).toHaveTextContent("Archived");
    await expect(screen.queryByTestId("product-select-archived-SL-03-ANG-001")).toBeNull();
  },
};

// EACH OPTION SHOWS ITS PICTURE (a-product-option-shows-its-picture) — Beras carries a cover, read for the warehouse's
// options in one ProductByIds; a product with none keeps the package placeholder.
export const AnOptionShowsItsPicture: Story = {
  name: "Option picture",
  args: { scope: "warehouse" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "beras");

    const option = () => screen.getByTestId(`product-select-option-${products[3]!.productCode}`);
    await waitFor(() => expect(option()).toBeVisible());
    await waitFor(() =>
      expect(within(option()).getByTestId(`product-select-image-${products[3]!.productCode}`)).toHaveAttribute(
        "src",
        expect.stringMatching(/^data:image/),
      ),
    );
  },
};

// It emits the same snapshot as the other scopes — the owner is shown, not frozen onto the line.
export const WarehouseScopeEmitsTheSnapshot: Story = {
  args: { scope: "warehouse" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await searchFor(input, "beras");

    const option = () => screen.getByTestId(`product-select-option-${products[3]!.productCode}`);
    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());

    await expect(args.onChange).toHaveBeenCalledWith({
      id: products[3]!.id,
      productCode: products[3]!.productCode,
      name: products[3]!.name,
    });
  },
};

// The policy is the warehouse's: a selling role is refused (the stub checks it, as the server does), and the picker
// shows nothing rather than another team's catalogue. A seller picks through the "all" scope.
export const WarehouseScopeRefusesASellingRole: Story = {
  args: { scope: "warehouse" },
  beforeEach: asRole(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const refusedBefore = warehouseProductSearchScenario.refused;

    await userEvent.click(input);
    await userEvent.type(input, "gula", { delay: 20 });

    // The stub turned the search away — the picker asked, and shows nothing.
    await waitFor(() => expect(warehouseProductSearchScenario.refused).toBeGreaterThan(refusedBefore));
    await expect(await screen.findByText("No products found")).toBeInTheDocument();
    await expect(screen.queryByTestId(`product-select-option-${products[2]!.productCode}`)).toBeNull();
  },
};

// ON A PHONE, WITH `sheetTitle`, IT IS A DRAWER (a-phones-pickers-are-drawers) — the same search, asked of the server; the
// field shows the product's name once picked.
export const OnAPhoneADrawer: Story = {
  name: "On a phone, a drawer",
  globals: { viewport: { value: "mobile1" } },
  args: { sheetTitle: "Product", onChange: fn() },
  play: async ({ args, canvasElement }) => {
    const field = within(canvasElement).getByTestId("product-select");
    await userEvent.click(field);

    const sheet = await screen.findByTestId("product-select-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(sheet).toHaveTextContent("Product");
    const wanted = products[0]!;
    // The drawer's rows are buttons, read afresh: its search's answer draws them again (a spinner in between).
    const rows = () => within(sheet).getAllByTestId(/^product-select-option-/);
    const option = () => within(sheet).getByTestId(`product-select-option-${wanted.productCode}`);
    await searchFor(within(sheet).getByTestId("product-select-search"), wanted.productCode, rows);
    await waitFor(() => expect(option()).toHaveTextContent(wanted.name));
    await userEvent.click(option());

    await expect(args.onChange).toHaveBeenCalledWith({ id: wanted.id, productCode: wanted.productCode, name: wanted.name });
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("product-select-sheet")).toBeNull());
  },
};
