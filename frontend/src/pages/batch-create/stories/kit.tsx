import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, pickTeam, routedPage } from "../../../../.storybook/pageStory";
import { openLossForStory } from "../../../../.storybook/restockStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { fillIn } from "../../../components/inputs/fillInStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { BERAS, KECAP, TEPUNG, loaded as formLoaded, pickProducts } from "../../restock-form/stories/kit";
import { BatchCreatePage } from "../index";

// WHAT THE STORY FILES OF BUAT BATCH SHARE — `../index.stories.tsx` is what the page leads with (Default, Mobile), this
// folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own `title` literal —
// Storybook reads it statically — and spreads the rest from here.
//
// BUAT BATCH — the selling Owner's form (the-selling-owner-creates-a-batch, point 5 part 2, A): the restock form trimmed,
// LIVE on the server's create (#561): RestockRequestCreate with `kind` CREATE_BATCH, and the open-loss notice read from
// CreatedBatchOpenLosses — both the restock stub's (restockStub.ts), which records what was sent and asked.
//
// Toko Melati (12), its Owner; its catalogue Beras 74, Tepung 75, Kecap 76; Gudang Pusat is WH-01 (11). A story that wants
// the notice says the loss itself: 3 of Toko Melati's Beras lost in Gudang Pusat, not claimed back (openLossForStory).
// The accepted mock's lines: Beras 24 × Rp 62.000, Tepung 40 × Rp 11.500, Kecap 30 × Rp 18.000 — Rp 2.488.000 of goods.

export const MELATI = 12n;
export const GUDANG_PUSAT = 11n;

/** 3 of Toko Melati's Beras lost in Gudang Pusat, still open — a story's `beforeEach`. */
export const threeBerasLost = () => openLossForStory(MELATI, GUDANG_PUSAT, BERAS, 3);

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
// `/products/batches/new` is the live route (router.tsx's BatchCreateRoute, which picks the page for a selling team).
export const Routed = routedPage(
  [
    { path: "/products/batches/new", element: <BatchCreatePage /> },
    marker("/products/batches", "at-batch-list"),
  ],
  "/products/batches/new",
);

/** Everything in a file's meta but its title: Toko Melati's form, opened by its Owner. */
export const BATCH_CREATE_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_OWNER)();
  },
};

type Canvas = ReturnType<typeof within>;

/** The form, ready to fill. */
export const loaded = (canvasElement: HTMLElement) => formLoaded(canvasElement, "create-batch-page");

/** Gudang Pusat (WH-01) — the field's dropdown on a desktop, its drawer on a phone (a-phones-pickers-are-drawers). */
export async function pickGudangPusat(canvas: Canvas) {
  const field = canvas.getByTestId("restock-warehouse");
  if (within(field).queryByRole("combobox")) return pickTeam(field, "WH-01");

  await userEvent.click(within(field).getByTestId("team-select"));
  const option = await screen.findByTestId("team-select-option-WH-01", {}, { timeout: 4000 });
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await waitFor(() => expect(screen.queryByTestId("team-select-sheet")).toBeNull(), { timeout: 4000 });
}

/** The accepted mock's three lines, in Gudang Pusat. */
export async function fillTheMocksLines(canvas: Canvas) {
  await pickProducts(canvas, [BERAS, TEPUNG, KECAP]);
  await pickGudangPusat(canvas);

  const lines: [string, string][] = [
    ["24", "62000"],
    ["40", "11500"],
    ["30", "18000"],
  ];
  for (const [i, [count, price]] of lines.entries()) {
    await typeNumber(canvas.getByTestId(`restock-qty-${i}`), count);
    await fillIn(canvas.getByTestId(`restock-unit-price-${i}`), price);
  }
}
