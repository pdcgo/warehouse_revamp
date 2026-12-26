import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { boxFiguresSayTheirTone } from "../../../features/inventory/boxStatStory";
import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  ACCEPT_META,
  B_02_1,
  broken,
  confirmAccept,
  count,
  dismissConfirm,
  expectAccept,
  fillIn,
  KAOS,
  KAOS_LINE,
  lineOf,
  loaded,
  missing,
  openConfirm,
  place,
  PUTIH,
  PUTIH_LINE,
  TOPI,
  TOPI_LINE,
} from "./kit";

// ACCEPT RETURN — a line's count: what came back missing or broken, what the line comes to under Dipesan, the one note
// once something is broken or missing, and never more than the line.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Count",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A SHORT AND BROKEN PARCEL (a-short-return-is-missing-at-the-door, a-broken-returned-unit-is-thrown-away-at-the-door):
 * one Kaos torn, the Putih not in the box. The torn one is thrown away, the Putih is missing, and both are the selling
 * team's — named on the order's note for customer service. Only the good units are racked.
 */
export const AShortAndBrokenParcel: Story = {
  name: "Short and broken",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await broken(canvasElement, KAOS, "1");
    await waitFor(() => expect(kaos.getByTestId(`accept-good-${KAOS}`)).toHaveTextContent("1"));
    await expect(kaos.getByTestId(`accept-broken-count-${KAOS}`)).toHaveTextContent("1");

    // Kurang typed, Diterima follows it (received-and-missing-set-each-other).
    const putih = await lineOf(canvasElement, PUTIH);
    await missing(canvasElement, PUTIH, "1");
    await waitFor(() => expect(putih.getByTestId(`accept-received-${PUTIH}`)).toHaveValue("0"));
    await expect(putih.getByTestId(`accept-good-${PUTIH}`)).toHaveTextContent("0");
    // Nothing good on the line — nothing to rack, and nothing holding Accept.
    await expect(putih.getByTestId(`accept-nothing-to-place-${PUTIH}`)).toBeInTheDocument();
    await expect(putih.getByTestId(`accept-balanced-${PUTIH}`)).toHaveTextContent("Nothing to place");

    await place(canvasElement, KAOS, 0, A_01_1);
    await place(canvasElement, TOPI, 0, B_02_1);

    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-ready-line-ready")).toBeInTheDocument());
    // Done, with something broken and missing — the warning tone.
    await expect(canvas.getByTestId("accept-return-count")).toHaveAttribute("data-tone", "warning");

    // The cards on top move as the crew types: 3 in the parcel of 4, 2 good onto their racks, 1 broken — thrown away —
    // and 1 missing; whose they are is the confirm's.
    await expect(canvas.getByTestId("return-accept-stat-received-value")).toHaveTextContent("3 pcs");
    await expect(canvas.getByTestId("return-accept-stat-good-value")).toHaveTextContent("2 pcs");
    await expect(canvas.getByTestId("return-accept-summary-racks")).toHaveTextContent("A-01-1 × 1 · B-02-1 × 1");
    await expect(canvas.getByTestId("return-accept-stat-broken-value")).toHaveTextContent("1 pc");
    await expect(canvas.getByTestId("return-accept-stat-broken")).toHaveTextContent("thrown away");
    await expect(canvas.getByTestId("return-accept-stat-missing-value")).toHaveTextContent("1 pc");
    // Each outcome has some: Baik green, Rusak red, Kurang amber (a-box-cards-figure-is-coloured-when-there-is-one).
    await boxFiguresSayTheirTone(canvasElement, "return-accept", ["good", "broken", "missing"]);

    const confirm = await openConfirm(canvasElement);
    await expect(confirm.getByTestId("accept-confirm-good")).toHaveTextContent("2 pcs");
    await expect(confirm.getByTestId("accept-confirm-broken")).toHaveTextContent("1 pcs");
    await expect(confirm.getByTestId("accept-confirm-missing")).toHaveTextContent("1 pcs");
    await expect(confirm.getByTestId("return-accept-confirm-borne")).toHaveTextContent(
      "2 units are borne by Toko Melati, not this warehouse",
    );
    await dismissConfirm();

    await confirmAccept(canvasElement);

    await waitFor(() =>
      expect(returnAcceptScenario.last?.lines).toEqual([
        { orderItemId: KAOS_LINE, broken: 1, missing: 0, note: "", placements: [{ rackId: A_01_1, quantity: 1 }] },
        { orderItemId: PUTIH_LINE, broken: 0, missing: 1, note: "", placements: [] },
        { orderItemId: TOPI_LINE, broken: 0, missing: 0, note: "", placements: [{ rackId: B_02_1, quantity: 1 }] },
      ]),
    );
  },
};

/**
 * ONE NOTE FOR A LINE'S BROKEN AND MISSING UNITS (a-return-door-row-carries-an-optional-note): a whole line has none; once
 * something is broken or missing the line says there is no note yet, and its button opens the form. Broken AND missing
 * are one block still, counted together. Optional, trimmed, sent with the line.
 */
export const ABrokenLineTakesANote: Story = {
  name: "One note for a line's problems",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    const block = `accept-problem-block-${KAOS}`;
    await expect(kaos.queryByTestId(block)).toBeNull();

    // One of the two is not in the parcel, and the other is torn.
    await missing(canvasElement, KAOS, "1");
    await waitFor(() => expect(kaos.getByTestId(block)).toHaveTextContent("Missing"));
    await broken(canvasElement, KAOS, "1");
    await waitFor(() => expect(kaos.getByTestId(block)).toHaveTextContent("Broken and Missing"));
    await expect(kaos.getByTestId(block)).toHaveTextContent("2 pcs");
    await expect(kaos.getByTestId(block)).toHaveTextContent("No note yet.");
    // Never a block each.
    await expect(kaos.queryByTestId(`accept-broken-block-${KAOS}`)).toBeNull();
    await expect(kaos.queryByTestId(`accept-missing-block-${KAOS}`)).toBeNull();

    await userEvent.click(kaos.getByTestId(`${block}-edit`));
    const dialog = await screen.findByTestId(`${block}-dialog`, {}, { timeout: 3000 });
    await layerHears(dialog);
    await fillIn(screen.getByTestId(`accept-problem-note-${KAOS}`), " sobek di jahitan ");
    await userEvent.click(screen.getByTestId(`${block}-save`));
    await waitFor(() => expect(kaos.getByTestId(block)).toHaveTextContent("sobek di jahitan"));

    // Missing on the Putih with no note — a blank note is fine.
    await missing(canvasElement, PUTIH, "1");

    await place(canvasElement, TOPI, 0, B_02_1);
    await confirmAccept(canvasElement);

    await waitFor(() =>
      expect(returnAcceptScenario.last?.lines.map((l) => [l.orderItemId, l.note])).toEqual([
        [KAOS_LINE, "sobek di jahitan"],
        [PUTIH_LINE, ""],
        [TOPI_LINE, ""],
      ]),
    );
  },
};

/** NEVER MORE THAN WAS ORDERED: 3 of the 2 Kaos is said on the line, in the header's error tone, and Accept holds. */
export const NeverMoreThanTheLine: Story = {
  name: "Never above the line",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await count(canvasElement, KAOS, "3");

    const over = await kaos.findByTestId(`accept-over-${KAOS}`);
    await expect(over).toHaveTextContent("1 more than ordered");
    // A return's own words: there is no line for the selling team to edit.
    await expect(over).toHaveTextContent("no more can come back than was ordered");
    // The ready line names the count, not the racks.
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("accept-return-count")).toHaveAttribute("data-tone", "error");
    await expect(canvas.getByTestId(`accept-ready-line-missing-line-${KAOS}`)).toHaveTextContent(
      "a count that fits · Kaos Polos Hitam — M",
    );

    await place(canvasElement, PUTIH, 0, A_01_2);
    await place(canvasElement, TOPI, 0, B_02_1);
    await expectAccept(canvasElement, false);

    // Back to the line's size, on its rack — the count is the line's again.
    await count(canvasElement, KAOS, "2");
    await waitFor(() => expect(kaos.queryByTestId(`accept-over-${KAOS}`)).toBeNull());
    await place(canvasElement, KAOS, 0, A_01_1);
    await expectAccept(canvasElement, true);
  },
};
