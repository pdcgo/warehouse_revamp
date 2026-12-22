import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { SUFFIX, api } from "../shared/restock_helpers";

// A RESTOCK'S NOTES ARE ONE TIMELINE, ADDED TO AND NEVER EDITED — the selling team's side, end to end, on the real server
// and Postgres (backlog #210).
//
//   a-restocks-notes-are-a-timeline-added-to-never-edited (docs/business/inventory/restock_decision.md, the owner's own
//     instruction, 2026-12-01) — a restock has any number of notes, each ADDED once and never edited. The restock page's
//     Catatan section and the list's ⋯ Catatan popup read them as ONE timeline, the last added on top, each under its
//     team's badge with its writer and its WIB time, and the box over it adds one: n/1000, Add Note off while blank; saved
//     → a toast, the box empties, the new note on top. No Ubah anywhere. Every status takes a note, cancelled and lost
//     included. An add writes no Riwayat row — the timeline is its own history. The raise's note is the first note;
//   who sees the box — every reader of the restock but a monitoring team (useCanWrite, the old Ubah's gate, moved);
//   an-override-shows-a-platform-badge (docs/business/user/context_decision.md) — a note root adds from outside the team
//     carries the "by Root team" badge; FIVE NOTES A PAGE (the same decision, 🔄 owner: "make note limit 5", 2026-12-02,
//     #236) — past 5 the pager shows (‹ [1] [2] › on the restock page, one number in the list's popup); 5 or fewer, none;
//   the-restock-pages-notes-sit-above-the-add-box (docs/technical/frontend/restock_decision.md) — on a restock PAGE the
//     box is under the notes; a-timeline-reads-newest-first (docs/technical/frontend/context_decision.md) — a page draws
//     its notes newest first by default (page 1 is still the newest five), its section's toggle turns each page over,
//     oldest first, as the chat of the-restock-pages-notes-read-like-a-chat; the-list-notes-dialog-adds-under-its-notes —
//     the list's ⋯ Catatan popup reads OLDEST first with the box under them, and has no Tutup (its × closes it).
//
// The selling team is SARI's — root holds no role in it, so a note root adds there is an override. Every test seeds its
// own ground: a scratch team of root's (where Sari's account is made), Sari's selling team, root's warehouse and rack, one
// product and a paying account.
//
// ⚠ NOT PINNED: a note whose writer was never recorded (writer 0, "writer not recorded") — only the migration of notes
// written before 00050 made one; no raise or add can (the RestockNoteTimeline stories pin it), nor the phone's bottom
// sheet. The create FORM's note landing as the restock's first note is proven through the form in
// restock_root_team_wants_to_raise_for_a_seller.spec.ts; here the raise is the API's (the same RestockRequestCreate).

const PASSWORD = "e2e-note-pass-1";
const SERVICE = "inventory.v1.RestockRequestService";
const SELLING = "RESTOCK_NOTE_SIDE_SELLING";

type Note = { id: string; side: string; note: string; createdByUserId?: string; isOverride?: boolean; createdAtUnix: string };

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function asTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// Root on a page of its own (`root`), Sari on the test's `page`, working in her selling team.
async function noteGround(browser: Browser, page: Page, tag: string) {
  const root = await browser.newPage();
  await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string, ownerUserId: string) =>
    String((await api(root, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId })).team.id);

  // TeamCreate names an EXISTING person as the owner, so Sari's account is made first, in a scratch team of root's.
  const scratch = await team(`E2E Note Scratch ${tag} ${SUFFIX}`, `NX${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_SELLING", ROOT_USER_ID);
  const sariUsername = `e2enote${tag.toLowerCase()}${SUFFIX}`;
  const sariName = `Sari Note ${tag} ${SUFFIX}`;
  const sari = String(
    (
      await api(root, "user.v1.UserService/CreateUser", {
        teamId: scratch,
        username: sariUsername,
        password: PASSWORD,
        name: sariName,
        role: "ROLE_SELLING_ADMIN",
      })
    ).user.id,
  );

  const seller = await team(`E2E Note Seller ${tag} ${SUFFIX}`, `NS${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_SELLING", sari);
  const warehouse = await team(`E2E Note Warehouse ${tag} ${SUFFIX}`, `NW${tag}${SUFFIX}`.slice(0, 10), "TEAM_TYPE_WAREHOUSE", ROOT_USER_ID);
  const rack = String(
    (await api(root, "inventory.v1.RackService/RackCreate", { teamId: warehouse, code: `note-${tag.toLowerCase()}-${SUFFIX}`, name: "E2E note shelf" }))
      .rack.id,
  );

  const category = await api(root, "category.v1.CategoryService/CategoryCreate", { name: `E2E Note Cat ${tag} ${SUFFIX}` });
  const codePart = `NP${tag}${SUFFIX}`;
  const created = (
    await api(root, "product.v1.ProductService/ProductCreate", {
      teamId: seller,
      productCodePart: codePart,
      name: `E2E ${codePart}`,
      categoryId: category.category.id,
    })
  ).product;
  const product = { id: String(created.id), code: String(created.productCode || codePart), name: `E2E ${codePart}` };

  const account = String(
    (
      await api(root, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E Note Kas ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `NOTE-${tag}-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id,
  );

  // Sari signs in on the test's own page, in her selling team.
  await signIn(page, sariUsername, PASSWORD);
  await asTeam(page, seller);

  return { root, sari, sariName, seller, warehouse, rack, product, account };
}

type Ground = Awaited<ReturnType<typeof noteGround>>;

// Sari raises a restock of 2 × the product for Rp 20.000 — `n` keeps its resi unique within the team.
async function raise(page: Page, g: Ground, n: number, note: string) {
  return (
    await api(page, `${SERVICE}/RestockRequestCreate`, {
      teamId: g.seller,
      warehouseId: g.warehouse,
      financeAccountId: g.account,
      receipt: `E2E-NOTE-${n}-${g.seller}-${SUFFIX}`,
      note,
      items: [{ productId: g.product.id, productCode: g.product.code, name: g.product.name, count: 2, total: 20_000 }],
    })
  ).request;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function detail(page: Page, g: Ground, id: string): Promise<any> {
  return (await api(page, `${SERVICE}/RestockRequestDetail`, { teamId: g.seller, requestId: id })).request;
}

// A colleague's edit of the line (`who`'s, from its own page): `count` units at Rp 10.000 each, the note sent back as given.
async function lineEdit(who: Page, g: Ground, raised: { id: string; receipt: string }, count: number, note: string) {
  await api(who, `${SERVICE}/RestockRequestUpdate`, {
    teamId: g.seller,
    requestId: raised.id,
    warehouseId: g.warehouse,
    financeAccountId: g.account,
    receipt: raised.receipt,
    note,
    items: [{ productId: g.product.id, productCode: g.product.code, name: g.product.name, count, total: count * 10_000 }],
  });
}

// The restock's notes as the server lists them, the last added first.
async function notesOf(page: Page, teamId: string, requestId: string): Promise<Note[]> {
  return (await api(page, `${SERVICE}/RestockRequestNoteList`, { teamId, requestId, page: { page: 1, limit: 10 } })).notes ?? [];
}

// One note added through the API, scoped to `teamId` — the side is the server's, from that team.
async function addNote(who: Page, teamId: string, requestId: string, note: string): Promise<Note> {
  return (await api(who, `${SERVICE}/RestockRequestNoteAdd`, { teamId, requestId, note })).note;
}

// A note's date and WIB clock as a restock PAGE's (wide) timeline draws it ("1 December 2026 14:05"), from its stored
// time — a-note-is-a-grey-card-under-its-date-and-writer: the wide page spells the date out. The runner's clock is UTC,
// so a time drawn on the viewer's clock fails this.
function wib(unix: string): RegExp {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Jakarta",
    })
      .formatToParts(new Date(Number(unix) * 1000))
      .map((x) => [x.type, x.value]),
  );
  return new RegExp(`^${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}$`);
}

// a-timeline-reads-newest-first: a restock PAGE draws each page of notes NEWEST first by default (the server's page as
// it comes); its section's toggle turns it over — OLDEST first, as a chat, which is also the list's ⋯ Catatan popup's
// order (the-list-notes-dialog-adds-under-its-notes).
const chat = (newestFirst: string[]) => [...newestFirst].reverse();

// The restock page's Catatan date toggle (DateSortToggle) — a desktop's one button, a tap turns the order over.
const noteSort = (page: Page) => page.getByTestId("restock-detail-note-sort");

// a-timeline-step-is-headed-by-its-date-and-person: each looked-up writer's name is a button opening their card — every
// OTHER button of a timeline.
const otherButtons = (page: Page, scope: Locator) =>
  scope.getByRole("button").and(page.locator(":not([data-testid$='-by-open'])"));

// One note on the screen, by its id: the item (data-side), its team badge, writer, time and words.
function noteOn(scope: Locator, id: string) {
  const t = `restock-note-item-${id}`;
  return {
    item: scope.getByTestId(t),
    side: scope.getByTestId(`${t}-side`),
    by: scope.getByTestId(`${t}-by`),
    at: scope.getByTestId(`${t}-at`),
    text: scope.getByTestId(`${t}-text`),
  };
}

// A timeline's notes' words, top to bottom.
const texts = (scope: Locator) => scope.locator("[data-testid^='restock-note-item-'][data-testid$='-text']");

const toast = (page: Page, text: string) => page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: text });

test.describe("a restock's notes: the selling team adds to one timeline, and edits none", () => {
  test.describe.configure({ timeout: 120_000 });

  test("Selling notes: on an ONGOING restock's page Sari adds a note — sent alone (a colleague's line edit kept), on top with its side, writer and WIB time, the raise's note under it, no trail row; nothing edits; the warehouse reads the same", async ({
    browser,
    page,
  }) => {
    const g = await noteGround(browser, page, "A");
    const N1 = "for the 12.12 sale";
    const N2 = "box came early, sell it first";

    // GIVEN — Sari raises a restock of 2 units with a note: the raise's note is the restock's FIRST note, on the selling
    // side, Sari its writer.
    const raised = await raise(page, g, 1, N1);
    const id = String(raised.id);
    const listed = await notesOf(page, g.seller, id);
    expect(listed).toHaveLength(1);
    const first = listed[0]!;
    expect(first).toMatchObject({ note: N1, side: SELLING, createdByUserId: g.sari });

    // The page's Catatan section reads it: one note under the Selling badge, Sari's name, its WIB time, its words.
    await page.goto(`/inventories/restock/${id}`);
    const timeline = page.getByTestId("restock-note-timeline");
    const n1 = noteOn(timeline, first.id);
    await expect(n1.item).toHaveAttribute("data-side", "selling");
    await expect(n1.side).toHaveText("Selling");
    await expect(n1.by).toContainText(g.sariName);
    await expect(n1.by.getByTestId("root-team-badge")).toHaveCount(0);
    await expect(n1.at).toHaveText(wib(first.createdAtUnix));
    await expect(n1.text).toHaveText(N1);

    // NO EDIT ANYWHERE (no Ubah): besides each writer's name (it opens their card), the timeline's one button is the box's
    // Add Note, its one field the box's.
    await expect(otherButtons(page, timeline)).toHaveText(["Add Note"]);
    await expect(timeline.getByRole("button")).toHaveCount(2);
    await expect(timeline.getByRole("textbox")).toHaveCount(1);

    // The box: empty, 0/1000, Add Note off — and still off for a blank note.
    const box = timeline.getByTestId("restock-note-add");
    const input = box.getByTestId("restock-note-add-input");
    const count = box.getByTestId("restock-note-add-count");
    const submit = box.getByTestId("restock-note-add-submit");
    await expect(count).toHaveText("0/1000");
    await expect(submit).toBeDisabled();
    await input.fill("   ");
    await expect(submit).toBeDisabled();

    // WHEN — Sari types her note; meanwhile a colleague (root, from its own page) changes the line to 3, sending the stored
    // note back; she adds hers.
    await input.fill(N2);
    await expect(count).toHaveText(`${N2.length}/1000`);
    await expect(submit).toBeEnabled();
    await lineEdit(g.root, g, raised, 3, N1);
    const trail = (await detail(page, g, id)).logs.length;
    const writes: string[] = [];
    page.on("request", (r) => {
      const m = r.url().match(/RestockRequestService\/(RestockRequest(?:NoteAdd|NoteSet|WarehouseNoteSet|Update))$/);
      if (m) writes.push(m[1]!);
    });
    await submit.click();

    // THEN — a toast, the box emptied, the new note on top, the raise's under it (a-timeline-reads-newest-first: the page
    // reads newest first by default — as the server lists it, below). The section's toggle turns it over: the oldest
    // first, the new note at the foot, right over the box.
    await expect(toast(page, "Note added")).toBeVisible();
    await expect(input).toHaveValue("");
    await expect(count).toHaveText("0/1000");
    await expect(timeline).toHaveAttribute("data-order", "newest-first");
    await expect(texts(timeline)).toHaveText([N2, N1]);
    await noteSort(page).click();
    await expect(timeline).toHaveAttribute("data-order", "oldest-first");
    await expect(texts(timeline)).toHaveText(chat([N2, N1]));

    // THEN — the add went ALONE: one NoteAdd, no update. The colleague's line edit is kept, the restock still on its way,
    // and the trail has no new row — the timeline is its own history.
    expect(writes).toEqual(["RestockRequestNoteAdd"]);
    const after = await detail(page, g, id);
    expect(after.status).toBe("RESTOCK_REQUEST_STATUS_ONGOING");
    expect(after.items).toHaveLength(1);
    expect(after.items[0].count).toBe("3");
    expect(Number(after.items[0].total)).toBe(30_000);
    expect(after.logs).toHaveLength(trail);

    // THEN — stored on the selling side, Sari its writer, no override; drawn under its badge with her name and its WIB time.
    const added = (await notesOf(page, g.seller, id))[0]!;
    expect(added).toMatchObject({ note: N2, side: SELLING, createdByUserId: g.sari });
    expect(added.isOverride ?? false).toBe(false);
    const n2 = noteOn(timeline, added.id);
    await expect(n2.item).toHaveAttribute("data-side", "selling");
    await expect(n2.side).toHaveText("Selling");
    await expect(n2.by).toContainText(g.sariName);
    await expect(n2.by.getByTestId("root-team-badge")).toHaveCount(0);
    await expect(n2.at).toHaveText(wib(added.createdAtUnix));
    await expect(n2.text).toHaveText(N2);

    // …and kept: read back after a reload — newest first again (a-timeline-reads-newest-first: no order is remembered).
    await page.reload();
    await expect(timeline).toHaveAttribute("data-order", "newest-first");
    await expect(texts(timeline)).toHaveText([N2, N1]);

    // THEN — the receiving warehouse's page (root, its owner — a member, not a monitor) reads the same timeline: Sari's
    // notes under the Selling badge, her name. It has the box too — it adds on its OWN side
    // (restock_warehouse_wants_to_write_its_note.spec.ts) — and nothing of the seller's is editable from there.
    await asTeam(g.root, g.warehouse);
    await g.root.goto(`/inventories/restock/${id}`);
    const read = g.root.getByTestId("restock-note-timeline");
    await expect(texts(read)).toHaveText([N2, N1]);
    const seen = noteOn(read, added.id);
    await expect(seen.item).toHaveAttribute("data-side", "selling");
    await expect(seen.side).toHaveText("Selling");
    await expect(seen.by).toContainText(g.sariName);
    await expect(read.getByTestId("restock-note-add")).toBeVisible();
    await expect(otherButtons(g.root, read)).toHaveText(["Add Note"]);

    await g.root.close();
  });

  test("Selling notes: on an ACCEPTED restock — root's note carries the Root team badge; Sari adds hers from the list's ⋯ Catatan, in place, on top; Close closes it", async ({
    browser,
    page,
  }) => {
    const g = await noteGround(browser, page, "B");
    const N1 = "urgent";
    const N2 = "checked by root";
    const N3 = "sold out already, raise again next week";

    // GIVEN — Sari's restock, counted in whole at the warehouse (accepted).
    const raised = await raise(page, g, 1, N1);
    const id = String(raised.id);
    await api(g.root, `${SERVICE}/RestockRequestAccept`, {
      teamId: g.warehouse,
      requestId: id,
      lines: [{ itemId: raised.items[0].id, receivedCount: 2, placements: [{ placementId: g.rack, quantity: 2 }] }],
    });

    // WHEN — root, who holds no role in Sari's team, adds a note there: the selling side, root its writer, an override.
    const byRoot = await addNote(g.root, g.seller, id, N2);
    expect(byRoot).toMatchObject({ note: N2, side: SELLING, createdByUserId: ROOT_USER_ID, isOverride: true });

    // THEN — Sari's list, the row's ⋯ › Catatan: the restock's notes, OLDEST first with the box under them
    // (the-list-notes-dialog-adds-under-its-notes) — root's, the newest, at the foot — its writer carrying the
    // "by Root team" badge and not Sari's name.
    await page.goto("/inventories/restock");
    await page.getByTestId(`restock-actions-${id}`).click();
    await page.getByTestId(`restock-action-notes-${id}`).click();
    const dialog = page.getByTestId("restock-notes-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("restock-notes-reference")).toHaveText(raised.receipt);
    await expect(dialog.getByTestId("restock-note-timeline")).toHaveAttribute("data-order", "oldest-first");
    await expect(dialog.getByTestId("restock-note-timeline")).toHaveAttribute("data-add-at", "bottom");
    await expect(texts(dialog)).toHaveText(chat([N2, N1]));
    const root = noteOn(dialog, byRoot.id);
    await expect(root.item).toHaveAttribute("data-side", "selling");
    await expect(root.by.getByTestId("root-team-badge")).toHaveText("by Root team");
    await expect(root.by).not.toContainText(g.sariName);

    // WHEN — Sari adds hers in the dialog, the restock long accepted.
    const input = dialog.getByTestId("restock-note-add-input");
    await input.fill(N3);
    await dialog.getByTestId("restock-note-add-submit").click();

    // THEN — added IN PLACE: a toast, the box empty, the dialog still open with her note at the foot, right over the box
    // (the-list-notes-dialog-adds-under-its-notes: the popup reads oldest first) — her name, no badge — and root's note
    // unchanged over it.
    await expect(toast(page, "Note added")).toBeVisible();
    await expect(input).toHaveValue("");
    await expect(dialog).toBeVisible();
    await expect(texts(dialog)).toHaveText(chat([N3, N2, N1]));
    const hers = (await notesOf(page, g.seller, id))[0]!;
    expect(hers).toMatchObject({ note: N3, side: SELLING, createdByUserId: g.sari });
    const sari = noteOn(dialog, hers.id);
    await expect(sari.by).toContainText(g.sariName);
    await expect(sari.by.getByTestId("root-team-badge")).toHaveCount(0);
    await expect(root.by.getByTestId("root-team-badge")).toBeVisible();
    expect((await detail(page, g, id)).status).toBe("RESTOCK_REQUEST_STATUS_ACCEPTED");

    // Close closes it — its × (the-list-notes-dialog-adds-under-its-notes took the Tutup button away; the × is the door).
    await expect(page.getByTestId("restock-notes-close")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).toBeHidden();

    await g.root.close();
  });

  test("Selling notes: every status takes an add — none yet reads No notes yet., a cancelled restock's page adds its first; lost and arrived take one too; a line edit adds none; a blank note and an unknown restock are refused", async ({
    browser,
    page,
  }) => {
    const g = await noteGround(browser, page, "C");
    const CALLED_OFF = "called off, supplier out of stock";

    // A raise with no note starts an empty timeline.
    const r1 = await raise(page, g, 1, "");
    const id1 = String(r1.id);
    expect(await notesOf(page, g.seller, id1)).toEqual([]);

    await test.step("a line edit (root's, while ongoing) sending the note back adds no note", async () => {
      await lineEdit(g.root, g, r1, 3, "");
      expect((await detail(page, g, id1)).items[0].count).toBe("3");
      expect(await notesOf(page, g.seller, id1)).toEqual([]);
    });

    await test.step("cancelled: the page reads No notes yet. and still offers the box; Sari's note becomes the first", async () => {
      await api(page, `${SERVICE}/RestockRequestCancel`, { teamId: g.seller, requestId: id1, moneyReturned: false });
      await page.goto(`/inventories/restock/${id1}`);
      const timeline = page.getByTestId("restock-note-timeline");
      // an-empty-list-shows-a-hint: the empty timeline says so, then — to who may add — what a note is for.
      await expect(timeline.getByTestId("restock-note-empty")).toHaveText(
        /^No notes yet\.\s*Write what should be known about this delivery\. The selling team and the warehouse both read it\.$/,
      );
      await expect(timeline.getByTestId("restock-note-list")).toHaveCount(0);

      await timeline.getByTestId("restock-note-add-input").fill(CALLED_OFF);
      await timeline.getByTestId("restock-note-add-submit").click();
      await expect(texts(timeline)).toHaveText([CALLED_OFF]);
      await expect(timeline.getByTestId("restock-note-empty")).toHaveCount(0);

      expect((await detail(page, g, id1)).status).toBe("RESTOCK_REQUEST_STATUS_CANCELLED");
      const notes = await notesOf(page, g.seller, id1);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ note: CALLED_OFF, side: SELLING, createdByUserId: g.sari });
    });

    await test.step("lost: an add is kept, on top of the raise's note", async () => {
      const id2 = String((await raise(page, g, 2, "before it went missing")).id);
      await api(page, `${SERVICE}/RestockRequestMarkLost`, { teamId: g.seller, requestId: id2, description: "the courier lost it" });
      const added = await addNote(page, g.seller, id2, "claim filed with the courier");
      expect(added).toMatchObject({ side: SELLING, createdByUserId: g.sari });
      expect((await detail(page, g, id2)).status).toBe("RESTOCK_REQUEST_STATUS_LOST");
      expect((await notesOf(page, g.seller, id2)).map((n) => n.note)).toEqual(["claim filed with the courier", "before it went missing"]);
    });

    await test.step("arrived: an add is kept", async () => {
      const id3 = String((await raise(page, g, 3, "")).id);
      await api(g.root, `${SERVICE}/RestockRequestArrive`, { teamId: g.warehouse, requestId: id3 });
      await addNote(page, g.seller, id3, "box arrived, count it today");
      expect((await detail(page, g, id3)).status).toBe("RESTOCK_REQUEST_STATUS_ARRIVED");
      expect((await notesOf(page, g.seller, id3)).map((n) => n.note)).toEqual(["box arrived, count it today"]);
    });

    await test.step("a blank note (invalid_argument) and an unknown restock (NotFound) are refused, and add nothing", async () => {
      await expect(addNote(page, g.seller, id1, "   ")).rejects.toThrow(/: 400 /);
      await expect(addNote(page, g.seller, "999999999", "no such restock")).rejects.toThrow(/: 404 /);
      expect((await notesOf(page, g.seller, id1)).map((n) => n.note)).toEqual([CALLED_OFF]);
    });

    await g.root.close();
  });

  test("regression: FIVE notes a page (#236) — exactly 5 notes draw no pager; 7 show the newest 5 and ‹ [1] [2] ›, › opens the other 2, ‹ comes back; the list's ⋯ Catatan pages them under one number", async ({
    browser,
    page,
  }) => {
    const g = await noteGround(browser, page, "D");
    // The notes in the order they are added — the raise's first, the rest Sari's adds through the API (the selling side).
    const said = Array.from({ length: 7 }, (_, i) => `paged note ${i + 1} of 7`);
    const newestFirst = (k: number) => said.slice(0, k).reverse();
    const top5 = newestFirst(7).slice(0, 5); // notes 7 … 3 — page 1
    const rest = newestFirst(7).slice(5); // notes 2, 1 — page 2

    const raised = await raise(page, g, 1, said[0]!);
    const id = String(raised.id);
    for (const n of said.slice(1, 5)) await addNote(page, g.seller, id, n);

    await test.step("exactly 5 notes: the restock's page shows all five, oldest first (the newest at the foot), and draws no pager", async () => {
      expect((await notesOf(page, g.seller, id)).map((n) => n.note)).toEqual(newestFirst(5));
      await page.goto(`/inventories/restock/${id}`);
      const timeline = page.getByTestId("restock-note-timeline");
      // a-timeline-reads-newest-first: the page reads newest first by default — the server's page as it comes…
      await expect(timeline).toHaveAttribute("data-order", "newest-first");
      await expect(texts(timeline)).toHaveText(newestFirst(5));
      await expect(timeline.getByTestId("restock-note-pager")).toHaveCount(0);
      // …and its section's toggle turns it over: oldest first, the newest at the foot — still no pager.
      await noteSort(page).click();
      await expect(timeline).toHaveAttribute("data-order", "oldest-first");
      await expect(texts(timeline)).toHaveText(chat(newestFirst(5)));
      await expect(timeline.getByTestId("restock-note-pager")).toHaveCount(0);
    });

    await test.step("7 notes: the page shows the newest 5 and ‹ [1] [2] ›; › opens the other 2; ‹ comes back to the newest 5", async () => {
      for (const n of said.slice(5)) await addNote(page, g.seller, id, n);
      expect((await notesOf(page, g.seller, id)).map((n) => n.note)).toEqual(newestFirst(7));
      await page.reload();
      const timeline = page.getByTestId("restock-note-timeline");
      const pager = timeline.getByTestId("restock-note-pager");
      // a-timeline-reads-newest-first: page 1 is the newest five, drawn newest first (the reload is back to the default —
      // the order is not remembered).
      await expect(timeline).toHaveAttribute("data-order", "newest-first");
      await expect(texts(timeline)).toHaveText(top5);
      await expect(pager).toBeVisible();
      await expect(pager.getByTestId("restock-note-pager-page-1")).toHaveAttribute("aria-current", "page");
      await expect(pager.getByTestId("restock-note-pager-page-2")).toBeVisible();
      await expect(pager.getByTestId("restock-note-pager-page-3")).toHaveCount(0);
      await expect(pager.getByTestId("restock-note-pager-prev")).toBeDisabled();

      await pager.getByTestId("restock-note-pager-next").click();
      await expect(texts(timeline)).toHaveText(rest);
      await expect(pager.getByTestId("restock-note-pager-page-2")).toHaveAttribute("aria-current", "page");
      await expect(pager.getByTestId("restock-note-pager-next")).toBeDisabled();

      await pager.getByTestId("restock-note-pager-prev").click();
      await expect(texts(timeline)).toHaveText(top5);
      await expect(pager.getByTestId("restock-note-pager-page-1")).toHaveAttribute("aria-current", "page");

      // Turned over by the section's toggle, the pages are still the server's — page 1 the newest five, page 2 the other
      // two — each drawn oldest first (a-timeline-reads-newest-first: each page drawn in the order picked).
      await noteSort(page).click();
      await expect(timeline).toHaveAttribute("data-order", "oldest-first");
      await expect(texts(timeline)).toHaveText(chat(top5));
      await pager.getByTestId("restock-note-pager-next").click();
      await expect(texts(timeline)).toHaveText(chat(rest));
      await expect(pager.getByTestId("restock-note-pager-page-2")).toHaveAttribute("aria-current", "page");
      await pager.getByTestId("restock-note-pager-prev").click();
      await expect(texts(timeline)).toHaveText(chat(top5));
      await expect(pager.getByTestId("restock-note-pager-page-1")).toHaveAttribute("aria-current", "page");
    });

    await test.step("the list's ⋯ Catatan: the same newest 5 under ONE number ‹ [1] › — › shows [2] and the other 2, ‹ comes back", async () => {
      await page.goto("/inventories/restock");
      await page.getByTestId(`restock-actions-${id}`).click();
      await page.getByTestId(`restock-action-notes-${id}`).click();
      const dialog = page.getByTestId("restock-notes-dialog");
      await expect(dialog).toBeVisible();
      const pager = dialog.getByTestId("restock-note-pager");
      // the-list-notes-dialog-adds-under-its-notes: the popup reads oldest first — each of the server's pages turned over.
      await expect(dialog.getByTestId("restock-note-timeline")).toHaveAttribute("data-order", "oldest-first");
      await expect(texts(dialog)).toHaveText(chat(top5));
      await expect(pager.getByTestId("restock-note-pager-page-1")).toHaveAttribute("aria-current", "page");
      await expect(pager.getByTestId("restock-note-pager-page-2")).toHaveCount(0);

      await pager.getByTestId("restock-note-pager-next").click();
      await expect(texts(dialog)).toHaveText(chat(rest));
      await expect(pager.getByTestId("restock-note-pager-page-2")).toHaveAttribute("aria-current", "page");
      await expect(pager.getByTestId("restock-note-pager-page-1")).toHaveCount(0);

      await pager.getByTestId("restock-note-pager-prev").click();
      await expect(texts(dialog)).toHaveText(chat(top5));
      await expect(pager.getByTestId("restock-note-pager-page-1")).toHaveAttribute("aria-current", "page");
    });

    await g.root.close();
  });
});
