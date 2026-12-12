import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../.storybook/sessionScenario";
import { foundRequestFixtures } from "../../../.storybook/foundRequestFixtures";
import { foundRequestsNoneWaiting, resetFoundRequestStub, withFoundFromLostOrder } from "../../../.storybook/foundRequestStub";
import { moveTheClock } from "../../../.storybook/heldClock";
import { type HeldRpc, callsOf, holdRpc } from "../../../.storybook/holdRpc";
import { productClient, teamClient, userClient } from "../../api/clients";
import { FoundRequestStatus } from "../../gen/warehouse/inventory/v1/found_request_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { escapeFrom, layerHears } from "../../components/chrome/layerStory";
import { pickRowMenuItem, rightClickRow } from "../../components/chrome/rowMenuStory";
import { formatUnixDateTime } from "../../lib/datetime";
import { FoundRequestsPage } from "./index";

// FOUND STOCK — the approval list of an-adjust-found-waits-for-the-owner-or-admin. foundRequestStub.ts plays the
// server's rules (inventory_v1/found_request_*.go). A TABLE, one request a row, its note and its posting lines behind a
// click on the row (the-found-list-is-a-table).
//
// Gudang Pusat (11). The signed-in person is Ani, the warehouse Admin here (foundRequestFixtures.ts):
//
//   #302  Minyak ×1 on B-02-1           reported by ANI — she may not approve it (nobody-finalizes-their-own-count),
//                                       and may withdraw it (the-reporter-may-withdraw-their-found)
//   #301  Beras ×4 on B-02-1            claims loss #91 (2 @ 62.000) then #95 (1 @ 65.000), mints 1 @ 65.000
//   #303  Gula Pasir ×2 on A-01-2       stock count #15 holds it there — not yet
//   history: #290 approved (transaction #4810), #288 withdrawn by Ani, #286 settled by count #12, #285 rejected

const Routed = routedPage(
  [
    {
      path: "/inventories/found-stock",
      element: (
        <>
          <FoundRequestsPage />
          <LocationProbe />
        </>
      ),
    },
  ],
  "/inventories/found-stock",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, first = "found-request-301") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  return canvas;
}

const row = (canvas: ReturnType<typeof within>, id: string) => within(canvas.getByTestId(`found-request-${id}`));

/** Picks an item of a row's right-click menu (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). */
async function pickFromRowMenu(canvas: ReturnType<typeof within>, id: string, itemTestId: string) {
  const { menu } = await rightClickRow(canvas.getByTestId(`found-request-${id}`), `found-request-row-menu-${id}`);
  await pickRowMenuItem(menu, itemTestId);
}

const rowIds = (canvas: ReturnType<typeof within>) =>
  within(canvas.getByTestId("found-requests-list"))
    .getAllByTestId(/^found-request-\d+$/)
    .map((el) => el.dataset.testid);

/** Opens a request's Rincian by clicking its row — a dialog on a desktop, a sheet on a phone. */
async function openDetail(canvas: ReturnType<typeof within>, id: string) {
  await userEvent.click(canvas.getByTestId(`found-request-${id}`));
  const detail = await screen.findByTestId("found-detail");
  await waitFor(() => expect(detail).toBeVisible());
  return within(detail);
}

// ONE REQUEST A ROW (the-found-list-is-a-table) — the reference with its status under it, the product with its picture
// and code, whose goods, what was found where, who reported it, and what approving it would post; Setujui and Tolak at
// its end. Two lines a row, not a card that opened everything (owner: *"desainnya kok gemuk begini"*).
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Newest report first.
    await expect(rowIds(canvas)).toEqual(["found-request-302", "found-request-301", "found-request-303"]);

    const beras = row(canvas, "301");
    // THE PRODUCT AS EVERY LIST SHOWS ONE (the-found-list-follows-the-screen-rules) — its picture, its name, its code to
    // copy; whose goods they are as the small avatar and the name, no type badge (a-team-of-a-known-type-shows-no-badge).
    const product = beras.getByTestId("product-list-item-74");
    await expect(product).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(beras.getByTestId("product-list-item-sku-74")).toHaveTextContent("SKU-BERAS-5K");
    await waitFor(() => expect(within(product).getByRole("img")).toHaveAttribute("src", expect.stringMatching(/^data:image/)));
    const owner = beras.getByTestId("found-request-owner-301");
    await waitFor(() => expect(owner).toHaveTextContent("Toko Melati"));
    await expect(owner).not.toHaveTextContent("Selling");

    await expect(beras.getByTestId("found-request-units-301")).toHaveTextContent("4 units");
    await expect(beras.getByTestId("found-request-units-301")).toHaveTextContent("B-02-1");
    await expect(beras.getByTestId("found-request-reported-301")).toHaveTextContent("Budi Santoso");
    await expect(beras.getByTestId("found-request-claimed-301")).toHaveTextContent("Claimed back Rp 189.000");
    await expect(beras.getByTestId("found-request-minted-301")).toHaveTextContent("New stock Rp 65.000");
    await expect(beras.getByTestId("found-request-approve-301")).toBeEnabled();
    // The note and the posting lines are the Rincian's, not the row's.
    await expect(beras.queryByText("Behind the cartons on the bottom shelf")).toBeNull();
    // Nothing is decided yet, so there is no Decided column.
    await expect(canvas.queryByRole("columnheader", { name: "Decided" })).toBeNull();

    // A ROW IS A ROW — a product's two lines, never the twelve of the card it replaced.
    await expect(canvas.getByTestId("found-request-301").getBoundingClientRect().height).toBeLessThan(110);

    // THE TAB ROW DOES NOT SCROLL (the-found-tab-row-never-scrolls) — nothing past its height, so no bar beside the tabs.
    const tabs = canvas.getByTestId("found-requests-tabs");
    await expect(getComputedStyle(tabs).overflowY).toBe("hidden");
    await expect(tabs.scrollWidth).toBeLessThanOrEqual(tabs.clientWidth);
  },
};

// A PHONE (every-page-has-a-mobile-story) — each request is a block (a-phone-reads-each-line-as-a-block), and its Rincian
// a sheet from the bottom whose posting lines are blocks too; nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(row(canvas, "301").getByTestId("found-request-units-301")).toHaveTextContent("4 units · B-02-1");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("2 × Rp 62.000");
    await expect(detail.queryByRole("table")).toBeNull();
  },
};

// THE RINCIAN — a click on the row opens what it leaves out: the reporter's note, and what approving posts line by line,
// the oldest loss first back into its batch at its price, then the rest minted at the newest price here. Setujui at its
// foot shuts it and asks to confirm.
export const TheRincian: Story = {
  name: "Rincian",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const detail = await openDetail(canvas, "301");
    await expect(screen.getByTestId("found-detail")).toHaveTextContent("Found #301 Details");
    await expect(detail.getByTestId("found-detail-units")).toHaveTextContent("4 units on B-02-1");
    await expect(detail.getByTestId("found-detail-reported")).toHaveTextContent("Reported by Budi Santoso");
    await expect(detail.getByTestId("found-detail-note")).toHaveTextContent("Behind the cartons on the bottom shelf");
    await expect(detail.getByTestId("found-detail-lines")).toHaveTextContent("If approved");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("#7 · loss #91");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("Rp 62.000");
    await expect(detail.getByTestId("found-detail-line-1")).toHaveTextContent("#9 · loss #95");
    await expect(detail.getByTestId("found-detail-line-2")).toHaveTextContent("New batch");
    await expect(detail.getByTestId("found-detail-line-2")).toHaveTextContent("Rp 65.000");

    await userEvent.click(detail.getByTestId("found-detail-approve"));
    const confirm = await screen.findByRole("alertdialog");
    await expect(confirm).toHaveTextContent("Approve Found Stock #301");
    await waitFor(() => expect(screen.queryByTestId("found-detail")).toBeNull());
  },
};

// Approving confirms what posts, then posts it: the losses claimed back, the rest minted as a batch of its own.
export const ApproveClaimsTheOldestLossFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("found-request-approve-301"));
    // A click on the row's button never opens the row.
    await expect(screen.queryByTestId("found-detail")).toBeNull();
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("Approve Found Stock #301");
    await expect(dialog).toHaveTextContent("claimed back Rp 189.000, new stock Rp 65.000");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await expect(await screen.findByText("Found stock #301 approved — transaction #5100")).toBeInTheDocument();
    await waitFor(() => expect(canvas.queryByTestId("found-request-301")).toBeNull());

    // The history keeps who decided, and what it posted.
    await userEvent.click(canvas.getByTestId("found-requests-tab-approved"));
    await canvas.findByTestId("found-request-301");
    await expect(row(canvas, "301").getByTestId("found-request-decided-301")).toHaveTextContent("Ani Rahayu");
    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-decided")).toHaveTextContent("Approved by Ani Rahayu");
    await expect(detail.getByTestId("found-detail-lines")).toHaveTextContent("Posted in transaction #5100");
    await expect(detail.getByTestId("found-detail-line-2")).toHaveTextContent("New batch #100");
  },
};

// The person who reported it never approves it — checked against the person, not the role. No Approve on the row — why
// stands in its place. They may WITHDRAW it (the-reporter-may-withdraw-their-found), from the row's menu: a rejection with
// a reason, said as theirs.
export const TheReporterCannotApproveButMayWithdraw: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const own = row(canvas, "302");

    await expect(own.queryByTestId("found-request-approve-302")).toBeNull();
    await expect(own.getByTestId("found-request-block-302")).toHaveTextContent(
      "You reported it — another Owner or Admin approves it.",
    );

    const { menu } = await rightClickRow(canvas.getByTestId("found-request-302"), "found-request-row-menu-302");
    const withdraw = within(menu).getByTestId("found-request-reject-302");
    await expect(withdraw).toHaveTextContent("Withdraw");
    await pickRowMenuItem(menu, "found-request-reject-302");
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("Withdraw Found Stock #302");
    await expect(within(dialog).getByTestId("confirm-action")).toBeDisabled();
    // Typed once the confirm holds the focus and has armed (layerHears): typed before, under late frames the withdraw
    // never landed — no toast (#382).
    await layerHears(dialog);
    await userEvent.type(within(dialog).getByTestId("found-request-reject-reason"), "It was Rak A's", { delay: 20 });
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await expect(await screen.findByText("Found stock #302 withdrawn")).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId("found-requests-tab-rejected"));
    await canvas.findByTestId("found-request-302");
    const withdrawn = row(canvas, "302");
    await expect(withdrawn.getByTestId(`found-request-status-${FoundRequestStatus.REJECTED}`)).toHaveTextContent("Withdrawn");
    await expect(withdrawn.getByTestId("found-request-decided-302")).toHaveTextContent("Ani Rahayu");
  },
};

// A count holding the product on the rack: the approval waits for it (a-lock-stops-sales-and-cancels-too).
export const ACountedProductWaitsForTheCount: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const counted = row(canvas, "303");

    await expect(counted.queryByTestId("found-request-approve-303")).toBeNull();
    await expect(counted.getByTestId("found-request-block-303")).toHaveTextContent(
      "Stock count #15 is counting this product on A-01-2 — approve it once the count is finalized or cancelled.",
    );
  },
};

// Reject is destructive: it confirms, and it needs a reason — the reporter reads it. Nothing posts.
export const RejectNeedsAReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickFromRowMenu(canvas, "301", "found-request-reject-301");
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("Reject Found Stock #301");
    await expect(dialog).toHaveTextContent("Budi Santoso, who reported it, reads your reason.");
    await expect(within(dialog).getByTestId("confirm-action")).toBeDisabled();

    await layerHears(dialog);
    await userEvent.type(within(dialog).getByTestId("found-request-reject-reason"), "Order parcel, not stock", { delay: 20 });
    await expect(within(dialog).getByTestId("confirm-action")).toBeEnabled();
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await expect(await screen.findByText("Found stock #301 rejected")).toBeInTheDocument();
    await waitFor(() => expect(canvas.queryByTestId("found-request-301")).toBeNull());

    // A rejected row shows why, where an approved one shows its money — and posts nothing.
    await userEvent.click(canvas.getByTestId("found-requests-tab-rejected"));
    await canvas.findByTestId("found-request-301");
    const rejected = row(canvas, "301");
    await expect(rejected.getByTestId("found-request-reject-reason-301")).toHaveTextContent("Why: Order parcel, not stock");
    await expect(rejected.queryByTestId("found-request-claimed-301")).toBeNull();
  },
};

// The history filter: approved ones keep their transaction and lines, rejected ones their reason. The tab lives in the
// URL (a-lists-filters-live-in-the-url), and nothing there can be decided again.
export const TheHistory: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("found-requests-tab-approved"));
    await canvas.findByTestId("found-request-290");
    await expect(row(canvas, "290").getByTestId("found-request-decided-290")).toHaveTextContent("Dewi Lestari");
    await expect(row(canvas, "290").queryByTestId("found-request-approve-290")).toBeNull();
    await expect(canvas.getByRole("columnheader", { name: "Decided" })).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?status=approved"));
    const approved = await openDetail(canvas, "290");
    await expect(approved.getByTestId("found-detail-lines")).toHaveTextContent("Posted in transaction #4810");
    await expect(approved.queryByTestId("found-detail-approve")).toBeNull();
    await escapeFrom(screen.getByTestId("found-detail"));
    await waitFor(() => expect(screen.queryByTestId("found-detail")).toBeNull());

    await userEvent.click(canvas.getByTestId("found-requests-tab-rejected"));
    await canvas.findByTestId("found-request-285");
    await expect(row(canvas, "285").getByTestId("found-request-reject-reason-285")).toHaveTextContent("Order #900's parcel");
    await expect(row(canvas, "285").queryByTestId("found-request-reject-285")).toBeNull();
    // A reporter's own rejection reads as their withdrawal.
    await expect(row(canvas, "288").getByTestId(`found-request-status-${FoundRequestStatus.REJECTED}`)).toHaveTextContent(
      "Withdrawn",
    );
    await expect(row(canvas, "288").getByTestId("found-request-decided-288")).toHaveTextContent("Ani Rahayu");

    // Under All, the one a stock count settled names the count and links to it (a-count-settles-the-found-it-counted).
    await userEvent.click(canvas.getByTestId("found-requests-tab-all"));
    await canvas.findByTestId("found-request-286");
    const settled = row(canvas, "286");
    await expect(settled.getByTestId(`found-request-status-${FoundRequestStatus.SETTLED_BY_COUNT}`)).toHaveTextContent(
      "Settled by count",
    );
    const link = settled.getByTestId("found-request-settled-link-286");
    await expect(link).toHaveTextContent("Settled by count #12");
    await expect(link).toHaveAttribute("href", "/inventories/opname/sessions/12");
    const detail = await openDetail(canvas, "286");
    await expect(detail.getByTestId("found-detail-decided")).toHaveTextContent("Closed by Dewi Lestari's finalize");
    await expect(detail.getByTestId("found-detail-settled-link")).toHaveAttribute("href", "/inventories/opname/sessions/12");
    await expect(detail.queryByTestId("found-detail-lines")).toBeNull();
    await expect(detail.queryByTestId("found-detail-approve")).toBeNull();
  },
};

// Nothing waiting: the empty hint says what lands here.
export const NothingWaiting: Story = {
  beforeEach: foundRequestsNoneWaiting,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("found-requests-empty", {}, { timeout: 4000 })).toHaveTextContent(
      "Nothing is waiting",
    );
  },
};

// The admin team monitors read-only: every request and what it would post, and no Approve or Reject — not on the row, not
// in the Rincian, and no Actions column.
export const AMonitorDecidesNothing: Story = {
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("found-request-claimed-301")).toBeInTheDocument();
    await expect(canvas.queryByTestId("found-request-approve-301")).toBeNull();
    await expect(canvas.queryByTestId("found-request-reject-301")).toBeNull();
    await expect(canvas.queryByRole("columnheader", { name: "Actions" })).toBeNull();

    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-lines")).toBeInTheDocument();
    await expect(screen.queryByTestId("found-detail-approve")).toBeNull();
    await expect(screen.queryByTestId("found-detail-reject")).toBeNull();
  },
};

// STAFF SEE AND WITHDRAW THEIR OWN (staff-may-report-a-found, the-reporter-may-withdraw-their-found): the server hands
// them only what they reported; they approve nothing and may withdraw a waiting one. Accepted 2026-11-03 (the-staff-found-screens-are-accepted).
export const StaffSeeAndWithdrawTheirOwn: Story = {
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "found-request-302");

    await expect(rowIds(canvas)).toEqual(["found-request-302"]);

    const own = row(canvas, "302");
    await expect(own.queryByTestId("found-request-approve-302")).toBeNull();
    await pickFromRowMenu(canvas, "302", "found-request-reject-302");
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("Withdraw Found Stock #302");
    await layerHears(dialog);
    await userEvent.type(within(dialog).getByTestId("found-request-reject-reason"), "Counted it twice", { delay: 20 });
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    // Withdrawn, it leaves the Waiting tab.
    await waitFor(() => expect(canvas.queryByTestId("found-request-302")).toBeNull());

    // Their history is their own too: the two Ani reported, nobody else's.
    await userEvent.click(canvas.getByTestId("found-requests-tab-all"));
    await waitFor(() => expect(rowIds(canvas)).toEqual(["found-request-302", "found-request-288"]));
  },
};

// A LOST ORDER'S PARCEL, FOUND (a-found-lost-parcel-is-a-found-stock-in). #304 names order #106 (Melati's, lost): the
// row and the Rincian name it, each a way to the order; approving it posts ONE line back from the order — no loss is
// claimed, the unit comes back at the cost the order took it at (the stub's take: Beras's oldest batch, Rp 62.000).
export const AFoundNamesTheLostOrder: Story = {
  beforeEach: withFoundFromLostOrder,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "found-request-304");

    const link = row(canvas, "304").getByTestId("found-request-order-304");
    await expect(link).toHaveTextContent("Order #106");
    await expect(link).toHaveAttribute("href", "/warehouse-orders/106/detail");
    // A found naming no order names none.
    await expect(row(canvas, "301").queryByTestId("found-request-order-301")).toBeNull();

    const detail = await openDetail(canvas, "304");
    await expect(detail.getByTestId("found-detail-order")).toHaveTextContent("From lost order #106");
    await expect(detail.getByTestId("found-detail-order")).toHaveAttribute("href", "/warehouse-orders/106/detail");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("Back from the order");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("New batch, at the order's cost");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("Rp 62.000");
    await expect(detail.queryByTestId("found-detail-line-1")).toBeNull();

    await userEvent.click(detail.getByTestId("found-detail-approve"));
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("claimed back Rp 0, new stock Rp 62.000");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.queryByTestId("found-request-304")).toBeNull());

    await userEvent.click(canvas.getByTestId("found-requests-tab-approved"));
    await canvas.findByTestId("found-request-304");
    const posted = await openDetail(canvas, "304");
    await expect(posted.getByTestId("found-detail-line-0")).toHaveTextContent("New batch #100, at the order's cost");
    await expect(posted.getByTestId("found-detail-order")).toHaveTextContent("From lost order #106");
  },
};

// A selling team's people never read a warehouse's found stock — told so, and nothing is read for them.
export const NotForASellingRole: Story = {
  beforeEach: asRole(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("found-requests-not-for-you")).toHaveTextContent(
      "Found stock is the warehouse's — its Owner, Admin and Staff read it.",
    );
    await expect(canvas.queryByTestId("found-requests-list")).toBeNull();
  },
};

// WHAT A ROW NAMES IS READ SIDE BY SIDE (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — who reported it,
// whose goods and the product's picture each need only the page of requests, so they go out together; the owners and
// the pictures used to wait for the people. The rows still arrive whole: never a row before its reporter's name.
let peopleHeld: HeldRpc | undefined;

export const WhatARowNamesIsReadSideBySide: Story = {
  name: "Row names read side by side",
  beforeEach: () => {
    // The people answer late — the owners and the pictures go out meanwhile.
    peopleHeld = holdRpc(userClient, "userByIDs");
    const spies = [spyOn(teamClient, "teamByIds"), spyOn(productClient, "productByIds")];

    return () => {
      peopleHeld?.restore();
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(
      () => {
        expect(callsOf(teamClient.teamByIds).length).toBeGreaterThan(0);
        expect(callsOf(productClient.productByIds).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    // No row without its people: the list is still its first load's shape.
    await expect(canvas.getByTestId("found-requests-loading")).toBeInTheDocument();
    await expect(canvas.queryByTestId("found-request-301")).toBeNull();

    peopleHeld?.release();
    const page = await loaded(canvasElement);
    const beras = row(page, "301");

    // Named, owned and pictured as it lands.
    await expect(beras.getByTestId("found-request-reported-301")).toHaveTextContent("Budi Santoso");
    await expect(beras.getByTestId("found-request-owner-301")).toHaveTextContent("Toko Melati");
    await waitFor(() =>
      expect(within(beras.getByTestId("product-list-item-74")).getByRole("img")).toHaveAttribute(
        "src",
        expect.stringMatching(/^data:image/),
      ),
    );
  },
};

// PAST THE 6-MONTH LINE a table date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: #302 was
// reported last week, inside the line; #301 in June, past it. foundRequestFixtures dates its rows when its module LOADS,
// before any held clock — so the two are set here, absolute, and the stub re-read from them.
const REPORTED_OLD = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const REPORTED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** Reported in June reads `14 Jun 2026`, its full moment on hover; last week reads `30 Dec 10:00`, nothing on hover. */
export const AnOldReportGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  beforeEach: () => {
    const restoreClock = moveTheClock("2027-01-02T03:00:00Z");
    const reported = [301n, 302n].map((id) => foundRequestFixtures.find((r) => r.id === id)!);
    const was = reported.map((r) => r.reportedAtUnix);
    reported[0]!.reportedAtUnix = REPORTED_OLD;
    reported[1]!.reportedAtUnix = REPORTED_LAST_WEEK;
    resetFoundRequestStub();

    return () => {
      reported.forEach((r, i) => (r.reportedAtUnix = was[i]!));
      resetFoundRequestStub();
      restoreClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const old = canvas.getByTestId("found-request-reported-when-301");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(REPORTED_OLD));
    await expect(formatUnixDateTime(REPORTED_OLD)).toMatch(/09:10/);

    const recent = canvas.getByTestId("found-request-reported-when-302");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};
