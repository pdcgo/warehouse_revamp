import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { patchProduct } from "../../../../.storybook/productStub";
import { asPlatformOnly } from "../../../../.storybook/sessionScenario";
import {
  productEditLineForStory,
  productEditScenario,
  productLogsForStory,
  teamCodeScenario,
} from "../../../../.storybook/teamCodeStub";
import { ProductLogField } from "../../../gen/warehouse/product/v1/product_log_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { At, PRODUCT_DETAIL_META, loaded } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// PRODUCT DETAIL — THE RIWAYAT PRODUK CARD (backlog #150, LIVE; the-team-code-and-product-tags-prototype-is-accepted,
// *the history*: its own card after Produk Turunan, with a *Riwayat* nav entry). The acceptance's *product history shows
// old code and new code* (team_code.md givens 1–2), read from ProductLogList (`code_changed`: old code, new code, who,
// when), the person named by one UserByIDs. Minyak (700) went TA-ANG-001 → SL-03-ANG-001 two days ago with its team's
// code, Budi Santoso changing it (.storybook/teamCodeStub.ts).
//
// A ROOT EDIT'S LINE (backlog #179 part B, a-root-edit-of-a-product-writes-a-riwayat-line — the accepted MOCK 15): when
// Root or the Administrator edits the product from outside the team, *Produk diubah* — each changed field old → new, who,
// the green *oleh tim Root* badge — beside the code change; the team's own edit writes none (option B, not chosen).

const meta = {
  title: "Pages/Selling/Products/My Product/Detail/History",
  ...PRODUCT_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const AtGulaMerah = At(704);

/** The Riwayat card: the change, old → new, who made it and when — a nav item of its own — read ONCE, in the owning
 *  team's scope. */
export const TheHistoryCard: Story = {
  name: "Riwayat card",
  globals: testsAt("desktop1440"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));

    await expect(card.getByText("Product history")).toBeVisible();
    await waitFor(() => expect(card.getByTestId("product-history-line-9001-old")).toHaveTextContent("TA-ANG-001"));
    await expect(card.getByTestId("product-history-line-9001-new")).toHaveTextContent("SL-03-ANG-001");
    await waitFor(() => expect(card.getByTestId("product-history-line-9001-by")).toHaveTextContent("by Budi Santoso"));
    await expect(card.getByTestId("product-history-line-9001")).toHaveTextContent("Code changed");
    await expect(canvas.getByTestId("section-nav")).toHaveTextContent("History");
    // A side card, after Produk Turunan.
    const side = within(canvas.getByTestId("product-detail-side-column"));
    const derived = side.getByTestId("pd-section-derived");
    await expect(derived.compareDocumentPosition(side.getByTestId("pd-section-history")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Not also in Info — the history is its own card.
    await expect(within(canvas.getByTestId("pd-section-info")).queryByTestId("product-history-line-9001")).toBeNull();
    await expect(teamCodeScenario.logReads).toEqual([{ teamId: 15n, productId: 700n, page: 1, limit: 10 }]);
  },
};

/** A product whose code never changed says so. */
export const NoChangeYet: Story = {
  name: "No change yet",
  render: () => <AtGulaMerah />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await canvas.findByTestId("product-history-none", {}, { timeout: 5000 })).toHaveTextContent("No changes yet.");
  },
};

/** Root or the Administrator changed the code from outside the team: the line carries the shared "by Root team" badge
 *  (an-override-is-stamped-in-every-service). */
export const AnOverrideIsBadged: Story = {
  name: "Override badge",
  beforeEach: productLogsForStory(700n, 1, { override: true }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const line = await canvas.findByTestId("product-history-line-9100", {}, { timeout: 5000 });

    await waitFor(() => expect(within(line).getByTestId("root-team-badge")).toBeVisible());
  },
};

/** A long history is paged (HARD RULE 9): ten lines, then the pager reads the next page. */
export const ALongHistoryIsPaged: Story = {
  name: "Paged",
  beforeEach: productLogsForStory(700n, 12),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));

    await waitFor(() => expect(card.getByTestId("product-history-line-9100")).toBeVisible());
    await expect(card.queryByTestId("product-history-line-9110")).toBeNull();

    await userEvent.click(card.getByTestId("product-history-pager-next"));

    await waitFor(() => expect(card.getByTestId("product-history-line-9110")).toBeVisible());
    await expect(teamCodeScenario.logReads.map((r) => r.page)).toEqual([1, 2]);
  },
};

/** On a phone the card stacks after Produk Turunan, before the warehouse card; a code is never cut. */
export const OnAPhone: Story = {
  name: "Phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const history = await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 });

    const warehouse = canvas.getByTestId("pd-section-warehouse");
    await expect(history.compareDocumentPosition(warehouse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const code = await within(history).findByTestId("product-history-line-9001-new", {}, { timeout: 5000 });
    await expect(code.scrollWidth).toBeLessThanOrEqual(code.clientWidth + 1);
    await expect(history.scrollWidth).toBeLessThanOrEqual(history.clientWidth);
  },
};

/** Root renamed Minyak from outside Toko Anggrek an hour ago (the mock's line). */
const rootRenamed = productEditLineForStory(700n, [
  { field: ProductLogField.NAME, oldValue: "Minyak Goreng Sawit 2L — Satuan", newValue: "Minyak Goreng Sawit 2 Liter" },
]);

/** Root's rename reads as the accepted mock: *Product edited*, the old name struck through → the new one, who, the "by Root
 *  team" badge — newest first, above the code change, which keeps its own line (and no badge: the team changed its code). */
export const ARootEditLine: Story = {
  name: "Root edit line",
  globals: testsAt("desktop1440"),
  beforeEach: rootRenamed,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));

    await waitFor(() => expect(card.getByTestId("product-history-line-9500-title")).toHaveTextContent("Product edited"));
    const line = within(card.getByTestId("product-history-line-9500"));
    const old = line.getByTestId("product-history-line-9500-change-name-old");
    await expect(line.getByTestId("product-history-line-9500-change-name")).toHaveTextContent(/^Name:/);
    await expect(old).toHaveTextContent("Minyak Goreng Sawit 2L — Satuan");
    await expect(getComputedStyle(old).textDecorationLine).toContain("line-through");
    await expect(line.getByTestId("product-history-line-9500-change-name-new")).toHaveTextContent("Minyak Goreng Sawit 2 Liter");
    await waitFor(() => expect(line.getByTestId("product-history-line-9500-by")).toHaveTextContent("by Ani Rahayu"));
    await waitFor(() => expect(line.getByTestId("root-team-badge")).toBeVisible());
    await expect(line.getByTestId("root-team-badge")).toHaveTextContent("by Root team");

    // The code change beside it: its own line, after (older), the team's own — no badge.
    const code = card.getByTestId("product-history-line-9001");
    await expect(within(code).getByTestId("product-history-line-9001-title")).toHaveTextContent("Code changed");
    await expect(within(code).queryByTestId("root-team-badge")).toBeNull();
    await expect(card.getByTestId("product-history-line-9500").compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

/** Every field an edit can change, each as a person reads it: the code whole, the category by name, the markup in percent,
 *  the lock in words, the minimum in pcs — the description and the pictures named only, with no old → new. */
export const EveryFieldOfAnEdit: Story = {
  name: "Every field",
  beforeEach: productEditLineForStory(700n, [
    { field: ProductLogField.PRODUCT_CODE, oldValue: "SL-03-ANG-001", newValue: "SL-03-ANG-002" },
    { field: ProductLogField.NAME, oldValue: "Minyak 2L", newValue: "Minyak 2 Liter" },
    { field: ProductLogField.DESCRIPTION, oldValue: "", newValue: "" },
    { field: ProductLogField.CATEGORY, oldValue: "54", newValue: "55" },
    { field: ProductLogField.IMAGES, oldValue: "", newValue: "" },
    { field: ProductLogField.CROSS_MARKUP, oldValue: "1250", newValue: "1500" },
    { field: ProductLogField.CROSS_LOCKED, oldValue: "false", newValue: "true" },
    { field: ProductLogField.RESERVED_STOCK, oldValue: "4", newValue: "0" },
  ]),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));
    const row = (field: string) => `product-history-line-9500-change-${field}`;

    await waitFor(() => expect(card.getByTestId(row("code"))).toBeVisible(), { timeout: 5000 });
    for (const [field, from, to] of [
      ["code", "SL-03-ANG-001", "SL-03-ANG-002"],
      ["name", "Minyak 2L", "Minyak 2 Liter"],
      ["markup", "12.5%", "15%"],
      ["lock", "Not locked", "Always locked"],
      ["minimum", "4 pcs", "0 pcs"],
    ] as const) {
      await expect(card.getByTestId(`${row(field)}-old`)).toHaveTextContent(from);
      await expect(card.getByTestId(`${row(field)}-new`)).toHaveTextContent(to);
    }
    // The category by its name, once the tree is read.
    await waitFor(() => expect(card.getByTestId(`${row("category")}-old`)).toHaveTextContent("Rumah Tangga"));
    await expect(card.getByTestId(`${row("category")}-new`)).toHaveTextContent("Dapur");
    // Named only.
    for (const field of ["description", "images"]) {
      await expect(card.getByTestId(`${row(field)}-named`)).toHaveTextContent("changed");
      await expect(card.queryByTestId(`${row(field)}-old`)).toBeNull();
    }
    // In the form's order.
    await expect(card.getByTestId("product-history-line-9500-changes")).toHaveTextContent(
      /^Product code:.*Name:.*Description:.*Category:.*Images:.*Cross markup:.*Lock:.*Minimum stock:/,
    );
  },
};

/** Opens the product's lock editor and saves "always locked" — a ProductUpdate of `cross_locked` alone. */
async function lockIt(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByTestId("product-detail-lock-control", {}, { timeout: 5000 }));
  await waitFor(() => expect(screen.getByTestId("product-detail-lock-control-panel")).toBeVisible(), { timeout: 5000 });
  const panel = within(screen.getByTestId("product-detail-lock-control-panel"));
  await userEvent.click(panel.getByTestId("product-detail-lock-control-field-mode-always"));
  await userEvent.click(panel.getByTestId("product-detail-lock-control-save"));
}

/** Root, a member of no selling team, locks Toko Anggrek's Minyak from the product page: the write lands and the card
 *  reads the line it wrote — *Product edited*, Lock: Not locked → Always locked, by Ani Rahayu, badged. */
export const ARootEditWritesTheLine: Story = {
  name: "Root edit writes a line",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    patchProduct(700n, { crossLocked: false, reservedStock: 0 });
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));
    await waitFor(() => expect(card.getByTestId("product-history-line-9001")).toBeVisible(), { timeout: 5000 });
    await expect(card.queryByTestId("product-history-line-9004")).toBeNull();

    await lockIt(canvas);

    await waitFor(() => expect(card.getByTestId("product-history-line-9004-title")).toHaveTextContent("Product edited"), { timeout: 5000 });
    await expect(card.getByTestId("product-history-line-9004-change-lock-old")).toHaveTextContent("Not locked");
    await expect(card.getByTestId("product-history-line-9004-change-lock-new")).toHaveTextContent("Always locked");
    await waitFor(() => expect(card.getByTestId("product-history-line-9004-by")).toHaveTextContent("by Ani Rahayu"));
    await waitFor(() => expect(within(card.getByTestId("product-history-line-9004")).getByTestId("root-team-badge")).toBeVisible());
    // The line the stub wrote names the one field the write changed.
    await expect(productEditScenario.lines).toEqual([
      { productId: 700n, changes: [{ field: ProductLogField.CROSS_LOCKED, oldValue: "false", newValue: "true" }] },
    ]);
  },
};

/** The team's own Owner locks the same product: the write lands and the card reads the history again — still only the
 *  code change, no *Product edited* line (option B, not chosen). */
export const TheTeamsOwnEditWritesNoLine: Story = {
  name: "Team edit writes no line",
  beforeEach: () => patchProduct(700n, { crossLocked: false, reservedStock: 0 }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));
    await waitFor(() => expect(card.getByTestId("product-history-line-9001")).toBeVisible(), { timeout: 5000 });
    const readsBefore = teamCodeScenario.logReads.length;

    await lockIt(canvas);

    // The write's invalidation re-reads the history — and it holds the code change alone.
    await waitFor(() => expect(teamCodeScenario.logReads.length).toBeGreaterThan(readsBefore), { timeout: 5000 });
    await waitFor(() => expect(card.getAllByTestId(/^product-history-line-\d+$/)).toHaveLength(1));
    await expect(card.queryByText("Product edited")).toBeNull();
    await expect(productEditScenario.lines).toEqual([]);
  },
};

/** In Indonesian, as the mock: *Produk diubah*, *Nama:*, *oleh Ani Rahayu* and the green *oleh tim Root*. */
export const ARootEditLineInIndonesian: Story = {
  name: "Root edit line (id)",
  globals: { ...testsAt("desktop1440"), locale: "id" },
  beforeEach: rootRenamed,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = within(await canvas.findByTestId("pd-section-history", {}, { timeout: 5000 }));

    await waitFor(() => expect(card.getByTestId("product-history-line-9500-title")).toHaveTextContent("Produk diubah"));
    await expect(card.getByTestId("product-history-line-9500-change-name")).toHaveTextContent(/^Nama:/);
    await waitFor(() => expect(card.getByTestId("product-history-line-9500-by")).toHaveTextContent("oleh Ani Rahayu"));
    await expect(within(card.getByTestId("product-history-line-9500")).getByTestId("root-team-badge")).toHaveTextContent("oleh tim Root");
  },
};
