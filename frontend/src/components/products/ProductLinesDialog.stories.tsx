import { useState } from "react";

import { Button } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { ProductLinesDialog, description, type ProductLine } from "./ProductLinesDialog";

const lines: ProductLine[] = [
  { id: "1", productCode: "SKU-KOPI-250", name: "Kopi Arabika 250g", quantity: 3n, totalPrice: 10_000 },
  { id: "2", productCode: "SKU-TEH-100", name: "Teh Melati 100g", quantity: 10n, totalPrice: 55_000 },
  { id: "3", productCode: "SKU-GULA-1K", name: "Gula Pasir 1kg", quantity: 2n, totalPrice: 24_000 },
];

const meta = {
  title: "Components/Products/ProductLinesDialog",
  component: ProductLinesDialog,
  parameters: {
    docs: { description: { component: description } },
  },
  args: {
    lines,
    label: `${lines[0]!.productCode} +${lines.length - 1} more`,
  },
} satisfies Meta<typeof ProductLinesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// The warehouse's inbound queue is a COUNTING job, not an invoice — so the same document renders
// without any money for an audience with no business seeing what the goods cost.
export const Unpriced: Story = {
  args: { showPrices: false },
};

export const LongProductNames: Story = {
  args: {
    lines: lines.map((l) => ({ ...l, name: `${l.name} — kemasan besar isi dua belas botol` })),
  },
};

// It lists EVERY line, including the product the table row already names. A list that started at
// the second product would read as if the first had been left out.
export const ListsEveryLineIncludingTheNamedOne: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("product-lines-more"));

    // Portalled — a table cell clips its overflow, so the popover renders on document.body.
    const table = await screen.findByTestId("product-lines");
    for (const line of lines) {
      await expect(within(table).getByText(line.productCode)).toBeInTheDocument();
    }
  },
};

// The unit price is DERIVED from the line total and openly a rounding: 10.000 over 3 pieces shows
// 3.333 while the line still totals 10.000. People buy in totals (#140), so the total is the truth
// and the per-piece figure is the convenience — the two can look a rupiah apart, honestly.
export const UnitPriceIsARoundingOfTheLineTotal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("product-lines-more"));

    const table = await screen.findByTestId("product-lines");
    const row = within(table).getByText("SKU-KOPI-250").closest("tr")!;

    await expect(within(row).getByText(/3[.,]333/)).toBeInTheDocument();
    await expect(within(row).getByText(/10[.,]000/)).toBeInTheDocument();
  },
};

// The footer totals the GOODS and only the goods — freight is charged on the document, not on a
// line, so adding it here would produce a sum matching nothing on the invoice.
export const TotalsOnlyTheGoods: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("product-lines-more"));

    // 10.000 + 55.000 + 24.000
    await expect(await screen.findByTestId("product-lines-total")).toHaveTextContent(/89[.,]000/);
  },
};

// A table row is usually clickable, so the trigger stops the click: opening the summary must not
// also navigate away from the list it is summarising.
export const TriggerDoesNotBubbleToTheRow: Story = {
  render: (args) => (
    <div
      data-testid="row"
      onClick={() => {
        document.body.setAttribute("data-row-clicked", "yes");
      }}
    >
      <ProductLinesDialog {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    document.body.removeAttribute("data-row-clicked");

    await userEvent.click(canvas.getByTestId("product-lines-more"));

    await expect(await screen.findByTestId("product-lines")).toBeInTheDocument();
    await expect(document.body.getAttribute("data-row-clicked")).toBeNull();
  },
};

// IT OPENS AS A DIALOG (the-product-lines-open-in-a-dialog) — the list in the middle of the screen, titled, closed by its
// ×; it was a popover hanging off the row.
export const ItOpensAsADialog: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-lines-more"));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());

    await expect(dialog).toHaveTextContent("Products");
    await expect(within(dialog).getByTestId("product-lines")).toBeVisible();
  },
};

// WITH THEIR PICTURES — given the team reading them, each line is the product as it is drawn everywhere: its picture, which
// opens big, its name, its SKU to copy (the-restock-list-product-dialog-shows-pictures). A line's click still stays in the
// dialog.
const pictured: ProductLine[] = lines.map((line, i) => ({ ...line, productId: [71n, 72n, 73n][i] }));

export const WithPictures: Story = {
  args: { lines: pictured, showPrices: false, picturesFor: 11n },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-lines-more"));
    const list = await screen.findByTestId("product-lines");
    await waitFor(() => expect(list).toBeVisible());

    await expect(within(list).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Name", "Qty"]);
    for (const line of pictured) {
      const item = within(list).getByTestId(`product-list-item-${line.productId}`);
      await expect(item).toHaveTextContent(line.name);
      await expect(within(item).getByTestId(`product-list-item-sku-${line.productId}`)).toHaveTextContent(line.productCode);
    }
    await expect(list).not.toHaveTextContent("Rp");
  },
};

// …on a phone the same items, the count at each one's right — priced here, as the selling side may ask.
export const WithPicturesOnAPhone: Story = {
  args: { lines: pictured, picturesFor: 11n },
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-lines-more"));
    const list = await screen.findByTestId("product-lines");
    const content = list.closest('[data-part="content"]')!;

    await expect(within(list).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(within(list).getByTestId("product-list-item-71")).toHaveTextContent(/3 × Rp/);
    await expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
  },
};

// ON A PHONE EACH LINE IS A BLOCK (a-phone-reads-each-line-as-a-block) — the name at full width, the SKU and the
// arithmetic under it; no columns. The dialog fits the screen (nothing-runs-past-a-phones-edge).
export const OnAPhoneEachLineIsABlock: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-lines-more"));
    const list = await screen.findByTestId("product-lines");
    const content = list.closest('[data-part="content"]')!;

    await expect(within(list).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(list).toHaveTextContent(/SKU-KOPI-250 · 3 × Rp/);
    await expect(content.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await expect(content.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
  },
};

// TITLED BY ITS RECORD (a-product-dialog-is-titled-by-its-record) — the title says whose lines these are, and two badges
// under it how much: the products and the pieces.
export const TitledByItsRecord: Story = {
  name: "Titled by its record",
  args: { title: "Products of Restock #501", showPrices: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-lines-more"));
    const dialog = await screen.findByTestId("product-lines-dialog");
    await waitFor(() => expect(dialog).toBeVisible());

    await expect(within(dialog).getByTestId("product-lines-title")).toHaveTextContent(/^Products of Restock #501$/);
    await expect(within(dialog).getByTestId("product-lines-size-products")).toHaveTextContent(/^3 products$/);
    await expect(within(dialog).getByTestId("product-lines-size-units")).toHaveTextContent(/^15 pcs$/);
  },
};

// WHOSE LINES THESE ARE — given `identity`, the record's own identity card heads the dialog, over the list
// (a-product-dialog-names-its-record — 🔄 the lists pass a `title` instead: a-product-dialog-is-titled-by-its-record).
export const NamesItsRecord: Story = {
  name: "Names its record",
  args: { identity: <div data-testid="its-identity">Restock #501</div>, showPrices: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-lines-more"));
    const dialog = await screen.findByTestId("product-lines-dialog");
    await waitFor(() => expect(dialog).toBeVisible());

    const identity = within(dialog).getByTestId("its-identity");
    const list = within(dialog).getByTestId("product-lines");
    await expect(identity.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

// THE PRODUCT A SEARCH FOUND THE ROW BY (a-search-marks-what-it-found) — named on the trigger with the matched piece marked;
// a long name is cut, the count after it never is.
export const FoundByASearch: Story = {
  name: "Found by a search",
  args: {
    label: "Teh Melati Kemasan Besar Isi Dua Belas Botol 100g +2 more",
    found: { text: "Teh Melati Kemasan Besar Isi Dua Belas Botol 100g", term: "teh" },
  },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByTestId("product-lines-more");

    await expect(trigger.querySelector("mark")).toHaveTextContent(/^Teh$/);
    await expect(trigger).toHaveTextContent(/\+2 more$/);
    const name = trigger.querySelector("mark")!.parentElement!;
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
  },
};

/** A list whose rows carry no lines: the row's own figure opens it, and the lines are read as it opens. */
function ReadsAsItOpens() {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<ProductLine[]>();

  return (
    <ProductLinesDialog
      lines={read}
      open={open}
      onOpenChange={setOpen}
      // Pressed, the read answers.
      placeholder={
        <Button variant="plain" onClick={() => setRead(lines)} data-testid="reading">
          Reading…
        </Button>
      }
      trigger={
        <Button size="xs" variant="plain" data-testid="units">
          15 pcs
        </Button>
      }
    />
  );
}

// READ AS IT OPENS (an-order-row-opens-the-products-ordered) — the caller's own button opens it and the caller is told; until
// the lines are in, its placeholder stands there and no count of zero is said.
export const ReadAsItIsOpened: Story = {
  name: "Read as it is opened",
  render: () => <ReadsAsItOpens />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("product-lines-more")).toBeNull();
    await userEvent.click(canvas.getByTestId("units"));

    const reading = await screen.findByTestId("reading");
    await waitFor(() => expect(reading).toBeVisible());
    await expect(screen.queryByTestId("product-lines-size")).toBeNull();
    await expect(screen.queryByTestId("product-lines")).toBeNull();

    await userEvent.click(reading);
    await expect(within(await screen.findByTestId("product-lines")).getByText("SKU-GULA-1K")).toBeInTheDocument();
    await expect(screen.getByTestId("product-lines-size-units")).toHaveTextContent("15");
    await expect(screen.queryByTestId("reading")).toBeNull();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("product-lines")).toBeNull());
  },
};
