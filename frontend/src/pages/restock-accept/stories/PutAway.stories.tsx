import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { escapeList } from "../../../components/chrome/layerStory";
import { productPlacesForStory } from "../../../../.storybook/batchStub";
import { userEvent } from "../../../lib/userEventStory";
import { A_01_1, A_01_2, ACCEPT_META, B_02_1, COFFEE, RICE, count, countWhole, expectAccept, lineOf, place, rackListOpen, steppersAtTheEnds, typeCount } from "./kit";

// RESTOCK ACCEPT — a line's third column: the good units onto placements, adding up to exactly what is good.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Accept/PutAway",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * PUT-AWAY WAITS FOR THE COUNT (owner: *"disabled penempatan jika diterima belum di set, maksimalnya ikut ke diterima"*,
 * putaway-waits-for-the-count) — before Diterima, the panel's picker, count and buttons are off; once it is set they
 * open, and a good row holds at most what Diterima leaves good: 12 received, 2 broken — 10, so 20 typed settles on 10.
 */
export const PutAwayWaitsForTheCount: Story = {
  name: "Locked until counted",
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    const line = await lineOf(canvasElement, id);

    const picker = within(line.getByTestId(`accept-placement-${id}-0`)).getByTestId("rack-select");
    const qty = line.getByTestId(`accept-placement-qty-${id}-0`);
    await expect(picker).toBeDisabled();
    await expect(qty).toBeDisabled();
    await expect(line.getByTestId(`accept-add-placement-${id}`)).toBeDisabled();

    await count(canvasElement, id, "12", "2");
    await waitFor(() => expect(picker).toBeEnabled());
    await expect(qty).toBeEnabled();
    await expect(line.getByTestId(`accept-add-placement-${id}`)).toBeEnabled();

    // At most what is good — the box clamps back as it is left. Typed with the kit's typeCount (#429): a key at a time
    // — at machine speed a late frame landed the 0 at the box's start, "02", which the clamp read back as 2 — and left
    // only once the page has drawn the 20, since zag clamps the value the page drew last (a Tab before that render left
    // 20 in the box).
    await typeCount(qty, "20");
    await userEvent.tab();
    await waitFor(() => expect(qty).toHaveValue("10"));
  },
};

/**
 * there-is-no-unplaced-pile — every good unit goes onto a placement, and the placements hold EXACTLY received −
 * broken. 12 with 2 broken is 10 good: 6 on one placement leaves 4 to place, and Accept waits for them.
 */
export const GoodUnitsMustBeFullyPlaced: Story = {
  name: "Every good unit placed, a rack once",
  play: async ({ canvasElement }) => {
    const id = COFFEE.productId;
    await count(canvasElement, id, "12", "2");
    await countWhole(canvasElement, RICE.productId, A_01_2);
    const line = await lineOf(canvasElement, id);

    // Counted, nothing placed yet — and the ready line names this line's placement as what Terima waits for.
    await expect(line.getByTestId(`accept-good-${id}`)).toHaveTextContent("10");
    // 2 × the landed price 34.215,69, filled by the system.
    await expect(line.getByTestId(`accept-broken-value-${id}`)).toHaveTextContent("68.431");
    await expect(line.getByTestId(`accept-unbalanced-${id}`)).toBeInTheDocument();
    await expect(within(canvasElement).getByTestId(`accept-ready-line-missing-line-${id}`)).toHaveTextContent(
      "placement · Kopi Arabika 250g",
    );
    await expectAccept(canvasElement, false);

    // There is no "unplaced" choice in the picker.
    const field = within(line.getByTestId(`accept-placement-${id}-0`));
    await userEvent.click(field.getByTestId("rack-select"));
    // The real options render first, so the unplaced pile's absence is not just the list still loading.
    const real = await field.findByTestId(`rack-select-option-${A_01_1}`);
    await expect(field.queryByTestId("rack-select-option-unplaced")).toBeNull();
    // The list hears the Esc once its own layer has armed; an Esc before that leaves it open, and place()'s pick
    // next was not taken (#408). It takes the focus that wait reads in a frame, which a loaded host draws late (#420).
    await rackListOpen(real);
    await escapeList(field.getByTestId("rack-select"), real);

    // 6 onto A-01-1 — 4 still to place.
    await place(canvasElement, id, 0, A_01_1);
    await typeCount(line.getByTestId(`accept-placement-qty-${id}-0`), "6");
    await waitFor(() => expect(line.getByTestId(`accept-unbalanced-${id}`)).toHaveTextContent("4"));
    await expectAccept(canvasElement, false);

    // The other 4 onto another rack — the second row's picker shows A-01-1, which the first row holds, DISABLED
    // (one-rack-once-per-line): a line names a rack once.
    await userEvent.click(line.getByTestId(`accept-add-placement-${id}`));
    const second = within(line.getByTestId(`accept-placement-${id}-1`));
    await userEvent.click(second.getByTestId("rack-select"));
    const held = await second.findByTestId(`rack-select-option-${A_01_1}`);
    await rackListOpen(held);
    await expect(held).toHaveAttribute("data-disabled");
    await escapeList(second.getByTestId("rack-select"), held);
    await place(canvasElement, id, 1, B_02_1);
    await typeCount(line.getByTestId(`accept-placement-qty-${id}-1`), "4");
    await waitFor(() => expect(line.getByTestId(`accept-balanced-${id}`)).toBeInTheDocument());
    await expectAccept(canvasElement, true);
  },
};

/**
 * PLACED HERE BEFORE, A CARD OF ITS OWN (placed-before-is-a-darker-card, placed-before-is-a-bordered-card) — its title,
 * then each placement with what it already holds in a pill, no "di sini"; the card a border and no ground of its own, each
 * option a grey chip darker than the panel. A chip drops the goods there and is then off. THE ROW AT md (owner, 2026-12-16: *"input
 * dan button di penempatan … ukurannya md saja"*, the-terima-put-away-row-is-md): the picker, the quantity and the trash
 * one height, 40px; Pisah ke Penempatan Lain across the panel (*"tambah penempatan buttonnya full"*).
 */
export const PlacedBeforeAndTheRowAtMd: Story = {
  name: "Placed before · the row at md",
  globals: { viewport: { value: "desktop1440" } },
  beforeEach: () => productPlacesForStory({ [COFFEE.productId.toString()]: [[A_01_1, 4n], [B_02_1, 2n]] }),
  play: async ({ canvasElement }) => {
    const pid = COFFEE.productId;
    await count(canvasElement, pid, "12");
    const line = await lineOf(canvasElement, pid);

    const card = await line.findByTestId(`accept-recs-${pid}`, {}, { timeout: 4000 });
    await expect(card).toHaveTextContent("Placed here before");
    await expect(card).not.toHaveTextContent("here ·");
    // The bordered card holds the suggestions — a return's own racks stand over these in it.
    await expect(getComputedStyle(card.parentElement!).borderTopWidth).toBe("1px");
    await expect(getComputedStyle(card.parentElement!).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await expect(line.queryByTestId(`accept-origins-${pid}`)).toBeNull();
    const chip = within(card).getByTestId(`accept-rec-${pid}-${A_01_1}`);
    // Darker than the panel it sits on: a lower sum of the three channels.
    const ink = (el: Element) => {
      const [r, g, b] = getComputedStyle(el).backgroundColor.match(/\d+/g)!.map(Number);
      return r! + g! + b!;
    };
    await expect(ink(chip)).toBeLessThan(ink(line.getByTestId(`accept-putaway-${pid}`)));
    await expect(chip).toHaveTextContent("A-01-1");
    await expect(chip).toHaveAccessibleName("A-01-1 · 4 here");
    const pill = within(card).getByTestId(`accept-rec-${pid}-${A_01_1}-count`);
    await expect(pill).toHaveTextContent("4");
    // The count's pill dark, never white (owner: *"bg angka di pernah taruh disini gelap saja jangan putih"*).
    await expect(ink(pill)).toBeLessThan(ink(chip));
    await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2 - 1);

    await userEvent.click(chip);
    await waitFor(() => expect(within(line.getByTestId(`accept-placement-${pid}-0`)).getByTestId("rack-select")).toHaveTextContent("A-01-1"));
    await expect(chip).toBeDisabled();

    // The row at md: one height — the quantity Diterima's box, as wide as what it holds.
    const trigger = within(line.getByTestId(`accept-placement-${pid}-0`)).getByTestId("rack-select");
    const qty = line.getByTestId(`accept-placement-qty-${pid}-0`).closest<HTMLElement>("[data-qty-box]")!;
    await expect(qty.getBoundingClientRect().width).toBeLessThan(130);
    const trash = line.getByTestId(`accept-remove-placement-${pid}-0`);
    for (const el of [trigger, qty, trash]) await expect(el.getBoundingClientRect().height).toBe(40);
    // …and the split button across the panel.
    const add = line.getByTestId(`accept-add-placement-${pid}`);
    await expect(add.getBoundingClientRect().height).toBe(40);
    // …its words and edge in the primary tone (*"teks dan border ganti buat berwarna"*), not the body's ink.
    await expect(getComputedStyle(add).color).not.toBe(getComputedStyle(line.getByTestId(`accept-putaway-${pid}`)).color);
    await expect(getComputedStyle(add).borderTopColor).not.toBe(getComputedStyle(line.getByTestId(`accept-putaway-${pid}`)).borderTopColor);
    await expect(Math.abs(add.getBoundingClientRect().width - card.parentElement!.getBoundingClientRect().width)).toBeLessThan(1);
  },
};

/**
 * A PHONE'S QUANTITY FILLS ITS ROW (the-put-away-quantity-fills-its-row-on-a-phone) — the picker on a line of its own, then
 * the quantity from the picker's left edge up to the trash, its − and + at the two ends.
 */
export const ThePhoneQuantityFillsItsRow: Story = {
  name: "Phone · the quantity fills its row",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const pid = COFFEE.productId;
    await count(canvasElement, pid, "12");
    const line = await lineOf(canvasElement, pid);

    const testId = `accept-placement-qty-${pid}-0`;
    const row = line.getByTestId(`accept-placement-${pid}-0`).getBoundingClientRect();
    const box = line.getByTestId(testId).closest<HTMLElement>("[data-qty-box]")!.getBoundingClientRect();
    const trash = line.getByTestId(`accept-remove-placement-${pid}-0`).getBoundingClientRect();
    await expect(box.top).toBeGreaterThanOrEqual(row.bottom);
    await expect(Math.abs(box.left - row.left)).toBeLessThan(1);
    await expect(trash.left - box.right).toBeLessThanOrEqual(9);
    await expect(Math.abs(trash.right - row.right)).toBeLessThan(1);
    await steppersAtTheEnds(canvasElement, testId);
  },
};
