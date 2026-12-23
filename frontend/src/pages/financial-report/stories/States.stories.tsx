import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, holdRpc } from "../../../../.storybook/holdRpc";
import { financialReportClient } from "../../../api/clients";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { periodEndLabel, periodLabel } from "../period";
import { REPORT_META, TeamType, asNewTeamOwner, bookAddsUp, inTheFrame, openTab, statementShown } from "./kit";

// LAPORAN KEUANGAN's STATES: the first load (the statement's shape, never an empty one), a
// new team with nothing recorded (the app's empty hint, on both tabs, Unduh off), a read that fails, and the period —
// Bulanan · Tahunan and the month picked on the app's own calendar, kept in the address with the account report's keys.
// Only the OPEN tab's statement is read.

const tr = (key: string) => i18n.t(key);

const AtTheReport = inTheFrame("/financial-report");
let held: HeldRpc | undefined;
const AtOctobersNeraca = inTheFrame("/financial-report?tab=neraca&range=2026-10-01..2026-10-31");

const meta = {
  title: "Pages/Every Team/Financial Report/States",
  ...REPORT_META,
  render: () => <AtTheReport />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 12 · LOADING — the first read has not answered: skeleton rows where the statement goes, Unduh off. */
export const FirstLoad: Story = {
  name: "12 Loading — skeleton rows",
  beforeEach: () => {
    held = holdRpc(financialReportClient, "financialReportIncomeStatement");
    return () => held?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("financial-report-loading")).toBeVisible());
    await expect(canvas.queryByTestId("statement-laba-rugi")).toBeNull();
    await expect(canvas.getByTestId("financial-report-export")).toBeDisabled();
    await expect(canvas.getByTestId("financial-report-period")).toBeVisible();
  },
};

/** …and once it answers, the statement takes the skeleton's place. */
export const FirstLoadAnswers: Story = {
  name: "Loading — then the statement",
  beforeEach: () => {
    held = holdRpc(financialReportClient, "financialReportIncomeStatement");
    return () => held?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("financial-report-loading")).toBeVisible());
    held?.release();
    await statementShown(canvasElement, "laba-rugi");
    await expect(canvas.queryByTestId("financial-report-loading")).toBeNull();
    await expect(canvas.getByTestId("financial-report-export")).toBeEnabled();
  },
};

/** ONLY THE OPEN TAB IS READ — the Laba Rugi asks no Neraca (the heavy read); the Neraca's tab asks it. */
export const OnlyTheOpenTabIsRead: Story = {
  name: "Only the open tab's statement is read",
  beforeEach: () => {
    const income = spyOn(financialReportClient, "financialReportIncomeStatement");
    const balance = spyOn(financialReportClient, "financialReportBalanceSheet");
    return () => {
      income.mockRestore();
      balance.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    await statementShown(canvasElement, "laba-rugi");
    await expect(financialReportClient.financialReportIncomeStatement).toHaveBeenCalled();
    await expect(financialReportClient.financialReportBalanceSheet).not.toHaveBeenCalled();
    const asked = (financialReportClient.financialReportIncomeStatement as unknown as { mock: { calls: unknown[][] } }).mock
      .calls[0]![0] as { teamId: bigint; from: string };
    await expect({ teamId: asked.teamId, from: asked.from }).toEqual({ teamId: 12n, from: "2026-12-01" });

    await openTab(canvasElement, "neraca");
    await expect(financialReportClient.financialReportBalanceSheet).toHaveBeenCalled();
  },
};

/** A READ THAT FAILS says why, in a person's words — never an empty statement or zeros. */
export const TheReadFails: Story = {
  name: "The read fails — its reason",
  beforeEach: () => {
    const refuse = spyOn(financialReportClient, "financialReportIncomeStatement").mockRejectedValue(
      new ConnectError("Laporan keuangan tidak bisa dibaca saat ini.", Code.Unavailable),
    );
    return () => refuse.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("financial-report-error")).toBeVisible(), { timeout: 8000 });
    await expect(canvas.queryByTestId("financial-report-loading")).toBeNull();
    await expect(canvas.queryByTestId("statement-laba-rugi")).toBeNull();
    await expect(canvas.queryByTestId("financial-report-empty")).toBeNull();
    await expect(canvas.getByTestId("financial-report-export")).toBeDisabled();
  },
};

/** 13 · A NEW TEAM — nothing recorded anywhere: the empty hint on both tabs, never a statement of zeros. */
export const ANewTeam: Story = {
  name: "13 Empty — a new team",
  beforeEach: asNewTeamOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("financial-report-empty")).toBeVisible());
    await expect(canvas.getByTestId("financial-report-empty")).toHaveTextContent(tr("financialReport.empty.title"));
    await userEvent.click(canvas.getByTestId("financial-report-tab-neraca"));
    await waitFor(() => expect(canvas.getByTestId("financial-report-empty")).toBeVisible());
    await userEvent.click(canvas.getByTestId("financial-report-tab-laba-rugi"));
    await waitFor(() => expect(canvas.getByTestId("financial-report-empty")).toBeVisible());
    await expect(canvas.queryByTestId("statement-laba-rugi")).toBeNull();
    await expect(canvas.getByTestId("financial-report-export")).toBeDisabled();
  },
};

/** 14 · THE PERIOD PICKER OPEN — Bulanan, the month grid of 2026; nothing after December can be picked. */
export const PeriodPickerOpen: Story = {
  name: "14 The period picker open",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("financial-report-grain-month")).toHaveAttribute("data-state", "checked");
    await userEvent.click(canvas.getByTestId("financial-report-period"));
    const content = await screen.findByTestId("financial-report-period-content");
    await waitFor(() => expect(content).toBeVisible());
    // Twelve months, December picked.
    const months = content.querySelectorAll("[data-part='view']:not([hidden]) [data-part='table-cell-trigger']");
    await expect(months).toHaveLength(12);
    await expect(months[11]).toHaveAttribute("data-selected");
  },
};

/** Picking October moves both columns — October beside September — and the address keeps it. */
export const PickingAMonth: Story = {
  name: "Picking October — both columns move",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await userEvent.click(canvas.getByTestId("financial-report-period"));
    const content = await screen.findByTestId("financial-report-period-content");
    await waitFor(() => expect(content).toBeVisible());
    await userEvent.click(content.querySelectorAll<HTMLElement>("[data-part='view']:not([hidden]) [data-part='table-cell-trigger']")[9]!);

    const october = { grain: "month", key: "2026-10" } as const;
    await waitFor(() => expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent(periodLabel(october)));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent(
      periodLabel({ grain: "month", key: "2026-09" }),
    );
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("range=2026-10-01..2026-10-31"));
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");
  },
};

/** An address with a tab and a period opens them — a refresh, or a pasted link, opens the same statement. */
export const TheAddressOpensTheSameStatement: Story = {
  name: "An address opens its tab and period",
  render: () => <AtOctobersNeraca />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await expect(canvas.getByTestId("statement-neraca-col-current")).toHaveTextContent(
      periodEndLabel({ grain: "month", key: "2026-10" }),
    );
    await expect(canvas.getByTestId("statement-neraca-col-previous")).toHaveTextContent(
      periodEndLabel({ grain: "month", key: "2026-09" }),
    );
    await bookAddsUp(canvasElement, TeamType.SELLING, "neraca");
  },
};

/** Tahunan, picked on the switch: this year beside the last, and the address says so. */
export const SwitchingToYearly: Story = {
  name: "Switching to Tahunan",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await userEvent.click(canvas.getByTestId("financial-report-grain-year"));

    await waitFor(() => expect(canvas.getByTestId("statement-laba-rugi-col-current")).toHaveTextContent("2026"));
    await expect(canvas.getByTestId("statement-laba-rugi-col-previous")).toHaveTextContent("2025");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("grain=year"));
    await openTab(canvasElement, "neraca");
    await expect(canvas.getByTestId("statement-neraca-col-current")).toHaveTextContent(
      periodEndLabel({ grain: "year", key: "2026" }),
    );
  },
};
