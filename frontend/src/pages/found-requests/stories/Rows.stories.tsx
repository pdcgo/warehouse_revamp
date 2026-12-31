import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { foundRequestFixtures } from "../../../../.storybook/foundRequestFixtures";
import { resetFoundRequestStub } from "../../../../.storybook/foundRequestStub";
import { moveTheClock } from "../../../../.storybook/heldClock";
import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { productClient, teamClient, userClient } from "../../../api/clients";
import { openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { formatUnixDateTime } from "../../../lib/datetime";
import { FoundRequestStatus } from "../../../gen/warehouse/inventory/v1/found_request_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FOUND_META, confirmOpen, isRed, loaded, row } from "./kit";

// A ROW OF THE TABLE — its cells, two lines each, and its acts: ONE button, Setujui, then a ⋯ opening every act
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). A blocked row has no Setujui anywhere; a badge
// under its status says why.
//
//                                                  under the status   the button   the ⋯
//   301 waiting                                    —                  Setujui      Setujui · ── · Tolak (red)
//   302 waiting, Ani's own report                  Your report        —            Tarik
//   303 waiting, a stock count holds the product   Count #15          —            Tolak (red)

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/Rows",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The product with its picture and code, whose it is, on which rack, how many, what it is worth — the kind a badge, its money
// beside it in the text's own colour — its status, who reported it. The note and the posting lines are the Rincian's.
export const Cells: Story = {
  name: "Its cells, two lines each",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const headers = canvas.getAllByRole("columnheader").map((th: HTMLElement) => th.textContent?.trim());
    await expect(headers).toEqual(["", "Product", "Team", "Rack", "Units", "Value", "Status", "Reported", "Actions"]);

    const beras = row(canvas, "301");
    const product = beras.getByTestId("product-list-item-74");
    await expect(product).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(beras.getByTestId("product-list-item-sku-74")).toHaveTextContent("SKU-BERAS-5K");
    const owner = beras.getByTestId("found-request-owner-301");
    await expect(owner).toHaveTextContent("Toko Melati");
    await expect(within(owner).getByTestId("found-request-owner-code-301")).toBeVisible();
    // Its name and its code, no type badge (a-team-of-a-known-type-shows-no-badge).
    await expect(owner).not.toHaveTextContent("Selling");
    await expect(beras.getByTestId("found-request-units-301")).toHaveTextContent(/^4 pcs$/);
    await expect(beras.getByTestId("found-request-rack-301")).toHaveTextContent("B-02-1");
    await expect(beras.getByTestId("found-request-claimed-301")).toHaveTextContent(/^Loss claimRp 189.000$/);
    await expect(beras.getByTestId("found-request-minted-301")).toHaveTextContent(/^New stockRp 65.000$/);
    await expect(beras.getByTestId("found-request-reported-when-301-by")).toHaveTextContent("by Budi Santoso");
    await expect(beras.queryByText("Behind the cartons on the bottom shelf")).toBeNull();
  },
};

// A small picture opens big (a-small-picture-opens-its-preview) — never the Rincian behind it.
export const Picture: Story = {
  name: "The picture opens big",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const product = within(row(canvas, "301").getByTestId("product-list-item-74"));
    const picture = await waitFor(() => product.getByRole("img"));

    await userEvent.click(picture);
    await waitFor(() => expect(screen.getByTestId("image-preview")).toBeVisible());
    await expect(screen.queryByTestId("found-detail")).toBeNull();
  },
};

/** THE ONE BUTTON IS SETUJUI — on 301 only, and it asks its confirm without opening the row. */
export const OneButton: Story = {
  name: "Setujui is its one button",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("found-request-approve-301")).toHaveTextContent(/^Approve$/);
    await expect(canvas.queryByTestId("found-request-approve-302")).toBeNull();
    await expect(canvas.queryByTestId("found-request-approve-303")).toBeNull();
    // Why there is none is under the status, never among the actions.
    for (const id of ["302", "303"]) {
      const cell = canvas.getByTestId(`found-request-block-${id}`).closest("td");
      await expect(cell).toContainElement(row(canvas, id).getByTestId(`found-request-status-${FoundRequestStatus.WAITING}`));
    }
    // No row carries Tolak or Tarik as a button — they are in its ⋯.
    await expect(canvas.getByTestId("found-requests-list").querySelectorAll("[data-testid^='found-request-reject-']")).toHaveLength(0);
    for (const id of ["301", "302", "303"]) await expect(canvas.getByTestId(`found-request-actions-${id}`)).toBeVisible();

    await userEvent.click(canvas.getByTestId("found-request-approve-301"));
    const dialog = await confirmOpen();
    await expect(screen.queryByTestId("found-detail")).toBeNull();
    await userEvent.click(within(dialog).getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    // The row's own click still opens the Rincian.
    await userEvent.click(canvas.getByTestId("found-request-reported-301"));
    await waitFor(() => expect(screen.getByTestId("found-detail")).toBeVisible(), { timeout: 5000 });
  },
};

/** 301's ⋯ opens *Found #301*: Approve, then Reject — red, after a rule. The Rincian does not open. */
export const Menu: Story = {
  name: "Its ⋯, Approve then Reject",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await openRowMenu(canvas.getByTestId("found-request-301"), "found-request-row-menu-301");
    await expect(within(menu).getByTestId("found-request-row-menu-301-title")).toHaveTextContent("Found #301");
    await expect(rowMenuOrder(menu)).toEqual([
      "found-request-row-menu-301-title",
      "found-request-approve-301-menu",
      "found-request-row-menu-301-rule",
      "found-request-reject-301",
    ]);
    await expect(isRed(within(menu).getByTestId("found-request-reject-301"))).toBe(true);

    // Approve from the menu asks the same confirm as the button.
    await pickRowMenuItem(menu, "found-request-approve-301-menu");
    await expect(await confirmOpen()).toHaveTextContent("Approve Found Stock #301");
    await expect(screen.queryByTestId("found-detail")).toBeNull();
  },
};

/** A BLOCKED ROW'S MENU — 303 (a count holds the product) offers Reject alone; 302 (Ani's own) Withdraw, not red. */
export const BlockedMenu: Story = {
  name: "A blocked row's ⋯ has no Approve",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const counted = await openRowMenu(canvas.getByTestId("found-request-303"), "found-request-row-menu-303");
    await expect(rowMenuOrder(counted.menu)).toEqual(["found-request-row-menu-303-title", "found-request-reject-303"]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("found-request-row-menu-303")).toBeNull());

    const own = await openRowMenu(canvas.getByTestId("found-request-302"), "found-request-row-menu-302");
    await expect(rowMenuOrder(own.menu)).toEqual(["found-request-row-menu-302-title", "found-request-reject-302"]);
    await expect(within(own.menu).getByTestId("found-request-reject-302")).toHaveTextContent("Withdraw");
    await expect(isRed(within(own.menu).getByTestId("found-request-reject-302"))).toBe(false);
  },
};

// PAST THE 6-MONTH LINE a table date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib), and the
// cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: #302 was reported last week,
// inside the line; #301 in June, past it. foundRequestFixtures dates its rows when its module LOADS, before any held clock
// — so the two are set here, absolute, and the stub re-read from them.
const REPORTED_OLD = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const REPORTED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** Reported in June reads `14 Jun 2026`, its full moment on hover; last week reads `30 Dec 10:00`, nothing on hover. */
export const OldDate: Story = {
  name: "An old date",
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

// WHAT A ROW NAMES IS READ SIDE BY SIDE (#134) — who reported it, whose goods and the product's picture each need only the
// page of requests, so they go out together. The rows still arrive whole: never a row before its reporter's name.
let peopleHeld: HeldRpc | undefined;

export const ReadSideBySide: Story = {
  name: "Its names are read side by side",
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
    const beras = row(await loaded(canvasElement), "301");

    // Named, owned and pictured as it lands.
    await expect(beras.getByTestId("found-request-reported-301")).toHaveTextContent("Budi Santoso");
    await expect(beras.getByTestId("found-request-owner-301")).toHaveTextContent("Toko Melati");
    await waitFor(() =>
      expect(within(beras.getByTestId("product-list-item-74")).getByRole("img")).toHaveAttribute("src", expect.stringMatching(/^data:image/)),
    );
  },
};
