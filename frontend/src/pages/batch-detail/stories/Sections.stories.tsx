import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { inventoryClient, productClient, supplierClient, teamClient, userClient } from "../../../api/clients";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { BATCH_DETAIL_META, loaded } from "./kit";

// BATCH DETAIL — one page of sections under a nav, how it arrives, and its reads going out side by side.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/Sections",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ONE PAGE OF SECTIONS, IN THE NAV'S ORDER (a-batch-page-is-one-page-of-sections) — where it was put, the batch's own
// record, what has happened to it; none behind a tab. Info holds the batch's own record: who took it in and when, what a
// unit cost, when it expires.
export const OnePageOfSections: Story = {
  name: "One page of sections",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const nav = canvas.getByTestId("section-nav");

    // Info is the lowest priority, so it is last (info-batch-comes-last).
    await expect([...nav.querySelectorAll<HTMLElement>("[data-section]")].map((el) => el.dataset.section)).toEqual([
      "placements",
      "history",
      "info",
    ]);
    await expect(canvas.getByTestId("section-nav-placements")).toHaveAttribute("aria-current", "location");
    for (const panel of ["placements", "info", "history"]) {
      await expect(canvas.getByTestId(`batch-${panel}-panel`)).toBeInTheDocument();
    }
    await expect(canvas.queryByRole("tablist")).toBeNull();

    const info = canvas.getByTestId("batch-info-panel");
    for (const label of ["Accepted by", "Arrived at", "Unit cost", "Expiry"]) {
      await expect(info).toHaveTextContent(label);
    }
    await expect(info).not.toHaveTextContent("batchDetail.");
    await expect(within(info).getByTestId("batch-detail-unit-cost")).toHaveTextContent(/^Rp/);
    // The expiry — the day at the size of the facts above it, and how long is left a BADGE, amber within 30 days
    // (an-expiry-says-how-long-is-left, the-expiry-left-is-a-badge).
    const expiry = within(info).getByTestId("batch-detail-expiry");
    const cost = within(info).getByTestId("batch-detail-unit-cost");
    await expect(getComputedStyle(expiry).fontSize).toBe(getComputedStyle(cost).fontSize);
    const left = within(info).getByTestId("batch-detail-expiry-left");
    await expect(left).toHaveAttribute("data-band", "soon");
    await expect(left.className).toMatch(/badge/);

    // The page arrives in order (the-batch-page-arrives-in-order) — the heading, the figures, Penempatan with Info beside
    // it, then Riwayat, 50ms apart; the root rises no more. The run asks for reduced motion, so the delay is read, not seen.
    // Info arrives with Penempatan where it sits beside it, and last where it is the last card.
    const delay = (part: string) => getComputedStyle(canvas.getByTestId(`batch-detail-enter-${part}`)).animationDelay;
    await expect(["heading", "figures", "placements", "history"].map(delay)).toEqual(["0s", "0.05s", "0.1s", "0.15s"]);
    await expect(["0.1s", "0.2s"]).toContain(delay("info"));
    await expect(getComputedStyle(canvas.getByTestId("batch-detail-enter-heading")).animationFillMode).toBe("backwards");
  },
};

// A PAGER WITH NOTHING TO DO STEPS ASIDE (the-batch-page-hides-a-pager-that-fits) — 5031 sits on 2 racks and has 2
// movements, under the smallest page size, 10. Its own story since 2026-11-30: inside *One page of sections* the whole
// play ran past the runner's 5 s under a full run's load.
export const APagerThatFitsStepsAside: Story = {
  name: "Pager steps aside",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-41")).toBeInTheDocument());
    await waitFor(() => expect(canvas.getAllByTestId(/^batch-detail-history-row-\d+$/)).toHaveLength(2));
    await expect(canvas.queryByTestId("batch-detail-placements-pager")).toBeNull();
    await expect(canvas.queryByTestId("batch-detail-history-pager")).toBeNull();
    // …and with no pager under them, the tables end bare — no line under the last row.
    for (const table of ["batch-detail-placements-table", "batch-detail-history-table"]) {
      const rows = canvas.getByTestId(table).querySelectorAll("tbody tr");
      const last = rows[rows.length - 1]!.querySelector("td")!;
      const first = rows[0]!.querySelector("td")!;
      await expect(getComputedStyle(last).borderBottomWidth).toBe("0px");
      // Only the last — the rows above keep the line between them.
      await expect(getComputedStyle(first).borderBottomWidth).not.toBe("0px");
    }
  },
};

/**
 * A NAV CLICK JUMPS THERE AND LIGHTS IT (a-nav-jump-blinks-where-it-lands). With Info BESIDE the rest, Riwayat is the last
 * section the page scrolls through, so it stays lit where the page ends before Riwayat reaches the reading line — Info,
 * on screen the whole time, never takes it over.
 */
export const ANavClickLightsItsSection: Story = {
  name: "Nav click lights",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // ⚠ THE PAGE AT ITS FULL HEIGHT FIRST. Clicked while the racks and Riwayat are still loading, the jump lands on a short
    // page; when the rows arrive the page grows, the scroll moves, and the spy rightly lights the section now under the line.
    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-41")).toBeInTheDocument());
    await waitFor(() => expect(canvas.getAllByTestId(/^batch-detail-history-row-\d+$/)).toHaveLength(2));
    // Info is beside Penempatan, not under Riwayat.
    await waitFor(() =>
      expect(canvas.getByTestId("batch-info-panel").getBoundingClientRect().left).toBeGreaterThan(
        canvas.getByTestId("batch-placements-panel").getBoundingClientRect().right,
      ),
    );
    await userEvent.click(canvas.getByTestId("section-nav-history"));
    await waitFor(
      () => expect(canvas.getByTestId("section-nav-history")).toHaveAttribute("aria-current", "location"),
      { timeout: 4000 },
    );
    // …and still, once the page has come to rest.
    await nextFrame();
    window.scrollBy(0, 1);
    await nextFrame();
    await expect(canvas.getByTestId("section-nav-history")).toHaveAttribute("aria-current", "location");
  },
};

// THE BATCH'S READS GO OUT SIDE BY SIDE (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — once the batch
// itself has answered, where its product sits, its product and owner, its supplier, who accepted it and Riwayat are asked
// together: none of them needs another's answer. They ran one after another — seven round trips. The page still draws
// once ALL of it is in, never by halves.
let shelvesHeld: HeldRpc | undefined;

export const ItsReadsGoOutSideBySide: Story = {
  name: "Reads side by side",
  beforeEach: () => {
    // Where the product sits answers late — the reads that used to queue behind it go out meanwhile.
    shelvesHeld = holdRpc(inventoryClient, "productPlaces");
    const spies = [
      spyOn(inventoryClient, "stockHistory"),
      spyOn(productClient, "productByIds"),
      spyOn(teamClient, "teamByIds"),
      spyOn(supplierClient, "supplierByIds"),
      spyOn(userClient, "userByIDs"),
    ];

    return () => {
      shelvesHeld?.restore();
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Held: the shelves. Asked all the same — Riwayat (the batch's product is all it needs), the product and its owner,
    // the supplier, who accepted it.
    await waitFor(
      () => {
        expect(callsOf(inventoryClient.stockHistory).length).toBeGreaterThan(0);
        expect(callsOf(productClient.productByIds).length).toBeGreaterThan(0);
        expect(callsOf(teamClient.teamByIds).length).toBeGreaterThan(0);
        expect(callsOf(supplierClient.supplierByIds).length).toBeGreaterThan(0);
        expect(callsOf(userClient.userByIDs).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    // ...and the page is not drawn by halves: still its first load's shape.
    await expect(canvas.getByTestId("batch-detail-loading")).toBeVisible();
    await expect(canvas.queryByTestId("batch-detail-page")).toBeNull();

    shelvesHeld?.release();
    const page = await loaded(canvasElement);

    // All of it at once: whose goods, the shelves by their codes.
    await expect(page.getByTestId("batch-detail-owner")).toHaveTextContent("Toko Melati");
    await waitFor(() => expect(page.getByTestId("batch-detail-shelf-41")).toHaveTextContent("A-01-1"), { timeout: 5000 });
  },
};
