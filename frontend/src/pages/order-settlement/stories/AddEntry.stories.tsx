import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { pickOption } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { AddEntryDialog, type EntryDraft } from "../../../features/settlement/AddEntryDialog";
import { userEvent } from "../../../lib/userEventStory";
import type { OrderSettlement, PostingRole, SettlementType } from "../model";

// ADD ENTRY'S `frontend` ACCEPTANCE GIVENS — docs/acceptances/settlement/order_settlement.md 7, 10, 11 and 13, each
// story named after its id, as selling:owner (`team_owner` on the form — the role the given names). The dialog hands its
// draft to the order page, which posts it as SettlementPost's `change` unchanged (SettlementTab.tsx) — so the draft's
// sign IS what the order's balance moves by; the server's half is TestOrderSettlementAcceptance_8/_9.
//
// ⚠ The dialog PORTALS: every query goes through `screen`.

const TODAY = "2026-11-10";
const OWNER: PostingRole = "team_owner";

/** An order of Shop 1 — with its sale of Rp 100.000 on the ledger, or none at all. */
function order(withSale: boolean): OrderSettlement {
  return {
    orderId: 501n,
    orderRef: "2611ACCAE",
    shopId: 21n,
    shopName: "Shop 1",
    teamName: "Selling 1",
    initialTotal: withSale ? 100_000 : 0,
    deductionTotal: 0,
    lastBalance: withSale ? -100_000 : 0,
    goodsCost: 30_000,
    entries: withSale
      ? [
          {
            id: "s1",
            uniqueId: "order-placed:501",
            settlementType: "initial_total",
            change: -100_000,
            balance: -100_000,
            sourceType: "order",
            actorName: "User 1",
            occurredOn: "2026-11-02",
            postedOn: "2026-11-02",
          },
        ]
      : [],
  };
}

/** Keeps the dialog open, counts every draft it hands up and shows the last one. */
function Harness({ settlement }: { settlement: OrderSettlement }) {
  const [open, setOpen] = useState(true);
  const [drafts, setDrafts] = useState<EntryDraft[]>([]);
  const last = drafts[drafts.length - 1];
  return (
    <>
      <AddEntryDialog
        open={open}
        onOpenChange={setOpen}
        today={TODAY}
        settlement={settlement}
        role={OWNER}
        onSubmit={(d) => setDrafts((all) => [...all, d])}
      />
      <div data-testid="drafts">{drafts.length}</div>
      {last && (
        <div data-testid="draft">
          {last.settlementType}:{String(last.change)}:{last.occurredOn}
        </div>
      )}
    </>
  );
}

const meta = {
  title: "Pages/Selling/Settlement/Add Entry/Acceptance",
  component: AddEntryDialog,
} satisfies Meta<typeof AddEntryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const base = {
  open: true as const,
  today: TODAY,
  settlement: order(true),
  role: OWNER,
  onOpenChange: () => {},
  onSubmit: () => {},
};

/** The types on offer, in order — read off the Select's own options. */
function offeredTypes(): string[] {
  return screen
    .getAllByTestId(/^entry-type-option-/)
    .map((o) => o.getAttribute("data-testid")!.replace("entry-type-option-", ""));
}

/**
 * Picks `type` once the list takes the click, and returns once the closed list has handed the focus back to its trigger
 * (`pickOption`): zag does that a frame after the pick, and an amount typed before that frame lost its last keys to the
 * trigger — `fund:70` for 70000 on a loaded full run (#587).
 */
async function pickType(type: SettlementType) {
  const trigger = await screen.findByTestId("entry-type");
  await userEvent.click(trigger);
  await pickOption(trigger, await screen.findByTestId(`entry-type-option-${type}`));
}

/**
 * Gives the amount in ONE input event (`fillIn` — its keys are not what these givens are about), then waits until the
 * money field shows it grouped (CurrencyInput: 70000 → "70.000").
 */
async function giveAmount(digits: string, shown: string) {
  const amount = screen.getByTestId("entry-amount");
  await fillIn(amount, digits);
  await waitFor(() => expect(amount).toHaveValue(shown));
}

/**
 * order_settlement 7 — `selling:owner` wants to record money on an order (sale Rp 100.000 · ads fee Rp 5.000, taken from
 * us), adds a settlement entry → order balance decreases by the amount: the ads fee leaves the dialog as −5.000.
 */
export const OrderSettlement7AnAdsFeeTakenFromUsLowersTheBalance: Story = {
  name: "7 · an ads fee taken from us lowers the balance",
  args: base,
  render: () => <Harness settlement={order(true)} />,
  play: async () => {
    await pickType("external_ads_fee");
    await giveAmount("5000", "5.000");
    await userEvent.click(screen.getByTestId("direction-out"));
    await waitFor(() => expect(screen.getByTestId("entry-preview")).toHaveTextContent(/take Rp 5\.000 from the order/i));
    await userEvent.click(screen.getByTestId("entry-submit"));
    await waitFor(() => expect(screen.getByTestId("draft")).toHaveTextContent(`external_ads_fee:-5000:${TODAY}`));
  },
};

/**
 * order_settlement 10 — `selling:owner` wants to record money on an order (sale Rp 100.000 · payout Rp 70.000 · submitted
 * twice by double click), adds a settlement entry → recorded once: the double click hands up ONE draft.
 */
export const OrderSettlement10ADoubleClickRecordsOnce: Story = {
  name: "10 · a double click records once",
  args: base,
  render: () => <Harness settlement={order(true)} />,
  play: async () => {
    await pickType("fund");
    await giveAmount("70000", "70.000");
    await userEvent.click(screen.getByTestId("direction-in"));
    await userEvent.dblClick(screen.getByTestId("entry-submit"));
    await waitFor(() => expect(screen.getByTestId("draft")).toHaveTextContent(`fund:70000:${TODAY}`));
    await expect(screen.getByTestId("drafts")).toHaveTextContent("1");
  },
};

/**
 * order_settlement 11 — `selling:owner` wants to record a missing sale (order on Shop 1 with no estimate · estimate
 * Rp 100.000), adds a settlement entry → estimate recorded on the order: Estimate is offered first, and the draft carries
 * the sale as SettlementPost takes it (`initial_total`, −100.000 — what the platform owes us).
 */
export const OrderSettlement11TheOwnerRecordsAMissingEstimate: Story = {
  name: "11 · the owner records a missing estimate",
  args: base,
  render: () => <Harness settlement={order(false)} />,
  play: async () => {
    await screen.findByTestId("entry-type");
    await expect(offeredTypes()[0]).toBe("initial_total");
    await pickType("initial_total");
    await giveAmount("100000", "100.000");
    await userEvent.click(screen.getByTestId("entry-submit"));
    await waitFor(() => expect(screen.getByTestId("draft")).toHaveTextContent(`initial_total:-100000:${TODAY}`));
  },
};

/**
 * order_settlement 13 — `selling:owner` wants to record a missing sale (order on Shop 1 · already has an estimate
 * Rp 100.000), adds a settlement entry → cannot add a second estimate: Estimate is not on offer, the five other types are.
 */
export const OrderSettlement13NoSecondEstimate: Story = {
  name: "13 · no second estimate",
  args: base,
  play: async () => {
    await screen.findByTestId("entry-type");
    const options = offeredTypes();
    await expect(options).not.toContain("initial_total");
    await expect(options).toHaveLength(5);
  },
};
