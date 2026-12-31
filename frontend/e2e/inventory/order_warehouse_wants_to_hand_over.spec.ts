import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── warehouse:owner wants to hand an order to the courier — hand over order's givens of docs/acceptances/inventory/order.md
//
// hand over order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks
// for its thens live here, one test per given + when, one test.step("then: …") per then. The rows' statuses are the
// owner's, set by hand — never by this file.
//
// e2e-tests-one-role: every test runs as warehouse:owner ONLY. Checked: the e2e givens 75 (with its steps for 76's
// timeline / selling team / mark-shipped thens), 77 (with 78's and 79's thens) and 84 (with 85's then), and ONE e2e test
// each for the frontend givens still untested: 81, 86 and 88. Removed, each proven by a cheaper test:
// - the warehouse:admin and warehouse:staff tests of every kept given and of the own-page regression — who may hand
//   over: A › _76_TheHandover (one subtest per warehouse role);
// - 80 (status: picked · multi orders · selected from list) → A › _80_EverySelectedOrderIsShipping;
// - 82 (same receipt scanned twice) and 89 (picked and processed · receipt scan · bulk handover on) → stories ›
//   HandoverScanCollectsAndChecks;
// - 83 (1 receipt on 2 orders) → stories › HandoverShowsSeveralAndHandsNone;
// - 87 (1 receipt on 1 order and 1 cancelled order) → stories › HandoverSkipsACancelledTwin;
// - 90 (resi changed after label printed · old label scanned) → A › _90_TheOldResiFindsNothing;
// - 76's `hand over recorded in analytic metric` tests → A › _76_TheHandover.
// A = backend/services/selling_service/selling_v1/order_acceptance_test.go (TestInventoryOrderAcceptance_<id>_…);
// stories = frontend/src/pages/pick-queue/index.stories.tsx.
// Regression tests kept (owner only): #183 → #575 (a move naming ORDER_STATUS_PICKED lands at Packing, never at packed)
// and the hand over from the order's own page.
//
// Seed words: Warehouse 1 = the E2E "E2E Ohv Warehouse <SUFFIX>" team · Rack 1 = its `zhr-<SUFFIX>` rack · Selling 1 =
// "E2E Ohv Seller <SUFFIX>" (its selling:cs reads the seller's side) · Shop 1 = "E2E Ohv Shop <SUFFIX>" · Product 1 =
// the "E2E ZHK<SUFFIX>" product · Supplier 1 = "E2E Ohv Supplier <SUFFIX>" · Account 1 = "E2E Ohv BCA <SUFFIX>".
//
// #183 (2026-12-01): the order status `picked` is now `packed` — Packed / Selesai dikemas on screen since #239
// (the-steps-read-dikemas-then-selesai-dikemas; processed reads Packing / Dikemas), ORDER_STATUS_PACKED, the
// warehouse step and tab `packed` (docs/business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too).
// The acceptance rows still read *picked*: the titles quoting them keep the word, the checks inside them read packed.
//
// Business rules:
// - docs/business/inventory/order.md, How Warehouse Process The Order › Order Shipping — the courier arrives, the crew
//   scans the parcel and the order's status changes to shipping, then the parcel is given to the courier.
// - docs/business/order/context_decision.md — picked-and-shipping-are-order-statuses (`shipping` is the handover scan's),
//   customer-service-sets-shipped-and-problem-by-hand (`shipping → shipped` is customer service's, by hand; each move one
//   timeline row).
// - docs/business/inventory/order_decision.md — a-label-scan-reads-the-ref-or-the-receipt (the handover scan finds the
//   order by its tracking number or its ref), two-orders-on-one-label-are-shown-not-chosen (no match: the wrong sound).
// - The handover dialog (pages/pick-queue/components/HandoverScanDialog.tsx, scanning-is-the-crews-hands): bulk handover
//   (the acceptance's name; the dialog's switch was `handover-mass`, labelled "Mass pickup") OFF handed every good scan
//   over at once, ON collected the scans into a list handed over together by one button; a parcel at another step is
//   marked an error with the wrong sound and is not in the list's hand over; the bulk button is off while the list holds
//   nothing that can be handed over. The list's bulk Hand Over moves the ticked picked orders and skips the others with a
//   warning.
// - hfrada's 3fd4427b (docs/technical/frontend/warehouse_order_list_decision.md):
//   · the-handover-scan-is-always-a-mass — the switch is GONE: every good scan is Ready in the list and the one button
//     `handover-submit` (*Hand Over n*, always drawn, off while none is ready) hands them over together, with no confirm
//     of its own. So the givens still titled *bulk handover off* run the only mode there is — the scan, then the button
//     — and their thens are read after it; *bulk handover on* needs no switch pressed.
//   · hand-over-is-a-line-of-ubah-status — the bar has no Hand Over button: the handover is Change Status (642c852c's
//     name for Change Step) › *Move to Handed over* (`pick-queue-bulk-move-handover`, its number the orders it takes);
//   · a-move-confirms-first-and-a-bulk-one-lists-its-orders — every move on the list asks first: the alertdialog titled
//     and answered *Move to Handed over*, a bulk one LISTING the orders it takes (`pick-queue-move-confirm-order-<id>`)
//     and saying what it leaves out BEFORE it runs (`pick-queue-move-confirm-skipped`, *n other ticked order is left out —
//     it is not at Packed*) — that line replaced the old *n not packed yet — skipped* toast. A row's step button (*Hand
//     Over*) asks the same.
// - hfrada's 688b32d2 (warehouse_order_list_decision.md the-rows-button-is-its-steps-main-action,
//   a-rows-button-shows-only-from-1440): a row's one button is its step's MAIN action — on Packed *Hand Over* (*Serahkan*,
//   was *Serah Kurir*), which asks, then moves the order to Handed over — and shows only when the window is at least 1440
//   wide (Playwright opens at 1280, so the test pressing it sizes its page to 1440×900 first).
// - docs/technical/frontend/warehouse_order_list_decision.md — the-print-page-and-the-courier-count-prototype-is-accepted
//   (Per kurir, #83): in Serah ke Kurir the parcels are counted per courier over the scans that are ready or handed over,
//   most first, with the total; wrong-step / not-found scans are not counted; on screen only.
// - hfrada's 61b116a7 (warehouse_order_list_decision.md):
//   · a-scanned-code-is-a-row-with-its-answer — Scan to Hand Over has NO field: it hears the scanner from the whole
//     window (a burst of keys and Enter, useScannerEvents), Input Manual behind a button. Every code scanned is a row of
//     its table (`handover-row-<code>`, `data-valid` valid / invalid / notFound, its badge `handover-valid-<code>` Valid /
//     Not valid / Not found) beside its order's status badge; a summary over it counts the Total; *Hand Over n* moves
//     the valid ones, which stay valid at their new status (Handed over). The courier strip counts the open tab's parcels.
//   · each-scan-answers-with-its-own-sound — the scans play the warehouse's own files (lib/beep.ts): correct (valid),
//     fulfilled (the same label again), wrong (none found), belum-selesai-packing (at the handover, an order still to
//     confirm or at Picking); the browser's oscillator tones are gone.
//   · picked-stands-between-confirmed-and-packed — processed reads Picking; a move reads *Move forward to …*.
//   · a-rows-acts-are-all-in-its-menu-by-status — no width has a row's step button any more (688b32d2's is gone); and
//     the-order-pages-acts-are-the-lists (warehouse_order_detail_decision.md) — the order's own page has the list's acts:
//     on Selesai dikemas *Move forward to Handed over* beside its title, asking first in the list's own confirm.
//
// The ground (beforeAll, root): one warehouse with one rack and its warehouse:owner; one seller (return warehouse = it)
// with a shop and a selling:cs on it; one product restocked onto the rack. Eleven orders of that product ×1, placed by
// root: root confirms every one (processed) and moves the ones a given needs picked to picked. Each order carries its own
// tracking number. Every order ships by courier #1, except the bulk given's three: two by JNE, one by J&T (the seeded
// catalogue's, read by code).
//
// The WHEN — the owner hands the order over:
//   (… receipt scan …)          Orders › Scan to Hand Over, the label's tracking number scanned, then the dialog's one
//                               Hand Over n (always a mass since 3fd4427b — the given's bulk handover on/off is no
//                               longer a switch).
//   (… selected from list …)    Orders, the orders ticked on the list (narrowed by their ref), the bulk bar's Change
//                               Status › Move forward to Handed over, and yes to the confirm that lists what it takes.
//   The order's own page is no longer a given of its own — the file stopped splitting givens by entry point
//   (acceptances d7ca84e2) — and stays here as a regression test, last. Since hfrada's pages (#238) that page is
//   `/warehouse-orders/<id>/detail`; since 61b116a7 it has the list's acts (the-order-pages-acts-are-the-lists): it
//   reads the order Packed, and its next step, the handover, is its own *Move forward to Handed over*.
//
// How each then is read:
// - `status changed from picked to shipping` — the scan's line reads Handed over (or the page's status does), the order's
//   own record says ORDER_STATUS_SHIPPING, and on Orders it has left Packed and stands on Handed over.
// - `hand over recorded in (each) order timeline` — the warehouse's order detail › Timeline: ONE Shipping step, by the
//   owner's @username.
// - `selling team sees order shipping` — the seller's customer service (selling:cs) opens the order: its stepper stands on
//   shipping and its timeline shows the Shipping step.
// - `order can be marked shipped` — the same selling:cs is offered Mark as Shipped and pressing it makes the order
//   ORDER_STATUS_SHIPPED (customer-service-sets-shipped-and-problem-by-hand: the move is the selling team's).
// - `scanned orders collected in list` — bulk handover on: each scan is a Ready line, the button counts them, and nothing
//   has been sent — every order still picked.
// - `status of every order changed from picked to shipping` — every order ORDER_STATUS_SHIPPING, its line Handed over.
// - `scan marked error with wrong sound` / `scan marked not found with wrong sound` — the scan's row is marked (Not valid
//   beside its status, Picking / Not found — a-scanned-code-is-a-row-with-its-answer) and the sound it made is its WRONG
//   one (each-scan-answers-with-its-own-sound): the file each play() is of is recorded (headless has no speaker) —
//   belum-selesai-packing for an order not packed yet, wrong for none found. Told apart on the same dialog right after,
//   by scanning the same label again — a duplicate is answered with `fulfilled` (already there, not a mistake); the then
//   is asserted before it.
// - `picked orders changed from picked to shipping` / `processed orders skipped with warning` — one move for the ticked
//   rows: the picked ones become shipping, the processed one is left out of the move and stays processed; the screen
//   warns it is skipped — in the confirm, before the move runs (3fd4427b: the confirm lists only the picked ones and says
//   *1 other ticked order is left out*; the menu line counts 2).
// - `cannot hand over` — bulk handover on, only error scans: Hand Over is off; pressed anyway, nothing is sent and the
//   orders stay processed.
// - `parcel count per courier shown` — the dialog's Per kurir strip names each courier of the scans once with its count
//   (JNE 2, J&T 1 — most first), and the total — the summary's Total card (3) since 61b116a7: read while the scans are
//   collected (ready) and again after they were handed over.
test.describe("warehouse:owner wants to hand an order to the courier", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  const OWNER = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "own" } as const;

  const COND_ONE = "status: picked · 1 order · receipt scan · bulk handover off";
  const COND_MASS = "status: picked · multi orders · receipt scan · bulk handover on";
  const COND_PROCESSED = "status: processed · receipt scan";
  const COND_MIX = "status: picked and processed · multi orders · selected from list";
  const COND_NOT_FOUND = "receipt not found · receipt scan";
  const COND_ONLY_ERRORS = "status: processed · bulk handover on · only error scans";

  // Order kinds. `picked` ones end picked, `processed` ones processed.
  const PICKED = ["one", "massA", "massB", "massC", "mixA", "mixB", "page"] as const;
  const PROCESSED = ["processed", "mixP", "errA", "errB"] as const;
  const KINDS = [...PICKED, ...PROCESSED] as const;
  type Kind = (typeof KINDS)[number];

  const STOCK = KINDS.length + 4;
  const UNIT_COST = 10_000;
  const PLATFORM_TOTAL = 100_000;

  const username = (key: string) => `e2eohv${key}${SUFFIX}`;
  const SELLER_CS = username("cs");
  // Team codes are at most 10 characters. SUFFIX is ONE per worker, shared by every spec file the worker runs, so each
  // code's prefix must be this file's alone: the ZH… ones are.
  const SELLER_CODE = `ZHS${SUFFIX}`;
  const WH_CODE = `ZHW${SUFFIX}`;
  const SKU = `ZHK${SUFFIX}`;
  const RACK = `zhr-${SUFFIX}`;
  // The tracking number on an order's label — each order its own.
  const receiptOf = (key: string, kind: Kind) => `ZHR${SUFFIX}${key.toUpperCase()}${kind.toUpperCase()}`;
  // The marketplace ref. The list given's orders share a stem, so the list's search narrows to exactly them.
  const mixStem = (key: string) => `ZHM${SUFFIX}${key.toUpperCase()}`;
  const refOf = (key: string, kind: Kind) =>
    kind.startsWith("mix") ? `${mixStem(key)}${kind.slice(3)}` : `ZHO${SUFFIX}${key.toUpperCase()}${kind.toUpperCase()}`;
  // A label no order carries.
  const unknownLabel = (key: string) => `ZHX${SUFFIX}${key.toUpperCase()}NONE`;

  const ground = {
    seller: "",
    warehouse: "",
    orders: {} as Record<string, Record<Kind, string>>,
    // The seeded couriers (shipment_service's catalogue): id and name, by code.
    couriers: {} as Record<string, { id: string; name: string }>,
  };
  // The courier an order ships by: the mass given's parcels go to two couriers, so Per kurir has two counts to show.
  const MASS = ["massA", "massB", "massC"] as const;
  const channelOf = (kind: Kind) =>
    kind === "massA" || kind === "massB" ? ground.couriers.jne!.id : kind === "massC" ? ground.couriers.jnt!.id : "1";

  // The order's own record, read with the page's signed-in token — its status, as the server keeps it.
  async function statusOf(page: Page, team: string, orderId: string): Promise<string> {
    const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: team, orderId });
    return String(res.order?.status ?? "");
  }

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  // THE SCANNER'S EAR. lib/beep.ts plays the warehouse's own sound files (each-scan-answers-with-its-own-sound:
  // `new Audio(<file>).play()` — the browser's oscillator tones are gone); headless has no speaker, so the page's play()
  // is wrapped: the file each play is of is recorded BEFORE the browser is asked to play it (a refusal is swallowed).
  // Installed before the app loads. A sound is read by its file's name (a build adds a hash after it).
  const SOUNDS = ["correct", "fulfilled", "wrong", "check-error", "belum-selesai-packing", "on-the-way", "order-return"];
  async function installEar(page: Page) {
    await page.addInitScript(() => {
      const heard: string[] = [];
      (window as unknown as { __heard: string[] }).__heard = heard;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        heard.push(decodeURIComponent((this.src.split(/[?#]/)[0] ?? "").split("/").pop() ?? ""));
        try {
          return play.call(this).catch(() => undefined);
        } catch {
          return Promise.resolve();
        }
      };
    });
  }
  async function heard(page: Page): Promise<string[]> {
    const files = await page.evaluate(() => (window as unknown as { __heard?: string[] }).__heard ?? []);
    return files.map((file) => SOUNDS.find((sound) => file.startsWith(sound)) ?? file);
  }

  // Watch the page for a status change being sent, and what it asked to move.
  function watchMoves(page: Page) {
    const sent = { n: 0, ids: [] as string[][] };
    page.on("request", (req) => {
      if (!req.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")) return;
      sent.n += 1;
      const body = req.postDataJSON() as { orderIds?: (string | number)[] } | null;
      sent.ids.push((body?.orderIds ?? []).map(String));
    });
    return sent;
  }

  // Orders › Scan to Hand Over: the dialog — always a mass (3fd4427b, the-handover-scan-is-always-a-mass): no switch to
  // set, its one Hand Over button drawn from the start, off while nothing is ready. No field to type into
  // (a-scanned-code-is-a-row-with-its-answer): it listens under its pulsing icon, Input Manual behind a button.
  async function openHandover(page: Page) {
    await page.goto("/warehouse-orders");
    await page.getByTestId("warehouse-orders-handover").click();
    const dialog = page.getByTestId("handover-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("handover-scan-hint")).toBeVisible();
    await expect.soft(dialog.getByRole("textbox"), "no field: the scanner is heard without one").toHaveCount(0);
    await expect.soft(page.getByTestId("handover-mass"), "no Mass pickup switch any more").toHaveCount(0);
    await expect(page.getByTestId("handover-submit")).toBeVisible();
    await expect.soft(page.getByTestId("handover-submit")).toBeDisabled();
  }

  // One scan into the dialog, as a handheld scanner makes it — no field since 61b116a7 (useScannerEvents hears the whole
  // window): the code as a burst of keys and Enter, sent in one go from the page so a busy runner's gap between two keys
  // (over 100 ms starts the code again) can never split it. Returns the ONE sound it made (made once it was answered).
  async function scan(page: Page, code: string): Promise<string> {
    const before = (await heard(page)).length;
    await page.evaluate((c) => {
      const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
      for (const key of [...c, "Enter"]) target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }, code);
    await expect.poll(async () => (await heard(page)).length, { timeout: 15_000 }).toBe(before + 1);
    return (await heard(page))[before]!;
  }

  // A scanned code's row of the dialog's table (a-scanned-code-is-a-row-with-its-answer): its answer in `data-valid`
  // (valid / invalid / notFound), in words on its badge, its order's status badge beside it.
  const entry = (page: Page, code: string) => page.getByTestId(`handover-row-${code}`);
  const answerOf = (page: Page, code: string) => page.getByTestId(`handover-valid-${code}`);
  const entries = (page: Page) => page.getByTestId("handover-table").locator("[data-testid^='handover-row-']");

  // The dialog's Per kurir strip as it reads now: each courier's count, in its order, and the total. A plain read (the
  // then's step asserts it), so a strip that never shows reads as null instead of failing another then's step.
  type Strip = { couriers: { channel: string; count: string | null; text: string }[]; total: string } | null;
  async function courierStrip(page: Page): Promise<Strip> {
    const strip = page.getByTestId("handover-courier-counts");
    const shown = await strip.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    if (!shown) return null;
    // A courier badge is a placeholder until the courier catalogue has loaded.
    await strip
      .getByTestId("order-courier-loading")
      .first()
      .waitFor({ state: "detached", timeout: 10_000 })
      .catch(() => {});
    const couriers: NonNullable<Strip>["couriers"] = [];
    for (const row of await strip.locator("[data-testid^='handover-courier-count-']").all()) {
      couriers.push({
        channel: ((await row.getAttribute("data-testid")) ?? "").replace("handover-courier-count-", ""),
        count: await row.getAttribute("data-count"),
        text: (await row.innerText()).replace(/\s+/g, " ").trim(),
      });
    }
    // The total is the summary's Total card over the table since 61b116a7 (a-scanned-code-is-a-row-with-its-answer:
    // [Total n] [Valid n] …); the strip is each courier's badge and count alone.
    return { couriers, total: (await page.getByTestId("handover-summary-total-value").innerText()).trim() };
  }

  // The scan's own WRONG sound (each-scan-answers-with-its-own-sound — `belum-selesai-packing` for an order not packed yet
  // at the handover, `wrong` for none found), told apart from what the same dialog answers the same label scanned again:
  // `fulfilled`, already there (a duplicate is not a mistake). Called after the then's own marks are asserted.
  async function expectWrongSound(page: Page, code: string, sound: string, wrong: string) {
    expect.soft(sound, "the error scan's sound is its wrong one").toBe(wrong);
    const again = await scan(page, code);
    expect.soft(again, "the same label again is answered as already there").toBe("fulfilled");
    expect.soft(sound, "the error scan's sound differs from the good one").not.toBe(again);
  }

  // On Orders: the order has left Packed and stands on Handed over. The list is narrowed by the order's ref — a tab shows
  // 20 rows a page.
  async function expectOnHandoverTab(page: Page, orderId: string, ref: string) {
    await page.goto(`/warehouse-orders?q=${ref}`);
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
    await expect.soft(page.getByTestId("pick-tab-packed"), "the step reads Packed (#183)").toContainText("Packed");
    await page.getByTestId("pick-tab-packed").click();
    await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
    await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toHaveCount(0);
    await page.getByTestId("pick-tab-handover").click();
    await expect(page.getByTestId("pick-tab-handover")).toHaveAttribute("aria-selected", "true");
    await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible();
  }

  // The warehouse's order detail › Timeline: ONE Shipping step, by this user.
  async function expectHandoverInTimeline(page: Page, orderId: string, user: string) {
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("order-detail-page")).toBeVisible();
    await page.getByTestId("order-detail-tab-timeline").click();
    await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
    await expect.soft(page.getByTestId("order-timeline-shipping")).toHaveCount(1);
    await expect.soft(page.getByTestId("order-timeline-shipping-by")).toContainText(user);
  }

  // Orders on the list (the tab, narrowed by their ref stem), ticked, and the bulk bar's Change Status › Move forward to
  // Handed over (hand-over-is-a-line-of-ubah-status — no Hand Over button on the bar since 3fd4427b), then yes to the
  // confirm (a-move-confirms-first-and-a-bulk-one-lists-its-orders; since 61b116a7 a table with a box per order, every box
  // ticked — a-bulk-dialog-lists-its-orders-with-a-box-each). What the box counted and what the confirm said — the
  // orders it lists, the line on what it leaves out — are read before the yes and returned with the move's answer.
  type Ask = { lineCount: string | null; listed: string[]; skipped: string | null; sentBeforeYes: number };
  async function handOverFromList(page: Page, step: string, stem: string, ids: string[], sent: { n: number }) {
    await page.goto(`/warehouse-orders?step=${step}&q=${stem}`);
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
    for (const id of ids) await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
    for (const id of ids) {
      await page.getByTestId(`pick-queue-select-${id}`).click();
    }
    await expect(page.getByTestId("pick-queue-bulk-count")).toContainText(`${ids.length} selected`);
    await expect.soft(page.getByTestId("pick-queue-bulk-handover"), "no Hand Over button on the bar").toHaveCount(0);
    await page.getByTestId("pick-queue-bulk-move").click();
    const line = page.getByTestId("pick-queue-bulk-move-handover");
    await expect(line).toBeVisible();
    const lineCount = page.getByTestId("pick-queue-bulk-move-handover-count");
    const counted = (await lineCount.count()) > 0 ? (await lineCount.innerText()).trim() : null;
    await line.click();

    // picked-stands-between-confirmed-and-packed: a move reads *Move forward to …* (was *Move to …*).
    const dialog = page.getByRole("alertdialog", { name: "Move forward to Handed over" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("pick-queue-move-confirm")).toBeVisible();
    const listed = (
      await dialog
        .locator("[data-testid^='pick-queue-move-confirm-order-']")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""))
    ).map((testId) => testId.replace("pick-queue-move-confirm-order-", ""));
    // Every listed order's box ticked, as the table opens — the yes moves them all.
    for (const id of listed) {
      await expect.soft(dialog.getByTestId(`pick-queue-move-confirm-take-${id}`).locator('input[type="checkbox"]')).toBeChecked();
    }
    const skippedLine = dialog.getByTestId("pick-queue-move-confirm-skipped");
    const skipped = (await skippedLine.count()) > 0 ? (await skippedLine.innerText()).replace(/\s+/g, " ").trim() : null;
    const ask: Ask = { lineCount: counted, listed, skipped, sentBeforeYes: sent.n };

    const yes = dialog.getByTestId("confirm-action");
    await expect.soft(yes).toHaveText("Move forward to Handed over");
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      yes.click(),
    ]);
    await expect(dialog).toBeHidden();
    return { answer, ask };
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

    ground.seller = await team(`E2E Ohv Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Ohv Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");

    // The seeded couriers' ids and names, by code.
    const channels = (await api(page, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    })) as { items: { channel?: { mapData: Record<string, { code: string; name: string }> } }[] };
    const map = channels.items.find((item) => item.channel)?.channel?.mapData ?? {};
    for (const [id, channel] of Object.entries(map)) ground.couriers[channel.code] = { id, name: channel.name };
    if (!ground.couriers.jne || !ground.couriers.jnt) throw new Error("the seeded couriers jne and jnt are not in the catalogue");
    const rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: RACK, name: "E2E ohv shelf" })).rack
        .id,
    );
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    // The warehouse:owner, and the seller's customer service, who reads the selling team's side and marks shipped.
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: username(OWNER.key),
      password: PASSWORD,
      name: `Ohv ${OWNER.given} ${SUFFIX}`,
      role: OWNER.role,
    });
    const sellerCs = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.seller,
          username: SELLER_CS,
          password: PASSWORD,
          name: `Ohv selling:cs ${SUFFIX}`,
          role: "ROLE_SELLING_CS",
        })
      ).user.id,
    );

    // The seller's product, restocked onto the rack.
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Ohv Cat ${SUFFIX}` });
    const product = String(
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.seller,
          productCodePart: SKU,
          name: `E2E ${SKU}`,
          categoryId: category.category.id,
        })
      ).product.id,
    );
    const supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E Ohv Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Ohv BCA ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `88${SUFFIX}01`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
      financeAccountId: account,
      items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, count: STOCK, total: UNIT_COST * STOCK, supplierId: supplier }],
    });
    await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouse,
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string }[]).map((item) => ({
        itemId: item.id,
        receivedCount: STOCK,
        placements: [{ placementId: rack, quantity: STOCK }],
      })),
    });

    // The seller's shop, its customer service on it.
    const shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.seller,
          name: `E2E Ohv Shop ${SUFFIX}`,
          shopCode: `ZHP${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: shop, userId: sellerCs });

    // GIVEN — eleven orders placed by root, every one confirmed by root (processed), the picked kinds moved on to packed.
    const placed: string[] = [];
    const toPick: string[] = [];
    ground.orders[OWNER.key] = {} as Record<Kind, string>;
    for (const kind of KINDS) {
      const made = await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-ohv-${SUFFIX}-${OWNER.key}-${kind}`,
        shipmentChannelId: channelOf(kind),
        teamId: ground.seller,
        shopId: shop,
        warehouseId: ground.warehouse,
        customerName: `E2E Ohv Buyer ${OWNER.key} ${kind}`,
        platformTotal: PLATFORM_TOTAL,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: refOf(OWNER.key, kind),
        receiptCode: receiptOf(OWNER.key, kind),
        items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, quantity: 1 }],
      });
      const id = String(made.order.id);
      ground.orders[OWNER.key]![kind] = id;
      placed.push(id);
      if ((PICKED as readonly string[]).includes(kind)) toPick.push(id);
    }
    const move = async (orderIds: string[], to: string) => {
      const res = await api(page, "selling.v1.OrderService/OrderStatusChange", { teamId: ground.warehouse, orderIds, to });
      for (const x of res.results as { orderId: string; moved?: boolean; refusedReason?: string }[]) {
        if (!x.moved) throw new Error(`${to} #${x.orderId}: ${x.refusedReason}`);
      }
    };
    await move(placed, "ORDER_STATUS_PROCESSED");
    await move(toPick, "ORDER_STATUS_PACKED");

    await page.close();
  });

  test(`${OWNER.given} hand over order (${COND_ONE})`, async ({ page, browser }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders[OWNER.key]!.one;
    const code = receiptOf(OWNER.key, "one");
    expect(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PACKED");
    const sent = watchMoves(page);

    // WHEN — Orders › Scan to Hand Over, the parcel's tracking number scanned: Valid, nothing sent yet — the dialog is
    // always a mass (3fd4427b, the-handover-scan-is-always-a-mass: the given's *bulk handover off* is no switch any more,
    // no scan hands over by itself) — then its one Hand Over 1. A row's answer since 61b116a7: `data-valid`
    // (a-scanned-code-is-a-row-with-its-answer — was the line's `data-state` ready).
    await openHandover(page);
    await scan(page, code);
    await expect(entry(page, code)).toHaveAttribute("data-valid", "valid");
    await expect.soft(answerOf(page, code)).toHaveText("Valid");
    expect.soft(sent.n, "a scan alone hands nothing over").toBe(0);
    const submit = page.getByTestId("handover-submit");
    await expect.soft(submit).toContainText("Hand Over 1");
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      submit.click(),
    ]);
    expect.soft(answer.status()).toBe(200);
    expect.soft(sent.ids, "one move, of this order").toEqual([[orderId]]);

    await test.step("then: status changed from picked to shipping", async () => {
      // Handed over, the row stays valid at its new status (a-scanned-code-is-a-row-with-its-answer — was `handedOver`).
      await expect.soft(entry(page, code)).toContainText("Handed over");
      await expect.soft(entry(page, code)).toHaveAttribute("data-valid", "valid");
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_SHIPPING");
      await expectOnHandoverTab(page, orderId, refOf(OWNER.key, "one"));
    });

    await test.step("then: hand over recorded in order timeline", async () => {
      await expectHandoverInTimeline(page, orderId, username(OWNER.key));
    });

    const seller = await browser.newPage();
    await signIn(seller, SELLER_CS, ground.seller);

    await test.step("then: selling team sees order shipping", async () => {
      await seller.goto(`/orders/${orderId}`);
      await expect(seller.getByTestId("order-detail-page")).toBeVisible();
      await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "shipping");
      await expect.soft(seller.getByTestId("section-timeline").getByTestId("order-timeline-shipping")).toBeVisible();
    });

    await test.step("then: order can be marked shipped", async () => {
      const ship = seller.getByTestId("order-action-ship");
      await expect(ship).toBeVisible();
      await expect.soft(ship).toContainText("Mark as Shipped");
      await ship.click();
      // #260: the move asks first (main tone); the yes sends it.
      const confirm = seller.getByRole("alertdialog", { name: "Mark as Shipped" });
      await expect(confirm).toBeVisible();
      const [answer] = await Promise.all([
        seller.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
        confirm.getByTestId("confirm-action").click(),
      ]);
      expect.soft(answer.status()).toBe(200);
      await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "shipped");
      expect.soft(await statusOf(seller, ground.seller, orderId)).toBe("ORDER_STATUS_SHIPPED");
    });
    await seller.close();
  });

  test(`${OWNER.given} hand over order (${COND_MASS})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const kinds = MASS;
    const ids = kinds.map((k) => ground.orders[OWNER.key]![k]);
    const codes = kinds.map((k) => receiptOf(OWNER.key, k));
    const sent = watchMoves(page);

    // WHEN — Orders › Scan to Hand Over (always a mass since 3fd4427b — no switch to turn on), each parcel's tracking
    // number scanned, then Hand Over.
    await openHandover(page);
    for (const code of codes) await scan(page, code);

    await test.step("then: scanned orders collected in list", async () => {
      await expect.soft(entries(page)).toHaveCount(codes.length);
      for (const code of codes) await expect.soft(entry(page, code)).toHaveAttribute("data-valid", "valid");
      await expect.soft(page.getByTestId("handover-submit")).toContainText(`Hand Over ${codes.length}`);
      expect.soft(sent.n, "nothing handed over while collecting").toBe(0);
      for (const id of ids) expect.soft(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_PACKED");
    });

    // Per kurir while the scans are collected — read now, asserted in its then's step below.
    const collecting = await courierStrip(page);

    await test.step("then: status of every order changed from picked to shipping", async () => {
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
        page.getByTestId("handover-submit").click(),
      ]);
      expect.soft(answer.status()).toBe(200);
      expect.soft(sent.n, "one call for the batch").toBe(1);
      // Each row stays valid at its new status, Handed over (a-scanned-code-is-a-row-with-its-answer).
      for (const code of codes) await expect.soft(entry(page, code)).toContainText("Handed over");
      for (const code of codes) await expect.soft(entry(page, code)).toHaveAttribute("data-valid", "valid");
      for (const id of ids) expect.soft(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_SHIPPING");
    });

    await test.step("then: parcel count per courier shown", async () => {
      // The scans made: massA and massB by JNE, massC by J&T — JNE 2 first (most first), J&T 1, 3 parcels in all.
      const jne = ground.couriers.jne!;
      const jnt = ground.couriers.jnt!;
      const handedOver = await courierStrip(page);
      for (const [when, strip] of [
        ["while the scans are collected", collecting],
        ["after they were handed over", handedOver],
      ] as const) {
        expect.soft(strip, `${when}: the Per kurir strip is shown`).not.toBeNull();
        expect
          .soft(
            strip?.couriers.map((c) => [c.channel, c.count]),
            `${when}: each courier once with its count, most first`,
          )
          .toEqual([
            [jne.id, "2"],
            [jnt.id, "1"],
          ]);
        expect.soft(strip?.couriers[0]?.text ?? "", `${when}: JNE named with its count`).toBe(`${jne.name} 2`);
        expect.soft(strip?.couriers[1]?.text ?? "", `${when}: J&T named with its count`).toBe(`${jnt.name} 1`);
        // a-scanned-code-is-a-row-with-its-answer: the total is the summary's Total card (was the strip's *3 parcels*).
        expect.soft(strip?.total, `${when}: the total`).toBe(String(codes.length));
      }
    });

    await test.step("then: hand over recorded in each order timeline", async () => {
      for (const id of ids) await expectHandoverInTimeline(page, id, username(OWNER.key));
    });
  });

  test(`${OWNER.given} hand over order (${COND_PROCESSED})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders[OWNER.key]!.processed;
    const code = receiptOf(OWNER.key, "processed");
    const sent = watchMoves(page);

    // WHEN — Orders › Scan to Hand Over, a processed (not yet picked) parcel's tracking number scanned.
    await openHandover(page);
    const sound = await scan(page, code);

    await test.step("then: scan marked error with wrong sound", async () => {
      // a-scanned-code-is-a-row-with-its-answer: the row is Not valid beside its order's status, Picking
      // (picked-stands-between-confirmed-and-packed — was the line's *Not packed yet — Packing*, `wrongStep`).
      await expect.soft(entry(page, code)).toHaveAttribute("data-valid", "invalid");
      await expect.soft(answerOf(page, code)).toHaveText("Not valid");
      await expect.soft(entry(page, code)).toContainText("Picking");
      expect.soft(sent.n, "nothing handed over").toBe(0);
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");
      // each-scan-answers-with-its-own-sound: at the handover, an order not packed yet is `belum-selesai-packing`.
      await expectWrongSound(page, code, sound, "belum-selesai-packing");
    });
  });

  test(`${OWNER.given} hand over order (${COND_MIX})`, async ({ page }) => {
    await signIn(page, username(OWNER.key), ground.warehouse);
    const picked = (["mixA", "mixB"] as const).map((k) => ground.orders[OWNER.key]![k]);
    const processed = ground.orders[OWNER.key]!.mixP;
    const sent = watchMoves(page);

    // WHEN — Orders › All, the two picked orders and the processed one ticked, the bulk bar's Change Status › Move forward
    // to Handed over, yes to its confirm.
    const { answer, ask } = await handOverFromList(page, "all", mixStem(OWNER.key), [...picked, processed], sent);

    await test.step("then: picked orders changed from picked to shipping", async () => {
      expect.soft(answer.status()).toBe(200);
      expect.soft(ask.sentBeforeYes, "nothing moved before the confirm's yes").toBe(0);
      expect.soft([...ask.listed].sort(), "the confirm lists the picked orders it moves").toEqual([...picked].sort());
      for (const id of picked) expect.soft(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_SHIPPING");
    });

    await test.step("then: processed orders skipped with warning", async () => {
      // The warning comes BEFORE the move now (3fd4427b, hand-over-is-a-line-of-ubah-status): the menu line counts the 2 it
      // takes, and the confirm says the processed one is left out.
      expect.soft(ask.lineCount, "Move forward to Handed over counts the orders it takes").toBe("2");
      expect.soft(ask.listed, "the processed order is not in the confirm's list").not.toContain(processed);
      expect.soft(ask.skipped ?? "", "the confirm warns the processed order is skipped").toMatch(
        /1 other ticked order is left out — it is not at\s*Packed/,
      );
      expect.soft(sent.ids, "one move, of the picked orders only").toEqual([expect.arrayContaining(picked)]);
      expect.soft(sent.ids[0] ?? [], "the processed order is not in the move").not.toContain(processed);
      expect.soft(await statusOf(page, ground.warehouse, processed)).toBe("ORDER_STATUS_PROCESSED");
    });
  });

  test(`${OWNER.given} hand over order (${COND_NOT_FOUND})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const code = unknownLabel(OWNER.key);
    const sent = watchMoves(page);

    // WHEN — Orders › Scan to Hand Over, a label no order of this warehouse carries scanned.
    await openHandover(page);
    const sound = await scan(page, code);

    await test.step("then: scan marked not found with wrong sound", async () => {
      // a-scanned-code-is-a-row-with-its-answer: the row's answer Not found (was the line's `notFound` state).
      await expect.soft(entry(page, code)).toHaveAttribute("data-valid", "notFound");
      await expect.soft(answerOf(page, code)).toHaveText("Not found");
      expect.soft(sent.n, "nothing handed over").toBe(0);
      // each-scan-answers-with-its-own-sound: none found is `wrong`.
      await expectWrongSound(page, code, sound, "wrong");
    });
  });

  test(`${OWNER.given} hand over order (${COND_ONLY_ERRORS})`, async ({ page }) => {
    await installEar(page);
    await signIn(page, username(OWNER.key), ground.warehouse);
    const kinds = ["errA", "errB"] as const;
    const ids = kinds.map((k) => ground.orders[OWNER.key]![k]);
    const codes = kinds.map((k) => receiptOf(OWNER.key, k));
    const sent = watchMoves(page);

    // WHEN — Orders › Scan to Hand Over (always a mass since 3fd4427b), only processed parcels scanned.
    await openHandover(page);
    for (const code of codes) await scan(page, code);
    // Each row Not valid (a-scanned-code-is-a-row-with-its-answer — was `wrongStep`).
    for (const code of codes) await expect(entry(page, code)).toHaveAttribute("data-valid", "invalid");

    await test.step("then: cannot hand over", async () => {
      const submit = page.getByTestId("handover-submit");
      await expect.soft(submit).toBeDisabled();
      await submit.click({ force: true });
      await page.waitForTimeout(500);
      expect.soft(sent.n, "no status change sent").toBe(0);
      for (const id of ids) expect.soft(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_PROCESSED");
    });
  });

  // #183 → #575: the status `picked` came back with ANOTHER meaning — Pengemasan (en Packing), between the confirm and packed,
  // ORDER_STATUS_PICKED = 13 (docs/technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-
  // packed; the #183 premise, the name reserved, is withdrawn by it — the number 4 `picked` had until 00057 stays reserved).
  // What #183 guarded still holds: a move naming ORDER_STATUS_PICKED is never taken as packed — the processed order lands at
  // Packing, and the handover refuses it until it is packed. The owner's processed order, its own given already read above.
  test("regression #183 → #575: a move naming ORDER_STATUS_PICKED lands the processed order at Packing (picked), never at packed", async ({
    page,
  }) => {
    await signIn(page, username("own"), ground.warehouse);
    const orderId = ground.orders.own!.processed;
    expect(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");
    type Result = { moved?: boolean; refusedReason?: string };
    const moveTo = async (to: string) =>
      ((await api(page, "selling.v1.OrderService/OrderStatusChange", { teamId: ground.warehouse, orderIds: [orderId], to })).results as Result[])[0];

    const picked = await moveTo("ORDER_STATUS_PICKED");
    expect.soft(picked?.moved, `processed → picked moves: ${picked?.refusedReason}`).toBe(true);
    expect.soft(await statusOf(page, ground.warehouse, orderId), "at Packing, not packed").toBe("ORDER_STATUS_PICKED");

    // Not packed: the handover refuses it in words, and it stays at Packing.
    const handover = await moveTo("ORDER_STATUS_SHIPPING");
    expect.soft(handover?.moved ?? false, "a Packing order is not handed over").toBe(false);
    expect.soft(handover?.refusedReason ?? "").toContain("picked cannot move to shipping");
    expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PICKED");
  });

  // A regression of the order page's entry point — no longer an acceptance given (the file stopped splitting givens by
  // entry point), so its title carries no given's condition.
  test(`${OWNER.given} hand over order from its own page (regression)`, async ({ page }) => {
    await signIn(page, username(OWNER.key), ground.warehouse);
    const orderId = ground.orders[OWNER.key]!.page;
    // The page's status, beside its title — the trail below draws its moves' statuses with the same badges, so the
    // title's own is read.
    const pageStatus = (n: number) => page.getByTestId("warehouse-order-title").locator("xpath=..").getByTestId(`order-status-${n}`);

    // WHEN — the order opened from the list's Packed tab by its #id (a-click-on-a-row-ticks-it-and-its-id-opens-it: a
    // click elsewhere on the row only ticks it): its own page (#238, /warehouse-orders/<id>/detail) reads it Packed, and
    // has the list's acts since 61b116a7 (the-order-pages-acts-are-the-lists — was the row's one step button, which no
    // width has any more, a-rows-acts-are-all-in-its-menu-by-status): its *Move forward to Handed over* pressed, and yes
    // to the list's own confirm, naming the order by its resi (a move asks first).
    await page.goto(`/warehouse-orders?step=packed&q=${refOf(OWNER.key, "page")}`);
    const row = page.getByTestId(`pick-queue-row-${orderId}`);
    await expect(row).toBeVisible();
    await page.getByTestId(`pick-queue-open-detail-${orderId}`).click();
    await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${orderId}/detail$`));
    await expect(pageStatus(5)).toBeVisible();
    const advance = page.getByTestId("warehouse-order-move-handover");
    await expect(advance).toHaveText("Move forward to Handed over");
    const sent = watchMoves(page);
    await advance.click();
    const dialog = page.getByRole("alertdialog", { name: "Move forward to Handed over" });
    await expect(dialog).toBeVisible();
    await expect.soft(dialog.getByTestId("pick-queue-move-confirm-order-receipt")).toHaveText(receiptOf(OWNER.key, "page"));
    expect.soft(sent.n, "nothing is sent before the confirm's yes").toBe(0);
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      dialog.getByTestId("confirm-action").click(),
    ]);
    await expect(dialog).toBeHidden();

    await test.step("then: status changed from picked to shipping", async () => {
      expect.soft(answer.status()).toBe(200);
      expect.soft(sent.ids, "one move, of this order").toEqual([[orderId]]);
      await expect.soft(pageStatus(6)).toBeVisible();
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_SHIPPING");
      // Back on the list as it was (the page's ←): the order has left Packed.
      await page.getByTestId("warehouse-order-back").click();
      await expect(page).toHaveURL(/\/warehouse-orders\?.*step=packed/);
      await expect(page.getByTestId("pick-queue-table")).toBeVisible();
      await expect.soft(row).toHaveCount(0);
      await expectOnHandoverTab(page, orderId, refOf(OWNER.key, "page"));
    });
  });
});
