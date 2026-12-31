import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { userEvent } from "../../../lib/userEventStory";
import {
  ACCEPTED_HERE,
  GOING_ELSEWHERE,
  RETURNS_META,
  WAITING_HERE,
  WAREHOUSE,
  noRowOf,
  rowOf,
  withReturns,
} from "./kit";

// INVENTARIS › RETUR — what a ROW opens, and who may act on it (the-retur-list-prototype-is-accepted):
//
//   a row     → the return's own page, `/inventories/returns/:id`, waiting or accepted
//               (a-retur-row-opens-the-order-terima-is-its-button, a-return-has-its-own-address)
//   Terima    → the accept page, carrying the list's address back — the only way there from a row; only on a return
//               addressed HERE (only-the-return-warehouse-accepts-a-return), a return going elsewhere carries a badge
//   a monitor → the return's page — no Terima, no Receive a Return (the-admin-team-monitors-read-only)
//   the header's Receive a Return → the warehouse list's dialog (features/orders/ReceiveReturnDialog)

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/List/Rows",
  ...RETURNS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A WAITING ROW OPENS ITS RETURN PAGE, NOT THE ACCEPT PAGE (a-retur-row-opens-the-order-terima-is-its-button,
 * a-return-has-its-own-address) — `/inventories/returns/:id`, the list's address riding along. Terima, its button, is what
 * opens the accept page.
 */
export const AWaitingRowOpensItsReturnPage: Story = {
  name: "A waiting row opens its return page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await rowOf(canvasElement, 102n));

    await waitFor(() => expect(canvas.getByTestId("at-return")).toHaveTextContent(/^\/inventories\/returns\/102$/));
    await expect(canvas.getByTestId("at-return-from")).toHaveTextContent(/^\/inventories\/returns$/);
    await expect(canvas.queryByTestId("at-return-accept")).toBeNull();
  },
};

/** TERIMA IS THE ONLY WAY TO THE ACCEPT PAGE from a row — its button, the list's address riding along. */
export const TerimaOpensTheAcceptPage: Story = {
  name: "Terima opens the accept page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 102n);

    await userEvent.click(canvas.getByTestId("return-list-accept-102"));
    await waitFor(() => expect(canvas.getByTestId("at-return-accept")).toHaveTextContent("/inventories/returns/102/accept"));
    await expect(canvas.getByTestId("at-return-accept-from")).toHaveTextContent(/^\/inventories\/returns$/);
    await expect(canvas.queryByTestId("at-return")).toBeNull();
  },
};

/**
 * TERIMA ONLY WHERE IT CAN BE (only-the-return-warehouse-accepts-a-return): on the returns addressed to Gudang Pusat —
 * 109 too, which Gudang Cabang shipped — and it opens the accept page; Kenanga's 110, returning to Gudang Cabang, says so
 * and has none.
 */
export const OnlyAReturnAddressedHereHasTerima: Story = {
  name: "Only a return addressed here has Terima",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 109n);

    for (const id of WAITING_HERE.filter((id) => !GOING_ELSEWHERE.includes(id))) {
      await waitFor(() => expect(canvas.getByTestId(`return-list-accept-${id}`)).toBeVisible());
      await expect(canvas.queryByTestId(`return-list-goes-to-${id}`)).toBeNull();
    }
    for (const id of GOING_ELSEWHERE) {
      await expect(canvas.queryByTestId(`return-list-accept-${id}`)).toBeNull();
      // A BADGE, so it is seen (another-warehouses-return-is-a-badge) — a truck and the warehouse's name alone, no
      // *Returns to* (another-warehouses-return-explains-in-a-popover), under the order id.
      await waitFor(() => expect(canvas.getByTestId(`return-list-goes-to-${id}`)).toHaveTextContent(/^Gudang Cabang$/));
      const badge = canvas.getByTestId(`return-list-goes-to-${id}`);
      await expect(badge.className).toMatch(/badge/);
      await expect(badge.querySelector("svg")).not.toBeNull();
      await expect(badge).toHaveAccessibleName("Sent to Gudang Cabang");
      const ref = canvas.getByTestId(`return-list-ref-${id}`);
      await expect(badge.closest("td")).toContainElement(ref);
      await expect(badge.getBoundingClientRect().top).toBeGreaterThanOrEqual(ref.getBoundingClientRect().bottom - 1);
    }

    await userEvent.click(canvas.getByTestId("return-list-accept-109"));
    await waitFor(() => expect(canvas.getByTestId("at-return-accept")).toHaveTextContent("/inventories/returns/109/accept"));
    await expect(canvas.getByTestId("at-return-accept-from")).toHaveTextContent(/^\/inventories\/returns$/);
  },
};

/**
 * THE BADGE EXPLAINS ITSELF IN A POPOVER (another-warehouses-return-explains-in-a-popover) — a click on
 * the badge says where it is sent, that only that warehouse accepts it, and why it is on this list; the row does not open.
 */
export const TheBadgeExplainsInAPopover: Story = {
  name: "The badge explains in a popover",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 110n);
    const badge = await waitFor(() => {
      const el = canvas.getByTestId("return-list-goes-to-110");
      expect(el).toHaveTextContent(/^Gudang Cabang$/);
      return el;
    });

    await userEvent.click(badge);
    const why = await screen.findByTestId("return-list-goes-to-110-why");
    await waitFor(() => expect(why).toBeVisible());
    await expect(why).toHaveTextContent("Sent to Gudang Cabang");
    await expect(why).toHaveTextContent("Gudang Cabang is Toko Kenanga's return warehouse");
    await expect(why).toHaveTextContent("shipped from this warehouse");

    // A click in the popover stays there — the row behind it does not open its return page.
    await userEvent.click(why);
    await expect(canvas.queryByTestId("at-return")).toBeNull();
    await expect(canvas.queryByTestId("at-return-accept")).toBeNull();
    await expect(canvas.getByTestId("return-list-row-110")).toBeInTheDocument();
  },
};

/** A SELLER WITH NO RETURN WAREHOUSE — its return says so, and has no Terima. */
export const NoReturnWarehouseSaysSo: Story = {
  name: "No return warehouse says so",
  beforeEach: withReturns({ kenangaTo: 0n }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 110n);

    await waitFor(() => expect(canvas.getByTestId("return-list-goes-to-110")).toHaveTextContent("No return warehouse set"));
    await expect(canvas.getByTestId("return-list-goes-to-110").className).toMatch(/badge/);
    await expect(canvas.queryByTestId("return-list-accept-110")).toBeNull();

    // Its popover says whose, and why nobody can accept it.
    await userEvent.click(canvas.getByTestId("return-list-goes-to-110"));
    const why = await screen.findByTestId("return-list-goes-to-110-why");
    await waitFor(() => expect(why).toBeVisible());
    await expect(why).toHaveTextContent("Toko Kenanga has no return warehouse set");
    await expect(canvas.getByTestId("return-list-accept-101")).toBeVisible();
  },
};

/** SUDAH DITERIMA: each with when it was accepted, no Terima; a row opens its return page. */
export const AnAcceptedRowOpensItsReturnPage: Story = {
  name: "An accepted row opens its return page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await userEvent.click(canvas.getByTestId("return-list-tab-accepted"));
    // The tab's own URL write (a gathered `replace`) can land after the rows — wait for it, as a person's click would.
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("state=accepted"));

    for (const id of ACCEPTED_HERE) await rowOf(canvasElement, id);
    await noRowOf(canvasElement, 101n);
    await expect(canvas.getByRole("columnheader", { name: "Accepted" })).toBeInTheDocument();
    await expect(canvas.getByTestId("return-list-accepted-103")).toBeInTheDocument();
    await expect(canvas.getByTestId("return-list-state-103")).toHaveTextContent("Accepted");
    await expect(canvas.queryAllByTestId(/^return-list-accept-\d+$/)).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("return-list-row-103"));
    await waitFor(() => expect(canvas.getByTestId("at-return")).toHaveTextContent(/^\/inventories\/returns\/103$/));
    await expect(canvas.getByTestId("at-return-from")).toHaveTextContent("state=accepted");
  },
};

/** SEMUA holds both — and every row opens its return page there, waiting or accepted. */
export const SemuaOpensEveryRowsReturnPage: Story = {
  name: "Semua opens every row's return page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await userEvent.click(canvas.getByTestId("return-list-tab-all"));
    await rowOf(canvasElement, 104n);

    // The waiting row reads "—" under Diterima; the accepted one its date.
    await expect(canvas.getByTestId("return-list-accepted-104")).toBeInTheDocument();
    await expect(canvas.queryByTestId("return-list-accepted-105")).toBeNull();

    await userEvent.click(canvas.getByTestId("return-list-row-104"));
    await waitFor(() => expect(canvas.getByTestId("at-return")).toHaveTextContent(/^\/inventories\/returns\/104$/));
  },
};

/** SEMUA, A WAITING ROW — its return page too, never the accept page. */
export const SemuaAWaitingRowOpensItsReturnPage: Story = {
  name: "Semua a waiting row opens its return page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await userEvent.click(canvas.getByTestId("return-list-tab-all"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("state=all"));
    await rowOf(canvasElement, 104n);

    await userEvent.click(canvas.getByTestId("return-list-row-101"));
    await waitFor(() => expect(canvas.getByTestId("at-return")).toHaveTextContent(/^\/inventories\/returns\/101$/));
    await expect(canvas.queryByTestId("at-return-accept")).toBeNull();
  },
};

/**
 * A MONITOR READS (the-admin-team-monitors-read-only): no Receive a Return, no Terima — and every row, a waiting one too,
 * opens its return page: the accept page is a write, turned away at its door.
 */
export const AMonitorReadsOnly: Story = {
  name: "A monitor reads only",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(WAREHOUSE)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);

    await expect(canvas.queryByTestId("return-list-receive")).toBeNull();
    await expect(canvas.queryAllByTestId(/^return-list-accept-\d+$/)).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("return-list-row-101"));
    await waitFor(() => expect(canvas.getByTestId("at-return")).toHaveTextContent(/^\/inventories\/returns\/101$/));
    await expect(canvas.queryByTestId("at-return-accept")).toBeNull();
  },
};

/** RECEIVE A RETURN, from this list's header — the warehouse list's dialog (search, force if needed, accept). */
export const ReceiveAReturnOpensTheDialog: Story = {
  name: "Receive a Return opens the dialog",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);

    await userEvent.click(canvas.getByTestId("return-list-receive"));
    const manual = await screen.findByTestId("receive-return-manual");
    await waitFor(() => expect(manual).toBeVisible());
  },
};

/** The other warehouse's own view: Gudang Cabang lists Kenanga's returns coming to it, with Terima. */
export const TheReturnWarehouseHasTerima: Story = {
  name: "The return warehouse has Terima",
  beforeEach: () => {
    asTeam(14n)();
    withReturns({ waiting: [110n], accepted: [] })();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 110n);

    await expect(canvas.getByTestId("return-list-accept-110")).toBeVisible();
    await expect(canvas.queryByTestId("return-list-goes-to-110")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("return-list-seller-110")).toHaveTextContent("Toko Kenanga"));
  },
};

/**
 * THE COLUMNS (the-retur-lists-columns) — the number with no heading, whose it is, how it comes back, its order id, who bought
 * it, what is in it, its state and since when it waits; when it was accepted only where an accepted return can be listed, and
 * the step only where one can be taken. No storefront and no bare count of pieces.
 */
export const Columns: Story = {
  name: "Columns",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    const heads = () =>
      within(canvas.getByTestId("return-list-table"))
        .getAllByRole("columnheader")
        // A pending mark's number is not the heading's.
        .map((head) => (head.textContent ?? "").replace(/\d+$/, "").trim());

    const shared = ["", "Seller", "Shipping", "Order ID", "Customer", "Products", "Status", "Waiting"];
    await expect(heads()).toEqual([...shared, "Actions"]);
    await expect(within(canvas.getByTestId("return-list-seller-101")).getByTestId("return-list-seller-code-101")).toBeVisible();

    await userEvent.click(canvas.getByTestId("return-list-tab-accepted"));
    await rowOf(canvasElement, 103n);
    await expect(heads()).toEqual([...shared, "Accepted"]);
    await userEvent.click(canvas.getByTestId("return-list-tab-all"));
    await rowOf(canvasElement, 101n);
    await expect(heads()).toEqual([...shared, "Accepted", "Actions"]);
  },
};

/**
 * WHAT IS COMING BACK opens in a dialog titled by its return, no price in it — a return another warehouse shipped has its
 * products too, read on their own.
 */
export const TheProductsOpenTheirDialog: Story = {
  name: "The products open their dialog",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 101n);
    await waitFor(() => expect(canvas.getByTestId("return-list-items-109")).toHaveTextContent(/product/));

    await userEvent.click(await canvas.findByTestId("return-list-items-101-lines-more"));
    const dialog = await screen.findByTestId("return-list-items-101-lines-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByTestId("return-list-items-101-lines-title")).toHaveTextContent(/^Products of Return #101$/);
    await expect(dialog).not.toHaveTextContent("Rp");
    await expect(canvas.queryByTestId("at-return")).toBeNull();
  },
};

/** PAST A WEEK OF WAITING IS LATE — its row pale red, its age a red badge, and the second card counts it; a fresh one stays quiet. */
export const PastAWeekIsLate: Story = {
  name: "Past a week is late",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 108n);

    const late = canvas.getByTestId("return-list-asked-108-ago");
    await expect(late).toHaveAttribute("data-late", "true");
    await expect(canvas.getByTestId("return-list-row-108")).toHaveAttribute("data-late");
    await expect(canvas.getByTestId("return-list-row-101")).not.toHaveAttribute("data-late");
    const ages = [...canvasElement.querySelectorAll("[data-testid^='return-list-asked-'][data-late]")];
    await waitFor(() => expect(canvas.getByTestId("return-list-stat-late")).toHaveTextContent(String(ages.length)));
  },
};
