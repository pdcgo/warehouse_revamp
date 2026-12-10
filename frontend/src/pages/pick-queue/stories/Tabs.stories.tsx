import { Suspense, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { LocationProbe, marker, routedPage } from "../../../../.storybook/pageStory";
import { orders, teams } from "../../../../.storybook/fixtures";
import { returnAcceptScenario, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { WarehouseOrderPickPage } from "../../warehouse-order-pick";
import { PickQueuePage } from "../index";
import { LIST_META, NEW_HERE, PACKED_HERE, PROCESSED_HERE, noRowOf, openMenuOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the tabs: the warehouse's steps, counted, then Semua. No Retur: the returns are handled by
// Retur in Barang Masuk (returns-are-handled-by-retur-not-the-order-list) — an order in return is found under Semua.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/List/Tabs",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each tab's own word, its count left out — in the order the row draws them. */
function tabWords(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll("[data-testid^='pick-tab-']:not([data-testid^='pick-tab-count-'])")].map((el) => {
    const all = el.textContent ?? "";
    const count = el.querySelector("[data-testid^='pick-tab-count-']")?.textContent ?? "";
    return all.slice(0, all.length - count.length).trim();
  });
}

/**
 * THE STEPS READ DIKEMAS, THEN SELESAI DIKEMAS (the-steps-read-dikemas-then-selesai-dikemas) — processed is Dikemas and
 * packed is Selesai dikemas, side by side: the switched-off Selesai dikemas tab that stood ahead of its status is gone, its
 * step the real `packed` now. A row's badge reads its tab's word.
 */
export const TheStepsReadDikemasThenSelesaiDikemas: Story = {
  name: "Dikemas, then Selesai dikemas",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("pick-tab-all", {}, { timeout: 4000 });

    await waitFor(() =>
      expect(tabWords(canvasElement)).toEqual(["Perlu konfirmasi", "Dikemas", "Selesai dikemas", "Sudah diserahkan", "Semua"]),
    );
    await expect(canvas.queryByTestId("pick-tab-packedDone")).toBeNull();

    // Dikemas lists the processed orders, each badge reading Dikemas…
    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    const processed = await rowOf(canvasElement, PROCESSED_HERE.id);
    await expect(within(processed).getByTestId(`order-status-${OrderStatus.PROCESSED}`)).toHaveTextContent(/^Dikemas$/);

    // …and Selesai dikemas the packed ones, reading Selesai dikemas.
    await userEvent.click(canvas.getByTestId("pick-tab-packed"));
    const packed = await rowOf(canvasElement, PACKED_HERE.id);
    await expect(within(packed).getByTestId(`order-status-${OrderStatus.PACKED}`)).toHaveTextContent(/^Selesai dikemas$/);
  },
};

/**
 * THE TABS ARE THE WAREHOUSE'S STEPS (owner — `the-warehouse-tabs-are-the-processed-steps`): it opens
 * on Perlu konfirmasi with its count, Dikemas narrows to processed only, and Sudah diserahkan — a
 * status of its own now (shipping) — is a real tab with its count.
 */
export const TheTabsAreTheWarehousesSteps: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByTestId("pick-tab-count-toConfirm")).toHaveTextContent(String(NEW_HERE.length)),
    );
    await expect(canvas.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    // Each count in the main tone, red (owner: *"angka di tab buat merah"*) — on a tab chosen or not.
    for (const id of ["toConfirm", "handover"]) {
      const [r, g, b] = getComputedStyle(canvas.getByTestId(`pick-tab-count-${id}`)).color.match(/\d+/g)!.map(Number);
      await expect(r! - Math.max(g!, b!)).toBeGreaterThan(60);
    }
    await expect(canvas.getByTestId("pick-tab-handover")).toBeEnabled();
    await expect(canvas.getByTestId("pick-tab-count-handover")).toBeInTheDocument();

    // …and a row says what its tab says — "To confirm", not the status's own "Pending".
    const row = await rowOf(canvasElement, NEW_HERE[0]!.id);
    await expect(within(row).getByTestId(`order-status-${OrderStatus.PENDING}`)).toHaveTextContent("To confirm");

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    for (const o of NEW_HERE) {
      await waitFor(() =>
        expect(canvas.queryByTestId(`pick-queue-row-${o.id}`) ?? canvas.queryByTestId(`pick-queue-block-${o.id}`)).toBeNull(),
      );
    }
  },
};

// ── No Retur here (returns-are-handled-by-retur-not-the-order-list) ───────────────────────────────────────────────

const RETURNED_ROW = orders.find((o) => o.id === 110n)!;

const AtOldReturnsTab = routedPage(
  [
    { path: "/outbound/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> },
    marker("/outbound/warehouse-orders/:orderId/detail", "at-order-page"),
  ],
  "/outbound/warehouse-orders?step=return",
);

/**
 * THE RETURNS ARE RETUR'S, NOT THE ORDER LIST'S (owner: *"return di order warehouse tidak ditangani oleh pesanan tapi oleh
 * retur di barang masuk"*). The tabs end Sudah diserahkan · Semua — no Retur, no Receive a Return in the header — and an old
 * address with the Retur tab opens on the first tab. An order in return (110) and an accepted one (102) are still orders:
 * Semua finds them, as it finds every old order, and a row opens the order's page.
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

    const order = [...canvasElement.querySelectorAll("[data-testid^='pick-tab-']:not([data-testid^='pick-tab-count-'])")].map(
      (el) => el.getAttribute("data-testid"),
    );
    await expect(order).toEqual(["pick-tab-toConfirm", "pick-tab-confirm", "pick-tab-packed", "pick-tab-handover", "pick-tab-all"]);
    await expect(canvas.queryByTestId("pick-tab-return")).toBeNull();
    // The old ?step=return is no tab — the list opens on Perlu konfirmasi.
    await waitFor(() => expect(canvas.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true"));
    await noRowOf(canvasElement, 110n);
    // No Receive a Return, inline or behind the header's ⋯.
    await expect(canvas.queryByTestId("pick-queue-receive")).toBeNull();

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
    await rowOf(canvasElement, 110n);
    await rowOf(canvasElement, 102n);

    const kenanga = teams.find((team) => team.id === RETURNED_ROW.teamId)!;
    await userEvent.click(await within(await rowOf(canvasElement, 110n)).findByText(kenanga.name, { exact: false }));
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
// the next clicks — Dikemas clicked, the row's ⋯ › Pick Order, and the pick page's way back was Perlu konfirmasi
// (a-form-returns-where-it-was-opened). HOLDING THE COMMIT plays that machine every time: while `held.on`, the router's
// render of a Dikemas address suspends — a transition that suspends keeps the screen it had — so the tab's own state is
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

// Built once, at module scope (pageStory.tsx). The pick page is the real one: its Back is what the story presses.
const HeldList = routedPage(
  [
    {
      path: "/outbound/warehouse-orders",
      element: (
        <Suspense fallback={null}>
          <HoldTheCommit>
            <PickQueuePage />
            <LocationProbe hidden />
          </HoldTheCommit>
        </Suspense>
      ),
    },
    { path: "/outbound/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
  ],
  "/outbound/warehouse-orders",
);

/**
 * DIKEMAS, THEN PICK ORDER AT ONCE — the pick page's Back is Dikemas (a-form-returns-where-it-was-opened): the row's
 * Pick Order carries the list's address as the list last wrote it, not the router's address still committing.
 */
export const TheWayBackKeepsTheTabBeforeTheRouterCatchesUp: Story = {
  name: "Dikemas, then Pick Order at once — Back is Dikemas",
  render: () => <HeldList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("pick-tab-confirm", {}, { timeout: 4000 });
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    holdTheRouter();
    try {
      await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
      await rowOf(canvasElement, PROCESSED_HERE.id);
      // The machine as the full run had it: Dikemas drawn, the router's address still the one before the tab.
      await expect(canvas.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
      await expect(canvas.getByTestId("location-search").textContent).toBe("");

      const menu = await openMenuOf(canvasElement, PROCESSED_HERE.id);
      await pickRowMenuItem(menu, `pick-queue-open-${PROCESSED_HERE.id}`);
      await canvas.findByTestId("pick-order-back", {}, { timeout: 5000 });
    } finally {
      held.release();
    }

    await userEvent.click(canvas.getByTestId("pick-order-back"));
    await waitFor(() => expect(canvas.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?step=confirm");
  },
};
