import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickRow, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { FoundRequestsPage } from "../index";
import { testsAt } from "../../../../.storybook/testViewport";

// FOUND STOCK — A WAITING ROW'S ACTIONS (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
// ONE button at the row's end, Setujui — the warehouse's next step on a waiting report — then a ⋯ opening every act (a
// right-click opens the same menu; a phone block's ⋯ a sheet): Setujui by its name, then Tolak in red after a rule, or
// Tarik for the reporter's own. A blocked row has no Setujui anywhere; why stays where the button would be. The Rincian still opens on the row.
//
//   Gudang Pusat (11), read by Ani Rahayu (Admin)      the button   the menu
//   301 waiting                                        Setujui      Setujui · ── · Tolak (red)
//   302 waiting, Ani's own report                      — (why)      Tarik
//   303 waiting, a stock count holds the product       — (why)      Tolak (red)

const Routed = routedPage(
  [
    {
      path: "/inventories/found-stock",
      element: (
        <>
          <FoundRequestsPage />
          <LocationProbe hidden />
        </>
      ),
    },
  ],
  "/inventories/found-stock",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock/RowActions",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  globals: testsAt("desktop1440"),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, first = "found-request-301") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  return canvas;
}

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE ONE BUTTON IS SETUJUI — on 301 only; 302 and 303 show why instead, and no row carries Tolak or Tarik as a button.
 * The Actions column stays, as the button's.
 */
export const OnlySetujuiOnTheRow: Story = {
  name: "Desktop — Setujui the one button, why on a blocked row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = canvas.getByTestId("found-requests-list");
    await expect(canvas.getByTestId("found-request-approve-301")).toHaveTextContent(/^Approve$/);
    await expect(canvas.queryByTestId("found-request-approve-302")).toBeNull();
    await expect(canvas.queryByTestId("found-request-approve-303")).toBeNull();
    await expect(table.querySelectorAll("[data-testid^='found-request-reject-']")).toHaveLength(0);
    await expect(canvas.getByTestId("found-request-block-303")).toBeVisible();
    for (const id of ["301", "302", "303"]) {
      await expect(canvas.getByTestId(`found-request-actions-${id}`)).toBeVisible();
    }
    await expect(canvas.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
  },
};

/** 301's RIGHT-CLICK opens *Found #301*: Approve, then Reject — red, after a rule. The Rincian does not open. */
export const RightClickTheWaitingRow: Story = {
  name: "Desktop — right-click: Approve, then Reject in red",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await rightClickRow(canvas.getByTestId("found-request-301"), "found-request-row-menu-301");
    await expect(within(menu).getByTestId("found-request-row-menu-301-title")).toHaveTextContent("Found #301");
    await expect(rowMenuOrder(menu)).toEqual([
      "found-request-row-menu-301-title",
      "found-request-approve-301-menu",
      "found-request-row-menu-301-rule",
      "found-request-reject-301",
    ]);
    await expect(isRed(within(menu).getByTestId("found-request-reject-301"))).toBe(true);
    await expect(screen.queryByTestId("found-detail")).toBeNull();

    // Approve from the menu asks the same confirm as the button; the Rincian stays shut.
    await pickRowMenuItem(menu, "found-request-approve-301-menu");
    const dialog = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    await expect(dialog).toHaveTextContent("Approve Found Stock #301");
    await userEvent.click(within(dialog).getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await expect(screen.queryByTestId("found-detail")).toBeNull();
  },
};

/** A BLOCKED ROW'S MENU — 303 (a count holds the product) offers Reject alone; 302 (Ani's own) Withdraw, not red. */
export const ABlockedRowsMenu: Story = {
  name: "Desktop — a blocked row's menu has no Approve",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const counted = await rightClickRow(canvas.getByTestId("found-request-303"), "found-request-row-menu-303");
    await expect(rowMenuOrder(counted.menu)).toEqual(["found-request-row-menu-303-title", "found-request-reject-303"]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("found-request-row-menu-303")).toBeNull());

    // The ⋯ opens the same menu.
    const own = { menu: await openRowSheet(canvas.getByTestId("found-request-actions-302"), "found-request-row-menu-302") };
    await expect(rowMenuOrder(own.menu)).toEqual(["found-request-row-menu-302-title", "found-request-reject-302"]);
    await expect(within(own.menu).getByTestId("found-request-reject-302")).toHaveTextContent("Withdraw");
    await expect(isRed(within(own.menu).getByTestId("found-request-reject-302"))).toBe(false);
  },
};

/** THE BUTTON NEVER OPENS THE RINCIAN — Approve on 301 asks its confirm; the row's own click still opens it. */
export const TheButtonDoesNotOpenTheRow: Story = {
  name: "Desktop — the button acts, the row still opens the Rincian",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("found-request-approve-301"));
    const dialog = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    await expect(screen.queryByTestId("found-detail")).toBeNull();
    await userEvent.click(within(dialog).getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    await userEvent.click(within(canvas.getByTestId("found-request-301")).getByTestId("found-request-reported-301"));
    await waitFor(() => expect(screen.getByTestId("found-detail")).toBeVisible(), { timeout: 5000 });
  },
};

/** ON A PHONE the block keeps Setujui beside a ⋯ whose sheet holds the same items; a blocked block keeps why. */
export const PhoneButtonAndSheet: Story = {
  name: "Phone — Setujui and the ⋯ sheet",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const block = canvas.getByTestId("found-request-301");
    await expect(within(block).getByTestId("found-request-approve-301")).toBeVisible();
    await expect(within(canvas.getByTestId("found-request-303")).getByTestId("found-request-block-303")).toBeVisible();

    const sheet = await openRowSheet(within(block).getByTestId("found-request-actions-301"), "found-request-row-menu-301");
    await expect(rowMenuOrder(sheet)).toEqual([
      "found-request-row-menu-301-title",
      "found-request-approve-301-menu",
      "found-request-row-menu-301-rule",
      "found-request-reject-301",
    ]);
    await pickRowMenuItem(sheet, "found-request-reject-301");
    const dialog = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    await expect(dialog).toHaveTextContent("Reject Found Stock #301");
    await expect(screen.queryByTestId("found-detail")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

/**
 * REJECT'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 301's ⋯ → Reject, then Esc, three times over
 * with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const RejectGivesTheFocusBack: Story = {
  name: "Desktop — Reject's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("found-request-301"), "found-request-row-menu-301", "found-request-reject-301");
  },
};
