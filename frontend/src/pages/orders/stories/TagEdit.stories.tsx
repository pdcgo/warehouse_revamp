import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, NEXT_TAG_ID, PHONE, TAG, TAG_VIEWPORTS, orderTagScenario } from "../../../../.storybook/orderTagScenario";
import { asAdminTeam, asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { orderClient } from "../../../api/clients";
import { dialogGivesTheFocusBack, openRowMenu, openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../../components/chrome/layerStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { OrderDetailPage } from "../../order-detail";
import { OrdersPage } from "../index";
import { rowIds } from "./kit";

// PESANAN — AN ORDER'S TAGS EDITED FROM ITS ROW (backlog #233, ubah-tag-is-in-every-tagged-lists-row-menu). For whoever may
// tag the order — the order pages' own gate: the acting team is one of the order's two sides, every role but a monitor,
// every status; from the root team the order's selling team (root-manages-every-teams-orders-from-the-root-team) — the
// row's ⋯ offers *Edit Tags* (after *Change Shop*, before the moves). It opens the shared row-tag shell (RowTagsPopup, the
// custom-shipment lists' own): a dialog as the menu's other edits open, titled *Tags · <the order's ref>*, × and *Done* —
// a bottom sheet on a phone — holding the order pages' Tag box (OrderTagsBox `compact`: no hint, no *Manage order tags*).
// The answer is set into the list's cached page, so the row's chip changes in place before the list re-reads — each
// story holds that re-read (holdRpc) to prove it — and into the order page's cache when it was opened before. Nothing of
// it opens the order. The chips and the filter: Tags.stories.tsx.
//
// The scene (orderTagScenario.ts): Toko Melati's 101 carries Kemasan Ulang + Kirim Pagi + VIP, 103 an admin's *Audit
// Admin*, 104 VIP, 105 Kemasan Ulang, 102 none; 107 is cancelled (shipped from Gudang Cabang); Toko Kenanga's 110 carries
// Bonus Stiker. A desktop row draws its FIRST chip + `+N` naming the rest (#223).

const routes = [
  {
    path: "/orders",
    element: (
      <>
        <OrdersPage />
        <LocationProbe hidden />
      </>
    ),
  },
  { path: "/orders/:orderId", element: <OrderDetailPage /> },
];

const AtAll = routedPage(routes, "/orders");
const AtVip = routedPage(routes, `/orders?tag=${TAG.vip}`);

const meta = {
  title: "Pages/Selling/Orders/List/TagEdit",
  component: OrdersPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: TAG_VIEWPORTS } },
  beforeEach: asTeam(12n),
  globals: DESKTOP,
  render: () => <AtAll />,
} satisfies Meta<typeof OrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

async function loaded(canvasElement: HTMLElement, first = "order-row-101") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  return canvas;
}

/** The row's tags by name — its chips, then the ones its `+N` names — none when the row draws no chips. */
function rowTags(canvas: Canvas, id: string): string[] {
  const chips = canvas.queryByTestId(`order-tags-${id}`);
  if (!chips) return [];
  const shown = [...chips.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent ?? "");
  const more = canvas.queryByTestId(`order-tags-${id}-more`);

  return more ? [...shown, ...(more.getAttribute("title") ?? "").split(", ")] : shown;
}

const chipNames = (el: HTMLElement) => [...el.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent);

/**
 * The row's ⋯ → *Edit Tags* — a phone's card held — and the dialog (a sheet on a phone), once it is live: in, holding the focus and hearing Esc and
 * a click outside (layerHears).
 */
async function openRowTags(canvas: Canvas, id: string): Promise<HTMLElement> {
  const menu =
    window.innerWidth < 768
      ? await holdForActs(canvas.getByTestId(`order-row-${id}`), `order-menu-${id}`)
      : (await openRowMenu(canvas.getByTestId(`order-row-${id}`), `order-menu-${id}`)).menu;
  await pickRowMenuItem(menu, `order-editTags-${id}`);
  const popup = await screen.findByTestId(`order-list-tag-popup-${id}`, {}, { timeout: 3000 });
  await layerHears(popup);
  return popup;
}

/** The add box opened (its options are portalled), its list placed — typed into when `text` is given. */
async function addBox(popup: HTMLElement, text = "") {
  const input = within(popup).getByTestId("order-tag-add-input");
  await userEvent.click(input);
  if (text) await userEvent.type(input, text, { delay: 40 });
  const options = await screen.findByTestId("order-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(options).toBeVisible());
  await comboboxListTakesAClick(options);
}

/** Picks the tag from the add list, and waits until the pick has settled (the list closed, the box's focus back). */
async function pickTag(popup: HTMLElement, tagId: bigint) {
  await addBox(popup);
  const option = screen.getByTestId(`order-tag-add-option-${tagId}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await comboboxPickSettled(screen.getByTestId("order-tag-add-options"));
}

/** Runs `act` with the list's re-read HELD — what the row shows meanwhile came from the write's answer. */
async function withTheListReReadHeld(act: (held: { reReads: () => number }) => Promise<void>) {
  const held = holdRpc(orderClient, "orderList");
  try {
    await act({ reReads: () => callsOf(orderClient.orderList).length });
  } finally {
    held.restore();
  }
}

/** The order page's own read held — what it shows meanwhile is its cached answer. */
async function withTheOrderReadHeld(act: () => Promise<void>) {
  const held = holdRpc(orderClient, "orderDetail");
  try {
    await act();
  } finally {
    held.restore();
  }
}

/** The dialog's backdrop — the page dimmed behind it. */
const backdropOf = () => document.querySelector<HTMLElement>('[data-scope="dialog"][data-part="backdrop"]');

/** An open dialog's box once its opening motion has settled — two reads 100 ms apart agree. */
async function settledBox(el: HTMLElement): Promise<DOMRect> {
  let last = "";
  let box = el.getBoundingClientRect();
  await waitFor(
    () => {
      box = el.getBoundingClientRect();
      const now = [box.left, box.top, box.width, box.height].map(Math.round).join(",");
      const still = now === last;
      last = now;
      expect(still).toBe(true);
    },
    { timeout: 3000, interval: 100 },
  );
  return box;
}

/** The row can take a click again (a closed dialog's lock on the page has gone). */
const rowClickable = (canvas: Canvas, id: string) =>
  waitFor(() => expect(canvas.getByTestId(`order-row-${id}`)).toHaveStyle({ pointerEvents: "auto" }));

/**
 * THE TAG CELL OPENS THE EDITOR TOO (a-tag-cell-offers-a-plus-and-opens-its-editor) — a click on 102's round + opens its
 * dialog, and so does a click on 101's chips; never the order.
 */
export const TheTagCellOpensIt: Story = {
  name: "Desktop — the tag cell opens Edit Tags",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const [id, target] of [
      ["102", "order-tags-add-102"],
      ["101", "order-tags-101"],
    ] as const) {
      await rowClickable(canvas, id);
      await userEvent.click(canvas.getByTestId(target));
      await layerHears(await screen.findByTestId(`order-list-tag-popup-${id}`, {}, { timeout: 3000 }));
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByTestId(`order-list-tag-popup-${id}`)).toBeNull());
    }
    await expect(canvas.queryByTestId("order-detail-back")).toBeNull();
  },
};

/**
 * ADD FROM THE ROW — 102 carries no tag. Its ⋯ offers *Edit Tags*; it opens a dialog (modal, centred across the screen,
 * over a backdrop) titled *Tags · TK-88120347* — the row's name as its menu's title says it — holding the order pages'
 * box: its empty line and the add box, no hint, no *Manage order tags*. Picking VIP puts it on (OrderTagAdd, 102) and the
 * chip shows in the row AND the dialog while the list's re-read is still out; the order never opens.
 */
export const AddFromTheRow: Story = {
  name: "Desktop — ⋯ → Edit Tags → add, the chip shows in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "102")).toEqual([]);

    const { menu } = await openRowMenu(canvas.getByTestId("order-row-102"), "order-menu-102");
    await expect(within(menu).getByTestId("order-menu-102-title")).toHaveTextContent("Order TK-88120347");
    await expect(within(menu).getByTestId("order-editTags-102")).toHaveTextContent("Edit Tags");
    await pickRowMenuItem(menu, "order-editTags-102");

    const dialog = await screen.findByTestId("order-list-tag-popup-102", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    const box = await settledBox(dialog);
    await expect(Math.abs(box.left + box.width / 2 - window.innerWidth / 2)).toBeLessThanOrEqual(1);
    await waitFor(() => expect(backdropOf()).toBeVisible());
    await expect(within(dialog).getByText("Tags · TK-88120347")).toBeVisible();
    await expect(within(dialog).getByTestId("order-tags-box")).toHaveTextContent("No tags on this order yet.");
    await expect(within(dialog).queryByTestId("order-tags-hint")).toBeNull();
    await expect(within(dialog).queryByTestId("order-tag-manage")).toBeNull();
    await expect(within(dialog).getByTestId("order-list-tag-done-102")).toHaveTextContent("Done");

    await withTheListReReadHeld(async ({ reReads }) => {
      await pickTag(dialog, TAG.vip);
      await waitFor(() => expect(rowTags(canvas, "102")).toEqual(["VIP"]));
      await expect(within(dialog).getByTestId(`order-tag-${TAG.vip}`)).toBeVisible();
      await waitFor(() => expect(reReads()).toBeGreaterThan(0));
    });

    await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagAdd", orderId: 102n, tagId: TAG.vip });
    await waitFor(() => expect(rowTags(canvas, "102")).toEqual(["VIP"]));
    await expect(canvas.queryByTestId("order-detail-back")).toBeNull();
  },
};

/**
 * BUAT TAG FROM THE ROW — a name nobody has used is made (OrderTagCreate) and put on 105 at once; the row shows it. (Not
 * held: a make waits for the orders' re-read before the put-on, as on the order's page — AddFromTheRow pins the in-place
 * answer.)
 */
export const CreateFromTheRow: Story = {
  name: "Desktop — Buat tag from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openRowTags(canvas, "105");

    await addBox(dialog, "Kirim Sore");
    await userEvent.click(screen.getByTestId("order-tag-add-create-custom"));
    await waitFor(() => expect(rowTags(canvas, "105")).toEqual(["Kemasan Ulang", "Kirim Sore"]), { timeout: 4000 });

    await expect(orderTagScenario.calls).toEqual([
      { rpc: "OrderTagCreate", name: "Kirim Sore" },
      { rpc: "OrderTagAdd", orderId: 105n, tagId: NEXT_TAG_ID },
    ]);
    await expect(within(dialog).getByTestId(`order-tag-${NEXT_TAG_ID}`)).toHaveTextContent("Kirim Sore");
  },
};

/** × IN THE DIALOG — Kemasan Ulang comes off 101 (OrderTagRemove): the row's first chip is Kirim Pagi now, its `+1` VIP. */
export const RemoveFromTheRow: Story = {
  name: "Desktop — × in the dialog takes a tag off",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "101")).toEqual(["Kemasan Ulang", "Kirim Pagi", "VIP"]);
    const dialog = await openRowTags(canvas, "101");
    await expect(chipNames(within(dialog).getByTestId("order-tags"))).toEqual(["Kemasan Ulang", "Kirim Pagi", "VIP"]);

    await withTheListReReadHeld(async () => {
      await userEvent.click(within(dialog).getByTestId(`order-tag-${TAG.kemasanUlang}-remove`));
      await waitFor(() => expect(rowTags(canvas, "101")).toEqual(["Kirim Pagi", "VIP"]));
      await expect(canvas.getByTestId("order-tags-101-more")).toHaveTextContent("+1");
    });

    await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagRemove", orderId: 101n, tagId: TAG.kemasanUlang });
  },
};

/**
 * THE DIALOG CLOSES FOUR WAYS, AND NEVER OPENS THE ORDER — Esc, *Done*, × and a click on the dimmed page each close 104's
 * dialog, and the focus is back on the row's ⋯ each time; its focus starts in the add box. No tag is written, and the
 * order's page never opens.
 */
export const DialogClosesAndNeverOpensTheOrder: Story = {
  name: "Desktop — Esc, Done, × and the backdrop close it; the order stays closed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);
    const dots = canvas.getByTestId("order-actions-104");

    const closes = async (how: string) => {
      await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-104")).toBeNull());
      await waitFor(() => expect(backdropOf()).toBeNull());
      await waitFor(() => expect(document.activeElement, `after ${how}`).toBe(dots), { timeout: 3000 });
    };

    const dialog = await openRowTags(canvas, "104");
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByTestId("order-tag-add-input")));
    await userEvent.keyboard("{Escape}");
    await closes("Esc");

    await userEvent.click(within(await openRowTags(canvas, "104")).getByTestId("order-list-tag-done-104"));
    await closes("Done");

    await userEvent.click(within(await openRowTags(canvas, "104")).getByTestId("order-list-tag-close-104"));
    await closes("×");

    const again = await openRowTags(canvas, "104");
    await settledBox(again);
    const corner = document.elementFromPoint(8, 8) as HTMLElement;
    await expect(again.contains(corner)).toBe(false);
    await userEvent.click(corner);
    await closes("the backdrop");

    await expect(canvas.queryByTestId("order-detail-back")).toBeNull();
    await expect(orderTagScenario.calls).toEqual([]);
  },
};

/**
 * EVERY STATUS — 107 is cancelled: no step of the order is left, so its menu held only the shop fix (*Change Shop*); now
 * *Edit Tags* follows it, titled *Tags · #107* (it has no marketplace reference), and Pre-order goes on.
 */
export const ACancelledOrderIsTaggedToo: Story = {
  name: "Every status — a cancelled order's ⋯ holds Edit Tags",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "order-row-107");
    const { menu } = await openRowMenu(canvas.getByTestId("order-row-107"), "order-menu-107");
    await expect(rowMenuOrder(menu)).toEqual(["order-menu-107-title", "order-changeShop-107", "order-editTags-107"]);
    await pickRowMenuItem(menu, "order-editTags-107");
    const dialog = await screen.findByTestId("order-list-tag-popup-107", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(within(dialog).getByText("Tags · #107")).toBeVisible();

    await pickTag(dialog, TAG.preOrder);
    await waitFor(() => expect(rowTags(canvas, "107")).toEqual(["Pre-order"]));
    await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagAdd", orderId: 107n, tagId: TAG.preOrder });
  },
};

/**
 * A MONITOR TAGS NOTHING — the admin team reading Toko Melati: no row's menu holds *Edit Tags* (101's ⋯, if drawn, has
 * none), and 107 — whose only item would be *Edit Tags* — draws no ⋯ at all. The chips stay.
 */
export const AMonitorHasNoEditTags: Story = {
  name: "Monitor — the chips, no Edit Tags",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "101")).toEqual(["Kemasan Ulang", "Kirim Pagi", "VIP"]);
    await expect(canvas.queryByTestId("order-actions-107")).toBeNull();
    const dots = canvas.queryByTestId("order-actions-101");
    if (dots) {
      const menu = await openRowSheet(dots, "order-menu-101");
      await expect(within(menu).queryByTestId("order-editTags-101")).toBeNull();
    }
    await expect(screen.queryAllByTestId(/^order-editTags-/)).toHaveLength(0);
  },
};

/**
 * THE ROOT TEAM, ON A TEAM'S ORDER — Root in the root team reads every team's orders: Toko Kenanga's 110 is tagged from
 * its row AS Kenanga (13) — the order's selling team, never the root team, whose id finds no order; Pre-order shows in place.
 */
export const RootTeamTagsAsTheOrdersTeam: Story = {
  name: "Root team — tags another team's order as that team",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "order-row-110");
    const sent = spyOn(orderClient, "orderTagAdd");
    try {
      const dialog = await openRowTags(canvas, "110");
      await expect(within(dialog).getByText("Tags · SP-2410-1002")).toBeVisible();
      await pickTag(dialog, TAG.preOrder);
      await waitFor(() => expect(rowTags(canvas, "110")).toEqual(["Bonus Stiker", "Pre-order"]));
      await expect(callsOf(sent).at(-1)?.[0]).toMatchObject({ teamId: 13n, orderId: 110n, tagId: TAG.preOrder });
      await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagAdd", orderId: 110n, tagId: TAG.preOrder });
    } finally {
      sent.mockRestore();
    }
  },
};

/**
 * A TAG-FILTERED LIST (`?tag=11`, VIP: 101 and 104) — VIP comes off 104 from its row: at the list's re-read 104 no longer
 * carries the picked tag and leaves the list, its open dialog with it.
 */
export const AFilteredListDropsTheRow: Story = {
  name: "Tag filter — the row leaves at the re-read, its dialog with it",
  render: () => <AtVip />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["101", "104"]));

    const dialog = await openRowTags(canvas, "104");
    await userEvent.click(within(dialog).getByTestId(`order-tag-${TAG.vip}-remove`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["101"]), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-104")).toBeNull());
    await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagRemove", orderId: 104n, tagId: TAG.vip });
  },
};

/**
 * THE ORDER PAGE OPENS WITH THE ROW'S NEW TAG — 102's page was opened before (its answer cached); back on the list, VIP
 * goes on from the row; opened again, the page's Tag box shows it while the page's own re-read is still out.
 */
export const TheOrderPageFollows: Story = {
  name: "Desktop — the order's page opens with the row's new tag",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("order-row-102"));
    await canvas.findByTestId("order-tags-box", {}, { timeout: 4000 });
    await userEvent.click(canvas.getAllByTestId("order-detail-back")[0]!);
    await loaded(canvasElement);

    const dialog = await openRowTags(canvas, "102");
    await pickTag(dialog, TAG.vip);
    await waitFor(() => expect(rowTags(canvas, "102")).toEqual(["VIP"]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-102")).toBeNull());

    await withTheOrderReadHeld(async () => {
      await rowClickable(canvas, "102");
      await userEvent.click(canvas.getByTestId("order-row-102"));
      const box = await canvas.findByTestId("order-tags-box", {}, { timeout: 4000 });
      await waitFor(() => expect(chipNames(box)).toEqual(["VIP"]));
    });
  },
};

/**
 * ON A PHONE — 102's card, held, opens its acts as a sheet, whose *Edit Tags* opens a bottom sheet holding the same box (the
 * menu's sheet gone); VIP goes on and the row shows it; *Done* closes the sheet; the order never opened.
 */
export const PhoneSheet: Story = {
  name: "Phone — a held card's Edit Tags opens a sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const sheet = await openRowTags(canvas, "102");
    await waitFor(() => expect(screen.queryByTestId("order-menu-102")).toBeNull());
    await expect(sheet.getAttribute("role")).toBe("dialog");
    await expect(within(sheet).getByText("Tags · TK-88120347")).toBeVisible();
    await expect(sheet.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight + 1);
    await expect(sheet.getBoundingClientRect().width).toBeGreaterThanOrEqual(window.innerWidth - 1);

    await withTheListReReadHeld(async () => {
      await pickTag(sheet, TAG.vip);
      await waitFor(() => expect(rowTags(canvas, "102")).toEqual(["VIP"]));
    });

    await userEvent.click(within(sheet).getByTestId("order-list-tag-done-102"));
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-102")).toBeNull());
    await expect(canvas.queryByTestId("order-detail-back")).toBeNull();
  },
};

/**
 * A ROW-MENU CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ TOO — every time (#240): pending 101's ⋯ → Cancel (its confirm),
 * then Esc, three times over with the pointer left where the item was; the focus is back on the ⋯ each time.
 */
export const CancelsConfirmGivesTheFocusBack: Story = {
  name: "Desktop — Cancel's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("order-row-101"), "order-menu-101", "order-cancel-101");
  },
};
