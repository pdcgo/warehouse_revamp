import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { boxFiguresSayTheirTone } from "../../features/inventory/boxStatStory";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { ACCEPT_META, KAOS, lineOf, loaded, submitButton } from "./stories/kit";

// THE RETURN ACCEPT WITH ITS STOCK HALF (inventory/return_decision.md the-return-accept-page-is-accepted, and
// order/context_decision.md only-the-return-warehouse-accepts-a-return), at `/inventories/returns/:orderId/accept` — drawn as
// Accept Delivery is (the-return-accept-is-accept-deliverys): per line what it is (with what it comes to under *Dipesan*)
// · what came back (missing, broken — typed; sound — worked out) · where it goes (racks, split like Accept Delivery's);
// the order's info and the courier's ask beside the lines from `xl`; the confirm says the count.
//
// The screen as it opens: Default and Mobile sit FIRST, straight under OrderReturnAccept. The same title also holds the
// folders below, one file each in ./stories, grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Accept     Terima — what it waits for, the ready line and where it takes you, the confirm's count, a refusal
//   Count      a line's count — missing and broken, what it comes to, the note, never above the line
//   PutAway    a line's sound units onto racks — the first row follows, a split takes its share
//   Relabel    a borrowed line — the own code to print, the labels printed once accepted
//   Charge     the courier's ask at the door — its note optional
//   Refused    not this warehouse's to accept — where it goes, the order, a team with no return warehouse
//   FromRetur  Retur's Receive a Return opens the page, and Back is Retur again

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A WHOLE PARCEL, nothing typed — the common case. Every line reads sound at its ordered quantity and asks for a rack;
 * Accept waits until each has one. The browser tab reads the title's words and the order's number, never the buyer
 * (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("return-accept-title")).toHaveTextContent("Accept Return #101");
    await tabTitleIs("Accept Return #101 · PDC Warehouse");

    const kaos = await lineOf(canvasElement, KAOS);
    await expect(kaos.getByText("Kaos Polos Hitam — M")).toBeInTheDocument();
    // Dipesan [2 pcs] — only the pcs highlighted, as Accept Delivery's line (the-pcs-alone-is-highlighted).
    await expect(kaos.getByTestId(`return-accept-ordered-${KAOS}`)).toHaveTextContent("Ordered");
    await expect(kaos.getByTestId(`return-accept-ordered-${KAOS}-pcs`)).toHaveTextContent("2 pcs");
    // What the line comes to sits under it, in its tone.
    await expect(kaos.getByTestId(`return-accept-sound-${KAOS}`)).toHaveTextContent("2");
    await expect(kaos.getByTestId(`return-accept-unbalanced-${KAOS}`)).toHaveTextContent("Choose a rack");
    // The first row follows the sound units: the 2 are already in it, only the rack is asked.
    await expect(kaos.getByTestId(`return-accept-rack-qty-${KAOS}-0`)).toHaveValue("2");

    // The header: none of the 4 sound pcs on a rack yet — still placing, so the info tone — and the ready line names the
    // first line to finish, the other two on asking.
    await expect(canvas.getByTestId("return-accept-count-pcs")).toHaveTextContent("0 of 4 pcs");
    await expect(canvas.getByTestId("return-accept-count")).toHaveAttribute("data-tone", "info");
    const progress = within(canvas.getByTestId("return-accept-progress"));
    await expect(progress.getByTestId(`return-accept-ready-line-missing-line-${KAOS}`)).toHaveTextContent(
      "racks · Kaos Polos Hitam — M",
    );
    await expect(progress.getByTestId("return-accept-ready-line-missing-more")).toHaveTextContent("+2");
    await expect(await submitButton(canvasElement)).toBeDisabled();

    // THE SUMMARY ON TOP — Accept Delivery's five cards (the-return-summary-is-the-restocks-five-cards): 3 products,
    // 4 pcs ordered, all 4 back and sound, nothing broken or missing yet — counted from the start, never "not counted
    // yet"; Baik says "into stock" until a rack is picked. No labels card without a borrowed line, no sentence under them.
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
    await expect(canvas.getByTestId("return-accept-stats")).not.toHaveTextContent("Not counted yet");
    // The same colouring as Accept Delivery's (*"sama pewarnaan pcs nya"*): Produk is the lead card; Baik's 4 in green,
    // Rusak's and Kurang's 0 plain (a-box-cards-figure-is-coloured-when-there-is-one).
    await expect(canvas.getByTestId("return-accept-stat-products")).toHaveAttribute("data-emphasis", "true");
    await expect(canvas.getByTestId("return-accept-stat-good")).not.toHaveAttribute("data-emphasis");
    await boxFiguresSayTheirTone(canvasElement, "return-accept", ["good"]);
    // It sits over the lines.
    const summary = canvas.getByTestId("return-accept-stats");
    await expect(
      summary.compareDocumentPosition(canvas.getByTestId("return-accept-lines")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // The info column: whose it is and the parcel it came back in.
    await expect(canvas.getByTestId("return-accept-info-id")).toHaveTextContent("#101");
    await expect(canvas.getByTestId("return-accept-info-team")).toHaveTextContent("Toko Melati");
  },
};

/** THE PHONE — the one-row header with Accept as its icon, the progress under it, each line a block. */
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    await lineOf(canvasElement, KAOS);
    await expect(await submitButton(canvasElement)).toBeDisabled();
  },
};
