import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { addProducts, login, orderGround, workIn, type OrderGround } from "../shared/order_ground";

// ── regression: an order draft carries the label FILE beside its resi (#336) ──────────────────────────────────────────
//
// No acceptance row names the file on its own (docs/acceptances/inventory/order.md ## draft has given 33, "draft opens
// in order form with its data", checked in order_selling_wants_to_open_draft.spec.ts — that check now reads the file
// too), so the describe is a `regression:` one the acceptance marker cannot match. The rules come from
// docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-uploads-the-label-file (owner A, 2026-12-09),
// step 1 — #300's shape for the file:
//
//   carried   OrderDraftPush / OrderDraftUpdate take an optional `receipt` (OrderReceipt: document id, filename, mime
//             type — the order's own shape). OrderDraft (the Push / Detail / List answers) and OrderDraftRefItem
//             (OrderDraftByExternalRefs, the side panel's mark read) carry it; an empty document_id = none.
//   resi's    #300's resi rules, for the file: ABSENT keeps the draft's file, SET overwrites it, an EMPTY document_id
//   rules     clears the file and its two labels; a person's OrderDraftUpdate marks it touched and later pushes leave it.
//   form      the order form opened from the draft starts its File resi with the draft's file — no label check runs on
//             it (receipt-check-takes-the-file-bytes: a seeded file brings no bytes) — and placing sends it as
//             OrderCreateRequest.receipt. The leave guard compares the file's document id: the seeded file is not
//             work, removing it is.
//
// The ground: orderGround "DL" (root its owner — a selling team, a warehouse holding 50 units of one product, a Shopee
// shop) and a selling OWNER of its own on that shop, who uploads every label the way the side panel does
// (DocumentService's two-phase upload, ORDER_RECEIPT, with that person's login) and pushes every draft with its own
// token — a draft is its AUTHOR's (OrderDraftList / OrderDraftDetail narrow to the author).
test.describe("regression: an order draft carries its label file (#336)", () => {
  test.describe.configure({ timeout: 120_000 });

  type Label = { documentId: string; filename: string; mimeType: string };
  const NONE: Label = { documentId: "", filename: "", mimeType: "" };

  const PASSWORD = "e2e-acceptance-pass-1";
  const SOURCE = "e2e-shopee-extension";
  const RPC = "selling.v1.OrderDraftService";

  let g: OrderGround;
  const ground = {
    username: "",
    courier: "",
    refs: { e: "", r: "", c: "", x: "", n: "" },
    drafts: { e: "", r: "", c: "", x: "", n: "" },
    resiE: "",
    pushedE: NONE,
  };
  const files: Record<string, Label> = {};

  // A label as the side panel uploads one: RequestUpload, the PUT of the bytes, ConfirmUpload — as the signed-in
  // person, for the selling team. The bytes are a PDF header and nothing else (no label check ever reads them here).
  async function uploadLabel(page: Page, filename: string): Promise<Label> {
    const content = Buffer.from(`%PDF-1.4 e2e draft label ${filename}`);
    const up = await api(page, "document.v1.DocumentService/RequestUpload", {
      teamId: g.sellerId,
      resourceType: "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT",
      contentType: "application/pdf",
      sizeBytes: content.length,
      filename,
    });
    const put = await page.request.fetch(up.uploadUrl, { method: up.method, headers: up.headers, data: content });
    expect(put.status(), `PUT ${filename}`).toBe(200);
    const confirmed = await api(page, "document.v1.DocumentService/ConfirmUpload", { uploadToken: up.uploadToken });

    return { documentId: String(confirmed.document.id), filename, mimeType: "application/pdf" };
  }

  // The push the extension's Kirim / Perbarui Draf sends — `receipt` left OUT unless given.
  const push = (page: Page, externalId: string, extra: Record<string, unknown> = {}) =>
    api(page, `${RPC}/OrderDraftPush`, {
      teamId: g.sellerId,
      source: SOURCE,
      externalId,
      shopId: g.shopId,
      warehouseId: g.warehouseId,
      customerName: `E2E DL Buyer ${externalId}`,
      customerPhone: `0813${g.suffix}2`,
      items: [{ externalSku: `MP-DL-${externalId}`, externalName: "Kaos DL Putih M", quantity: 1, unitPrice: 25_000 }],
      ...extra,
    });

  // An OrderReceipt as Connect's JSON writes it — empty strings left out, so they read back as "".
  const fileOf = (r?: Partial<Label>): Label => ({
    documentId: r?.documentId ?? "",
    filename: r?.filename ?? "",
    mimeType: r?.mimeType ?? "",
  });

  const draftFile = async (page: Page, draftId: string) =>
    fileOf((await api(page, `${RPC}/OrderDraftDetail`, { teamId: g.sellerId, draftId })).draft.receipt);

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);
    g = await orderGround(root, "DL");

    ground.username = `e2edlfown${g.suffix}`;
    for (const k of Object.keys(ground.refs) as (keyof typeof ground.refs)[]) {
      ground.refs[k] = `E2E-DLF-${k.toUpperCase()}-${g.suffix}`;
    }
    ground.resiE = `SPXIDDLE${g.suffix}`;

    const created = await api(root, "user.v1.UserService/CreateUser", {
      teamId: g.sellerId,
      username: ground.username,
      password: PASSWORD,
      name: `DL owner ${g.suffix}`,
      role: "ROLE_SELLING_OWNER",
    });
    await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: g.sellerId, shopId: g.shopId, userId: created.user.id });

    // The courier the app maps the platform's text to — JNE, seeded in every database.
    const channels = (await api(root, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    })) as { items: { channel?: { mapData: Record<string, { code: string }> } }[] };
    const map = channels.items.find((item) => item.channel)?.channel?.mapData ?? {};
    const jne = Object.entries(map).find(([, channel]) => channel.code === "jne");
    if (!jne) throw new Error("the seeded courier jne is not in the catalogue");
    ground.courier = jne[0];
    await root.close();

    const page = await browser.newPage();
    await login(page, ground.username, PASSWORD);
    for (const name of ["e1", "r1", "r2", "r3", "r4", "c1", "c2", "c3", "x1"]) {
      files[name] = await uploadLabel(page, `resi-dl-${name}-${g.suffix}.pdf`);
    }

    // Draft E — shipped, everything the form needs to place it but the product: the resi and its label file.
    const minute = (ms: number) => Math.floor(ms / 60_000) * 60;
    const e = await push(page, ground.refs.e, {
      receiptCode: ground.resiE,
      receipt: files.e1,
      shipmentChannelId: ground.courier,
      platformCreatedAtUnix: String(minute(Date.now() - 60 * 60_000)),
      platformTotal: 25_000,
    });
    expect(e.created).toBe(true);
    ground.drafts.e = String(e.draft.id);
    ground.pushedE = fileOf(e.draft.receipt);
    // Drafts R, C and X — each with a label of its own; draft N with none.
    for (const k of ["r", "c", "x"] as const) {
      const d = await push(page, ground.refs[k], { receipt: files[`${k}1`] });
      expect(d.created).toBe(true);
      ground.drafts[k] = String(d.draft.id);
    }
    const n = await push(page, ground.refs.n);
    expect(n.created).toBe(true);
    ground.drafts.n = String(n.draft.id);
    await page.close();
  });

  async function signIn(page: Page) {
    await login(page, ground.username, PASSWORD);
    await workIn(page, g.sellerId);
  }

  async function openForm(page: Page, draftId: string) {
    await page.goto(`/orders/new?draft=${draftId}`);
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).not.toHaveValue("", { timeout: 15_000 });
  }

  test("selling:owner pushes a draft with its label file — Push, Detail, List and ByExternalRefs all carry it", async ({
    page,
  }) => {
    await signIn(page);
    const { e, n } = ground.drafts;

    await test.step("regression: OrderDraftPush answers the draft with its file (#336)", async () => {
      expect(ground.pushedE).toEqual(files.e1);
    });

    await test.step("regression: OrderDraftDetail carries the file (#336)", async () => {
      expect(await draftFile(page, e)).toEqual(files.e1);
      expect(await draftFile(page, n), "a draft pushed with no file").toEqual(NONE);
    });

    await test.step("regression: OrderDraftList's row carries the file, an empty one for a draft with none (#336)", async () => {
      const res = (await api(page, `${RPC}/OrderDraftList`, {
        teamId: g.sellerId,
        dataRequest: ["ORDER_DRAFT_LIST_DATA_TYPE_ORDER_DRAFT"],
        page: { page: 1, limit: 50 },
      })) as { items?: { orderDraft?: { mapData?: Record<string, { receipt?: Partial<Label> }> } }[] };
      const rows = Object.assign({}, ...(res.items ?? []).map((item) => item.orderDraft?.mapData ?? {})) as Record<
        string,
        { receipt?: Partial<Label> }
      >;
      expect(rows[e], "draft E on the list").toBeTruthy();
      expect(fileOf(rows[e]?.receipt)).toEqual(files.e1);
      expect(rows[n], "draft N on the list").toBeTruthy();
      expect(fileOf(rows[n]?.receipt)).toEqual(NONE);
    });

    await test.step("regression: OrderDraftByExternalRefs — the side panel's mark read — carries it beside the resi (#336)", async () => {
      const res = (await api(page, `${RPC}/OrderDraftByExternalRefs`, {
        teamId: g.sellerId,
        filter: { shopId: g.shopId, refs: [ground.refs.e, ground.refs.n] },
        dataRequest: ["ORDER_DRAFT_BY_EXTERNAL_REFS_DATA_TYPE_DRAFT_REF"],
      })) as {
        items?: Record<
          string,
          { items?: { draftRef?: { mapData?: Record<string, { receiptCode?: string; receipt?: Partial<Label> }> } }[] }
        >;
      };
      const item = (ref: string, id: string) => res.items?.[ref]?.items?.[0]?.draftRef?.mapData?.[id];
      expect(item(ground.refs.e, e), "draft E answered").toBeTruthy();
      expect(item(ground.refs.e, e)?.receiptCode).toBe(ground.resiE);
      expect(fileOf(item(ground.refs.e, e)?.receipt)).toEqual(files.e1);
      expect(item(ground.refs.n, n), "draft N answered").toBeTruthy();
      expect(fileOf(item(ground.refs.n, n)?.receipt)).toEqual(NONE);
    });
  });

  test("selling:owner opens the draft — its File resi holds the draft's file, no label check runs, Create places the order with it", async ({
    page,
  }) => {
    const { e } = ground.drafts;
    const file = files.e1;
    // Every label check the page asks for — a seeded file must ask none.
    const checks: string[] = [];
    page.on("request", (req) => {
      if (req.url().endsWith("/ReceiptCheck")) checks.push(req.url());
    });

    await signIn(page);
    await page.goto("/order-drafts");
    await expect(page.getByTestId("team-switcher")).toContainText(g.sellerName);
    const row = page.getByTestId(`draft-row-${e}`);
    await expect(row).toContainText(ground.refs.e, { timeout: 15_000 });
    await row.getByTestId(/^draft-updated-/).click();
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?draft=${e}$`));
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).toHaveValue(ground.refs.e, { timeout: 15_000 });

    await test.step("regression: the File resi starts with the draft's file, beside the draft's resi (#336)", async () => {
      // an-upload-the-owner-names-is-a-drop-box: the File resi is a drop field — the attached file's name stands in the box.
      await expect(page.getByTestId("order-create-receipt-name")).toContainText(file.filename);
      await expect(page.getByTestId("order-receipt-code")).toHaveValue(ground.resiE);
    });

    await test.step("regression: a seeded file runs no label check — the form holds no bytes of it (#336)", async () => {
      // Long enough for a check to have been asked (it starts the moment a picked file lands).
      await page.waitForTimeout(2_000);
      expect(checks, "ReceiptCheck requests").toEqual([]);
      await expect(page.getByTestId("order-create-receipt-card")).toHaveAttribute("data-scan-result", "none");
      await expect(page.getByTestId("order-create-scan-notice")).toHaveCount(0);
    });

    await test.step("regression: Create sends the draft's file as OrderCreateRequest.receipt, and the order keeps it (#336)", async () => {
      await addProducts(page, [g.sku]);
      await page.getByTestId("order-line-qty-0").fill("1");
      await expect(page.getByTestId("order-create-save")).toBeEnabled();
      const [created] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/OrderCreate"), { timeout: 30_000 }),
        page.getByTestId("order-create-save").click(),
      ]);
      expect(created.status(), await created.text()).toBe(200);
      const sent = JSON.parse(created.request().postData() ?? "{}") as { receipt?: Partial<Label>; receiptCode?: string };
      expect(fileOf(sent.receipt), "OrderCreateRequest.receipt").toEqual(file);
      expect(sent.receiptCode).toBe(ground.resiE);
      const orderId = String(((await created.json()) as { order: { id: string } }).order.id);

      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("order-detail-receipt")).toContainText(file.filename);
      const order = (await api(page, "selling.v1.OrderService/OrderDetail", { teamId: g.sellerId, orderId })).order as {
        receipt?: Partial<Label>;
        receiptCode?: string;
      };
      expect(fileOf(order.receipt)).toEqual(file);
      expect(order.receiptCode).toBe(ground.resiE);
      expect(checks, "ReceiptCheck requests").toEqual([]);
    });
  });

  test("selling:owner re-sends a draft (Perbarui Draf) — no file keeps, a file overwrites, a person's file wins", async ({
    page,
  }) => {
    const { r } = ground.drafts;
    await signIn(page);

    await test.step("regression: a re-send with no file keeps the draft's file (#336)", async () => {
      await push(page, ground.refs.r);
      expect(await draftFile(page, r)).toEqual(files.r1);
    });

    await test.step("regression: a re-send with another file overwrites it (#336)", async () => {
      const again = await push(page, ground.refs.r, { receipt: files.r2 });
      // Connect's JSON leaves a false boolean out: an update answers no `created`.
      expect(again.created ?? false).toBe(false);
      expect(String(again.draft.id)).toBe(r);
      expect(fileOf(again.draft.receipt)).toEqual(files.r2);
      expect(await draftFile(page, r)).toEqual(files.r2);
    });

    await test.step("regression: a person's file (OrderDraftUpdate) is not overwritten by a re-send (#336)", async () => {
      const updated = await api(page, `${RPC}/OrderDraftUpdate`, { teamId: g.sellerId, draftId: r, receipt: files.r3 });
      expect(fileOf(updated.draft?.receipt)).toEqual(files.r3);
      await push(page, ground.refs.r, { receipt: files.r4 });
      expect(await draftFile(page, r)).toEqual(files.r3);
    });

    await test.step("regression: the order form opened from it holds the person's file (#336)", async () => {
      await openForm(page, r);
      // an-upload-the-owner-names-is-a-drop-box: the attached file's name stands in the File resi's drop box.
      await expect(page.getByTestId("order-create-receipt-name")).toContainText(files.r3.filename);
      await expect(page.getByTestId("order-create-receipt-name")).not.toContainText(files.r4.filename);
    });
  });

  test("selling:owner clears a draft's file — an empty document id removes it and its labels, by a re-send or by a person", async ({
    page,
  }) => {
    const { c } = ground.drafts;
    await signIn(page);

    await test.step("regression: a re-send with an empty document id clears the file AND its two labels (#336)", async () => {
      const cleared = await push(page, ground.refs.c, {
        receipt: { documentId: "", filename: `left-behind-${g.suffix}.pdf`, mimeType: "application/pdf" },
      });
      expect(fileOf(cleared.draft.receipt)).toEqual(NONE);
      expect(await draftFile(page, c)).toEqual(NONE);
    });

    await test.step("regression: the order form opened from it has no file attached (#336)", async () => {
      await openForm(page, c);
      // an-upload-the-owner-names-is-a-drop-box: the picker is the empty drop box itself (no `data-attached`), and no file's name stands in it.
      await expect(page.getByTestId("order-create-receipt")).toBeVisible();
      await expect(page.getByTestId("order-create-receipt")).not.toHaveAttribute("data-attached");
      await expect(page.getByTestId("order-create-receipt-name")).toHaveCount(0);
    });

    await test.step("regression: a re-send with a file puts one back — the clear was the app's, not a person's (#336)", async () => {
      await push(page, ground.refs.c, { receipt: files.c2 });
      expect(await draftFile(page, c)).toEqual(files.c2);
    });

    await test.step("regression: a person's removal (OrderDraftUpdate, empty document id) stands against the next re-send (#336)", async () => {
      const updated = await api(page, `${RPC}/OrderDraftUpdate`, {
        teamId: g.sellerId,
        draftId: c,
        receipt: { documentId: "" },
      });
      expect(fileOf(updated.draft?.receipt)).toEqual(NONE);
      await push(page, ground.refs.c, { receipt: files.c3 });
      expect(await draftFile(page, c)).toEqual(NONE);
    });
  });

  test("selling:owner leaves a draft's form — the seeded file is not work, removing it is", async ({ page }) => {
    const { x } = ground.drafts;
    await signIn(page);
    const discard = page.getByRole("alertdialog", { name: "Discard This Order?" });

    await test.step("regression: opened and left untouched, Back leaves without asking (#336)", async () => {
      await openForm(page, x);
      // an-upload-the-owner-names-is-a-drop-box: the attached file's name stands in the File resi's drop box.
      await expect(page.getByTestId("order-create-receipt-name")).toContainText(files.x1.filename);
      await page.getByTestId("order-create-back").click();
      await expect(page).toHaveURL(/\/orders(\?|$)/);
      await expect(discard).toHaveCount(0);
    });

    await test.step("regression: the seeded file is removable, and its removal is work — Back asks first (#336)", async () => {
      await openForm(page, x);
      // an-upload-the-owner-names-is-a-drop-box: the drop box's own × takes the file off; its name and the box's `data-attached` go with it.
      await expect(page.getByTestId("order-create-receipt-name")).toContainText(files.x1.filename);
      await page.getByTestId("order-create-receipt-remove").click();
      await expect(page.getByTestId("order-create-receipt-name")).toHaveCount(0);
      await expect(page.getByTestId("order-create-receipt")).not.toHaveAttribute("data-attached");
      await page.getByTestId("order-create-back").click();
      await expect(discard).toBeVisible();
      await discard.getByRole("button", { name: "Cancel" }).click();
      await expect(discard).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/orders/new\\?draft=${x}$`));
      await expect(page.getByTestId("order-create-receipt-name")).toHaveCount(0);
    });

    await test.step("regression: removing it in the form leaves the draft's own file as it was (#336)", async () => {
      expect(await draftFile(page, x)).toEqual(files.x1);
    });
  });
});
