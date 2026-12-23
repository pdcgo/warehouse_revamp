import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { routedPage } from "../../../../.storybook/pageStory";
import { CURRENT_MONTH, type ExpenseFixture } from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory, expenseByForStory, expenseScenario } from "../../../../.storybook/expenseStub";
import { noAccountForStory } from "../../../../.storybook/financialAccountStub";
import { comboboxListTakesAClick, comboboxPickSettled, pickOption } from "../../../components/chrome/layerStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  BCA_KANTOR_PUSAT,
  GUDANG_PUSAT,
  MELATI,
  ROOT_TEAM,
  actingAs,
  asRootOnTheRootTeam,
  asTheAdministrator,
  at,
  pickTeam,
  pickerReads,
  rootMoneyRoutes,
} from "../../financial-accounts/stories/rootTeamKit";

// BIAYA — THE ROOT TEAM PICKS A TEAM (backlog #177, the-root-team-manages-its-own-and-every-teams-money — the *every
// team's money* row). On the root team Biaya keeps its OWN costs as the default (#176's screen, under a bar whose picker
// reads *Root team*); a pick of a selling team opens that team's Biaya exactly as inside it — its full types, Iklan
// included, and its shops — and a warehouse its own list, under the *Not a member — acting as Root.* strip; what Root
// records there is sent as THAT team's. The accounts' stories: pages/financial-accounts/stories/RootTeam.stories.tsx.
//
//   The root team (1) this month:   #961  Operasional › Sewa tempat  Rp 4.500.000  from BCA Kantor Pusat (1340)
//   Gudang Pusat (11) this month:   #971  Gaji › Gaji pokok          Rp 3.000.000  from Kas Gudang (1306)
//   Toko Melati (12): the stub's own month (#501 Iklan … #506).
//
//   | story                       | what it pins                                                                        |
//   | --------------------------- | ----------------------------------------------------------------------------------- |
//   | OwnCostsByDefault           | no pick: Root team in the picker, the root team's own row, no strip                 |
//   | ASellingTeamPicked          | Toko Melati's month under the strip; Record offers Iklan and its shop field with    |
//   |                             | Melati's shops; an ads cost saved is sent as team 12                                |
//   | AWarehousePicked            | Gudang Pusat's month; Record offers no Iklan; a cost saved is sent as team 11       |
//   | RootsWriteIsBadged          | a row Root recorded in the picked team carries *by Root team*                       |
//   | TheAccountsLinkKeepsThePick | the dialog's *no account yet* link opens the PICKED team's accounts                 |
//   | TheAdministrator            | the System Administrator records in a warehouse — sent as team 11                   |
//   | Phone                       | the strip over the picked team's Biaya, the picker full width                      |

const RENT = 961n;
const SALARY = 971n;
const KAS_GUDANG = 1306n;
const BCA_OPERASIONAL = 1301n;

const day = (d: number) => `${CURRENT_MONTH}-${String(d).padStart(2, "0")}`;

function row(extra: Partial<ExpenseFixture> & Pick<ExpenseFixture, "id" | "teamId" | "kind" | "amount" | "occurredAt" | "note">): ExpenseFixture {
  return { shopId: 0n, createdBy: 61n, createdAtUnix: 1_781_000_000n + extra.id, adjustsExpenseId: 0n, financeAccountId: 0n, ...extra };
}

/** Root on the root team, its own account open; one cost of its own and one of Gudang Pusat's this month. */
function rootWithAMonth() {
  asRootOnTheRootTeam();
  addExpensesForStory([
    row({ id: RENT, teamId: ROOT_TEAM, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.RENT, amount: 4_500_000, occurredAt: day(1), note: "Sewa kantor", financeAccountId: BCA_KANTOR_PUSAT }),
    row({ id: SALARY, teamId: GUDANG_PUSAT, kind: ExpenseKind.PAYROLL, type: ExpenseType.BASIC_SALARY, amount: 3_000_000, occurredAt: day(5), note: "Gaji 3 packers", financeAccountId: KAS_GUDANG }),
  ]);
}

const routes = [rootMoneyRoutes()];
const AtBiaya = routedPage(routes, "/expenses");
const AtMelatisBiaya = routedPage(routes, "/expenses?team=12");
const AtGudangsBiaya = routedPage(routes, "/expenses?team=11");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/RootTeamPick",
  component: AtBiaya,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: rootWithAMonth,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function rowOf(canvasElement: HTMLElement, id: bigint) {
  return within(canvasElement).findByTestId(`expense-row-${id}`, {}, { timeout: 8000 });
}

async function openRecord(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("open-record-cost"));
  await userEvent.click(await screen.findByTestId("expense-type-select"));
  await waitFor(() => expect(screen.getByTestId("expense-type-select-rent")).toBeVisible());
}

/**
 * Picks a type from the record dialog's open type list once the list takes a click (pickOption): until its layer arms
 * it inherits the dialog's `pointer-events: none`, and the amount is typed once the closed list has handed the focus
 * back to its trigger (#427).
 */
async function pickType(testId: string) {
  await pickOption(screen.getByTestId("expense-type-select"), await screen.findByTestId(testId));
}

async function choose(testId: string) {
  const option = await screen.findByTestId(testId);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** Fill the amount, pick the paying account, save — and wait for the toast. */
async function save(amount: string, accountId: bigint) {
  await fillIn(screen.getByTestId("expense-amount"), amount);
  await userEvent.click(screen.getByTestId("expense-paid-from"));
  await choose(`expense-paid-from-option-${accountId}`);
  await userEvent.click(screen.getByTestId("submit-cost"));
  await toastSays("Expense recorded");
}

/** No pick: the root team's own Biaya, as #176 built it, under the bar reading Root team — no strip. */
export const OwnCostsByDefault: Story = {
  name: "Own costs by default",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, RENT);
    await pickerReads(canvasElement, "Root team");
    await expect(canvas.queryByTestId("root-money-acting-as")).toBeNull();
    await expect(canvas.queryByTestId(`expense-row-${SALARY}`)).toBeNull();
    await expect(canvas.queryByTestId("expense-row-501")).toBeNull();
    await at(canvasElement, "/expenses");
  },
};

/** Toko Melati picked: its month under the strip; Record offers Iklan and Melati's shops, and saves as team 12. */
export const ASellingTeamPicked: Story = {
  name: "A selling team picked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, RENT);

    await pickTeam(canvasElement, "SL-01");

    await rowOf(canvasElement, 501n);
    await at(canvasElement, "/expenses?team=12");
    await actingAs(canvasElement);
    await expect(canvas.queryByTestId(`expense-row-${RENT}`)).toBeNull();
    await expect(canvas.getAllByText("Toko Melati").length).toBeGreaterThan(1);

    await openRecord(canvasElement);
    await pickType("expense-type-select-adsMarketplace");
    const shop = await screen.findByTestId("expense-shop-field");
    await userEvent.click(within(shop).getByRole("combobox"));
    await waitFor(() => expect(within(shop).getByTestId("shop-select-option-21")).toBeVisible(), { timeout: 5000 });
    const melati = within(shop).getByTestId("shop-select-option-21");
    await expect(melati).toHaveTextContent("Melati Official");
    // The amount is typed once the shop pick has settled (comboboxPickSettled): the shop box takes the focus back a
    // frame after the pick, and keys typed before that frame land in it — "Melati Official250000", the amount empty and
    // Save off (#427).
    const shops = melati.closest<HTMLElement>('[data-scope="combobox"][data-part="content"]')!;
    await comboboxListTakesAClick(shops);
    await userEvent.click(melati);
    await comboboxPickSettled(shops);

    await save("250000", BCA_OPERASIONAL);

    await expect(expenseScenario.lastCreate?.teamId).toBe(MELATI);
    await expect(expenseScenario.lastCreate?.type).toBe(ExpenseType.ADS_MARKETPLACE);
    await expect(expenseScenario.lastCreate?.shopId).toBe(21n);
  },
};

/** Gudang Pusat picked: a warehouse's own month — Record offers no Iklan, and saves as team 11. */
export const AWarehousePicked: Story = {
  name: "A warehouse picked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, RENT);

    await pickTeam(canvasElement, "WH-01");

    await rowOf(canvasElement, SALARY);
    await at(canvasElement, "/expenses?team=11");
    await actingAs(canvasElement);
    await expect(canvas.queryByTestId(`expense-row-${RENT}`)).toBeNull();
    await expect(canvas.queryByTestId("expense-row-501")).toBeNull();

    await openRecord(canvasElement);
    await expect(screen.queryByTestId("expense-type-select-adsMarketplace")).toBeNull();
    await pickType("expense-type-select-electricity");
    await save("450000", KAS_GUDANG);

    await expect(expenseScenario.lastCreate?.teamId).toBe(GUDANG_PUSAT);
    await expect(expenseScenario.lastCreate?.shopId).toBe(0n);
  },
};

/** A cost Root recorded in the picked team names its person with *by Root team* — the server's own is_override. */
export const RootsWriteIsBadged: Story = {
  name: "Root's write is badged",
  render: () => <AtMelatisBiaya />,
  beforeEach: () => {
    expenseByForStory({ "503": 61n }, [503n]);
  },
  play: async ({ canvasElement }) => {
    const badged = await rowOf(canvasElement, 503n);
    await waitFor(() => expect(within(badged).getByTestId("root-team-badge")).toBeVisible(), { timeout: 5000 });
    await expect(within(await rowOf(canvasElement, 501n)).queryByTestId("root-team-badge")).toBeNull();
    await actingAs(canvasElement);
  },
};

/** With no account yet, the dialog's link opens the PICKED team's accounts — the pick kept. */
export const TheAccountsLinkKeepsThePick: Story = {
  name: "The accounts link keeps the pick",
  render: () => <AtMelatisBiaya />,
  beforeEach: () => {
    noAccountForStory(MELATI);
  },
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, 501n);

    await openRecord(canvasElement);
    await pickType("expense-type-select-rent");
    const link = await screen.findByTestId("expense-open-accounts", {}, { timeout: 5000 });
    await expect(link.closest("a") ?? link).toHaveAttribute("href", "/financial-accounts?team=12");
  },
};

/** The System Administrator records in a picked warehouse — sent as that warehouse. */
export const TheAdministrator: Story = {
  name: "The Administrator",
  render: () => <AtGudangsBiaya />,
  beforeEach: asTheAdministrator,
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, SALARY);
    await actingAs(canvasElement, "System Administrator");

    await openRecord(canvasElement);
    await pickType("expense-type-select-electricity");
    await save("120000", KAS_GUDANG);

    await expect(expenseScenario.lastCreate?.teamId).toBe(GUDANG_PUSAT);
  },
};

/** A phone: the strip over the picked team's Biaya, the picker at full width under its words. */
export const Phone: Story = {
  name: "Phone",
  render: () => <AtMelatisBiaya />,
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, 501n);
    await actingAs(canvasElement);

    const bar = canvas.getByTestId("root-money-scope-bar").getBoundingClientRect();
    const picker = canvas.getByTestId("root-money-team-picker").getBoundingClientRect();
    await expect(picker.top).toBeGreaterThan(canvas.getByTestId("root-money-acting-as").getBoundingClientRect().top);
    await expect(Math.round(picker.width)).toBeGreaterThan(Math.round(bar.width) - 40);
  },
};
