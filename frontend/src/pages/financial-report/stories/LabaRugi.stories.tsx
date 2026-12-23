import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { xlsxFile } from "../../../lib/xlsxFile";
import { periodLabel } from "../period";
import {
  REPORT_META,
  TeamType,
  asWarehouseOwner,
  bookAddsUp,
  figureOf,
  inTheFrame,
  statementShown,
} from "./kit";

// LAPORAN KEUANGAN ▸ LABA RUGI (the-financial-report-is-laba-rugi-and-neraca), inside the
// app's frame with the sidebar's new line lit. A selling team: Pendapatan − HPP = Laba Kotor; − Beban = Laba Bersih. A
// warehouse: Jasa gudang + other income − its costs and the stock it lost. Every play checks the book adds up.

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
const december = { grain: "month", key: "2026-12" } as const;
const november = { grain: "month", key: "2026-11" } as const;

const AtTheReport = inTheFrame("/financial-report");
const AtTheReportYearly = inTheFrame("/financial-report?grain=year&range=2026-01-01..2026-12-31");

const meta = {
  title: "Pages/Every Team/Financial Report/Laba Rugi",
  ...REPORT_META,
  render: () => <AtTheReport />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 01 · A SELLING TEAM — December beside November; the sidebar's Laporan Keuangan lit, first in Keuangan. */
export const SellingTeam: Story = {
  name: "01 Selling — December beside November",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel(december));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent(periodLabel(november));
    // SAK EMKM's order: Pendapatan, HPP, Laba Kotor, Beban, Laba Bersih.
    const order = Array.from(canvasElement.querySelectorAll("[data-testid^='statement-row-']")).map((row) =>
      row.getAttribute("data-testid")!.replace("statement-row-", ""),
    );
    await expect(order).toEqual([
      "pendapatan",
      "penjualan",
      "pendapatanLain",
      "jumlahPendapatan",
      "hpp",
      "labaKotor",
      "beban",
      "biayaMarketplace",
      "adminKomisi",
      "iklan",
      "ongkosKirim",
      "biayaGudang",
      "gaji",
      "operasional",
      "lainnya",
      "jumlahBeban",
      "labaBersih",
    ]);
    await expect(canvas.getByTestId("statement-footnote-sellingTiming")).toHaveTextContent(tr("financialReport.footnotes.sellingTiming"));
    await expect(canvas.getByTestId("financial-report-team")).toHaveTextContent("Toko Melati");
    // The sidebar's new line, lit on its page.
    await expect(canvasElement.querySelector('a[href="/financial-report"]')).toHaveAttribute("aria-current", "page");
  },
};

/** 03 · A WAREHOUSE — no HPP, no Laba Kotor; November a loss, written in red with the app's minus. */
export const Warehouse: Story = {
  name: "03 Warehouse — fees in, costs and stock lost out",
  beforeEach: asWarehouseOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.WAREHOUSE, "laba-rugi");

    await expect(canvas.queryByTestId("statement-row-hpp")).toBeNull();
    await expect(canvas.queryByTestId("statement-row-labaKotor")).toBeNull();
    await expect(canvas.getByTestId("statement-row-jasaGudang")).toBeVisible();
    await expect(canvas.getByTestId("statement-row-stokHilang")).toBeVisible();
    await expect(figureOf(canvasElement, "labaBersih", "previous")).toBeLessThan(0);
    await expect(canvas.getByTestId("statement-labaBersih-previous").textContent).toMatch(/^−/);
    await expect(canvas.getByTestId("statement-footnote-warehouseCourier")).toBeVisible();
  },
};

/** 05 · A LINE WITH NO SOURCE YET — drawn, its badge says so, its hint says why; every total counts it 0. */
export const NoSourceYet: Story = {
  name: "05 Admin & komisi — no source yet, its hint open",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    const badge = canvas.getByTestId("statement-adminKomisi-current-nosource");
    await expect(badge).toHaveTextContent(tr("financialReport.noSource.badge"));
    await expect(canvas.getByTestId("statement-adminKomisi-previous-nosource")).toBeVisible();
    await userEvent.hover(badge);
    await waitFor(() => expect(screen.getByTestId("statement-nosource-hint-adminKomisi-current")).toBeVisible());
    await expect(screen.getByTestId("statement-nosource-hint-adminKomisi-current")).toHaveTextContent(tr("financialReport.noSource.hint"));
  },
};

/** 09 · A LINE OPENS ITS ROWS — Iklan's name is the link; its hint names Biaya and the month it opens on. */
export const ALineOpensItsRows: Story = {
  name: "09 Iklan — its link and where it goes",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    const link = canvas.getByTestId("statement-link-iklan");
    await expect(link).toHaveAttribute("href", "/expenses?month=2026-12&kind=1");
    await expect(canvas.getByTestId("statement-link-penjualan")).toHaveAttribute(
      "href",
      "/settlement/report?range=2026-12-01..2026-12-31",
    );
    await expect(canvas.getByTestId("statement-link-hpp")).toHaveAttribute("href", "/analytic?r=2026-12-01..2026-12-31");
    await expect(canvas.getByTestId("statement-link-biayaGudang")).toHaveAttribute("href", "/liability");
    // A line with no source has nowhere to go.
    await expect(canvas.queryByTestId("statement-link-adminKomisi")).toBeNull();

    // Reached from the keyboard, as a person tabbing down the statement reaches it (Admin & komisi's badge is the stop
    // before it): the name underlines; the pointer over it opens its hint.
    canvas.getByTestId("statement-adminKomisi-previous-nosource").focus();
    await userEvent.tab();
    await waitFor(() => expect(link).toHaveFocus());
    await userEvent.hover(link);
    await waitFor(() => expect(screen.getByTestId("statement-link-hint-iklan")).toBeVisible());
    await expect(screen.getByTestId("statement-link-hint-iklan")).toHaveTextContent(
      tr("financialReport.opens", { page: tr("nav.expenses"), period: periodLabel(december) }),
    );
  },
};

/** …clicked anywhere on the line, it lands on its rows page with the period it carries. */
export const ClickingTheLineOpensIt: Story = {
  name: "Iklan — the whole line opens Biaya",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await userEvent.click(canvas.getByTestId("statement-iklan-current"));

    await waitFor(() => expect(canvas.getByTestId("at-rows-page")).toBeVisible());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?month=2026-12&kind=1");
  },
};

/** 15 · TAHUNAN — 2026 beside 2025, the whole year's lines; Biaya, which has no year, opens the year's December. */
export const Yearly: Story = {
  name: "15 Tahunan — 2026 beside 2025",
  render: () => <AtTheReportYearly />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent("2026");
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent("2025");
    await expect(canvas.getByTestId("financial-report-grain-year")).toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId("statement-link-gaji")).toHaveAttribute("href", "/expenses?month=2026-12&kind=2");
    await expect(canvas.getByTestId("statement-link-penjualan")).toHaveAttribute(
      "href",
      "/settlement/report?range=2026-01-01..2026-12-31&grain=month",
    );
    // A year is twelve months of sales — far past one month's.
    await expect(figureOf(canvasElement, "penjualan", "current")).toBeGreaterThan(10 * 186_000_000);
  },
};

/** UNDUH — the statement on screen as an .xlsx, through lib/xlsxFile.ts: its two periods, every line as drawn. */
export const Download: Story = {
  name: "Unduh — the open statement as an xlsx",
  beforeEach: () => {
    const write = spyOn(xlsxFile, "write");
    const save = spyOn(xlsxFile, "save").mockImplementation(() => {});
    return () => {
      write.mockRestore();
      save.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await userEvent.click(canvas.getByTestId("financial-report-export"));

    await waitFor(() => expect(xlsxFile.save).toHaveBeenCalledTimes(1));
    await expect(vi_arg(xlsxFile.save, 1)).toBe("laporan-keuangan-laba-rugi-2026-12.xlsx");
    const sheet = vi_arg(xlsxFile.write, 0) as { columns: { heading: string }[]; rows: (string | number | null)[][] };
    await expect(sheet.columns.map((c) => c.heading)).toEqual([
      tr("financialReport.columns.line"),
      periodLabel(december),
      periodLabel(november),
    ]);
    const laba = sheet.rows.find((row) => row[0] === tr("financialReport.lines.labaBersih"))!;
    await expect(laba.slice(1)).toEqual([figureOf(canvasElement, "labaBersih", "current"), figureOf(canvasElement, "labaBersih", "previous")]);
    // No source: an empty cell, never 0.
    const admin = sheet.rows.find((row) => String(row[0]).includes(tr("financialReport.lines.adminKomisi")))!;
    await expect(admin.slice(1)).toEqual([null, null]);
  },
};

/** The first call's `n`th argument of a spied function. */
function vi_arg(fn: unknown, n: number): unknown {
  return (fn as { mock: { calls: unknown[][] } }).mock.calls[0]![n];
}
