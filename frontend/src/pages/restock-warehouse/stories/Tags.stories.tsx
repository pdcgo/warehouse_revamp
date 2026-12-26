import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, SIDEBAR_OPEN, besideTheOpenSidebar, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG, TAG_VIEWPORTS } from "../../../../.storybook/restockTagKit";
import { userEvent } from "../../../lib/userEventStory";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — THE TAGS (backlog #87, live since the-restock-tags-prototype-is-accepted). A restock's tags are the
// restock's, seen and filtered on the warehouse's list as on the seller's (custom-tags-are-shared-system-tags-are-the-
// admins-and-the-apps): a Tags column after the status (a line of chips in a phone's block) and a Tag filter after the
// team it comes from — this list has no courier filter. SEVERAL tags, a restock in when it carries ANY. Like the person
// and the dates, the tags narrow the ROWS; the headline keeps following the From lens alone. Since #223 (a-rows-crucial-
// actions-sit-at-its-right-the-rest-open-on-right-click, 🔄 2026-12-02) a desktop row shows its FIRST chip + `+N` on one
// line in a narrow column, and its step button + ⋯ hold one line; a phone's card holds two on one line, then *+N more*
// (the-phones-restock-card-is-held-to-select).
//
// Gudang Pusat's queue opens on the last 7 days: 501 (Audit Gudang, Prioritas, Lebaran 2026), 502 (Prioritas) and Toko
// Kenanga's 506 (Barang Promo). Over all dates, 503 carries the app's Barang kurang + Barang rusak.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Tags",
  ...WAREHOUSE_META,
  parameters: { ...WAREHOUSE_META.parameters, viewport: { options: TAG_VIEWPORTS } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const rowIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='restock-row-']")].map((el) => el.getAttribute("data-testid")).sort();

/**
 * CHIPS ON THE INBOUND ROWS — both selling teams' tags, read the same: Toko Kenanga's *Barang Promo* on 506; 501 shows its
 * FIRST chip — the admins' *Audit Gudang*, locked — and a `+2` naming the rest on hover, on one line (#223).
 */
export const ChipsOnTheInboundRows: Story = {
  name: "Chips on the reshipping rows",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("restock-inbound-table")).getByRole("columnheader", { name: "Tags" })).toBeVisible();
    await expect(canvas.getByTestId(`restock-tags-506-${TAG.promo}`)).toHaveTextContent("Barang Promo");

    const chips501 = canvas.getByTestId("restock-tags-501");
    await expect([...chips501.querySelectorAll("[data-tag-type]")].map((el) => el.textContent)).toEqual(["Audit Gudang"]);
    await expect(canvas.getByTestId(`restock-tags-501-${TAG.audit}-lock`)).toBeInTheDocument();
    const more = canvas.getByTestId("restock-tags-501-more");
    await expect(more).toHaveTextContent("+2");
    await expect(more).toHaveAttribute("title", "Lebaran 2026, Prioritas");
    const first = canvas.getByTestId(`restock-tags-501-${TAG.audit}`);
    await expect(Math.abs(first.getBoundingClientRect().top - more.getBoundingClientRect().top)).toBeLessThan(4);
    await expect(more.getBoundingClientRect().right).toBeLessThanOrEqual(chips501.getBoundingClientRect().right + 0.5);

    // After the From filter.
    const strip = [...canvasElement.querySelectorAll("[data-testid^='restock-inbound-from'], [data-testid='restock-tag-filter']")].map(
      (el) => el.getAttribute("data-testid"),
    );
    await expect(strip).toEqual(["restock-inbound-from", "restock-tag-filter"]);
  },
};

/**
 * THE PROBLEM LIST AT THE WAREHOUSE — over all dates, *Barang rusak* leaves 503 alone, with its missing and broken counts;
 * *Barang Promo* picked too reads ANY of them — 506 joins. The picks are in the address.
 */
const AllDates = routedPage(
  [{ path: "/inventories/restock", element: <><RestockWarehousePage /><LocationProbe hidden /></> }],
  "/inventories/restock?range=all",
);

export const TheProblemListAtTheWarehouse: Story = {
  name: "Filter by tags — any of them",
  globals: DESKTOP,
  render: () => <AllDates />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(within(canvas.getByTestId("restock-tag-filter")).getByRole("combobox"));
    const option = await screen.findByTestId(`restock-tag-filter-option-${TAG.broken}`, {}, { timeout: 3000 });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.queryByTestId("restock-row-501")).toBeNull());
    await expect(rowIds(canvasElement)).toEqual(["restock-row-503"]);
    await expect(canvas.getByTestId("restock-missing-503")).toHaveTextContent("1 missing");
    await expect(canvas.getByTestId("restock-broken-503")).toHaveTextContent("2 broken");
    // One chip + `+N` (#223): the app's *Barang kurang* first, locked; *Barang rusak* and the rest named on the `+2`.
    await expect(canvas.getByTestId(`restock-tags-503-${TAG.missing}-lock`)).toBeInTheDocument();
    await expect(canvas.getByTestId("restock-tags-503-more")).toHaveAttribute("title", "Barang rusak, Retur ke Supplier");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`tag=${TAG.broken}`));

    await userEvent.click(screen.getByTestId(`restock-tag-filter-option-${TAG.promo}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["restock-row-503", "restock-row-506"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`tag=${TAG.broken}%2C${TAG.promo}`));
  },
};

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

/**
 * AT 1440 BESIDE THE OPEN SIDEBAR, IN INDONESIAN (#223) — the table slides inside its box, never the page; 501's Tag cell is
 * its first chip + `+2` within 6rem; on every row the step button (*Tandai Tiba*, *Terima*) and its ⋯ share one line — still
 * so when the window is 80px narrower (the cell never wraps).
 */
export const At1440TheStepAndItsDotsShareALine: Story = {
  name: "1440 beside the sidebar — the step and its ⋯ on one line",
  globals: { ...DESKTOP, locale: "id" },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);

    const table = canvas.getByTestId("restock-inbound-table");
    const box = table.parentElement!;
    await expect(getComputedStyle(box).overflowX).toBe("auto");
    await waitFor(() => expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth));

    const tags501 = canvas.getByTestId("restock-tags-501");
    await expect(tags501.querySelectorAll("[data-tag-type]")).toHaveLength(1);
    await expect(canvas.getByTestId("restock-tags-501-more")).toHaveTextContent("+2");
    await expect(tags501.getBoundingClientRect().width).toBeLessThanOrEqual(96.5);

    const oneLine = async () => {
      for (const id of ["501", "502", "506"]) {
        const cell = canvas.getByTestId(`restock-row-${id}`).querySelector("td:last-child")!;
        const step = cell.querySelector(`[data-testid^="restock-action-"]`)!;
        const dots = canvas.getByTestId(`restock-actions-${id}`);
        await expect(Math.abs(middle(step) - middle(dots))).toBeLessThan(4);
        await expect(dots.getBoundingClientRect().left).toBeGreaterThanOrEqual(step.getBoundingClientRect().right);
      }
    };
    await oneLine();

    sidebarPlus(canvasElement, 80);
    await waitFor(() => expect(box.clientWidth).toBeLessThan(1070));
    await oneLine();
  },
};

/** ON A PHONE — the chips are the card's last line, ONE line: two of 501's three, then *+1 more* naming the rest. */
export const OnAPhone: Story = {
  name: "Phone — one line of chips at the card's foot",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const block = within(canvas.getByTestId("restock-row-501"));
    const chips = block.getByTestId("restock-tags-501");
    await expect([...chips.querySelectorAll("[data-tag-type]")].map((el) => el.textContent)).toEqual(["Audit Gudang", "Lebaran 2026"]);
    const more = block.getByTestId("restock-tags-501-more");
    await expect(more).toHaveTextContent(/^\+1 more$/);
    await expect(more).toHaveAttribute("title", "Prioritas");
    const first = block.getByTestId(`restock-tags-501-${TAG.audit}`);
    await expect(Math.abs(first.getBoundingClientRect().top - more.getBoundingClientRect().top)).toBeLessThan(4);
    await expect(chips.getBoundingClientRect().top).toBeGreaterThan(
      block.getByTestId("restock-receipt-501").getBoundingClientRect().bottom,
    );
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
