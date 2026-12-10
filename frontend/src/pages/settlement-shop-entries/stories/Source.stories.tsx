import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { EXTENSION_SYNC_IMPORT, EXTENSION_SYNC_LINES } from "../../../../.storybook/settlementImportScenario";
import { shopEntriesBook, wibDayKey, withShopEntriesBook } from "../../../../.storybook/shopEntriesStub";
import { SHOP_ENTRIES_PATH, type ShopEntry } from "../../../features/settlement/shopEntries";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { SettlementType, SourceType } from "../../../gen/warehouse/settlement/v1/settlement_pb";
import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { SettlementShopEntriesPage } from "../index";

// THE SOURCE BADGE ON ENTRI TOKO — a row synced from the extension shows its own badge, Ekstensi (the-source-is-a-badge,
// owner A, backlog #283). Only the badge: everywhere else it is imported money — its statement line opens the sync's
// own record and names who synced it, it is counted in the totals and reversed exactly as an imported row.
//
// The synced row comes from #281's extension sync (.storybook/settlementImportScenario.ts): its record (948, Melati
// Official, sheet *Saldo Saya*, synced by Budi Santoso) and its withdrawal line's words — a withdrawal names no order,
// so it is a shop's row — posted yesterday, so the default window holds it. Made-up data.

const WITHDRAWAL = EXTENSION_SYNC_LINES.find((l) => l.settlementType === SettlementType.WITHDRAWAL)!;
const SYNCED_ID = 7110n;
const norm = (s: string) => s.replace(/\s/g, " ");

const syncedRow: ShopEntry = {
  id: SYNCED_ID,
  teamId: EXTENSION_SYNC_IMPORT.teamId,
  shopId: EXTENSION_SYNC_IMPORT.shopId,
  settlementType: WITHDRAWAL.settlementType,
  sourceType: SourceType.EXTENSION,
  change: WITHDRAWAL.change,
  occurredOn: wibDayKey(1),
  postedOn: wibDayKey(1),
  note: "",
  actorId: EXTENSION_SYNC_IMPORT.createdByUserId,
  actorName: "Budi Santoso",
  isOverride: false,
  reversesId: 0n,
  reversedById: 0n,
  import: {
    fileId: EXTENSION_SYNC_IMPORT.id,
    platform: EXTENSION_SYNC_IMPORT.platform,
    periodFrom: wibDayKey(1),
    periodTo: wibDayKey(1),
    sheet: WITHDRAWAL.sheet,
    description: WITHDRAWAL.description,
    orderRef: "",
    reason: "shop_line",
    foundOrderIds: [],
    uploadedBy: EXTENSION_SYNC_IMPORT.createdByUserId,
    uploadedByName: "Budi Santoso",
    uploadedByIsOverride: false,
  },
};

const at = (search = "") =>
  routedPage(
    [
      {
        path: SHOP_ENTRIES_PATH,
        element: (
          <>
            <SettlementShopEntriesPage />
            <LocationProbe />
          </>
        ),
      },
      marker("/settlement/imports/:fileId", "at-import-file"),
    ],
    `${SHOP_ENTRIES_PATH}${search}`,
  );

const meta = {
  title: "Pages/Selling/Settlement/Shop Entries/Source",
  component: SettlementShopEntriesPage,
  parameters: { signedIn: true, dataRouter: true },
  // A selling owner — in the order ledger's write set, so every row offers Reverse. The stub's book plus the synced row.
  beforeEach: [asTeam(12n), asRole(Role.SELLING_OWNER), () => withShopEntriesBook([...shopEntriesBook(), syncedRow])],
  render: at(),
} satisfies Meta<typeof SettlementShopEntriesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The book's 8 rows of the last month and the synced one; its withdrawal counted with the imported ones. */
async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("9"), { timeout: 4000 });
  await expect(canvas.getByTestId("shop-entries-withdrawn")).toHaveTextContent(norm(formatRupiah(1_700_000 + 500_000)));
  return canvas;
}

/** What the synced row shows, and what it shares with an imported one — on either layout. */
async function theSyncedRowReadsEkstensi(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  const row = await canvas.findByTestId(`shop-entry-${SYNCED_ID}`);

  // Its own badge — never the import's; the statement's withdrawal (7101) keeps Import.
  await waitFor(() => expect(within(row).getByTestId("source-badge-extension")).toHaveTextContent("Extension"));
  await expect(within(row).queryByTestId("source-badge-importer")).toBeNull();
  await expect(within(canvas.getByTestId("shop-entry-7101")).getByTestId("source-badge-importer")).toHaveTextContent("Import");
  // Imported money: the platform's words, the amount, the statement line to the sync's own record, Reverse.
  await expect(canvas.getByTestId(`shop-entry-ref-${SYNCED_ID}`)).toHaveTextContent(WITHDRAWAL.description);
  await expect(canvas.getByTestId(`shop-entry-amount-${SYNCED_ID}`)).toHaveTextContent(norm(formatSignedRupiah(WITHDRAWAL.change)));
  await expect(canvas.getByTestId(`shop-entry-import-${SYNCED_ID}`)).toHaveTextContent("Statement");
  await expect(canvas.getByTestId(`shop-entry-reverse-${SYNCED_ID}`)).toBeInTheDocument();
  return canvas;
}

/** A ROW SYNCED FROM THE EXTENSION READS EKSTENSI — under its kind, where an imported row reads Impor. */
export const ASyncedRowReadsEkstensi: Story = {
  name: "Synced row · Ekstensi",
  play: async ({ canvasElement }) => {
    const canvas = await theSyncedRowReadsEkstensi(canvasElement);
    // Its statement line names who synced it, as an imported row names its uploader — and links the sync's record.
    await expect(canvas.getByTestId(`shop-entry-by-${SYNCED_ID}`)).toHaveTextContent("Budi Santoso");
    await expect(canvas.getByTestId(`shop-entry-import-${SYNCED_ID}`)).toHaveAttribute(
      "href",
      `/settlement/imports/${EXTENSION_SYNC_IMPORT.id}`,
    );
  },
};

/** The same on a phone — one block per entry, the badge on the block's second line. */
export const ASyncedRowReadsEkstensiOnAPhone: Story = {
  name: "Phone · Synced row · Ekstensi",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await theSyncedRowReadsEkstensi(canvasElement);
    await expect(canvas.getByTestId("shop-entries-table")).toHaveAttribute("data-layout", "blocks");
  },
};
