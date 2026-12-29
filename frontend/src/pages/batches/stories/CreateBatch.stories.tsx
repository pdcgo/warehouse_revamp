import type { Meta, StoryObj } from "@storybook/react-vite";
import { Text } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { batchAsCreatedForStory } from "../../../../.storybook/batchStub";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { BatchesPage } from "../index";
import { BATCHES_META } from "./kit";

// THE WAREHOUSE'S BATCH LIST — A BATCH THE SELLING OWNER CREATED (the-selling-owner-creates-a-batch, point 5 part 3, A):
// after Terima its Asal reads *Buat Batch #N* over the teal badge (lucide PackagePlus), as on the selling team's list; it
// opens its record as *Restok #N* does.
//
// The row says it from the batch's origin (`StockBatch.origin`): batch 5031 — received from restock 503 in this stub — is
// read as a created batch through the stub (batchAsCreatedForStory — origin CREATE_BATCH, its record 503, no resi), so it
// reads *Buat Batch #503*; undone by the stub's reset before the next story.

const CREATED = 5031n;

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const Routed = routedPage(
  [
    { path: "/inventories/batches", element: <BatchesPage /> },
    { path: "/inventories/batches/:batchId", element: <LocationProbe /> },
    { path: "/inventories/restock/:requestId", element: <Text data-testid="at-restock-detail">at-restock-detail</Text> },
  ],
  "/inventories/batches",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List/Create Batch",
  ...BATCHES_META,
  component: Routed,
  beforeEach: () => {
    const realClock = BATCHES_META.beforeEach();
    batchAsCreatedForStory(CREATED, 503n);

    return realClock;
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("batches-row-5031", {}, { timeout: 4000 });
  return canvas;
}

/** Batch 5031 reads *Buat Batch #503* over the teal badge. Every other row keeps its kind. */
export const Default: Story = {
  name: "Default · a created batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const source = canvas.getByTestId("batches-source-5031");
    await expect(source).toHaveTextContent(i18n.t("batches.fromCreateBatch", { id: "503" }));
    const kind = canvas.getByTestId("batches-source-5031-kind");
    await expect(kind).toHaveTextContent(i18n.t("batches.sourceCreateBatch"));
    await expect(kind).toHaveAttribute("data-kind", "create");
    await expect(canvas.queryAllByTestId(/^batches-source-\d+-kind$/).filter((k) => k.dataset.kind === "create")).toHaveLength(1);
  },
};

/** The created batch opens its record, as *Restok #N* does. */
export const ACreatedBatchOpensItsRecord: Story = {
  name: "A created batch opens its record",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batches-source-5031"));
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
  },
};

/** ON A PHONE — the created batch's card wears the teal badge where a restock's wears the blue one. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() =>
      expect(canvas.getByTestId("batches-source-5031")).toHaveTextContent(i18n.t("batches.fromCreateBatch", { id: "503" })),
    );
    await expect(canvas.getByTestId("batches-source-5031")).toHaveAttribute("data-kind", "create");
  },
};
