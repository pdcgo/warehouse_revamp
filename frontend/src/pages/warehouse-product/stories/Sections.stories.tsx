import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatUnixDateShort } from "../../../lib/datetime";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { AtBeras, berasAsDrawn, besideTheSidebarOnADesktop, settled, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE SECTIONS AND THEIR NAV (the-product-page-is-one-page-of-sections; #446 README ⚠10, ⚠12) — Rak · Batch · Harga
// Modal · Riwayat Stok · Riwayat Penempatan · Info, the nav on the left lighting the one being read and scrolling to one
// on a click. Info stands beside Rak only from a 1536px screen (drawn at 1920); at 1440 and 1024 it is the last section.
// Rak is where it sits now: each rack holding it — the unplaced pile first — with its last out, in and count.

const meta = {
  title: "Pages/Warehouse/Products/Detail/Sections",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    berasAsDrawn();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const box = (canvas: ReturnType<typeof within>, testId: string) => canvas.getByTestId(testId).getBoundingClientRect();

/** A click on the nav scrolls its section under the bar and lights it there. */
export const TheNavScrollsToASection: Story = {
  name: "Nav — a click scrolls to the section and lights it",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("section-nav-racks")).toHaveAttribute("aria-current", "location");
    await userEvent.click(canvas.getByTestId("section-nav-cost"));
    await waitFor(() => expect(canvas.getByTestId("section-nav-cost")).toHaveAttribute("aria-current", "location"), { timeout: 5000 });
    await waitFor(() => expect(Math.abs(box(canvas, "wp-section-cost").top)).toBeLessThan(window.innerHeight / 2), { timeout: 5000 });
    await expect(canvas.getByTestId("section-nav-racks")).not.toHaveAttribute("aria-current");
  },
};

/** Scrolled by hand to Riwayat Stok, the nav lights it — the section in view, not the last one clicked. */
export const ScrollingLightsTheSectionInView: Story = {
  name: "Nav — scrolling lights the section in view",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    window.scrollTo({ top: window.scrollY + box(canvas, "wp-section-history").top + 20 });
    await waitFor(() => expect(canvas.getByTestId("section-nav-history")).toHaveAttribute("aria-current", "location"), {
      timeout: 5000,
    });
  },
};

/** 1440 beside the open sidebar — Info is the LAST section: beside Rak it would cut Rak's *Opname terakhir* (⚠10). */
export const InfoLastAt1440: Story = {
  name: "1440 — Info last",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(window.innerWidth).toBe(1440);
    await expect(box(canvas, "wp-section-info").top).toBeGreaterThan(box(canvas, "wp-section-placementHistory").bottom);
    const table = canvas.getByTestId("wp-placement-table");
    await expect(table.scrollWidth).toBeLessThanOrEqual(table.parentElement!.clientWidth + 1);
  },
};

/** 1920 beside the open sidebar — room for Info beside Rak, as a batch's Info beside its Penempatan; Rak keeps its five columns whole. */
export const InfoBesideRakAt1920: Story = {
  name: "1920 — Info beside Rak",
  globals: { viewport: { value: "desktop1920" } },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(window.innerWidth).toBe(1920);
    const racks = box(canvas, "wp-section-racks");
    const info = box(canvas, "wp-section-info");
    await expect(info.left).toBeGreaterThan(racks.right);
    await expect(Math.abs(info.top - racks.top)).toBeLessThan(2);
    const table = canvas.getByTestId("wp-placement-table");
    await expect(table.scrollWidth).toBeLessThanOrEqual(table.parentElement!.clientWidth + 1);
    // Still the nav's last (info-is-the-last-section).
    const nav = [...canvas.getByTestId("section-nav").querySelectorAll("[data-testid^='section-nav-']")];
    await expect(nav.at(-1)?.getAttribute("data-testid")).toBe("section-nav-info");
  },
};

/** 1024 beside the open sidebar — one column, Info at the end, nothing past the screen's edge. */
export const OneColumnAt1024: Story = {
  name: "1024 — one column",
  globals: { viewport: { value: "desktop1024" } },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(window.innerWidth).toBe(1024);
    await expect(box(canvas, "wp-section-info").top).toBeGreaterThan(box(canvas, "wp-section-placementHistory").bottom);
    // Every section's card ends inside the screen; a ledger wider than its card scrolls in its own box.
    for (const key of ["racks", "batches", "cost", "history", "placementHistory", "info"]) {
      await expect(box(canvas, `wp-section-${key}`).right).toBeLessThanOrEqual(window.innerWidth);
    }
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

const DAY = 86_400n;
const ago = (seconds: bigint) => BigInt(Math.floor(Date.now() / 1000)) - seconds;

/**
 * RAK — the unplaced pile first (in words, a pill in the warning tone), then each rack holding it as a pill; each row's
 * last out, last in and last count are ITS rack's (PlacementList's dates matched by rack): A-01-1 out 20 hours ago, in 10
 * days ago, counted 3 days ago (green); B-02-1 counted 30 days ago (amber); the pile never counted.
 */
export const RakIsWhereItSitsNow: Story = {
  name: "Rak — the pile first, each rack's own dates",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);
    const rak = within(canvas.getByTestId("wp-placement-table"));

    await waitFor(() => expect(rak.getByTestId("wp-placement-opname-41")).toHaveAttribute("data-state", "fresh"), { timeout: 5000 });
    const rows = [...canvas.getByTestId("wp-placement-table").querySelectorAll("tbody > tr")].map((tr) => tr.getAttribute("data-testid"));
    await expect(rows).toEqual(["wp-placement-0", "wp-placement-41", "wp-placement-43"]);
    await expect(rak.getByTestId("wp-placement-0")).toHaveTextContent(tr("racks.select.unplaced"));
    await expect(rak.getByTestId("wp-rack-41")).toHaveTextContent("A-01-1");
    // Its NAME beside the code, from the page's own RackList answer (a-rack-is-a-pill-with-the-rack-icon).
    await expect(rak.getByTestId("wp-rack-41")).toHaveTextContent("Aisle A bawah");

    const cells = (rackId: number) =>
      [...rak.getByTestId(`wp-placement-${rackId}`).querySelectorAll(":scope > td")].map((td) => td.textContent?.trim() ?? "");
    await expect(cells(41).slice(1, 4)).toEqual(["5", formatUnixDateShort(ago(20n * 3600n)), formatUnixDateShort(ago(10n * DAY))]);
    await expect(cells(43)[1]).toBe("2");
    await expect(cells(0)[1]).toBe("1");
    await expect(rak.getByTestId("wp-placement-opname-43")).toHaveAttribute("data-state", "overdue");
    await expect(rak.getByTestId("wp-placement-opname-0")).toHaveAttribute("data-state", "never");
  },
};

/** BATCH and HARGA MODAL — each delivery its row; the cost layers dearest first, their total the table's footer. */
export const BatchAndHargaModal: Story = {
  name: "Batch and Harga Modal",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("wp-batch-1007")).toHaveTextContent("#1007");
    await expect(canvas.getByTestId("wp-batch-1009")).toHaveTextContent("#1009");
    const layers = [...canvas.getByTestId("wp-prices-table").querySelectorAll("tbody > tr")].map((r) => r.textContent ?? "");
    await expect(layers).toHaveLength(2);
    await expect(layers[0]).toContain(formatRupiah(11_000));
    await expect(canvas.getByTestId("wp-prices-table").querySelector("tfoot")).toHaveTextContent(tr("warehouseProduct.valuation"));
    await expect(canvas.getByTestId("warehouse-product-valuation")).toHaveTextContent(formatRupiah(83_000));
  },
};
