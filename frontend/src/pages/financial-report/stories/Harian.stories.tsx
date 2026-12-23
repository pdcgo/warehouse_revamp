import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { periodEndLabel, periodLabel } from "../period";
import { statementRows } from "../statement";
import {
  REPORT_META,
  TODAY,
  TeamType,
  asNewTeamOwner,
  asWarehouseOwner,
  bookAddsUp,
  dayAddress,
  dayCell,
  figureOf,
  grainsDrawn,
  inTheFrame,
  openCalendar,
  openTab,
  pickGrain,
  statementShown,
  totalsAddUp,
} from "./kit";

// LAPORAN KEUANGAN ▸ HARIAN (harian-is-a-period-beside-bulanan-and-tahunan; drawn in #454 and accepted as drawn, every
// ⚠ row as written; live in #456 on #455's day): Harian is a PERIOD, the first of Harian · Bulanan · Tahunan — not a
// tab. The tabs stay Laba Rugi · Neraca; on Harian the page is one day's statement beside the day before, in the Bulanan
// layout, the same lines. Every play checks the book adds up. The numbers on each story's name are #454's accept
// pictures' (accepts/454/README.md).

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
const day = (key: string) => ({ grain: "day", key }) as const;
const running = (key: string) => `${periodLabel(day(key))} · ${tr("financialReport.period.running")}`;

const AtToday = inTheFrame(dayAddress(TODAY));
const AtTwelveTwelve = inTheFrame(dayAddress("2026-12-12"));
const AtTwelveTwelveNeraca = inTheFrame(dayAddress("2026-12-12", "neraca"));
const AtAWriteOff = inTheFrame(dayAddress("2026-11-18"));
const AtTheReport = inTheFrame("/financial-report");
const AtAQuietDay = inTheFrame(dayAddress("2026-11-15"));
const AtNovembersLastDay = inTheFrame(dayAddress("2026-11-30", "neraca"));
const AtNovember = inTheFrame("/financial-report?range=2026-11-01..2026-11-30");
const AtTomorrow = inTheFrame(dayAddress("2026-12-16"));
const AtAnUnreadableDay = inTheFrame("/financial-report?grain=day&range=not-a-day");
const AtHarianWithNoDay = inTheFrame("/financial-report?grain=day");

const meta = {
  title: "Pages/Every Team/Financial Report/Harian",
  ...REPORT_META,
  render: () => <AtToday />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 01 · TODAY — the Laba Rugi of today so far (berjalan) beside yesterday; Harian first of the three period buttons. */
export const SellingToday: Story = {
  name: "01 Selling — Laba Rugi, today (berjalan) beside yesterday",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    // The tabs stay two; Harian is a period, the first of three.
    await expect(canvas.queryByTestId("financial-report-tab-harian")).toBeNull();
    await expect(canvas.getAllByRole("tab")).toHaveLength(2);
    await expect(grainsDrawn(canvasElement)).toEqual(["day", "month", "year"]);
    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");

    // Today is marked berjalan — on its column and on the period button.
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(running(TODAY));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent(periodLabel(day("2026-12-14")));
    await expect(canvas.getByTestId("financial-report-period")).toHaveTextContent(periodLabel(day(TODAY)));
    await expect(canvas.getByTestId("financial-report-period-running")).toHaveTextContent(tr("financialReport.period.running"));
    // The day so far: about half a day's sales.
    await expect(figureOf(canvasElement, "penjualan", "current")).toBeLessThan(figureOf(canvasElement, "penjualan", "previous"));
    // The same lines as Bulanan's — the selling team's Laba Rugi, footnote and all.
    await expect(canvas.getByTestId("statement-row-hpp")).toBeVisible();
    await expect(canvas.getByTestId("statement-footnote-sellingTiming")).toBeVisible();
  },
};

/** 02 · A PAST DAY — 12.12, the platforms' sale day, beside 11 December; no berjalan mark. */
export const SellingPastDay: Story = {
  name: "02 Selling — Laba Rugi, 12 Dec beside 11 Dec",
  render: () => <AtTwelveTwelve />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel(day("2026-12-12")));
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).not.toHaveTextContent(tr("financialReport.period.running"));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent(periodLabel(day("2026-12-11")));
    await expect(canvas.queryByTestId("financial-report-period-running")).toBeNull();
    // The sale day sold more than the day before.
    await expect(figureOf(canvasElement, "penjualan", "current")).toBeGreaterThan(figureOf(canvasElement, "penjualan", "previous"));
  },
};

/**
 * A LINE'S LINK ON A DAY — every page that reads days opens on the same day: Biaya too, through its `?range=` (#460;
 * the 🔄 line under harian-is-a-period-beside-bulanan-and-tahunan — #454 drew it on the day's month, when Biaya read
 * only months).
 */
export const LinksOnADay: Story = {
  name: "A line's link on a day — the same day",
  render: () => <AtTwelveTwelve />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");

    await expect(canvas.getByTestId("statement-link-penjualan")).toHaveAttribute("href", "/settlement/report?range=2026-12-12..2026-12-12");
    await expect(canvas.getByTestId("statement-link-hpp")).toHaveAttribute("href", "/analytic?r=2026-12-12..2026-12-12");
    await expect(canvas.getByTestId("statement-link-iklan")).toHaveAttribute("href", "/expenses?range=2026-12-12..2026-12-12&kind=1");
    await expect(canvas.getByTestId("statement-link-biayaGudang")).toHaveAttribute("href", "/liability");

    await userEvent.hover(canvas.getByTestId("statement-link-penjualan"));
    await waitFor(() => expect(screen.getByTestId("statement-link-hint-penjualan")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("statement-link-hint-penjualan")).toHaveTextContent(
      tr("financialReport.opens", { page: tr("nav.settlementReport"), period: periodLabel(day("2026-12-12")) }),
    );
    await userEvent.unhover(canvas.getByTestId("statement-link-penjualan"));
    await userEvent.hover(canvas.getByTestId("statement-link-iklan"));
    await waitFor(() => expect(screen.getByTestId("statement-link-hint-iklan")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("statement-link-hint-iklan")).toHaveTextContent(
      tr("financialReport.opens", { page: tr("nav.expenses"), period: periodLabel(day("2026-12-12")) }),
    );

    // The Neraca's Laba periode ini opens this page's Laba Rugi on the same day.
    await openTab(canvasElement, "neraca");
    await expect(canvas.getByTestId("statement-link-labaPeriodeIni")).toHaveAttribute(
      "href",
      "/financial-report?tab=laba-rugi&grain=day&range=2026-12-12..2026-12-12",
    );
    await expect(canvas.getByTestId("statement-link-kasBank")).toHaveAttribute(
      "href",
      "/financial-accounts/report?range=2026-12-12..2026-12-12",
    );
  },
};

/** 03 · THE NERACA ON A DAY — at the end of 12 December beside the end of 11 December; the book balances. */
export const SellingNeraca: Story = {
  name: "03 Selling — Neraca at the end of 12 Dec beside 11 Dec",
  render: () => <AtTwelveTwelveNeraca />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    // Laba periode ini is the day's Laba Bersih; Jumlah Aset = Jumlah Kewajiban dan Ekuitas, in both columns.
    await bookAddsUp(canvasElement, TeamType.SELLING, "neraca");

    await expect(canvas.getByTestId("statement-neraca-col-current")).toHaveTextContent(periodEndLabel(day("2026-12-12")));
    await expect(canvas.getByTestId("statement-neraca-col-previous")).toHaveTextContent(periodEndLabel(day("2026-12-11")));
    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
  },
};

/** THE LAST DAY'S NERACA IS THE MONTH'S — 30 November on Harian, then Bulanan lands on November: the same Aset. */
export const LastDayIsTheMonth: Story = {
  name: "The last day's Neraca is the month's — 30 Nov = November",
  render: () => <AtNovembersLastDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    const onTheDay = { aset: figureOf(canvasElement, "jumlahAset", "current"), kas: figureOf(canvasElement, "kasBank", "current") };

    await pickGrain(canvasElement, "month");
    await waitFor(() =>
      expect(canvas.getByTestId("statement-neraca-col-current")).toHaveTextContent(periodEndLabel({ grain: "month", key: "2026-11" })),
    );
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("range=2026-11-01..2026-11-30"));
    await expect({ aset: figureOf(canvasElement, "jumlahAset", "current"), kas: figureOf(canvasElement, "kasBank", "current") }).toEqual(
      onTheDay,
    );
  },
};

/** 04 · A WAREHOUSE ON A DAY — 18 November, a costly write-off: its own lines, no HPP, a loss in red. */
export const WarehouseDay: Story = {
  name: "04 Warehouse — Laba Rugi, 18 Nov (a write-off) beside 17 Nov",
  beforeEach: asWarehouseOwner,
  render: () => <AtAWriteOff />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.WAREHOUSE, "laba-rugi");

    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel(day("2026-11-18")));
    await expect(canvas.queryByTestId("statement-row-hpp")).toBeNull();
    await expect(figureOf(canvasElement, "stokHilang", "current")).toBeGreaterThan(0);
    await expect(figureOf(canvasElement, "labaBersih", "current")).toBeLessThan(0);
    // Its Laporan is untouched: the menu still has it, and Jasa gudang opens it on the same day.
    await expect(canvasElement.querySelector('a[href="/statement"]')).not.toBeNull();
    await expect(canvas.getByTestId("statement-link-jasaGudang")).toHaveAttribute("href", "/statement?range=2026-11-18..2026-11-18");
  },
};

/** 05 · THE PERIOD BUTTONS AND THE DAY CALENDAR — the page opens on Bulanan; Harian lands on today; nothing after it. */
export const PeriodButtonsAndCalendar: Story = {
  name: "05 Harian picked — the day calendar, nothing after today",
  render: () => <AtTheReport />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    // The page still opens on Bulanan, this month.
    await expect(canvas.getByTestId("financial-report-grain-month")).toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel({ grain: "month", key: "2026-12" }));

    await pickGrain(canvasElement, "day");
    await waitFor(() => expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(running(TODAY)));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`grain=day&range=${TODAY}..${TODAY}`));

    const content = await openCalendar(canvasElement);
    await expect(dayCell(content, TODAY)).toHaveAttribute("data-selected");
    await expect(dayCell(content, TODAY)).toHaveAttribute("data-today");
    await expect(dayCell(content, "2026-12-14")).not.toHaveAttribute("data-disabled");
    await expect(dayCell(content, "2026-12-16")).toHaveAttribute("data-disabled");
    await expect(dayCell(content, "2026-12-31")).toHaveAttribute("data-disabled");
    await expect(screen.getByTestId("financial-report-period-today")).toHaveTextContent(
      tr("financialReport.period.todayRunning", { day: periodLabel(day(TODAY)) }),
    );
  },
};

/** Picking 9 December moves both columns — 9 beside 8 — and the address keeps it. */
export const PickingADay: Story = {
  name: "Picking 9 Dec — both columns move",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    const content = await openCalendar(canvasElement);
    await userEvent.click(dayCell(content, "2026-12-09"));

    await waitFor(() => expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel(day("2026-12-09"))));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent(periodLabel(day("2026-12-08")));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("grain=day&range=2026-12-09..2026-12-09"));
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");
  },
};

/** Switching the period — Harian lands on today in this month (else the month's last day), and back on its month or year. */
export const SwitchingThePeriod: Story = {
  name: "Switching the period — where each lands",
  render: () => <AtNovember />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = () => canvas.getByTestId("statement-laba-rugi-col-current");
    await statementShown(canvasElement, "laba-rugi");
    await expect(current()).toHaveTextContent(periodLabel({ grain: "month", key: "2026-11" }));

    // Bulanan, November → Harian: November's last day.
    await pickGrain(canvasElement, "day");
    await waitFor(() => expect(current()).toHaveTextContent(periodLabel(day("2026-11-30"))));
    // Harian → Tahunan: the day's year.
    await pickGrain(canvasElement, "year");
    await waitFor(() => expect(current().textContent?.trim()).toBe("2026"));
    // Tahunan, this year → Harian: today.
    await pickGrain(canvasElement, "day");
    await waitFor(() => expect(current()).toHaveTextContent(running(TODAY)));
    // Harian → Bulanan: the day's month.
    await pickGrain(canvasElement, "month");
    await waitFor(() => expect(current()).toHaveTextContent(periodLabel({ grain: "month", key: "2026-12" })));
  },
};

/** 06 · A DAY WITH NOTHING — Toko Melati paused its shops on 15 November: every line 0, beside the 14th; not an empty page. */
export const AQuietDay: Story = {
  name: "06 A day with nothing recorded — 15 Nov, every line 0",
  render: () => <AtAQuietDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Its Neraca stands as the day before's.
    await openTab(canvasElement, "neraca");
    await expect(figureOf(canvasElement, "jumlahAset", "current")).toBe(figureOf(canvasElement, "jumlahAset", "previous"));
    await expect(figureOf(canvasElement, "labaPeriodeIni", "current")).toBe(0);

    await openTab(canvasElement, "laba-rugi");
    await totalsAddUp(canvasElement, statementRows(TeamType.SELLING, "labaRugi"));
    for (const line of ["penjualan", "pendapatanLain", "hpp", "iklan", "gaji", "labaKotor", "labaBersih"]) {
      await expect({ line, value: figureOf(canvasElement, line, "current") }).toEqual({ line, value: 0 });
    }
    await expect(figureOf(canvasElement, "penjualan", "previous")).toBeGreaterThan(0);
    await expect(canvas.queryByTestId("financial-report-empty")).toBeNull();
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel(day("2026-11-15")));
  },
};

/** A NEW TEAM ON HARIAN — nothing recorded yet: the page's own empty hint, never a statement of zeros. */
export const NewTeamOnADay: Story = {
  name: "A new team on Harian — the empty hint",
  beforeEach: asNewTeamOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("financial-report-empty")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId("financial-report-export")).toBeDisabled();
  },
};

/** AN ADDRESS NAMING A DAY AFTER TODAY — tomorrow is never asked of the read: the page opens on today (*As drawn* 4). */
export const TomorrowOpensToday: Story = {
  name: "An address naming tomorrow opens today",
  render: () => <AtTomorrow />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(running(TODAY));
    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
    await expect(canvas.queryByTestId("financial-report-error")).toBeNull();
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");
  },
};

/**
 * AN ADDRESS NAMING NO READABLE DAY — `?range=not-a-day`, or Harian with no range at all: the page opens on TODAY (*As
 * drawn* 4), never on the 1st of the month the address's default range starts on (#456's red).
 */
export const UnreadableDayOpensToday: Story = {
  name: "An address naming no readable day opens today",
  render: () => <AtAnUnreadableDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(running(TODAY));
    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
    await expect(canvas.queryByTestId("financial-report-error")).toBeNull();
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");
  },
};

/** HARIAN WITH NO DAY IN THE ADDRESS — `?grain=day` alone opens today, as a bad day does (*As drawn* 4). */
export const HarianWithNoDayOpensToday: Story = {
  name: "Harian with no day in the address opens today",
  render: () => <AtHarianWithNoDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(running(TODAY));
    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
    await expect(canvas.queryByTestId("financial-report-error")).toBeNull();
  },
};
