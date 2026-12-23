import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../../.storybook/fixtures";
import { userNamedForStory } from "../../../../.storybook/userStub";
import { fitsTheScreen, tabsDoNotOverlap, theBadgeIsWhole } from "../../../features/warehouseTransfer/storyPhone";
import { toastSays } from "../../../components/feedback/toastStory";
import { holdCard } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { AtIncoming, WAREHOUSE_META, loaded, openedByRoot, warehouseAt } from "./kit";

// TRANSFER WAREHOUSE ON A PHONE (the-transfer-lists-read-as-blocks-on-a-phone, accepted 2026-11-14) — below `md` the
// queue stops drawing its table. The block is the restock INBOUND block's shape: number · status; when; whose goods and
// who opened them, with the Root badge (the-inbound-row-says-who-and-when); the other end; the courier and the tracking
// number — the other warehouse in their place until it ships; what is in it. TAPPED, it is selected for the card over
// the blocks; HELD, it opens the transfer's page, where its own acts are
// (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open). No values — the goods are a selling team's.
//
// At the 390px it was accepted at, and at 320px. The page's other stories are grouped by the part of the screen they are
// about; what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/List/Phone",
  ...WAREHOUSE_META,
  globals: { viewport: { value: "phone390" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The blocks ───────────────────────────────────────────────────────────────────────────────────────────────────

// A BLOCK READS THE TRANSFER: whose goods and who opened them; where it goes; the parcel once shipped.
export const TheBlock: Story = {
  name: "A block reads the transfer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const block = canvas.getByTestId("transfer-row-601");

    await expect(block).toHaveTextContent("#601");
    await waitFor(() => expect(within(block).getByTestId("transfer-owner-601")).toHaveTextContent("Toko Melati"));
    await waitFor(() => expect(within(block).getByTestId("transfer-created-by-601")).toHaveTextContent("Ani Rahayu"));
    // Not shipped: the other warehouse stands where the courier will.
    await waitFor(() =>
      expect(within(within(block).getByTestId("transfer-parcel-601")).getByTestId("transfer-other-601")).toHaveTextContent(
        /^To warehouse\s*Gudang Cabang$/,
      ),
    );
    await expect(canvas.queryByTestId("transfer-action-pick-601")).toBeNull();
    // The parcel, once A has shipped it — the other warehouse on a line of its own.
    await expect(canvas.getByTestId("transfer-other-603")).toHaveTextContent(/^To Gudang Cabang$/);
    await expect(canvas.getByTestId("transfer-parcel-603")).toHaveTextContent("JNE7788990011");
    // Another team's goods leave here too, and the crew sees no values.
    await expect(canvas.getByTestId("transfer-row-609")).toBeInTheDocument();
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};

// THE MASUK TAB on a phone — the page names its line, the tab says which side (the-warehouses-transfers-are-one-line-with-two-tabs).
export const Incoming: Story = {
  name: "Incoming",
  render: () => <AtIncoming />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "transfer-row-608");

    const block = canvas.getByTestId("transfer-row-608");
    await expect(canvas.getByRole("heading", { name: "Transfers" })).toBeVisible();
    await expect(canvas.getByTestId("transfer-direction-incoming")).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(canvas.queryByTestId("transfer-row-601")).toBeNull());

    await waitFor(() => expect(within(block).getByTestId("transfer-other-608")).toHaveTextContent(/^From Gudang Cabang$/));
    await expect(within(block).getByTestId("transfer-parcel-608")).toHaveTextContent("SCP9988776655");
    await fitsTheScreen(canvasElement);
  },
};

// A HOLD OPENS THE TRANSFER.
export const TheBlockOpensTheTransfer: Story = {
  name: "A hold opens the transfer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await holdCard(canvas.getByTestId("transfer-row-601"));
    await canvas.findByTestId("at-transfer-detail");
  },
};

// ── Tapped, a card is selected (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open) ─────────────────────

// TAPPED, A CARD IS SELECTED — another tap puts another in or lets it go, and nothing opens its transfer. The card over
// the blocks opens one pick list for them all.
export const HeldIsSelected: Story = {
  name: "Tapped, a card is selected",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("transfer-bulk-hint")).toHaveTextContent(/^Tap the transfers just opened/);
    await userEvent.click(canvas.getByTestId("transfer-other-601"));
    await waitFor(() => expect(canvas.getByTestId("transfer-row-601")).toHaveAttribute("data-picked"));
    await userEvent.click(canvas.getByTestId("transfer-row-609"));
    await expect(canvas.getByTestId("transfer-bulk-count")).toHaveTextContent("2");
    await expect(screen.queryByRole("dialog")).toBeNull();
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();

    await userEvent.click(canvas.getByTestId("transfer-bulk-pick"));
    const page = await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
    await expect(within(page).getByTestId("pick-order-row-601")).toBeInTheDocument();
    await expect(within(page).getByTestId("pick-order-row-609")).toBeInTheDocument();
  },
};

// ONE THAT CANNOT BE SELECTED SAYS WHY when tapped — and opens nothing.
export const HeldButNotSelectable: Story = {
  name: "One that cannot be selected says why",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-row-607"));
    await toastSays("Only transfers just opened can be selected to pick.");
    await expect(canvas.getByTestId("transfer-row-607")).not.toHaveAttribute("data-picked");
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
  },
};

// LET GO BY A SECOND TAP — and a hold still opens the transfer, picked or not.
export const LetGoTapsOpenAgain: Story = {
  name: "Let go by a second tap, a hold opens",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-row-601"));
    await waitFor(() => expect(canvas.getByTestId("transfer-row-601")).toHaveAttribute("data-picked"));
    await userEvent.click(canvas.getByTestId("transfer-row-601"));
    await waitFor(() => expect(canvas.getByTestId("transfer-row-601")).not.toHaveAttribute("data-picked"));
    await expect(canvas.queryByTestId("at-transfer-detail")).toBeNull();
    await holdCard(canvas.getByTestId("transfer-row-601"));
    await canvas.findByTestId("at-transfer-detail");
  },
};

// ── Who opened it ────────────────────────────────────────────────────────────────────────────────────────────────

// OPENED BY ROOT FROM OUTSIDE: the owner line names Fajar with the "by Root team" badge, whole, inside the block.
export const OpenedByRootFromOutside: Story = {
  name: "Opened by Root from outside",
  beforeEach: openedByRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const created = await canvas.findByTestId("transfer-created-by-601");

    await waitFor(() => expect(created).toHaveTextContent("Fajar Nugroho"));
    await theBadgeIsWhole(canvasElement, "601", "transfer-owner-601");
    await expect(within(canvas.getByTestId("transfers-table")).getAllByTestId("root-team-badge")).toHaveLength(1);
  },
};

// LONG NAMES ON THE NARROWEST PHONE — a long shop, a long person and a long other warehouse: the owner line wraps rather
// than cut the badge off, the other end wraps at full width, and nothing runs past the edge.
const LONG_OWNER = "Toko Melati Sejahtera Abadi Grosir Sembako Bandung";
const LONG_OTHER = "Gudang Cabang Surabaya Timur Rungkut Industri Blok C";
const LONG_PERSON = "Fajar Nugroho Wicaksono Adiputra Prasetyo";

function longNames() {
  const owner = teams.find((t) => t.id === 12n)!;
  const other = teams.find((t) => t.id === 14n)!;
  const was = [owner.name, other.name];
  owner.name = LONG_OWNER;
  other.name = LONG_OTHER;
  userNamedForStory(66n, LONG_PERSON);
  openedByRoot();

  return () => {
    owner.name = was[0]!;
    other.name = was[1]!;
  };
}

export const ALongNameAt320: Story = {
  name: "Long names at 320px",
  globals: { viewport: { value: "mobile1" } },
  beforeEach: longNames,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(320);
    await waitFor(() => expect(canvas.getByTestId("transfer-owner-601")).toHaveTextContent(LONG_OWNER));
    await waitFor(() => expect(canvas.getByTestId("transfer-created-by-601")).toHaveTextContent(LONG_PERSON));
    await waitFor(() => expect(canvas.getByTestId("transfer-other-601")).toHaveTextContent(LONG_OTHER));
    await theBadgeIsWhole(canvasElement, "601", "transfer-owner-601");
    await fitsTheScreen(canvasElement);
  },
};

export const At320: Story = {
  name: "At 320px",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await expect(window.innerWidth).toBe(320);
    await tabsDoNotOverlap(canvasElement);
    await fitsTheScreen(canvasElement);
  },
};

// ── Empty ────────────────────────────────────────────────────────────────────────────────────────────────────────

// AN EMPTY TAB says which status has none (an-empty-list-shows-a-hint); the pager stays on screen.
const AtEmptyTab = warehouseAt("/inventories/transfer?direction=incoming&status=cancelled");

export const AnEmptyTab: Story = {
  name: "Empty: a status with none",
  render: () => <AtEmptyTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("transfers-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No cancelled transfers.");
    await expect(canvas.getByTestId("transfer-pager")).toBeVisible();
    await fitsTheScreen(canvasElement);
  },
};

// NOTHING MATCHES: Clear Filters takes the search back, from the URL too.
const AtNoMatch = warehouseAt("/inventories/transfer?q=zzz");

export const NothingMatches: Story = {
  name: "Empty: nothing matches",
  render: () => <AtNoMatch />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("transfers-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent("No transfers match.");
    await fitsTheScreen(canvasElement);
    await userEvent.click(canvas.getByTestId("transfers-empty-clear"));
    await canvas.findByTestId("transfer-row-601", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("q="));
  },
};

// ── In Indonesian ────────────────────────────────────────────────────────────────────────────────────────────────

export const Indonesian: Story = {
  name: "In Indonesian",
  globals: { locale: "id", viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByRole("heading", { name: "Transfer Stok" })).toBeVisible();
    await expect(canvas.getByTestId("transfer-direction-outgoing")).toHaveTextContent("Keluar");
    await expect(canvas.getByTestId("transfer-direction-incoming")).toHaveTextContent("Masuk");
    await waitFor(() => expect(canvas.getByTestId("transfer-other-601")).toHaveTextContent(/^Ke gudang\s*Gudang Cabang$/));
    await waitFor(() => expect(canvas.getByTestId("transfer-created-by-601")).toHaveTextContent("Ani Rahayu"));
    await expect(canvas.getByTestId("transfer-tab-all")).toHaveTextContent("Semua Status");
    await tabsDoNotOverlap(canvasElement);
    await fitsTheScreen(canvasElement);
  },
};

export const IndonesianEmptyTab: Story = {
  name: "In Indonesian: a status with none",
  globals: { locale: "id", viewport: { value: "phone390" } },
  render: () => <AtEmptyTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("transfers-empty", {}, { timeout: 4000 });

    await expect(empty).toHaveTextContent(/^Tidak ada transfer \S+\.$/);
  },
};
