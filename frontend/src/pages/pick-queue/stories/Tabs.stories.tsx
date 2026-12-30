import { Suspense, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { LocationProbe, marker, routedPage } from "../../../../.storybook/pageStory";
import { returnAcceptScenario, withOrderStatus, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { WarehouseOrderDetailPage } from "../../warehouse-order-detail";
import { PickQueuePage } from "../index";
import { LIST_META, NEW_HERE, PACKED_HERE, PROCESSED_HERE, noRowOf, openMenuOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the tabs: the warehouse's steps, Dibatalkan to look at (dibatalkan-is-a-tab-to-look-at),
// then Semua; the cards over them count (./Summary). No Retur: the returns are handled by Retur in Inventaris
// (returns-are-handled-by-retur-not-the-order-list) — an order in return is found under Semua.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Tabs",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The tabs, in the order the row draws them. */
const tabs = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll("[data-testid^='pick-tab-']")];

/**
 * THE STEPS READ PENGAMBILAN, PENGEMASAN, SELESAI DIKEMAS (picked-stands-between-confirmed-and-packed) — processed, picked
 * and packed, side by side; no tab carries a figure. A row's badge reads its tab's word.
 */
export const TheStepsAreNamedByTheirWork: Story = {
  name: "Pengambilan, Pengemasan, Selesai dikemas",
  globals: { locale: "id" },
  beforeEach: withOrderStatus(104n, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("pick-tab-all", {}, { timeout: 4000 });

    await expect(tabs(canvasElement).map((tab) => tab.textContent?.trim())).toEqual([
      "Perlu konfirmasi",
      "Pengambilan",
      "Pengemasan",
      "Selesai dikemas",
      "Sudah diserahkan",
      "Dibatalkan",
      "Semua",
    ]);

    // Each lists its own status, its rows' badges reading its word.
    for (const [step, id, status, word] of [
      ["confirm", PROCESSED_HERE.id, OrderStatus.PROCESSED, "Pengambilan"],
      ["picked", 104n, OrderStatus.PICKED, "Pengemasan"],
      ["packed", PACKED_HERE.id, OrderStatus.PACKED, "Selesai dikemas"],
    ] as const) {
      await userEvent.click(canvas.getByTestId(`pick-tab-${step}`));
      const row = await rowOf(canvasElement, id);
      await expect(within(row).getByTestId(`order-status-${status}`)).toHaveTextContent(new RegExp(`^${word}$`));
    }
  },
};

/**
 * THE TABS ARE THE WAREHOUSE'S STEPS (the-warehouse-tabs-are-the-processed-steps): it opens on Perlu konfirmasi, and
 * Pengambilan narrows to processed only.
 */
export const TheTabsAreTheWarehousesSteps: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // …and a row says what its tab says — "To confirm", not the status's own "Pending".
    const row = await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(canvas.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    await expect(within(row).getByTestId(`order-status-${OrderStatus.PENDING}`)).toHaveTextContent("To confirm");

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    for (const o of NEW_HERE) {
      await waitFor(() =>
        expect(canvas.queryByTestId(`pick-queue-row-${o.id}`) ?? canvas.queryByTestId(`pick-queue-block-${o.id}`)).toBeNull(),
      );
    }
  },
};

/**
 * DIBATALKAN IS A TAB TO LOOK AT (dibatalkan-is-a-tab-to-look-at) — the orders the selling team called off, and nothing to do
 * to them: no bulk card, no boxes, a plain badge, and a ⋯ with View Detail and Edit Tags alone.
 */
export const CancelledIsToLookAt: Story = {
  name: "Cancelled — to look at, nothing to do",
  beforeEach: withOrderStatus(104n, OrderStatus.CANCEL),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await userEvent.click(canvas.getByTestId("pick-tab-cancelled"));

    const row = await rowOf(canvasElement, 104n);
    await noRowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(within(row).getByTestId(`order-status-${OrderStatus.CANCEL}`)).toHaveTextContent("Cancelled");
    await expect(canvas.queryByTestId("pick-queue-status-104")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-bar")).toBeNull();
    await expect(row.querySelector('input[type="checkbox"]')).toBeNull();
    await expect(rowMenuOrder(await openMenuOf(canvasElement, 104n))).toEqual([
      "pick-queue-row-menu-104-title",
      "pick-queue-detail-104",
      "pick-queue-tags-104",
    ]);
  },
};

// ── No Retur here (returns-are-handled-by-retur-not-the-order-list) ───────────────────────────────────────────────

const AtOldReturnsTab = routedPage(
  [
    { path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> },
    marker("/warehouse-orders/:orderId/detail", "at-order-page"),
  ],
  "/warehouse-orders?step=return",
);

/**
 * THE RETURNS ARE RETUR'S, NOT THE ORDER LIST'S (returns-are-handled-by-retur-not-the-order-list). No Retur tab, no Receive a
 * Return in the header — and an old address with the Retur tab opens on the first tab. An order in return (110) and an
 * accepted one (102) are still orders: Semua finds them, as it finds every old order, and its #id opens the order's page.
 */
export const NoReturTabAReturnIsFoundUnderSemua: Story = {
  name: "No Retur tab — a return is found under Semua",
  beforeEach: () => {
    returnAcceptScenario.inReturn = [110n];
    returnAcceptScenario.accepted = [102n];
  },
  render: () => <AtOldReturnsTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("pick-tab-all", {}, { timeout: 4000 });

    await expect(tabs(canvasElement).map((tab) => tab.getAttribute("data-testid"))).toEqual([
      "pick-tab-toConfirm",
      "pick-tab-confirm",
      "pick-tab-picked",
      "pick-tab-packed",
      "pick-tab-handover",
      "pick-tab-cancelled",
      "pick-tab-all",
    ]);
    await expect(canvas.queryByTestId("pick-tab-return")).toBeNull();
    // The old ?step=return is no tab — the list opens on Perlu konfirmasi.
    await waitFor(() => expect(canvas.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true"));
    await noRowOf(canvasElement, 110n);
    // No Receive a Return, inline or behind the header's ⋯.
    await expect(canvas.queryByTestId("pick-queue-receive")).toBeNull();

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await rowOf(canvasElement, 110n);
    await rowOf(canvasElement, 102n);

    await userEvent.click(canvas.getByTestId("pick-queue-open-detail-110"));
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};


/**
 * THE CONFIGURED RETURN WAREHOUSE STILL FINDS WHAT IS COMING BACK TO IT (a-return-may-land-in-another-warehouse). Order 109
 * is Toko Melati's and ships from Gudang Cabang — but Melati returns to Gudang Pusat, so once it is a return Gudang Pusat
 * finds it under Semua (and handles it on Retur). Before it is a return it is none of Gudang Pusat's business.
 */
export const TheReturnWarehouseFindsReturnsItDidNotShip: Story = {
  beforeEach: withOrdersInReturn(109n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-tab-all", {}, { timeout: 4000 }));
    await rowOf(canvasElement, 109n);
  },
};

/** …and not before: the same order, still processed at Gudang Cabang, is on none of Gudang Pusat's tabs. */
export const AnotherWarehousesLiveOrderIsNotListed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-tab-all", {}, { timeout: 4000 }));
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    await noRowOf(canvasElement, 109n);
  },
};

// ── The way back keeps the tab while the router is still behind (#265) ─────────────────────────────────────────────
// react-router commits every navigation inside a React transition (RouterProvider's `startTransition`): the history has
// a written query at once, `useLocation` only once that transition renders. Under the full run's load it rendered after
// the next clicks — Pengambilan clicked, the row's ⋯ › View Detail, and the order page's way back was Perlu konfirmasi
// (a-form-returns-where-it-was-opened). HOLDING THE COMMIT plays that machine every time: while `held.on`, the router's
// render of a Pengambilan address suspends — a transition that suspends keeps the screen it had — so the tab's own state is
// drawn and the rows answer, while the page's `location` is still the address before the tab.
const held = { on: false, release: () => {}, wait: Promise.resolve() };

function holdTheRouter() {
  held.on = true;
  held.wait = new Promise<void>((resolve) => {
    held.release = () => {
      held.on = false;
      resolve();
    };
  });
}

function HoldTheCommit({ children }: { children: ReactNode }) {
  const { search } = useLocation();
  if (held.on && search.includes("step=confirm")) throw held.wait;

  return <>{children}</>;
}

// Built once, at module scope (pageStory.tsx). The order's page is the real one: its Back is what the story presses.
const HeldList = routedPage(
  [
    {
      path: "/warehouse-orders",
      element: (
        <Suspense fallback={null}>
          <HoldTheCommit>
            <PickQueuePage />
            <LocationProbe hidden />
          </HoldTheCommit>
        </Suspense>
      ),
    },
    { path: "/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
  ],
  "/warehouse-orders",
);

/**
 * PENGAMBILAN, THEN VIEW DETAIL AT ONCE — the order page's Back is Pengambilan (a-form-returns-where-it-was-opened): the
 * row's View Detail carries the list's address as the list last wrote it, not the router's address still committing.
 */
export const TheWayBackKeepsTheTabBeforeTheRouterCatchesUp: Story = {
  name: "Pengambilan, then View Detail at once — Back is Pengambilan",
  render: () => <HeldList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("pick-tab-confirm", {}, { timeout: 4000 });
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    holdTheRouter();
    try {
      await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
      await rowOf(canvasElement, PROCESSED_HERE.id);
      // The machine as the full run had it: Pengambilan drawn, the router's address still the one before the tab.
      await expect(canvas.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
      await expect(canvas.getByTestId("location-search").textContent).toBe("");

      const menu = await openMenuOf(canvasElement, PROCESSED_HERE.id);
      await pickRowMenuItem(menu, `pick-queue-detail-${PROCESSED_HERE.id}`);
      await canvas.findAllByTestId("warehouse-order-back", {}, { timeout: 5000 });
    } finally {
      held.release();
    }

    await userEvent.click(canvas.getAllByTestId("warehouse-order-back")[0]!);
    await waitFor(() => expect(canvas.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?step=confirm");
  },
};
