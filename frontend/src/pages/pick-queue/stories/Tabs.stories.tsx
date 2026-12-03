import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { LocationProbe, marker, routedPage } from "../../../../.storybook/pageStory";
import { orders, teams } from "../../../../.storybook/fixtures";
import { returnAcceptScenario, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { PickQueuePage } from "../index";
import { LIST_META, NEW_HERE, PACKED_HERE, PROCESSED_HERE, noRowOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the tabs: the warehouse's steps, counted, and Retur — the returns coming back to this
// warehouse and only those.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Tabs",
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
    await canvas.findByTestId("pick-tab-return", {}, { timeout: 4000 });

    await waitFor(() =>
      expect(tabWords(canvasElement)).toEqual([
        "Perlu konfirmasi",
        "Dikemas",
        "Selesai dikemas",
        "Sudah diserahkan",
        "Retur",
        "Semua",
      ]),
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

// ── Retur (the-warehouse-list-has-a-returns-tab) ───────────────────────────────────────────────────────────────────

const RETURNED_ROW = orders.find((o) => o.id === 110n)!;

const AtReturnsProbe = routedPage(
  [
    { path: "/warehouse-orders", element: <><PickQueuePage /><LocationProbe /></> },
    marker("/warehouse-orders/:orderId/detail", "at-order-page"),
  ],
  "/warehouse-orders",
);

/**
 * RETUR IS BOTH — the parcels on their way back (110, `return`) and the ones accepted (102, `return_completed`), counted
 * together, after Sudah diserahkan, and kept in the URL; a pending order is not on it. A row opens its pick page.
 */
export const TheReturnsTabListsBoth: Story = {
  beforeEach: () => {
    returnAcceptScenario.inReturn = [110n];
    returnAcceptScenario.accepted = [102n];
  },
  render: () => <AtReturnsProbe />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = await canvas.findByTestId("pick-tab-return", {}, { timeout: 4000 });

    // After Sudah diserahkan, before Semua.
    const order = [...canvasElement.querySelectorAll("[data-testid^='pick-tab-']:not([data-testid^='pick-tab-count-'])")].map(
      (el) => el.getAttribute("data-testid"),
    );
    await expect(order).toEqual([
      "pick-tab-toConfirm",
      "pick-tab-confirm",
      "pick-tab-packed",
      "pick-tab-handover",
      "pick-tab-return",
      "pick-tab-all",
    ]);
    await waitFor(() => expect(canvas.getByTestId("pick-tab-count-return")).toHaveTextContent("2"));

    await userEvent.click(tab);
    await rowOf(canvasElement, 110n);
    await rowOf(canvasElement, 102n);
    await noRowOf(canvasElement, 101n);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("step=return"));

    const kenanga = teams.find((team) => team.id === RETURNED_ROW.teamId)!;
    await userEvent.click(await within(await rowOf(canvasElement, 110n)).findByText(kenanga.name, { exact: false }));
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/**
 * THE CONFIGURED RETURN WAREHOUSE SEES WHAT IS COMING BACK TO IT (a-return-may-land-in-another-warehouse). Order 109 is
 * Toko Melati's and ships from Gudang Cabang — but Melati returns to Gudang Pusat, so once it is a return it is on Gudang
 * Pusat's Retur tab, beside its own. Before it is a return it is none of Gudang Pusat's business.
 */
export const TheReturnWarehouseListsReturnsItDidNotShip: Story = {
  beforeEach: withOrdersInReturn(109n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("pick-tab-return", {}, { timeout: 4000 }));
    await rowOf(canvasElement, 109n);

    await userEvent.click(canvas.getByTestId("pick-tab-all"));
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
