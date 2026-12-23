import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { boxFiguresSayTheirTone } from "../../../features/inventory/boxStatStory";
import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  accept,
  ACCEPT_META,
  B_02_1,
  confirmSummary,
  dismissConfirm,
  KAOS,
  lineOf,
  loaded,
  pickRack,
  PUTIH,
  submitButton,
  TOPI,
  typeInto,
} from "./kit";

// ACCEPT RETURN — a line's count: what came back missing or broken, what the line comes to under Dipesan, the note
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
 * team's — named on the order's note for customer service. Only the sound units are racked.
 */
export const AShortAndBrokenParcel: Story = {
  name: "Short and broken",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await typeInto(kaos.getByTestId(`return-accept-broken-${KAOS}`), "1");
    await waitFor(() => expect(kaos.getByTestId(`return-accept-sound-${KAOS}`)).toHaveTextContent("1"));
    await expect(kaos.getByTestId(`return-accept-thrown-${KAOS}`)).toHaveTextContent("1");

    const putih = await lineOf(canvasElement, PUTIH);
    await typeInto(putih.getByTestId(`return-accept-missing-${PUTIH}`), "1");
    await waitFor(() => expect(putih.getByTestId(`return-accept-sound-${PUTIH}`)).toHaveTextContent("0"));
    // Nothing sound on the line — nothing to rack, and nothing holding Accept.
    await expect(putih.getByTestId(`return-accept-nothing-to-place-${PUTIH}`)).toBeInTheDocument();
    await expect(putih.getByTestId(`return-accept-balanced-${PUTIH}`)).toHaveTextContent("Nothing to place");

    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, TOPI, 0, B_02_1);

    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("return-accept-ready")).toBeInTheDocument());
    // Done, with something broken and missing — the warning tone.
    await expect(canvas.getByTestId("return-accept-count")).toHaveAttribute("data-tone", "warning");

    // The cards on top move as the crew types: 3 in the parcel of 4, 2 sound onto their racks, 1 broken — thrown away —
    // and 1 missing; whose they are is the confirm's.
    await expect(canvas.getByTestId("return-accept-stat-received-value")).toHaveTextContent("3 pcs");
    await expect(canvas.getByTestId("return-accept-stat-good-value")).toHaveTextContent("2 pcs");
    await expect(canvas.getByTestId("return-accept-summary-racks")).toHaveTextContent("A-01-1 × 1 · B-02-1 × 1");
    await expect(canvas.getByTestId("return-accept-stat-broken-value")).toHaveTextContent("1 pc");
    await expect(canvas.getByTestId("return-accept-stat-broken")).toHaveTextContent("thrown away");
    await expect(canvas.getByTestId("return-accept-stat-missing-value")).toHaveTextContent("1 pc");
    // Each outcome has some: Baik green, Rusak red, Kurang amber (a-box-cards-figure-is-coloured-when-there-is-one).
    await boxFiguresSayTheirTone(canvasElement, "return-accept", ["good", "broken", "missing"]);

    const summary = await confirmSummary(canvasElement);
    await expect(summary.getByTestId("return-accept-confirm-sound")).toHaveTextContent("2 pcs");
    await expect(summary.getByTestId("return-accept-confirm-thrown")).toHaveTextContent("1 pcs");
    await expect(summary.getByTestId("return-accept-confirm-missing")).toHaveTextContent("1 pcs");
    await expect(summary.getByTestId("return-accept-confirm-borne")).toHaveTextContent(
      "2 units are borne by Toko Melati, not this warehouse",
    );
    await dismissConfirm();

    await accept(canvasElement);

    await waitFor(() =>
      expect(returnAcceptScenario.last?.lines).toEqual([
        { orderItemId: KAOS, broken: 1, missing: 0, note: "", placements: [{ rackId: A_01_1, quantity: 1 }] },
        { orderItemId: PUTIH, broken: 0, missing: 1, note: "", placements: [] },
        { orderItemId: TOPI, broken: 0, missing: 0, note: "", placements: [{ rackId: B_02_1, quantity: 1 }] },
      ]),
    );
  },
};

/**
 * A BROKEN LINE TAKES A NOTE (a-return-door-row-carries-an-optional-note): a whole line has no note field; once something
 * is broken or missing it has one — optional, trimmed, sent with the line — and it goes again with the count.
 */
export const ABrokenLineTakesANote: Story = {
  name: "Note once broken",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await expect(kaos.queryByTestId(`return-accept-note-${KAOS}`)).toBeNull();

    await typeInto(kaos.getByTestId(`return-accept-broken-${KAOS}`), "1");
    const note = await kaos.findByTestId(`return-accept-note-${KAOS}`);
    await userEvent.type(note, " sobek di jahitan ", { delay: 20 });

    // Missing on the Putih with no note — a blank note is fine.
    const putih = await lineOf(canvasElement, PUTIH);
    await typeInto(putih.getByTestId(`return-accept-missing-${PUTIH}`), "1");
    await expect(await putih.findByTestId(`return-accept-note-${PUTIH}`)).toHaveValue("");

    await pickRack(canvasElement, KAOS, 0, A_01_1);
    await pickRack(canvasElement, TOPI, 0, B_02_1);
    await accept(canvasElement);

    await waitFor(() =>
      expect(returnAcceptScenario.last?.lines.map((l) => [l.orderItemId, l.note])).toEqual([
        [KAOS, "sobek di jahitan"],
        [PUTIH, ""],
        [TOPI, ""],
      ]),
    );
  },
};

/** SOUND IS NEVER NEGATIVE: broken + missing above the line is said on it, its figures read —, and Accept holds. */
export const BrokenAndMissingNeverExceedTheLine: Story = {
  name: "Never above the line",
  play: async ({ canvasElement }) => {
    const kaos = await lineOf(canvasElement, KAOS);
    await typeInto(kaos.getByTestId(`return-accept-missing-${KAOS}`), "2");
    await typeInto(kaos.getByTestId(`return-accept-broken-${KAOS}`), "1");

    await expect(await kaos.findByTestId(`return-accept-over-${KAOS}`)).toHaveTextContent("more than the 2 ordered");
    await expect(kaos.getByTestId(`return-accept-sound-${KAOS}`)).toHaveTextContent("—");
    await expect(kaos.getByTestId(`return-accept-unbalanced-${KAOS}`)).toHaveTextContent("Fix the count first");
    // Above the line is the error tone in the header, and the ready line names the count, not the racks.
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("return-accept-count")).toHaveAttribute("data-tone", "error");
    await expect(canvas.getByTestId(`return-accept-ready-line-missing-line-${KAOS}`)).toHaveTextContent(
      "a count that fits · Kaos Polos Hitam — M",
    );

    await pickRack(canvasElement, PUTIH, 0, A_01_2);
    await pickRack(canvasElement, TOPI, 0, B_02_1);
    await expect(await submitButton(canvasElement)).toBeDisabled();

    // Back to the line's size — the count is the line's again.
    await typeInto(kaos.getByTestId(`return-accept-broken-${KAOS}`), "0");
    await waitFor(() => expect(kaos.queryByTestId(`return-accept-over-${KAOS}`)).toBeNull());
    await expect(kaos.getByTestId(`return-accept-sound-${KAOS}`)).toHaveTextContent("0");
    await expect(await submitButton(canvasElement)).toBeEnabled();
  },
};
