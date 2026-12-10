import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { warehouseStock } from "../../../../.storybook/fixtures";
import { type HeldRpc, holdRpc } from "../../../../.storybook/holdRpc";
import { patchProduct } from "../../../../.storybook/productStub";
import { marksForStory } from "../../../../.storybook/teamMarkStub";
import { teamClient } from "../../../api/clients";
import { AtKopi, AtTeh, DISCOVER_PRODUCT_DETAIL_META, GULA, KOPI, STOCKED, TEH, loaded, openTab, sectionOf, stockLoaded, tehIs } from "./kit";

// DISCOVER PRODUCT DETAIL — the title's badges (the-lock-is-the-title-badge): the division, the lock — a reserve, a
// minimum in force, locked — and archived, each saying what it means for the stock on offer. The page's stories are
// grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is
// ./kit.tsx.
//
// THE DIVISION is derived on the page (a-research-team-marks-its-research-products) from the owning team's two marks
// (TeamByIds) and the product's own Riset mark (ProductRowItem.research), by division.ts `divisionsOf` — the server's rule.
// Gula's team, Toko Kenanga (13), is a priority team AND a research team in the fixtures, and Gula is marked.

const meta = {
  title: "Pages/Selling/Products/Discover Product/Detail/Badges",
  ...DISCOVER_PRODUCT_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const KENANGA = 13n;
const divisionBadges = (canvas: ReturnType<typeof within>) =>
  canvas.queryAllByTestId(new RegExp(`^discover-detail-division-badge-${GULA.id}-`)).map((b: HTMLElement) => b.textContent);

// THE CARD'S BADGES, BESIDE THE NAME — both of Gula's divisions, Prioritas first (its team is priority, its team is a
// research team and it is marked); the lock absent while it is open.
export const TheCardsBadgesAreOnTheTitle: Story = {
  name: "Badges on the title",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(divisionBadges(canvas)).toEqual(["Priority", "Research"]), { timeout: 4000 });
    await expect(canvas.queryByTestId(`discover-detail-lock-${GULA.id}`)).toBeNull();
  },
};

// PRIORITAS ONLY — the same team, Gula's own Riset mark taken off: its team is still priority, and a research team's
// unmarked product is not Riset.
export const PrioritasOnlyWhenNotMarked: Story = {
  name: "Prioritas only — product not marked",
  beforeEach: () => patchProduct(GULA.id, { research: false }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(divisionBadges(canvas)).toEqual(["Priority"]), { timeout: 4000 });
  },
};

// UMUM — Toko Kenanga neither a priority team nor a research team any more: Gula keeps its mark stored, but a product of
// a team that is not a research team is never Riset, so it is Umum and carries the Umum badge alone
// (docs/acceptances/product/cross.md division 1: *"each product shows its division badge: Prioritas, Riset or Umum"*).
export const UmumWhenTheTeamHasNoMark: Story = {
  name: "Umum — team unmarked",
  beforeEach: () => marksForStory(KENANGA, { priorityProduct: false, research: false }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The owner's name has landed — so its marks have been read.
    await canvas.findAllByText("Toko Kenanga", {}, { timeout: 4000 });

    await waitFor(() => expect(divisionBadges(canvas)).toEqual(["General"]), { timeout: 4000 });
  },
};

// The owner's TeamByIds held back.
let ownerHeld: HeldRpc | undefined;

// NEVER A GUESS — until the owning team's read answers, the title carries NO division badge; once it does, the badges the
// marks give.
export const NoBadgeUntilTheOwnerAnswers: Story = {
  name: "No badge until the owner answers",
  beforeEach: () => {
    ownerHeld = holdRpc(teamClient, "teamByIds");

    return () => ownerHeld?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId("discover-detail-name", {}, { timeout: 4000 });

    await expect(canvas.queryByTestId(`discover-detail-division-badge-${GULA.id}`)).toBeNull();
    ownerHeld?.release();
    await waitFor(() => expect(divisionBadges(canvas)).toEqual(["Priority", "Research"]), { timeout: 4000 });
  },
};

// ON A PHONE — both badges beside the name, and the page no wider than the screen.
export const TheBadgesOnAPhone: Story = {
  name: "Badges on a phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(divisionBadges(canvas)).toEqual(["Priority", "Research"]), { timeout: 4000 });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// THE OWNER'S RESERVE READS ON THE TITLE'S LOCK BADGE (the-lock-is-the-title-badge) — Kopi keeps 2 of its 40: *Min 2
// pcs*, not in force. It is not taken off any warehouse's figure: the table says what is ready.
export const AReserveReadsOnTheLock: Story = {
  name: "Reserve on the lock",
  render: () => <AtKopi />,
  play: async ({ canvasElement }) => {
    const canvas = await stockLoaded(canvasElement);
    const badge = canvas.getByTestId(`discover-detail-lock-${KOPI.id}`);

    await expect(canvas.getByTestId(`discover-stock-ready-${STOCKED.id}`)).toHaveTextContent(
      `${warehouseStock[KOPI.id.toString()]} pcs`,
    );
    await expect(badge).toHaveTextContent(`Min ${KOPI.reservedStock} pcs`);
    await expect(badge).not.toHaveAttribute("data-now");
  },
};

// A MINIMUM IN FORCE SAYS LOCKED (owner: *"tapi kalau min gimana?"*) — Kopi's minimum raised to ONE ABOVE its whole
// shelf: the ready stock is UNDER the minimum (a-minimum-closes-only-under-it — at exactly the minimum it is open), so the
// badge reads *Locked · Min N pcs*, its reason in a tooltip.
export const AMinimumInForceSaysLocked: Story = {
  name: "Minimum in force, locked",
  beforeEach: () => patchProduct(KOPI.id, { reservedStock: Number(warehouseStock[KOPI.id.toString()]) + 1 }),
  render: () => <AtKopi />,
  play: async ({ canvasElement }) => {
    const canvas = await stockLoaded(canvasElement);
    const badge = canvas.getByTestId(`discover-detail-lock-${KOPI.id}`);
    const minimum = Number(warehouseStock[KOPI.id.toString()]!) + 1;

    await waitFor(() => expect(badge).toHaveAttribute("data-now", "true"));
    await expect(badge).toHaveTextContent(`Locked · Min ${minimum} pcs`);
    await expect(badge).toHaveAttribute("title", expect.stringContaining(`${minimum}`));
  },
};

// A LOCKED product is on Discover with its badge (a-locked-product-shows-on-discover); its page says why where the ready
// figure would stand, and offers no stock — but still says who sells it: a team may restock from another team's
// supplier itself.
export const LockedSaysSoAndOffersNoStock: Story = {
  name: "Locked, no stock",
  beforeEach: tehIs("crossLocked"),
  render: () => <AtTeh />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const info = await sectionOf(canvas, "info");
    const price = await sectionOf(canvas, "price");

    await expect(info.getByTestId("discover-detail-locked")).toBeVisible();
    await expect(info.queryByTestId("discover-detail-highlight")).toBeNull();
    await expect(canvas.getByTestId(`discover-detail-lock-${TEH.id}`)).toHaveTextContent("Locked");
    await expect(price.getByTestId("discover-detail-stock-not-offered")).toBeVisible();
    await expect(price.queryByTestId(/^discover-stock-row-/)).toBeNull();
    const suppliers = await openTab(canvas, "suppliers");
    await waitFor(() => expect(suppliers.getByTestId("pd-supplier-row-0")).toBeInTheDocument());
  },
};

export const ArchivedSaysSoAndOffersNoStock: Story = {
  name: "Archived, no stock",
  beforeEach: tehIs("archived"),
  render: () => <AtTeh />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("discover-detail-archived")).toBeVisible();
    await expect(canvas.getByTestId("discover-detail-archived-badge")).toBeInTheDocument();
    await expect(canvas.queryByTestId("discover-detail-locked")).toBeNull();
    await expect(canvas.queryByTestId(/^discover-stock-row-/)).toBeNull();
  },
};
