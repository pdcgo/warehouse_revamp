import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears, pickOption } from "../../components/chrome/layerStory";
import { typeNumber } from "../../components/inputs/numberInputStory";
import { userEvent } from "../../lib/userEventStory";

// COUNTING A BOX IN, FOR THE STORIES OF BOTH ACCEPT PAGES — a restock's and a stock transfer's draw the same body
// (ReceiveBoxView), so what a person does on it is written once: type a line's counts, pick its racks, write a problem's
// note, ask the courier's charge, press Terima. Each page's own kit (`pages/*-accept/stories/kit.tsx`) keeps its record,
// its routes and its team.

/** Gudang Pusat's racks (11). */
export const A_01_1 = 41n;
export const A_01_2 = 42n;
export const B_02_1 = 43n;

/** One line's card, by its product. */
export async function lineOf(canvasElement: HTMLElement, productId: bigint) {
  return within(await within(canvasElement).findByTestId(`accept-line-${productId}`, {}, { timeout: 8000 }));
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

/** Terima, and its confirm dialog's own Terima. */
export async function confirmAccept(canvasElement: HTMLElement) {
  await userEvent.click(acceptControl(canvasElement));
  const confirm = await screen.findByTestId("confirm-action");
  await waitFor(() => expect(confirm).toBeVisible());
  await userEvent.click(confirm);
}

/**
 * STACKED, A LINE'S PARTS ARE SECTIONS OF ITS CARD (a-phones-card-holds-no-cards) — what arrived and where it
 * goes run from one edge of the card to the other with a line above each and no frame of their own; the put-away keeps its
 * grey ground, down to the card's foot.
 */
export async function partsAreSections(canvasElement: HTMLElement, productId: bigint) {
  const line = await lineOf(canvasElement, productId);
  const card = within(canvasElement).getByTestId(`accept-line-${productId}`);
  await expect(card).toHaveAttribute("data-layout", "stack");

  const edge = card.getBoundingClientRect();
  const arrived = line.getByTestId(`accept-count-section-${productId}`);
  const putaway = line.getByTestId(`accept-putaway-${productId}`);
  for (const part of [arrived, putaway]) {
    const box = part.getBoundingClientRect();
    const style = getComputedStyle(part);
    await expect(style.borderTopWidth).toBe("1px");
    await expect(style.borderLeftWidth).toBe("0px");
    // Inside the card's own 1px border, and nothing more.
    await expect(Math.abs(box.left - edge.left - 1)).toBeLessThan(1);
    await expect(Math.abs(edge.right - 1 - box.right)).toBeLessThan(1);
  }
  await expect(getComputedStyle(putaway).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  await expect(Math.abs(edge.bottom - 1 - putaway.getBoundingClientRect().bottom)).toBeLessThan(1);
}

/**
 * THE − AND + AT THE TWO ENDS of a full-width quantity box on a phone (the-steppers-sit-at-the-ends-on-a-phone), the figure in
 * the middle with the room between them.
 */
export async function steppersAtTheEnds(canvasElement: HTMLElement, testId: string) {
  const canvas = within(canvasElement);
  const input = canvas.getByTestId(testId);
  const box = input.closest<HTMLElement>("[data-qty-box]")!.getBoundingClientRect();
  const minus = canvas.getByTestId(`${testId}-minus`).getBoundingClientRect();
  const plus = canvas.getByTestId(`${testId}-plus`).getBoundingClientRect();
  await expect(minus.left - box.left).toBeLessThan(8);
  await expect(box.right - plus.right).toBeLessThan(8);
  await expect(input.getBoundingClientRect().width).toBeGreaterThan(box.width - minus.width - plus.width - 24);
}
