// What a story can make the stub settlement importer say — set in a story's `beforeEach`, cleared by
// `resetSettlementImports` in preview.tsx.
//
// ⚠ ITS OWN MODULE, deliberately. A story imports these switches; importing them from stubTransport.ts
// would pull the whole stub into `npm run typecheck`, which checks `src` and everything it imports.
import { timestampFromDate } from "@bufbuild/protobuf/wkt";

import { Marketplace } from "../src/gen/warehouse/marketplace/v1/marketplace_pb";
import { SettlementType } from "../src/gen/warehouse/settlement/v1/settlement_pb";
import {
  UploadedFileKind,
  UploadedFileLineOutcome,
  UploadedFileLineReason,
  UploadedFileStatus,
} from "../src/gen/warehouse/settlement_importer/v1/settlement_importer_pb";

export const settlementImportScenario = {
  // Shops whose ShopAccessCheck answers no primary CS (a-shop-with-no-primary-cs-cannot-import).
  noPrimaryCs: new Set<bigint>(),
  // The next file's orders belong to another shop (a-file-with-another-shops-orders-is-refused).
  wrongShopFile: false,
  // How long each row takes: slow enough to watch in the preview, fast enough for the test run.
  stepMs: 40,
  // How long the file's page waits for its reads — the file (UploadedFileByIds) and its rows (UploadedFileLineList) —
  // so a story can watch a first load (backlog #94: the skeletons, and a tab waiting for its own rows). 0 = at once.
  fileHoldMs: 0,
  linesHoldMs: 0,
  // The team's list also holds one EXTENSION sync — EXTENSION_SYNC_IMPORT and its lines
  // (the-extension-syncs-shopee-wallet-transactions, its *the record*).
  extensionSync: false,
};

export function resetSettlementImportScenario() {
  settlementImportScenario.noPrimaryCs.clear();
  settlementImportScenario.wrongShopFile = false;
  settlementImportScenario.stepMs = 40;
  settlementImportScenario.fileHoldMs = 0;
  settlementImportScenario.linesHoldMs = 0;
  settlementImportScenario.extensionSync = false;
}

// ONE SYNC FROM THE EXTENSION — Melati Official's (shop 21) Shopee wallet transactions a CS picked and synced: kept like
// an upload, of kind EXTENSION, with NO stored document (document_id and content_sha256 empty). Made-up data.
const syncedAt = timestampFromDate(new Date("2026-09-29T14:20:00+07:00"));
const WALLET_SHEET = "Saldo Saya";

export const EXTENSION_SYNC_IMPORT = {
  id: 948n,
  teamId: 12n,
  shopId: 21n,
  platform: Marketplace.SHOPEE,
  kind: UploadedFileKind.EXTENSION,
  documentId: "",
  contentSha256: "",
  periodFrom: "2026-09-28",
  periodTo: "2026-09-29",
  status: UploadedFileStatus.DONE,
  failure: "",
  tally: { total: 4, posted: 1, existing: 0, held: 2, skipped: 1, postedToShop: 0 },
  createdByUserId: 62n,
  createdAt: syncedAt,
  updatedAt: syncedAt,
  finishedAt: syncedAt as typeof syncedAt | undefined,
};

export const EXTENSION_SYNC_LINES = [
  { id: 94801n, uploadedFileId: 948n, sheet: WALLET_SHEET, orderRef: "240929WXYZ", platformType: "Penghasilan dari Pesanan (101)", description: "Penghasilan dari Pesanan #240929WXYZ", settlementType: SettlementType.FUND, change: 145_000, occurredOn: "2026-09-29", orderId: 0n, outcome: UploadedFileLineOutcome.POSTED, reason: UploadedFileLineReason.UNSPECIFIED, detail: "", settlementLogId: 7101n },
  { id: 94802n, uploadedFileId: 948n, sheet: WALLET_SHEET, orderRef: "", platformType: "Penarikan Dana (201)", description: "Penarikan dana ke rekening", settlementType: SettlementType.WITHDRAWAL, change: -500_000, occurredOn: "2026-09-28", orderId: 0n, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.BEFORE_FILE_LINE, detail: "2026-09-28 18:00:00", settlementLogId: 0n },
  { id: 94803n, uploadedFileId: 948n, sheet: WALLET_SHEET, orderRef: "240929OTHR", platformType: "Penghasilan dari Pesanan (101)", description: "Penghasilan dari Pesanan #240929OTHR", settlementType: SettlementType.FUND, change: 64_000, occurredOn: "2026-09-29", orderId: 0n, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.OTHER_SHOP, detail: "Melati Store", settlementLogId: 0n },
  { id: 94804n, uploadedFileId: 948n, sheet: WALLET_SHEET, orderRef: "", platformType: "Shopee wallet type 801", description: "Pembayaran SPinjam untuk Penjual", settlementType: SettlementType.UNSPECIFIED, change: -120_000, occurredOn: "2026-09-29", orderId: 0n, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.UNMAPPED_TYPE, detail: "Shopee wallet type 801", settlementLogId: 0n },
];
