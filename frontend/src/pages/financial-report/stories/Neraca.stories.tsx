import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { periodEndLabel } from "../period";
import { REPORT_META, TeamType, asWarehouseOwner, bookAddsUp, figureOf, inTheFrame, statementShown } from "./kit";

// LAPORAN KEUANGAN ▸ NERACA (the-financial-report-is-laba-rugi-and-neraca): Aset = Kewajiban
// + Ekuitas at each period's LAST DAY, beside the period before's. Laba periode ini is the Laba Rugi's Laba Bersih of the
// same period, and Laba ditahan every earlier one's — the plays check both, and that the two sides meet.

const tr = (key: string) => i18n.t(key);
const december = { grain: "month", key: "2026-12" } as const;
const november = { grain: "month", key: "2026-11" } as const;

const AtTheNeraca = inTheFrame("/financial-report?tab=neraca");

const meta = {
  title: "Pages/Every Team/Financial Report/Neraca",
  ...REPORT_META,
  render: () => <AtTheNeraca />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 02 · A SELLING TEAM — at 31 Dec 2026 beside 30 Nov 2026; two lines with no source yet, drawn. */
export const SellingTeam: Story = {
  name: "02 Selling — 31 Dec beside 30 Nov",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await bookAddsUp(canvasElement, TeamType.SELLING, "neraca");

    await expect(canvas.getByTestId("statement-neraca-col-current")).toHaveTextContent(periodEndLabel(december));
    await expect(canvas.getByTestId("statement-neraca-col-previous")).toHaveTextContent(periodEndLabel(november));
    await expect(canvas.getByTestId("statement-row-persediaan")).toBeVisible();
    await expect(canvas.getByTestId("statement-saldoMarketplace-current-nosource")).toBeVisible();
    await expect(canvas.getByTestId("statement-utangPemasok-current-nosource")).toBeVisible();
    // Laba ditahan is every earlier month's Laba Bersih: November's ditahan + November's laba = December's ditahan.
    await expect(figureOf(canvasElement, "labaDitahan", "previous") + figureOf(canvasElement, "labaPeriodeIni", "previous")).toBe(
      figureOf(canvasElement, "labaDitahan", "current"),
    );
    await expect(canvas.getByTestId("statement-footnote-asOf")).toHaveTextContent(tr("financialReport.footnotes.asOf"));
    await expect(canvas.getByTestId("statement-link-piutangMarketplace")).toHaveAttribute("href", "/settlement?tab=awaiting");
    await expect(canvas.getByTestId("statement-link-kasBank")).toHaveAttribute(
      "href",
      "/financial-accounts/report?range=2026-12-01..2026-12-31",
    );
  },
};

/** 04 · A WAREHOUSE — no Persediaan (the goods it holds are other teams'); its Utang is the goods it broke or lost. */
export const Warehouse: Story = {
  name: "04 Warehouse — no inventory of its own",
  beforeEach: asWarehouseOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    await bookAddsUp(canvasElement, TeamType.WAREHOUSE, "neraca");

    await expect(canvas.queryByTestId("statement-row-persediaan")).toBeNull();
    await expect(canvas.queryByTestId("statement-row-saldoMarketplace")).toBeNull();
    await expect(canvas.getByTestId("statement-row-utangAntarTimBarang")).toBeVisible();
    await expect(canvas.getByTestId("statement-footnote-warehouseNoStock")).toHaveTextContent(
      tr("financialReport.footnotes.warehouseNoStock"),
    );
    // November's loss is in the Ekuitas as it is in the Laba Rugi.
    await expect(figureOf(canvasElement, "labaPeriodeIni", "previous")).toBeLessThan(0);
  },
};

/** Laba periode ini opens the Laba Rugi of the same period — this page's other tab. */
export const LabaPeriodeIniOpensTheLabaRugi: Story = {
  name: "Laba periode ini — opens the Laba Rugi",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "neraca");
    const laba = figureOf(canvasElement, "labaPeriodeIni", "current");

    await userEvent.click(canvas.getByTestId("statement-link-labaPeriodeIni"));
    await waitFor(() => expect(canvas.getByTestId("statement-laba-rugi")).toBeVisible());
    await expect(canvas.getByTestId("financial-report-tab-laba-rugi")).toHaveAttribute("aria-selected", "true");
    await expect(figureOf(canvasElement, "labaBersih", "current")).toBe(laba);
  },
};
