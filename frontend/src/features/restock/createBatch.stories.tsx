import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code } from "@connectrpc/connect";
import { Alert, HStack, Stack, Table, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { expect, within } from "storybook/test";

import { inventoryRefusal } from "../../../.storybook/refusalStub";
import { rpcError } from "../../api/rpcError";
import { BatchKindBadge } from "../inventory/BatchSource";
import i18n from "../../i18n/config";
import { CreatedBatchParcel, OpenLossNotice } from "./createBatch";

// CREATE BATCH, THE SHARED PARTS (the-selling-owner-creates-a-batch) — the teal *Buat Batch* badge beside the two kinds it
// joins, the Pengiriman cell of a created batch, the open-loss notice as the count changes, and the refusal words that
// name both ways in. Accepted as drawn (the-create-batch-prototype-is-accepted) and live (#561).

const meta = {
  title: "Features/Restock/Create Batch",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THREE KINDS OF SOURCE, ONE LOOK (point 5 part 3) — Restok blue with the truck, Retur purple with the undo arrow, and now
 * *Buat Batch* teal with the package-plus: categorical hues no row badge uses.
 */
export const SourceKinds: Story = {
  name: "Source kinds",
  render: () => (
    <HStack gap="3">
      <BatchKindBadge kind="restock" testId="kind-restock" />
      <BatchKindBadge kind="return" testId="kind-return" />
      <BatchKindBadge kind="create" testId="kind-create" />
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const create = canvas.getByTestId("kind-create");

    await expect(create).toHaveTextContent(i18n.t("batches.sourceCreateBatch"));
    await expect(create).toHaveAttribute("data-kind", "create");
    await expect(create.querySelector("svg")).not.toBeNull();
    // A hue of its own — not the restock's, not the return's.
    const bg = (el: HTMLElement) => getComputedStyle(el).backgroundColor;
    await expect(bg(create)).not.toBe(bg(canvas.getByTestId("kind-restock")));
    await expect(bg(create)).not.toBe(bg(canvas.getByTestId("kind-return")));
  },
};

/** A CREATED BATCH'S PENGIRIMAN — the badge over *tanpa pengiriman*: no courier, no resi, no Order ID. */
export const Parcel: Story = {
  name: "Pengiriman cell",
  render: () => <CreatedBatchParcel testId="parcel" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("parcel-badge")).toHaveTextContent(i18n.t("batches.sourceCreateBatch"));
    await expect(canvas.getByTestId("parcel-none")).toHaveTextContent(i18n.t("restock.createBatch.noParcel"));
  },
};

const LOSS = { units: 3, warehouseName: "Gudang Pusat" };

/**
 * THE OPEN-LOSS NOTICE (point 7) follows the count: 24 typed → 3 go back to their batch, 21 become the new one; 3 typed →
 * none is left for a new batch; nothing typed → only the loss.
 */
export const OpenLoss: Story = {
  name: "Open-loss notice",
  render: () => (
    <Stack gap="3" maxW="lg">
      <OpenLossNotice loss={LOSS} count={24} testId="loss-24" />
      <OpenLossNotice loss={LOSS} count={3} testId="loss-3" />
      <OpenLossNotice loss={LOSS} count={0} testId="loss-0" />
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opening = i18n.t("restock.createBatch.openLoss", { count: 3, warehouse: "Gudang Pusat" });

    await expect(canvas.getByTestId("loss-24-text")).toHaveTextContent(
      `${opening} ${i18n.t("restock.createBatch.openLossRest", { count: 21 })}`,
    );
    await expect(canvas.getByTestId("loss-3-text")).toHaveTextContent(`${opening} ${i18n.t("restock.createBatch.openLossNone")}`);
    await expect(canvas.getByTestId("loss-0-text").textContent).toBe(opening);
  },
};

// ONE UNIT IS NOT "1 UNITS" (#566) — both sentences are counted (`_one` / `_other` in en.json): at 1 the English says
// *unit … is … its batch* and *unit becomes*, at 2 *units … are … their batch* and *units become*. Indonesian has one
// form. The words are written out here, not read back through i18n.t, so a wrong form in a locale file turns these red.
const said = (en: string, id: string) => (i18n.language.startsWith("id") ? id : en);

/** ONE UNIT — 1 lost and still open, 2 typed: 1 goes back to its batch, the other 1 becomes the new one. */
export const OpenLossOneUnit: Story = {
  name: "Open-loss notice, one unit",
  render: () => (
    <Stack gap="3" maxW="lg">
      <OpenLossNotice loss={{ units: 1, warehouseName: "Gudang Pusat" }} count={2} testId="loss-one" />
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("loss-one-text").textContent).toBe(
      said(
        "1 unit lost at Gudang Pusat is still open — claimed back to its batch first. The other 1 unit becomes a new batch.",
        "1 unit hilang di Gudang Pusat masih terbuka — diklaim dulu ke batch asalnya. 1 unit sisanya jadi batch baru.",
      ),
    );
  },
};

/** TWO UNITS — 2 lost and still open, 4 typed: 2 go back to their batch, the other 2 become the new one. */
export const OpenLossTwoUnits: Story = {
  name: "Open-loss notice, two units",
  render: () => (
    <Stack gap="3" maxW="lg">
      <OpenLossNotice loss={{ units: 2, warehouseName: "Gudang Pusat" }} count={4} testId="loss-two" />
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("loss-two-text").textContent).toBe(
      said(
        "2 units lost at Gudang Pusat are still open — claimed back to their batch first. The other 2 units become a new batch.",
        "2 unit hilang di Gudang Pusat masih terbuka — diklaim dulu ke batch asalnya. 2 unit sisanya jadi batch baru.",
      ),
    );
  },
};

// THE REFUSAL NAMES BOTH WAYS IN (point 6, A — the words accepted with the prototype, pictures 13 and 14): *Ditemukan*'s
// `foundNeverStockedHere` and the count's `neverStockedHere`, each said through the app's own refusal path — a typed
// InventoryServiceError carrying the case, read by rpcError (api/serviceError/inventory.ts) as a screen's alert says it.
const PRODUCT = "Beras Pandan Wangi 5kg";

const REFUSALS = [
  {
    key: "foundNeverStockedHere",
    err: inventoryRefusal(`${PRODUCT} (SKU-BERAS-5K) was never stocked here for team #12 — bring it in by restock`, Code.FailedPrecondition, {
      case: "foundNeverStockedHere",
      value: { productId: 74n, productName: PRODUCT, teamId: 12n },
    }),
  },
  {
    key: "neverStockedHere",
    err: inventoryRefusal("this product has never been in this warehouse — it comes in by its team's restock", Code.FailedPrecondition, {
      case: "neverStockedHere",
      value: { productId: 74n, productName: PRODUCT },
    }),
  },
] as const;

function RefusalWords() {
  // Read again when the language changes: rpcError says the case in the screen's language.
  useTranslation();

  return (
    <Table.Root size="sm" maxW="4xl">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>Refusal</Table.ColumnHeader>
          <Table.ColumnHeader>What a person reads</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {REFUSALS.map(({ key, err }) => (
          <Table.Row key={key}>
            <Table.Cell>
              <Text fontFamily="mono" fontSize="xs">
                {key}
              </Text>
            </Table.Cell>
            <Table.Cell>
              <Alert.Root status="error" size="sm" data-testid={`refusal-${key}`}>
                <Alert.Indicator />
                <Alert.Description>{rpcError(err)}</Alert.Description>
              </Alert.Root>
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  );
}

/** Each refusal, as the app says it, names both ways in: the team's restock AND its Owner creating a batch. */
export const RefusalNamesBothWaysIn: Story = {
  name: "Refusal names both ways in",
  render: () => <RefusalWords />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const id = i18n.language.startsWith("id");

    for (const { key } of REFUSALS) {
      const alert = canvas.getByTestId(`refusal-${key}`);
      await expect(alert).toHaveTextContent(i18n.t(`serviceError.inventory.${key}`, { product: PRODUCT }));
      await expect(alert).toHaveTextContent(PRODUCT);
      // The restock …
      await expect(alert).toHaveTextContent(id ? /lewat restok/ : /by (its team's )?restock/);
      // … and the team's Owner creating a batch.
      await expect(alert).toHaveTextContent(id ? /atau Owner timnya membuat batch\.$/ : /or its team's Owner creates a batch\.$/);
    }
  },
};
