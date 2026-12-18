import { useState } from "react";
import { Button } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../.storybook/pageStory";
import { allProducts } from "../../../.storybook/productStub";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { emptyStockRack } from "../../../.storybook/stockStub";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../components/chrome/layerStory";
import { toastSays } from "../../components/feedback/toastStory";
import { typeNumber } from "../../components/inputs/numberInputStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { PlacedKind } from "../../gen/warehouse/stock/v1/restock_pb";
import { type MoveFrom, MoveRackDialog } from "./MoveRackDialog";

// docs/business/stock_thoni/rack_flow.md "Pindah rak", answered here by stockStub.ts.
// Gudang Pusat (11): SKU 700 is on A-01 (60 good) and A-02 (38 good, 2 broken); 708 on B-01 (29 good); B-02 is empty.

const code = (id: bigint) => allProducts().find((p) => p.id === id)!.productCode;
const KAOS = code(700n);

// The button stays: closed after a move, opening it again shows what the move left behind.
function Opened({ from }: { from: MoveFrom }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="open-move">
        Move
      </Button>
      {open && <MoveRackDialog warehouseId={STOCK_WAREHOUSE} from={from} open onOpenChange={setOpen} />}
    </>
  );
}

const A01: MoveFrom = { rack: { id: 501n, name: "A-01" } };
const A02: MoveFrom = { rack: { id: 502n, name: "A-02" } };

const meta = {
  title: "Features/Stock/MoveRackDialog",
  component: Opened,
  parameters: { signedIn: true },
  args: { from: A02 },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

async function dialog() {
  const el = await screen.findByTestId("move-rack-dialog", {}, { timeout: 4000 });
  await layerHears(el);
  return within(el);
}

const box = (testId: string) => {
  const el = screen.getByTestId(testId);
  return el.matches("input") ? el : within(el).getByRole("spinbutton");
};

async function chooseTo(name: string) {
  await waitFor(() => expect(screen.getByTestId("move-to")).toHaveAttribute("data-ready"));
  const field = within(screen.getByTestId("move-to")).getByRole("combobox");
  await userEvent.click(field);
  const option = await screen.findByTestId(`move-to-option-${name}`);
  const list = option.closest<HTMLElement>('[role="listbox"]')!;
  await comboboxListTakesAClick(list);
  await userEvent.click(option);
  await comboboxPickSettled(list);
}

/** From a rack: everything on it, good and broken counted apart; the line says what is still missing. */
export const FromARack: Story = {
  name: "From a rack",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await expect(d.getByTestId(`move-held-good-${KAOS}`)).toHaveTextContent("38");
    await expect(d.getByTestId(`move-held-broken-${KAOS}`)).toHaveTextContent("2");
    await expect(d.getByTestId("submit-move")).toBeDisabled();
  },
};

export const FromARackMobile: Story = {
  name: "From a rack, mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** From a product held by two racks: "From rack" is asked first, and nothing is listed until it is answered. */
export const FromAProduct: Story = {
  name: "From a product",
  args: { from: { sku: { id: 700n, name: "Kaos" } } },
  play: async () => {
    const d = await dialog();
    await d.findByTestId("move-from-A-01");
    await expect(d.queryByTestId(`move-line-${KAOS}`)).toBeNull();
    await userEvent.click(d.getByTestId("move-from-A-02"));
    await expect(await d.findByTestId(`move-held-good-${KAOS}`)).toHaveTextContent("38");
  },
};

/** One rack holding it leaves nothing to choose. */
export const FromAProductOnOneRack: Story = {
  name: "From a product on one rack",
  args: { from: { sku: { id: 708n, name: "Botol" } } },
  play: async () => {
    const d = await dialog();
    await expect(await d.findByTestId(`move-held-good-${code(708n)}`)).toHaveTextContent("29");
    await expect(d.queryByTestId(`move-held-broken-${code(708n)}`)).toBeNull();
  },
};

/** 10 good and 1 broken leave A-02 for B-02; the rest stays. */
export const MovesGoodAndBroken: Story = {
  name: "Moves good and broken",
  play: async ({ canvasElement }) => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await chooseTo("B-02");
    await typeNumber(box(`move-good-${KAOS}`), "10");
    await typeNumber(box(`move-broken-${KAOS}`), "1");
    await waitFor(() => expect(d.getByTestId("submit-move")).toBeEnabled());
    await userEvent.click(d.getByTestId("submit-move"));
    await toastSays("Moved 11 units from A-02 to B-02");

    await waitFor(() => expect(screen.queryByTestId("move-rack-dialog")).toBeNull());
    await userEvent.click(within(canvasElement).getByTestId("open-move"));
    const again = await dialog();
    await waitFor(() => expect(again.getByTestId(`move-held-good-${KAOS}`)).toHaveTextContent("28"));
    await expect(again.getByTestId(`move-held-broken-${KAOS}`)).toHaveTextContent("1");
  },
};

/** Move Everything fills both figures — and the rack the goods leave is never offered as where they go. */
export const MoveEverything: Story = {
  name: "Move everything",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await userEvent.click(d.getByTestId("move-everything"));
    await waitFor(() => expect(box(`move-good-${KAOS}`)).toHaveValue("38"));
    await expect(box(`move-broken-${KAOS}`)).toHaveValue("2");

    await waitFor(() => expect(screen.getByTestId("move-to")).toHaveAttribute("data-ready"));
    await userEvent.click(within(screen.getByTestId("move-to")).getByRole("combobox"));
    await screen.findByTestId("move-to-option-B-02");
    await expect(screen.queryByTestId("move-to-option-A-02")).toBeNull();
  },
};

/** Somebody took the goods while the dialog was open: the whole move is refused, and the dialog stays to say so. */
export const RefusedWhole: Story = {
  name: "Refused whole",
  args: { from: A01 },
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await chooseTo("B-02");
    await typeNumber(box(`move-good-${KAOS}`), "5");
    emptyStockRack(501n, 503n);
    await waitFor(() => expect(d.getByTestId("submit-move")).toBeEnabled());
    await userEvent.click(d.getByTestId("submit-move"));
    await expect(await d.findByTestId("move-refused")).toHaveTextContent("only 0 good units left");
    // …and what the rack holds is read again.
    await d.findByTestId("move-empty");
  },
};

/** Half a unit is no unit: the dialog says so and waits. (It used to crash the page.) */
export const NotAWholeNumber: Story = {
  name: "Not a whole number",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await chooseTo("B-02");
    await typeNumber(box(`move-broken-${KAOS}`), "1");
    await waitFor(() => expect(d.getByTestId("submit-move")).toBeEnabled());
    await userEvent.type(box(`move-good-${KAOS}`), "1.5", { delay: 40 });
    await d.findByTestId("move-state-missing-whole-700");
    await expect(d.getByTestId("submit-move")).toBeDisabled();
  },
};

/** Only the good units left meanwhile: their box stays, so the count can be lowered instead of blocking the move. */
export const RefusedThenLowered: Story = {
  name: "Refused, then lowered",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`move-line-${KAOS}`);
    await chooseTo("B-02");
    await typeNumber(box(`move-good-${KAOS}`), "5");
    await typeNumber(box(`move-broken-${KAOS}`), "1");
    emptyStockRack(502n, 503n, PlacedKind.GOOD);
    await waitFor(() => expect(d.getByTestId("submit-move")).toBeEnabled());
    await userEvent.click(d.getByTestId("submit-move"));
    await d.findByTestId("move-refused");
    await waitFor(() => expect(d.getByTestId(`move-held-good-${KAOS}`)).toHaveTextContent("· 0"));
    await expect(d.getByTestId("submit-move")).toBeDisabled();

    await userEvent.clear(box(`move-good-${KAOS}`));
    await waitFor(() => expect(d.getByTestId("submit-move")).toBeEnabled());
  },
};

/** The picked rack was emptied onto another: that other rack is never taken as the source by itself, nor the count with it. */
export const SourceIsAskedAgain: Story = {
  name: "Source is asked again",
  args: { from: { sku: { id: 700n, name: "Kaos" } } },
  play: async () => {
    const d = await dialog();
    await userEvent.click(await d.findByTestId("move-from-A-02"));
    await d.findByTestId(`move-line-${KAOS}`);
    await chooseTo("B-02");
    await typeNumber(box(`move-good-${KAOS}`), "5");
    emptyStockRack(502n, 501n);
    await waitFor(() => expect(d.getByTestId("submit-move")).toBeEnabled());
    await userEvent.click(d.getByTestId("submit-move"));
    await d.findByTestId("move-refused");
    await waitFor(() => expect(d.queryByTestId("move-from-A-02")).toBeNull());
    await expect(d.queryByTestId(`move-line-${KAOS}`)).toBeNull();
    await expect(d.getByTestId("submit-move")).toBeDisabled();

    await userEvent.click(d.getByTestId("move-from-A-01"));
    await d.findByTestId(`move-line-${KAOS}`);
    await expect(box(`move-good-${KAOS}`)).toHaveValue("");
  },
};

/** An empty rack says so, with nothing to fill in. */
export const EmptyRack: Story = {
  name: "Empty rack",
  args: { from: { rack: { id: 505n, name: "B-02" } } },
  play: async () => {
    const d = await dialog();
    await d.findByTestId("move-empty");
    await expect(d.getByTestId("submit-move")).toBeDisabled();
  },
};
