import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG, TAG_VIEWPORTS, restockTagScenario } from "../../../../.storybook/restockTagKit";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { holdRpc } from "../../../../.storybook/holdRpc";
import { restockClient } from "../../../api/clients";
import { openRowMenu, openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../../components/chrome/layerStory";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE (Restok Masuk) — A RESTOCK'S TAGS EDITED FROM ITS ROW (backlog #234, ubah-tag-is-in-every-tagged-lists-
// row-menu). The warehouse tags a restock coming to it as the selling team does — the restock pages' own gate (tagQueries
// `mayTagRestock`: every role on either side but a monitor, in every status). *Edit Tags* (`restock-action-tags-<id>`)
// leads the row's ⋯, before the door's moves; the row's one step button stays its only button. It opens the shared
// row-tag shell (a dialog titled *Tags · #<id>*, a bottom sheet on a phone) holding the restock pages' Tag box
// (`compact`); the answer is set into the list's cached page, so the row's chips change in place before the list re-reads
// (held here to prove it). The same core as the selling list's (../../restock-selling/stories/TagEdit.stories.tsx).
//
// Gudang Pusat's queue (last 7 days): 501 (ongoing — Audit Gudang, Prioritas, Lebaran 2026), 502 (arrived — Prioritas)
// and Toko Kenanga's 506 (ongoing — Barang Promo).

const routes = [
  { path: "/inventories/restock", element: <RestockWarehousePage /> },
  marker("/inventories/restock/:requestId", "at-restock-detail"),
  marker("/inventories/restock/:requestId/accept", "at-restock-accept"),
];

const AtPrioritas = routedPage(routes, `/inventories/restock?tag=${TAG.prioritas}`);

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/TagEdit",
  ...WAREHOUSE_META,
  parameters: { ...WAREHOUSE_META.parameters, viewport: { options: TAG_VIEWPORTS } },
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

/** The row's tags by name — its chips, then the ones its `+N` names — none when the row draws no chips. */
function rowTags(canvas: Canvas, id: string): string[] {
  const chips = canvas.queryByTestId(`restock-tags-${id}`);
  if (!chips) return [];
  const shown = [...chips.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent ?? "");
  const more = canvas.queryByTestId(`restock-tags-${id}-more`);

  return more ? [...shown, ...(more.getAttribute("title") ?? "").split(", ")] : shown;
}

/** The buttons drawn IN the row (or block) — its step; the menu's items are portalled elsewhere. */
const buttonsOf = (row: HTMLElement) =>
  [...row.querySelectorAll<HTMLElement>("[data-testid^='restock-action-']")].map((el) => el.dataset.testid ?? "");

const shownIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='restock-row-']")]
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^restock-row-\d+$/.test(id))
    .map((id) => id.replace("restock-row-", ""))
    .sort();

/**
 * The row's ⋯ → *Edit Tags* — the dialog (a sheet on a phone), once it is live: in, holding the focus and hearing Esc and
 * a click outside (layerHears).
 */
async function openRowTags(canvas: Canvas, id: string): Promise<HTMLElement> {
  const menu =
    window.innerWidth < 768
      ? await openRowSheet(canvas.getByTestId(`restock-actions-${id}`), `restock-row-menu-${id}`)
      : (await openRowMenu(canvas.getByTestId(`restock-row-${id}`), `restock-row-menu-${id}`)).menu;
  await pickRowMenuItem(menu, `restock-action-tags-${id}`);
  const popup = await screen.findByTestId(`restock-list-tag-popup-${id}`, {}, { timeout: 3000 });
  await layerHears(popup);
  return popup;
}

/** Picks the tag from the add list once it is placed, and waits until the pick has settled (the list closed, the box's focus back). */
async function pickTag(popup: HTMLElement, tagId: bigint) {
  await userEvent.click(within(popup).getByTestId("restock-tag-add-input"));
  const options = await screen.findByTestId("restock-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(options).toBeVisible(), { timeout: 5000 });
  await comboboxListTakesAClick(options);
  const option = screen.getByTestId(`restock-tag-add-option-${tagId}`);
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
  await comboboxPickSettled(options);
}

/** Runs `act` with the list's re-read HELD — what the row shows meanwhile came from the write's answer. */
async function withTheListReReadHeld(act: () => Promise<void>) {
  const held = holdRpc(restockClient, "restockRequestList");
  try {
    await act();
  } finally {
    held.restore();
  }
}

/**
 * EDIT TAGS LEADS THE MENU — 502 (arrived): its button stays *Accept*, alone; its ⋯ holds *Edit Tags*, then Accept and
 * Print. The dialog (*Tags · #502*, no hint, no Manage tags) puts Lebaran 2026 on as the warehouse (team 11) and the
 * row's first chip + `+N` change in place while the list's re-read is still out; *Done* closes it, the focus back on the
 * row's ⋯; the restock never opened.
 */
export const InboundAddFromTheRow: Story = {
  name: "Restok Masuk — Edit Tags leads the ⋯; add, the chips change in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(buttonsOf(canvas.getByTestId("restock-row-502"))).toEqual(["restock-action-accept-502"]);
    await expect(rowTags(canvas, "502")).toEqual(["Prioritas"]);

    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-502"), "restock-row-menu-502");
    await expect(rowMenuOrder(menu)).toEqual([
      "restock-row-menu-502-title",
      "restock-action-tags-502",
      "restock-action-accept-502-menu",
      "restock-action-labels-502",
    ]);
    await expect(within(menu).getByTestId("restock-action-tags-502")).toHaveTextContent("Edit Tags");
    await pickRowMenuItem(menu, "restock-action-tags-502");

    const dialog = await screen.findByTestId("restock-list-tag-popup-502", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(within(dialog).getByText("Tags · #502")).toBeVisible();
    await expect(within(dialog).queryByTestId("restock-tags-hint")).toBeNull();
    await expect(within(dialog).queryByTestId("restock-tag-manage")).toBeNull();

    await withTheListReReadHeld(async () => {
      await pickTag(dialog, TAG.lebaran);
      await waitFor(() => expect(rowTags(canvas, "502")).toEqual(["Lebaran 2026", "Prioritas"]));
    });
    await expect(restockTagScenario.calls.at(-1)).toEqual({ rpc: "RestockRequestTagAdd", teamId: 11n, requestId: 502n, tagId: TAG.lebaran });
    await expect(buttonsOf(canvas.getByTestId("restock-row-502"))).toEqual(["restock-action-accept-502"]);

    await userEvent.click(within(dialog).getByTestId("restock-list-tag-done-502"));
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(canvas.getByTestId("restock-actions-502")), { timeout: 3000 });
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

/**
 * × IN THE DIALOG — the warehouse takes Toko Kenanga's *Barang Promo* off 506; its Tag cell empties in place, to its round +
 * (the-restock-tag-cell-offers-a-plus-and-darkens).
 */
export const InboundRemoveFromTheRow: Story = {
  name: "Restok Masuk — × takes a seller's tag off in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "506")).toEqual(["Barang Promo"]);
    const dialog = await openRowTags(canvas, "506");

    await withTheListReReadHeld(async () => {
      await userEvent.click(within(dialog).getByTestId(`restock-tag-${TAG.promo}-remove`));
      await waitFor(() => expect(rowTags(canvas, "506")).toEqual([]));
      await expect(within(canvas.getByTestId("restock-tags-cell-506")).getByTestId("restock-tags-add-506")).toBeVisible();
    });
    await expect(restockTagScenario.calls.at(-1)).toEqual({ rpc: "RestockRequestTagRemove", teamId: 11n, requestId: 506n, tagId: TAG.promo });
  },
};

/**
 * A MONITOR TAGS NOTHING — the admin team reading Gudang Pusat keeps Print alone: 502's menu holds Print, no Edit Tags;
 * 501 still offers nothing, so it has no ⋯.
 */
export const InboundMonitorHasNoEditTags: Story = {
  name: "Restok Masuk — a monitor keeps Print, no Edit Tags",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "502")).toEqual(["Prioritas"]);
    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-502"), "restock-row-menu-502");
    await expect(rowMenuOrder(menu)).toEqual(["restock-row-menu-502-title", "restock-action-labels-502"]);
    await expect(screen.queryAllByTestId(/^restock-action-tags-/)).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByTestId("restock-actions-501")).toBeNull();
  },
};

/**
 * A TAG-FILTERED QUEUE (`?tag=11`, Prioritas: 501 and 502) — Prioritas comes off 502 from its row: at the re-read 502
 * leaves the queue, and the page's open dialog goes with it.
 */
export const InboundFilteredListDropsTheRow: Story = {
  name: "Restok Masuk — a Tag-filtered queue drops the row, its dialog with it",
  render: () => <AtPrioritas />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(shownIds(canvasElement)).toEqual(["501", "502"]));

    const dialog = await openRowTags(canvas, "502");
    await userEvent.click(within(dialog).getByTestId(`restock-tag-${TAG.prioritas}-remove`));
    await waitFor(() => expect(shownIds(canvasElement)).toEqual(["501"]), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());
  },
};

/**
 * ON A PHONE — 506's block keeps its *Set Arrived* button; its ⋯ sheet leads with *Edit Tags*, which opens a bottom sheet
 * holding the same box; Lebaran 2026 goes on and the block's chips show it; *Done* closes the sheet.
 */
export const InboundPhoneSheet: Story = {
  name: "Restok Masuk — phone: the block's ⋯ then Edit Tags opens a sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const block = canvas.getByTestId("restock-row-506");
    await expect(buttonsOf(block)).toEqual(["restock-action-sign-506"]);

    const menu = await openRowSheet(within(block).getByTestId("restock-actions-506"), "restock-row-menu-506");
    await expect(rowMenuOrder(menu)).toEqual([
      "restock-row-menu-506-title",
      "restock-action-tags-506",
      "restock-action-sign-506-menu",
      "restock-action-accept-506",
    ]);
    await pickRowMenuItem(menu, "restock-action-tags-506");
    const sheet = await screen.findByTestId("restock-list-tag-popup-506", {}, { timeout: 3000 });
    await layerHears(sheet);
    await expect(within(sheet).getByText("Tags · #506")).toBeVisible();
    await expect(sheet.getBoundingClientRect().width).toBeGreaterThanOrEqual(window.innerWidth - 1);
    // The restock's identity card fits the sheet — its status badge not pushed past the edge.
    const status = within(sheet).getByTestId("restock-list-tag-restock-506-status").getBoundingClientRect();
    await expect(status.right).toBeLessThanOrEqual(sheet.getBoundingClientRect().right);
    // A sheet from the bottom — its foot on the screen's foot (a dialog stands from the top).
    await expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1);

    await withTheListReReadHeld(async () => {
      await pickTag(sheet, TAG.lebaran);
      await waitFor(() => expect(rowTags(canvas, "506")).toEqual(["Barang Promo", "Lebaran 2026"]));
    });

    await userEvent.click(within(sheet).getByTestId("restock-list-tag-done-506"));
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-506")).toBeNull());
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

/**
 * EVERY WAY OUT GIVES THE FOCUS BACK TO THE ⋯ — 502's dialog closed four times over: Esc, *Done*, × and a click on the
 * dimmed page; each time the dialog and its backdrop go and the focus is on the row's ⋯. The page names that ⋯ for the
 * shell: the menu item that opened the dialog is gone by then, and the closing menu can take the focus back into itself
 * for the moment the dialog opens. Nothing opened the restock or wrote a tag.
 */
export const InboundEveryCloseGivesTheFocusBack: Story = {
  name: "Restok Masuk — Esc, Done, × and the backdrop close it; the focus back on the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dots = canvas.getByTestId("restock-actions-502");
    const backdrop = () => document.querySelector<HTMLElement>('[data-scope="dialog"][data-part="backdrop"]');
    const closes = async (how: string) => {
      await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());
      await waitFor(() => expect(backdrop()).toBeNull());
      await waitFor(
        () => {
          const at = document.activeElement;
          expect(at, `after ${how}: focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(dots);
        },
        { timeout: 3000 },
      );
    };
    const opened = async () => {
      const dialog = await openRowTags(canvas, "502");
      // Its focus in the add box once it has come in — the shell's first input.
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true), { timeout: 3000 });
      return dialog;
    };

    await opened();
    await userEvent.keyboard("{Escape}");
    await closes("Esc");

    await userEvent.click(within(await opened()).getByTestId("restock-list-tag-done-502"));
    await closes("Done");

    await userEvent.click(within(await opened()).getByTestId("restock-list-tag-close-502"));
    await closes("×");

    // A click on the dimmed page, at the screen's top-left corner — outside the dialog, over the list.
    const again = await opened();
    await waitFor(() => expect(backdrop()).toBeVisible(), { timeout: 5000 });
    const corner = document.elementFromPoint(8, 8) as HTMLElement;
    await expect(again.contains(corner)).toBe(false);
    await expect(canvasElement.contains(corner)).toBe(false);
    await userEvent.click(corner);
    await closes("the backdrop");

    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await expect(restockTagScenario.calls).toEqual([]);
  },
};

/**
 * UBAH TAG SHOWS THE RESTOCK FIRST (owner, 2026-12-15: *"tampilan edit tag kurang, kasih info restoknya, tagnya buat lebih
 * besar di modal, tag sistem tidak bisa dibuat oleh selling dan warehouse, tag biasa kasih icon juga"*,
 * the-ubah-tag-popup-shows-the-restock) — then *"infonya tidak perlu selengkap itu"* and *"buat semacam identity card …
 * bawahnya itu resi dan kurir"*, then *"Restok #id jadi resi saja, bold resinya copyable"* and *"tagsnya masukkan ke
 * dalam card yang punya min height"*: 501's identity card (a tile, the resi bold and copyable, the courier under it, the
 * status at its right) over the box; the chips in a card of their own, a size up from the row's, a custom one with a tag
 * icon as a system one has its lock; and that no system tag is made from a warehouse team (*"tag sistem tidak boleh
 * dibuat oleh selling dan warehouse"*).
 */
export const UbahTagShowsTheRestock: Story = {
  name: "Restok Masuk — Ubah Tag shows the restock's identity card, its tags in a card",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rowChip = canvas.getByTestId(`restock-tags-501-${TAG.audit}`);
    const popup = await openRowTags(canvas, "501");
    const inside = within(popup);

    // The identity card, before the box: the tile, the resi as its title — bold, a copy button — the courier under it,
    // the status at its right; and no more (no #id, no team, no products).
    const card = inside.getByTestId("restock-list-tag-restock-501");
    const title = inside.getByTestId("restock-list-tag-restock-501-title");
    const resi = inside.getByTestId("restock-list-tag-restock-501-receipt-value");
    await expect(title).toHaveTextContent(/^JNE0123456789$/);
    await expect(title.contains(resi)).toBe(true);
    await expect(resi.tagName).toBe("BUTTON");
    await expect(Number(getComputedStyle(resi).fontWeight)).toBeGreaterThanOrEqual(700);
    await waitFor(() => expect(inside.getByTestId("restock-list-tag-restock-501-courier")).toHaveTextContent(/^JNE$/));
    const status = inside.getByTestId("restock-list-tag-restock-501-status");
    await expect(status).toHaveTextContent("Ongoing");
    await expect(card).not.toHaveTextContent("#501");
    await expect(card).not.toHaveTextContent("Toko Melati");
    await expect(card).not.toHaveTextContent("64 pcs");
    const tile = inside.getByTestId("restock-list-tag-restock-501-tile").getBoundingClientRect();
    const named = title.getBoundingClientRect();
    const under = inside.getByTestId("restock-list-tag-restock-501-courier").getBoundingClientRect();
    await expect(tile.right).toBeLessThanOrEqual(named.left);
    await expect(under.top).toBeGreaterThanOrEqual(named.bottom - 1);
    await expect(status.getBoundingClientRect().left).toBeGreaterThan(named.right);
    const box = inside.getByTestId("restock-tags-box");
    await expect(card.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // The chips in a card of their own, at least 6rem tall though 501's three fit on one row; the add box under it.
    const tagsCard = inside.getByTestId("restock-tags-card");
    await expect(tagsCard.contains(inside.getByTestId("restock-tags"))).toBe(true);
    await expect(tagsCard.getBoundingClientRect().height).toBeGreaterThanOrEqual(96);
    await expect(tagsCard.contains(inside.getByTestId("restock-tag-add"))).toBe(false);
    await expect(
      tagsCard.compareDocumentPosition(inside.getByTestId("restock-tag-add")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // A size up from the row's chip; the system one locked, a custom one with its tag icon.
    const system = inside.getByTestId(`restock-tag-${TAG.audit}`);
    await expect(system.getBoundingClientRect().height).toBeGreaterThan(rowChip.getBoundingClientRect().height);
    await expect(inside.getByTestId(`restock-tag-${TAG.audit}-lock`)).toBeInTheDocument();
    await expect(inside.getByTestId(`restock-tag-${TAG.prioritas}-icon`)).toBeInTheDocument();
    await expect(inside.queryByTestId(`restock-tag-${TAG.prioritas}-lock`)).toBeNull();
    // The row's own chip keeps its room for the name — no icon there.
    await expect(canvas.queryByTestId(`restock-tags-501-${TAG.prioritas}-icon`)).toBeNull();

    // No system tag is made from a warehouse team — said, under the add box.
    await expect(inside.getByTestId("restock-tags-system-note")).toHaveTextContent(
      "System tags can't be created by selling or warehouse teams — only regular tags here.",
    );
  },
};

/**
 * AN EMPTY TAG CELL OFFERS A + AND THE CELL DARKENS (owner, 2026-12-17: *"sama di list restok tag, kasih badge + circle untuk
 * yang kosong, hover kolomnya bgnya buat lebih gelap khusus di tag ini"*, the-restock-tag-cell-offers-a-plus-and-darkens) —
 * 506 with its one tag taken off: a round grey + where the chips were, named *Edit Tags*. Under the pointer the Tag cell
 * alone goes a step darker than the lit row; pointing at another cell lights the row and leaves the Tag cell as the rest.
 * A click on the + opens Ubah Tag, as the cell does (a-cell-with-a-modal-opens-it-not-the-record).
 */
export const InboundEmptyTagCellOffersAPlus: Story = {
  name: "Restok Masuk — an empty Tag cell offers a +, darker under the pointer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("restock-tags-add-502")).toBeNull();
    const dialog = await openRowTags(canvas, "506");
    await userEvent.click(within(dialog).getByTestId(`restock-tag-${TAG.promo}-remove`));
    await waitFor(() => expect(rowTags(canvas, "506")).toEqual([]));
    await userEvent.click(within(dialog).getByTestId("restock-list-tag-done-506"));
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-506")).toBeNull());

    const plus = await canvas.findByTestId("restock-tags-add-506");
    await expect(plus).toHaveAccessibleName("Edit Tags");
    await expect(plus.querySelector("svg")).not.toBeNull();
    await expect(parseFloat(getComputedStyle(plus).borderTopLeftRadius)).toBeGreaterThanOrEqual(plus.offsetHeight / 2 - 1);
    await expect(Math.abs(plus.offsetWidth - plus.offsetHeight)).toBeLessThan(1);

    const row = canvas.getByTestId("restock-row-506");
    const cell = canvas.getByTestId("restock-tags-cell-506");
    const other = row.querySelector("td")!;
    const bg = (el: Element) => getComputedStyle(el).backgroundColor;
    // A synthetic pointer sets no CSS :hover, so the story drives it with data-hover, which Chakra's _hover honours (and
    // the cell's own rule names). Pointing at the row's first cell: the row lit, the Tag cell with it.
    row.setAttribute("data-hover", "");
    await waitFor(() => expect(bg(other)).not.toBe("rgba(0, 0, 0, 0)"));
    await expect(bg(cell)).toBe(bg(other));
    // Pointing at the Tag cell: a step darker than the lit row.
    cell.setAttribute("data-hover", "");
    await waitFor(() => expect(bg(cell)).not.toBe(bg(other)));
    const luma = (c: string) => {
      const [r, g, b] = (c.match(/\d+/g) ?? []).map(Number);
      return 0.299 * r + 0.587 * g + 0.114 * b;
    };
    await expect(luma(bg(cell))).toBeLessThan(luma(bg(other)));
    cell.removeAttribute("data-hover");
    row.removeAttribute("data-hover");

    await userEvent.click(plus);
    const popup = await screen.findByTestId("restock-list-tag-popup-506", {}, { timeout: 3000 });
    await layerHears(popup);
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};
