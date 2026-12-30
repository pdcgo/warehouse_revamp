// The canned warehouse that every story reads from.
//
// One fixture set, exported as plain data, so a story can BOTH render a component against it and
// assert on the same values — `expect(canvas.getByText(teams[0].name))` rather than a string typed
// twice that can drift from what the stub actually served.
//
// Ids are deliberately small and distinct per entity kind (teams 1x, shops 2x, suppliers 3x …) so a
// failure that shows an id makes it obvious which fixture leaked into the wrong picker.

import { type Timestamp, timestampFromDate } from "@bufbuild/protobuf/wkt";
import { ExpenseKind } from "../src/gen/warehouse/expense/v1/expense_pb";
import { Marketplace } from "../src/gen/warehouse/marketplace/v1/marketplace_pb";
import { ShopStatus } from "../src/gen/warehouse/selling/v1/selling_pb";
import { OrderStatus } from "../src/gen/warehouse/selling/v1/order_pb";
import { SettlementType } from "../src/gen/warehouse/settlement/v1/settlement_pb";
import {
  UploadedFileLineOutcome,
  UploadedFileLineReason,
  UploadedFileStatus,
} from "../src/gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { addDays, jakartaToday } from "../src/lib/jakartaDay";

// ── Teams ───────────────────────────────────────────────────────────────────────────────────────
//
// ⚠ APPEND, never reorder: several stories index this positionally (`teams[1]!.teamCode`), so a new
// team at the front would silently re-point every one of them at a different row.
//
// `research` is OPTIONAL on the row type: a story that pushes a team of its own (an admin team, a long-named one) leaves
// it out, and an absent mark is no mark — the stub reads it as false (teamMarkStub.ts).
export interface FixtureTeam {
  id: bigint;
  type: TeamType;
  name: string;
  teamCode: string;
  description: string;
  deleted: boolean;
  imageUrl: string;
  priorityProduct: boolean;
  research?: boolean;
}

export const teams: FixtureTeam[] = [
  { id: 11n, type: TeamType.WAREHOUSE, name: "Gudang Pusat", teamCode: "WH-01", description: "", deleted: false, imageUrl: "", priorityProduct: false, research: false },
  { id: 12n, type: TeamType.SELLING, name: "Toko Melati", teamCode: "SL-01", description: "", deleted: false, imageUrl: "", priorityProduct: false, research: false },
  // THE PRIORITY TEAM. Root has granted team 13 the priority-product feature, so its WHOLE catalogue
  // is priority — which is what makes the picker's three tabs a real partition in a story rather than
  // two populated tabs and an empty one.
  //
  // AND A RESEARCH TEAM (a-research-team-marks-its-research-products) — both marks at once, so the Teams page and
  // Discover show a team carrying the two badges. Prioritas stays on this team alone: the picker's partition above
  // reads it, and a second priority team would move rows between its tabs.
  { id: 13n, type: TeamType.SELLING, name: "Toko Kenanga", teamCode: "SL-02", description: "", deleted: false, imageUrl: "", priorityProduct: true, research: true },
  // A SECOND warehouse, and it earns its place: the order list is read from both ends, so telling
  // "the orders this team placed" apart from "the orders shipping from this building" needs an order
  // whose two sides point at different buildings. With one warehouse in the fixtures, every order
  // shipped from it and the two readings were indistinguishable.
  { id: 14n, type: TeamType.WAREHOUSE, name: "Gudang Cabang", teamCode: "WH-02", description: "", deleted: false, imageUrl: "", priorityProduct: false, research: false },
  // THE BIG CATALOGUE'S OWNER — an ORDINARY selling team, deliberately, so its 44 products land on the
  // picker's "Other Product" tab rather than on My or Priority. Other is the tab carrying the most
  // chrome above the rows (tabs + team filter + search + notices + the tick count), so it is the worst
  // case for the dialog's overflow — which is the case worth being able to look at. See `anggrek` below.
  // A RESEARCH TEAM and nothing else (a-research-team-marks-its-research-products): Riset without Prioritas — Toko Melati
  // (12) is the selling team with neither mark.
  { id: 15n, type: TeamType.SELLING, name: "Toko Anggrek", teamCode: "SL-03", description: "", deleted: false, imageUrl: "", priorityProduct: false, research: true },
];

// ── Shops ───────────────────────────────────────────────────────────────────────────────────────
export const shops = [
  { id: 21n, teamId: 12n, name: "Melati Official", shopCode: "MEL-SHP", marketplace: Marketplace.SHOPEE, description: "", status: ShopStatus.OPEN, closedAtUnix: 0n },
  { id: 22n, teamId: 12n, name: "Melati Store", shopCode: "MEL-TOK", marketplace: Marketplace.TOKOPEDIA, description: "", status: ShopStatus.OPEN, closedAtUnix: 0n },
  { id: 23n, teamId: 12n, name: "Melati Grosir", shopCode: "MEL-LAZ", marketplace: Marketplace.LAZADA, description: "", status: ShopStatus.OPEN, closedAtUnix: 0n },
  // Kenanga's storefront, so the OTHER selling team's orders can name a shop that exists rather than
  // a dangling id. Appended for the same reason as the team above.
  { id: 24n, teamId: 13n, name: "Kenanga Official", shopCode: "KEN-TOK", marketplace: Marketplace.TOKOPEDIA, description: "", status: ShopStatus.OPEN, closedAtUnix: 0n },
  // Melati's TikTok storefront — the settlement importer reads Shopee and TikTok statements, and this is
  // the only way a story reaches the TikTok import. Appended, so every index above still holds.
  { id: 25n, teamId: 12n, name: "Melati TikTok", shopCode: "MEL-TIK", marketplace: Marketplace.TIKTOK, description: "", status: ShopStatus.OPEN, closedAtUnix: 0n },
];

// ── Suppliers ───────────────────────────────────────────────────────────────────────────────────
// In supplierFixtures.ts, beside the writeable stub that serves them (supplierStub.ts).

// ── Racks ───────────────────────────────────────────────────────────────────────────────────────
export const racks = [
  { id: 41n, warehouseId: 11n, code: "A-01-1", name: "Aisle A bawah", description: "", deleted: false },
  { id: 42n, warehouseId: 11n, code: "A-01-2", name: "Aisle A tengah", description: "", deleted: false },
  { id: 43n, warehouseId: 11n, code: "B-02-1", name: "Aisle B bawah", description: "", deleted: false },
  // Gudang Cabang's shelves — APPENDED for the warehouse transfer, whose receiving warehouse (B) puts the good units
  // away on its OWN racks. RackList is scoped by the warehouse, so these never show at Gudang Pusat.
  { id: 44n, warehouseId: 14n, code: "C-01-1", name: "Cabang rak depan", description: "", deleted: false },
  { id: 45n, warehouseId: 14n, code: "C-01-2", name: "Cabang rak belakang", description: "", deleted: false },
];

// ── Categories (a two-level tree — CategorySelect drills into children) ──────────────────────────
export const categories = [
  { id: 51n, name: "Elektronik", parentId: 0n },
  { id: 52n, name: "Audio", parentId: 51n },
  { id: 53n, name: "Headphone", parentId: 52n },
  { id: 54n, name: "Rumah Tangga", parentId: 0n },
  { id: 55n, name: "Dapur", parentId: 54n },
];

// ── Users ───────────────────────────────────────────────────────────────────────────────────────
export const users = [
  { id: 61n, username: "ani", name: "Ani Rahayu", email: "ani@example.test", phoneNumber: "", isSuspended: false, avatarUrl: "" },
  { id: 62n, username: "budi", name: "Budi Santoso", email: "budi@example.test", phoneNumber: "", isSuspended: false, avatarUrl: "" },
  { id: 63n, username: "citra", name: "Citra Dewi", email: "citra@example.test", phoneNumber: "", isSuspended: true, avatarUrl: "" },
  // The member list's cast (userStub.ts gives each a role per team). APPEND, never reorder — stories
  // index this positionally. Dewi owns both teams, Fajar is a second Root, Gita the System Administrator.
  { id: 64n, username: "dewi", name: "Dewi Lestari", email: "dewi@example.test", phoneNumber: "081234567890", isSuspended: false, avatarUrl: "" },
  { id: 65n, username: "eko", name: "Eko Prasetyo", email: "eko@example.test", phoneNumber: "+62 812-9876-1234", isSuspended: false, avatarUrl: "" },
  { id: 66n, username: "fajar", name: "Fajar Nugroho", email: "fajar@example.test", phoneNumber: "", isSuspended: false, avatarUrl: "" },
  { id: 67n, username: "gita", name: "Gita Ramadhani", email: "gita@example.test", phoneNumber: "", isSuspended: false, avatarUrl: "" },
  // A SECOND Ani, in no team — two people one name apart, told apart only by the phone ending
  // (a-result-shows-the-phones-last-four-digits).
  { id: 68n, username: "anil", name: "Ani Lestari", email: "anil@example.test", phoneNumber: "081377778888", isSuspended: false, avatarUrl: "" },
];

// A FORMER USER (erase-keeps-the-row): Gudang Pusat's staff member removed two days ago (userStub's BASE_LOG) and since
// erased — the name blanked, the username replaced with `erased<id>`. Kept OUT of `users`, so no list, search or count
// above changes: only a name lookup (UserByIDs) finds them, which is exactly where a record still names them. Every
// screen must read them as "Former user #69", never `erased69`. A story points a record at them with the stub's
// `…ForStory` helper.
export const FORMER_USER_ID = 69n;
export const formerUsers = [
  { id: FORMER_USER_ID, username: `erased${FORMER_USER_ID}`, name: "", email: "", phoneNumber: "", isSuspended: true, avatarUrl: "" },
];

// PublicUser is the narrower shape a name lookup and the search return — no email, and of the phone only its last
// four digits (a-result-shows-the-phones-last-four-digits). Suspension is on it: a "who" filter badges it.
export const publicUsers = users.map((u) => ({
  id: u.id,
  username: u.username,
  name: u.name,
  avatarUrl: u.avatarUrl,
  phoneLast4: u.phoneNumber.replace(/\D/g, "").slice(-4),
  isSuspended: u.isSuspended,
}));

// ── A CATALOGUE BIG ENOUGH TO OVERFLOW A DIALOG ─────────────────────────────────────────────────
//
// 44 products for team 15, which exist for ONE reason: four products can never show what a picker
// does when the warehouse actually has a catalogue. With these, the picker's "Other Product" tab
// holds 45 rows — so page 1 is FULL (ten rows, the picker's page size) and the LAST page is SHORT
// (five), which is the pair of states the dialog's height behaviour has to be judged against.
//
// They are ordinary in every way that matters to a story: no stock and no cost (both maps below are
// keyed by id, and an absent id is a real answer), so nothing that reads a warehouse changes shape.
//
// Two are deliberately awkward rather than filler:
//   - a name far longer than the product column, for the `lineClamp` on ProductListItem;
//   - a name SHORTER than its SKU, so the two lines are not always the same width down the page.
const ANGGREK_NAMES = [
  "Minyak Goreng Sawit 2L",
  "Tepung Terigu Serbaguna 1kg",
  "Gula Merah Cetak 500g",
  "Garam Beryodium Halus 250g",
  "Kecap Manis Botol 600ml",
  "Saus Sambal Botol 340ml",
  "Susu Kental Manis Kaleng 370g",
  "Kopi Robusta Bubuk 200g",
  "Teh Hijau Celup 25s",
  "Mie Instan Goreng Karton",
  "Biskuit Kelapa Kaleng 700g",
  "Sabun Mandi Batang 4 pcs",
  "Deterjen Bubuk 800g",
  "Pewangi Pakaian Refill 900ml",
  "Sikat Gigi Dewasa Sedang",
  "Pasta Gigi Mint 190g",
  "Tisu Wajah Kotak 250 lembar",
  "Popok Bayi Perekat M 40s",
  "Air Mineral Galon 19L",
  "Beras Premium Pulen Karung 10kg",
  "Kacang Tanah Kupas 500g",
  "Santan Kelapa Instan 200ml",
];

// A product row as the fixtures hold it — `research` OPTIONAL (a-research-team-marks-its-research-products): a story or a
// stub that pushes a product of its own (productStub's archived rows, a created one) leaves it out, and an absent mark is
// no mark — the stub answers it false, as the server's default.
export interface FixtureProduct {
  id: bigint;
  teamId: bigint;
  productCode: string;
  name: string;
  description: string;
  categoryId: bigint;
  defaultImageUrl: string;
  defaultImageThumbnailUrl: string;
  archived: boolean;
  crossMarkupBps: number;
  crossLocked: boolean;
  reservedStock: number;
  research?: boolean;
}

const anggrek: FixtureProduct[] = ANGGREK_NAMES.flatMap((name, i) =>
  // Two pack sizes per name — the way a real catalogue grows, and it keeps 22 readable names from
  // having to become 44 invented ones.
  (["Satuan", "Karton"] as const).map((pack, j) => ({
    id: BigInt(700 + i * 2 + j),
    teamId: 15n,
    productCode: `SL-03-ANG-${String(i * 2 + j + 1).padStart(3, "0")}`,
    name: `${name} — ${pack}`,
    description: "",
    categoryId: 54n,
    defaultImageUrl: "",
    defaultImageThumbnailUrl: "",
    archived: false,
    crossMarkupBps: 0,
    crossLocked: false,
    reservedStock: 0,
  })),
);

// The two awkward rows, patched in rather than appended, so they sit in the MIDDLE of a page instead
// of at the end of the list where nothing renders beside them.
anggrek[4]!.name =
  "Paket Sembako Lengkap Isi 12 Item — Beras, Minyak, Gula, Tepung, Kecap, Sarden, Kopi dan Teh";
anggrek[9]!.name = "Lada Bubuk";

// RISET (a-research-team-marks-its-research-products) — Toko Anggrek (15) is a research team, so two of its products on
// Discover's first page are marked Riset (701, 702) and the rest are not; 700, the product the screens open, stays
// unmarked, so its page's *Produk riset* switch starts off.
anggrek[1]!.research = true;
anggrek[2]!.research = true;

// ── Products ────────────────────────────────────────────────────────────────────────────────────

// A flat drawing standing in for a product photo — so a screen's picture path is exercised by at least one product
// (Beras), while the others keep the placeholder. Inline, so no story waits on a network image.
const RICE_PICTURE = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" fill="#fef3c7"/>` +
    `<rect x="14" y="10" width="36" height="46" rx="6" fill="#f5f5f4" stroke="#a8a29e" stroke-width="2"/>` +
    `<rect x="14" y="24" width="36" height="14" fill="#16a34a"/>` +
    `</svg>`,
)}`;

export const products: FixtureProduct[] = [
  // A 10% CROSS MARKUP (the-cross-markup-belongs-to-the-product) — so a team selling Gudang Pusat's Kopi is invoiced
  // over its HPP, and the order form's invoice can be pinned to the PRODUCT's rate. Teh beside it carries none, which
  // makes a draft holding both (202) one owner at two rates.
  {
    id: 71n, teamId: 11n, productCode: "SKU-KOPI-250", name: "Kopi Arabika 250g",
    description: "", categoryId: 51n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    archived: false, crossMarkupBps: 1000, crossLocked: false, reservedStock: 2,
  },
  {
    id: 72n, teamId: 11n, productCode: "SKU-TEH-100", name: "Teh Melati 100g",
    description: "", categoryId: 51n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    archived: false, crossMarkupBps: 0, crossLocked: false, reservedStock: 0,
  },
  {
    id: 73n, teamId: 13n, productCode: "SKU-GULA-1K", name: "Gula Pasir 1kg",
    description: "", categoryId: 54n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    // Toko Kenanga is a priority team AND a research team, and Gula is marked Riset — the card carrying BOTH badges.
    archived: false, crossMarkupBps: 150, crossLocked: false, reservedStock: 0, research: true,
  },
  // ⚠ APPENDED, like the teams above — several stories index this list positionally.
  //
  // It belongs to team 12, which is an ORDINARY other team (13 is the priority one). That is what
  // makes the picker's three tabs provable as a PARTITION: without a non-priority other-team product,
  // "Other" and "Priority" would be indistinguishable from "everyone else" and "everyone else".
  {
    id: 74n, teamId: 12n, productCode: "SKU-BERAS-5K", name: "Beras Pandan Wangi 5kg",
    description: "", categoryId: 54n, defaultImageUrl: RICE_PICTURE, defaultImageThumbnailUrl: RICE_PICTURE,
    archived: false, crossMarkupBps: 0, crossLocked: false, reservedStock: 0,
  },
  // ⚠ LAST, and that is load-bearing rather than tidiness. The stub filters this array in order, so
  // the four named products above keep the first rows of every page-1 they appear on — a story that
  // ticks product 74 on the "Other" tab would otherwise have to page to find it.
  ...anggrek,
  // MORE OF TEAM 12'S OWN CATALOGUE — with Beras alone, a restock's picker offered one product and a restock of several
  // could not be built in a story (owner: *"di halaman ini aku tidak bisa multi produk … maksudku di storynya"*).
  // After Anggrek, so every row above keeps its place.
  //
  // ⚠ THE WHOLE LIST IS 50 NOW, and the discover page's `FiftyPerPageHoldsTheCatalogue` holds it on one page of 50. A
  // product added past this one is a second page there — change that story with it.
  {
    id: 75n, teamId: 12n, productCode: "SKU-TEPUNG-1K", name: "Tepung Terigu 1kg",
    description: "", categoryId: 54n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    // MARKED Riset, but Toko Melati is NOT a research team — so it reads no Riset anywhere (its mark stays stored).
    archived: false, crossMarkupBps: 0, crossLocked: false, reservedStock: 0, research: true,
  },
  {
    id: 76n, teamId: 12n, productCode: "SKU-KECAP-600", name: "Kecap Manis 600ml",
    description: "", categoryId: 54n, defaultImageUrl: "", defaultImageThumbnailUrl: "",
    archived: false, crossMarkupBps: 0, crossLocked: false, reservedStock: 0,
  },
];

// ── Courier catalogue — shipment_service (docs/business/shipment) ────────────────────────────────
//
// The three the owner named, plus one DELETED channel, because every rule worth testing is about the
// difference: the picker hides it, the management list hides it until asked, and a by-id lookup still
// names it (a-deleted-channel-still-resolves-by-id).
//
// ⚠ Codes are LOWERCASE, matching ShippingBadge's colour map. A badge looks up its palette by code, so an
// uppercase fixture would quietly fall through to the unknown-courier gray.
//
// Some order fixtures below name channel 95, which is NOT here on purpose: an id the catalogue does not hold renders
// as `#95`, never a borrowed name (ShipmentChannelBadge).
export const shipmentChannels = [
  { id: 91n, code: "jne", name: "JNE", desc: "Pickup daily at 15:00", isDeleted: false },
  { id: 92n, code: "jnt", name: "J&T", desc: "", isDeleted: false },
  { id: 93n, code: "sicepat", name: "SiCepat", desc: "Drop-off at the Cikarang hub", isDeleted: false },
  { id: 94n, code: "pos", name: "POS Indonesia", desc: "No longer picks up here", isDeleted: true },
];

// ── What the stubbed ReceiptCheck reads off a label ──────────────────────────────────────────────
//
// ⚠ INVENTED, in the real shapes (an SPX tracking number, a Shopee order number). Never a real
// sample's values: those name a buyer and where their parcel went, and this repo is public.
export const receiptLabel = {
  receipt: "SPXID000000000001",
  orderRefId: "260101AAAA0001",
  customerName: "Budi Contoh",
  phone: "",
  address: "Jl. Contoh No. 1, Kebayoran Baru, Jakarta Selatan",
};

/**
 * A fake label PDF for a story. `result` names the answer the stub gives (`not_shipping_label`,
 * `multiple_labels`, `unknown_label`, `unreadable`, or `busy` — refused, two checks already running); without it,
 * the file reads as `receiptLabel`.
 */
export function receiptLabelFile(result?: string): File {
  const body = `%PDF-1.4\n${result ? `stub-result:${result}\n` : ""}%%EOF\n`;

  return new File([body], "label.pdf", { type: "application/pdf" });
}

// ── The region TREE, for AddressPicker's four cascading level selects ────────────────────────────
//
// Codes follow the real Kepmendagri shape — a child's code is prefixed by its parent's — because
// the picker cascades on `parentCode`, and a flat set of unrelated codes would let a broken cascade
// still look correct.
export const regionTree = [
  { code: "32", parentCode: "", level: 1, name: "Jawa Barat", kodePos: "" },
  { code: "33", parentCode: "", level: 1, name: "Jawa Tengah", kodePos: "" },

  { code: "3273", parentCode: "32", level: 2, name: "Kota Bandung", kodePos: "" },
  { code: "3204", parentCode: "32", level: 2, name: "Kabupaten Bandung", kodePos: "" },

  { code: "327301", parentCode: "3273", level: 3, name: "Sukajadi", kodePos: "" },
  { code: "327302", parentCode: "3273", level: 3, name: "Cicendo", kodePos: "" },

  { code: "3273011001", parentCode: "327301", level: 4, name: "Sukawarna", kodePos: "40162" },
  { code: "3273011002", parentCode: "327301", level: 4, name: "Sukagalih", kodePos: "40163" },
  { code: "3273021002", parentCode: "327302", level: 4, name: "Pajajaran", kodePos: "40173" },
];

// ── Regions, keyed by the postcode the picker searches on ───────────────────────────────────────
export const regions = [
  {
    provinsiCode: "32", provinsiName: "Jawa Barat",
    kabupatenCode: "3273", kabupatenName: "Kota Bandung",
    kecamatanCode: "327301", kecamatanName: "Sukajadi",
    desaCode: "3273011001", desaName: "Sukawarna",
    kodePos: "40162",
  },
  {
    provinsiCode: "32", provinsiName: "Jawa Barat",
    kabupatenCode: "3273", kabupatenName: "Kota Bandung",
    kecamatanCode: "327302", kecamatanName: "Cicendo",
    desaCode: "3273021002", desaName: "Pajajaran",
    kodePos: "40173",
  },
];

// ── What the warehouse holds, and what it cost ──────────────────────────────────────────────────
//
// Keyed by product id, and BOTH maps describe ONE building — the warehouse team (11). Stock and HPP
// are facts about a warehouse, not about a product, so a second warehouse gets its own map rather
// than another column here; that is the same reason the order form re-reads both when the warehouse
// changes.
//
// Product 73 belongs to ANOTHER team (13) and is on this warehouse's shelf anyway. That is not an
// inconsistency — it is cross-team selling, and having it in the fixtures is what keeps the "whose
// goods are these" column honest in a story.
export const warehouseStock: Record<string, bigint> = {
  "71": 40n,
  // DELIBERATELY SMALL. The order form's short-stock state is unreachable without a line the
  // warehouse cannot fill, so one fixture product is kept scarce on purpose.
  "72": 3n,
  "73": 12n,
  // Toko Melati's own Beras — APPENDED so the team the warehouse transfer form runs as has something of its own on
  // Gudang Pusat's shelves to send. Without it OwnStockedProductPicker opens empty for team 12.
  "74": 25n,
};

// HPP — the AVERAGE value of what the shelf holds, in whole rupiah: what StockCost and the owner's stock
// value read. No order reads it (an-order-is-costed-at-what-leaves-the-shelf) — an order line is costed
// from `productBatches` below, as the take would draw them.
//
// ⚠ 0 means UNKNOWN — the warehouse has no restock history for that product — never "free". Product
// 73 carries a 0 deliberately, so a story can pin that the form renders it as unknown rather than
// booking goods at no cost.
export const productCosts: Record<string, number> = {
  "71": 18500,
  "72": 9000,
  "73": 0,
};

// THE BATCHES ON THE SHELF, oldest first — what a take draws, and therefore what an order line costs
// (an-order-is-costed-at-what-leaves-the-shelf). Each product's agree with the two maps above: the units sum to
// `warehouseStock`, and their value over the units is `productCosts`.
//
// ⚠ TEH (72) ARRIVED TWICE, at two prices — 1 at 8.000, then 2 at 9.500 (an average of 9.000) — so one line can
// span two batches: 1 Teh costs 8.000, 2 cost 1 × 8.000 + 1 × 9.500 = 17.500 (never the average's 18.000), and all 3
// cost the 27.000 the shelf is worth.
export const productBatches: Record<string, { quantity: bigint; unitCost: number }[]> = {
  "71": [{ quantity: 40n, unitCost: 18_500 }],
  "72": [
    { quantity: 1n, unitCost: 8_000 },
    { quantity: 2n, unitCost: 9_500 },
  ],
  "73": [{ quantity: 12n, unitCost: 0 }],
  "74": [{ quantity: 25n, unitCost: 0 }],
};

/**
 * What a take of `quantity` would draw of one product from the fixture warehouse — StockTakeQuote's answer, shared by
 * the stub and the stories that hand a component its costs directly, so the two cannot disagree. Not enough on the
 * shelf draws NOTHING: no cost, no batches.
 */
export function drawFrom(productId: string, quantity: bigint) {
  const batches = productBatches[productId] ?? [];
  const available = batches.reduce((sum, b) => sum + b.quantity, 0n);

  if (quantity < 1n || available < quantity) {
    return { quantity, available, total: undefined, unitCost: undefined, batches: [] };
  }

  let left = quantity;
  const drawn: { quantity: bigint; unitCost: number }[] = [];

  for (const b of batches) {
    if (left === 0n) break;

    const n = b.quantity < left ? b.quantity : left;
    drawn.push({ quantity: n, unitCost: b.unitCost });
    left -= n;
  }

  const total = drawn.reduce((sum, b) => sum + Number(b.quantity) * b.unitCost, 0);

  return { quantity, available, total, unitCost: total / Number(quantity), batches: drawn };
}

// ── Time ────────────────────────────────────────────────────────────────────────────────────────
//
// An order carries a REAL timestamp, resolved against the clock the story runs on, because the list
// filters on a date WINDOW and a relative range ("last 30 days") is live by design — it stores the
// day count, not resolved dates. A frozen epoch would slide out of every window as the calendar
// moved, and the filter stories would start failing on the date rather than on a change.
const DAY = 86_400;

export const daysAgo = (days: number): bigint => BigInt(Math.floor(Date.now() / 1000) - days * DAY);

// ── Orders ──────────────────────────────────────────────────────────────────────────────────────
//
// AN ORDER HAS TWO SIDES, and the order list is read from both (#151):
//
//   `teamId`      the SELLING team that placed it — what its own list shows
//   `warehouseId` the WAREHOUSE it ships from — what that building's crew picks from
//
// The set below is built so those two readings genuinely differ, because that difference IS the
// difference between the two versions of the screen:
//
//   Toko Melati (12)   placed 101–109. All ship from Gudang Pusat (11) except 107 and 109, which
//                      ship from Gudang Cabang (14) — Melati sees those two, Gudang Pusat does not.
//   Toko Kenanga (13)  placed 110–111, both shipping from Gudang Pusat — so Gudang Pusat sees two
//                      orders belonging to a team whose own list Melati can never see.
//
// Two rows carry a job of their own:
//
//   108 is 120 DAYS OLD, and every quick range in the date picker tops out at 90 — so it is the row
//       that proves a date window narrowed anything at all.
//   107 is the only CANCELLED one, and it ships from the OTHER warehouse, which leaves Gudang Pusat
//       with an empty Cancelled tab — the one state that says "no orders in THIS status" rather than
//       "no orders". The 30-day money excludes it either way: a cancelled order is not a sale.
// Two more rows carry a job in the MONEY columns:
//
//   107 has NO marketplace figure and NO recorded cost — a phone order, cancelled, that nobody ever
//       costed. It is the row where the margin cell must refuse (`—`) rather than print a confident
//       100%, and where the "MP" line under the total must be absent rather than `Rp 0`.
//   108 has a marketplace REFERENCE but no marketplace TOTAL. Those are two different absences and
//       this is the row that proves it: the order plainly came from a storefront, and nobody wrote
//       down what the storefront took. 0 is "not recorded", never "sold for nothing" (order.proto).
//
// ⚠ `platformTotal` DISAGREES WITH `totalCost` on every row that has both, on purpose: `totalCost` is what the order
// cost US (goods + the warehouse's fee) and the platform figure is what the buyer paid the platform after its own
// vouchers and subsidies. A fixture where they matched would make every settlement screen look right by accident.
//
// Only 101 and 110 carry a BUYER USERNAME — one on each detail page (the seller's and the warehouse's). Every other
// row has none, which is the ordinary case (the-buyers-username-is-optional) and must show nothing at all.
const orderRows = [
  { id: 101n, teamId: 12n, warehouseId: 11n, shopId: 21n, status: OrderStatus.PENDING, customerName: "Bu Ani", customerPhone: "0812-3456-0001", buyerUsername: "ani.melati88", platformTotal: 245_000, goodsCost: 148_000, orderExternalRefId: "SP-2409-8841", shipmentChannelId: 91n, createdByUserId: 65n, createdAtUnix: daysAgo(1) },
  { id: 102n, teamId: 12n, warehouseId: 11n, shopId: 22n, status: OrderStatus.PENDING, customerName: "Pak Budi", customerPhone: "0812-3456-0002", platformTotal: 176_500, goodsCost: 107_520, orderExternalRefId: "TK-88120347", shipmentChannelId: 93n, createdByUserId: 62n, createdAtUnix: daysAgo(2) },
  { id: 103n, teamId: 12n, warehouseId: 11n, shopId: 21n, status: OrderStatus.PROCESSED, customerName: "Ibu Citra", customerPhone: "0812-3456-0003", platformTotal: 92_000, goodsCost: 55_040, orderExternalRefId: "SP-2409-8852", shipmentChannelId: 91n, createdByUserId: 65n, createdAtUnix: daysAgo(3) },
  { id: 104n, teamId: 12n, warehouseId: 11n, shopId: 23n, status: OrderStatus.PROCESSED, customerName: "Pak Dedi", customerPhone: "0812-3456-0004", platformTotal: 413_000, goodsCost: 257_280, orderExternalRefId: "LZ-4471902", shipmentChannelId: 95n, createdByUserId: 63n, createdAtUnix: daysAgo(4) },
  { id: 105n, teamId: 12n, warehouseId: 11n, shopId: 22n, status: OrderStatus.PACKED, customerName: "Bu Eka", customerPhone: "0812-3456-0005", platformTotal: 303_500, goodsCost: 189_440, orderExternalRefId: "TK-88120388", shipmentChannelId: 91n, createdByUserId: 65n, createdAtUnix: daysAgo(5) },
  { id: 106n, teamId: 12n, warehouseId: 11n, shopId: 21n, status: OrderStatus.SHIPPING, customerName: "Pak Firman", customerPhone: "0812-3456-0006", platformTotal: 137_000, goodsCost: 82_560, orderExternalRefId: "SP-2409-8877", shipmentChannelId: 93n, createdByUserId: 62n, createdAtUnix: daysAgo(6) },
  { id: 107n, teamId: 12n, warehouseId: 14n, shopId: 21n, status: OrderStatus.CANCEL, customerName: "Bu Gita", customerPhone: "0812-3456-0007", shipmentChannelId: 91n, createdByUserId: 0n, createdAtUnix: daysAgo(8) },
  { id: 108n, teamId: 12n, warehouseId: 11n, shopId: 22n, status: OrderStatus.SHIPPING, customerName: "Pak Hasan", customerPhone: "0812-3456-0008", goodsCost: 307_200, orderExternalRefId: "TK-88120411", shipmentChannelId: 95n, createdByUserId: 62n, createdAtUnix: daysAgo(120) },
  { id: 109n, teamId: 12n, warehouseId: 14n, shopId: 23n, status: OrderStatus.PROCESSED, customerName: "Bu Indah", customerPhone: "0812-3456-0009", platformTotal: 258_000, goodsCost: 161_280, orderExternalRefId: "LZ-4471955", shipmentChannelId: 91n, createdByUserId: 65n, createdAtUnix: daysAgo(1) },

  { id: 110n, teamId: 13n, warehouseId: 11n, shopId: 24n, status: OrderStatus.PENDING, customerName: "Pak Joko", customerPhone: "0813-9999-0001", buyerUsername: "joko_kenanga", platformTotal: 628_000, goodsCost: 395_520, orderExternalRefId: "SP-2410-1002", shipmentChannelId: 95n, createdByUserId: 61n, createdAtUnix: daysAgo(2) },
  { id: 111n, teamId: 13n, warehouseId: 11n, shopId: 24n, status: OrderStatus.PACKED, customerName: "Bu Kartika", customerPhone: "0813-9999-0002", shipmentChannelId: 91n, createdByUserId: 61n, createdAtUnix: daysAgo(3) },
];

// ── The three facts a row has carried since 00018/00019 ─────────────────────────────────────────
//
// The tracking number (`receipt_code`), the frozen warehouse fee (`warehouse_fee`) and when the order entered
// its status (`status_at_unix`). DERIVED FROM THE ID, never random, so a story asserts on the same value every
// run — and they are the values the screens' old mocks invented, so no figure a story already pins moved when
// the mocks went: a flat 2.000–4.000 fee, and the same offsets per status.
//
// ⚠ INVENTED, in real shapes (an SPX/J&T-like tracking number): copy one into a courier's site and it will not
// be found, which is the point of a fixture.
const CARRIERS = ["JP", "SPX", "AJ"];

export const STATUS_OFFSET: Partial<Record<OrderStatus, number>> = {
  [OrderStatus.PROCESSED]: 3 * 3600,
  [OrderStatus.PICKED]: 4 * 3600,
  [OrderStatus.PACKED]: 5 * 3600,
  [OrderStatus.SHIPPING]: 20 * 3600,
  [OrderStatus.SHIPPED]: 26 * 3600,
  [OrderStatus.COMPLETED]: 4 * DAY,
  [OrderStatus.PROBLEM]: 3 * DAY,
  [OrderStatus.LOST]: 9 * DAY,
  [OrderStatus.RETURN]: 6 * DAY,
  [OrderStatus.RETURN_COMPLETED]: 7 * DAY,
  [OrderStatus.CANCEL]: 2 * 3600,
};

// The ship-by deadlines, in hours from NOW — anchored on the clock rather than on the order, so the preview holds
// one row in each urgency band (overdue, under 6 h, under 24 h, later). Anchored on `created_at`, every fixture would
// be days overdue at once and the bands could never be looked at.
const DEADLINE_HOURS = [-9, 2, 11, 30, 73];
const NOW = BigInt(Math.floor(Date.now() / 1000));

function rowFacts(row: { id: bigint; status: OrderStatus; createdAtUnix: bigint; orderExternalRefId?: string }) {
  const n = Number(row.id);
  const offset = STATUS_OFFSET[row.status];

  return {
    // When the buyer ordered on the storefront: 8 to 90 minutes before we wrote it down. An order with no
    // marketplace ref carries none — the "not recorded" case, as for an order placed before the field.
    platformCreatedAtUnix: (row.orderExternalRefId ?? "") === "" ? 0n : row.createdAtUnix - BigInt(480 + (n % 14) * 360),
    // The marketplace's ship-by time. Every fixture has one; `orderDeadline` hides it once the parcel has left.
    platformShipmentDeadlineUnix: NOW + BigInt(DEADLINE_HOURS[n % DEADLINE_HOURS.length]! * 3600),
    receiptCode: `${CARRIERS[n % CARRIERS.length]}${(n * 8675309).toString().padStart(10, "0").slice(0, 10)}`,
    warehouseFee: 2000 + (n % 5) * 500,
    // A pending order entered pending the moment it was placed; every other status some hours or days later.
    statusAtUnix: row.createdAtUnix + BigInt(offset === undefined ? 0 : offset + (n % 7) * 1800),
    // When its settlement account opened (a-missing-account-is-found-by-its-opened-at) — seconds after it was placed,
    // except 103 and 109, whose opening never happened: the two the order list's *Settlement not opened* preview finds.
    settlementOpenedAtUnix: SETTLEMENT_NEVER_OPENED.has(row.id) ? 0n : row.createdAtUnix + 4n,
  };
}

/** The fixture orders whose settlement account never opened — 0 on `settlement_opened_at_unix`. */
export const SETTLEMENT_NEVER_OPENED = new Set([103n, 109n]);

// `totalCost` is frozen on the server as goods_cost + warehouse_fee (selling 00027) — derived here the same way, so a
// story reading it reads the sum the list and the detail compute.
export const orders = orderRows.map((row) => {
  const facts = rowFacts(row);

  return { ...row, ...facts, totalCost: (row.goodsCost ?? 0) + facts.warehouseFee };
});

// ── What a DETAIL read adds, and a list row never carries ───────────────────────────────────────
//
// `OrderList` returns a summary; `OrderDetail` is the only read that populates `items` and `events`
// (order.proto). So the detail page is not "the list row on its own screen" — it is a different
// message, and the difference is exactly the two tables the page's two tabs are built from.
//
// Held per order id rather than folded into `orders`, for two reasons:
//
//   - a list fixture carrying line items would let a list story assert on data the list RPC does not
//     actually return, and that story would keep passing against a server that never sent it
//   - only a handful of orders are ever OPENED, so writing lines for all eleven is work that buys
//     nothing. `orderDetailFor` fills the rest from the row itself.
//
// 101 is the one written out in full — three lines, a real address, notes from BOTH sides, an attached
// receipt and a marketplace total that DIFFERS from ours. Every one of those is a branch on the Info tab
// that a bare order would leave untested. 102 carries a hand-back to pending WITH ITS REASON, beside a note:
// the one status row whose `note` stays on the Timeline while a note row goes to Catatan.
export const orderDetailExtras: Record<
  string,
  {
    platformTotal?: number;
    goodsCost?: number;
    orderExternalRefId?: string;
    items?: {
      id: bigint;
      productId: bigint;
      productCode: string;
      name: string;
      quantity: number;
      unitCost: number;
      /** A borrowed line's frozen figures — absent on an own line here, as on a line frozen before 00023/00025. */
      unitCostWithMarkup?: number;
      markupTotal?: number;
      total?: number;
    }[];
    /**
     * The timeline (order-timeline-logs-replaces-order-events): status 0 = a NOTE row (a-note-is-a-timeline-row), any
     * other = a status row whose `note` is its reason; from 1 = warehouse, 2 = selling. There is no `Order.note`.
     */
    timelineLogs?: {
      id: bigint;
      status: number;
      note?: string;
      from: number;
      actorId: bigint;
      createdAtUnix: bigint;
      /** Root or the System Administrator wrote it from outside the team (`is_override`); absent reads false. */
      isOverride?: boolean;
    }[];
    address?: Record<string, string>;
    receipt?: { documentId: string; filename: string; mimeType: string };
  }
> = {
  // ⚠ 245.000 ON AN ORDER THAT COST US 150.500. `platform_total` is what the BUYER PAID THE PLATFORM and
  // `total_cost` is what the order cost US — they are two different facts and they routinely disagree. Liability
  // opens its account from the marketplace figure, never from ours, so a fixture where the two were
  // equal would hide the one number that matters and make every liability screen look right by
  // accident.
  // ⚠ IT NO LONGER RESTATES THE MONEY. `platform_total` and `goods_cost` are on the ROW, and repeating
  // them here — nor the marketplace reference — is how the same order came to read 150.400 on the
  // list and 148.000 on its own detail, under two different marketplace ids.
  // The list reads `order.goodsCost` while the detail SUMS THE LINES, and `order.proto` says those are the
  // same number ("the lines it was computed from are frozen too").
  "101": {
    items: [
      { id: 1n, productId: 301n, productCode: "KPH-M", name: "Kaos Polos Hitam — M", quantity: 2, unitCost: 48_000 },
      { id: 2n, productId: 302n, productCode: "KPP-L", name: "Kaos Polos Putih — L", quantity: 1, unitCost: 46_000 },
      { id: 3n, productId: 303n, productCode: "TOP-01", name: "Topi Rajut", quantity: 1, unitCost: 6_000 },
    ],
    // TWO NOTES, ONE PER SIDE (a-note-is-a-timeline-row). The seller's is the one typed on the create form — the
    // order's first note row, written with the order — and the warehouse's came later, so it is listed FIRST.
    timelineLogs: [
      { id: 1n, status: 1, from: 2, actorId: 61n, createdAtUnix: daysAgo(1) },
      { id: 2n, status: 0, note: "Titip bubble wrap tambahan, barang pecah belah.", from: 2, actorId: 61n, createdAtUnix: daysAgo(1) },
      { id: 3n, status: 2, from: 1, actorId: 62n, createdAtUnix: daysAgo(1) + 3_600n },
      { id: 4n, status: 0, note: "Topi Rajut tinggal 1 di Rak A, sudah kami sisihkan untuk pesanan ini.", from: 1, actorId: 62n, createdAtUnix: daysAgo(1) + 5_400n },
    ],
    address: {
      provinsiCode: "32", provinsiName: "Jawa Barat",
      kabupatenCode: "3273", kabupatenName: "Kota Bandung",
      kecamatanCode: "327301", kecamatanName: "Coblong",
      desaCode: "3273011", desaName: "Dago",
      kodePos: "40135",
      addressLine: "Jl. Ir. H. Juanda No. 12, RT 03 / RW 05",
    },
    receipt: { documentId: "doc-101", filename: "resi-101.pdf", mimeType: "application/pdf" },
  },

  // HANDED BACK TO PENDING, WITH THE REASON — a STATUS row carrying a `note`, which is not a note row: it explains its
  // step and stays on the Timeline. The warehouse's note before it (status 0) is a note row, and goes to Catatan. Eko
  // (65) works the building; the order ends PENDING, as its row says.
  "102": {
    timelineLogs: [
      { id: 1n, status: 1, from: 2, actorId: 62n, createdAtUnix: daysAgo(2) },
      { id: 2n, status: 2, from: 1, actorId: 65n, createdAtUnix: daysAgo(2) + 3_600n },
      { id: 3n, status: 0, note: "Rak A kosong, kami cek gudang belakang dulu.", from: 1, actorId: 65n, createdAtUnix: daysAgo(2) + 7_200n },
      { id: 4n, status: 1, note: "Stok Topi Rajut habis di Rak A — menunggu restock.", from: 1, actorId: 65n, createdAtUnix: daysAgo(2) + 10_800n },
    ],
  },

  // A BORROWED LINE — another team's product, frozen WITH its owner's markup (the-cross-charge-lives-on-the-line). The
  // goods cost the seller 189.440 (the row's `goodsCost`, Σ the line totals), of which 31.573 is the owner's markup on
  // a drawn cost of 157.867. One unit, as the row's units say, so the census is unchanged. The detail's harga beli is
  // the price WITH the markup, so the line adds up to the goods_cost and total sistem is it plus the fee.
  "105": {
    items: [
      {
        id: 1n,
        productId: 401n,
        productCode: "SEP-KNS-42",
        name: "Sepatu Kanvas — 42",
        quantity: 1,
        unitCost: 157_867,
        unitCostWithMarkup: 189_440,
        markupTotal: 31_573,
        total: 189_440,
      },
    ],
  },

  // A LINE ON A CATALOGUE PRODUCT THAT HAS A PICTURE — Melati's own Beras (74), the one fixture product drawn with
  // one. Every other order's lines name products the catalogue fixtures do not hold, so ProductByIds answers nothing
  // for them and they keep the placeholder; this is the order whose line shows its product's picture. One unit at the
  // row's own `goodsCost`, exactly as the default line would be, so the list and the detail still agree about it.
  "106": {
    items: [
      { id: 1n, productId: 74n, productCode: "SKU-BERAS-5K", name: "Beras Pandan Wangi 5kg", quantity: 1, unitCost: 82_560 },
    ],
  },

  // A CANCELLED order, and the only fixture whose timeline ENDS badly. The Timeline tab colours the
  // two endings and nothing in between, so one of each is the minimum that proves it.
  // ⚠ IT ADDS ONLY EVENTS. It used to carry a marketplace total and a cost, which its own LIST row
  // says it does not have — the same order reading as costed on one screen and uncosted on the next.
  // The row is the source of truth for the money; extras add what a list row cannot carry.
  "107": {
    timelineLogs: [
      { id: 1n, status: 1, from: 2, actorId: 61n, createdAtUnix: daysAgo(8) },
      { id: 2n, status: 3, from: 2, actorId: 63n, createdAtUnix: daysAgo(7) },
    ],
  },

  // NO ACTOR AT ALL — 0 is "not recorded", not "user zero". The page must show the step and stay silent
  // about who took it, rather than inventing a name or hiding the step.
  "108": {
    platformTotal: 0,
    goodsCost: 310_000,
    timelineLogs: [
      { id: 1n, status: 1, from: 2, actorId: 0n, createdAtUnix: daysAgo(120) },
      { id: 2n, status: 6, from: 1, actorId: 0n, createdAtUnix: daysAgo(119) },
    ],
  },
};

/**
 * One order as `OrderDetail` returns it — the list row, plus whatever `orderDetailExtras` adds.
 *
 * An order with no extras still gets ONE line and ONE event, derived from the row. An empty items
 * table on a detail page reads as "this order has nothing in it", which is a state no real order is
 * ever in — so the default is a plausible order, not an empty one.
 */
export function orderDetailFor(id: bigint) {
  const row = orders.find((o) => o.id === id);
  if (!row) return undefined;

  const extra = orderDetailExtras[id.toString()] ?? {};

  return {
    ...row,
    // ⚠ THE ROW WINS OVER A DERIVED GUESS. These three used to fall back to the order's old `total`, to 60% of
    // its old subtotal and to `""` — so the detail page contradicted the list about the same order:
    // a different marketplace figure, a different cost, and a reference that vanished on opening it.
    // The extras add what a list row cannot carry (lines, the timeline and its notes, address, receipt); the money
    // and the reference belong to the row.
    platformTotal: extra.platformTotal ?? row.platformTotal ?? 0,
    goodsCost: extra.goodsCost ?? row.goodsCost ?? 0,
    orderExternalRefId: extra.orderExternalRefId ?? row.orderExternalRefId ?? "",
    // The take's inventory transaction — what the pick page asks stockPickLocations by
    // (the-placement-page-reads-racks-by-transaction-id). See `pickTransactionOf` below.
    transactionId: pickTransactionOf(id),
    address: extra.address,
    receipt: extra.receipt,
    items: extra.items ?? [
      {
        id: 1n,
        productId: 301n,
        productCode: "KPH-M",
        name: "Kaos Polos Hitam — M",
        quantity: 1,
        // ⚠ THE ROW'S OWN `goods_cost`, not an invented 60%. The detail page SUMS its lines while the list
        // reads `order.goodsCost`, and `order.proto` says those are one number — so a made-up line cost made
        // the same order read Rp 310.700 on the list and Rp 291.500 on its detail, and gave a cancelled
        // order the list calls unpriced a cost on its detail. `0` stays unknown, as on the row.
        unitCost: row.goodsCost ?? 0,
      },
    ],
    timelineLogs: extra.timelineLogs ?? [{ id: 1n, status: 1, from: 2, actorId: 61n, createdAtUnix: row.createdAtUnix }],
  };
}

// ── A draft's ONE address row (selling 00046, one-address-per-order-and-per-draft) — NAMES only, as the app read them
// (an-address-is-plain-names); the four codes are always empty on a draft. The list and the detail both carry it.
//
//   201  names the region list's ONE place exactly (Kota Bandung › Sukajadi › Sukawarna) — the form opens pre-filled
//   202  "Kab. Bandung" over Cicendo — Cicendo is Kota Bandung's, so the prefix disagrees and NOTHING matches: the
//        dropdowns open empty and the person picks, reading the text (the-cs-edits-the-whole-address-before-create)
//   204  NO DESA, as a Shopee draft reads (Kota Bandung › Cicendo, no postcode) — the three levels name ONE kecamatan, so
//        the form opens with them picked and the desa left to pick, even though Cicendo holds only Pajajaran
//        (*A draft with no desa pre-fills its three certain levels*)
//   206  NO DESA but a postcode (Kota Bandung › Sukajadi, 40163) — the three levels name ONE kecamatan and 40163 names
//        exactly ONE of its desa (Sukagalih; Sukawarna carries 40162), so the form opens with all four picked (*The kode
//        pos picks the desa when it names exactly one in the matched kecamatan*)
const draftAddressNames = (
  provinsiName: string, kabupatenName: string, kecamatanName: string, desaName: string, kodePos: string, addressLine: string,
) => ({
  provinsiCode: "", provinsiName, kabupatenCode: "", kabupatenName, kecamatanCode: "", kecamatanName, desaCode: "", desaName,
  kodePos, addressLine,
});

export const draftAddresses: Record<string, ReturnType<typeof draftAddressNames>> = {
  "201": draftAddressNames("JAWA BARAT", "Kota Bandung", "Sukajadi", "Sukawarna", "40162", "Jl. Sukajadi No. 45"),
  "202": draftAddressNames("Jawa Barat", "Kab. Bandung", "Cicendo", "Pajajaran", "40173", "Jl. Pajajaran No. 12"),
  "203": draftAddressNames("", "", "", "", "", "Jl. Melati No. 3, Bandung"),
  "204": draftAddressNames("Jawa Barat", "Kota Bandung", "Cicendo", "", "", "Jl. Cicendo No. 8"),
  "206": draftAddressNames("Jawa Barat", "Kota Bandung", "Sukajadi", "", "40163", "Jl. Sukagalih No. 21"),
};

// ── Order drafts ────────────────────────────────────────────────────────────────────────────────
//
// Only the SELLING team has any, and that is not an omission: a draft is a half-typed order, and a
// warehouse never types one. It is what the Drafts tab's badge counts, so the two versions of the
// list differ there too — a number for Melati, a zero for Gudang Pusat.
export const orderDrafts = [
  { id: 201n, teamId: 12n, authorUserId: 61n, source: "ScraperX", externalId: "MEL-9001", shopId: 21n, warehouseId: 11n, customerName: "Bu Lestari", customerPhone: "0812-3456-0101", buyerUsername: "lestari.shop", shipmentChannelId: 91n, itemCount: 3, touchedFields: [], createdAtUnix: daysAgo(2), updatedAtUnix: daysAgo(1), platformCreatedAtUnix: 0n, platformShipmentDeadlineUnix: 0n, platformTotal: 0, address: draftAddresses["201"] },
  { id: 202n, teamId: 12n, authorUserId: 61n, source: "ScraperX", externalId: "MEL-9002", shopId: 22n, warehouseId: 11n, customerName: "Pak Mamat", customerPhone: "0812-3456-0102", buyerUsername: "", shipmentChannelId: 93n, itemCount: 2, touchedFields: [], createdAtUnix: daysAgo(1), updatedAtUnix: daysAgo(1), platformCreatedAtUnix: daysAgo(1) - 3_600n, platformShipmentDeadlineUnix: 0n, platformTotal: 130_000, receiptCode: "JX0123456789", address: draftAddresses["202"] },
  // TWO DRAFTS ONE FIELD SHORT OF READY — each missing exactly one of the things Create refuses that the list can read:
  // 203 the marketplace order date (and, a `manual` draft, its ref), 204 the stored sell price. Without them the list
  // could call a draft ready that Create turns away, and no story would notice. No draft stores a mapping
  // (a-draft-stores-no-mapping), so no line keeps any of them from Ready (the-drafts-list-counts-no-mapping).
  { id: 203n, teamId: 12n, authorUserId: 61n, source: "manual", externalId: "MEL-9003", shopId: 21n, warehouseId: 11n, customerName: "Bu Rina", customerPhone: "0812-3456-0103", buyerUsername: "", shipmentChannelId: 91n, itemCount: 1, touchedFields: [], createdAtUnix: daysAgo(1), updatedAtUnix: daysAgo(1), platformCreatedAtUnix: 0n, platformShipmentDeadlineUnix: 0n, platformTotal: 55_000, address: draftAddresses["203"] },
  { id: 204n, teamId: 12n, authorUserId: 61n, source: "ScraperX", externalId: "MEL-9004", shopId: 22n, warehouseId: 11n, customerName: "Pak Yusuf", customerPhone: "0812-3456-0104", buyerUsername: "", shipmentChannelId: 93n, itemCount: 1, touchedFields: [], createdAtUnix: daysAgo(1), updatedAtUnix: daysAgo(1), platformCreatedAtUnix: daysAgo(1) - 7_200n, platformShipmentDeadlineUnix: 0n, platformTotal: 0, address: draftAddresses["204"] },
  // A Shopee-shaped draft whose POSTCODE settles the desa its address string lacks (see 206 above); no stored sell price,
  // like 204, so it is not Ready either.
  { id: 206n, teamId: 12n, authorUserId: 61n, source: "ScraperX", externalId: "MEL-9006", shopId: 22n, warehouseId: 11n, customerName: "Bu Sari", customerPhone: "0812-3456-0106", buyerUsername: "", shipmentChannelId: 93n, itemCount: 1, touchedFields: [], createdAtUnix: daysAgo(1), updatedAtUnix: daysAgo(1), platformCreatedAtUnix: daysAgo(1) - 7_200n, platformShipmentDeadlineUnix: 0n, platformTotal: 0, address: draftAddresses["206"] },
];

// ── What a draft DETAIL read adds — its lines ───────────────────────────────────────────────────
//
// Same split as `orderDetailExtras`: `OrderDraftList` returns a summary with only the COUNT, and
// `OrderDraftDetail` is the one read that populates `items` (and `regionMatch`). The line counts here must agree with
// `itemCount` above, or the list and the detail disagree about the same draft. The lines are the platform's reference —
// a draft stores no mapping (a-draft-stores-no-mapping); the person picks our products in the form.
//
//   201  three scraped lines, the mug a bonus the platform listed.
//   202  two lines, its marketplace order date set and its sell price STORED (130.000, the rows' own sum) — the draft
//        that is READY on the list; in the form the person still maps its lines. It carries the resi the app read,
//        JX0123456789 (`receipt_code`, selling 00061), which the form's Resi field starts with.
//        201 has no order date and no stored sell price, the other things Promote names
//        (platform-created-at-is-required-at-finalize, platform-total-is-required-at-finalize) — its field follows the
//        rows' 155.000, which is not stored until it is saved.
//   203  204  206  list rows only — no lines here, so their detail opens empty. The list reads only their counts.
//
export const orderDraftItems: Record<
  string,
  { id: bigint; externalSku: string; externalName: string; quantity: number; unitPrice: number }[]
> = {
  "201": [
    { id: 2011n, externalSku: "SHP-KOPI-250", externalName: "Kopi Arabika Gayo 250gr Biji Sangrai", quantity: 2, unitPrice: 55_000 },
    { id: 2012n, externalSku: "SHP-TEH-100", externalName: "Teh Melati Wangi 100 gram", quantity: 1, unitPrice: 25_000 },
    // A bonus the platform listed — the person decides in the form whether anything of ours goes with it.
    { id: 2013n, externalSku: "SHP-MUG-01", externalName: "Mug Keramik Motif Batik (bonus)", quantity: 1, unitPrice: 20_000 },
  ],
  "202": [
    { id: 2021n, externalSku: "TK-KOPI-250", externalName: "Kopi Arabika 250g", quantity: 1, unitPrice: 55_000 },
    { id: 2022n, externalSku: "TK-TEH-100", externalName: "Teh Melati Kemasan 100gr", quantity: 3, unitPrice: 25_000 },
  ],
};

/** One draft as `OrderDraftDetail` returns it — the list row plus its lines and its address pre-fill. */
export function orderDraftDetailFor(id: bigint) {
  const row = orderDrafts.find((d) => d.id === id);
  if (!row) return undefined;

  return { ...row, items: orderDraftItems[id.toString()] ?? [], regionMatch: regionMatchFor(row.address) };
}

// THE REGION MATCH, as region_service's RegionMatch answers it (the-cs-edits-the-whole-address-before-create) over the
// fixture tree: exact on all four levels after normalising case and spacing, the kabupaten level's Kabupaten / Kab. /
// Kota prefix agreeing when one is written; ONE desa = its place, several or none = undefined. A blank desa matches on
// the other three (*A draft with no desa pre-fills its three certain levels*): ONE kecamatan = it, desa and kode pos
// empty — unless the draft's kode pos (five digits, trimmed) names exactly one desa of THAT kecamatan, which is then the
// answer (*The kode pos picks the desa when it names exactly one in the matched kecamatan*). A named desa never reads
// the kode pos. Fewer than three levels = undefined.
const normaliseRegion = (name: string) => name.trim().split(/\s+/).join(" ").toLowerCase();

function splitKabupaten(name: string): { kind: string; base: string } {
  const n = normaliseRegion(name);
  for (const [prefix, kind] of [["kabupaten ", "kab"], ["kab. ", "kab"], ["kab.", "kab"], ["kab ", "kab"], ["kota ", "kota"]]) {
    if (n.startsWith(prefix!)) return { kind: kind!, base: n.slice(prefix!.length).trim().replace(/^administrasi /, "") };
  }

  return { kind: "", base: n };
}

export function regionMatchFor(address?: {
  provinsiName: string; kabupatenName: string; kecamatanName: string; desaName: string; kodePos?: string;
}) {
  if (!address || !address.provinsiName || !address.kabupatenName || !address.kecamatanName) return undefined;

  const byCode = new Map(regionTree.map((r) => [r.code, r]));
  const asked = splitKabupaten(address.kabupatenName);
  // The level the names end at: the desa when one is named, else the kecamatan.
  const threeLevels = !address.desaName.trim();
  const leafName = normaliseRegion(threeLevels ? address.kecamatanName : address.desaName);
  const hits = regionTree.filter((leaf) => {
    const kec = threeLevels ? leaf : byCode.get(leaf.parentCode);
    const kab = kec && byCode.get(kec.parentCode);
    const prov = kab && byCode.get(kab.parentCode);
    if (leaf.level !== (threeLevels ? 3 : 4) || !kec || !kab || !prov) return false;

    const place = splitKabupaten(kab.name);

    return (
      normaliseRegion(leaf.name) === leafName &&
      normaliseRegion(kec.name) === normaliseRegion(address.kecamatanName) &&
      normaliseRegion(prov.name) === normaliseRegion(address.provinsiName) &&
      asked.base === place.base &&
      (asked.kind === "" || asked.kind === place.kind)
    );
  });
  if (hits.length !== 1) return undefined;

  const leaf = hits[0]!;
  // The kode pos picks the desa when it names exactly one in the matched kecamatan: read for a blank desa only, five
  // digits once trimmed, and only among THAT kecamatan's desa — none or several leave the three levels.
  const kodePos = (address.kodePos ?? "").trim();
  const carriers = threeLevels && /^[0-9]{5}$/.test(kodePos)
    ? regionTree.filter((r) => r.level === 4 && r.parentCode === leaf.code && r.kodePos === kodePos)
    : [];
  const desa = threeLevels ? (carriers.length === 1 ? carriers[0] : undefined) : leaf;
  const kec = threeLevels ? leaf : byCode.get(leaf.parentCode)!;
  const kab = byCode.get(kec.parentCode)!;
  const prov = byCode.get(kab.parentCode)!;

  return {
    provinsiCode: prov.code, provinsiName: prov.name,
    kabupatenCode: kab.code, kabupatenName: kab.name,
    kecamatanCode: kec.code, kecamatanName: kec.name,
    desaCode: desa?.code ?? "", desaName: desa?.name ?? "",
    kodePos: desa?.kodePos ?? "",
    addressLine: "",
  };
}

// ── Where an order's goods were drawn from — `StockPickLocations` ───────────────────────────────
//
// The server reads them by the take's TRANSACTION id, which the order carries (`transactionId`). The fixtures give
// order N the transaction `PICK_TX_BASE + N`, so the table below stays keyed by the order id a story reads in its URL.
//
// Keyed by order id. 101 is the pick list worth looking at, because its three lines land on the
// three things the shelf column can say:
//
//   301  TWO shelves — two walks, and the screen must show both, never choose one for the picker
//   302  UNPLACED (rack 0) — a real place, said in words rather than left blank
//   303  NO recorded draw at all — an order placed before stock integration (#149)
//
// Every other order ships its one default line (product 301) from a single shelf.
export const pickLocations: Record<string, { productId: bigint; rackId: bigint; rackCode: string; quantity: bigint }[]> = {
  "101": [
    { productId: 301n, rackId: 41n, rackCode: "A-01-1", quantity: 1n },
    { productId: 301n, rackId: 42n, rackCode: "A-01-2", quantity: 1n },
    { productId: 302n, rackId: 0n, rackCode: "", quantity: 1n },
  ],
};

export function pickLocationsFor(orderId: bigint) {
  return pickLocations[orderId.toString()] ?? [{ productId: 301n, rackId: 43n, rackCode: "B-02-1", quantity: 1n }];
}

/** The fixture order's take — the inventory transaction its goods were drawn under. */
export const PICK_TX_BASE = 70_000n;
export const pickTransactionOf = (orderId: bigint): bigint => PICK_TX_BASE + orderId;

/** The shelves of a take, by its transaction id — empty for a transaction no fixture order holds, as the server
 * answers an unknown transaction (nothing was drawn under it). */
export function pickLocationsByTransaction(transactionId: bigint) {
  const orderId = transactionId - PICK_TX_BASE;

  return orderId > 0n && orders.some((o) => o.id === orderId) ? pickLocationsFor(orderId) : [];
}

// ── The daily statement's money ─────────────────────────────────────────────────────────────────
//
// Three sparse day-series, one per service the statement subtracts:
//
//   revenueDays      what a SELLING team's orders were expected to make   (revenue_service)
//   liabilityDays   what a WAREHOUSE charged the teams it serves         (liability_service)
//   expenseDays      what either of them spent                           (expense_service)
//
// SPARSE ON PURPOSE, and dated RELATIVE to the clock the story runs on — both because that is what
// the RPCs actually return. The screen owns the date spine (lib/period.ts), so the fixtures exist to
// prove it fills the gaps: five days of activity inside a rolling 30-day window means 25 quiet rows,
// and "the 14th was quiet" versus "the 14th did not load" is the distinction the spine is for.
//
// Each series carries `ago` rather than a date, and the stub resolves it — a fixture holding a frozen
// `2026-08-14` would slide out of the default window the moment the calendar moved past it, and the
// statement stories would then fail on the date rather than on a change to the screen.

/** `days` ago as the JAKARTA `yyyy-mm-dd` the Daily RPCs bucket on — the same day the picker resolves (lib/jakartaDay). */
export const dayKey = (days: number): string => addDays(jakartaToday(), -days);

// Toko Melati's orders, four days of them inside the last fortnight.
//
// Day 2 is the one carrying an UNKNOWN COST (#74): its margin is counted as if those goods were free,
// which is the case the screen has to warn about rather than quietly include.
export const revenueDays = [
  { teamId: 12n, ago: 1, orders: 4n, revenue: 1_200_000n, cogs: 700_000n, shippingCost: 60_000n, expectedMargin: 440_000n, unknownCostOrders: 0n },
  { teamId: 12n, ago: 2, orders: 3n, revenue: 900_000n, cogs: 520_000n, shippingCost: 45_000n, expectedMargin: 335_000n, unknownCostOrders: 1n },
  { teamId: 12n, ago: 5, orders: 2n, revenue: 500_000n, cogs: 300_000n, shippingCost: 30_000n, expectedMargin: 170_000n, unknownCostOrders: 0n },
  // OUTSIDE "last 7 days", inside "last 30" — this row and the payroll on day 12 are what a narrowed
  // window is proved by.
  { teamId: 12n, ago: 9, orders: 1n, revenue: 250_000n, cogs: 150_000n, shippingCost: 15_000n, expectedMargin: 85_000n, unknownCostOrders: 0n },

  // ⚠ OUTSIDE THE 30-DAY WINDOW ENTIRELY, and that is their whole job: they are invisible to the daily
  // view and land in two OTHER months, so a monthly rollup that quietly covered only the recent weeks
  // would show the same money as the daily one and look correct. Kept well under a year ago so they are
  // inside the 12-month window whatever day of the year the story runs on.
  { teamId: 12n, ago: 45, orders: 5n, revenue: 1_500_000n, cogs: 900_000n, shippingCost: 70_000n, expectedMargin: 530_000n, unknownCostOrders: 0n },
  { teamId: 12n, ago: 200, orders: 2n, revenue: 600_000n, cogs: 350_000n, shippingCost: 35_000n, expectedMargin: 215_000n, unknownCostOrders: 0n },
];

// Gudang Pusat's ledger, by source.
//
// ⚠ COD DWARFS THE HANDLING FEES, deliberately: a warehouse handles far more of the courier's cash
// than it earns, so a screen that counted COD as income would report roughly three times the profit
// it made. The statement excludes it and says why — this fixture is what makes that assertable.
export const liabilityDays = [
  { teamId: 11n, ago: 1, handlingFee: 500_000, codFee: 1_200_000 },
  { teamId: 11n, ago: 3, handlingFee: 400_000, codFee: 800_000 },
  { teamId: 11n, ago: 8, handlingFee: 200_000, codFee: 0 },
];

// What each team spent, one record per kind per day — so the stub derives both the day's total and
// its entry count from this map alone, and narrowing by kind is exactly dropping the other keys.
//
// The SELLING team has no stock loss and the WAREHOUSE does, which is not a detail of the fixture but
// of the system: inventory posts every write-off against the warehouse's own team (#211). It is what
// makes the summary's "of which … stock written off" line appear on one statement and not the other.
export const expenseDays: { teamId: bigint; ago: number; byKind: Record<number, number> }[] = [
  { teamId: 12n, ago: 2, byKind: { [ExpenseKind.ADS]: 250_000 } },
  { teamId: 12n, ago: 5, byKind: { [ExpenseKind.ADS]: 180_000, [ExpenseKind.OPERATIONAL]: 320_000 } },
  // NOTHING WAS SOLD THAT DAY, and payroll went out anyway — the row that proves a day can be a loss
  // with no income series on it at all.
  { teamId: 12n, ago: 12, byKind: { [ExpenseKind.PAYROLL]: 200_000 } },
  // The spending half of the two out-of-window months above — a rollup has to carry both sides of the
  // subtraction back, not just the income.
  { teamId: 12n, ago: 45, byKind: { [ExpenseKind.OPERATIONAL]: 400_000 } },
  { teamId: 12n, ago: 200, byKind: { [ExpenseKind.ADS]: 120_000 } },

  { teamId: 11n, ago: 1, byKind: { [ExpenseKind.STOCK_LOSS]: 90_000 } },
  { teamId: 11n, ago: 3, byKind: { [ExpenseKind.OPERATIONAL]: 500_000, [ExpenseKind.STOCK_LOSS]: 40_000 } },
  { teamId: 11n, ago: 8, byKind: { [ExpenseKind.PAYROLL]: 100_000 } },
];

// ── CREDIT TERMS (#189) ─────────────────────────────────────────────────────────────────────────
//
// Team 11 (Gudang Pusat) is the CREDITOR throughout — a warehouse, which is who carries the credit
// risk in this system.
//
// The fixture exists to make all THREE limit states visible at once, because they are the states the
// screen is built to keep apart and a demo with only "a number" proves nothing:
//
//   counterparty 0  → the DEFAULT row — unlimited, and it is the rule the others are exceptions to
//   team 12         → capped, and 87% used   → the 80% WARNING fires
//   team 13         → 0                      → FROZEN, which is the opposite of the default's absent
//   team 14         → capped, and 124% used  → OVER
//   team 15         → no row at all          → it appears in the "set terms" options, not the table
export const liabilityTerms = [
  { teamId: 11n, counterpartyId: 0n, creditLimit: undefined, reason: "" },
  { teamId: 11n, counterpartyId: 12n, creditLimit: 10_000_000, reason: "" },
  { teamId: 11n, counterpartyId: 13n, creditLimit: 0, reason: "" },
  { teamId: 11n, counterpartyId: 14n, creditLimit: 5_000_000, reason: "" },
];

// What each debtor owes team 11 right now. Positive = they owe us, so these are what the limits cap.
//
// ⚠ EVERY PAIR THAT OWES HAS AN OLDEST UNSETTLED DAY. The server stamps it whenever the balance is off zero, so a
// position owing 8.7m with no stamp is a state that cannot happen — and the list drew it as "Square" in the Oldest
// column. Relative days (daysAgo), so the ageing colour reads the same on any day: 13 is the red one (30+), 14 amber.
export const liabilityPositions = [
  // 12 has one payment waiting for team 11 to confirm — liabilityPayments' 602.
  { counterpartyId: 12n, balance: 8_700_000, oldestUnsettledAtUnix: daysAgo(12), awaitingConfirmation: 1 },
  { counterpartyId: 13n, balance: 1_000_000, oldestUnsettledAtUnix: daysAgo(41), awaitingConfirmation: 0 },
  { counterpartyId: 14n, balance: 6_200_000, oldestUnsettledAtUnix: daysAgo(18), awaitingConfirmation: 0 },
  { counterpartyId: 15n, balance: 250_000, oldestUnsettledAtUnix: daysAgo(3), awaitingConfirmation: 0 },
];

// THE OPEN PAYMENT REQUESTS (a-creditor-may-request-payment) — Gudang Pusat (11) asked Toko Melati (12) to pay what it
// owed that day. Toko Kenanga (13) owes too and has not been asked, so the creditor's story has a pair to ask.
export const liabilityPaymentRequests = [
  {
    creditorTeamId: 11n,
    debtorTeamId: 12n,
    amount: 8_700_000,
    requestedByUserId: 1n,
    requestedAtUnix: BigInt(Date.UTC(2026, 9, 20, 3, 0) / 1000),
  },
];

// THE LIMITS SET ON A TEAM, from the DEBTOR's side — what LiabilityCreditByIds answers
// (the-debtor-sees-the-limits-set-on-it). Toko Melati (12) is the team ordering in the order-form stories.
//
// ⚠ GUDANG PUSAT (11) IS NOT HERE. Its limit on a team and that team's debt are read off `liabilityTerms` and
// `liabilityPositions` above — the very rows the creditor's own screens show — so the two sides of one pair cannot
// disagree in a story: Melati owes Gudang Pusat 8.700.000 of its 10.000.000, the 87% the creditor sees too.
//
//   13 Toko Kenanga  → capped, 20% used     → OK
//   14 Gudang Cabang → no limit, owed 860k  → UNLIMITED, which must read as words, not as a full bar
//   15 Toko Anggrek  → capped, 87% used     → NEAR — the spec's own example
export const liabilityCredits = [
  { debtorTeamId: 12n, creditorTeamId: 13n, creditLimit: 2_000_000 as number | undefined, debt: 400_000 },
  { debtorTeamId: 12n, creditorTeamId: 14n, creditLimit: undefined as number | undefined, debt: 860_000 },
  { debtorTeamId: 12n, creditorTeamId: 15n, creditLimit: 1_000_000 as number | undefined, debt: 870_000 },
];

// The change log. ⚠ Read the LIMIT columns of change 3 and 4 together — they are the two acts a
// single integer column cannot tell apart:
//
//   change 3  5.000.000 → undefined   the limit was REMOVED   (unlimited)
//   change 4  undefined → 0           the team was FROZEN     (no credit at all)
//
// Change 1 is the raise that ERASES A WARNING: team 14 sat at 6.2m against 5m — over its limit — and
// a raise to 20m would drop it to 31% with nothing on the current row showing it had ever been over.
// The log is the only place that survives.
export const liabilityTermsChanges = [
  {
    id: 4n, counterpartyId: 13n, actorId: 1n,
    oldCreditLimit: undefined, newCreditLimit: 0,
    oldHandlingFee: 25_000, newHandlingFee: 25_000,
    reason: "Repeated unpaid restock outlays — frozen pending payment.",
    override: false, changedAtUnix: 1_756_000_000n,
  },
  {
    id: 3n, counterpartyId: 12n, actorId: 2n,
    oldCreditLimit: 5_000_000, newCreditLimit: undefined,
    oldHandlingFee: 30_000, newHandlingFee: 30_000,
    reason: "Cap lifted for the ramadan push — agreed with the owner.",
    override: true, changedAtUnix: 1_755_600_000n,
  },
  {
    id: 2n, counterpartyId: 12n, actorId: 1n,
    oldCreditLimit: undefined, newCreditLimit: 10_000_000,
    oldHandlingFee: 25_000, newHandlingFee: 30_000,
    reason: "",
    override: false, changedAtUnix: 1_755_200_000n,
  },
  {
    id: 1n, counterpartyId: 14n, actorId: 1n,
    oldCreditLimit: 20_000_000, newCreditLimit: 5_000_000,
    oldHandlingFee: 0, newHandlingFee: 0,
    reason: "",
    override: false, changedAtUnix: 1_754_800_000n,
  },
];

// The pair ledger for warehouse 11 ↔ selling 12 — what the pair detail page reads.
//
// ⚠ Signed FROM TEAM 11'S SIDE: positive = they owe us. So the handling fees are positive and the
// broken-goods reimbursement is negative, because that is the one cause where the WAREHOUSE is the
// debtor. A fixture with only positive rows would make the payable tab permanently empty and the
// screen's two-column direction rule untestable.
//
// ⚠ ONE ROW OF EVERY CAUSE A WAREHOUSE PAIR CAN POST, newest first, and the running balance TIES row to row (each
// `balanceAfter` is the one below it plus its own amount), ending at the pair's 8.700.000 — so a reviewer reading the
// ledger sees the business word for each event and a balance that adds up. The product fee is a SELLING↔SELLING cause
// and has no row here (the-ledger-speaks-the-business-words); the Ledger Table story carries it. Relative days, like
// the position's oldest unsettled day (12 days ago).
//
// WHO RECORDED EACH ROW (the-team-balance-recorded-by-is-accepted) — `actorId`, and `isOverride` when Root or the
// System Administrator did it from outside the team. Dewi (64) owns both teams, Budi (62) is an admin of both, Eko (65)
// is Gudang Pusat's staff and Melati's CS; Fajar (66) is a second Root and not a member. ONE override row: 502, the
// courier's charge at restock #7001, signed for by Fajar from outside the warehouse.
export const liabilityEntries = [
  { id: 501n, teamId: 11n, counterpartyId: 12n, amount: 30_000, sourceType: 2, sourceId: 9001n, reversal: false, groupId: 1n, balanceAfter: 8_700_000, actorId: 65n, isOverride: false, createdAtUnix: daysAgo(1) },
  { id: 502n, teamId: 11n, counterpartyId: 12n, amount: 1_200_000, sourceType: 5, sourceId: 7001n, reversal: false, groupId: 2n, balanceAfter: 8_670_000, actorId: 66n, isOverride: true, createdAtUnix: daysAgo(2) },
  { id: 503n, teamId: 11n, counterpartyId: 12n, amount: -450_000, sourceType: 6, sourceId: 6001n, reversal: false, groupId: 3n, balanceAfter: 7_470_000, actorId: 62n, isOverride: false, createdAtUnix: daysAgo(4) },
  { id: 504n, teamId: 11n, counterpartyId: 12n, amount: 30_000, sourceType: 2, sourceId: 9000n, reversal: false, groupId: 4n, balanceAfter: 7_920_000, actorId: 65n, isOverride: false, createdAtUnix: daysAgo(5) },
  // The courier Gudang Pusat paid at its door for a transfer in (a-transfer-charge-is-a-transfer-fee).
  { id: 505n, teamId: 11n, counterpartyId: 12n, amount: 15_000, sourceType: 10, sourceId: 3101n, reversal: false, groupId: 5n, balanceAfter: 7_890_000, actorId: 62n, isOverride: false, createdAtUnix: daysAgo(6) },
  // The courier's ask at a return's door, keyed by the order (a-return-may-carry-the-couriers-ask).
  { id: 506n, teamId: 11n, counterpartyId: 12n, amount: 10_000, sourceType: 9, sourceId: 8811n, reversal: false, groupId: 6n, balanceAfter: 7_875_000, actorId: 62n, isOverride: false, createdAtUnix: daysAgo(7) },
  // A unit lost in the warehouse's custody, then found: the find gives the charge back, marked a reversal.
  { id: 507n, teamId: 11n, counterpartyId: 12n, amount: 120_000, sourceType: 8, sourceId: 6102n, reversal: true, groupId: 7n, balanceAfter: 7_865_000, actorId: 62n, isOverride: false, createdAtUnix: daysAgo(8) },
  { id: 508n, teamId: 11n, counterpartyId: 12n, amount: -120_000, sourceType: 7, sourceId: 6101n, reversal: false, groupId: 8n, balanceAfter: 7_745_000, actorId: 62n, isOverride: false, createdAtUnix: daysAgo(9) },
  // An order placed and cancelled: its fee posts, then reverses (the-order-fee-posts-at-creation-and-reverses-on-cancel).
  { id: 509n, teamId: 11n, counterpartyId: 12n, amount: -30_000, sourceType: 2, sourceId: 8990n, reversal: true, groupId: 9n, balanceAfter: 7_865_000, actorId: 64n, isOverride: false, createdAtUnix: daysAgo(10) },
  { id: 510n, teamId: 11n, counterpartyId: 12n, amount: 30_000, sourceType: 2, sourceId: 8990n, reversal: false, groupId: 10n, balanceAfter: 7_895_000, actorId: 65n, isOverride: false, createdAtUnix: daysAgo(11) },
  // Payment 601, accepted: Gudang Pusat paid what it owed Melati for an earlier loss.
  { id: 511n, teamId: 11n, counterpartyId: 12n, amount: 500_000, sourceType: 4, sourceId: 601n, reversal: false, groupId: 11n, balanceAfter: 7_865_000, actorId: 64n, isOverride: false, createdAtUnix: daysAgo(12) },
];

// One payment from each side, so both the "my payments" and "their payments" tabs have a row — and
// the second is RECORDED rather than confirmed, which is the state only the creditor can clear.
// ⚠ EVERY PAYMENT CARRIES PROOF, because the contract requires at least one document
// (a-payment-must-carry-proof). A fixture with an empty `documentIds` would be a payment the server
// would have refused, and it would let a story pass against a screen that cannot happen.
// And each names the account it LEFT (a-team-payment-posts-on-accept) — 1307 BCA Gudang is team 11's,
// 1301 BCA Operasional team 12's — and, once accepted, the one it LANDED in; 0 until then.
// WHO RECORDED EACH (the-team-balance-recorded-by-is-accepted): 601 Budi, Gudang Pusat's admin; 603 Dewi, Melati's owner;
// 602 Gita (67), the System Administrator, from outside Melati — the one override.
export const liabilityPayments = [
  { id: 601n, payerTeamId: 11n, creditorTeamId: 12n, amount: 500_000, status: 2, note: "Transfer BCA", recordedBy: 62n, recordedIsOverride: false, confirmedBy: 2n, createdAtUnix: daysAgo(12) - 3_600n, confirmedAtUnix: daysAgo(12), documentIds: ["doc-601"], reason: "", fromAccountId: 1307n, toAccountId: 1301n, decidedBy: 2n, decidedAtUnix: daysAgo(12), decidedIsOverride: false },
  { id: 602n, payerTeamId: 12n, creditorTeamId: 11n, amount: 2_000_000, status: 1, note: "Transfer Mandiri", recordedBy: 67n, recordedIsOverride: true, confirmedBy: 0n, createdAtUnix: daysAgo(1), confirmedAtUnix: 0n, documentIds: ["doc-602a", "doc-602b"], reason: "", fromAccountId: 1301n, toAccountId: 0n, decidedBy: 0n, decidedAtUnix: 0n, decidedIsOverride: false },
  // A REFUSED CLAIM — status 4, nothing posted, and the reason the payer has to read. Budi (62) refused it, two hours
  // after it was recorded (`decided_*`, every decision's stamp).
  { id: 603n, payerTeamId: 12n, creditorTeamId: 11n, amount: 750_000, status: 4, note: "Transfer BNI", recordedBy: 64n, recordedIsOverride: false, confirmedBy: 0n, createdAtUnix: daysAgo(3), confirmedAtUnix: 0n, documentIds: ["doc-603"], reason: "no transfer of this amount reached our account", fromAccountId: 1301n, toAccountId: 0n, decidedBy: 62n, decidedAtUnix: daysAgo(3) + 7_200n, decidedIsOverride: false },
];

// ── The settlement reports ──────────────────────────────────────────────────────────────────────
//
// ONE consistent LEDGER BOOK for Toko Melati (12), as the fold would file it: a day, the team, the shop the row names
// and the person it counts for, in the log's sign (positive is money toward us). The stub
// (settlementAnalyticStub.ts) folds it the way settlement_service does, so the headline, every period, every shop and
// every person are cut from the same rows and can be checked against each other.
//
//   5 days ago   sales of 300.000 — 180.000 + 20.000 in Melati Official, 100.000 in Melati Store    position 300.000
//   3 days ago   250.000 arrives, 15.000 of ads fees charged                                       position  65.000
//   2 days ago   Melati Official withdraws 200.000 to the bank                                     position 265.000
//   1 day ago    a 120.000 sale is placed AND cancelled in Melati Store, and a 5.000 claim arrives position 260.000
//
// So over the default 30 days: sold 300.000, received 240.000, a gap of 60.000 — a 20% take rate — 200.000 withdrawn,
// and a position to date of 260.000: the gap PLUS the withdrawal, which counts in it (#withdrawal-counts-in-the-position)
// and is never part of what was received.
//
//                      sold      received   withdrawn   gap      position
//   Melati Official    200.000   150.000    200.000     50.000   250.000
//   Melati Store       100.000    90.000          0     10.000    10.000
//   Ani (61)           180.000   135.000    200.000     45.000   245.000
//   Budi (62)          120.000   105.000          0     15.000    15.000
// The money is in doubles, as settlement serves it since settlement 00010 (every-ledger-moves-to-double-rounded-when-frozen).
export interface SettlementBookRow {
  teamId: bigint;
  ago: number;
  shopId: bigint;
  userId: bigint;
  initialTotal: number;
  initialTotalCancel: number;
  fund: number;
  externalAdsFee: number;
  marketplaceAdjustment: number;
  withdrawal: number;
}

const bookRow = (row: Partial<SettlementBookRow> & Pick<SettlementBookRow, "ago" | "shopId" | "userId">): SettlementBookRow => ({
  teamId: 12n,
  initialTotal: 0,
  initialTotalCancel: 0,
  fund: 0,
  externalAdsFee: 0,
  marketplaceAdjustment: 0,
  withdrawal: 0,
  ...row,
});

export const settlementBook: SettlementBookRow[] = [
  bookRow({ ago: 5, shopId: 21n, userId: 61n, initialTotal: -180_000 }),
  bookRow({ ago: 5, shopId: 21n, userId: 62n, initialTotal: -20_000 }),
  bookRow({ ago: 5, shopId: 22n, userId: 62n, initialTotal: -100_000 }),
  bookRow({ ago: 3, shopId: 21n, userId: 61n, fund: 145_000, externalAdsFee: -10_000 }),
  bookRow({ ago: 3, shopId: 21n, userId: 62n, fund: 15_000 }),
  bookRow({ ago: 3, shopId: 22n, userId: 62n, fund: 90_000, externalAdsFee: -5_000 }),
  bookRow({ ago: 2, shopId: 21n, userId: 61n, withdrawal: -200_000 }),
  bookRow({ ago: 1, shopId: 22n, userId: 62n, initialTotal: -120_000, initialTotalCancel: 120_000, marketplaceAdjustment: 5_000 }),
];

// ── Settlement imports ──────────────────────────────────────────────────────────────────────────
//
// Toko Melati's imported statements (docs/business/settlement/settlement_importer_decision.md) — one of
// each state the list has to draw: done twice, interrupted, failed. A file's held, skipped and
// to-the-shop tallies are exactly the rows its page lists below, so a story can check one against the
// other.
const importedAt = (iso: string) => timestampFromDate(new Date(iso));
const sha = (seed: string) => seed.repeat(64 / seed.length);

// Spelled out rather than inferred: inference would type each row's `finishedAt` as what THAT row
// holds, and the stub importer writes a timestamp onto a row that started without one.
type ImportFile = {
  id: bigint;
  teamId: bigint;
  shopId: bigint;
  platform: Marketplace;
  documentId: string;
  contentSha256: string;
  periodFrom: string;
  periodTo: string;
  status: UploadedFileStatus;
  failure: string;
  tally: { total: number; posted: number; existing: number; held: number; skipped: number; postedToShop: number };
  createdByUserId: bigint;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  finishedAt: Timestamp | undefined;
};

export const settlementImports: ImportFile[] = [
  {
    id: 901n,
    teamId: 12n,
    shopId: 21n,
    platform: Marketplace.SHOPEE,
    documentId: "doc-901",
    contentSha256: sha("9f2c"),
    periodFrom: "2026-09-27",
    periodTo: "2026-09-27",
    status: UploadedFileStatus.DONE,
    failure: "",
    tally: { total: 124, posted: 120, existing: 0, held: 2, skipped: 2, postedToShop: 3 },
    createdByUserId: 62n,
    createdAt: importedAt("2026-09-28T09:10:00+07:00"),
    updatedAt: importedAt("2026-09-28T09:10:40+07:00"),
    finishedAt: importedAt("2026-09-28T09:10:40+07:00"),
  },
  {
    id: 902n,
    teamId: 12n,
    shopId: 25n,
    platform: Marketplace.TIKTOK,
    documentId: "doc-902",
    contentSha256: sha("47ab"),
    periodFrom: "2026-09-26",
    periodTo: "2026-09-27",
    status: UploadedFileStatus.DONE,
    failure: "",
    tally: { total: 86, posted: 70, existing: 12, held: 1, skipped: 3, postedToShop: 1 },
    createdByUserId: 61n,
    createdAt: importedAt("2026-09-28T08:45:00+07:00"),
    updatedAt: importedAt("2026-09-28T08:45:25+07:00"),
    finishedAt: importedAt("2026-09-28T08:45:25+07:00"),
  },
  // The server stopped at row 110 of 240. Uploading the same file again finishes it.
  {
    id: 903n,
    teamId: 12n,
    shopId: 25n,
    platform: Marketplace.TIKTOK,
    documentId: "doc-903",
    contentSha256: sha("c3d1"),
    periodFrom: "2026-09-20",
    periodTo: "2026-09-26",
    status: UploadedFileStatus.INTERRUPTED,
    failure: "",
    tally: { total: 240, posted: 110, existing: 0, held: 0, skipped: 0, postedToShop: 0 },
    createdByUserId: 62n,
    createdAt: importedAt("2026-09-27T17:02:00+07:00"),
    updatedAt: importedAt("2026-09-27T17:03:10+07:00"),
    finishedAt: undefined,
  },
  // A statement from the wrong shop: its orders belong to Melati Store (a-file-with-another-shops-orders-is-refused).
  {
    id: 904n,
    teamId: 12n,
    shopId: 21n,
    platform: Marketplace.SHOPEE,
    documentId: "doc-904",
    contentSha256: sha("0e7f"),
    periodFrom: "2026-09-25",
    periodTo: "2026-09-25",
    status: UploadedFileStatus.FAILED,
    failure: "3 of this file's orders belong to Melati Store — the whole file is refused, nothing was posted",
    tally: { total: 0, posted: 0, existing: 0, held: 0, skipped: 0, postedToShop: 0 },
    createdByUserId: 61n,
    createdAt: importedAt("2026-09-26T10:15:00+07:00"),
    updatedAt: importedAt("2026-09-26T10:15:05+07:00"),
    finishedAt: importedAt("2026-09-26T10:15:05+07:00"),
  },
];

type ImportLine = {
  id: bigint;
  uploadedFileId: bigint;
  sheet: string;
  orderRef: string;
  platformType: string;
  description: string;
  settlementType: SettlementType;
  /** A double since settlement_importer 00004 — whole rupiah, as the importer passes it on. */
  change: number;
  occurredOn: string;
  orderId: bigint;
  outcome: UploadedFileLineOutcome;
  reason: UploadedFileLineReason;
  detail: string;
  settlementLogId: bigint;
  /** SEVERAL_ORDERS: the live orders the ref found (two-live-orders-on-a-ref-post-to-the-shop). */
  foundOrderIds?: bigint[];
};

const SHOPEE_SHEET = "Rincian Transaksi";

// The rows that simply posted to their own order, and the rows already there — each shown with its result on the
// file's page (the owner's acceptance row *open import detail*, backlog #93). Generated, so each file's lines add up to
// its tally: 901 posts 120 (3 to the shop and 1 withdrawal, written out), 902 posts 70 (1 to the shop) and finds 12
// already there, 903 posted 110 before the server stopped. Row n of a file is line file × 1000 + n on order
// (file − 900) × 1000 + n — 901's first is line 901001, on order 1001.
function linesOfFile(
  fileId: bigint,
  count: number,
  outcome: UploadedFileLineOutcome,
  row: { sheet: string; platformType: string; ref: (n: number) => string; occurredOn: string; from?: number },
): ImportLine[] {
  const from = row.from ?? 1;
  return Array.from({ length: count }, (_, i) => {
    const n = from + i;
    const ref = row.ref(n);
    return {
      id: fileId * 1000n + BigInt(n),
      uploadedFileId: fileId,
      sheet: row.sheet,
      orderRef: ref,
      platformType: row.platformType,
      description: `${row.platformType} ${ref}`,
      settlementType: SettlementType.FUND,
      change: 40_000 + ((n * 7_500) % 180_000),
      occurredOn: row.occurredOn,
      orderId: (fileId - 900n) * 1000n + BigInt(n),
      outcome,
      reason: UploadedFileLineReason.UNSPECIFIED,
      detail: "",
      settlementLogId: 700_000n + fileId * 1000n + BigInt(n),
    };
  });
}

const pad = (n: number, width: number) => String(n).padStart(width, "0");

export const settlementImportLines: ImportLine[] = [
  // 901 — Shopee. Held: a type nobody mapped, and a key another account already holds.
  { id: 9011n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "", platformType: "Biaya Program Baru", description: "Biaya program promosi September", settlementType: SettlementType.UNSPECIFIED, change: -15_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.UNMAPPED_TYPE, detail: "", settlementLogId: 0n },
  { id: 9012n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "240927QRST", platformType: "Penghasilan dari Pesanan", description: "Penghasilan dari pesanan 240927QRST", settlementType: SettlementType.FUND, change: 212_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.REFUSED, detail: "unique_id already names an entry on another account", settlementLogId: 0n },
  // Skipped: a withdrawal that failed, and the refund that returned it (only-a-successful-withdrawal-is-recorded).
  { id: 9013n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "", platformType: "Penarikan Dana", description: "Penarikan dana ke rekening — Gagal", settlementType: SettlementType.UNSPECIFIED, change: -5_899_085, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.FAILED_WITHDRAWAL, detail: "", settlementLogId: 0n },
  { id: 9014n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "", platformType: "Penarikan Dana", description: "Pengembalian Dana untuk Penarikan Gagal", settlementType: SettlementType.UNSPECIFIED, change: 5_899_085, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.FAILED_WITHDRAWAL, detail: "", settlementLogId: 0n },
  // Posted to the shop: their refs found no order (an-unmatched-ref-posts-to-the-shop).
  { id: 9015n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "240927ABCD", platformType: "Penghasilan dari Pesanan", description: "Penghasilan dari pesanan 240927ABCD", settlementType: SettlementType.FUND, change: 185_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.POSTED, reason: UploadedFileLineReason.NO_ORDER, detail: "", settlementLogId: 7001n },
  { id: 9016n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "240927EFGH", platformType: "Penghasilan dari Pesanan", description: "Penghasilan dari pesanan 240927EFGH", settlementType: SettlementType.FUND, change: 92_500, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.POSTED, reason: UploadedFileLineReason.NO_ORDER, detail: "", settlementLogId: 7002n },
  // Posted to the shop: its ref is on two live orders, both named (two-live-orders-on-a-ref-post-to-the-shop).
  { id: 9017n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "240927DUPE", platformType: "Penghasilan dari Pesanan", description: "Penghasilan dari pesanan 240927DUPE", settlementType: SettlementType.FUND, change: 64_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.POSTED, reason: UploadedFileLineReason.SEVERAL_ORDERS, detail: "", settlementLogId: 7004n, foundOrderIds: [5001n, 5002n] },

  // 902 — TikTok. Held: an adjustment type nobody mapped.
  { id: 9021n, uploadedFileId: 902n, sheet: "Order details", orderRef: "577001234567", platformType: "Seller shipping fee compensation", description: "Seller shipping fee compensation", settlementType: SettlementType.UNSPECIFIED, change: 8_000, occurredOn: "2026-09-26", orderId: 0n, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.UNMAPPED_TYPE, detail: "", settlementLogId: 0n },
  // Skipped: Earnings and GMV Pay Deduction repeat money the Order details rows already carry.
  { id: 9022n, uploadedFileId: 902n, sheet: "Withdrawal records", orderRef: "", platformType: "Earnings", description: "Earnings", settlementType: SettlementType.UNSPECIFIED, change: 4_210_000, occurredOn: "2026-09-26", orderId: 0n, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.REPEATS_ORDER_DETAILS, detail: "", settlementLogId: 0n },
  { id: 9023n, uploadedFileId: 902n, sheet: "Withdrawal records", orderRef: "", platformType: "Earnings", description: "Earnings", settlementType: SettlementType.UNSPECIFIED, change: 3_985_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.REPEATS_ORDER_DETAILS, detail: "", settlementLogId: 0n },
  { id: 9024n, uploadedFileId: 902n, sheet: "Withdrawal records", orderRef: "", platformType: "GMV Pay Deduction", description: "GMV Pay Deduction", settlementType: SettlementType.UNSPECIFIED, change: -412_500, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.REPEATS_ORDER_DETAILS, detail: "", settlementLogId: 0n },
  { id: 9025n, uploadedFileId: 902n, sheet: "Order details", orderRef: "577009876543", platformType: "Order", description: "Order", settlementType: SettlementType.FUND, change: 156_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.POSTED, reason: UploadedFileLineReason.NO_ORDER, detail: "", settlementLogId: 7003n },

  // 901 — posted: a successful withdrawal goes to the shop — the row names no order — then 116 rows to their orders.
  { id: 9018n, uploadedFileId: 901n, sheet: SHOPEE_SHEET, orderRef: "", platformType: "Penarikan Dana", description: "Penarikan dana ke rekening — Berhasil", settlementType: SettlementType.WITHDRAWAL, change: -2_500_000, occurredOn: "2026-09-27", orderId: 0n, outcome: UploadedFileLineOutcome.POSTED, reason: UploadedFileLineReason.UNSPECIFIED, detail: "", settlementLogId: 7005n },
  ...linesOfFile(901n, 116, UploadedFileLineOutcome.POSTED, { sheet: SHOPEE_SHEET, platformType: "Penghasilan dari Pesanan", ref: (n) => `240927P${pad(n, 3)}`, occurredOn: "2026-09-27" }),
  // 902 — 69 rows posted to their orders; 12 already there (the same statement's rows imported before): 10 on their
  // orders, and 2 withdrawals on the shop.
  ...linesOfFile(902n, 69, UploadedFileLineOutcome.POSTED, { sheet: "Order details", platformType: "Order", ref: (n) => `57700200${pad(n, 4)}`, occurredOn: "2026-09-27" }),
  ...linesOfFile(902n, 10, UploadedFileLineOutcome.EXISTING, { sheet: "Order details", platformType: "Order", ref: (n) => `57700200${pad(n, 4)}`, occurredOn: "2026-09-26", from: 501 }),
  { id: 902511n, uploadedFileId: 902n, sheet: "Withdrawal records", orderRef: "", platformType: "Withdrawal", description: "Withdrawal", settlementType: SettlementType.WITHDRAWAL, change: -3_000_000, occurredOn: "2026-09-26", orderId: 0n, outcome: UploadedFileLineOutcome.EXISTING, reason: UploadedFileLineReason.UNSPECIFIED, detail: "", settlementLogId: 7006n },
  { id: 902512n, uploadedFileId: 902n, sheet: "Withdrawal records", orderRef: "", platformType: "Withdrawal", description: "Withdrawal", settlementType: SettlementType.WITHDRAWAL, change: -1_250_000, occurredOn: "2026-09-26", orderId: 0n, outcome: UploadedFileLineOutcome.EXISTING, reason: UploadedFileLineReason.UNSPECIFIED, detail: "", settlementLogId: 7007n },
  // 903 — interrupted after 110 rows, every one posted to its order.
  ...linesOfFile(903n, 110, UploadedFileLineOutcome.POSTED, { sheet: "Order details", platformType: "Order", ref: (n) => `57700300${pad(n, 4)}`, occurredOn: "2026-09-21" }),
];

/**
 * When the stubbed analytic services last folded an event — 7 Oct 2026, 14:04 WIB — answered on every MetricData as
 * `as_of_unix` (a-money-metric-says-as-of-when), so a report story can read its "As of" line.
 */
export const FOLDED_AS_OF = BigInt(Date.UTC(2026, 9, 7, 7, 4) / 1000);
