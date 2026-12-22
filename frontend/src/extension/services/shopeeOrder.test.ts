import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import manifest from "../../../extension/public/manifest.json";
import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { draftPushOf } from "../shopee/draftPush";
import { EMPTY_FEES_INCOME, FILLED_INCOME, NOT_SUMMING_INCOME } from "../shopee/incomeFixtures";
import type { GetOrderIncomeComponents } from "../shopee/incomeBreakdown";
import { shopeeOrderReadOf } from "../shopee/orderInfo";
import { readShopeeOrderPage } from "../shopee/pageReader";
import type { ShopeeOrderPageAnswer } from "../shopee/pageReader";
import type { GetOneOrder } from "../shopee/getOneOrder";
import type { GetPackage } from "../shopee/getPackage";
import { NOT_SIGNED_IN, orderReadLimits, shopeeOrderRoutes } from "./shopeeOrder";

// ShopeeOrderService.OrderInfo through `createRouterTransport` over the SAME routes the service worker serves, reading
// through the real `extensionTabs` (platform.ts) over a FAKE `chrome` — the tab it opens, the page it lands on, the
// reader's answer. Made-up values only — this repo is public.

const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";

/** Seller Centre's `get_one_order` for a made-up paid order, as the reader hands it back. */
const PAID_ORDER: GetOneOrder = {
  order_sn: "251204ABCDEFGH",
  total_price: "125000",
  create_time: 1796000000,
  ship_by_date: 1796172800,
  fulfillment_carrier_name: "J&T Express",
  checkout_carrier_name: "Hemat Kargo",
  actual_carrier: "Kurir Lain",
  buyer_user: { user_name: "pembeli.contoh" },
  buyer_address_name: "Budi Contoh",
  buyer_address_phone: "081200000000",
  shipping_address: "Jl. Contoh Raya No. 12, RT.03/RW.05, KOTA JAKARTA SELATAN, KEBAYORAN BARU, DKI JAKARTA, ID, 12140",
  order_items: [
    { amount: 2, order_price: "45000", product: { name: "Kaos Polos Katun" }, item_model: { name: "Hitam, L" } },
    { amount: 1, order_price: "35000", product: { name: "Topi Kanvas" }, item_model: { name: "" } },
  ],
};

type Updated = (id: number, change: { status?: string; url?: string }, tab: { id: number; url?: string; windowId: number; active: boolean }) => void;

interface FakeOptions {
  /** Where the opened tab finishes loading (default: the URL it was opened with); `null`: it never finishes. */
  landsAt?: (url: string) => string | undefined | null;
  /** What the reader answers in the tab. */
  answer?: ShopeeOrderPageAnswer | undefined;
  /** How long Chrome takes to open the tab, ms. */
  openMs?: number;
}

/** A fake `chrome` for the service worker: windows, tabs (with onUpdated) and scripting. */
function fakeChrome(options: FakeOptions = {}) {
  const listeners = new Set<Updated>();
  const openTabs = new Map<number, string>();
  let nextId = 41;
  const answer = "answer" in options ? options.answer : { signedIn: true, found: true, order: {} };

  const chrome = {
    runtime: { id: "swx-test" },
    sidePanel: {},
    windows: { getLastFocused: vi.fn(async () => ({ id: 7 })) },
    tabs: {
      create: vi.fn(async ({ url }: { url: string; active?: boolean; windowId?: number }) => {
        if (options.openMs) await new Promise((r) => setTimeout(r, options.openMs));
        const id = nextId++;
        openTabs.set(id, url);
        const landed = options.landsAt ? options.landsAt(url) : url;

        if (landed !== null) {
          setTimeout(() => {
            // Another tab finishing, and this one still loading: neither ends the wait.
            for (const l of [...listeners]) l(id + 100, { status: "complete" }, { id: id + 100, url: ORDER_URL, windowId: 7, active: true });
            for (const l of [...listeners]) l(id, { status: "loading" }, { id, url: landed, windowId: 7, active: false });
            setTimeout(() => {
              for (const l of [...listeners]) l(id, { status: "complete" }, { id, url: landed, windowId: 7, active: false });
            }, 5);
          }, 5);
        }

        return { id, windowId: 7, active: false, url };
      }),
      remove: vi.fn(async (id: number) => {
        openTabs.delete(id);
      }),
      onUpdated: { addListener: (l: Updated) => listeners.add(l), removeListener: (l: Updated) => listeners.delete(l) },
    },
    scripting: {
      executeScript: vi.fn(async (_injection: { target: { tabId: number }; func: unknown; args?: unknown[] }) => [{ frameId: 0, result: answer }]),
    },
  };

  vi.stubGlobal("chrome", chrome);

  return { chrome, openTabs, listeners };
}

const client = () => createClient(ShopeeOrderService, createRouterTransport(shopeeOrderRoutes()));

async function codeOf(call: Promise<unknown>): Promise<Code | "ok"> {
  try {
    await call;

    return "ok";
  } catch (err) {
    return ConnectError.from(err).code;
  }
}

const savedLimits = { ...orderReadLimits };

beforeEach(() => {
  Object.assign(orderReadLimits, savedLimits);
});

afterEach(() => {
  Object.assign(orderReadLimits, savedLimits);
  vi.unstubAllGlobals();
});

describe("OrderInfo — opens the order in a background tab, reads it, closes the tab", () => {
  it("answers an order URL with its id — the tab opened inactive in the last-focused window, read, then closed", async () => {
    const fake = fakeChrome();

    const res = await client().orderInfo({ url: ORDER_URL });

    expect(res.order?.orderId).toBe("123456789");
    expect(res.order?.orderSn).toBe("");
    expect(fake.chrome.windows.getLastFocused).toHaveBeenCalledWith({ windowTypes: ["normal"] });
    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: ORDER_URL, active: false, windowId: 7 });
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 41 },
      func: readShopeeOrderPage,
      args: [{ orderId: "123456789", waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs }],
    });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.openTabs.size).toBe(0);
    expect(fake.listeners.size).toBe(0);
  });

  it("parses the id with a query string or a further path after the digits", async () => {
    fakeChrome();

    expect((await client().orderInfo({ url: `${ORDER_URL}?type=all` })).order?.orderId).toBe("123456789");
    expect((await client().orderInfo({ url: `${ORDER_URL}/detail` })).order?.orderId).toBe("123456789");
  });

  it("refuses an address that is not a Seller Centre order page with invalid_argument, opening no tab", async () => {
    const fake = fakeChrome();

    expect(await codeOf(client().orderInfo({ url: "https://seller.shopee.co.id/portal/product/123456789" }))).toBe(Code.InvalidArgument);
    expect(await codeOf(client().orderInfo({ url: "https://shopee.co.id/portal/sale/order/123456789" }))).toBe(Code.InvalidArgument);
    expect(await codeOf(client().orderInfo({ url: "" }))).toBe(Code.InvalidArgument);
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
  });

  it("answers failed_precondition — not signed in — when the tab lands on Seller Centre's login, and closes it", async () => {
    const fake = fakeChrome({ landsAt: () => "https://seller.shopee.co.id/account/signin?next=%2Fportal%2Fsale%2Forder%2F123456789" });

    const err = await client()
      .orderInfo({ url: ORDER_URL })
      .then(() => undefined, (e: unknown) => ConnectError.from(e));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage.startsWith(NOT_SIGNED_IN)).toBe(true);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers failed_precondition when the tab lands where the extension may not read its address (another host)", async () => {
    const fake = fakeChrome({ landsAt: () => undefined });

    expect(await codeOf(client().orderInfo({ url: ORDER_URL }))).toBe(Code.FailedPrecondition);
    expect(fake.openTabs.size).toBe(0);
  });

  it("answers failed_precondition with the reader's reason when the page has no Seller Centre session, and closes it", async () => {
    const fake = fakeChrome({ answer: { signedIn: false, reason: "the shop does not read (2 not login)" } });

    const err = await client()
      .orderInfo({ url: ORDER_URL })
      .then(() => undefined, (e: unknown) => ConnectError.from(e));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the shop does not read (2 not login))`);
    expect(fake.openTabs.size).toBe(0);
  });

  it("answers internal when the reader gives nothing back, and closes the tab", async () => {
    const fake = fakeChrome({ answer: undefined });

    expect(await codeOf(client().orderInfo({ url: ORDER_URL }))).toBe(Code.Internal);
    expect(fake.openTabs.size).toBe(0);
  });

  it("answers deadline_exceeded when the page does not finish within the limit — the tab closed, the listener gone", async () => {
    orderReadLimits.timeoutMs = 40;
    const fake = fakeChrome({ landsAt: () => null });

    expect(await codeOf(client().orderInfo({ url: ORDER_URL }))).toBe(Code.DeadlineExceeded);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.openTabs.size).toBe(0);
    expect(fake.listeners.size).toBe(0);
  });

  it("closes the tab when the caller cancels mid-read", async () => {
    const fake = fakeChrome({ landsAt: () => null });
    const abort = new AbortController();

    const call = codeOf(client().orderInfo({ url: ORDER_URL }, { signal: abort.signal }));
    await vi.waitFor(() => expect(fake.openTabs.size).toBe(1));
    abort.abort();

    expect(await call).toBe(Code.Canceled);
    await vi.waitFor(() => expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41));
    expect(fake.openTabs.size).toBe(0);
    expect(fake.listeners.size).toBe(0);
  });

  it("closes the tab once it exists when the caller cancels while Chrome is still opening it", async () => {
    // 300 ms to open: longer than waitFor's 50 ms poll, so the cancel lands while the tab does not exist yet.
    const fake = fakeChrome({ openMs: 300, landsAt: () => null });
    const abort = new AbortController();

    const call = codeOf(client().orderInfo({ url: ORDER_URL }, { signal: abort.signal }));
    await vi.waitFor(() => expect(fake.chrome.tabs.create).toHaveBeenCalled());
    abort.abort();

    expect(await call).toBe(Code.Canceled);
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41), { timeout: 2000 });
    expect(fake.openTabs.size).toBe(0);
  });

  it("opens one tab per call", async () => {
    const fake = fakeChrome();

    await client().orderInfo({ url: ORDER_URL });
    await client().orderInfo({ url: ORDER_URL });

    expect(fake.chrome.tabs.create).toHaveBeenCalledTimes(2);
    expect(fake.chrome.tabs.remove.mock.calls).toEqual([[41], [42]]);
  });

  it("answers the WHOLE order from Seller Centre's get_one_order — money from strings, dates as int64, the courier", async () => {
    fakeChrome({ answer: { signedIn: true, found: true, order: PAID_ORDER } });

    const order = (await client().orderInfo({ url: ORDER_URL })).order;

    expect(order?.orderId).toBe("123456789");
    expect(order?.orderSn).toBe("251204ABCDEFGH");
    expect(order?.buyerUsername).toBe("pembeli.contoh");
    expect(order?.customerName).toBe("Budi Contoh");
    expect(order?.customerPhone).toBe("081200000000");
    expect(order?.address).toMatchObject({
      line: "Jl. Contoh Raya No. 12, RT.03/RW.05",
      kecamatan: "KEBAYORAN BARU",
      kabupaten: "KOTA JAKARTA SELATAN",
      provinsi: "DKI JAKARTA",
      kodePos: "12140",
    });
    // Shopee's address holds no desa: the field stays unset.
    expect(order?.address?.desa).toBeUndefined();
    expect(order?.lines.map((l) => [l.name, l.variation, l.quantity, l.unitPrice])).toEqual([
      ["Kaos Polos Katun", "Hitam, L", 2, 45000],
      ["Topi Kanvas", undefined, 1, 35000],
    ]);
    expect(order?.platformTotal).toBe(125000);
    expect(order?.orderedAt).toBe(1796000000n);
    expect(order?.shipBy).toBe(1796172800n);
    expect(order?.courier).toBe("J&T Express");
  });

  it("answers Shopee's status words (status_info_v2.status, trimmed) — and leaves status unset when Shopee gave none", async () => {
    fakeChrome({ answer: { signedIn: true, found: true, order: { ...PAID_ORDER, status_info_v2: { status: " Sudah Kirim " } } } });

    expect((await client().orderInfo({ url: ORDER_URL })).order?.status).toBe("Sudah Kirim");

    fakeChrome({ answer: { signedIn: true, found: true, order: { ...PAID_ORDER, status_info_v2: { status: "" } } } });

    expect((await client().orderInfo({ url: ORDER_URL })).order?.status).toBeUndefined();
  });

  it("leaves what Shopee masked UNSET in the answer — no asterisk crosses — and an unpaid order's 0 ship-by too", async () => {
    fakeChrome({
      answer: {
        signedIn: true,
        found: true,
        order: {
          ...PAID_ORDER,
          ship_by_date: 0,
          fulfillment_carrier_name: "",
          buyer_address_name: "B*********o",
          buyer_address_phone: "******00",
          shipping_address: "*****ng Contoh Raya No. 12, KOTA JAKARTA SELATAN, KEBAYORAN BARU, DKI JAKARTA, ID, 12140",
        },
      },
    });

    const order = (await client().orderInfo({ url: ORDER_URL })).order;

    expect(order?.customerName).toBeUndefined();
    expect(order?.customerPhone).toBeUndefined();
    expect(order?.address?.line).toBeUndefined();
    expect(order?.address?.kecamatan).toBe("KEBAYORAN BARU");
    expect(order?.address?.kodePos).toBe("12140");
    expect(order?.shipBy).toBeUndefined();
    expect(order?.courier).toBe("Hemat Kargo");
    expect(JSON.stringify(order, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).not.toContain("*");
  });

  it("answers not_found with Seller Centre's message when get_one_order refuses the order, and closes the tab", async () => {
    const fake = fakeChrome({ answer: { signedIn: true, found: false, code: 1000404, message: "order not found" } });

    const err = await client()
      .orderInfo({ url: ORDER_URL })
      .then(() => undefined, (e: unknown) => ConnectError.from(e));

    expect(err?.code).toBe(Code.NotFound);
    expect(err?.rawMessage).toBe("Seller Centre does not give order 123456789 (1000404 order not found)");
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.openTabs.size).toBe(0);
  });
});

describe("OrderInfo — the parcel's tracking, from Seller Centre's get_package", () => {
  /** A shipped package as the reader hands it back — the courier's resi AND Shopee's own number, the history NOT sorted. */
  const SHIPPED: GetPackage = {
    third_party_tn: "SWX00000000001T",
    consignment_no: "SWXC0000000000001",
    tracking_info: [
      { ctime: 1796200000, description: "Paket telah diserahkan ke kurir." },
      { ctime: 1796300000, description: "Paket sedang diantar ke alamat penerima." },
      { ctime: 1796250000, description: "Paket tiba di gudang sortir Kota Contoh." },
    ],
  };

  const trackingOf = async () =>
    ((await client().orderInfo({ url: ORDER_URL })).order?.tracking ?? []).map((t) => ({ number: t.number, latest: t.latest, latestAt: t.latestAt }));

  it("answers each package's resi — third_party_tn before consignment_no — and its newest line by ctime, the time as int64", async () => {
    fakeChrome({ answer: { signedIn: true, found: true, order: PAID_ORDER, packages: [SHIPPED] } });

    expect(await trackingOf()).toEqual([{ number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: 1796300000n }]);
  });

  it("answers two packages as two entries, in Shopee's order — a blank resi falling back to consignment_no, a package with neither left out", async () => {
    fakeChrome({
      answer: {
        signedIn: true,
        found: true,
        order: PAID_ORDER,
        packages: [
          { third_party_tn: "", consignment_no: "", tracking_info: [] },
          { ...SHIPPED, third_party_tn: "" },
          { third_party_tn: "SWX00000000002T", tracking_info: [] },
        ],
      },
    });

    expect(await trackingOf()).toEqual([
      { number: "SWXC0000000000001", latest: "Paket sedang diantar ke alamat penerima.", latestAt: 1796300000n },
      { number: "SWX00000000002T", latest: undefined, latestAt: undefined },
    ]);
  });

  it("answers the order with NO tracking when the reader brought no packages (get_package failed) — never a failed call", async () => {
    fakeChrome({ answer: { signedIn: true, found: true, order: PAID_ORDER } });

    const order = (await client().orderInfo({ url: ORDER_URL })).order;

    expect(order?.orderSn).toBe("251204ABCDEFGH");
    expect(order?.tracking).toEqual([]);
  });

  it("runs the REAL reader in the tab: a get_package refusing, erroring or throwing still answers the order — with no tracking", async () => {
    const failures = [
      { status: 200, body: JSON.stringify({ code: 120000001, message: "package not ready", data: null }) },
      { status: 500, body: "<html>Internal Server Error</html>" },
      { throws: true },
    ];

    for (const failure of failures) {
      const fake = fakeChrome();
      // The reader itself runs, over the page stubbed below (its document, location and fetch).
      fake.chrome.scripting.executeScript.mockImplementation(async (injection) => [
        { frameId: 0, result: await (injection.func as (...args: unknown[]) => Promise<ShopeeOrderPageAnswer>)(...(injection.args ?? [])) },
      ]);
      vi.stubGlobal("document", { cookie: "SPC_CDS=abc-123" });
      vi.stubGlobal("location", { href: ORDER_URL, host: "seller.shopee.co.id", pathname: "/portal/sale/order/123456789" });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          const path = url.split("?")[0];
          const answer =
            path === "/api/v3/order/get_package"
              ? failure
              : {
                  status: 200,
                  body: JSON.stringify({
                    code: 0,
                    // Shopee's numeric status beside its words, as on a shipped order — only the words cross.
                    data: path === "/api/v3/order/get_one_order" ? { ...PAID_ORDER, status: 4, status_info_v2: { status: "Sudah Kirim" } } : {},
                  }),
                };

          if ("throws" in answer) {
            throw new TypeError("Failed to fetch");
          }

          return { status: answer.status, text: async () => answer.body };
        }),
      );

      const order = (await client().orderInfo({ url: ORDER_URL })).order;

      expect(order?.orderSn).toBe("251204ABCDEFGH");
      expect(order?.courier).toBe("J&T Express");
      expect(order?.status).toBe("Sudah Kirim");
      expect(order?.tracking).toEqual([]);
      expect(fake.openTabs.size).toBe(0);
    }
  });
});

describe("OrderInfo — the income breakdown, from Seller Centre's get_order_income_components", () => {
  const TARGET = { teamId: 12n, shopId: 21n, warehouseId: 11n, shipmentChannelId: 0n, marketplace: Marketplace.SHOPEE } as const;

  /** OrderInfo's answer for the reader's `income`, then the draft push the side panel builds from it. */
  const pushFor = async (income: GetOrderIncomeComponents | undefined) => {
    fakeChrome({ answer: { signedIn: true, found: true, order: PAID_ORDER, income } });

    const order = (await client().orderInfo({ url: ORDER_URL })).order;

    if (order === undefined) {
      throw new Error("OrderInfo answered no order");
    }

    return { order, push: draftPushOf(shopeeOrderReadOf(order), TARGET) };
  };

  // The owner's three cases (an-order-carries-its-marketplace-deductions, owner A 2026-12-22), end to end: the reader's
  // raw answer → OrderInfo → the panel's read → the draft push.
  it("a filled order whose lines add up → the push SENDS its breakdown", async () => {
    const { order, push } = await pushFor(FILLED_INCOME);

    expect(order.income?.subTotal).toBe(100_000);
    expect(push.incomeBreakdown).toEqual({
      subTotal: 100_000,
      deductions: [
        { name: "Voucher & Subsidi", code: "REBATE_AND_VOUCHER", amount: -2_000 },
        { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
        { name: "Biaya Gratis Ongkir XTRA", code: "FSS_FEES", amount: -4_000 },
        { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -1_500 },
        { name: "Pajak", code: "TAX_SUBTOTAL", amount: -500 },
      ],
      total: 84_000,
    });
    // What the buyer paid stays get_one_order's — the breakdown never replaces it.
    expect(push.platformTotal).toBe(125_000);
  });

  it("fees Shopee has not filled yet (Biaya Platform 0) → the push sends NONE, as before", async () => {
    const { order, push } = await pushFor(EMPTY_FEES_INCOME);

    expect(order.income).toBeUndefined();
    expect("incomeBreakdown" in push).toBe(false);
  });

  it("lines that do not add up to the total → the push sends NONE, as before", async () => {
    const { order, push } = await pushFor(NOT_SUMMING_INCOME);

    expect(order.income).toBeUndefined();
    expect("incomeBreakdown" in push).toBe(false);
  });

  it("answers the order — with no income — when the reader brought none (the call failed): never a failed call", async () => {
    const { order, push } = await pushFor(undefined);

    expect(order.orderSn).toBe("251204ABCDEFGH");
    expect(order.income).toBeUndefined();
    expect("incomeBreakdown" in push).toBe(false);
  });

  /** Runs the REAL reader in the tab over a stubbed page; `income` answers the income call. Returns the fetch spy. */
  const realReader = (income: { status: number; body: string } | { throws: true }) => {
    const fake = fakeChrome();
    fake.chrome.scripting.executeScript.mockImplementation(async (injection) => [
      { frameId: 0, result: await (injection.func as (...args: unknown[]) => Promise<ShopeeOrderPageAnswer>)(...(injection.args ?? [])) },
    ]);
    vi.stubGlobal("document", { cookie: "SPC_CDS=abc-123" });
    vi.stubGlobal("location", { href: ORDER_URL, host: "seller.shopee.co.id", pathname: "/portal/sale/order/123456789" });

    const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
      const path = url.split("?")[0];
      const answer =
        path === "/api/v4/accounting/pc/seller_income/income_detail/get_order_income_components"
          ? income
          : {
              status: 200,
              body: JSON.stringify({
                code: 0,
                data:
                  path === "/api/v3/order/get_one_order"
                    ? PAID_ORDER
                    : path === "/api/v3/order/get_package"
                      ? { order_info: { package_list: [{ third_party_tn: "SWX00000000001T", tracking_info: [] }] } }
                      : {},
              }),
            };

      if ("throws" in answer) {
        throw new TypeError("Failed to fetch");
      }

      return { status: answer.status, text: async () => answer.body };
    });

    vi.stubGlobal("fetch", fetch);

    return { fake, fetch };
  };

  /** FILLED_INCOME as Seller Centre itself answers it — inside `data`, each top line with its `sub_breakdown`. */
  const shopeeAnswer = JSON.stringify({
    code: 0,
    message: "success",
    data: {
      order_info: { order_id: 123456789, status: 2 },
      seller_income_breakdown: {
        breakdown: (FILLED_INCOME.breakdown ?? []).map((line) => ({
          field_id: 1,
          ...line,
          sub_breakdown:
            line.field_name === "PLATFORM_FEES"
              ? [
                  { field_id: 151, field_name: "COMMISSION_FEE", display_name: "Biaya Administrasi", amount: -600_000_000 },
                  { field_id: 176, field_name: "SELLER_ORDER_PROCESSING_FEE", display_name: "Biaya Proses Pesanan", amount: -200_000_000 },
                ]
              : undefined,
        })),
      },
      error_codes: [0],
    },
  });

  it("runs the REAL reader: POSTs the order's id as a JSON NUMBER with component 2, and reads the top lines only", async () => {
    const { fake, fetch } = realReader({ status: 200, body: shopeeAnswer });

    const order = (await client().orderInfo({ url: ORDER_URL })).order;
    const call = fetch.mock.calls.find(([url]) => url.startsWith("/api/v4/accounting/pc/seller_income/income_detail/get_order_income_components?"));

    expect(call?.[0]).toContain("SPC_CDS=abc-123");
    expect(call?.[1]).toMatchObject({ method: "POST", credentials: "include", body: '{"order_id":123456789,"components":[2]}' });
    expect(order?.income?.total).toBe(84_000);
    expect(order?.income?.deductions.map((line) => line.code)).toEqual(["REBATE_AND_VOUCHER", "PLATFORM_FEES", "FSS_FEES", "SERVICE_FEES", "TAX_SUBTOTAL"]);
    // The tracking is still read beside it.
    expect(order?.tracking.map((parcel) => parcel.number)).toEqual(["SWX00000000001T"]);
    expect(fake.openTabs.size).toBe(0);
  });

  it("runs the REAL reader: an income call refusing, erroring or throwing still answers the order — with no income", async () => {
    const failures = [
      { status: 200, body: JSON.stringify({ code: 10_001, message: "no permission", data: null }) },
      { status: 200, body: JSON.stringify({ code: 0, data: { seller_income_breakdown: null, error_codes: [10_001] } }) },
      { status: 500, body: "<html>Internal Server Error</html>" },
      { throws: true as const },
    ];

    for (const failure of failures) {
      const { fake } = realReader(failure);

      const order = (await client().orderInfo({ url: ORDER_URL })).order;

      expect(order?.orderSn).toBe("251204ABCDEFGH");
      expect(order?.tracking.map((parcel) => parcel.number)).toEqual(["SWX00000000001T"]);
      expect(order?.income).toBeUndefined();
      expect(fake.openTabs.size).toBe(0);
    }
  });
});

describe("the manifest", () => {
  it("asks for `scripting` — the service worker runs the reader in the tab it opened", () => {
    expect(manifest.permissions).toContain("scripting");
    expect(manifest.host_permissions).toContain("https://seller.shopee.co.id/*");
  });
});
