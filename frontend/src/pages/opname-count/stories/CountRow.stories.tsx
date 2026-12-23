import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OpnameCountPage } from "../index";

// THE COUNT ROW — docs/acceptances/inventory/opname.md's `frontend` givens of *count row*, *recount row* and *mark row
// counted*, as the given's `warehouse:owner` (backlog #196). The screen is the same for every warehouse role; the
// owner is the given's.
//
// Count #15 at Gudang Pusat (opnameFixtures.ts): Rak A-01-1's Minyak (row 1504) is not counted yet, its book 6 — the
// seed's `Product 1` on `Rack 1`. Counted 4 it is 2 short, the shape of the given's 5 in system, counted 3.

const RackA1 = routedPage(
  [{ path: "/inventories/opname/sessions/:sessionId/count", element: <OpnameCountPage /> }],
  "/inventories/opname/sessions/15/count?rack=41",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count/CountRow",
  component: RackA1,
  parameters: { signedIn: true, dataRouter: true },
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
  const canvas = within(canvasElement);
  const card = await canvas.findByTestId(`opname-count-row-${ROW}`, {}, { timeout: 4000 });
  await userEvent.type(within(card).getByTestId(`opname-count-input-${ROW}`), n, { delay: 40 });
  await userEvent.click(within(card).getByTestId(`opname-count-submit-${ROW}`));
  await waitFor(() => expect(within(card).getByTestId(`opname-count-expected-${ROW}`)).toBeVisible(), { timeout: 5000 });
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
    await expect(card.getByTestId(`opname-count-needs-reason-${ROW}`)).toHaveTextContent(
      "Write a reason for every draft to mark it counted.",
    );
  },
};
