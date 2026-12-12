import { Box } from "@chakra-ui/react";
import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import type { Decorator } from "@storybook/react-vite";

import { sessionScenario } from "../../../.storybook/sessionScenario";
import { AuthProvider } from "../../features/auth/AuthContext";
import { clearToken, setToken } from "../../features/auth/tokenStorage";
import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../i18n/config";
import { addExtensionText } from "../i18n";
import type { BackgroundTabs } from "../platform";
import { writeSaved } from "../servers";
import { SELLER_CENTRE_HOME, shopeeOrderRoutes } from "../services/shopeeOrder";
import type { ShopeeAccountPageAnswer } from "../shopee/accountReader";
import type { GetOneOrder } from "../shopee/getOneOrder";
import type { GetPackage } from "../shopee/getPackage";
import type { ShopeeOrderRead } from "../shopee/types";
import { EXTENSION_TEAM_KEY } from "../team";

// WHAT THE EXTENSION'S STORIES SHARE — the session they stand in, the frame they draw in, and the Shopee orders they
// feed the side panel. ⚠ MADE-UP VALUES ONLY: no real buyer, phone or address ever enters this public repo.

addExtensionText(i18n);

/** The person the stories sign in as: Ani (the stub's ProfileDetail), a CS of Toko Melati (12) and Toko Kenanga (13). */
export function standAsSellingCs(): void {
  sessionScenario.role = Role.SELLING_CS;
  sessionScenario.memberOf = [12n, 13n];
}

/**
 * The extension's session, set before the story renders: signed in ("remember me" — the extension's localStorage,
 * which the settings page and the panels share) unless `parameters.swxSignedOut`; the extension's remembered team and
 * its saved server addresses cleared (stories share localStorage across files — the build's addresses unless a story
 * saves its own). preview.tsx's own beforeEach has already cleared the token and resets `sessionScenario` after.
 */
export function extensionSession(signedIn: boolean): void {
  window.localStorage.removeItem(EXTENSION_TEAM_KEY);
  writeSaved(window.localStorage, { api: "", web: "" });
  standAsSellingCs();

  if (signedIn) {
    setToken("storybook-token", true);
  } else {
    clearToken();
  }
}

/** The app's AuthProvider around the story — an extension page mounts it itself (entries/mount.tsx). */
export const withAuth: Decorator = (Story) => (
  <AuthProvider>
    <Story />
  </AuthProvider>
);

/** The side panel's column — 400px (its design width) unless the story sets `parameters.panelWidth`. */
export const inPanelFrame: Decorator = (Story, context) => (
  <Box
    w={`${(context.parameters.panelWidth as number | undefined) ?? 400}px`}
    borderEndWidth="1px"
    borderColor="border"
    data-testid="swx-story-frame"
  >
    <Story />
  </Box>
);

// ── The Shopee orders ────────────────────────────────────────────────────────────────────────────────────────────

/** 2 Dec 2026 09:15 WIB, and the ship-by two days later at 23:59 WIB. */
const ORDERED_AT = Date.UTC(2026, 11, 2, 2, 15) / 1000;
const SHIP_BY = Date.UTC(2026, 11, 4, 16, 59) / 1000;

/** A whole order: every field the panel shows, J&T as the courier (our channel 92). */
export const sampleOrder: ShopeeOrderRead = {
  orderSn: "261202SWXA0001",
  buyerUsername: "pembeli.contoh",
  customerName: "Budi Contoh",
  customerPhone: "0812 0000 0001",
  address: {
    line: "Jl. Contoh Raya No. 12, RT 03/RW 05",
    desa: "Gandaria Utara",
    kecamatan: "Kebayoran Baru",
    kabupaten: "Kota Jakarta Selatan",
    provinsi: "DKI Jakarta",
    kodePos: "12140",
  },
  lines: [
    { name: "Kaos Polos Katun Combed 30s", variation: "Hitam, L", quantity: 2, unitPrice: 45000 },
    { name: "Tas Selempang Kanvas", variation: "Cokelat", quantity: 1, unitPrice: 89000 },
  ],
  platformTotal: 187500,
  orderedAt: ORDERED_AT,
  shipBy: SHIP_BY,
  courier: "J&T Express",
};

/** The page showed no phone and no courier — a draft may miss things. */
export const orderMissingFields: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261202SWXA0002",
  customerPhone: undefined,
  courier: undefined,
};

/** A courier none of our channels names. */
export const orderUnmatchedCourier: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261202SWXA0003",
  courier: "SPX Standard",
};

// ── Seller Centre's answers (get_one_order), as the page reader hands them to OrderInfo ─────────────────────────────

/** A paid order, every field shown: the region's three parts in Shopee's order (kabupaten, kecamatan, provinsi — no
 *  desa), J&T as the courier it ships with (our channel 92). */
export const sellerCentreOrder: GetOneOrder = {
  order_sn: "251204SWXB0001",
  total_price: "134000",
  create_time: ORDERED_AT,
  ship_by_date: SHIP_BY,
  fulfillment_carrier_name: "J&T Express",
  checkout_carrier_name: "J&T Express",
  actual_carrier: "J&T Express",
  buyer_user: { user_name: "pembeli.contoh" },
  buyer_address_name: "Budi Contoh",
  buyer_address_phone: "081200000000",
  shipping_address: "Jl. Contoh Raya No. 12, RT.03/RW.05, Dekat Masjid Contoh, KOTA JAKARTA SELATAN, KEBAYORAN BARU, DKI JAKARTA, ID, 12140",
  order_items: [
    { amount: 2, order_price: "45000", product: { name: "Kaos Polos Katun Combed 30s" }, item_model: { name: "Hitam, L" } },
    { amount: 1, order_price: "44000", product: { name: "Topi Kanvas" }, item_model: { name: "" } },
  ],
};

/** The same kind of order UNPAID, as Shopee shows one: the recipient, the phone and the street masked with `*`, no
 *  ship-by (0) and no fulfilment courier yet — the buyer's checkout pick stands in. */
export const sellerCentreOrderMasked: GetOneOrder = {
  ...sellerCentreOrder,
  order_sn: "251204SWXB0002",
  ship_by_date: 0,
  fulfillment_carrier_name: "",
  buyer_address_name: "B*********o",
  buyer_address_phone: "******00",
  shipping_address: "*****ng Contoh Raya No. 12, RT.**/RW.**, KOTA CONTOH SELATAN, PD. CONTOH BARU, BANTEN, ID, 15229",
};

// ── The parcel's tracking (get_package) — *OrderInfo carries the parcel's tracking* ──────────────────────────────────

/** A parcel's tracking lines: handed to the courier 3 Dec 2026 10:05 WIB, at the sorting hub 16:40, out for delivery
 *  4 Dec 2026 08:20 WIB. */
const HANDED_OVER = Date.UTC(2026, 11, 3, 3, 5) / 1000;
const AT_SORTING = Date.UTC(2026, 11, 3, 9, 40) / 1000;
const OUT_FOR_DELIVERY = Date.UTC(2026, 11, 4, 1, 20) / 1000;

/** A shipped order, one package: the courier's resi and its newest tracking line. */
export const shippedOrder: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261202SWXA0004",
  tracking: [{ number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima", latestAt: OUT_FOR_DELIVERY }],
};

/** A split order shipped in two packages — each its own resi and newest line, in Shopee's order. */
export const splitShippedOrder: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261202SWXA0005",
  tracking: [
    { number: "SWX00000000002T", latest: "Paket telah diterima oleh penerima", latestAt: OUT_FOR_DELIVERY },
    { number: "SWXC0000000000003", latest: "Paket tiba di gudang sortir Kota Contoh", latestAt: AT_SORTING },
  ],
};

/** An order not shipped yet: no resi, so no tracking. */
export const notShippedOrder: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261202SWXA0006",
  tracking: [],
};

/** Seller Centre's `get_package` packages for a shipped order, as the page reader hands them back: the courier's resi
 *  AND Shopee's own number, the history NOT sorted (the newest in the middle). */
export const sellerCentrePackages: GetPackage[] = [
  {
    third_party_tn: "SWX00000000001T",
    consignment_no: "SWXC0000000000001",
    tracking_info: [
      { ctime: HANDED_OVER, description: "Paket telah diserahkan ke kurir" },
      { ctime: OUT_FOR_DELIVERY, description: "Paket sedang diantar ke alamat penerima" },
      { ctime: AT_SORTING, description: "Paket tiba di gudang sortir Kota Contoh" },
    ],
  },
];

// ── The shop signed in to Seller Centre (ShopUsername) — *The side panel's title is the shop's Shopee username* ─────

/** Seller Centre's two account reads for a made-up shop, as the account reader (shopee/accountReader.ts) hands them
 *  back — `shopName` blank when Shopee gave none. */
export function sellerCentreAccountOf(username: string, shopName = ""): ShopeeAccountPageAnswer {
  return {
    signedIn: true,
    user_info: { code: 0, message: "", data: { user_name: username } },
    shop_info: { data: { shop_id: 900001, name: shopName } },
  };
}

/** The made-up shop the live panel's stories are signed in to Seller Centre as: its username, and its name. */
export const SHOP_USERNAME = "toko.contoh";
export const SHOP_NAME = "Toko Contoh Official";

/**
 * `transport` with ShopUsername answered for the kit's made-up shop — the live panel (`SidePanelForTab`) reads it for
 * its header each time it opens (pages/sidepanel/shopUsername.ts) — through the REAL route and mapping
 * (services/shopeeOrder.ts) over a Seller Centre tab already open, so nothing is opened. Every other call goes to
 * `transport` as it was: a story's own fake tabs and request log see only the reads that story is about.
 */
export function answeringShopUsername(transport: Transport, account = sellerCentreAccountOf(SHOP_USERNAME, SHOP_NAME)): Transport {
  const sellerCentreTab: BackgroundTabs = {
    open: async () => {
      throw new Error("a Seller Centre tab is open — ShopUsername opens nothing");
    },
    find: async () => 5,
    loaded: async () => SELLER_CENTRE_HOME,
    run: async <A, T>(_tabId: number, _reader: (arg: A) => T | Promise<T>, _arg: A) => account as T,
    close: async () => {},
  };
  const shop = createRouterTransport(shopeeOrderRoutes(sellerCentreTab));
  const isShopUsername = (method: { parent: { typeName: string }; name: string }) =>
    method.parent.typeName === ShopeeOrderService.typeName && method.name === "ShopUsername";

  return {
    unary: (method, signal, timeoutMs, header, input, contextValues) =>
      (isShopUsername(method) ? shop : transport).unary(method, signal, timeoutMs, header, input, contextValues),
    stream: (method, signal, timeoutMs, header, input, contextValues) =>
      transport.stream(method, signal, timeoutMs, header, input, contextValues),
  };
}
