import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { EXTENSION_SYNC_IMPORT, EXTENSION_SYNC_LINES } from "../../../../.storybook/settlementImportScenario";
import { formatSignedRupiah } from "../../../lib/money";
import { OrderLedgerPanel } from "../components/OrderLedgerPanel";
import type { OrderSettlement } from "../model";

// THE SOURCE BADGE ON THE LEDGER — a row synced from the extension shows its own badge, Ekstensi (the-source-is-a-badge,
// owner A, backlog #283). Only the badge: everywhere else the synced row is imported money, so like an imported row it
// carries no "by Root team" stamp here — the ledger stamps only a hand-typed row.
//
// The synced row is #281's extension sync (.storybook/settlementImportScenario.ts): the one transaction of Melati
// Official's sync that POSTED — Penghasilan dari Pesanan #240929WXYZ, +145.000, settlement row 7101. Made-up data.

const SYNCED = EXTENSION_SYNC_LINES.find((l) => l.settlementLogId !== 0n)!;
const SYNCED_ID = SYNCED.settlementLogId.toString();
const norm = (s: string) => s.replace(/\s/g, " ");

// Sold for 160.000; an adjustment from the shop's last Shopee FILE, before its file line; the payout synced from the
// extension after it; and one row typed by Root from outside the team — the stamp's control.
const synced: OrderSettlement = {
  orderId: 9401n,
  orderRef: SYNCED.orderRef,
  shopId: EXTENSION_SYNC_IMPORT.shopId,
  shopName: "Melati Official",
  teamName: "Toko Melati",
  initialTotal: 160_000,
  deductionTotal: 0,
  lastBalance: -16_000,
  goodsCost: 0,
  entries: [
    {
      id: "sale",
      uniqueId: `order:${SYNCED.orderRef}:initial`,
      settlementType: "initial_total",
      change: -160_000,
      balance: -160_000,
      sourceType: "order",
      actorName: "Budi Santoso",
      occurredOn: "2026-09-27",
      postedOn: "2026-09-27",
    },
    {
      id: "filed",
      uniqueId: "9f2c41d07a8e5b36",
      settlementType: "marketplace_adjustment",
      change: 2_000,
      balance: -158_000,
      sourceType: "importer",
      actorName: "Budi Santoso",
      isOverride: true,
      occurredOn: "2026-09-28",
      postedOn: "2026-09-28",
    },
    {
      id: SYNCED_ID,
      uniqueId: "shopee:wallet:7700000000000000101",
      settlementType: "fund",
      change: SYNCED.change,
      balance: -13_000,
      sourceType: "extension",
      actorName: "Budi Santoso",
      isOverride: true,
      occurredOn: SYNCED.occurredOn,
      postedOn: SYNCED.occurredOn,
    },
    {
      id: "typed",
      uniqueId: "manual-9401-1",
      settlementType: "other",
      change: -3_000,
      balance: -16_000,
      sourceType: "manual",
      actorName: "Rina Wijaya",
      isOverride: true,
      occurredOn: "2026-09-30",
      postedOn: "2026-09-30",
      note: "Ongkir kurang bayar",
    },
  ],
};

const meta = {
  title: "Pages/Selling/Settlement/Ledger Panel/Source",
  component: OrderLedgerPanel,
  args: { settlement: synced, canPost: true, role: "team_owner", totalBeli: 80_000, today: "2026-09-30" },
} satisfies Meta<typeof OrderLedgerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What the synced row shows, and what it shares with the imported one — on either layout. */
async function theSyncedRowReadsEkstensi(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const row = canvas.getByTestId(`entry-${SYNCED_ID}`);
  const filed = canvas.getByTestId("entry-filed");

  // Its own badge — never the import's.
  await expect(within(row).getByTestId("source-badge-extension")).toHaveTextContent("Extension");
  await expect(within(row).queryByTestId("source-badge-importer")).toBeNull();
  await expect(row).toHaveTextContent(norm(formatSignedRupiah(SYNCED.change)));
  // The file's row keeps Import.
  await expect(within(filed).getByTestId("source-badge-importer")).toHaveTextContent("Import");
  // Imported money, as the file's row: no "by Root team" stamp — only the hand-typed row carries it.
  await expect(within(row).queryByTestId("root-team-badge")).toBeNull();
  await expect(within(filed).queryByTestId("root-team-badge")).toBeNull();
  await expect(within(canvas.getByTestId("entry-typed")).getByTestId("root-team-badge")).toBeInTheDocument();
}

/** A ROW SYNCED FROM THE EXTENSION READS EKSTENSI — in the Detail column, where the import's row reads Impor. */
export const ASyncedRowReadsEkstensi: Story = {
  name: "Synced row · Ekstensi",
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("ledger-table")).toBeInTheDocument();
    await theSyncedRowReadsEkstensi(canvasElement);
  },
};

/** The same ledger on a phone — one block per entry, the badge on the block's second line. */
export const ASyncedRowReadsEkstensiOnAPhone: Story = {
  name: "Phone · Synced row · Ekstensi",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("ledger-blocks")).toBeInTheDocument();
    await theSyncedRowReadsEkstensi(canvasElement);
  },
};
