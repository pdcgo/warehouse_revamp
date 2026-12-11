import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { productUpdateCalls } from "../../../../.storybook/productListScenario";
import { liveProducts } from "../../../../.storybook/productStub";
import { asAdminTeam, asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { marksForStory } from "../../../../.storybook/teamMarkStub";
import { teamClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { AtArchivedPack, PRODUCT_DETAIL_META, loaded, sectionOf } from "./kit";

// PRODUCT DETAIL — *Produk riset* (a-research-team-marks-its-research-products): the product's own Riset switch, on the
// *Penjualan Tim Lain* card right after the lock, shown ONLY while the product's team is a research team (Toko Anggrek,
// team 15, is one in the fixtures; read by the PRODUCT's team, TeamByIds). Edited in place as the lock is — a
// ProductUpdate carrying `research` alone, a toast, the switch falling back when the call fails. ProductUpdate's roles
// (Selling Owner, Selling Admin, Root, Administrator) change it; anyone else who sees the page — and an archived product —
// reads it disabled. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Products/My Product/Detail/Research",
  ...PRODUCT_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const ANGGREK = 15n;
const MINYAK = liveProducts().find((p) => p.id === 700n)!;

/** The switch, once the owning team's marks have been read. */
async function researchSwitch(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  const cross = await sectionOf(canvas, "cross");
  const fact = await cross.findByTestId("product-detail-research", {}, { timeout: 4000 });

  return { canvas, cross, fact, control: within(fact).getByTestId("product-detail-research-switch") };
}

const checkedOf = (control: HTMLElement) => control.getAttribute("data-state");
const disabledOf = (control: HTMLElement) => control.hasAttribute("data-disabled");

// The owning team's TeamByIds, spied (it passes through) — so a story can wait until the marks have been answered.
let byIds: { mock: { calls: unknown[][]; results: { value: unknown }[] } } | undefined;
const spyTeamByIds = () => {
  const spy = spyOn(teamClient, "teamByIds");
  byIds = spy as unknown as NonNullable<typeof byIds>;

  return () => spy.mockRestore();
};
async function ownerAnswered() {
  await waitFor(() => expect(byIds!.mock.calls.length).toBeGreaterThan(0), { timeout: 4000 });
  await Promise.all(byIds!.mock.results.map((r) => r.value));
  await new Promise((resolve) => setTimeout(resolve, 150));
}

/** A RESEARCH TEAM'S PRODUCT CARRIES THE SWITCH — right after the lock on *Penjualan Tim Lain*, off for Minyak (unmarked),
 * with its hint under it. */
export const TheSwitchOnAResearchTeamsProduct: Story = {
  name: "On a research team's product",
  play: async ({ canvasElement }) => {
    const { cross, fact, control } = await researchSwitch(canvasElement);

    const facts = cross.getAllByTestId(/^product-detail-(lock|research)$/).map((el) => el.dataset.testid);
    await expect(facts).toEqual(["product-detail-lock", "product-detail-research"]);
    await expect(within(fact).getByText("Research product")).toBeVisible();
    await expect(checkedOf(control)).toBe("unchecked");
    await expect(disabledOf(control)).toBe(false);
    await expect(within(fact).getByTestId("product-detail-research-switch-hint")).toHaveTextContent(
      "Shown under Research on Discover",
    );
  },
};

/** NO SWITCH OUTSIDE A RESEARCH TEAM — Toko Anggrek switched off: its products are never Riset, so the page offers none
 * (the lock stays). */
export const NoSwitchOutsideAResearchTeam: Story = {
  name: "None outside a research team",
  beforeEach: () => {
    marksForStory(ANGGREK, { research: false });

    return spyTeamByIds();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cross = await sectionOf(canvas, "cross");
    await cross.findByTestId("product-detail-lock", {}, { timeout: 4000 });
    await ownerAnswered();

    await expect(cross.queryByTestId("product-detail-research")).toBeNull();
  },
};

/** IT SENDS `research` ALONE — one ProductUpdate with the mark and every other optional field ABSENT, so nothing else of
 * the product is touched; a toast says so, and the switch holds the stored mark the page re-reads. */
export const ItSendsResearchAlone: Story = {
  name: "Sends research alone",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const { canvas, control } = await researchSwitch(canvasElement);

    await userEvent.click(control);
    await waitFor(() => expect(productUpdateCalls).toHaveLength(1));
    const req = productUpdateCalls[0]!;
    await expect(req.teamId).toBe(ANGGREK);
    await expect(req.productId).toBe(MINYAK.id);
    await expect(req.research).toBe(true);
    for (const field of ["productCodePart", "name", "description", "categoryId", "images", "crossMarkupBps", "crossLocked", "reservedStock"]) {
      await expect(req[field]).toBe(undefined);
    }

    await waitFor(() => expect(screen.getByText("Marked as a research product")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(checkedOf(canvas.getByTestId("product-detail-research-switch"))).toBe("checked"));
  },
};

/** A REFUSAL FALLS BACK — the team stopped being a research team after the page read it: the server refuses the change
 * (FailedPrecondition), an error toast carries its words, and the switch is back where the product is. */
export const ItFallsBackOnARefusal: Story = {
  name: "Falls back on a refusal",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const { canvas, control } = await researchSwitch(canvasElement);
    // Root switched Toko Anggrek off meanwhile — the page still holds the read that showed the switch.
    marksForStory(ANGGREK, { research: false });

    await userEvent.click(control);
    await waitFor(() => expect(screen.getByText("Could not change the research mark")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(screen.getByText(/not a research team/)).toBeVisible());
    await waitFor(() => expect(checkedOf(canvas.getByTestId("product-detail-research-switch"))).toBe("unchecked"));
    await expect(liveProducts().find((p) => p.id === MINYAK.id)!.research ?? false).toBe(false);
  },
};

/** THE SELLING ADMIN CHANGES IT — ProductUpdate's roles: the switch is live for the team's Admin (and its Owner, above). */
export const TheSellingAdminChangesIt: Story = {
  name: "Selling Admin changes it",
  beforeEach: asRole(Role.SELLING_ADMIN),
  play: async ({ canvasElement }) => {
    const { control } = await researchSwitch(canvasElement);

    await expect(disabledOf(control)).toBe(false);
  },
};

/** ROOT CHANGES IT TOO, standing in the team — as it edits any product (owner A on the product's switch). */
export const RootChangesIt: Story = {
  name: "Root changes it",
  beforeEach: asPlatformOnly(Role.ROOT, [ANGGREK]),
  play: async ({ canvasElement }) => {
    const { control } = await researchSwitch(canvasElement);

    await expect(disabledOf(control)).toBe(false);
  },
};

/** THE CS READS IT — not one of ProductUpdate's roles: the switch is there, disabled; so it is for a monitor. */
export const TheCsReadsIt: Story = {
  name: "CS reads it",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const { control } = await researchSwitch(canvasElement);

    await expect(disabledOf(control)).toBe(true);
    await userEvent.click(control, { pointerEventsCheck: 0 });
    await expect(productUpdateCalls).toHaveLength(0);
  },
};

/** The admin team monitoring the team reads it too (the-admin-team-monitors-read-only). */
export const AMonitorReadsIt: Story = {
  name: "Monitor reads it",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const { control } = await researchSwitch(canvasElement);

    await expect(disabledOf(control)).toBe(true);
  },
};

/** AN ARCHIVED PRODUCT ONLY READS IT, as it reads its lock. */
export const AnArchivedProductReadsIt: Story = {
  name: "Archived reads it",
  render: () => <AtArchivedPack />,
  play: async ({ canvasElement }) => {
    const { control } = await researchSwitch(canvasElement);

    await expect(disabledOf(control)).toBe(true);
  },
};

/** ON A PHONE — the switch and its hint on the card, the page no wider than the screen. */
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const { fact } = await researchSwitch(canvasElement);

    await expect(within(fact).getByTestId("product-detail-research-switch-hint")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
