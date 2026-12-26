import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import {
  dialogGivesTheFocusBack,
  openRowMenu,
  pickRowMenuItem,
  rowMenuOrder,
} from "../../../components/chrome/rowMenuStory";
import { holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { BATCHES_META, loaded } from "./kit";

// BATCH LIST — a row's ⋯: the four reasons of Sesuaikan Stok, each opening it on that batch and that reason
// (a-batchs-row-adjusts-by-its-four-reasons). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List/Row Menu",
  ...BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sesuaikan Stok, open, on `reason` and on batch `id`. */
async function adjustOpenOn(reason: string, id: string) {
  const dialog = await screen.findByTestId("adjust-dialog", {}, { timeout: 5000 });
  await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
  await expect(screen.getByTestId(`adjust-reason-option-${reason}`)).toHaveAttribute("data-state", "checked");
  await expect(screen.getByTestId("adjust-batch-fixed")).toHaveTextContent(`Batch #${id}`);
}

/**
 * THE FOUR REASONS, ALL IN THE ⋯ (owner: *"kasih action, 4 alasan penyesuaian jadi actionnya … semua ellipsis"*) — the ⋯
 * in the row's last cell, no step button beside it; the menu names the batch, then Recount, Damaged, Lost, Found, each with
 * its icon. Damaged opens Sesuaikan Stok on Damaged and on THIS batch — and the batch's page does not open under it.
 */
export const FourReasons: Story = {
  name: "Four reasons in the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("batches-row-5031");

    const { menu } = await openRowMenu(row, "batches-row-menu-5031");
    await expect(within(menu).getByTestId("batches-row-menu-5031-title")).toHaveTextContent("Batch #5031");
    await expect(rowMenuOrder(menu)).toEqual([
      "batches-row-menu-5031-title",
      "batches-adjust-recount-5031",
      "batches-adjust-damaged-5031",
      "batches-adjust-lost-5031",
      "batches-adjust-found-5031",
    ]);
    for (const reason of ["recount", "damaged", "lost", "found"]) {
      await expect(within(menu).getByTestId(`batches-adjust-${reason}-5031`).querySelector("svg")).not.toBeNull();
    }
    await expect(within(menu).getByTestId("batches-adjust-damaged-5031")).toHaveTextContent(/^Damaged$/);

    await pickRowMenuItem(menu, "batches-adjust-damaged-5031");
    await adjustOpenOn("damaged", "5031");
    // One unit, not the batch's whole stock (a-reason-starts-at-one-unit).
    await expect(screen.getByTestId("adjust-amount")).toHaveValue("1");
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

/** Found opens on Found, at one unit — a report that waits for approval. */
export const FoundOpensOnFound: Story = {
  name: "Found opens on Found",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("batches-row-5032"), "batches-row-menu-5032");
    await pickRowMenuItem(menu, "batches-adjust-found-5032");
    await adjustOpenOn("found", "5032");
    await expect(screen.getByTestId("adjust-amount")).toHaveValue("1");
    await expect(screen.getByTestId("adjust-found-waits")).toBeVisible();
  },
};

/**
 * A BATCH WITH NOTHING LEFT — 5071, Habis: Damaged and Lost take this batch's units, so they are greyed with *Depleted*
 * after them, and a click on one opens nothing; Recount and Found still act on its product.
 */
export const DepletedTakesNoUnits: Story = {
  name: "Depleted · Damaged and Lost greyed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("batches-row-5071"), "batches-row-menu-5071");
    for (const reason of ["damaged", "lost"]) {
      const item = within(menu).getByTestId(`batches-adjust-${reason}-5071`);
      await expect(item).toHaveAttribute("data-disabled");
      await expect(within(menu).getByTestId(`batches-adjust-${reason}-5071-hint`)).toHaveTextContent("Depleted");
    }
    await expect(within(menu).getByTestId("batches-adjust-recount-5071")).not.toHaveAttribute("data-disabled");

    await userEvent.click(within(menu).getByTestId("batches-adjust-damaged-5071"));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(screen.queryByTestId("adjust-dialog")).toBeNull();
  },
};

/** Closed, Sesuaikan Stok gives the focus back to the row's ⋯ — three round trips (#240). */
export const FocusComesBack: Story = {
  name: "Focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("batches-row-5031"), "batches-row-menu-5031", "batches-adjust-recount-5031");
  },
};

/** A PHONE — a held card opens the four as a sheet from the bottom; Lost opens Sesuaikan Stok on Lost. */
export const OnAPhone: Story = {
  name: "Phone · a held card opens a sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("batches-hold-hint")).toBeVisible();
    await expect(canvas.queryByTestId("batches-actions-5031")).toBeNull();

    const sheet = await holdForActs(canvas.getByTestId("batches-row-5031"), "batches-row-menu-5031");
    await expect(within(sheet).getByTestId("batches-row-menu-5031-title")).toHaveTextContent("Batch #5031");
    await expect(within(sheet).getAllByRole("button").map((b) => b.dataset.testid).filter((id) => id?.startsWith("batches-adjust"))).toEqual([
      "batches-adjust-recount-5031",
      "batches-adjust-damaged-5031",
      "batches-adjust-lost-5031",
      "batches-adjust-found-5031",
    ]);

    await pickRowMenuItem(sheet, "batches-adjust-lost-5031");
    await adjustOpenOn("lost", "5031");
    await expect(screen.queryByTestId("location-search")).toBeNull();
  },
};

/** The admin team MONITORS (the-admin-team-monitors-read-only) — no ⋯ on a row, and no column for one. */
export const MonitoredHasNone: Story = {
  name: "Monitored · no ⋯",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("batches-actions-5031")).toBeNull();
    const headers = within(canvas.getByTestId("batches-table")).getAllByRole("columnheader");
    await expect(headers.at(-1)).toHaveTextContent("Racks");
  },
};
