import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import { withReturnWarehouse } from "../../../../.storybook/returnConfigurationStub";
import { returnAcceptScenario, withOrderStatus, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { RETURNS_META, WAREHOUSE } from "./kit";

// RETUR — Receive a Return, the header's dialog for a parcel that came back. It is Retur's: the returns are handled here,
// in Inventaris, and not on the warehouse's order list (returns-are-handled-by-retur-not-the-order-list), where these
// stories lived until then. Retur's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/List/Receive Return",
  ...RETURNS_META,
  // Each story reads its own orders in return (or none) — not the kit's list of returns, which would put 101 and 110 in
  // `return` under every story here.
  beforeEach: () => {
    asTeam(WAREHOUSE)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Receive a Return (a-return-is-received-by-search-then-forced, B) ───────────────────────────────────────────────
//
// The crew has a returned parcel in its hands: scan the label, or press Input Manual and type the ref, and the order is found among this
// warehouse's — then accepted, forced first, or refused in a sentence.

const RETURNED = orders.find((o) => o.id === 110n)!; // Kenanga's, ships from here — read in `return`
const SHIPPED_HERE = orders.find((o) => o.id === 106n)!; // Melati's, handed over here — read as `shipped`
const PENDING_HERE = orders.find((o) => o.id === 101n)!; // Melati's, never left the building
const SHIPS_ELSEWHERE = orders.find((o) => o.warehouseId !== WAREHOUSE)!; // 107, Gudang Cabang's

/** A scanner's burst with no field: the code, then Enter — no timer between keys (pick-queue kit.tsx scan's note, #402). */
async function scan(code: string) {
  await userEvent.keyboard(`${code}{Enter}`, { delay: null });
}

/** Opens Receive a Return from Retur's header — its button, or a phone's ⋯ — listening, with no field. */
async function openReceive(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const button = await waitFor(
    () => {
      const el = canvas.queryByTestId("return-list-receive") ?? canvas.queryByTestId("return-list-actions");
      if (!el) throw new Error("no Receive a Return in the header yet");
      return el;
    },
    { timeout: 4000 },
  );
  await userEvent.click(button);
  if (button.getAttribute("data-testid") === "return-list-actions") {
    const item = await screen.findByTestId("return-list-receive");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);
  }
  const manual = await screen.findByTestId("receive-return-manual");
  await waitFor(() => expect(manual).toBeVisible());
  await waitFor(() => expect(manual).toHaveFocus());
  await expect(screen.queryByTestId("receive-return-input")).toBeNull();
}

/** Presses Input Manual — answers its field, focused. */
async function openManual() {
  await userEvent.click(screen.getByTestId("receive-return-manual"));
  const input = await screen.findByTestId("receive-return-input");
  await waitFor(() => expect(input).toHaveFocus());

  return input;
}

/**
 * BEFORE THE FIRST SCAN IT IS NOT EMPTY (receive-a-return-says-what-a-scan-finds) — the pulsing scan icon, its words and
 * Input Manual's button, then what a scan can find, each with what follows; both give way to the results once something is
 * searched.
 */
export const BeforeTheFirstScan: Story = {
  name: "Before the first scan",
  beforeEach: withOrdersInReturn(RETURNED.id),
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);

    const hint = screen.getByTestId("receive-return-scan-hint");
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(hint).toHaveTextContent("Scan the label of a parcel that came back");
    await expect(screen.getByTestId("receive-return-scan-hint-pulse")).toBeInTheDocument();
    await expect(screen.getByTestId("receive-return-finds-return")).toHaveTextContent("In return — Accept Return");
    await expect(screen.getByTestId("receive-return-finds-force")).toHaveTextContent("Force Return first, then Accept Return");
    await expect(screen.getByTestId("receive-return-finds-never")).toHaveTextContent("Never left, cancelled or lost");
    await expect(within(hint).getByTestId("receive-return-manual")).toHaveTextContent("Manual Input");

    await scan(RETURNED.receiptCode);
    await screen.findByTestId("receive-return-row-110");
    await expect(screen.queryByTestId("receive-return-start")).toBeNull();
  },
};

/**
 * THE SCANNER IS HEARD WITH NO FIELD — a burst and Enter searches, its Enter never pressing the focused button; the next
 * parcel is scanned over the results.
 */
export const AScanNeedsNoField: Story = {
  name: "A scan needs no field",
  beforeEach: withOrdersInReturn(RETURNED.id),
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);

    await scan(RETURNED.receiptCode);
    await screen.findByTestId("receive-return-row-110");
    await expect(screen.getByTestId("receive-return-term")).toHaveTextContent(RETURNED.receiptCode);
    await expect(screen.queryByTestId("receive-return-input")).toBeNull();

    await scan(PENDING_HERE.receiptCode);
    await screen.findByTestId("receive-return-row-101");
    await expect(screen.queryByTestId("receive-return-row-110")).toBeNull();
  },
};

/**
 * INPUT MANUAL IS A BUTTON — the field comes in its place, focused; Enter searches and folds it back, and the button stands
 * beside the results for the next one.
 */
export const InputManualOpensTheField: Story = {
  name: "Input Manual opens the field",
  beforeEach: withOrdersInReturn(RETURNED.id),
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);

    const input = await openManual();
    await expect(screen.queryByTestId("receive-return-manual")).toBeNull();
    await fillIn(input, RETURNED.orderExternalRefId!);
    await userEvent.keyboard("{Enter}");
    await screen.findByTestId("receive-return-row-110");
    await expect(screen.queryByTestId("receive-return-input")).toBeNull();

    const again = await openManual();
    await expect(again).toHaveValue("");
    await fillIn(again, PENDING_HERE.orderExternalRefId!);
    await userEvent.click(screen.getByTestId("receive-return-search"));
    await screen.findByTestId("receive-return-row-101");
    await expect(screen.getByTestId("receive-return-manual")).toBeVisible();
  },
};

/**
 * ALREADY IN RETURN — customer service claimed it first. The scanned tracking number finds it, with its shop and customer,
 * and — Kenanga returning to this warehouse — its one step is Accept Return, which opens the accept page.
 */
export const ReceiveFindsAnOrderAlreadyInReturn: Story = {
  beforeEach: [withOrdersInReturn(RETURNED.id), withReturnWarehouse(RETURNED.teamId, WAREHOUSE)],
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);
    await scan(RETURNED.receiptCode);

    const row = await screen.findByTestId("receive-return-row-110");
    await expect(row).toHaveTextContent("#110");
    await expect(row).toHaveTextContent(RETURNED.orderExternalRefId!);
    await expect(row).toHaveTextContent(RETURNED.customerName);
    await expect(row).toHaveTextContent("Return");
    await waitFor(() => expect(screen.getByTestId("receive-return-shop-110")).toHaveTextContent("Kenanga Official"));
    await expect(screen.queryByTestId("receive-return-force-110")).toBeNull();

    await userEvent.click(screen.getByTestId("receive-return-accept-110"));
    await waitFor(() => expect(within(canvasElement).getByTestId("at-return-accept")).toBeInTheDocument());
    await expect(returnAcceptScenario.calls).toBe(0);
  },
};

/** …and once accepted, the parcel is received: saying so is all that is left. */
export const ReceiveSaysAnAcceptedReturnIsDone: Story = {
  beforeEach: () => {
    returnAcceptScenario.accepted = [RETURNED.id];
  },
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);
    await scan(RETURNED.receiptCode);

    await waitFor(() => expect(screen.getByTestId("receive-return-reason-110")).toHaveTextContent("already accepted"));
    await expect(screen.queryByTestId("receive-return-accept-110")).toBeNull();
  },
};

/**
 * NOT A RETURN YET — the parcel beat customer service to it. A shipped order offers Force Return, which names the order
 * and shows the status it leaves and the one it gets, moves the order to `return`, and goes straight on to the accept page.
 */
export const ReceiveForcesAShippedOrderThenAccepts: Story = {
  beforeEach: withOrderStatus(SHIPPED_HERE.id, OrderStatus.SHIPPED),
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);
    await scan(SHIPPED_HERE.orderExternalRefId!);

    const row = await screen.findByTestId("receive-return-row-106");
    await expect(row).toHaveTextContent("Shipped");
    await expect(screen.queryByTestId("receive-return-accept-106")).toBeNull();

    await userEvent.click(screen.getByTestId("receive-return-force-106"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText("Mark order #106 as returned so you can accept it?")).toBeInTheDocument();
    await expect(screen.getByTestId("force-return-order")).toHaveTextContent(SHIPPED_HERE.receiptCode);
    await expect(screen.getByTestId("force-return-status")).toHaveTextContent(/Shipped.*Return/);
    await expect(confirm).toHaveTextContent("Force Return");
    await userEvent.click(confirm);

    // Straight on to the accept — no second search, no second press.
    await waitFor(() => expect(within(canvasElement).getByTestId("at-return-accept")).toBeInTheDocument());
    await expect(returnAcceptScenario.inReturn).toContain(106n);
  },
};

/**
 * NOT FOUND, SAID PLAINLY — a number nobody has, and a real tracking number of an order that ships from Gudang Cabang:
 * neither is this warehouse's, so neither is found.
 */
export const ReceiveNotFound: Story = {
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);

    await scan("JX9999999999");
    const empty = await screen.findByTestId("receive-return-empty");
    await expect(empty).toHaveTextContent("No order of this warehouse matches JX9999999999.");

    await scan(SHIPS_ELSEWHERE.receiptCode);
    await waitFor(() =>
      expect(screen.getByTestId("receive-return-empty")).toHaveTextContent(`matches ${SHIPS_ELSEWHERE.receiptCode}.`),
    );
    await expect(screen.queryByTestId(`receive-return-row-${SHIPS_ELSEWHERE.id}`)).toBeNull();
  },
};

/** A PENDING ORDER NEVER LEFT — found, and told why it cannot come back as a return: no Force, no Accept. */
export const ReceiveAnOrderThatCannotBeReturned: Story = {
  play: async ({ canvasElement }) => {
    await openReceive(canvasElement);
    await scan(PENDING_HERE.orderExternalRefId!);

    const reason = await screen.findByTestId("receive-return-reason-101");
    await expect(reason).toHaveTextContent('Order #101 is still "Pending" — its goods never left the warehouse');
    await expect(screen.queryByTestId("receive-return-force-101")).toBeNull();
    await expect(screen.queryByTestId("receive-return-accept-101")).toBeNull();
  },
};
