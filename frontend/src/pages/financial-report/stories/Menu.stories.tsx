import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { MenuSheet } from "../../../layouts/mobile/MenuSheet";
import { REPORT_META, asSellingOwner, asWarehouseOwner, inTheFrame, statementShown } from "./kit";

// THE MENU (the-financial-report-prototype-is-accepted, *As drawn* 1–4): one flat line, Laporan Keuangan, FIRST in Keuangan
// (the-sidebar-stays-short), above Kewajiban since that group went live (#448):
//
//   Keuangan
//     Laporan Keuangan
//     Kewajiban ▸     Pembayaran · Piutang & Hutang · Batas & Ketentuan
//     Akun Keuangan ▸ Daftar Akun · Laporan Akun
//     Biaya            (a line of its own since biaya-is-a-menu-of-its-own)
//     Penyelesaian ▸ … (a selling team) / Laporan (a warehouse)
//
// A team's managers — the Biaya audience — and the root team's Root and Administrator; a member sees no line.

const tr = (key: string) => i18n.t(key);

const AtTheReport = inTheFrame("/financial-report");

const meta = {
  title: "Pages/Every Team/Financial Report/Menu",
  ...REPORT_META,
  render: () => <AtTheReport />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Keuangan's entries in the order drawn — a group by its label, a line by its address. */
const finance = (canvasElement: HTMLElement) => {
  const section = canvasElement.querySelector("[data-testid='nav-section-nav.sectionFinance']")!;
  return Array.from(section.querySelectorAll("[data-testid^='nav-group-toggle-'], :scope > a")).map(
    (el) => el.getAttribute("data-testid")?.replace("nav-group-toggle-", "") ?? el.getAttribute("href"),
  );
};

/** 10 · A SELLING TEAM'S MANAGER — the line first in Keuangan, lit on its page; Kewajiban, Akun Keuangan, Biaya, Penyelesaian follow. */
export const SellingSidebar: Story = {
  name: "10 Selling — Laporan Keuangan first in Keuangan",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");

    await expect(finance(canvasElement)).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "nav.settlement",
    ]);
    const line = canvasElement.querySelector<HTMLAnchorElement>('a[href="/financial-report"]')!;
    await expect(line).toHaveAttribute("aria-current", "page");
    await expect(line).toHaveTextContent(tr("nav.financialReport"));
    await expect(canvas.getByTestId("nav-section-nav.sectionFinance")).toBeVisible();
  },
};

/** 11 · A WAREHOUSE'S MANAGER — the line, Kewajiban, Akun Keuangan, Biaya, then its daily Laporan. */
export const WarehouseSidebar: Story = {
  name: "11 Warehouse — Laporan Keuangan first in Keuangan",
  beforeEach: asWarehouseOwner,
  play: async ({ canvasElement }) => {
    await statementShown(canvasElement, "laba-rugi");
    await expect(finance(canvasElement)).toEqual(["/financial-report", "nav.liability", "nav.financialAccounts", "/expenses", "/statement"]);
    await expect(canvasElement.querySelector('a[href="/financial-report"]')).toHaveAttribute("aria-current", "page");
  },
};

/** A MEMBER (a selling CS) sees no line — the statement shows the team's costs, which are the managers'. */
export const AMemberSeesNoLine: Story = {
  name: "Member — no Laporan Keuangan",
  beforeEach: () => {
    asSellingOwner();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("nav-section-nav.sectionFinance", {}, { timeout: 5000 });
    await expect(canvasElement.querySelector('a[href="/financial-report"]')).toBeNull();
  },
};

// ── The phone's More sheet ─────────────────────────────────────────────────────────────────────────────────────────

const onClose = fn();
const SheetAtTheReport = routedPage(
  [{ path: "*", element: <MenuSheet open onClose={onClose} /> } satisfies RouteObject],
  "/financial-report",
);

/** 18 · THE PHONE — the More sheet carries the line, lit, right before the Kewajiban and Akun Keuangan sections. */
export const PhoneMoreSheet: Story = {
  name: "18 Phone — the More sheet",
  globals: { viewport: { value: "mobile2" } },
  render: () => <SheetAtTheReport />,
  play: async () => {
    const liability = await screen.findByTestId("sheet-section-nav.liability");
    const accounts = await screen.findByTestId("sheet-section-nav.financialAccounts");
    const line = await screen.findByRole("link", { name: tr("nav.financialReport") });
    await waitFor(() => expect(line).toBeVisible());
    await expect(line).toHaveAttribute("aria-current", "page");
    await expect(line.compareDocumentPosition(liability) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(line.compareDocumentPosition(accounts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};
