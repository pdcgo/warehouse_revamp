import type { Meta, StoryObj } from "@storybook/react-vite";
import { Span } from "@chakra-ui/react";
import { Boxes, CircleCheck, PackageOpen, Truck, Wallet } from "lucide-react";
import { expect, within } from "storybook/test";

import { useIsMobile } from "../../layouts/shell";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "./SummaryCard";

// THE SUMMARY STRIP — a list's figures, a card each. Its order-list form is Features/Orders/OrderSummary; here, what a
// PHONE does with the count of its cards (an-odd-strip-stands-its-lead-tall).

const CARDS = [
  { id: "stock", icon: Boxes, label: "Diminta", value: "3", line: "Paket menunggu untuk diambil" },
  { id: "picked", icon: PackageOpen, label: "Diambil", value: "2", line: "2 dari 5" },
  { id: "done", icon: CircleCheck, label: "Selesai", value: "9", line: "bulan ini" },
  { id: "sent", icon: Truck, label: "Dikirim", value: "7", line: "bulan ini" },
  { id: "cost", icon: Wallet, label: "Ongkir", value: "Rp 48.000", line: "bulan ini" },
];

/** The first `count` cards, the first of them the lead — its figure `lead` where one is given. */
function Strip({ count, lead }: { count: number; lead?: string }) {
  const phone = useIsMobile();

  return (
    <SummaryStrip testId="strip">
      {CARDS.slice(0, count).map(({ id, value, ...card }, i) => (
        <SummaryCard
          key={id}
          {...card}
          large
          small={phone}
          emphasis={i === 0}
          tall={i === 0 ? tallWhenOdd(count, phone) : undefined}
          value={<Span>{i === 0 && lead ? lead : value}</Span>}
          testId={id}
        />
      ))}
    </SummaryStrip>
  );
}

const meta = {
  title: "Features/Orders/SummaryCard",
  component: Strip,
  args: { count: 3 },
} satisfies Meta<typeof Strip>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: "mobile1" } };
const boxOf = (canvasElement: HTMLElement) => (id: string) => within(canvasElement).getByTestId(id).getBoundingClientRect();

/** The lead at the left over two rows, the next two beside it. */
async function leadStandsTall(canvasElement: HTMLElement) {
  const at = boxOf(canvasElement);
  await expect(at("stock").right).toBeLessThan(at("picked").left);
  await expect(Math.abs(at("picked").left - at("done").left)).toBeLessThan(2);
  await expect(Math.abs(at("picked").top - at("stock").top)).toBeLessThan(2);
  await expect(Math.abs(at("done").bottom - at("stock").bottom)).toBeLessThan(2);
}

/** A DESKTOP — one row, every card alike. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const at = boxOf(canvasElement);
    await expect(at("stock").top).toBe(at("done").top);
    await expect(Math.abs(at("stock").height - at("done").height)).toBeLessThan(2);
  },
};

/** THREE ON A PHONE — the lead tall, so no card is left alone; its figure is the largest thing on it. */
export const OddTheLeadStandsTall: Story = {
  name: "Odd — the lead stands tall",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await leadStandsTall(canvasElement);
    const size = (id: string) => parseFloat(getComputedStyle(within(canvasElement).getByTestId(`${id}-value`)).fontSize);
    await expect(size("stock")).toBeGreaterThan(size("picked") * 2);
  },
};

/** FIVE — the last two pair up under it. */
export const FiveOnAPhone: Story = {
  name: "Five on a phone",
  globals: PHONE,
  args: { count: 5 },
  play: async ({ canvasElement }) => {
    await leadStandsTall(canvasElement);
    const at = boxOf(canvasElement);
    await expect(at("sent").top).toBeGreaterThan(at("stock").bottom);
    await expect(at("sent").top).toBe(at("cost").top);
    await expect(Math.abs(at("sent").width - at("cost").width)).toBeLessThan(2);
  },
};

/** FOUR — an even strip pairs up by itself: nothing tall, nothing across the row. */
export const EvenTwoByTwo: Story = {
  name: "Even — two by two",
  globals: PHONE,
  args: { count: 4 },
  play: async ({ canvasElement }) => {
    const at = boxOf(canvasElement);
    await expect(at("stock").top).toBe(at("picked").top);
    await expect(at("done").top).toBe(at("sent").top);
    for (const id of ["picked", "done", "sent"]) await expect(Math.abs(at(id).width - at("stock").width)).toBeLessThan(2);
  },
};

/** A LONG RUPIAH AS THE LEAD — the figure is sized to its characters: smaller, whole, on one line. */
export const ALongLeadIsNeverCut: Story = {
  name: "A long lead is never cut",
  globals: PHONE,
  args: { count: 3, lead: "Rp 1.284.500.000" },
  play: async ({ canvasElement }) => {
    const figure = within(canvasElement).getByTestId("stock-value");
    await expect(figure).toHaveTextContent("Rp 1.284.500.000");
    await expect(figure.scrollWidth).toBeLessThanOrEqual(figure.clientWidth);
    await expect(figure.scrollHeight).toBeLessThanOrEqual(figure.clientHeight + 1);
    await expect(parseFloat(getComputedStyle(figure).fontSize)).toBeGreaterThan(12);
  },
};
