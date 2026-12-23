import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { routedPage } from "../../../../.storybook/pageStory";
import { CURRENT_MONTH, type ExpenseFixture } from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory, expenseByForStory } from "../../../../.storybook/expenseStub";
import { accountLogByForStory } from "../../../../.storybook/financialAccountStub";
import { layerHears, pickOption } from "../../../components/chrome/layerStory";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { userEvent } from "../../../lib/userEventStory";
import { BCA_KANTOR_PUSAT, GUDANG_PUSAT, ROOT_TEAM, asRootOnTheRootTeam, rootMoneyRoutes } from "./rootTeamKit";

// THE ROOT TEAM'S MONEY IN THE APP'S FRAME (backlog #177, the-root-team-manages-its-own-and-every-teams-money): the
// shell stays the root team's — its sidebar or phone bar, its switcher card — while the scope bar over Daftar Akun, an
// account's page, Laporan Akun and Biaya reads *Root team* (its own money, the default) or the picked team under the
// *Not a member — acting as Root.* strip. These stories are the owner's pictures (accepts/177); the behaviour is pinned
// by ./RootTeam.stories.tsx and pages/expenses/stories/RootTeamPick.stories.tsx.

const day = (d: number) => `${CURRENT_MONTH}-${String(d).padStart(2, "0")}`;

function cost(extra: Partial<ExpenseFixture> & Pick<ExpenseFixture, "id" | "teamId" | "kind" | "amount" | "occurredAt" | "note">): ExpenseFixture {
  return { shopId: 0n, createdBy: 61n, createdAtUnix: 1_781_000_000n + extra.id, adjustsExpenseId: 0n, financeAccountId: 0n, ...extra };
}

/** Root on the root team: its own month, Gudang Pusat's, and a row Root recorded in each picked team (its badge). */
function rootWithMonths() {
  asRootOnTheRootTeam();
  addExpensesForStory([
    cost({ id: 961n, teamId: ROOT_TEAM, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.RENT, amount: 4_500_000, occurredAt: day(1), note: "Sewa kantor", financeAccountId: BCA_KANTOR_PUSAT }),
    cost({ id: 971n, teamId: GUDANG_PUSAT, kind: ExpenseKind.PAYROLL, type: ExpenseType.BASIC_SALARY, amount: 3_000_000, occurredAt: day(1), note: "Gaji 3 packers", financeAccountId: 1306n }),
    cost({ id: 972n, teamId: GUDANG_PUSAT, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.ELECTRICITY, amount: 450_000, occurredAt: day(1), note: "Token listrik gudang", financeAccountId: 1306n }),
  ]);
  expenseByForStory({ "503": 61n, "972": 61n }, [503n, 972n]);
  accountLogByForStory(1412n, 61n, true);
}

function shell(layout: "desktop" | "mobile"): RouteObject {
  return {
    path: "/",
    element: layout === "desktop" ? <DesktopLayout /> : <MobileLayout />,
    children: [
      { index: true, element: <Text data-testid="at-home">at-home</Text> },
      rootMoneyRoutes(),
      { path: "*", element: <Text data-testid="at-elsewhere">at-elsewhere</Text> },
    ],
  };
}
const desktopAt = (path: string) => routedPage([shell("desktop")], path);
const phoneAt = (path: string) => routedPage([shell("mobile")], path);

const PHONE = { globals: { viewport: { value: "phone390" } } } as const;

const meta = {
  title: "Layouts/RootTeamMoney",
  component: DesktopLayout,
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
    viewport: { options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" } } },
  },
  beforeEach: rootWithMonths,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The screen has drawn `testId`, and the bar says whose money it is — the strip when `acting`. */
async function drawn(canvasElement: HTMLElement, testId: string, acting: boolean) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(testId, {}, { timeout: 8000 });
  await canvas.findByTestId("root-money-scope-bar", {}, { timeout: 5000 });
  if (acting) {
    await waitFor(() => expect(canvas.getByTestId("root-money-acting-as")).toBeVisible(), { timeout: 5000 });
  } else {
    await expect(canvas.queryByTestId("root-money-acting-as")).toBeNull();
  }
}

const OwnAccounts = desktopAt("/financial-accounts");
export const DesktopOwnAccounts: Story = {
  name: "Desktop · Daftar Akun · Root team (default)",
  render: () => <OwnAccounts />,
  play: async ({ canvasElement }) => drawn(canvasElement, `account-row-${BCA_KANTOR_PUSAT}`, false),
};

const MelatiAccounts = desktopAt("/financial-accounts?team=12");
export const DesktopMelatiAccounts: Story = {
  name: "Desktop · Daftar Akun · Toko Melati picked",
  render: () => <MelatiAccounts />,
  play: async ({ canvasElement }) => drawn(canvasElement, "account-row-1301", true),
};

const GudangAccounts = desktopAt("/financial-accounts?team=11");
export const DesktopGudangAccounts: Story = {
  name: "Desktop · Daftar Akun · Gudang Pusat picked",
  render: () => <GudangAccounts />,
  play: async ({ canvasElement }) => drawn(canvasElement, "account-row-1306", true),
};

const MelatiAccountPage = desktopAt("/financial-accounts/1301?team=12");
export const DesktopMelatiAccountPage: Story = {
  name: "Desktop · an account's page · Toko Melati picked",
  render: () => <MelatiAccountPage />,
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "account-log-way-1412", true);
    await waitFor(() => expect(within(within(canvasElement).getByTestId("account-log-way-1412")).getByTestId("root-team-badge")).toBeVisible());
  },
};

const GudangReport = desktopAt("/financial-accounts/report?team=11");
export const DesktopGudangReport: Story = {
  name: "Desktop · Laporan Akun · Gudang Pusat picked",
  render: () => <GudangReport />,
  play: async ({ canvasElement }) => drawn(canvasElement, "account-report-page", true),
};

const OwnBiaya = desktopAt("/expenses");
export const DesktopOwnBiaya: Story = {
  name: "Desktop · Biaya · Root team (default)",
  render: () => <OwnBiaya />,
  play: async ({ canvasElement }) => drawn(canvasElement, "expense-row-961", false),
};

const MelatiBiaya = desktopAt("/expenses?team=12");
export const DesktopMelatiBiaya: Story = {
  name: "Desktop · Biaya · Toko Melati picked",
  render: () => <MelatiBiaya />,
  play: async ({ canvasElement }) => drawn(canvasElement, "expense-row-503", true),
};

/** Toko Melati's Catat Biaya from the root team: its full types — Iklan first — and, for Iklan, its own shops. */
export const DesktopMelatiRecordsIklan: Story = {
  name: "Desktop · Biaya · Toko Melati picked · Catat Biaya Iklan",
  render: () => <MelatiBiaya />,
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "expense-row-503", true);
    await userEvent.click(within(canvasElement).getByTestId("open-record-cost"));
    const type = await screen.findByTestId("expense-type-select");
    // The dialog, then the type list, take a click once their layers have armed — before, the click lands on
    // `pointer-events: none` (layerHears, pickOption, #408).
    await layerHears(type);
    await userEvent.click(type);
    const iklan = await screen.findByTestId("expense-type-select-adsMarketplace");
    await waitFor(() => expect(iklan).toBeVisible());
    await pickOption(type, iklan);
    const shop = await screen.findByTestId("expense-shop-field");
    await userEvent.click(within(shop).getByRole("combobox"));
    await waitFor(() => expect(within(shop).getByTestId("shop-select-option-21")).toBeVisible(), { timeout: 5000 });
  },
};

const GudangBiaya = desktopAt("/expenses?team=11");
export const DesktopGudangBiaya: Story = {
  name: "Desktop · Biaya · Gudang Pusat picked",
  render: () => <GudangBiaya />,
  play: async ({ canvasElement }) => drawn(canvasElement, "expense-row-972", true),
};

const PhoneMelatiAccounts = phoneAt("/financial-accounts?team=12");
export const PhoneMelatiAccountsStory: Story = {
  name: "Phone · Daftar Akun · Toko Melati picked",
  render: () => <PhoneMelatiAccounts />,
  ...PHONE,
  play: async ({ canvasElement }) => drawn(canvasElement, "financial-accounts-page", true),
};

const PhoneGudangBiaya = phoneAt("/expenses?team=11");
export const PhoneGudangBiayaStory: Story = {
  name: "Phone · Biaya · Gudang Pusat picked",
  render: () => <PhoneGudangBiaya />,
  ...PHONE,
  play: async ({ canvasElement }) => drawn(canvasElement, "expenses-table", true),
};

const PhoneOwnBiaya = phoneAt("/expenses");
export const PhoneOwnBiayaStory: Story = {
  name: "Phone · Biaya · Root team (default)",
  render: () => <PhoneOwnBiaya />,
  ...PHONE,
  play: async ({ canvasElement }) => drawn(canvasElement, "expenses-table", false),
};
