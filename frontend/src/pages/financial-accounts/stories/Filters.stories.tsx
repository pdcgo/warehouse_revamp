import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { closeShopForStory } from "../../../../.storybook/shopStub";
import { FinancialAccountType } from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FinancialAccountsPage } from "../index";
import { ACCOUNTS_META, BCA_GAJI, BCA_OPS, SHOPEEPAY, UNKNOWN, loaded, rowIds } from "./kit";

// ACCOUNTS — the type tabs, the search and the shop — the URL, and a phone's sheet. No options panel: it held Operational
// only, and any active account pays (any-active-account-pays). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Every Team/Accounts/List/Filters",
  ...ACCOUNTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Mobile: the shop and the sort open from the Filter button, full width — the sort a select there, because a phone has
// no column headings to press. No Operational only.
export const MobileFiltersAreASheet: Story = {
  name: "Phone · filter sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("account-filters-open"));
    const sheet = await screen.findByTestId("account-filters-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).getByTestId("account-shop-filter")).toBeVisible();
    await expect(within(sheet).queryByTestId("account-operational-only")).toBeNull();
    await expect(within(sheet).getByTestId("account-sort-select")).toBeVisible();

    await userEvent.click(within(sheet).getByTestId("account-filters-done"));
    await waitFor(() => expect(screen.queryByTestId("account-filters-sheet")).toBeNull());
  },
};

/**
 * THE TYPE IS A TAB ROW, AND ITS CARD LEADS (owner, `the-accounts-type-is-a-tab-row`,
 * `the-total-leads-until-a-type-is-picked`) — Total saldo leads until a type is picked; then that type's card
 * does, and the table holds only that type.
 */
export const TheTypeTabNarrowsAndLeads: Story = {
  name: "Type tab",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("account-total-team")).toHaveAttribute("data-emphasis");
    await expect(canvas.getByTestId("account-total-team")).toHaveTextContent("Total balance");
    // The whole first, then what it is made of (the-total-saldo-comes-first).
    await expect(canvas.getByTestId("account-totals").firstElementChild).toHaveAttribute("data-testid", "account-total-team");

    const tab = canvas.getByTestId(`account-type-tab-${FinancialAccountType.UNKNOWN}`);
    await userEvent.click(tab);
    // The picked tab in the main tone — rose-700 text (a-selected-tab-is-in-the-main-tone).
    await waitFor(() => expect(getComputedStyle(tab).color).toBe("rgb(190, 18, 60)"));

    await waitFor(() => expect(canvas.queryByTestId(`account-row-${BCA_OPS.id}`)).toBeNull());
    await expect(canvas.getByTestId(`account-row-${UNKNOWN.id}`)).toBeVisible();
    await expect(canvas.getByTestId(`account-total-${FinancialAccountType.UNKNOWN}`)).toHaveAttribute("data-emphasis");
    await expect(canvas.getByTestId("account-total-team")).not.toHaveAttribute("data-emphasis");

    await userEvent.click(canvas.getByTestId("account-type-tab-all"));
    await waitFor(() => expect(canvas.getByTestId("account-total-team")).toHaveAttribute("data-emphasis"));
  },
};

/**
 * EVERY FILTER THE CONTRACT HAS (owner, `the-accounts-list-has-every-filter-the-contract-has`) — the search, the type
 * and the shop (archived is a view of its own); Clear resets them. The Filter panel is gone with *Operational only*, its
 * one checkbox (any-active-account-pays), so nothing narrows the list to marked accounts.
 */
export const EveryFilterTheContractHas: Story = {
  name: "Every filter",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("account-search")).toBeVisible();
    await expect(canvas.getByTestId("account-type-tabs")).toBeVisible();
    await expect(canvas.getByTestId("account-shop-filter")).toBeVisible();
    await expect(canvas.queryByTestId("account-options-trigger")).toBeNull();
    await expect(canvas.queryByText("Operational only")).toBeNull();
    // Every active account is listed, the never-marked BCA Gaji beside BCA Operasional.
    await expect(rowIds(canvas)).toEqual(expect.arrayContaining([BCA_GAJI.id.toString(), BCA_OPS.id.toString()]));

    // A typed search narrows; Clear brings every row back (a debounced search takes the whole term — paste).
    await userEvent.click(canvas.getByTestId("account-search"));
    await userEvent.paste("ShopeePay");
    await waitFor(() => expect(canvas.queryByTestId(`account-row-${BCA_GAJI.id}`)).toBeNull());
    await expect(canvas.getByTestId(`account-row-${SHOPEEPAY.id}`)).toBeVisible();

    await userEvent.click(canvas.getByTestId("account-filters-clear"));
    await waitFor(() => expect(canvas.getByTestId(`account-row-${BCA_GAJI.id}`)).toBeVisible());
  },
};

// A CLOSED SHOP STAYS A FILTER (report-filters-offer-closed-shops): Melati Store (22), closed, is offered after the open
// shops, badged Closed — picked, the list answers the account it withdraws into (BCA Operasional): the link a closed
// shop made stays (a-closed-shop-takes-no-new-account-link), and the field keeps the badge.
export const TheShopFilterOffersAClosedShopLastBadged: Story = {
  name: "Closed shop, last",
  beforeEach: () => {
    closeShopForStory(22n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const field = canvas.getByTestId("account-shop-filter");

    await userEvent.click(within(field).getByTestId("shop-select"));
    const option = await within(field).findByTestId("shop-select-option-22");
    await waitFor(() => expect(option).toBeVisible());
    await expect(within(option).getByTestId("shop-select-closed-22")).toHaveTextContent("Closed");
    const listed = within(option.closest('[role="listbox"]') as HTMLElement)
      .getAllByRole("option")
      .map((o) => o.getAttribute("data-testid"));
    await expect(listed.length).toBeGreaterThan(1);
    await expect(listed[listed.length - 1]).toBe("shop-select-option-22");

    await userEvent.click(option);
    await waitFor(() => expect(canvas.queryByTestId(`account-row-${BCA_GAJI.id}`)).toBeNull());
    await expect(canvas.getByTestId(`account-row-${BCA_OPS.id}`)).toBeVisible();
    await expect(within(field).getByTestId("shop-select")).toHaveValue("Melati Store");
    await expect(within(field).getByTestId("shop-select-value-closed")).toBeVisible();
  },
};

// THE FILTERS, THE TYPE TAB AND THE SORT LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the search
// and the type tab are read from it; a sort is written back beside them; and the archive's own `view` key is set
// without wiping them — it drops only the type, as the archive starts at every type.
const AtFilteredUrl = routedPage(
  [{ path: "/financial-accounts", element: <><FinancialAccountsPage /><LocationProbe /></> }],
  `/financial-accounts?q=bca&type=${FinancialAccountType.BANK_ACCOUNT}`,
);

export const FiltersLiveInTheUrl: Story = {
  name: "In the URL",
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const location = canvas.getByTestId("location-search");

    await expect(canvas.getByTestId("account-search")).toHaveValue("bca");
    await expect(canvas.getByTestId(`account-type-tab-${FinancialAccountType.BANK_ACCOUNT}`)).toHaveAttribute("aria-selected", "true");
    await expect(canvas.queryByTestId(`account-row-${SHOPEEPAY.id}`)).toBeNull();

    await userEvent.click(canvas.getByTestId("account-sort-name"));
    await waitFor(() => expect(location).toHaveTextContent(/sort=name(%3A|:)asc/));

    await userEvent.click(canvas.getByTestId("open-archived-accounts"));
    await waitFor(() => expect(location).toHaveTextContent("view=archived"));
    await expect(location).toHaveTextContent("q=bca");
    await expect(location).toHaveTextContent(/sort=name(%3A|:)asc/);
    await expect(location).not.toHaveTextContent("type=");
  },
};
