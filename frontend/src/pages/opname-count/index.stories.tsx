import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, inTabTitleFrame, routedPage, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { OpnameCountPage } from "./index";
import { menuDialogGivesTheFocusBack } from "../../components/chrome/rowMenuStory";
import { toastSays } from "../../components/feedback/toastStory";

// The stock count (accepted 2026-11-02) — counting at the shelf, on a phone (opname.md §How Staff Work On Session),
// laid out like Accept Delivery: rack tiles, then one three-column card per product.
//
// Count #15 at Gudang Pusat, as STAFF. Rak A-01-1 holds Beras (counted by Budi), Minyak (not counted — book 6) and
// Tepung (revealed short 2 — book 4, counted 2); A-01-2 holds Beras, Gula and a row at 0; B-02-1 holds nothing, and an
// `all` count lists it anyway.

const routed = (entry: string) =>
  routedPage([{ path: "/inventories/opname/sessions/:sessionId/count", element: <OpnameCountPage /> }], entry);

const Racks = routed("/inventories/opname/sessions/15/count");
const RackA1 = routed("/inventories/opname/sessions/15/count?rack=41");
const RackB1 = routed("/inventories/opname/sessions/15/count?rack=43");

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count",
  component: Racks,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-count-rack-41", {}, { timeout: 4000 });
    await tabTitleIs("Count #15 · PDC Warehouse");

    await expect(canvas.getByTestId("opname-count-rack-progress-41")).toHaveTextContent("1 of 3 counted");
    await expect(canvas.getByTestId("opname-count-rack-progress-42")).toHaveTextContent("2 of 3 counted");
    // An `all` count lists the empty rack too (an-all-count-visits-every-rack).
    await expect(canvas.getByTestId("opname-count-rack-progress-43")).toHaveTextContent("Nothing expected");
    // Each tile says its state at a glance.
    await expect(canvas.getByTestId("opname-count-rack-state-41")).toHaveTextContent("In progress");
    await expect(canvas.getByTestId("opname-count-rack-state-43")).toHaveTextContent("Empty");
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-count-row-1504", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("opname-count-rack-code")).toHaveTextContent("A-01-1");
    // The phone header is one row: Change Rack and Add Found fold into ⋯ (the-phone-header-is-one-row).
    await expect(canvas.getByTestId("opname-count-actions")).toBeInTheDocument();
    await expect(canvas.queryByTestId("opname-count-change-rack")).toBeNull();
  },
};

// BLIND, THEN REVEALED (a-count-is-blind-then-revealed): no book figure until the count is in — then a shortage gets
// the system's lost draft, and Mark Counted waits for its reason.
export const BlindThenRevealed: Story = {
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByTestId("opname-count-row-1504", {}, { timeout: 4000 });

    // Blind: the book's 6 is nowhere on the card — the frame says "hidden", and the difference waits for the count.
    await expect(within(card).queryByTestId("opname-count-expected-1504")).toBeNull();
    await expect(within(card).getByTestId("opname-count-hidden-1504")).toBeInTheDocument();
    await expect(within(card).getByTestId("opname-count-count-first-1504")).toBeInTheDocument();
    await expect(card).not.toHaveTextContent("6");

    await userEvent.type(within(card).getByTestId("opname-count-input-1504"), "5", { delay: 40 });
    await userEvent.click(within(card).getByTestId("opname-count-submit-1504"));

    // Revealed: expected 6, counted 5, short 1 — the lost draft is the system's.
    await waitFor(() => expect(within(card).getByTestId("opname-count-expected-1504")).toHaveTextContent("6"));
    await expect(within(card).getByTestId("opname-count-difference-1504")).toHaveTextContent("−1");
    await expect(within(card).getByTestId("opname-count-mark-1504")).toBeDisabled();

    await userEvent.type(within(card).getByTestId("opname-count-lost-note-1504"), "Tidak ketemu", { delay: 20 });
    await userEvent.click(within(card).getByTestId("opname-count-mark-1504"));
    await waitFor(() => expect(within(card).getByTestId("opname-row-state-counted")).toBeInTheDocument());
  },
};

// ONE RECOUNT, and it replaces the count (a-row-keeps-only-its-latest-count).
export const RecountOnce: Story = {
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByTestId("opname-count-row-1504", {}, { timeout: 4000 });

    await userEvent.type(within(card).getByTestId("opname-count-input-1504"), "5", { delay: 40 });
    await userEvent.click(within(card).getByTestId("opname-count-submit-1504"));
    await userEvent.click(await within(card).findByTestId("opname-count-recount-1504"));

    await userEvent.type(within(card).getByTestId("opname-count-input-1504"), "6", { delay: 40 });
    await userEvent.click(within(card).getByTestId("opname-count-submit-1504"));

    // The recount stands, the difference is gone, and no second recount is offered.
    await waitFor(() => expect(within(card).getByTestId("opname-count-counted-1504")).toHaveTextContent("6"));
    await expect(within(card).getByTestId("opname-count-difference-1504")).toHaveTextContent("0");
    await expect(within(card).queryByTestId("opname-count-recount-1504")).toBeNull();
    await expect(within(card).getByTestId("opname-count-mark-1504")).toBeEnabled();
  },
};

// BROKEN MOVES THE LOST (a-short-rack-gets-a-lost-draft-from-the-system): Tepung is short 2; one was torn and thrown away,
// so the lost draft becomes 1 — and each draft needs its reason.
export const BrokenMovesTheLost: Story = {
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByTestId("opname-count-row-1505", {}, { timeout: 4000 });

    await expect(within(card).getByTestId("opname-count-difference-1505")).toHaveTextContent("−2");
    await userEvent.type(within(card).getByTestId("opname-count-broken-1505"), "1", { delay: null });

    await userEvent.type(await within(card).findByTestId("opname-count-broken-note-1505"), "Sobek, dibuang", { delay: null });
    await expect(within(card).getByTestId("opname-count-mark-1505")).toBeDisabled();
    await userEvent.type(within(card).getByTestId("opname-count-lost-note-1505"), "Tidak ketemu", { delay: null });
    await userEvent.click(within(card).getByTestId("opname-count-mark-1505"));

    const drafts = await within(card).findByTestId("opname-count-final-drafts-1505");
    await expect(drafts).toHaveTextContent("Broken1");
    await expect(drafts).toHaveTextContent("Lost1");
  },
};

// A counted row is read-only to its counter (a-counted-row-is-read-only-until-sent-back).
export const CountedIsReadOnly: Story = {
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByTestId("opname-count-row-1501", {}, { timeout: 4000 });

    await expect(within(card).queryByTestId("opname-count-input-1501")).toBeNull();
    await expect(within(card).getByTestId("opname-count-final-drafts-1501")).toHaveTextContent("Karung sobek, dibuang");
  },
};

// AN EMPTY RACK: nothing expected — the counter adds what is really there.
export const EmptyRack: Story = {
  render: () => <RackB1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("opname-count-nothing-expected", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("opname-count-add-found")).toBeInTheDocument();
  },
};

// A found is picked from what this warehouse holds or has held (a-warehouse-picks-only-what-it-has-held): "karton" finds
// the two cartons held here, both at 0 now, and not Gula Merah's, whose team never had it here — it is not stock here yet
// (a-unit-never-stocked-here-comes-in-by-restock). Tepung's carton joins the count on this rack.
export const FoundPicksOnlyWhatWasHeldHere: Story = {
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-count-row-1504", {}, { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("opname-count-add-found"));
    const dialog = await screen.findByTestId("opname-found-dialog");
    // The dialog animates in — until it is visible, a click and the keys typed after it go nowhere.
    await waitFor(() => expect(dialog).toBeVisible());
    // ON A DESKTOP IT IS A DIALOG, NOT A SHEET — its own height, well short of the window (full screen is the phone's,
    // by the JS breakpoint; a responsive `size` once stretched it to the window).
    await waitFor(() => expect(dialog.getBoundingClientRect().height).toBeLessThan(window.innerHeight * 0.8));
    const input = within(dialog).getByRole("combobox");
    await userEvent.click(input);
    await userEvent.type(input, "karton", { delay: 20 });
    await waitFor(() => expect(input).toHaveValue("karton"));
    const option = await within(dialog).findByTestId("product-select-option-SL-03-ANG-004", {}, { timeout: 4000 });
    await waitFor(() => expect(option).toBeVisible());
    await expect(option).toHaveTextContent("Toko Anggrek");
    await expect(within(dialog).getByTestId("product-select-option-SL-03-ANG-002")).toBeVisible();
    await waitFor(() => expect(within(dialog).getAllByRole("option")).toHaveLength(2));
    await expect(within(dialog).queryByTestId("product-select-option-SL-03-ANG-006")).toBeNull();
    // Read again: the picker opens on its first page (a-product-picker-needs-no-two-letters), and the option found there
    // is redrawn when the typed answer lands — a click on the old node goes nowhere.
    await userEvent.click(within(dialog).getByTestId("product-select-option-SL-03-ANG-004"));

    await userEvent.click(within(dialog).getByTestId("opname-found-submit"));
    await toastSays("Tepung Terigu Serbaguna 1kg — Karton added to A-01-1");
    await expect(within(dialog).queryByTestId("opname-found-never-here")).toBeNull();
  },
};

/** ON A PHONE THE HEADER'S ⋯ › ADD FOUND GIVES THE FOCUS BACK TO THE ⋯ — every time (#246): the ⋯ menu lets go as it closes. */
export const PhoneAddFoundGivesTheFocusBack: Story = {
  name: "Phone — the header's ⋯ › Add Found gives the focus back to it",
  globals: { viewport: { value: "mobile2" } },
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-count-row-1504", {}, { timeout: 4000 });
    await menuDialogGivesTheFocusBack(canvas.getByTestId("opname-count-actions"), "opname-count-add-found");
  },
};
