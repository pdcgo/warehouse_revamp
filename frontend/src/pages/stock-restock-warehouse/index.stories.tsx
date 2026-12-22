import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, pickTeam, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { documentShares } from "../../../.storybook/documentShares";
import { STOCK_TEAM, STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { stockRestock } from "../../../.storybook/stockStub";
import { cropToTheGreen, halvesPng } from "../../components/inputs/imageCropStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockWarehousePage } from "./index";

// ⚠ stock_thoni — the restocks coming to Gudang Pusat (11) (docs/business/stock_thoni/restock_flow.md), in the look of
// the inbound restock list (tampilan-ikut-layar-yang-ada): Toko Anggrek's 601 ongoing, 602 arrived (extra fee 5.000),
// 603 received, 604 cancelled, and Toko Melati's 606 ongoing. 605 goes to Gudang Cabang — never here.

const ROUTES = [
  { path: "/stock/restock", element: <StockRestockWarehousePage /> },
  marker("/stock/restock/:txId", "at-restock-detail"),
  marker("/stock/restock/:txId/placement", "at-placement"),
];
const Routed = routedPage(ROUTES, "/stock/restock");
// The list opened on a date type and a window — 604 was cancelled 11 days ago, 603 received 7 days ago.
const CancelledLastMonth = routedPage(ROUTES, "/stock/restock?date=cancelled&range=1m");
const CourierNinetyOne = routedPage(ROUTES, "/stock/restock?courier=91");

const meta = {
  title: "Pages/Stock/Restock Warehouse",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta<typeof Routed>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-row-601", {}, { timeout: 4000 });
  return canvas;
}

const rowIds = (canvas: ReturnType<typeof within>) =>
  canvas.getAllByTestId(/^restock-row-\d+$/).map((el: HTMLElement) => el.dataset.testid!.replace("restock-row-", ""));

// ── The screen ──────────────────────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // What comes to THIS warehouse, from every team — 605 goes to another warehouse and is not here.
    await expect(rowIds(canvas).sort()).toEqual(["601", "602", "603", "604", "606"]);
    await expect(canvas.queryByTestId("restock-row-605")).toBeNull();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("restock-list-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId("restock-action-arrive-601")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

// The warehouse never sees what the goods cost — only the extra fee it noted at the door.
export const NeverShowsTheGoodsValue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryAllByTestId(/^restock-value-/)).toHaveLength(0);
    await expect(canvas.getByTestId("restock-list-table")).not.toHaveTextContent("2.460.000");
    await expect(canvas.getByTestId("restock-extra-fee-602")).toHaveTextContent("5.000");
  },
};

// Tandai Tiba only while on its way; Penempatan only once arrived; a record offers nothing.
export const ActsFollowTheStatus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-action-arrive-601")).toBeVisible();
    await expect(canvas.queryByTestId("restock-action-place-601")).toBeNull();
    await expect(canvas.getByTestId("restock-action-place-602")).toBeVisible();
    await expect(canvas.queryByTestId("restock-action-arrive-602")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-arrive-603")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-place-603")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-arrive-604")).toBeNull();
  },
};

// Mark Arrived with an extra courier fee and its note's photo: the photo is shared with the selling team billed the fee and
// sent as the proof, and the placement page opens at once.
export const MarkArrivedWithAnExtraFee: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-arrive-601"));

    const fee = await screen.findByTestId("stock-arrive-fee");
    await waitFor(() => expect(fee).toBeVisible());
    // The note's photo is offered only once a fee is typed — RestockArrive keeps it only beside one.
    await expect(screen.queryByTestId("stock-arrive-proof-field")).toBeNull();
    await userEvent.type(fee, "7000", { delay: 40 });

    await userEvent.upload(await screen.findByTestId("stock-arrive-proof-input"), await halvesPng("nota.png", 1200, 800));
    await waitFor(() => expect(screen.getByTestId("stock-arrive-proof-shown")).toHaveAttribute("data-state", "kept"));
    // Cropped, so a new file goes up in its place — and the arrive sends that one.
    await cropToTheGreen("stock-arrive-proof");
    await waitFor(() => expect(screen.getByTestId("stock-arrive-proof-shown")).toHaveTextContent("nota.jpg"));
    await waitFor(() => expect(screen.getByTestId("stock-arrive-proof-shown")).toHaveAttribute("data-state", "kept"));
    await userEvent.click(screen.getByTestId("stock-arrive-confirm"));

    // Arrived, so straight on to putting it away — the placement page, not back to the list.
    await canvas.findByTestId("at-placement");
    const proof = stockRestock(601n).additionalShippingProofUrl;
    await expect(proof).toBeTruthy();
    await expect(documentShares).toContainEqual({ documentId: proof, withTeamId: STOCK_TEAM });
  },
};

export const PlaceOpensThePlacement: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-place-602"));
    await canvas.findByTestId("at-placement");
  },
};

// The From filter is the server's — Toko Melati's one restock.
export const FromATeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The team waits under More Filters, as the selling list's destination does.
    await userEvent.click(canvas.getByTestId("restock-inbound-filter-more"));
    await pickTeam(await screen.findByTestId("restock-inbound-from"), "SL-01");
    await waitFor(() => expect(rowIds(canvas)).toEqual(["606"]));
  },
};

export const StatusTabFilters: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-tab-ongoing"));
    await waitFor(() => expect(rowIds(canvas).sort()).toEqual(["601", "606"]));
  },
};

// Tanggal batal: a date type reads when the restock ENTERED that step — only 604 was cancelled within the month, and the
// trigger names the date it reads.
export const ADateTypeReadsItsStep: Story = {
  render: () => <CancelledLastMonth />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["604"]), { timeout: 4000 });
    await expect(canvas.getByTestId("restock-inbound-date")).toHaveTextContent("Date cancelled");
  },
};

// The selling list's filters, less the destination, the paying account and the supplier (owner: *"filterannya samakan
// dengan yang ada di selling serta tambahkan filter tim dan cs yang membuat restockan"*): one row; the team and the CS who
// raised it under More Filters; the courier and the product in the strip, or folded there — each with its icon.
export const FiltersMirrorTheSellingList: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const strip = canvas.getByTestId("restock-inbound-filter");
    const centres = [...strip.children]
      .map((c) => c.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map((r) => r.top + r.height / 2);
    await expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(8);

    await userEvent.click(canvas.getByTestId("restock-inbound-filter-more"));
    for (const id of ["from", "created-by-filter", "courier-filter", "product-filter"]) {
      await waitFor(() => expect(screen.getByTestId(`restock-inbound-${id}`)).toBeVisible());
      await expect(screen.getByTestId(`restock-inbound-${id}-icon`)).toBeVisible();
    }
    for (const id of ["warehouse", "paid-from", "supplier"]) {
      await expect(screen.queryByTestId(`restock-${id}-filter`)).toBeNull();
    }
  },
};

// The courier narrows — 601, 604 and Toko Melati's 606 went by courier 91.
export const CourierNarrows: Story = {
  render: () => <CourierNinetyOne />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(rowIds(canvas).sort()).toEqual(["601", "604", "606"]), { timeout: 4000 });
  },
};

// The product filter offers what was SENT HERE, any team's (RestockProductSearch) — 700, the cooking oil, came on 601.
export const TheProductFilterOffersWhatWasSentHere: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // Wherever it sits — in the strip, or folded under More Filters.
    let field = canvas.queryByTestId("restock-inbound-product-filter");
    if (!field) {
      await userEvent.click(canvas.getByTestId("restock-inbound-filter-more"));
      field = await screen.findByTestId("restock-inbound-product-filter");
    }
    await userEvent.click(within(field).getByRole("combobox"));
    await waitFor(() => expect(screen.getByRole("option", { name: /Minyak Goreng/ })).toBeVisible(), { timeout: 4000 });
  },
};

// The Created heading flips the list to oldest first — the box that has waited longest.
export const CreatedHeadingFlipsToOldestFirst: Story = {
  name: "Created Heading Flips to Oldest First",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const before = rowIds(canvas);
    await userEvent.click(canvas.getByTestId("restock-inbound-sort-created"));
    await waitFor(() => expect(rowIds(canvas)).toEqual([...before].reverse()));
  },
};
