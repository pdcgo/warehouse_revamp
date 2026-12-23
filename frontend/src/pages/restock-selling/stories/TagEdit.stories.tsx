import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG, TAG_VIEWPORTS, restockTagScenario } from "../../../../.storybook/restockTagKit";
import { asAdminTeam, asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { restockClient } from "../../../api/clients";
import { openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../../components/chrome/layerStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RestockSellingDetailPage } from "../../restock-selling-detail";
import { RestockSellingPage } from "../index";
import { SELLING_META, loaded, openActs } from "./kit";

// RESTOCK SELLING — A RESTOCK'S TAGS EDITED FROM ITS ROW (backlog #234, ubah-tag-is-in-every-tagged-lists-row-menu). For
// whoever may tag the restock — the restock pages' own gate (tagQueries `mayTagRestock`: every role on either side but a
// monitor, in every status) — the row's ⋯ offers *Edit Tags* (`restock-action-tags-<id>`) with the menu's other edits:
// after Edit / Edit Lines, before Notes and the moves. It opens the shared row-tag shell (RowTagsPopup, the order and
// custom-shipment lists' own): a dialog as the menu's other edits open, titled *Tags · #<id>* (the row's name as its
// menu's title says it), × and *Done* — a bottom sheet on a phone's block — holding the restock pages' Tag box
// (RestockTagsBox `compact`: no hint line, no Manage tags). The write's answer is set into the list's cached page, so the
// row's chips change in place before the list re-reads (held here to prove it), and into the restock's own read when its
// page was opened before. Mounted by the page beside the rows, it gives the focus back to the row's ⋯.
//
// The scene (restockTagScenario.ts): Toko Melati's 501 carries the admins' *Audit Gudang* + Prioritas + Lebaran 2026,
// 502 Prioritas, 503 the app's Barang kurang + Barang rusak + Retur ke Supplier, 505 (cancelled) none.

const routes = [
  { path: "/inventories/restock", element: <RestockSellingPage /> },
  { path: "/inventories/restock/:requestId", element: <RestockSellingDetailPage /> },
  marker("/inventories/restock/:requestId/edit", "at-restock-edit"),
];

const AtAll = routedPage(routes, "/inventories/restock");
const AtPrioritas = routedPage(routes, `/inventories/restock?tag=${TAG.prioritas}`);

const meta = {
  title: "Pages/Selling/Inventories/Restock/List/TagEdit",
  ...SELLING_META,
  component: AtAll,
  parameters: { ...SELLING_META.parameters, viewport: { options: TAG_VIEWPORTS } },
  globals: DESKTOP,
  render: () => <AtAll />,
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

const shownIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='restock-row-']")]
    .map((el) => el.getAttribute("data-testid")!.replace(/^restock-row-/, ""))
    .sort();

/**
 * The row's ⋯ → *Edit Tags* — the dialog (a sheet on a phone), once it is live: in, holding the focus and hearing Esc and
 * a click outside (layerHears).
 */
async function openRowTags(canvas: Canvas, id: string): Promise<HTMLElement> {
  const menu =
    window.innerWidth < 768
      ? await openActs(canvas, Number(id))
      : (await openRowMenu(canvas.getByTestId(`restock-row-${id}`), `restock-menu-${id}`)).menu;
  await pickRowMenuItem(menu, `restock-action-tags-${id}`);
  const popup = await screen.findByTestId(`restock-list-tag-popup-${id}`, {}, { timeout: 3000 });
  await layerHears(popup);
  return popup;
}

/** The add box opened (its options are portalled, read off `screen`), its list placed — typed into when `text` is given. */
async function addBox(popup: HTMLElement, text = "") {
  const input = within(popup).getByTestId("restock-tag-add-input");
  await userEvent.click(input);
  if (text) await userEvent.type(input, text, { delay: 40 });
  const options = await screen.findByTestId("restock-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(options).toBeVisible(), { timeout: 5000 });
  await comboboxListTakesAClick(options);
}

/** Picks the tag from the add list, and waits until the pick has settled (the list closed, the box's focus back). */
async function pickTag(popup: HTMLElement, tagId: bigint) {
  await addBox(popup);
  const option = screen.getByTestId(`restock-tag-add-option-${tagId}`);
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
  await comboboxPickSettled(screen.getByTestId("restock-tag-add-options"));
}

/** Runs `act` with the list's re-read HELD — what the row shows meanwhile came from the write's answer. */
async function withTheListReReadHeld(act: (held: { reReads: () => number }) => Promise<void>) {
  const held = holdRpc(restockClient, "restockRequestList");
  try {
    await act({ reReads: () => callsOf(restockClient.restockRequestList).length });
  } finally {
    held.restore();
  }
}

/**
 * ADD FROM THE ROW — 502 (arrived) carries Prioritas. Its ⋯ (*Restock #502*) holds Edit Lines, then *Edit Tags*, then
 * Notes; it opens a dialog titled *Tags · #502* holding the restock pages' box (no hint, no Manage tags); Lebaran 2026
 * goes on (RestockRequestTagAdd) and the row's chips show it while the list's re-read is still out. *Done* closes it, the
 * focus back on the row's ⋯; the restock never opened.
 */
export const AddFromTheRow: Story = {
  name: "Desktop — ⋯ → Edit Tags → add, the chip shows in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "502")).toEqual(["Prioritas"]);

    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-502"), "restock-menu-502");
    await expect(rowMenuOrder(menu)).toEqual([
      "restock-menu-502-title",
      "restock-action-edit-lines-502",
      "restock-action-tags-502",
      "restock-action-notes-502",
    ]);
    await expect(within(menu).getByTestId("restock-action-tags-502")).toHaveTextContent("Edit Tags");
    await pickRowMenuItem(menu, "restock-action-tags-502");

    const dialog = await screen.findByTestId("restock-list-tag-popup-502", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(within(dialog).getByText("Tags · #502")).toBeVisible();
    await expect(within(dialog).getByTestId("restock-tags-box")).toHaveTextContent("Prioritas");
    await expect(within(dialog).queryByTestId("restock-tags-hint")).toBeNull();
    await expect(within(dialog).queryByTestId("restock-tag-manage")).toBeNull();

    await withTheListReReadHeld(async ({ reReads }) => {
      const before = reReads();
      await pickTag(dialog, TAG.lebaran);
      await waitFor(() => expect(rowTags(canvas, "502")).toEqual(["Lebaran 2026", "Prioritas"]));
      await waitFor(() => expect(within(dialog).getByTestId(`restock-tag-${TAG.lebaran}`)).toBeVisible());
      await waitFor(() => expect(reReads()).toBeGreaterThan(before));
    });
    await expect(restockTagScenario.calls.at(-1)).toEqual({ rpc: "RestockRequestTagAdd", teamId: 12n, requestId: 502n, tagId: TAG.lebaran });

    await userEvent.click(within(dialog).getByTestId("restock-list-tag-done-502"));
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(canvas.getByTestId("restock-actions-502")), { timeout: 3000 });
    await expect(canvas.queryByTestId("restock-detail-page")).toBeNull();
  },
};

/**
 * *CREATE TAG* FROM THE ROW — 505 is cancelled and carries none, its cell only the round +: its ⋯ still offers *Edit Tags*
 * (every status), before Notes. A new name offers *Create tag "…"*; picked, the tag is made (RestockTagCreate) and put on (RestockRequestTagAdd),
 * and the row shows it.
 */
export const CreateFromTheRow: Story = {
  name: "Desktop — a cancelled row: Create tag from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("restock-tags-505")).toBeNull();
    await expect(canvas.getByTestId("restock-tags-add-505")).toBeVisible();

    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-505"), "restock-menu-505");
    await expect(rowMenuOrder(menu)).toEqual(["restock-menu-505-title", "restock-action-tags-505", "restock-action-notes-505"]);
    await pickRowMenuItem(menu, "restock-action-tags-505");
    const dialog = await screen.findByTestId("restock-list-tag-popup-505", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("restock-tags-box")).toHaveTextContent("No tags on this restock yet.");

    await addBox(dialog, "Kirim Ulang");
    const create = screen.getByTestId("restock-tag-add-create-custom");
    await waitFor(() => expect(create).toBeVisible(), { timeout: 5000 });
    await expect(create).toHaveTextContent("Create tag “Kirim Ulang”");
    await expect(screen.queryByTestId("restock-tag-add-create-system")).toBeNull();
    await userEvent.click(create);

    await waitFor(() => expect(rowTags(canvas, "505")).toEqual(["Kirim Ulang"]), { timeout: 4000 });
    await expect(restockTagScenario.calls).toEqual([
      { rpc: "RestockTagCreate", name: "Kirim Ulang" },
      { rpc: "RestockRequestTagAdd", teamId: 12n, requestId: 505n, tagId: 16n },
    ]);
  },
};

/**
 * × IN THE DIALOG — Lebaran 2026 comes off 501 and the row's chips change in place. The admins' *Audit Gudang* is locked
 * for the team (no ×), as on the restock's page.
 */
export const RemoveFromTheRow: Story = {
  name: "Desktop — × takes a tag off; a system tag stays locked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "501")).toEqual(["Audit Gudang", "Lebaran 2026", "Prioritas"]);
    const dialog = await openRowTags(canvas, "501");
    await expect(within(dialog).getByTestId(`restock-tag-${TAG.audit}-lock`)).toBeInTheDocument();
    await expect(within(dialog).queryByTestId(`restock-tag-${TAG.audit}-remove`)).toBeNull();

    await withTheListReReadHeld(async () => {
      await userEvent.click(within(dialog).getByTestId(`restock-tag-${TAG.lebaran}-remove`));
      await waitFor(() => expect(rowTags(canvas, "501")).toEqual(["Audit Gudang", "Prioritas"]));
    });
    await expect(restockTagScenario.calls.at(-1)).toEqual({ rpc: "RestockRequestTagRemove", teamId: 12n, requestId: 501n, tagId: TAG.lebaran });
  },
};

/** A MONITOR TAGS NOTHING — the admin team reading Toko Melati: the chips are there, 501's menu holds Notes alone. */
export const AMonitorHasNoEditTags: Story = {
  name: "Monitor — the chips, no Edit Tags",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "501")).toEqual(["Audit Gudang", "Lebaran 2026", "Prioritas"]);
    const { menu } = await openRowMenu(canvas.getByTestId("restock-row-501"), "restock-menu-501");
    await expect(rowMenuOrder(menu)).toEqual(["restock-menu-501-title", "restock-action-notes-501"]);
    await expect(screen.queryAllByTestId(/^restock-action-tags-/)).toHaveLength(0);
  },
};

/**
 * ROOT TAKES AN ADMIN'S SYSTEM TAG OFF — from outside Toko Melati: 501's *Audit Gudang* carries a × in the row's dialog
 * (RestockRequestSystemTagRemove); 503's problem tags, the app's, stay locked for Root too. And Root MAKES NONE here —
 * a new name offers *Create tag "…"* alone and the note says why (owner, 2026-12-15: *"tag sistem tidak boleh dibuat oleh
 * selling dan warehouse"*, a-system-tag-is-not-made-from-a-selling-or-warehouse-team).
 */
export const RootTakesASystemTagOff: Story = {
  name: "Root — × on a system tag, makes none, the app's stay locked",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openRowTags(canvas, "501");
    await expect(within(dialog).getByTestId("restock-tags-system-note")).toHaveTextContent(
      "System tags can't be created by selling or warehouse teams",
    );
    await addBox(dialog, "Stok Opname");
    const create = screen.getByTestId("restock-tag-add-create-custom");
    await waitFor(() => expect(create).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("restock-tag-add-create-system")).toBeNull();
    await userEvent.clear(within(dialog).getByTestId("restock-tag-add-input"));
    // The emptied box shows its whole list: shut it here, or it can still be open at the Esc below, which is then the
    // list's and leaves the dialog standing.
    const options = screen.getByTestId("restock-tag-add-options");
    await comboboxListTakesAClick(options);
    await userEvent.keyboard("{Escape}");
    await comboboxPickSettled(options);
    await withTheListReReadHeld(async () => {
      await userEvent.click(within(dialog).getByTestId(`restock-tag-${TAG.audit}-remove`));
      await waitFor(() => expect(rowTags(canvas, "501")).toEqual(["Lebaran 2026", "Prioritas"]));
    });
    await expect(restockTagScenario.calls.at(-1)).toEqual({
      rpc: "RestockRequestSystemTagRemove",
      teamId: 12n,
      requestId: 501n,
      tagId: TAG.audit,
    });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-501")).toBeNull());

    const other = await openRowTags(canvas, "503");
    for (const id of [TAG.missing, TAG.broken]) {
      await expect(within(other).getByTestId(`restock-tag-${id}-lock`)).toBeInTheDocument();
      await expect(within(other).queryByTestId(`restock-tag-${id}-remove`)).toBeNull();
    }
    await expect(within(other).getByTestId(`restock-tag-${TAG.retur}-remove`)).toBeVisible();
  },
};

/**
 * A TAG-FILTERED LIST (`?tag=11`, Prioritas: 501 and 502) — Prioritas comes off 502 from its row: at the list's re-read
 * 502 leaves the list, and the page's open dialog goes with it.
 */
export const AFilteredListDropsTheRow: Story = {
  name: "Tag filter — the row leaves at the re-read, its dialog with it",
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
 * THE RESTOCK'S PAGE OPENS WITH THE ROW'S NEW TAG — 502's page was opened before (its answer cached); back on the list,
 * Lebaran 2026 goes on from the row; opened again, the page's Tag box shows it while the page's own re-read is still out.
 */
export const TheRestockPageFollows: Story = {
  name: "Desktop — the restock's page opens with the row's new tag",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-value-502"));
    await canvas.findByTestId("restock-detail-page", {}, { timeout: 4000 });
    await canvas.findByTestId("restock-tags-box", {}, { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("restock-detail-back"));
    await loaded(canvasElement);

    const dialog = await openRowTags(canvas, "502");
    await pickTag(dialog, TAG.lebaran);
    await waitFor(() => expect(rowTags(canvas, "502")).toEqual(["Lebaran 2026", "Prioritas"]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());

    const held = holdRpc(restockClient, "restockRequestDetail");
    try {
      await waitFor(() => expect(canvas.getByTestId("restock-row-502")).toHaveStyle({ pointerEvents: "auto" }));
      await userEvent.click(canvas.getByTestId("restock-value-502"));
      const box = await canvas.findByTestId("restock-tags-box", {}, { timeout: 4000 });
      await waitFor(() => expect([...box.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent)).toEqual(["Lebaran 2026", "Prioritas"]));
    } finally {
      held.restore();
    }
  },
};

/**
 * ON A PHONE — 502's card, held: its sheet holds *Edit Tags* after Edit Lines, which opens a bottom sheet holding the same
 * box (the menu's sheet gone); Lebaran 2026 goes on and the block's chips show it; *Done* closes the sheet; the restock
 * never opened.
 */
export const PhoneSheet: Story = {
  name: "Phone — a held card's Edit Tags opens a sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);

    const menu = await openActs(canvas, 502);
    await expect(rowMenuOrder(menu).filter((id) => id.startsWith("restock-action-"))).toEqual([
      "restock-action-edit-lines-502",
      "restock-action-tags-502",
      "restock-action-notes-502",
    ]);
    await pickRowMenuItem(menu, "restock-action-tags-502");
    const sheet = await screen.findByTestId("restock-list-tag-popup-502", {}, { timeout: 3000 });
    await layerHears(sheet);
    await waitFor(() => expect(screen.queryByTestId("restock-menu-502")).toBeNull());
    await expect(within(sheet).getByText("Tags · #502")).toBeVisible();
    await expect(sheet.getBoundingClientRect().width).toBeGreaterThanOrEqual(window.innerWidth - 1);
    // A sheet from the bottom — its foot on the screen's foot (a dialog stands from the top).
    await expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1);

    await withTheListReReadHeld(async () => {
      await pickTag(sheet, TAG.lebaran);
      await waitFor(() => expect(rowTags(canvas, "502")).toEqual(["Lebaran 2026", "Prioritas"]));
    });

    await userEvent.click(within(sheet).getByTestId("restock-list-tag-done-502"));
    await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-502")).toBeNull());
    await expect(canvas.queryByTestId("restock-detail-page")).toBeNull();
  },
};

/**
 * EVERY WAY OUT GIVES THE FOCUS BACK TO THE ⋯ — 501's dialog closed four times over: Esc, *Done*, × and a click on the
 * dimmed page; each time the dialog and its backdrop go and the focus is on the row's ⋯. The page names that ⋯ for the
 * shell: the menu item that opened the dialog is gone by then, and the closing menu can take the focus back into itself
 * for the moment the dialog opens. Nothing opened the restock or wrote a tag.
 */
export const EveryCloseGivesTheFocusBack: Story = {
  name: "Desktop — Esc, Done, × and the backdrop close it; the focus back on the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dots = canvas.getByTestId("restock-actions-501");
    const backdrop = () => document.querySelector<HTMLElement>('[data-scope="dialog"][data-part="backdrop"]');
    const closes = async (how: string) => {
      await waitFor(() => expect(screen.queryByTestId("restock-list-tag-popup-501")).toBeNull());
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
      const dialog = await openRowTags(canvas, "501");
      // Its focus in the add box once it has come in — the shell's first input.
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true), { timeout: 3000 });
      return dialog;
    };

    await opened();
    await userEvent.keyboard("{Escape}");
    await closes("Esc");

    await userEvent.click(within(await opened()).getByTestId("restock-list-tag-done-501"));
    await closes("Done");

    await userEvent.click(within(await opened()).getByTestId("restock-list-tag-close-501"));
    await closes("×");

    // A click on the dimmed page, at the screen's top-left corner — outside the dialog, over the list.
    const again = await opened();
    await waitFor(() => expect(backdrop()).toBeVisible(), { timeout: 5000 });
    const corner = document.elementFromPoint(8, 8) as HTMLElement;
    await expect(again.contains(corner)).toBe(false);
    await expect(canvasElement.contains(corner)).toBe(false);
    await userEvent.click(corner);
    await closes("the backdrop");

    await expect(canvas.queryByTestId("restock-detail-page")).toBeNull();
    await expect(restockTagScenario.calls).toEqual([]);
  },
};
