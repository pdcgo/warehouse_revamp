import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, SIDEBAR_OPEN, asTeam, besideTheOpenSidebar, marker, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG, TAG_VIEWPORTS, orderTagScenario } from "../../../../.storybook/orderTagScenario";
import { orderExportScenario, orderLabelScenario } from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { headerAction } from "./kit";

// THE WAREHOUSE'S ORDER LIST — ITS TAGS (backlog #100, live since the-order-tags-prototype-is-accepted). The warehouse that
// ships an order sees and filters the same tags the selling team does — the order's own (orders-have-their-own-tag-list:
// the restock tags' rules on the orders' own list), on the restock tags' accepted design
// (the-restock-tags-prototype-is-accepted): a Tags column after Status, a line of chips in a phone's block, and a Tag
// filter beside the courier's — several tags, an order shown when it carries ANY of them, kept in the address and sent as
// the list's `tag_ids` (so the tab counts follow). The stub's OrderService plays the tags (.storybook/orderTagScenario.ts).
// Since #231 (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, 🔄 2026-12-02 *Order Gudang too*) a
// desktop row shows its FIRST chip + `+N` on one line in a narrow column, as Pesanan does since #223, so no name cell is
// cut at 1440 beside the open sidebar; a phone's block keeps its line of chips (up to three).
//
// The scene: Gudang Pusat (11) ships Toko Melati's 101 (Kemasan Ulang — its own — + Kirim Pagi + VIP), 103 (an admin's
// *Audit Admin*), 104 (VIP), 105 (Kemasan Ulang) and Toko Kenanga's 110 (Bonus Stiker).

const Routed = (path: string) =>
  routedPage(
    [
      {
        path: "/warehouse-orders",
        element: (
          <>
            <PickQueuePage />
            <LocationProbe hidden />
          </>
        ),
      },
      marker("/warehouse-orders/:orderId", "at-pick-order"),
    ],
    path,
  );

const AtAll = Routed("/warehouse-orders?step=all");

const meta = {
  title: "Pages/Warehouse/Orders/List/Tags",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: TAG_VIEWPORTS } },
  beforeEach: asTeam(11n),
  globals: DESKTOP,
  render: () => <AtAll />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The row's own element — a table row on a desktop, a block on a phone. */
async function rowOf(canvasElement: HTMLElement, id: bigint) {
  const canvas = within(canvasElement);
  return waitFor(() => canvas.queryByTestId(`pick-queue-row-${id}`) ?? canvas.getByTestId(`pick-queue-block-${id}`), {
    timeout: 4000,
  });
}

/** The filter controls — behind Filter: a popover on a desktop, the bottom sheet on a phone. */
async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const open = canvas.queryByTestId("warehouse-orders-filters-open");
  if (!open) return canvas;

  await userEvent.click(open);
  const sheet = await screen.findByTestId("warehouse-orders-filters-sheet");
  await waitFor(() => expect(sheet).toBeVisible());
  return within(sheet);
}

const shownIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='pick-queue-row-'], [data-testid^='pick-queue-block-']")]
    .map((el) => el.getAttribute("data-testid")!.replace(/^pick-queue-(row|block)-/, ""))
    .sort();

/**
 * CHIPS ON EVERY ROW — a Tags column right after Status, before the dates: the selling team's tags and the warehouse's
 * own alike (101's *Kemasan Ulang* is Gudang Pusat's), another seller's too (Toko Kenanga's *Bonus Stiker* on 110), the
 * system's first and locked (103). 101's FIRST chip by name and a `+2` naming Kirim Pagi and VIP on hover, on one line
 * (#231). An order with none draws nothing.
 */
export const ChipsOnEveryRow: Story = {
  name: "Chips on every row",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    const headers = within(canvas.getByTestId("pick-queue-table"))
      .getAllByRole("columnheader")
      .map((el) => el.textContent);
    await expect(headers.indexOf("Tags")).toBe(headers.indexOf("Status") + 1);
    await expect(headers[headers.indexOf("Tags") + 1]).toBe("Date");

    const chips101 = canvas.getByTestId("order-tags-101");
    await expect([...chips101.querySelectorAll("[data-tag-type]")].map((el) => el.textContent)).toEqual(["Kemasan Ulang"]);
    const first = canvas.getByTestId(`order-tags-101-${TAG.kemasanUlang}`);
    const more = canvas.getByTestId("order-tags-101-more");
    await expect(first).toHaveAttribute("title", "Kemasan Ulang");
    await expect(more).toHaveTextContent("+2");
    await expect(more).toHaveAttribute("title", "Kirim Pagi, VIP");
    await expect(canvas.getByTestId(`order-tags-110-${TAG.bonusStiker}`)).toHaveTextContent("Bonus Stiker");
    await expect(canvas.getByTestId(`order-tags-103-${TAG.audit}-lock`)).toBeInTheDocument();
    // No tag says so — the table's "—" (no-tag-is-a-dash).
    await expect(canvas.getByTestId("order-tags-102-none")).toHaveTextContent(/^—$/);
    await expect(canvas.getByTestId("order-tags-cell-102").querySelector("[data-tag-type]")).toBeNull();

    // ONE line (#231): the first chip and its `+2` share a top, and the `+2` stays inside the narrow column.
    await expect(Math.abs(first.getBoundingClientRect().top - more.getBoundingClientRect().top)).toBeLessThan(4);
    await expect(more.getBoundingClientRect().right).toBeLessThanOrEqual(chips101.getBoundingClientRect().right + 0.5);
  },
};

/** The name cells the narrow Tag column gives the width back to (#231) — each must read whole. */
const WHOLE = ["order-created-person", "order-created-team", "order-shop-name"];

const isCut = (el: HTMLElement) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1;

/** The middle of an element's box, top to bottom — a step button and its ⋯ on one line share it. */
const middle = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.top + r.height / 2;
};

/** The story's sidebar spacer widened by `extra` px — the page as a narrower window draws it. */
function sidebarPlus(canvasElement: HTMLElement, extra: number) {
  const spacer = canvasElement.ownerDocument.querySelector<HTMLElement>('[data-testid="story-sidebar-width"]')!;
  spacer.style.width = `calc(${SIDEBAR_OPEN} + ${extra}px)`;
}

/** The 10px page scrollbar Windows Chrome draws beside a long list — the runner draws none, so the spacer plays it. */
const WINDOWS_SCROLLBAR = 10;

/**
 * AT 1440 BESIDE THE OPEN SIDEBAR, IN INDONESIAN, WITH THE WINDOWS PAGE SCROLLBAR (#231) — the rows with long names
 * (*Kenanga Official*, *Budi Santoso*, *Eko Prasetyo*, *Ani Rahayu*, *Melati Store*): the table does not scroll
 * sideways, and no person, team, shop name or "… yang lalu" line is cut (16 were before); 101's Tag cell is its first chip
 * + `+2` within 6rem, the cell and its heading padded 4px a side; every step button and its ⋯ share one line — still so
 * when the window is 80px narrower (the cell never wraps; the table scrolls in its box instead).
 */
export const At1440NothingIsCut: Story = {
  name: "1440 beside the sidebar — names whole, the step and its ⋯ on one line",
  globals: { ...DESKTOP, locale: "id" },
  decorators: [besideTheOpenSidebar],
  // 101's label file on its row, so its button is the widest — Cetak Resi (the-rows-button-is-its-steps-main-action).
  beforeEach: () => {
    orderLabelScenario.labelled = [101n];
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await canvas.findByTestId("pick-queue-step-101", {}, { timeout: 4000 });
    await expect(window.innerWidth).toBe(1440);
    sidebarPlus(canvasElement, WINDOWS_SCROLLBAR);

    const table = canvas.getByTestId("pick-queue-table");
    const box = table.parentElement!;
    await waitFor(() => expect(box.clientWidth).toBeLessThan(1140));
    await waitFor(() => expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth));

    const cells = [
      ...WHOLE.flatMap((id) => [...table.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]),
      ...table.querySelectorAll<HTMLElement>('[data-testid^="pick-queue-created-"][data-testid$="-ago"]'),
    ];
    await expect(cells.length).toBeGreaterThan(30);
    await expect(cells.filter(isCut).map((el) => el.textContent)).toEqual([]);
    const shops = new Set([...table.querySelectorAll('[data-testid="order-shop-name"]')].map((el) => el.textContent));
    await expect(shops).toContain("Kenanga Official");

    const tags101 = canvas.getByTestId("order-tags-101");
    await expect(tags101.querySelectorAll("[data-tag-type]")).toHaveLength(1);
    await expect(canvas.getByTestId("order-tags-101-more")).toHaveTextContent("+2");
    await expect(tags101.getBoundingClientRect().width).toBeLessThanOrEqual(96.5);
    // The narrow column pads 4px a side, not 8, on its rows and its heading alike.
    const cell101 = getComputedStyle(canvas.getByTestId("order-tags-cell-101"));
    await expect([cell101.paddingInlineStart, cell101.paddingInlineEnd]).toEqual(["4px", "4px"]);
    const firstRow = table.querySelector("tbody tr")!;
    const tagColumn = [...firstRow.children].findIndex((td) => td.matches('[data-testid^="order-tags-cell-"]'));
    const head = getComputedStyle(table.querySelectorAll("thead th")[tagColumn]);
    await expect([head.paddingInlineStart, head.paddingInlineEnd]).toEqual(["4px", "4px"]);

    const steps = [...table.querySelectorAll<HTMLElement>('[data-testid^="pick-queue-step-"]')];
    await expect(steps.length).toBeGreaterThanOrEqual(5);
    const oneLine = async () => {
      for (const step of steps) {
        const id = step.getAttribute("data-testid")!.replace("pick-queue-step-", "");
        const dots = canvas.getByTestId(`pick-queue-actions-${id}`);
        await expect(Math.abs(middle(step) - middle(dots))).toBeLessThan(4);
        await expect(dots.getBoundingClientRect().left).toBeGreaterThanOrEqual(step.getBoundingClientRect().right);
      }
    };
    await oneLine();

    sidebarPlus(canvasElement, WINDOWS_SCROLLBAR + 80);
    await waitFor(() => expect(box.clientWidth).toBeLessThan(1060));
    await oneLine();
  },
};

/**
 * ANY OF THE PICKED — the Tag chips after the courier's, behind Filter, take *Kemasan Ulang* and *Bonus Stiker*: 101 and 105 (the
 * first), 110 (the second) are left. In the address (`?tag=14,13`), counted by the strip's Clear.
 */
export const AnyOfThePickedTags: Story = {
  name: "Filter — several tags, any of them",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);

    await filterControls(canvasElement);
    const panel = screen.getByTestId("warehouse-orders-filters-sheet");
    // Behind Filter, the tag group right after the courier's.
    const groups = [...panel.querySelectorAll("[data-testid$='-filter']")].map((el) => el.getAttribute("data-testid"));
    await expect(groups.indexOf("warehouse-orders-tag-filter")).toBe(groups.indexOf("warehouse-orders-courier-filter") + 1);

    // On a desktop the tags are chips — several picked, applied on Terapkan (the-warehouse-filters-fold-behind-one-button).
    const apply = within(panel).queryByTestId("warehouse-orders-filters-apply");
    if (!apply) return;
    await userEvent.click(within(panel).getByTestId(`warehouse-orders-tag-chip-${TAG.kemasanUlang}`));
    await userEvent.click(within(panel).getByTestId(`warehouse-orders-tag-chip-${TAG.bonusStiker}`));
    await expect(within(panel).getByTestId("warehouse-orders-tag-chip-all")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(apply);

    await waitFor(() => expect(shownIds(canvasElement)).toEqual(["101", "105", "110"]));
    await waitFor(() =>
      expect(canvas.getByTestId("location-search")).toHaveTextContent(`tag=${TAG.kemasanUlang}%2C${TAG.bonusStiker}`),
    );
    await expect(canvas.getByTestId("warehouse-orders-filters-clear")).toBeVisible();
  },
};

/**
 * THE TAB COUNTS AND EKSPOR FOLLOW THE TAGS — opened at `?tag=` *Kemasan Ulang* + *Bonus Stiker*: the rows are 101, 105
 * and 110; the tabs' counts are asked with the same pick (`OrderStatFilter.tag_ids`) and Semua counts those three, and
 * Ekspor with nothing ticked writes exactly them — one predicate on the server (`scopedOrders`).
 */
const AtTwoTags = Routed(`/warehouse-orders?step=all&tag=${TAG.kemasanUlang}%2C${TAG.bonusStiker}`);

export const TheTabCountsAndEksporFollowTheTags: Story = {
  name: "Filter — the tab counts and Ekspor follow it",
  render: () => <AtTwoTags />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await waitFor(() => expect(shownIds(canvasElement)).toEqual(["101", "105", "110"]));

    await waitFor(() => expect(orderTagScenario.statTagIds).toEqual([TAG.kemasanUlang, TAG.bonusStiker]));
    await waitFor(() => expect(canvas.getByTestId("pick-tab-count-all")).toHaveTextContent("3"));

    await headerAction(canvasElement, "pick-queue-bulk-export");
    await toastSays("Export ready — the file is downloading");
    await expect(orderExportScenario.last?.rows).toBe(3);
  },
};

/** ON A PHONE — each block carries its tags as a line of chips under the status (up to three, wrapping); none run off. */
export const OnAPhone: Story = {
  name: "Phone — a line of chips in each block",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const block = within(await canvas.findByTestId("pick-queue-block-101", {}, { timeout: 4000 }));

    for (const id of [TAG.kemasanUlang, TAG.kirimPagi, TAG.vip]) {
      await expect(block.getByTestId(`order-tags-101-${id}`)).toBeVisible();
    }
    await expect(canvas.getByTestId(`order-tags-110-${TAG.bonusStiker}`)).toBeVisible();
    await expect(within(canvas.getByTestId("pick-queue-block-102")).queryByTestId("order-tags-102")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
