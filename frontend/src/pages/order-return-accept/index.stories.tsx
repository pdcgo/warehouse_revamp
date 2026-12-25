import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { boxFiguresSayTheirTone } from "../../features/inventory/boxStatStory";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { ACCEPT_META, KAOS, ORDER, expectAccept, lineOf, loaded, partsAreSections } from "./stories/kit";

// THE RETURN ACCEPT WITH ITS STOCK HALF (inventory/return_decision.md the-return-accept-page-is-accepted, and
// order/context_decision.md only-the-return-warehouse-accepts-a-return), at `/inventories/returns/:orderId/accept` — on the
// body every box is counted in on (terima-retur-is-terimas-own-body): per line what it is and what it comes to · what came
// back · where it goes; the return's info and the courier's charge beside the lines from `xl`; the confirm says the count.
//
// The screen as it opens: Default and Mobile sit FIRST, straight under Accept. The same title also holds the folders below,
// one file each in ./stories, grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Accept     Terima — what it waits for, the ready line and where it takes you, the confirm's count, a refusal
//   Count      a line's count — missing and broken, what it comes to, the one note, never above the line
//   PutAway    a line's good units onto racks — the racks they were taken from, a split takes its share
//   Relabel    a borrowed line — the own code to print, the labels printed once accepted
//   Charge     the courier's charge at the door — its note optional
//   Refused    not this warehouse's to accept — where it goes, the return, a team with no return warehouse
//   FromRetur  Retur's Receive a Return opens the page, and Back is Retur again
//   Renders    a key renders only the card it is typed in
//
// What every accept page shares — the counts, the notes' dialogs, a rack once per line — is pinned by Accept Delivery's
// stories (Restock/Accept); these are what is the return's own.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A WHOLE PARCEL, nothing typed — the common case. Every line opens good at its ordered quantity and asks for a rack;
 * Accept waits until each has one. The browser tab reads the title's words and the order's number, never the buyer
 * (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Accept Return #101" })).toBeInTheDocument();
    await tabTitleIs("Accept Return #101 · PDC Warehouse");

    const kaos = await lineOf(canvasElement, KAOS);
    await expect(kaos.getByText("Kaos Polos Hitam — M")).toBeInTheDocument();
    // Dipesan [2 pcs] — only the pcs highlighted, as Accept Delivery's line (the-pcs-alone-is-highlighted).
    await expect(kaos.getByTestId(`accept-ordered-${KAOS}`)).toHaveTextContent("Ordered");
    await expect(kaos.getByTestId(`accept-ordered-${KAOS}-pcs`)).toHaveTextContent("2 pcs");
    // It opens whole: Diterima at what was ordered, and what the line comes to under it.
    await expect(kaos.getByTestId(`accept-received-${KAOS}`)).toHaveValue("2");
    await expect(kaos.getByTestId(`accept-good-${KAOS}`)).toHaveTextContent("2");
    await expect(kaos.getByTestId(`accept-unbalanced-${KAOS}`)).toHaveTextContent("Choose a placement");
    // The first row follows the good units: the 2 are already in it, only the rack is asked.
    await expect(kaos.getByTestId(`accept-placement-qty-${KAOS}-0`)).toHaveValue("2");
    // No expiry to type: each unit keeps the expiry of the batch it left (a-return-mints-one-batch-per-batch-the-order-took).
    await expect(kaos.queryByTestId(`accept-expiry-${KAOS}`)).toBeNull();

    // The header: none of the 4 good pcs on a rack yet — still placing, so the info tone — and the ready line names the
    // first line to finish, the other two on asking.
    await expect(canvas.getByTestId("accept-return-count")).toHaveTextContent("Placed");
    await expect(canvas.getByTestId("accept-return-count-pcs")).toHaveTextContent("0 of 4 pcs");
    await expect(canvas.getByTestId("accept-return-count")).toHaveAttribute("data-tone", "info");
    await expect(canvas.getByTestId(`accept-ready-line-missing-line-${KAOS}`)).toHaveTextContent(
      "placement · Kaos Polos Hitam — M",
    );
    await expect(canvas.getByTestId("accept-ready-line-missing-more")).toHaveTextContent("+2");
    await expectAccept(canvasElement, false);

    // THE SUMMARY ON TOP — Accept Delivery's five cards (the-return-summary-is-the-restocks-five-cards): 3 products,
    // 4 pcs ordered, all 4 back and good, nothing broken or missing yet — counted from the start, never "not counted
    // yet"; Baik says "into stock" until a rack is picked. No labels card without a borrowed line.
    await expect(canvas.getByTestId("return-accept-stat-products-value")).toHaveTextContent("3");
    await expect(canvas.getByTestId("return-accept-stat-products")).toHaveTextContent("4 pcs ordered");
    await expect(canvas.getByTestId("return-accept-stat-received-value")).toHaveTextContent("4 pcs");
    await expect(canvas.getByTestId("return-accept-stat-received")).toHaveTextContent("of 4 ordered");
    await expect(canvas.getByTestId("return-accept-stat-good-value")).toHaveTextContent("4 pcs");
    await expect(canvas.getByTestId("return-accept-stat-good")).toHaveTextContent("into stock");
    await expect(canvas.queryByTestId("return-accept-summary-racks")).toBeNull();
    await expect(canvas.getByTestId("return-accept-stat-broken-value")).toHaveTextContent("0 pcs");
    await expect(canvas.getByTestId("return-accept-stat-missing-value")).toHaveTextContent("0 pcs");
    await expect(canvas.queryByTestId("return-accept-stat-labels")).toBeNull();
    // The same colouring as Accept Delivery's: Produk is the lead card; Baik's 4 in green, Rusak's and Kurang's 0 plain
    // (a-box-cards-figure-is-coloured-when-there-is-one).
    await expect(canvas.getByTestId("return-accept-stat-products")).toHaveAttribute("data-emphasis", "true");
    await expect(canvas.getByTestId("return-accept-stat-good")).not.toHaveAttribute("data-emphasis");
    await boxFiguresSayTheirTone(canvasElement, "return-accept", ["good"]);
    // It sits over the lines.
    const summary = canvas.getByTestId("return-accept-stats");
    await expect(
      summary.compareDocumentPosition(canvas.getByTestId("accept-lines")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // The info: whose return it is, the parcel it came back in and since when, the order's notes — read only here.
    await expect(canvas.getByTestId("return-accept-info-id")).toHaveTextContent("#101");
    await expect(canvas.getByTestId("return-accept-info-team")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("return-accept-info-receipt")).toHaveTextContent(ORDER.receiptCode);
    await expect(canvas.getByTestId("return-accept-info-courier")).toHaveTextContent("JNE");
    await expect(canvas.getByTestId("return-accept-info-waiting")).toHaveTextContent("Dec 2, 2026");
    const notes = within(canvas.getByTestId("return-accept-info-notes"));
    await expect(notes.queryByRole("textbox")).toBeNull();
    await expect(notes.queryByRole("button", { name: /add/i })).toBeNull();
  },
};

/** THE PHONE — each line a card whose parts are its sections; Accept across the foot. */
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    await partsAreSections(canvasElement, KAOS);
    await expectAccept(canvasElement, false);
  },
};
