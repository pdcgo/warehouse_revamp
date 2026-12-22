import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { SUFFIX, api } from "../shared/restock_helpers";
import { jakartaDayOfMs, pastHalfYear } from "../shared/table_date";

// THE RECEIVING WAREHOUSE WRITES ITS OWN NOTE ON A RESTOCK — end to end, on the real server and Postgres (backlog #67,
// reshaped by #210):
//
//   a-restocks-notes-are-a-timeline-added-to-never-edited (docs/business/inventory/restock_decision.md) — a restock's
//     notes are ONE timeline holding both teams' notes, the last added on top, each under its team's badge with its writer
//     and WIB time. The warehouse ADDS its note from the box over the timeline (RestockRequestNoteAdd — the side is the
//     server's, from the team the call is scoped to) and nothing is edited: no Ubah anywhere. An add writes no trail row
//     (the timeline is its own history). The selling team's page, the list's ⋯ Catatan popup and Terima (read-only, no
//     box) read the same timeline; on a phone the page's Tambah Catatan opens a bottom sheet (Batal | Simpan);
//   an-override-shows-a-platform-badge (docs/business/user/context_decision.md) — a note root adds from outside the
//     warehouse carries the "by Root team" badge.
//   the-restock-pages-notes-sit-above-the-add-box (docs/technical/frontend/restock_decision.md) — on a restock PAGE the
//     box is under the notes; a-timeline-reads-newest-first (docs/technical/frontend/context_decision.md) — a page draws
//     its notes newest first by default, its section's toggle turns them over (oldest first, as the chat of
//     the-restock-pages-notes-read-like-a-chat); the-list-notes-dialog-adds-under-its-notes — the ⋯ Catatan popup reads
//     OLDEST first with the box under them; Terima keeps the last added on top.
//
// The people: SARI, a selling admin, owns the selling team that raises the restock; DEDI is STAFF of the receiving
// warehouse (owned by WATI, so root holds no role there and its add is an override); EKO is staff of ANOTHER warehouse.
// Root only seeds the ground and moves the restock's status, on a page of its own.
//
// Gone with #210 (the old one-note-per-writer checks, on purpose): the warehouse note's Ubah / overwrite / clear, the
// same-note no-op and the *Warehouse note “…”* Riwayat rows — a note is added once and never edited or removed, and an
// add writes no trail row (a-restocks-notes-are-a-timeline-added-to-never-edited). The selling team's own adds are
// restock_selling_wants_to_write_its_note.spec.ts's.
//
// ⚠ NOT PINNED: FROM WHEN the warehouse may write its note — undecided (the decision: *"nothing refuses one"*), so this
// spec only pins that today the server refuses no status and must be changed if that rule is ever decided. A restock
// moved to another warehouse while ongoing. No money event is checked (none is sent — nothing on screen shows one).

const PASSWORD = "e2e-whnote-pass-1";
const SERVICE = "inventory.v1.RestockRequestService";
const WAREHOUSE_SIDE = "RESTOCK_NOTE_SIDE_WAREHOUSE";
const PHONE = { width: 390, height: 844 };
// A drawn note on the timeline — its own testid carries `data-side`, its parts (-side, -by, -at, -text) do not.
const ITEM = "[data-testid^='restock-note-item-'][data-side]";
// The old Ubah, in either language — gone from every note.
const EDIT = /^(edit|ubah)$/i;

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function asTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function whNoteGround(browser: Browser, page: Page, tag: string) {
  const root = await browser.newPage();
  await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string, ownerUserId: string) =>
    String((await api(root, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId })).team.id);
  const user = async (teamId: string, username: string, name: string, role: string) =>
    String((await api(root, "user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name, role })).user.id);

  // TeamCreate names an EXISTING person as the owner, so Sari's and Wati's accounts are made first, in a scratch team.
  const scratch = await team(`E2E WhNote Scratch ${tag} ${SUFFIX}`, `WX${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_SELLING", ROOT_USER_ID);
  const sariUsername = `e2ewhnsari${tag.toLowerCase()}${SUFFIX}`;
  const sariName = `Sari WhNote ${tag} ${SUFFIX}`;
  const sari = await user(scratch, sariUsername, sariName, "ROLE_SELLING_ADMIN");
  const wati = await user(scratch, `e2ewhnwati${tag.toLowerCase()}${SUFFIX}`, `Wati WhNote ${tag} ${SUFFIX}`, "ROLE_SELLING_ADMIN");
  const seller = await team(`E2E WhNote Seller ${tag} ${SUFFIX}`, `WS${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_SELLING", sari);

  // The receiving warehouse is WATI's — root holds no role in it.
  const warehouse = await team(`E2E WhNote Gudang ${tag} ${SUFFIX}`, `WW${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_WAREHOUSE", wati);
  const dediUsername = `e2ewhndedi${tag.toLowerCase()}${SUFFIX}`;
  const dediName = `Dedi WhNote ${tag} ${SUFFIX}`;
  const dedi = await user(warehouse, dediUsername, dediName, "ROLE_WAREHOUSE_STAFF");
  const rack = String(
    (await api(root, "inventory.v1.RackService/RackCreate", { teamId: warehouse, code: `whn-${tag.toLowerCase()}-${SUFFIX}`, name: "E2E whnote shelf" }))
      .rack.id,
  );

  // A third team — another warehouse — and its staff.
  const other = await team(`E2E WhNote Gudang Lain ${tag} ${SUFFIX}`, `WO${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_WAREHOUSE", ROOT_USER_ID);
  const ekoUsername = `e2ewhneko${tag.toLowerCase()}${SUFFIX}`;
  await user(other, ekoUsername, `Eko WhNote ${tag} ${SUFFIX}`, "ROLE_WAREHOUSE_STAFF");

  const category = await api(root, "category.v1.CategoryService/CategoryCreate", { name: `E2E WhNote Cat ${tag} ${SUFFIX}` });
  const codePart = `WNP${tag}${SUFFIX}`;
  const created = (
    await api(root, "product.v1.ProductService/ProductCreate", { teamId: seller, productCodePart: codePart, name: `E2E ${codePart}`, categoryId: category.category.id })
  ).product;
  const product = { id: String(created.id), code: String(created.productCode || codePart), name: `E2E ${codePart}` };

  const account = String(
    (
      await api(root, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E WhNote Kas ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `WHN-${tag}-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id,
  );

  // Sari on the test's own page, in her selling team; Dedi on a page of his own, in his warehouse; Eko in his.
  await signIn(page, sariUsername, PASSWORD);
  await asTeam(page, seller);
  const door = await browser.newPage();
  await signIn(door, dediUsername, PASSWORD);
  await asTeam(door, warehouse);
  const eko = await browser.newPage();
  await signIn(eko, ekoUsername, PASSWORD);
  await asTeam(eko, other);

  const close = async () => {
    await root.close();
    await door.close();
    await eko.close();
  };

  return { root, door, eko, sari, sariName, dedi, dediName, seller, warehouse, other, rack, product, account, close };
}

type Ground = Awaited<ReturnType<typeof whNoteGround>>;

// Sari raises a restock of 2 × the product for Rp 20.000 with a note (the create form's Catatan — the timeline's first
// note, the selling team's) — `n` keeps its resi unique within the team.
async function raise(page: Page, g: Ground, n: number, note: string) {
  return (
    await api(page, `${SERVICE}/RestockRequestCreate`, {
      teamId: g.seller,
      warehouseId: g.warehouse,
      financeAccountId: g.account,
      receipt: `E2E-WHNOTE-${n}-${g.seller}-${SUFFIX}`,
      note,
      items: [{ productId: g.product.id, productCode: g.product.code, name: g.product.name, count: 2, total: 20_000 }],
    })
  ).request;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function detail(page: Page, teamId: string, id: string): Promise<any> {
  return (await api(page, `${SERVICE}/RestockRequestDetail`, { teamId, requestId: id })).request;
}

// One note as the server answers it (protojson: ids and times as strings, a false override left out).
type Note = { id: string; side: string; note: string; createdByUserId?: string; isOverride?: boolean; createdAtUnix: string };

const noteAdd = (who: Page, teamId: string, requestId: string, note: string) =>
  api(who, `${SERVICE}/RestockRequestNoteAdd`, { teamId, requestId, note }) as Promise<{ note: Note }>;

// The restock's notes, the last added first — the timeline's own read.
async function notesOf(who: Page, teamId: string, requestId: string): Promise<Note[]> {
  return (await api(who, `${SERVICE}/RestockRequestNoteList`, { teamId, requestId, page: { page: 1, limit: 50 } })).notes ?? [];
}

const sideAndText = (n: Note) => [n.side === WAREHOUSE_SIDE ? "warehouse" : "selling", n.note];

// The timeline draws exactly these notes, in this order (top first) — one list, both teams' notes on it.
async function expectOrder(timeline: Locator, notes: Note[]) {
  const items = timeline.getByTestId("restock-note-list").locator(ITEM);
  await expect(items).toHaveCount(notes.length);
  for (const [i, n] of notes.entries()) await expect(items.nth(i)).toHaveAttribute("data-testid", `restock-note-item-${n.id}`);
}

// a-timeline-reads-newest-first: a restock PAGE draws each page of notes NEWEST first by default (the server's page as it
// comes); its section's toggle turns it over — OLDEST first, as a chat, which is also the list's ⋯ Catatan popup's order
// (the-list-notes-dialog-adds-under-its-notes). Terima keeps the last added on top.
const chat = (newestFirst: Note[]) => [...newestFirst].reverse();

// One drawn note: its side (and its team's badge — 3 warehouse, 4 selling), its writer, its words.
async function expectNote(scope: Locator, n: Note, side: "selling" | "warehouse", by: string) {
  const tid = `restock-note-item-${n.id}`;
  const item = scope.getByTestId(tid);
  await expect(item).toHaveAttribute("data-side", side);
  await expect(item.getByTestId(`${tid}-side`).getByTestId(`team-type-badge-${side === "warehouse" ? 3 : 4}`)).toBeVisible();
  await expect(item.getByTestId(`${tid}-by`)).toContainText(by);
  await expect(item.getByTestId(`${tid}-text`)).toHaveText(n.note);
}

// A note's time as a NARROW timeline draws it — the list's ⋯ Catatan popup, Terima, a phone (lib/datetime.ts
// shortDateTime): Jakarta time, "1 Dec 22:15"; past the 6-month line (more than 183 Jakarta days from today —
// shared/table_date.ts, #397) "1 Dec 2025", no clock — formatted in the browser, in the page's language.
async function atText(page: Page, unix: string): Promise<string> {
  const past = pastHalfYear(jakartaDayOfMs(Number(unix) * 1000));
  return page.evaluate(
    ([u, pastLine]) => {
      const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "Asia/Jakarta",
      });
      const p = Object.fromEntries(fmt.formatToParts(new Date(Number(u) * 1000)).map((x) => [x.type, x.value]));
      return pastLine ? `${p.day} ${p.month} ${p.year}` : `${p.day} ${p.month} ${p.hour}:${p.minute}`;
    },
    [unix, past] as const,
  );
}

// A note's time as a restock PAGE's (wide) timeline draws it (a-note-is-a-grey-card-under-its-date-and-writer;
// lib/datetime.ts formatUnixDateTimeLong): Jakarta time, the month spelled out, the year always, the clock —
// "1 December 2026 22:15" — formatted in the browser, in the page's language.
async function atTextLong(page: Page, unix: string): Promise<string> {
  return page.evaluate((u) => {
    const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Jakarta",
    });
    const p = Object.fromEntries(fmt.formatToParts(new Date(Number(u) * 1000)).map((x) => [x.type, x.value]));
    return `${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}`;
  }, unix);
}

const nowUnix = () => Math.floor(Date.now() / 1000);

test.describe("the receiving warehouse writes its own note", () => {
  test.describe.configure({ timeout: 180_000 });

  test("Warehouse note: Dedi adds it on the warehouse's page — on top of Sari's on ONE timeline, with his name and WIB time, nothing to edit; Sari reads it on her page and in the list's Catatan; Terima reads both with no box", async ({
    browser,
    page,
  }) => {
    const g = await whNoteGround(browser, page, "A");
    const SELLING = "for the 12.12 sale";
    const W1 = "box corner crushed, contents fine";

    // GIVEN — Sari's ongoing restock, raised with her note: the timeline's one note, the selling team's, Sari its writer.
    const raised = await raise(page, g, 1, SELLING);
    const id = String(raised.id);
    const given = await notesOf(g.door, g.warehouse, id);
    expect(given.map(sideAndText)).toEqual([["selling", SELLING]]);
    expect(given[0].createdByUserId).toBe(g.sari);
    const sellers = given[0];

    // The warehouse's page: Catatan is the timeline with the add box over it — empty, 0/1000, Tambah Catatan off while
    // blank (spaces are blank) — and Sari's note on it under the selling team's badge. No Ubah on it.
    await g.door.goto(`/inventories/restock/${id}`);
    // The page draws ONE timeline — its Catatan section's.
    const timeline = g.door.getByTestId("restock-note-timeline");
    const box = timeline.getByTestId("restock-note-add");
    const input = box.getByTestId("restock-note-add-input");
    const submit = box.getByTestId("restock-note-add-submit");
    await expectOrder(timeline, [sellers]);
    await expectNote(timeline, sellers, "selling", g.sariName);
    await expect(input).toHaveValue("");
    await expect(box.getByTestId("restock-note-add-count")).toHaveText("0/1000");
    await expect(submit).toBeDisabled();
    await input.fill("   ");
    await expect(submit).toBeDisabled();
    await expect(timeline.getByRole("button", { name: EDIT })).toHaveCount(0);

    // WHEN — Dedi adds the warehouse's note from the box.
    const logsBefore = (await detail(g.door, g.warehouse, id)).logs.length;
    const before = nowUnix() - 5;
    await input.fill(W1);
    await expect(box.getByTestId("restock-note-add-count")).toHaveText(`${W1.length}/1000`);
    await expect(submit).toBeEnabled();
    // The toast is watched from BEFORE the click, so a quick one is not missed under load.
    const toast = g.door.getByText("Note added").waitFor({ state: "visible", timeout: 20_000 });
    await submit.click();
    await toast;

    // THEN — the box empties, off again; the server keeps it on the warehouse's side, Dedi its writer, stamped now, not an
    // override, ABOVE Sari's (the last added on top); the restock's status and trail untouched (an add writes no trail row).
    await expect(input).toHaveValue("");
    await expect(submit).toBeDisabled();
    const notes = await notesOf(g.door, g.warehouse, id);
    expect(notes.map(sideAndText)).toEqual([
      ["warehouse", W1],
      ["selling", SELLING],
    ]);
    const mine = notes[0];
    expect(mine.createdByUserId).toBe(g.dedi);
    expect(mine.isOverride ?? false).toBe(false);
    expect(Number(mine.createdAtUnix)).toBeGreaterThanOrEqual(before);
    expect(notes[1].id).toBe(sellers.id);
    const after = await detail(g.door, g.warehouse, id);
    expect(after.status).toBe("RESTOCK_REQUEST_STATUS_ONGOING");
    expect(after.logs).toHaveLength(logsBefore);

    // THEN — drawn on ONE timeline: Dedi's under the warehouse's badge with his name and WIB time, Sari's with hers — the
    // page reads newest first by default, so his sits on top of hers (a-timeline-reads-newest-first; as the server lists
    // them, above); and still so after a reload. Still nothing to edit.
    await expect(timeline).toHaveAttribute("data-order", "newest-first");
    await expectOrder(timeline, notes);
    await expectNote(timeline, mine, "warehouse", g.dediName);
    // a-note-is-a-grey-card-under-its-date-and-writer: the wide page spells the date out — still Jakarta time.
    await expect(timeline.getByTestId(`restock-note-item-${mine.id}-at`)).toHaveText(await atTextLong(g.door, mine.createdAtUnix));
    await expectNote(timeline, sellers, "selling", g.sariName);
    await g.door.reload();
    await expectOrder(timeline, notes);
    await expectNote(timeline, mine, "warehouse", g.dediName);
    await expect(timeline.getByRole("button", { name: EDIT })).toHaveCount(0);

    // THEN — Sari's page reads the same timeline: the warehouse's note with Dedi's name, her own with hers — newest first,
    // as every restock page — and offers her no Ubah on either.
    await page.goto(`/inventories/restock/${id}`);
    const hers = page.getByTestId("restock-note-timeline");
    await expectOrder(hers, notes);
    await expectNote(hers, mine, "warehouse", g.dediName);
    await expectNote(hers, sellers, "selling", g.sariName);
    await expect(hers.getByRole("button", { name: EDIT })).toHaveCount(0);

    // THEN — Sari's list, the row's ⋯ › Catatan: the same timeline, OLDEST first with the box under them — Dedi's, the
    // newest, at the foot (the-list-notes-dialog-adds-under-its-notes) — the same writers, nothing to edit; the popup is
    // narrow, so the short date — still Jakarta time.
    await page.goto("/inventories/restock");
    await page.getByTestId(`restock-actions-${id}`).click();
    await page.getByTestId(`restock-action-notes-${id}`).click();
    const dialog = page.getByTestId("restock-notes-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("restock-note-timeline")).toHaveAttribute("data-order", "oldest-first");
    await expectOrder(dialog.getByTestId("restock-note-timeline"), chat(notes));
    await expectNote(dialog, mine, "warehouse", g.dediName);
    await expect(dialog.getByTestId(`restock-note-item-${mine.id}-at`)).toHaveText(await atText(page, mine.createdAtUnix));
    await expectNote(dialog, sellers, "selling", g.sariName);
    await expect(dialog.getByRole("button", { name: EDIT })).toHaveCount(0);

    // THEN — Terima, where Dedi counts the box in: both notes READ under accept-notes, the last added on top — and no add
    // box there (no field, no Tambah Catatan).
    await g.door.goto(`/inventories/restock/${id}/accept`);
    const atDoor = g.door.getByTestId("accept-notes");
    await expectOrder(atDoor.getByTestId("restock-note-timeline"), notes);
    await expectNote(atDoor, mine, "warehouse", g.dediName);
    await expectNote(atDoor, sellers, "selling", g.sariName);
    await expect(atDoor.getByTestId("restock-note-add")).toHaveCount(0);
    await expect(atDoor.getByTestId("restock-note-add-input")).toHaveCount(0);
    await expect(atDoor.getByTestId("restock-note-add-open")).toHaveCount(0);

    await g.close();
  });

  test("Warehouse note: only the receiving warehouse adds on its side, in every status, from a phone's sheet too — a blank note, another warehouse and the seller are refused, root's add is an override with its badge", async ({
    browser,
    page,
  }) => {
    const g = await whNoteGround(browser, page, "B");

    const r1 = await raise(page, g, 1, "urgent");
    const id1 = String(r1.id);

    await test.step("ongoing, on a phone: Tambah Catatan opens the bottom sheet — Batal adds nothing, Simpan adds Dedi's note at the foot", async () => {
      // Signed in wide (the phone shell has no current-user), then the screen narrows.
      await g.door.setViewportSize(PHONE);
      await g.door.goto(`/inventories/restock/${id1}`);
      // the-phones-warehouse-restock-is-in-tabs: on a phone the page's sections are tabs, Produk first — Catatan is picked.
      await g.door.getByTestId("restock-detail-tab-note").click();
      const timeline = g.door.getByTestId("restock-note-timeline");
      // the-restock-pages-notes-sit-above-the-add-box: Tambah Catatan under the notes, at the tab's foot.
      const open = timeline.getByTestId("restock-note-add-open");
      await expect(open).toBeVisible();
      await expect(timeline).toHaveAttribute("data-add-at", "bottom");
      await expectOrder(timeline, await notesOf(g.door, g.warehouse, id1));
      // No field on the page itself — the box is the sheet.
      await expect(timeline.getByTestId("restock-note-add-input")).toHaveCount(0);

      await open.click();
      const sheet = g.door.getByTestId("restock-note-add-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet.getByTestId("restock-note-add-submit")).toBeDisabled();
      await sheet.getByTestId("restock-note-add-input").fill("thrown away");
      await sheet.getByTestId("restock-note-add-cancel").click();
      await expect(sheet).toBeHidden();
      expect((await notesOf(g.door, g.warehouse, id1)).map(sideAndText)).toEqual([["selling", "urgent"]]);

      await open.click();
      await expect(sheet).toBeVisible();
      await expect(sheet.getByTestId("restock-note-add-input")).toHaveValue("");
      await sheet.getByTestId("restock-note-add-input").fill("rack 3 is full, will go on rack 4");
      await expect(sheet.getByTestId("restock-note-add-submit")).toBeEnabled();
      await sheet.getByTestId("restock-note-add-submit").click();
      await expect(sheet).toBeHidden();

      const notes = await notesOf(g.door, g.warehouse, id1);
      expect(notes.map(sideAndText)).toEqual([
        ["warehouse", "rack 3 is full, will go on rack 4"],
        ["selling", "urgent"],
      ]);
      expect(notes[0].createdByUserId).toBe(g.dedi);
      // a-timeline-reads-newest-first: the page reads newest first by default — Dedi's, the newest, on top…
      await expect(timeline).toHaveAttribute("data-order", "newest-first");
      await expectOrder(timeline, notes);
      await expectNote(timeline, notes[0], "warehouse", g.dediName);
      // …and at the foot once the phone's date control, over the tab's card, is set to the oldest first.
      await g.door.getByTestId("restock-detail-note-sort-oldest").click();
      await expect(timeline).toHaveAttribute("data-order", "oldest-first");
      await expectOrder(timeline, chat(notes));
    });

    await test.step("a blank note, another warehouse, an unknown restock and Sari in the warehouse's name are refused — and add nothing", async () => {
      // Blank once trimmed: InvalidArgument.
      await expect(noteAdd(g.door, g.warehouse, id1, "   ")).rejects.toThrow(/: 400 /);
      // Eko is staff of ANOTHER warehouse — the restock is not his warehouse's: NotFound.
      await expect(noteAdd(g.eko, g.other, id1, "from the other warehouse")).rejects.toThrow(/: 404 /);
      // An unknown restock, asked by the receiving warehouse itself: NotFound.
      await expect(noteAdd(g.door, g.warehouse, "999999999", "no such restock")).rejects.toThrow(/: 404 /);
      // Sari holds no warehouse role: she cannot add on the warehouse's side (her own team's scope adds on the selling
      // side — the selling spec's).
      await expect(noteAdd(page, g.warehouse, id1, "from the seller")).rejects.toThrow(/: (403|404) /);

      expect(await notesOf(g.door, g.warehouse, id1)).toHaveLength(2);
    });

    await test.step("arrived: Dedi's add is kept on the warehouse's side, the restock still arrived", async () => {
      await api(g.root, `${SERVICE}/RestockRequestArrive`, { teamId: g.warehouse, requestId: id1 });
      const n = (await noteAdd(g.door, g.warehouse, id1, "arrived wet, dried on rack 4")).note;
      expect(n.side).toBe(WAREHOUSE_SIDE);
      expect(n.createdByUserId).toBe(g.dedi);
      expect((await detail(g.door, g.warehouse, id1)).status).toBe("RESTOCK_REQUEST_STATUS_ARRIVED");
    });

    await test.step("accepted: root, who holds no role in the warehouse, adds one — the warehouse's side, an override; Sari's page reads it at the foot with the by Root team badge", async () => {
      const d0 = await detail(g.door, g.warehouse, id1);
      await api(g.root, `${SERVICE}/RestockRequestAccept`, {
        teamId: g.warehouse,
        requestId: id1,
        lines: [{ itemId: d0.items[0].id, receivedCount: 2, placements: [{ placementId: g.rack, quantity: 2 }] }],
      });
      const n = (await noteAdd(g.root, g.warehouse, id1, "counted in whole by root")).note;
      expect(n.side).toBe(WAREHOUSE_SIDE);
      expect(n.createdByUserId).toBe(ROOT_USER_ID);
      expect(n.isOverride).toBe(true);
      expect((await detail(g.door, g.warehouse, id1)).status).toBe("RESTOCK_REQUEST_STATUS_ACCEPTED");

      // Sari's page: root's note the newest of the four — on top by default (a-timeline-reads-newest-first), at the foot
      // once the section's toggle turns the notes over, oldest first — under the warehouse's badge, its writer carrying
      // the "by Root team" badge — not Dedi's name.
      await page.goto(`/inventories/restock/${id1}`);
      const timeline = page.getByTestId("restock-note-timeline");
      const listed = await notesOf(page, g.seller, id1);
      const tid = `restock-note-item-${n.id}`;
      await expect(timeline).toHaveAttribute("data-order", "newest-first");
      await expectOrder(timeline, listed);
      await expect(timeline.locator(ITEM).first()).toHaveAttribute("data-testid", tid);
      await page.getByTestId("restock-detail-note-sort").click();
      await expect(timeline).toHaveAttribute("data-order", "oldest-first");
      await expectOrder(timeline, chat(listed));
      await expect(timeline.locator(ITEM).last()).toHaveAttribute("data-testid", tid);
      await expect(timeline.getByTestId(tid)).toHaveAttribute("data-side", "warehouse");
      await expect(timeline.getByTestId(`${tid}-text`)).toHaveText("counted in whole by root");
      await expect(timeline.getByTestId(`${tid}-by`).getByTestId("root-team-badge")).toBeVisible();
      await expect(timeline.getByTestId(`${tid}-by`)).not.toContainText(g.dediName);
    });

    await test.step("cancelled and lost restocks take a note too — the server refuses no status today", async () => {
      const r2 = await raise(page, g, 2, "");
      const id2 = String(r2.id);
      await api(page, `${SERVICE}/RestockRequestCancel`, { teamId: g.seller, requestId: id2, moneyReturned: false });
      const c = (await noteAdd(g.door, g.warehouse, id2, "never came, supplier called it off")).note;
      expect(c.side).toBe(WAREHOUSE_SIDE);
      expect((await detail(g.door, g.warehouse, id2)).status).toBe("RESTOCK_REQUEST_STATUS_CANCELLED");
      expect((await notesOf(g.door, g.warehouse, id2)).map(sideAndText)).toEqual([["warehouse", "never came, supplier called it off"]]);

      const r3 = await raise(page, g, 3, "");
      const id3 = String(r3.id);
      await api(page, `${SERVICE}/RestockRequestMarkLost`, { teamId: g.seller, requestId: id3, description: "the courier lost it" });
      const l = (await noteAdd(g.door, g.warehouse, id3, "no box reached our door")).note;
      expect(l.side).toBe(WAREHOUSE_SIDE);
      expect(l.createdByUserId).toBe(g.dedi);
      expect((await detail(g.door, g.warehouse, id3)).status).toBe("RESTOCK_REQUEST_STATUS_LOST");
    });

    await g.close();
  });
});
