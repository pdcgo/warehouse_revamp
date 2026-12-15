import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { periodEndLabel, periodLabel } from "../period";
import { REPORT_META, TeamType, bookAddsUp, onAPhone, statementShown } from "./kit";

// LAPORAN KEUANGAN ON A PHONE (390): the same view. Two figure columns beside a line's name do
// not fit a phone (the desktop table's narrowest is measured in the README), so each line is a block
// (a-phone-reads-each-line-as-a-block): its name left, the chosen period's figure right, the period before's small under
// it — the account report's Rincian reads its rows the same way on a phone. Unduh is the header's icon.

const AtTheReport = onAPhone("/financial-report");
const AtTheNeraca = onAPhone("/financial-report?tab=neraca");

const meta = {
  title: "Pages/Every Team/Financial Report/Phone",
  ...REPORT_META,
  globals: { viewport: { value: "mobile2" } },
  render: () => <AtTheReport />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing runs past the phone's edge — the statement's blocks fit the screen. */
const fitsThePhone = async (canvasElement: HTMLElement) => {
  const page = within(canvasElement).getByTestId("financial-report-page");
  await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/** 16 · THE LABA RUGI — a block per line, December's figure with November's under it. */
export const PhoneLabaRugi: Story = {
  name: "16 Phone — Laba Rugi",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("statement-laba-rugi")).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel({ grain: "month", key: "2026-12" }));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent(periodLabel({ grain: "month", key: "2026-11" }));
    await fitsThePhone(canvasElement);
  },
};

/** 17 · THE NERACA — the same blocks, at each period's last day. */
export const PhoneNeraca: Story = {
  name: "17 Phone — Neraca",
  render: () => <AtTheNeraca />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await bookAddsUp(canvasElement, TeamType.SELLING, "neraca");

    await expect(canvas.getByTestId("statement-neraca")).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("statement-neraca-col-current")).toHaveTextContent(periodEndLabel({ grain: "month", key: "2026-12" }));
    await fitsThePhone(canvasElement);
  },
};
