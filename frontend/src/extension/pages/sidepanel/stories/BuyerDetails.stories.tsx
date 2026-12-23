import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { fillIn } from "../../../../components/inputs/fillInStory";
import { regionMatchFor } from "../../../../../.storybook/fixtures";
import { orderDraftClient } from "../../../../api/clients";
import type { OrderDraftDetailRequest, OrderDraftUpdateRequest } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { fakeLocalStore } from "../../../localStoreFake";
import type { FakeLocalStore } from "../../../localStoreFake";
import { extensionSessionStore } from "../../../platform";
import type { DraftPush } from "../../../shopee/draftPush";
import type { ShopeeOrderRead } from "../../../shopee/types";
import { tiktokShippedOrder } from "../../../tiktok/sampleOrders";
import { extensionSession, inPanelFrame, sampleOrder, withAuth } from "../../storyKit";
import { buyerKey } from "../buyerEntry";
import { SidePanel, SidePanelForTab } from "../index";
import { AT, holding, system } from "./systemMarks";
import { id, orderUrl, serviceWorker, withServiceWorker } from "./tiktokKit";

// THE ORDER CARD FILLS IN THE BUYER BY HAND (the-panel-fills-in-the-buyer-by-hand, docs/technical/frontend/
// san_warehouse_extension_decision.md, owner 2026-12-11) — on the send area (no mark, or a Draf mark; Shopee and TikTok
// Shop alike; never under an order's mark): *Isi data pembeli* → a dialog with the web app's CustomerInfoForm (name,
// phone, the AddressPicker) and the buyer's username.
//   no mark            Simpan keeps what CHANGED per order number in chrome.storage.session (a fake here, spied under
//                      platform.ts `extensionSessionStore`); Kirim pushes it in place of the read, then writes it as a
//                      person's edit (OrderDraftUpdate) — touched, so a later push leaves it
//   one's own Draf     the dialog starts from the draft (OrderDraftDetail) and Simpan writes it at once
//   a colleague's Draf a draft is personal: treated as no mark
// "Our system" is the Marks stories' fake (./systemMarks.ts) for the marks; the drafts themselves a story-side fake of
// order_draft_push.go / order_draft_update.go / order_draft_detail.go below — the push writes UNTOUCHED fields only, the
// update writes what it is sent and marks it touched, both narrow to the author (the stories' signed-in person, 61).
// The address picker answers from Storybook's region fixtures (Kota Bandung › Sukajadi › Sukawarna 40162, › Cicendo ›
// Pajajaran 40173). MADE-UP orders, buyers and numbers only. 400px, English and Indonesian.

/** The stories' signed-in person (stubTransport's checkAccess). */
const ME = 61n;

/** An UNPAID Shopee order: Shopee masks the recipient, the phone and the street (the panel reads them as unset); the
 *  region levels and the kode pos plain, no desa (Shopee's address has none). */
const UNPAID: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261211SWXB0001",
  buyerUsername: "pembeli.bandung",
  customerName: undefined,
  customerPhone: undefined,
  address: { kecamatan: "Sukajadi", kabupaten: "Kota Bandung", provinsi: "Jawa Barat", kodePos: "40162" },
};

/** A paid Shopee order in Bandung — what one's own draft of it was pushed from. */
const PAID: ShopeeOrderRead = {
  ...sampleOrder,
  orderSn: "261211SWXB0002",
  address: { line: "Jl. Contoh Raya No. 12", kecamatan: "Sukajadi", kabupaten: "Kota Bandung", provinsi: "Jawa Barat", kodePos: "40162" },
};

type Addr = { provinsiName: string; kabupatenName: string; kecamatanName: string; desaName: string; kodePos: string; addressLine: string };

/** One draft the fake server holds. */
interface Row {
  id: bigint;
  teamId: bigint;
  ref: string;
  author: bigint;
  customerName: string;
  customerPhone: string;
  buyerUsername: string;
  address: Addr;
  touched: Set<string>;
}

const NO_ADDR: Addr = { provinsiName: "", kabupatenName: "", kecamatanName: "", desaName: "", kodePos: "", addressLine: "" };

const addrOf = (a: Partial<Addr> | undefined): Addr => ({
  provinsiName: a?.provinsiName ?? "",
  kabupatenName: a?.kabupatenName ?? "",
  kecamatanName: a?.kecamatanName ?? "",
  desaName: a?.desaName ?? "",
  kodePos: a?.kodePos ?? "",
  addressLine: a?.addressLine ?? "",
});

/** The fake drafts server: its rows, every update and detail asked, and whether the update fails. */
const server = {
  rows: [] as Row[],
  pushes: [] as DraftPush[],
  updates: [] as Partial<OrderDraftUpdateRequest>[],
  detailAsks: [] as bigint[],
  updateFailing: false,
};

/** OrderDraftDetail's draft — names as stored, its region match as region_service answers (the order form's pre-fill). */
function detailOf(row: Row) {
  const match = regionMatchFor(row.address);

  return {
    id: row.id,
    teamId: row.teamId,
    authorUserId: row.author,
    source: "san-warehouse-extension",
    externalId: row.ref,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    buyerUsername: row.buyerUsername,
    address: { ...row.address },
    ...(match ? { regionMatch: match } : {}),
    touchedFields: [...row.touched],
  };
}

/** A `beforeEach`: our system's marks over `orders` + the drafts in `rows`, the fake drafts server, and the session
 *  store holding `kept`. */
function serving(orders: Parameters<typeof holding>[0], rows: Omit<Row, "touched">[], kept: Record<string, string> = {}) {
  return () => {
    const restoreReads = holding(
      orders,
      rows.map((r) => ({ ref: r.ref, id: r.id, at: AT, shopId: 21n, teamId: r.teamId, authorUserId: r.author })),
    )();
    server.rows = rows.map((r) => ({ ...r, address: { ...r.address }, touched: new Set<string>() }));
    server.pushes = [];
    server.updates = [];
    server.detailAsks = [];
    server.updateFailing = false;
    session = fakeLocalStore(kept);

    const store = session;
    const get = spyOn(extensionSessionStore, "get").mockImplementation((key) => store.get(key));
    const set = spyOn(extensionSessionStore, "set").mockImplementation((key, value) => store.set(key, value));
    const remove = spyOn(extensionSessionStore, "remove").mockImplementation((key) => store.remove(key));

    // OrderDraftPush: create-or-update on team + number; a re-push writes only what no person touched, and the author
    // follows the push.
    const push = spyOn(orderDraftClient, "orderDraftPush").mockImplementation((async (req: DraftPush) => {
      server.pushes.push(req);
      const teamId = req.teamId ?? 0n;
      const ref = req.externalId ?? "";
      const sent = { customerName: req.customerName ?? "", customerPhone: req.customerPhone ?? "", buyerUsername: req.buyerUsername ?? "" };
      const row = server.rows.find((r) => r.teamId === teamId && r.ref === ref);

      if (row === undefined) {
        server.rows.push({ id: 901n, teamId, ref, author: ME, ...sent, address: addrOf(req.address), touched: new Set() });
        system.drafts = [...system.drafts, { ref, id: 901n, at: AT, shopId: req.shopId ?? 0n, teamId, authorUserId: ME }];

        return { created: true, draft: { id: 901n } };
      }

      for (const field of ["customerName", "customerPhone", "buyerUsername"] as const) {
        if (!row.touched.has(field)) row[field] = sent[field];
      }
      if (!row.touched.has("address") && req.address !== undefined) row.address = addrOf(req.address);
      row.author = ME;
      system.drafts = system.drafts.map((d) => (d.id === row.id ? { ...d, authorUserId: ME } : d));

      return { created: false, draft: { id: row.id } };
    }) as never);

    // OrderDraftUpdate: the author's own draft; each field SENT is written and marked touched.
    const update = spyOn(orderDraftClient, "orderDraftUpdate").mockImplementation((async (req: Partial<OrderDraftUpdateRequest>) => {
      server.updates.push(req);
      if (server.updateFailing) throw new ConnectError("the draft service did not answer", Code.Unavailable);

      const row = server.rows.find((r) => r.id === req.draftId && r.teamId === req.teamId && r.author === ME);
      if (row === undefined) throw new ConnectError("draft not found", Code.NotFound);

      if (req.customerName !== undefined) {
        row.customerName = req.customerName;
        row.touched.add("customerName");
      }
      if (req.customerPhone !== undefined) {
        row.customerPhone = req.customerPhone;
        row.touched.add("customerPhone");
      }
      if (req.buyerUsername !== undefined) {
        row.buyerUsername = req.buyerUsername;
        row.touched.add("buyerUsername");
      }
      if (req.address !== undefined) {
        row.address = addrOf(req.address);
        row.touched.add("address");
      }

      return { draft: detailOf(row) };
    }) as never);

    // OrderDraftDetail: the author's own draft, else NotFound.
    const detail = spyOn(orderDraftClient, "orderDraftDetail").mockImplementation((async (req: OrderDraftDetailRequest) => {
      server.detailAsks.push(req.draftId);
      const row = server.rows.find((r) => r.id === req.draftId && r.teamId === req.teamId && r.author === ME);
      if (row === undefined) throw new ConnectError("draft not found", Code.NotFound);

      return { draft: detailOf(row) };
    }) as never);

    return () => {
      get.mockRestore();
      set.mockRestore();
      remove.mockRestore();
      push.mockRestore();
      update.mockRestore();
      detail.mockRestore();
      restoreReads();
    };
  };
}

/** The story's chrome.storage.session — set fresh before each story. */
let session: FakeLocalStore = fakeLocalStore();

const meta = {
  title: "Extension/Side Panel/Buyer Details",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { page: { kind: "order", read: UNPAID } },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker([tiktokShippedOrder(id(5))]);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;
type Lng = "en" | "id";
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

/** Send To ready: the mark read, the shop and the warehouse on their obvious answers, the button enabled. */
async function sendReady(canvasElement: HTMLElement, shop: string): Promise<Canvas> {
  const canvas = within(canvasElement);

  await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue(shop), { timeout: 5000 });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"), {
    timeout: 5000,
  });
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });

  return canvas;
}

/** The buyer field in `mode`, set or not, its button saying so in `lng`. */
async function buyerField(canvas: Canvas, lng: Lng, mode: "kept" | "draft", set: boolean) {
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-send-buyer")).toHaveAttribute("data-set", set ? "yes" : "no"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send-buyer")).toHaveAttribute("data-mode", mode);
  await expect(canvas.getByTestId("swx-send-buyer").closest("[class*='field__root']")).toHaveTextContent(t("swx:panel.buyer.title"));
  await expect(canvas.getByTestId("swx-send-buyer-open")).toHaveTextContent(t(set ? "swx:panel.buyer.edit" : "swx:panel.buyer.fill"));
}

/** Opens the dialog; returns it once its form shows. */
async function openDialog(canvas: Canvas, lng: Lng) {
  await userEvent.click(canvas.getByTestId("swx-send-buyer-open"));
  const dialog = await screen.findByTestId("swx-buyer-dialog", undefined, { timeout: 5000 });
  await waitFor(() => expect(within(dialog).getByTestId("swx-buyer-customer-name")).toBeVisible(), { timeout: 5000 });
  await expect(dialog).toHaveTextContent(tr(lng)("swx:panel.buyer.title"));
  // Every part optional here — the name too (the order form's own form marks it required).
  await expect(within(dialog).getByTestId("swx-buyer-customer-name")).not.toBeRequired();
  // The body scrolls inside the dialog; its footer stays in view at the panel's height.
  const save = within(dialog).getByTestId("swx-buyer-save").getBoundingClientRect();
  await expect(save.bottom).toBeLessThanOrEqual(dialog.getBoundingClientRect().bottom + 1);
  await expect(save.bottom).toBeLessThanOrEqual(window.innerHeight);

  return dialog;
}

const combo = (root: HTMLElement, testId: string) => within(within(root).getByTestId(testId)).getByRole("combobox");

/** Types `value` into an input of the dialog, replacing what it held. */
async function retype(input: HTMLElement, value: string) {
  await fillIn(input, value);
}

/** Simpan, then the dialog gone. */
async function save(dialog: HTMLElement, lng: Lng) {
  const button = within(dialog).getByTestId("swx-buyer-save");
  await expect(button).toHaveTextContent(tr(lng)("swx:panel.buyer.save"));
  await waitFor(() => expect(button).toBeEnabled(), { timeout: 5000 });
  await userEvent.click(button);
  await waitFor(() => expect(screen.queryByTestId("swx-buyer-dialog")).toBeNull(), { timeout: 5000 });
}

/** What the session store holds for an order, parsed. */
const keptFor = (key: string) => {
  const raw = session.values.get(key);

  return raw === undefined ? undefined : (JSON.parse(raw) as Record<string, unknown>);
};

// ── Shopee, no mark: kept, then Kirim sends it and writes it as a person's ──────────────────────────────────────────

const UNPAID_KEY = buyerKey("shopee", UNPAID.orderSn);

/** Fills the unpaid order's buyer: the dialog opens on the read (username) and the place its names match (the kode pos
 *  picks Sukawarna), the hidden name, phone and street typed. */
async function fillUnpaid(canvasElement: HTMLElement, lng: Lng) {
  const t = tr(lng);
  const canvas = await sendReady(canvasElement, "Melati Official");

  await buyerField(canvas, lng, "kept", false);
  const dialog = await openDialog(canvas, lng);

  await expect(within(dialog).getByTestId("swx-buyer-intro")).toHaveTextContent(UNPAID.orderSn);
  await expect(within(dialog).getByTestId("swx-buyer-hint")).toHaveTextContent(
    t("swx:panel.buyer.readAddress", { address: "Sukajadi, Kota Bandung, Jawa Barat, 40162" }),
  );
  // As the finalize page would open it: the region match — the kode pos names Sukawarna, the one desa of Sukajadi on it.
  await waitFor(() => expect(combo(dialog, "address-desa")).toHaveValue("Sukawarna"), { timeout: 5000 });
  await expect(combo(dialog, "address-kecamatan")).toHaveValue("Sukajadi");
  await expect(combo(dialog, "address-kabupaten")).toHaveValue("Kota Bandung");
  await expect(combo(dialog, "address-provinsi")).toHaveValue("Jawa Barat");
  await expect(within(dialog).getByTestId("swx-buyer-customer-name")).toHaveValue("");
  await expect(within(dialog).getByTestId("swx-buyer-customer-phone")).toHaveValue("");
  await expect(within(dialog).getByTestId("swx-buyer-username")).toHaveValue("pembeli.bandung");
  // Nothing changed yet: Simpan waits.
  await expect(within(dialog).getByTestId("swx-buyer-save")).toBeDisabled();

  await retype(within(dialog).getByTestId("swx-buyer-customer-name"), "Rina Contoh");
  await retype(within(dialog).getByTestId("swx-buyer-customer-phone"), "0812 3456 7890");
  await retype(within(dialog).getByTestId("address-line"), "Jl. Melati No. 8");
  await save(dialog, lng);

  // The block says what is set; the button turns Ubah; only what CHANGED is kept — not the username, left as read.
  await buyerField(canvas, lng, "kept", true);
  await expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Rina Contoh");
  await expect(canvas.getByTestId("swx-send-buyer-phone")).toHaveTextContent("0812 3456 7890");
  await expect(canvas.getByTestId("swx-send-buyer-username")).toHaveTextContent("pembeli.bandung");
  await expect(canvas.getByTestId("swx-send-buyer-address")).toHaveTextContent("Jl. Melati No. 8, Sukawarna, Sukajadi, Kota Bandung, Jawa Barat, 40162");
  await expect(canvas.getByTestId("swx-send-buyer-kept")).toHaveTextContent(t("swx:panel.buyer.kept"));
  await expect(Object.keys(keptFor(UNPAID_KEY) ?? {}).sort()).toEqual(["address", "name", "phone"]);
  await expect(server.pushes).toHaveLength(0);

  return canvas;
}

/** Kirim: the push carries the typed buyer in place of the read; then ONE update writes only the typed fields. */
async function kirimWritesTyped(canvas: Canvas, lng: Lng) {
  const t = tr(lng);

  await userEvent.click(canvas.getByTestId("swx-send"));
  await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toHaveTextContent(t("swx:panel.send.created")), { timeout: 5000 });

  await expect(server.pushes).toHaveLength(1);
  const push = server.pushes[0]!;
  await expect(push.customerName).toBe("Rina Contoh");
  await expect(push.customerPhone).toBe("0812 3456 7890");
  await expect(push.buyerUsername).toBe("pembeli.bandung");
  // The picker's own names — what the order form's region match takes exactly.
  await expect(push.address).toEqual({
    addressLine: "Jl. Melati No. 8",
    desaName: "Sukawarna",
    kecamatanName: "Sukajadi",
    kabupatenName: "Kota Bandung",
    provinsiName: "Jawa Barat",
    kodePos: "40162",
  });

  await waitFor(() => expect(server.updates).toHaveLength(1), { timeout: 5000 });
  const update = server.updates[0]!;
  await expect(update.teamId).toBe(12n);
  await expect(update.draftId).toBe(901n);
  await expect(update.customerName).toBe("Rina Contoh");
  await expect(update.customerPhone).toBe("0812 3456 7890");
  await expect(update.address?.desaName).toBe("Sukawarna");
  await expect(update.buyerUsername).toBeUndefined();
  // A person's now (touched); the panel's copy goes — the draft holds it.
  await expect([...server.rows[0]!.touched].sort()).toEqual(["address", "customerName", "customerPhone"]);
  await waitFor(() => expect(session.values.has(UNPAID_KEY)).toBe(false), { timeout: 5000 });
}

export const ShopeeFillThenKirim: Story = {
  name: "Shopee, no mark — filled in, kept, then Send as Draft writes it as a person's",
  beforeEach: serving([], []),
  play: async ({ canvasElement }) => {
    const canvas = await fillUnpaid(canvasElement, "en");
    await kirimWritesTyped(canvas, "en");
  },
};

export const ShopeeFillThenKirimId: Story = {
  name: "Shopee, tanpa tanda — Isi data pembeli, lalu Kirim sebagai Draf (id)",
  beforeEach: serving([], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await fillUnpaid(canvasElement, "id");
    await expect(canvas.getByTestId("swx-send-buyer-open")).toHaveTextContent("Ubah data pembeli");
    await kirimWritesTyped(canvas, "id");
    // The marks read again: one's own Draf now — the block from the draft itself.
    await waitFor(() => expect(canvas.getByTestId("swx-send-buyer")).toHaveAttribute("data-mode", "draft"), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Rina Contoh"), { timeout: 5000 });
    await expect(canvas.queryByTestId("swx-send-buyer-kept")).toBeNull();
  },
};

export const KeptSurvivesReopen: Story = {
  name: "Kept — the panel opened again shows what was typed; Batal writes nothing (id)",
  beforeEach: serving([], [], {
    [UNPAID_KEY]: JSON.stringify({ name: "Rina Contoh", phone: "0812 3456 7890" }),
  }),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendReady(canvasElement, "Melati Official");

    await buyerField(canvas, "id", "kept", true);
    await expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Rina Contoh");
    await expect(canvas.getByTestId("swx-send-buyer-address")).toHaveTextContent("Sukajadi, Kota Bandung, Jawa Barat, 40162");

    const dialog = await openDialog(canvas, "id");
    await expect(within(dialog).getByTestId("swx-buyer-customer-name")).toHaveValue("Rina Contoh");
    await expect(within(dialog).getByTestId("swx-buyer-customer-phone")).toHaveValue("0812 3456 7890");
    await retype(within(dialog).getByTestId("swx-buyer-customer-name"), "Rina Lain");
    await userEvent.click(within(dialog).getByRole("button", { name: tr("id")("common.cancel") }));
    await waitFor(() => expect(screen.queryByTestId("swx-buyer-dialog")).toBeNull(), { timeout: 5000 });

    await expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Rina Contoh");
    await expect(session.writes).toEqual([]);
  },
};

// ── TikTok, no mark: the hidden-buyer line goes once the name, the phone and the street are set ──────────────────────

const TIKTOK_KEY = buyerKey("tiktok", id(5));

async function fillTiktok(canvasElement: HTMLElement, lng: Lng) {
  const t = tr(lng);
  const canvas = await sendReady(canvasElement, "Melati TikTok");

  await expect(canvas.getByTestId("swx-send-buyer-hidden")).toHaveTextContent(t("swx:panel.tiktok.send.buyerHidden"));
  await buyerField(canvas, lng, "kept", false);
  const dialog = await openDialog(canvas, lng);

  // TikTok masks the buyer on every order: it starts empty; its two plain levels are said above the picker.
  await expect(within(dialog).getByTestId("swx-buyer-hint")).toHaveTextContent(t("swx:panel.buyer.readAddress", { address: "Kab. Contoh, Jawa Timur" }));
  await expect(within(dialog).getByTestId("swx-buyer-customer-name")).toHaveValue("");
  await expect(within(dialog).getByTestId("swx-buyer-username")).toHaveValue("");
  await expect(combo(dialog, "address-provinsi")).toHaveValue("");

  await retype(within(dialog).getByTestId("swx-buyer-customer-name"), "Siti Contoh");
  await retype(within(dialog).getByTestId("swx-buyer-customer-phone"), "0813 0000 0002");
  await retype(within(dialog).getByTestId("swx-buyer-username"), "siti.tt");
  // The fast path, inside the dialog: the kode pos → Pajajaran, filling all four levels.
  await userEvent.type(combo(dialog, "address-kodepos"), "40173", { delay: 20 });
  await userEvent.click(await screen.findByTestId("address-kodepos-option-3273021002", undefined, { timeout: 5000 }));
  await waitFor(() => expect(combo(dialog, "address-desa")).toHaveValue("Pajajaran"), { timeout: 5000 });
  // Name and phone alone: the line stays until the street is set too — checked after Simpan below.
  await retype(within(dialog).getByTestId("address-line"), "Jl. Kenanga No. 5");
  await save(dialog, lng);

  await buyerField(canvas, lng, "kept", true);
  await expect(canvas.queryByTestId("swx-send-buyer-hidden")).toBeNull();
  await expect(canvas.getByTestId("swx-send-buyer-address")).toHaveTextContent("Jl. Kenanga No. 5, Pajajaran, Cicendo, Kota Bandung, Jawa Barat, 40173");
  await expect(Object.keys(keptFor(TIKTOK_KEY) ?? {}).sort()).toEqual(["address", "name", "phone", "username"]);

  return canvas;
}

/** Kirim on TikTok: the push carries the typed buyer (TikTok's masked read replaced), then the update writes it. */
async function tiktokKirim(canvas: Canvas, lng: Lng) {
  await userEvent.click(canvas.getByTestId("swx-send"));
  await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toHaveTextContent(tr(lng)("swx:panel.send.created")), {
    timeout: 5000,
  });
  await expect(server.pushes[0]?.externalId).toBe(id(5));
  await expect(server.pushes[0]?.customerName).toBe("Siti Contoh");
  await expect(server.pushes[0]?.buyerUsername).toBe("siti.tt");
  await expect(server.pushes[0]?.address?.desaName).toBe("Pajajaran");
  await waitFor(() => expect(server.updates).toHaveLength(1), { timeout: 5000 });
  await expect(server.updates[0]?.buyerUsername).toBe("siti.tt");
  await waitFor(() => expect(session.values.has(TIKTOK_KEY)).toBe(false), { timeout: 5000 });
}

const tiktokStory = { render: () => <SidePanelForTab url={orderUrl(5)} />, beforeEach: serving([], []) };

export const TiktokNothingTypedId: Story = {
  ...tiktokStory,
  name: "TikTok, belum diisi — baris 'TikTok menyembunyikan…' dan Isi data pembeli (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendReady(canvasElement, "Melati TikTok");

    await expect(canvas.getByTestId("swx-send-buyer-hidden")).toHaveTextContent("TikTok menyembunyikan");
    await buyerField(canvas, "id", "kept", false);
    await expect(canvas.getByTestId("swx-send-buyer-open")).toHaveTextContent("Isi data pembeli");
    await expect(canvas.queryByTestId("swx-send-buyer-summary")).toBeNull();
    // Nothing read for it: no draft, nothing kept.
    await expect(server.detailAsks).toEqual([]);
    await expect(session.writes).toEqual([]);
  },
};

export const TiktokFillHidesTheLine: Story = {
  ...tiktokStory,
  name: "TikTok, no mark — filled in, the hidden-buyer line goes; Send as Draft writes it",
  play: async ({ canvasElement }) => {
    const canvas = await fillTiktok(canvasElement, "en");
    await tiktokKirim(canvas, "en");
  },
};

export const TiktokFillHidesTheLineId: Story = {
  ...tiktokStory,
  name: "TikTok, tanpa tanda — baris 'TikTok menyembunyikan…' hilang setelah diisi (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await fillTiktok(canvasElement, "id");
    await expect(canvas.getByTestId("swx-send-buyer-open")).toHaveTextContent("Ubah data pembeli");
    await tiktokKirim(canvas, "id");
  },
};

/** After Kirim: the card turns one's own Draf; Perbarui Draf — TikTok's read masked again — leaves the typed buyer. */
async function laterUpdateKeeps(canvasElement: HTMLElement, lng: Lng) {
  const t = tr(lng);
  const canvas = await fillTiktok(canvasElement, lng);
  await tiktokKirim(canvas, lng);

  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${id(5)}`)).toHaveAttribute("data-state", "draft"), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-send-buyer")).toHaveAttribute("data-mode", "draft"), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Siti Contoh"), { timeout: 5000 });

  // Send Again — the same push as Perbarui Draf, its read masked: name, phone and street sent EMPTY …
  await userEvent.click(canvas.getByTestId("swx-send-again"));
  await waitFor(() => expect(server.pushes).toHaveLength(2), { timeout: 5000 });
  await expect(server.pushes[1]?.customerName).toBe("");
  await expect(server.pushes[1]?.customerPhone).toBe("");
  // … and nothing typed is left to write: no second update.
  await expect(server.updates).toHaveLength(1);

  // The draft keeps what was typed — a person's, so the push left it.
  const row = server.rows[0]!;
  await expect([row.customerName, row.customerPhone, row.buyerUsername, row.address.addressLine]).toEqual([
    "Siti Contoh",
    "0813 0000 0002",
    "siti.tt",
    "Jl. Kenanga No. 5",
  ]);
  await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent(t("swx:panel.send.updated")), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send-buyer-phone")).toHaveTextContent("0813 0000 0002");
  await expect(canvas.queryByTestId("swx-send-buyer-hidden")).toBeNull();
}

export const TiktokLaterUpdateKeepsTyped: Story = {
  ...tiktokStory,
  name: "TikTok — a later Update Draft (masked again) keeps the typed buyer",
  play: async ({ canvasElement }) => {
    await laterUpdateKeeps(canvasElement, "en");
  },
};

export const TiktokLaterUpdateKeepsTypedId: Story = {
  ...tiktokStory,
  name: "TikTok — Kirim Lagi (tersamar lagi) tidak menghapus isian tangan (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await laterUpdateKeeps(canvasElement, "id");
  },
};

// ── One's own Draf: the dialog starts from the draft and writes it at once ───────────────────────────────────────────

const OWN_DRAFT: Omit<Row, "touched"> = {
  id: 5401n,
  teamId: 12n,
  ref: PAID.orderSn,
  author: ME,
  customerName: "Budi Contoh",
  customerPhone: "0812 0000 0001",
  buyerUsername: "pembeli.contoh",
  address: { ...NO_ADDR, provinsiName: "Jawa Barat", kabupatenName: "Kota Bandung", kecamatanName: "Sukajadi", desaName: "Sukawarna", kodePos: "40162", addressLine: "Jl. Contoh Raya No. 12" },
};

async function ownDraftWrites(canvasElement: HTMLElement, lng: Lng) {
  const t = tr(lng);
  const canvas = await sendReady(canvasElement, "Melati Official");

  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "update");
  await buyerField(canvas, lng, "draft", true);
  await expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Budi Contoh");
  await expect(canvas.getByTestId("swx-send-buyer-address")).toHaveTextContent("Jl. Contoh Raya No. 12, Sukawarna, Sukajadi, Kota Bandung, Jawa Barat, 40162");
  await expect(canvas.queryByTestId("swx-send-buyer-kept")).toBeNull();
  // One read of the draft for the card.
  await expect(server.detailAsks).toEqual([5401n]);

  const dialog = await openDialog(canvas, lng);
  await expect(dialog).toHaveAttribute("data-mode", "draft");
  await expect(within(dialog).getByTestId("swx-buyer-intro")).toHaveTextContent(t("swx:panel.buyer.introDraft", { number: PAID.orderSn }));
  // Read again, fresh, as it opened; the picker on the draft's place.
  await expect(server.detailAsks.length).toBeGreaterThanOrEqual(2);
  await waitFor(() => expect(combo(dialog, "address-desa")).toHaveValue("Sukawarna"), { timeout: 5000 });
  await expect(within(dialog).getByTestId("swx-buyer-customer-phone")).toHaveValue("0812 0000 0001");
  await expect(within(dialog).queryByTestId("swx-buyer-hint")).toBeNull();

  await retype(within(dialog).getByTestId("swx-buyer-customer-phone"), "0812 9999 0001");
  await save(dialog, lng);

  // Written at once — the phone only, nothing kept in the panel, no push.
  await expect(server.updates).toEqual([{ teamId: 12n, draftId: 5401n, customerPhone: "0812 9999 0001" }]);
  await expect(session.writes).toEqual([]);
  await expect(server.pushes).toHaveLength(0);
  await waitFor(() => expect(canvas.getByTestId("swx-send-buyer-phone")).toHaveTextContent("0812 9999 0001"), { timeout: 5000 });

  return canvas;
}

export const OwnDraftWritesAtOnce: Story = {
  name: "One's own draft — the dialog starts from it; Save writes it at once",
  args: { page: { kind: "order", read: PAID } },
  beforeEach: serving([], [OWN_DRAFT]),
  play: async ({ canvasElement }) => {
    await ownDraftWrites(canvasElement, "en");
  },
};

export const OwnDraftWritesAtOnceId: Story = {
  name: "Draf milik sendiri — Simpan langsung menulis draf (id)",
  args: { page: { kind: "order", read: PAID } },
  beforeEach: serving([], [OWN_DRAFT]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await ownDraftWrites(canvasElement, "id");
    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Perbarui Draf");
  },
};

export const ColleaguesDraftIsKept: Story = {
  name: "A colleague's draft — treated as no mark: kept, nothing of the draft read",
  args: { page: { kind: "order", read: PAID } },
  beforeEach: serving([], [{ ...OWN_DRAFT, author: 7n }]),
  play: async ({ canvasElement }) => {
    const canvas = await sendReady(canvasElement, "Melati Official");

    await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "update");
    await buyerField(canvas, "en", "kept", false);
    await expect(server.detailAsks).toEqual([]);
  },
};

export const UnderAnOrderNoBuyer: Story = {
  name: "Under an order's mark — no buyer field",
  args: { page: { kind: "order", read: PAID } },
  beforeEach: serving([{ ref: PAID.orderSn, id: 4401n, status: OrderStatus.PENDING, at: AT }], []),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("swx-send-buyer")).toBeNull();
    await expect(canvas.queryByTestId("swx-send-buyer-open")).toBeNull();
  },
};

export const BuyerWriteFailsKeepsIt: Story = {
  name: "The write after the push fails — said, still kept; Perbarui Draf writes it (id)",
  beforeEach: serving([], [], { [UNPAID_KEY]: JSON.stringify({ name: "Rina Contoh" }) }),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendReady(canvasElement, "Melati Official");
    await buyerField(canvas, "id", "kept", true);
    server.updateFailing = true;

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-buyer-failed")).toHaveTextContent("Draf terkirim, tapi data pembeli belum tersimpan di draf"), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("swx-send-error")).toBeNull();
    await expect(session.values.has(UNPAID_KEY)).toBe(true);

    // The push landed: one's own Draf now; the typed name still rides — Perbarui Draf sends and writes it.
    await waitFor(() => expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "update"), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("swx-send-buyer-name")).toHaveTextContent("Rina Contoh"), { timeout: 5000 });
    server.updateFailing = false;
    await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent("Draf diperbarui"), { timeout: 5000 });
    await expect(server.updates).toHaveLength(2);
    await expect(server.updates[1]?.customerName).toBe("Rina Contoh");
    await waitFor(() => expect(session.values.has(UNPAID_KEY)).toBe(false), { timeout: 5000 });
  },
};
