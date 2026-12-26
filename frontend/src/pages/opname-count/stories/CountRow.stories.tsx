import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { fillIn } from "../../../components/inputs/fillInStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_COUNT_META, RackA1, loaded } from "./kit";

// COUNTING — one product's card. The first stories are docs/acceptances/inventory/opname.md's `frontend` givens of *count
// row*, *recount row* and *mark row counted*, as the given's `warehouse:owner` (backlog #196) — the screen is the same for
// every warehouse role; the rest are the card's other rules.
//
// Count #15 at Gudang Pusat (opnameFixtures.ts): Rak A-01-1's Minyak (row 1504) is not counted yet, its book 6 — the
// seed's `Product 1` on `Rack 1`. Counted 4 it is 2 short, the shape of the given's 5 in system, counted 3.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count/CountRow",
  ...OPNAME_COUNT_META,
  component: RackA1,
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const ROW = "1504";

/** Counts row 1504 once, as a person at the shelf types it. */
async function countOnce(canvasElement: HTMLElement, n: string) {
  const canvas = await loaded(canvasElement, `opname-count-row-${ROW}`);
  const card = canvas.getByTestId(`opname-count-row-${ROW}`);
  await userEvent.type(within(card).getByTestId(`opname-count-input-${ROW}`), n, { delay: 40 });
  await userEvent.click(within(card).getByTestId(`opname-count-submit-${ROW}`));
  // The count is in once its reasons can be written.
  await waitFor(() => expect(within(card).getByTestId(`opname-count-mark-${ROW}`)).toBeVisible(), { timeout: 5000 });
  return within(card);
}

/**
 * opname.md 12 — `warehouse:owner` wants to count a rack (Rack 1 · Product 1 5 in system · counted 3) → system figure
 * and difference −2 shown · a lost draft of 2 from the system, waiting for its reason · can count again one more time
 * (recount once).
 */
export const Opname12ACountShortRevealsTheLostDraft: Story = {
  name: "opname.md 12 — counted short",
  play: async ({ canvasElement }) => {
    const card = await countOnce(canvasElement, "4");

    // The system figure and the difference.
    await expect(card.getByTestId(`opname-count-expected-${ROW}`)).toHaveTextContent("6");
    await expect(card.getByTestId(`opname-count-difference-${ROW}`)).toHaveTextContent("−2");
    // The system's lost draft of 2, its reason still empty — Mark Counted waits for it.
    await expect(card.getByTestId(`opname-count-drafts-${ROW}`)).toHaveTextContent(/Lost\s*2/);
    await expect(card.getByTestId(`opname-count-lost-note-${ROW}`)).toHaveValue("");
    await expect(card.getByTestId(`opname-count-mark-${ROW}`)).toBeDisabled();
    // One recount is offered.
    await expect(card.getByTestId(`opname-count-recount-${ROW}`)).toBeVisible();
  },
};

/**
 * opname.md 15 — `warehouse:owner` wants to count a rack (Rack 1 · Product 1 5 in system · counted 3 · recounted 4) →
 * cannot count a third time, recount once no longer shown.
 */
export const Opname15NoThirdCount: Story = {
  name: "opname.md 15 — no third count",
  play: async ({ canvasElement }) => {
    const card = await countOnce(canvasElement, "4");

    await userEvent.click(card.getByTestId(`opname-count-recount-${ROW}`));
    await userEvent.type(card.getByTestId(`opname-count-input-${ROW}`), "5", { delay: 40 });
    await userEvent.click(card.getByTestId(`opname-count-submit-${ROW}`));

    // The recount stands — and neither a count box nor Recount is left.
    await waitFor(() => expect(card.getByTestId(`opname-count-counted-${ROW}`)).toHaveTextContent("5"), { timeout: 5000 });
    await expect(card.queryByTestId(`opname-count-input-${ROW}`)).toBeNull();
    await expect(card.queryByTestId(`opname-count-recount-${ROW}`)).toBeNull();
  },
};

/**
 * opname.md 18 — `warehouse:owner` wants to count a rack (Rack 1 · Product 1 5 in system · counted 3 · no reason for
 * lost) → cannot mark counted, says every draft needs a reason.
 */
export const Opname18NoReasonNoMark: Story = {
  name: "opname.md 18 — a draft needs its reason",
  play: async ({ canvasElement }) => {
    const card = await countOnce(canvasElement, "4");

    await expect(card.getByTestId(`opname-count-mark-${ROW}`)).toBeDisabled();
    await expect(card.getByTestId(`opname-count-needs-reason-${ROW}`)).toHaveTextContent("Write the reason first.");
  },
};

// BLIND, THEN REVEALED (a-count-is-blind-then-revealed): no system figure until the count is in — the row says to count
// first. Then the difference, its reason, and Mark Counted.
export const BlindThenRevealed: Story = {
  name: "Blind, then revealed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, `opname-count-row-${ROW}`);
    const card = canvas.getByTestId(`opname-count-row-${ROW}`);

    // The book's 6 is nowhere on the row.
    await expect(within(card).getByTestId(`opname-count-expected-${ROW}`)).toHaveTextContent("—");
    await expect(within(card).getByTestId(`opname-count-count-first-${ROW}`)).toBeVisible();
    await expect(card).not.toHaveTextContent("6");

    const shown = await countOnce(canvasElement, "5");
    await expect(shown.getByTestId(`opname-count-expected-${ROW}`)).toHaveTextContent("6");
    await expect(shown.getByTestId(`opname-count-difference-${ROW}`)).toHaveTextContent("−1");
    await fillIn(shown.getByTestId(`opname-count-lost-note-${ROW}`), "Tidak ketemu");
    await userEvent.click(shown.getByTestId(`opname-count-mark-${ROW}`));
    await waitFor(() => expect(shown.getByTestId("opname-row-state-counted")).toBeInTheDocument());
  },
};

// THE BOX STARTS AT 0, and a place found empty is sent as it is. The first digit takes the 0's place, and a cleared box
// sends nothing.
export const StartsAtZero: Story = {
  name: "Starts at 0",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, `opname-count-row-${ROW}`);
    const card = within(canvas.getByTestId(`opname-count-row-${ROW}`));
    const box = card.getByTestId(`opname-count-input-${ROW}`);

    await expect(box).toHaveValue("0");
    await expect(card.getByTestId(`opname-count-submit-${ROW}`)).toBeEnabled();
    await typeNumber(box, "12");
    await expect(box).toHaveValue("12");
    await userEvent.clear(box);
    await waitFor(() => expect(card.getByTestId(`opname-count-submit-${ROW}`)).toBeDisabled());
    await typeNumber(box, "0");
    await userEvent.click(card.getByTestId(`opname-count-submit-${ROW}`));

    await waitFor(() => expect(card.getByTestId(`opname-count-counted-${ROW}`)).toHaveTextContent("0"), { timeout: 5000 });
    await expect(card.getByTestId(`opname-count-difference-${ROW}`)).toHaveTextContent("−6");
  },
};

// THE RECOUNT REPLACES THE COUNT (a-row-keeps-only-its-latest-count) — with nothing left to explain, it is marked at once.
export const RecountMatches: Story = {
  name: "The recount matches",
  play: async ({ canvasElement }) => {
    const card = await countOnce(canvasElement, "5");

    await userEvent.click(card.getByTestId(`opname-count-recount-${ROW}`));
    await userEvent.type(card.getByTestId(`opname-count-input-${ROW}`), "6", { delay: 40 });
    await userEvent.click(card.getByTestId(`opname-count-submit-${ROW}`));

    await waitFor(() => expect(card.getByTestId(`opname-count-matches-${ROW}`)).toBeVisible(), { timeout: 5000 });
    await expect(card.getByTestId(`opname-count-difference-${ROW}`)).toHaveTextContent("0");
    await expect(card.getByTestId(`opname-count-mark-${ROW}`)).toBeEnabled();
  },
};

// MORE THAN THE SYSTEM HAS: the surplus is the system's figure too, and needs its reason.
export const CountedOver: Story = {
  name: "Counted over",
  play: async ({ canvasElement }) => {
    const card = await countOnce(canvasElement, "8");

    await expect(card.getByTestId(`opname-count-difference-${ROW}`)).toHaveTextContent("+2");
    await expect(card.queryByTestId(`opname-count-broken-${ROW}`)).toBeNull();
    await expect(card.getByTestId(`opname-count-mark-${ROW}`)).toBeDisabled();
    await fillIn(card.getByTestId(`opname-count-surplus-note-${ROW}`), "Terselip di belakang");
    await expect(card.getByTestId(`opname-count-mark-${ROW}`)).toBeEnabled();
  },
};

// BROKEN MOVES THE LOST (a-short-rack-gets-a-lost-draft-from-the-system): Tepung is short 2; one was torn and thrown away,
// so the lost draft becomes 1 — and each draft needs its reason.
export const BrokenMovesTheLost: Story = {
  name: "Broken comes off the lost",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1505");
    const card = within(canvas.getByTestId("opname-count-row-1505"));

    await expect(card.getByTestId("opname-count-difference-1505")).toHaveTextContent("−2");
    await userEvent.type(card.getByTestId("opname-count-broken-1505"), "1", { delay: null });
    await fillIn(await card.findByTestId("opname-count-broken-note-1505"), "Sobek, dibuang");
    await expect(card.getByTestId("opname-count-mark-1505")).toBeDisabled();
    await fillIn(card.getByTestId("opname-count-lost-note-1505"), "Tidak ketemu");
    await userEvent.click(card.getByTestId("opname-count-mark-1505"));

    const drafts = await card.findByTestId("opname-count-final-drafts-1505");
    await expect(drafts).toHaveTextContent("Broken1");
    await expect(drafts).toHaveTextContent("Lost1");
  },
};

// ON A PHONE it is counted by the same steps: the count, its reason, marked.
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const card = await countOnce(canvasElement, "5");

    await expect(within(canvasElement).getByTestId(`opname-count-row-${ROW}`)).toHaveAttribute("data-layout", "stack");
    await expect(card.getByTestId(`opname-count-difference-${ROW}`)).toHaveTextContent("−1");
    await expect(card.getByTestId(`opname-count-mark-${ROW}`)).toBeDisabled();
    await fillIn(card.getByTestId(`opname-count-lost-note-${ROW}`), "Tidak ketemu");
    await userEvent.click(card.getByTestId(`opname-count-mark-${ROW}`));
    await waitFor(() => expect(card.getByTestId("opname-row-state-counted")).toBeInTheDocument());
  },
};

// A COUNTED ROW IS LOCKED to its counter (a-counted-row-is-read-only-until-sent-back).
export const CountedIsLocked: Story = {
  name: "Locked once counted",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1501");
    const card = within(canvas.getByTestId("opname-count-row-1501"));

    await expect(card.queryByTestId("opname-count-input-1501")).toBeNull();
    await expect(card.queryByTestId("opname-count-recount-1501")).toBeNull();
    await expect(card.getByTestId("opname-count-final-drafts-1501")).toHaveTextContent("Karung sobek, dibuang");
  },
};
