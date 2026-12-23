import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { xlsxFile } from "../../../lib/xlsxFile";
import { statementRows } from "../statement";
import { REPORT_META, TeamType, asUnbalancedOwner, figureOf, inTheFrame, statementShown, totalsAddUp } from "./kit";

// A NERACA THAT DOES NOT BALANCE (a-neraca-that-does-not-balance-shows-its-selisih — picture 06, the owner's A): figures
// read from separate services need not meet. Toko Kenanga's Aset exceed its Kewajiban + Ekuitas by Rp 12.500.000 at
// 31 Dec (Rp 8.000.000 at 30 Nov). The Neraca is still shown, with a SELISIH line last under Ekuitas — amber, its figure
// in both columns and one line of why — and Jumlah Kewajiban dan Ekuitas meets Jumlah Aset only with it. Modal is read,
// never stretched to hide the gap; the Selisih is a row of the file like any other.

const tr = (key: string) => i18n.t(key);
const NERACA = statementRows(TeamType.SELLING, "neraca");
/** Toko Kenanga's Modal as its accounts hold it — setoran and opening balances (sample.ts). */
const MODAL = 130_000_000;

const AtTheNeraca = inTheFrame("/financial-report?tab=neraca");

const meta = {
  title: "Pages/Every Team/Financial Report/Neraca tidak seimbang",
  ...REPORT_META,
  render: () => <AtTheNeraca />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 06 · The Selisih line, its figure and why; the bottom line equals Jumlah Aset only with it; Modal as read. */
export const TheSelisihIsShown: Story = {
  name: "06 The Selisih, shown",
  beforeEach: asUnbalancedOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await totalsAddUp(canvasElement, NERACA);

    await expect(canvas.getByTestId("statement-row-selisih")).toBeVisible();
    await expect(figureOf(canvasElement, "selisih", "current")).toBe(12_500_000);
    await expect(figureOf(canvasElement, "selisih", "previous")).toBe(8_000_000);
    await expect(canvas.getByTestId("statement-selisih-why")).toHaveTextContent(tr("financialReport.selisihWhy"));
    // Last under EKUITAS: right after Jumlah Ekuitas, right before the bottom line.
    const order = Array.from(canvasElement.querySelectorAll("[data-testid^='statement-row-']")).map((row) =>
      row.getAttribute("data-testid")!.replace("statement-row-", ""),
    );
    await expect(order.slice(-3)).toEqual(["jumlahEkuitas", "selisih", "jumlahKewajibanEkuitas"]);
    for (const column of ["current", "previous"] as const) {
      await expect(figureOf(canvasElement, "jumlahKewajibanEkuitas", column)).toBe(figureOf(canvasElement, "jumlahAset", column));
      // Without the Selisih the two sides do not meet.
      await expect(
        figureOf(canvasElement, "jumlahKewajiban", column) + figureOf(canvasElement, "jumlahEkuitas", column),
      ).not.toBe(figureOf(canvasElement, "jumlahAset", column));
    }
    // Modal is never stretched to hide the gap.
    await expect(figureOf(canvasElement, "modal", "current")).toBe(MODAL);
  },
};

/** The Selisih is a row of the xlsx like any other — both columns, exact. */
export const TheSelisihIsInTheFile: Story = {
  name: "The Selisih in the file",
  beforeEach: () => {
    asUnbalancedOwner();
    const write = spyOn(xlsxFile, "write");
    const save = spyOn(xlsxFile, "save").mockImplementation(() => {});
    return () => {
      write.mockRestore();
      save.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await userEvent.click(canvas.getByTestId("financial-report-export"));

    await waitFor(() => expect(xlsxFile.save).toHaveBeenCalledTimes(1));
    const sheet = (xlsxFile.write as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as {
      rows: (string | number | null)[][];
    };
    const selisih = sheet.rows.find((row) => String(row[0]).includes(tr("financialReport.lines.selisih")))!;
    await expect(selisih.slice(1)).toEqual([12_500_000, 8_000_000]);
  },
};

/** A Neraca that balances draws no Selisih at all — Toko Melati's. */
export const ABalancedNeracaHasNone: Story = {
  name: "A balanced Neraca — no Selisih",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await expect(canvas.queryByTestId("statement-row-selisih")).toBeNull();
    await expect(canvas.queryByTestId("statement-selisih-why")).toBeNull();
  },
};
