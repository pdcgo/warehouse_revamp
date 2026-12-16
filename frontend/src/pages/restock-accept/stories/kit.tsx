import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { restockFixture } from "../../../../.storybook/restockFixtures";
import { resetRestockStub } from "../../../../.storybook/restockStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { layerHears, pickOption } from "../../../components/chrome/layerStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { RestockAcceptPage } from "../index";

// WHAT EVERY RESTOCK-ACCEPT STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// ⚠ PROTOTYPE for implementation_analysis — the restock rewrite (docs/business/inventory/restock_decision.md).
//
// The warehouse counts the box in (any-warehouse-member-counts-what-arrived): per line it types what is in the box and
// how many of those are broken; good and missing are worked out; the good units go onto placements; the courier's
// charge at the door is one amount with a note. The stub plays the accept handler's rules (restockStub.ts).
//
// Gudang Pusat (11), as WAREHOUSE STAFF — any member of the warehouse counts. Restock 502 has ARRIVED and its coffee
// line was edited 10 → 12 by the selling team, with a note; 501 is still ONGOING; 503 is already ACCEPTED.
//
// ⚠ THE RUNNER'S CANVAS IS PHONE-WIDTH, so Terima is the header's icon there (a-phone-header-action-is-an-icon) and a
// labelled button on a desktop — both carry the test id `accept-submit`.

export const ARRIVED = restockFixture(502n);
export const COFFEE = ARRIVED.items[0]!; // 12 ordered — "extra stock"
export const RICE = ARRIVED.items[1]!; // 5 ordered

export const A_01_1 = 41n;
export const A_01_2 = 42n;
export const B_02_1 = 43n;

/** The routes every story mounts: the page, and markers for where its ways out land. */
function routes() {
  return [
    { path: "/inventories/restock/:requestId/accept", element: <RestockAcceptPage /> },
    marker("/inventories/restock/:requestId", "at-restock-detail"),
    marker("/inventories/restock", "at-restock-list"),
  ];
}

export function routedAt(requestId: bigint) {
  return routedPage(routes(), `/inventories/restock/${requestId}/accept`);
}

/** The page opened by a screen that recorded itself in the navigation's state (lib/cameFrom). */
export function routedFrom(requestId: bigint, from: string) {
  return routedPage(routes(), { pathname: `/inventories/restock/${requestId}/accept`, state: { from } });
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const AtArrived = routedAt(502n);
export const AtOngoing = routedAt(501n);
export const AtAccepted = routedAt(503n);

/** Everything in a file's meta but its title. */
export const ACCEPT_META = {
  component: AtArrived,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-accept-page", {}, { timeout: 4000 });
  return canvas;
}

export async function lineOf(canvasElement: HTMLElement, productId: bigint) {
  const canvas = await loaded(canvasElement);
  return within(await canvas.findByTestId(`accept-line-${productId}`, {}, { timeout: 4000 }));
}

// A controlled field drops characters at machine speed — type with a delay. 20 ms a key, as the other pages' stories:
// at 40 *Counts the box in* (30 keys) ran 12.6–15.3 s beside a loaded run, past vitest's 15 s cap (#408).
export async function typeInto(el: HTMLElement, value: string) {
  await userEvent.clear(el);
  if (value !== "") await userEvent.type(el, value, { delay: 20 });
}

// A field whose typing is not what the story is about — a note, the charge's amount — is filled in ONE input event.
// Terima draws the whole page again on every input event: ~240 ms a key in the story browser (~720 ms on a count),
// against 20 ms of typing delay, so *Counts the box in* spent ~9 s of vitest's 15 s cap drawing its 30 typed keys
// (#414, the JS profiler probe). A pasted value is a value a person can give the field too; the counts stay typed.
export async function fillIn(el: HTMLElement, value: string) {
  await userEvent.clear(el);
  if (value !== "") await userEvent.paste(value);
}

/**
 * A COUNT TYPED INTO ONE OF A LINE'S NUMBER BOXES — Diterima, Rusak, a placement's quantity (each a QuantityInput, a zag
 * NumberInput) — once the box is ON, and returned once the PAGE HAS TAKEN it (#429). zag hands each key to the page from
 * a microtask, so the page draws it in a render React schedules, which on a busy browser comes after the story's next
 * step: Rusak opens only in the render that sees something received (broken-waits-for-something-received) and a
 * placement's box in the one that sees Diterima set (putaway-waits-for-the-count) — typed into while still off,
 * user-event refuses (*clear() is only supported on editable elements*; the late-TASK probe at 60 ms, 8 of 53 stories);
 * and a box left before that render clamps, or shows, the value the page drew last (*20* kept past a 10 cap, *1* for 12).
 * Between the two, #418's typeNumber: a key at a time, the box settled after each — zag writes every change back a
 * frame later and can land the next digit at the box's start ("02" for 20, read back as 2). `aria-valuenow` is the
 * box's value as the page last drew it.
 */
export async function typeCount(el: HTMLElement, value: string) {
  await waitFor(() => expect(el).toBeEnabled());
  await typeNumber(el, value);
  await waitFor(() =>
    value === ""
      ? expect(el).not.toHaveAttribute("aria-valuenow")
      : expect(el).toHaveAttribute("aria-valuenow", String(Number(value))),
  );
}

export async function count(canvasElement: HTMLElement, productId: bigint, received: string, broken?: string) {
  const line = await lineOf(canvasElement, productId);
  await typeCount(line.getByTestId(`accept-received-${productId}`), received);
  if (broken !== undefined) await typeCount(line.getByTestId(`accept-broken-${productId}`), broken);
}

/** The next frame has been drawn — so every requestAnimationFrame asked for before this call has run. */
function frameDrawn(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * A RACK PICKER'S LIST HAS OPENED, AND THE FRAME IT TAKES THE FOCUS IN HAS BEEN DRAWN (#420) — `inList` (an option) is
 * visible, then one frame. zag focuses a select's list in the frame after the click that opens it (`setInitialFocus`, a
 * requestAnimationFrame the click asks for), while the list's own waits (`layerHears`, through `pickOption` and
 * `escapeList`) give that focus 3 s of the clock. On a loaded host the browser can draw no frame for seconds while the
 * page's timers run on, and the wait ran out with the list open and nothing wrong (#414's load loop: *Tiba's charge,
 * changed* and *Nothing received · the date is not sent*, once each in 20 runs; every pick reds the same way when the
 * frame after the open is held 3.5 s). Waiting for that FRAME first, the list holds the focus however late it came
 * (within the story's own 15 s cap). A long task is not the cause: after one, the browser draws the frame before the
 * timers it held up.
 */
export async function rackListOpen(inList: HTMLElement): Promise<void> {
  await waitFor(() => expect(inList).toBeVisible());
  await frameDrawn();
}

// RackSelect renders inline (no portal), so its options are found inside the row.
export async function place(canvasElement: HTMLElement, productId: bigint, index: number, placementId: bigint) {
  const line = await lineOf(canvasElement, productId);
  const field = within(line.getByTestId(`accept-placement-${productId}-${index}`));

  const trigger = field.getByTestId("rack-select");
  // The picker opens in the render that sees Diterima set (putaway-waits-for-the-count) — a click before it lands on a
  // picker still off, and the list never opens (#429: late-TASK probe, *Confirm says the count*).
  await waitFor(() => expect(trigger).toBeEnabled());
  await userEvent.click(trigger);
  const option = await field.findByTestId(`rack-select-option-${placementId}`);
  await rackListOpen(option);
  // The list takes the click once its layer has armed, and hands the focus back to its trigger a frame later (#408).
  await pickOption(trigger, option);
  await waitFor(() => expect(field.getByTestId("rack-select")).not.toHaveTextContent(/select a placement/i));
}

// Count a whole line as it should be: all arrived, nothing broken, onto one placement.
export async function countWhole(canvasElement: HTMLElement, productId: bigint, placementId: bigint) {
  const line = await lineOf(canvasElement, productId);
  await userEvent.click(line.getByTestId(`accept-all-arrived-${productId}`));
  await place(canvasElement, productId, 0, placementId);
  await waitFor(() => expect(line.getByTestId(`accept-balanced-${productId}`)).toBeInTheDocument());
}

// THE CHARGE IS ITS INFO AND ONE BUTTON (the-accept-cod-is-its-info-and-a-button) — Tambah with none, Ubah with one —
// opening a dialog that holds the form alone. Opens it and gives it back, `within`-wrapped: it is portalled, out of the
// canvas.
export async function openCharge(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const button = await waitFor(
    () => canvas.queryByTestId("accept-courier-edit") ?? canvas.getByTestId("accept-courier-add"),
    { timeout: 4000 },
  );
  await userEvent.click(button);
  const dialog = await screen.findByTestId("accept-courier-dialog", {}, { timeout: 3000 });
  await layerHears(dialog);
  return within(dialog);
}

/** Tambah — no charge yet: the dialog opens empty. */
export async function askCharge(canvasElement: HTMLElement) {
  await within(canvasElement).findByTestId("accept-courier-add", {}, { timeout: 4000 });
  return openCharge(canvasElement);
}

/** Simpan — the dialog shuts and the page says the charge. */
export async function saveCharge() {
  await userEvent.click(screen.getByTestId("accept-courier-save"));
  await waitFor(() => expect(screen.queryByTestId("accept-courier-dialog")).toBeNull());
}

/**
 * THE BROKEN OR THE MISSING UNITS' NOTE — info on the line with one button (the-problem-notes-are-info-that-opens-a-dialog):
 * Ubah / Tambah opens its dialog, returned once it hears what comes next.
 */
export async function openProblemNote(canvasElement: HTMLElement, kind: "broken" | "missing", productId: bigint) {
  const block = `accept-${kind}-block-${productId}`;
  await userEvent.click(await within(canvasElement).findByTestId(`${block}-edit`, {}, { timeout: 4000 }));
  const dialog = await screen.findByTestId(`${block}-dialog`, {}, { timeout: 3000 });
  await layerHears(dialog);
  return within(dialog);
}

/** Simpan — the note dialog shuts and the line says what was written. */
export async function saveProblemNote(kind: "broken" | "missing", productId: bigint) {
  const block = `accept-${kind}-block-${productId}`;
  await userEvent.click(screen.getByTestId(`${block}-save`));
  await waitFor(() => expect(screen.queryByTestId(`${block}-dialog`)).toBeNull());
}

/** Terima — the header's icon on a phone canvas, its labelled button on a desktop one; never behind a menu now. */
export function acceptControl(canvasElement: HTMLElement) {
  return within(canvasElement).getByTestId("accept-submit");
}

export async function expectAccept(canvasElement: HTMLElement, enabled: boolean) {
  const el = acceptControl(canvasElement);
  const blocked = () =>
    el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled");
  await waitFor(() => expect(blocked()).toBe(!enabled));
}

// A picture file the browser takes from a picker — the bytes do not matter: the stub's upload takes them as they are.
export const PHOTO = () => new File([new Uint8Array([137, 80, 78, 71])], "rusak.png", { type: "image/png" });

/** The slip Tandai Tiba kept with 502's charge, in `arrivedWithACharge`. */
export const TIBA_SLIP = "doc-tiba-slip";

// TERIMA STARTS FROM THE CHARGE NOTED AT TIBA (terima-starts-from-the-charge-noted-at-tiba,
// the-courier-charge-is-noted-at-tiba-and-final-at-terima) — 502 as Tandai Tiba left it: Rp 15.000, its note and its
// slip, kept on the restock. Given on the fixture (502 is already arrived), and put back after.
export function arrivedWithACharge() {
  const saved = {
    cost: ARRIVED.warehouseAdditionalCost,
    note: ARRIVED.warehouseAdditionalCostNote,
    file: ARRIVED.warehouseAdditionalCostFile,
  };
  ARRIVED.warehouseAdditionalCost = 15000;
  ARRIVED.warehouseAdditionalCostNote = "Biaya COD";
  ARRIVED.warehouseAdditionalCostFile = TIBA_SLIP;
  resetRestockStub();

  return () => {
    ARRIVED.warehouseAdditionalCost = saved.cost;
    ARRIVED.warehouseAdditionalCostNote = saved.note;
    ARRIVED.warehouseAdditionalCostFile = saved.file;
    resetRestockStub();
  };
}
