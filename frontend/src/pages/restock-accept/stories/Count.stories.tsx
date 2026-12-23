import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  ACCEPT_META,
  COFFEE,
  PHOTO,
  RICE,
  count,
  countWhole,
  expectAccept,
  lineOf,
  loaded,
  openProblemNote,
  place,
  saveProblemNote,
  typeCount,
  typeInto,
} from "./kit";

// RESTOCK ACCEPT — a line's middle column: the two numbers typed, what they mean, and the broken units' note and photo
// (no rack — a-restocks-broken-units-are-just-broken-for-now); a line's worth, filled by the system.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Accept/Count",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * a-short-unit-at-the-door-is-missing — MISSING IS WORKED OUT, never typed: 9 in a box of 12 is 3 missing, priced by
 * the system from the line (the-problem-price-is-filled-by-the-system). There is no picker for a kind of problem.
 */
export const MissingIsWorkedOutFromReceived: Story = {
  name: "Missing, worked out",
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    await count(canvasElement, id, "9");
    const line = await lineOf(canvasElement, id);

    await waitFor(() => expect(line.getByTestId(`accept-missing-${id}`)).toHaveTextContent("3"));
    await expect(line.getByTestId(`accept-good-${id}`)).toHaveTextContent("9");
    // The missing units get a block of their own, in the warning tone, apart from any broken
    // (the-broken-and-the-missing-are-blocks-of-their-own).
    const block = line.getByTestId(`accept-missing-block-${id}`);
    await expect(block).toHaveAttribute("data-tone", "warning");
    await expect(block).toHaveTextContent("3 pcs");
    await expect(line.queryByTestId(`accept-broken-block-${id}`)).toBeNull();
    // 3 × the landed price 34.215,69 (400.000 ÷ 12 + 15.000 ÷ 17), the same as a good unit (all-qty-is-every-unit-ordered).
    await expect(line.getByTestId(`accept-missing-value-${id}`)).toHaveTextContent("102.647");
    // The warehouse's optional word on the missing units is info in their block, with Tambah to write it
    // (three-notes-one-writer-each, the-problem-notes-are-info-that-opens-a-dialog).
    await expect(within(block).getByTestId(`accept-missing-block-${id}-empty`)).toHaveTextContent("No note yet.");
    await expect(within(block).getByTestId(`accept-missing-block-${id}-edit`)).toHaveTextContent("Add");
    // …and Kurang, the same count from the other side, says 3 (received-and-missing-set-each-other).
    await expect(line.getByTestId(`accept-missing-input-${id}`)).toHaveAttribute("aria-valuenow", "3");

    // No "broken / lost" picker, and no price field to type.
    await expect(line.queryByTestId(/accept-problem-type/)).toBeNull();
    await expect(line.queryByText(/^lost$/i)).toBeNull();
  },
};

/** accept-refuses-more-than-the-line-says — 13 in a box the line says 12 stops Accept and asks for the selling team. */
export const MoreThanOrderedBlocksAccept: Story = {
  name: "More than ordered",
  play: async ({ canvasElement }) => {
    await countWhole(canvasElement, RICE.productId, A_01_2);

    const id = COFFEE.productId;
    await count(canvasElement, id, "13");
    await place(canvasElement, id, 0, A_01_1);
    const line = await lineOf(canvasElement, id);

    await waitFor(() => expect(line.getByTestId(`accept-over-${id}`)).toBeInTheDocument());
    // Drawn as Tandai Tiba's warning (the-over-count-warns-as-tandai-tiba-does): a title saying how many over, and who
    // adds them.
    await expect(line.getByTestId(`accept-over-${id}`)).toHaveTextContent("1 more than ordered");
    await expect(line.getByTestId(`accept-over-${id}`)).toHaveTextContent(
      "Ask the selling team to add them to the restock first.",
    );
    // At Chakra's sm (owner: *"teks warningnya sepertinya lebih bagus ukuran sm"*): 12px words.
    await expect(getComputedStyle(within(line.getByTestId(`accept-over-${id}`)).getByText("1 more than ordered")).fontSize).toBe(
      "12px",
    );
    await expect(within(canvasElement).getByTestId(`accept-ready-line-missing-line-${id}`)).toHaveTextContent(
      "a count that fits · Kopi Arabika 250g",
    );
    await expectAccept(canvasElement, false);

    // The count goes back to what the line says — Accept presses.
    await typeCount(line.getByTestId(`accept-received-${id}`), "12");
    await waitFor(() => expect(line.queryByTestId(`accept-over-${id}`)).toBeNull());
    await expectAccept(canvasElement, true);
  },
};

/**
 * RUSAK IS OFF WHILE NOTHING IS RECEIVED (owner: *"rusak disabled kalau diterima 0"*, broken-waits-for-something-received)
 * — blank or 0 in Diterima, Rusak cannot be typed; something received, it opens; back to 0, it empties and shuts again.
 */
export const BrokenWaitsForSomethingReceived: Story = {
  name: "Broken off at 0",
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    const line = await lineOf(canvasElement, id);
    const broken = line.getByTestId(`accept-broken-${id}`);

    await expect(broken).toBeDisabled();
    await typeCount(line.getByTestId(`accept-received-${id}`), "0");
    await expect(broken).toBeDisabled();

    await typeCount(line.getByTestId(`accept-received-${id}`), "3");
    await waitFor(() => expect(broken).toBeEnabled());
    await typeCount(broken, "1");
    // The count, and the box emptied below, are drawn by a render React schedules after the key (#429).
    await waitFor(() => expect(line.getByTestId(`accept-broken-count-${id}`)).toHaveTextContent("1"));

    await typeCount(line.getByTestId(`accept-received-${id}`), "0");
    await waitFor(() => expect(broken).toBeDisabled());
    await waitFor(() => expect(broken).toHaveValue(""));
    await expect(line.queryByTestId(`accept-broken-error-${id}`)).toBeNull();
  },
};

/** any-warehouse-member-counts-what-arrived — broken units are among those that arrived: 5 of 3 is invalid. */
export const BrokenAboveReceivedIsInvalid: Story = {
  name: "Broken above received",
  play: async ({ canvasElement }) => {
    await countWhole(canvasElement, RICE.productId, A_01_2);

    const id = COFFEE.productId;
    await count(canvasElement, id, "3", "5");
    const line = await lineOf(canvasElement, id);

    await waitFor(() => expect(line.getByTestId(`accept-broken-error-${id}`)).toBeInTheDocument());
    await expect(line.getByTestId(`accept-good-${id}`)).toHaveTextContent("—");
    await expectAccept(canvasElement, false);
  },
};

/**
 * all-qty-is-every-unit-ordered — the costs are spread over every unit ORDERED, so the landed price does not move when
 * units arrive broken or short, and a broken or missing unit is worth exactly what a good one costs. Coffee 12 with 1
 * broken, rice 4 of 5: the coffee's broken unit is worth 34.215,69 (dividing by the 15 good units would make it 37.363,64).
 * And NO PRICE PER PIECE (the-accept-line-shows-no-price): the worth is the only money on a line.
 */
export const ProblemUnitsCarryTheLandedPrice: Story = {
  name: "Worth, at the landed price",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await count(canvasElement, COFFEE.productId, "12", "1");
    await count(canvasElement, RICE.productId, "4");

    await expect(canvas.queryByTestId(`accept-hpp-${COFFEE.productId}`)).toBeNull();
    await expect(canvas.queryByTestId(`accept-goods-${COFFEE.productId}`)).toBeNull();
    // 400.000 ÷ 12 + 15.000 ÷ 17 — every unit ordered, not the good ones. Each worth is drawn by the render that sees
    // its count, which React schedules after the key (#429).
    const coffee = await lineOf(canvasElement, COFFEE.productId);
    await waitFor(() =>
      expect(coffee.getByTestId(`accept-broken-value-${COFFEE.productId}`)).toHaveTextContent("34.215,686"),
    );

    // 325.000 ÷ 5 + 15.000 ÷ 17 — the missing unit carries the rice's landed price.
    const rice = await lineOf(canvasElement, RICE.productId);
    await waitFor(() => expect(rice.getByTestId(`accept-missing-value-${RICE.productId}`)).toHaveTextContent("65.882"));
  },
};

// A PROBLEM'S NOTE IS A LABELLED TEXTAREA WITH AN EXAMPLE (every-form-field-shows-an-example) and its count
// (a-limited-field-shows-its-count) — in its dialog now (the-problem-notes-are-info-that-opens-a-dialog), two rows, as the
// charge's note (owner: *"catatan pakai textarea"*). Simpan writes it to the line's block; Batal leaves the block as it was.
export const TheBrokenNoteShowsAnExample: Story = {
  name: "Broken note",
  play: async ({ canvasElement }) => {
    const pid = COFFEE.productId;
    await count(canvasElement, pid, "12", "1");
    const line = await lineOf(canvasElement, pid);
    const block = within(await line.findByTestId(`accept-broken-block-${pid}`));

    // Batal first: what was typed is not kept.
    let dialog = await openProblemNote(canvasElement, "broken", pid);
    await typeInto(dialog.getByTestId(`accept-broken-note-${pid}`), "Salah");
    await userEvent.click(dialog.getByTestId(`accept-broken-block-${pid}-cancel`));
    await waitFor(() => expect(within(document.body).queryByTestId(`accept-broken-block-${pid}-dialog`)).toBeNull());
    await expect(block.getByTestId(`accept-broken-block-${pid}-empty`)).toBeVisible();

    dialog = await openProblemNote(canvasElement, "broken", pid);
    await expect(dialog.getByText("Note on the Broken Units")).toBeVisible();
    const note = dialog.getByTestId(`accept-broken-note-${pid}`);
    await expect(note.tagName).toBe("TEXTAREA");
    await expect(note).toHaveAttribute("rows", "2");
    await expect(note).toHaveAttribute("placeholder", "e.g. torn sack, spilled inside");
    await expect(dialog.getByText("Note on the broken units")).toBeVisible();
    await expect(dialog.getByTestId(`accept-broken-note-${pid}-count`)).toHaveTextContent("0/200");
    // Nothing written yet, so nothing to remove.
    await expect(dialog.queryByTestId(`accept-broken-block-${pid}-remove`)).toBeNull();

    await typeInto(note, "Sobek");
    await expect(dialog.getByTestId(`accept-broken-note-${pid}-count`)).toHaveTextContent("5/200");
    await saveProblemNote("broken", pid);
    await expect(block.getByTestId(`accept-broken-block-${pid}-note`)).toHaveTextContent("Sobek");
    await expect(block.getByTestId(`accept-broken-block-${pid}-edit`)).toHaveTextContent("Edit");
  },
};

// HAPUS CATATAN, AS THE COD'S HAPUS ONGKIR (owner, 2026-12-16: *"edit rusak dan kurang ada hapus juga seperti ongkir cod"*,
// a-problem-note-is-removed-from-its-dialog) — once a note is written, Ubah's dialog carries it: the note goes, the count
// stays, and the block says nothing is written. The same for the missing units.
export const AProblemNoteIsRemovedFromItsDialog: Story = {
  name: "Note · Hapus",
  play: async ({ canvasElement }) => {
    const pid = COFFEE.productId;
    await count(canvasElement, pid, "9");
    const line = await lineOf(canvasElement, pid);
    const block = within(await line.findByTestId(`accept-missing-block-${pid}`));

    const dialog = await openProblemNote(canvasElement, "missing", pid);
    await typeInto(dialog.getByTestId(`accept-missing-note-${pid}`), "Kardus kurang satu");
    await saveProblemNote("missing", pid);
    await expect(block.getByTestId(`accept-missing-block-${pid}-note`)).toHaveTextContent("Kardus kurang satu");

    const again = await openProblemNote(canvasElement, "missing", pid);
    await expect(again.getByTestId(`accept-missing-note-${pid}`)).toHaveValue("Kardus kurang satu");
    await userEvent.click(again.getByTestId(`accept-missing-block-${pid}-remove`));
    await waitFor(() => expect(within(document.body).queryByTestId(`accept-missing-block-${pid}-dialog`)).toBeNull());
    await expect(block.getByTestId(`accept-missing-block-${pid}-empty`)).toHaveTextContent("No note yet.");
    await expect(block.getByTestId(`accept-missing-block-${pid}-edit`)).toHaveTextContent("Add");
    // Tambah answers the pointer with a ground (an-info-blocks-action-lights-up) — driven by `data-hover`, which Chakra's
    // `_hover` also matches: a synthetic hover puts no element in `:hover`.
    const add = block.getByTestId(`accept-missing-block-${pid}-edit`);
    const still = getComputedStyle(add).backgroundColor;
    add.setAttribute("data-hover", "");
    await waitFor(() => expect(getComputedStyle(add).backgroundColor).not.toBe(still));
    add.removeAttribute("data-hover");
    // The count is untouched — the units are still short.
    await expect(line.getByTestId(`accept-missing-${pid}`)).toHaveTextContent("3");
  },
};

// A BROKEN LINE TAKES A PHOTO (owner: *"foto maksudku untuk produk rusak"*, a-broken-product-carries-a-photo) — under the
// broken note in its dialog, only once something is broken; optional, one per line, replaced or removed. KEPT: picked, it
// is uploaded at once under this warehouse (the label photo's way), so it carries no pending mark any more.
export const ABrokenLineTakesAPhoto: Story = {
  name: "Broken photo",
  play: async ({ canvasElement }) => {
    const pid = COFFEE.productId;
    const line = await lineOf(canvasElement, pid);

    await count(canvasElement, pid, "12");
    await expect(line.queryByTestId(`accept-broken-block-${pid}`)).toBeNull();

    await typeCount(line.getByTestId(`accept-broken-${pid}`), "1");
    const dialog = await openProblemNote(canvasElement, "broken", pid);
    const photo = within(dialog.getByTestId(`accept-broken-photo-${pid}`));
    await expect(photo.getByTestId(`accept-broken-photo-${pid}-pick`)).toHaveTextContent("Add Photo");
    await expect(photo.queryByTestId("not-implemented-brokenPhoto")).toBeNull();

    await userEvent.upload(photo.getByTestId(`accept-broken-photo-${pid}-input`), PHOTO());
    await waitFor(() => expect(photo.getByTestId(`accept-broken-photo-${pid}-shown`)).toHaveTextContent("rusak.png"));
    // Uploaded: the stub's document came back, and the photo is the kept one.
    await waitFor(() => expect(photo.getByTestId(`accept-broken-photo-${pid}-shown`)).toHaveAttribute("data-state", "kept"));
    await expect(photo.getByTestId(`accept-broken-photo-${pid}-pick`)).toHaveTextContent("Replace Photo");

    await userEvent.click(photo.getByTestId(`accept-broken-photo-${pid}-remove`));
    await waitFor(() => expect(photo.queryByTestId(`accept-broken-photo-${pid}-shown`)).toBeNull());
    await expect(photo.getByTestId(`accept-broken-photo-${pid}-pick`)).toHaveTextContent("Add Photo");
  },
};

// BROKEN IS JUST BROKEN (owner: *"for now, broken is enough to be broken, no need placement where the broken good tracked
// and moved to rack"*, a-restocks-broken-units-are-just-broken-for-now) — the Rusak block holds the broken units' note
// and photo and asks nothing about where they go: no Dibuang / Ditaruh di rak, no rack, in the block or in Taruh ke
// penempatan. With every good unit placed the line is finished — Terima waits for no rack.
export const BrokenUnitsAreJustBroken: Story = {
  name: "Broken, no rack",
  play: async ({ canvasElement }) => {
    const pid = COFFEE.productId;
    await count(canvasElement, pid, "12", "1");
    const line = await lineOf(canvasElement, pid);

    // The block: what was written, and its dialog holds the note and the photo — nothing to choose.
    const block = within(await line.findByTestId(`accept-broken-block-${pid}`));
    await expect(block.getByTestId(`accept-broken-block-${pid}-empty`)).toBeVisible();
    await expect(block.queryByRole("radio")).toBeNull();
    await expect(block.queryByText(/rack/i)).toBeNull();
    const dialog = await openProblemNote(canvasElement, "broken", pid);
    await expect(dialog.getByTestId(`accept-broken-note-${pid}`)).toBeInTheDocument();
    await expect(dialog.getByTestId(`accept-broken-photo-${pid}`)).toBeInTheDocument();
    await expect(dialog.queryByRole("radio")).toBeNull();
    await expect(dialog.queryByText(/rack/i)).toBeNull();
    await userEvent.click(dialog.getByTestId(`accept-broken-block-${pid}-cancel`));
    await waitFor(() => expect(within(document.body).queryByTestId(`accept-broken-block-${pid}-dialog`)).toBeNull());
    // …and no rack for them anywhere in the line — the put-away panel has the good units' row only.
    await expect(line.queryByTestId(/^accept-broken-(to|place)/)).toBeNull();
    await expect(line.queryByTestId(`accept-placement-broken-${pid}`)).toBeNull();

    // The 11 good units on A-01-1, the rice whole: the line is finished, and Terima is free.
    await place(canvasElement, pid, 0, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await waitFor(() => expect(line.getByTestId(`accept-balanced-${pid}`)).toHaveTextContent("11 placed"));
    await expect(within(canvasElement).queryByTestId(`accept-ready-line-missing-line-${pid}`)).toBeNull();
    await expectAccept(canvasElement, true);
    // Nothing on the page is marked as not kept.
    await expect(within(canvasElement).queryByTestId("not-implemented-summary")).toBeNull();
  },
};

/**
 * DITERIMA AND KURANG SET EACH OTHER (owner, 2026-12-16: *"hilang juga ada formnya, diterima dan hilang saling mengurangi
 * atau menambah satu sama lain"*, received-and-missing-set-each-other) — they always add up to what was ordered: Kurang 2
 * of 12 makes Diterima 10; Semua Tiba makes Kurang 0; Kurang cleared clears Diterima — nothing is counted.
 */
export const ReceivedAndMissingSetEachOther: Story = {
  name: "Received ⇄ missing",
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    const line = await lineOf(canvasElement, id);
    const received = line.getByTestId(`accept-received-${id}`);
    const missing = line.getByTestId(`accept-missing-input-${id}`);

    await typeCount(missing, "2");
    await waitFor(() => expect(received).toHaveAttribute("aria-valuenow", "10"));
    await expect(line.getByTestId(`accept-missing-${id}`)).toHaveTextContent("2");

    await userEvent.click(line.getByTestId(`accept-all-arrived-${id}`));
    await waitFor(() => expect(missing).toHaveAttribute("aria-valuenow", "0"));
    await expect(received).toHaveAttribute("aria-valuenow", "12");

    await typeCount(missing, "");
    await waitFor(() => expect(received).not.toHaveAttribute("aria-valuenow"));
    await expect(line.getByTestId(`accept-good-${id}`)).toHaveTextContent("—");
  },
};

/**
 * WHAT THE LINE CAME TO, IN PILLS (owner, 2026-12-16, the-line-outcomes-are-pills-and-the-loss-a-grey-badge) — each figure in
 * a pill paler than its ink, in its tone once it is there (Baik green, Rusak red), grey at 0; what a problem cost in a
 * grey badge under its pill, *−Rp…* alone, and the words on hover: *Loss on the broken units: Rp…*.
 */
export const TheOutcomesArePillsAndTheLossABadge: Story = {
  name: "Outcomes · pills and loss",
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    await count(canvasElement, id, "12", "1");
    const line = await lineOf(canvasElement, id);

    await waitFor(() => expect(line.getByTestId(`accept-broken-count-${id}`)).toHaveAttribute("data-tone", "error"));
    await expect(line.getByTestId(`accept-good-${id}`)).toHaveAttribute("data-tone", "success");
    await expect(line.getByTestId(`accept-good-${id}`)).toHaveTextContent("11");
    await expect(line.getByTestId(`accept-missing-${id}`)).not.toHaveAttribute("data-tone");
    await expect(line.getByTestId(`accept-missing-${id}`)).toHaveTextContent("0");
    // Round: a pill, not a square.
    const pill = line.getByTestId(`accept-good-${id}`);
    await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2 - 1);

    // The loss: a minus and the money, nothing else — the words are the hover's.
    const loss = line.getByTestId(`accept-broken-value-${id}`);
    await expect(loss.textContent?.trim()).toMatch(/^−Rp\s?34\.215,686$/);
    await expect(line.queryByTestId(`accept-missing-value-${id}`)).toBeNull();
    await userEvent.hover(loss);
    const hint = await screen.findByTestId(`accept-broken-value-${id}-hint`);
    await waitFor(() => expect(hint).toBeVisible());
    await expect(hint).toHaveTextContent(/^Loss on the broken units: Rp\s?34\.215,686$/);
    await userEvent.unhover(loss);
  },
};

/**
 * THE COUNTS ACROSS THE FORM (owner, 2026-12-16, with a picture: *"form diterima / rusak jadi seperti digambar"*,
 * *"ukuran formnya buat memenuhi section"*, a-count-at-the-door-is-a-box-across-the-form) — Diterima's box the section's
 * width, Rusak and Kurang side by side under it, each box's − and + against its figure (*"masih terlalu jauh dari
 * angkanya"*).
 */
export const TheCountsAreBoxesAcrossTheForm: Story = {
  name: "Counts across the form",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    await count(canvasElement, id, "12");
    const line = await lineOf(canvasElement, id);
    const boxOf = (testId: string) => line.getByTestId(testId).closest<HTMLElement>("[data-qty-box]")!;
    const received = boxOf(`accept-received-${id}`);
    const broken = boxOf(`accept-broken-${id}`);
    const missing = boxOf(`accept-missing-input-${id}`);

    // Rusak and Kurang on one row, Rusak first, together as wide as Diterima.
    const [r, b, m] = [received, broken, missing].map((el) => el.getBoundingClientRect());
    await expect(Math.abs(b!.top - m!.top)).toBeLessThan(1);
    await expect(b!.right).toBeLessThan(m!.left);
    await expect(b!.top).toBeGreaterThan(r!.bottom);
    await expect(Math.abs(b!.left - r!.left)).toBeLessThan(1);
    await expect(Math.abs(m!.right - r!.right)).toBeLessThan(1);

    // The − and + a little off the figure: a 4px gap, the figure's box no wider than its digits.
    for (const testId of [`accept-received-${id}`, `accept-missing-input-${id}`]) {
      const input = line.getByTestId(testId).getBoundingClientRect();
      const minus = line.getByTestId(`${testId}-minus`).getBoundingClientRect();
      const plus = line.getByTestId(`${testId}-plus`).getBoundingClientRect();
      await expect(Math.round(input.left - minus.right)).toBe(4);
      await expect(Math.round(plus.left - input.right)).toBe(4);
      await expect(input.width).toBeLessThan(40);
    }
  },
};
