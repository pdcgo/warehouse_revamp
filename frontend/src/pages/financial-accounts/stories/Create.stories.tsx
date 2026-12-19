import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor } from "storybook/test";

import { account } from "../../../../.storybook/financialAccountFixtures";
import { SPLIT_DAYS, dayOnTheTrigger, moveTheClock } from "../../../../.storybook/heldClock";
import { financialAccountClient } from "../../../api/clients";
import { escapeList, layerHears, pickOption } from "../../../components/chrome/layerStory";
import { FinancialAccountProvider, FinancialAccountType } from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { ACCOUNTS_META, loaded, rp } from "./kit";

// ACCOUNTS — the New Account form — the opening balance, the type deciding the provider, a number refused. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Every Team/Accounts/List/Create",
  ...ACCOUNTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// an-account-opens-with-a-log-row: a new account appears with its opening balance — posted as its first row.
export const ANewAccountOpensWithItsBalance: Story = {
  name: "Opening balance",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-account"));
    const name = await screen.findByTestId("account-name");
    await waitFor(() => expect(name).toBeVisible());
    await userEvent.type(name, "Kas Toko", { delay: null });
    await userEvent.click(screen.getByTestId(`account-type-${FinancialAccountType.CASH}`));
    // A cash box's provider is Kas by itself (the-type-decides-the-provider) — no provider field at all.
    await waitFor(() => expect(screen.queryByTestId("account-provider")).toBeNull());
    // A cash box has no number to ask for.
    await expect(screen.queryByTestId("account-number")).toBeNull();
    const opening = screen.getByTestId("account-opening");
    await userEvent.clear(opening);
    await userEvent.type(opening, "250000", { delay: null });
    await userEvent.click(screen.getByTestId("account-form-save"));

    const row = await canvas.findByText("Kas Toko");
    await waitFor(() => expect(row).toBeVisible());
    await waitFor(() => expect(canvas.getByTestId("account-total-team-value")).toHaveTextContent(rp(16_693_500)));
  },
};

// JAKARTA'S DAY, WHATEVER THE VIEWER'S CLOCK SAYS (a-table-date-is-short-and-every-time-is-wib, #167): the opening
// balance's day opens on — and is sent as — Jakarta's today. Walked at two instants where a viewer's day is another one
// (.storybook/heldClock.ts): at 00:30 WIB a UTC laptop is still on yesterday; at 23:30 WIB a Makassar one is on tomorrow,
// which the server refuses as the future. In WIB the two never part — run it under STORIES_TZ=UTC and Asia/Makassar.
export const AnAccountOpensOnJakartasDay: Story = {
  name: "Opening on Jakarta's day",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sent = spyOn(financialAccountClient, "financialAccountCreate");

    try {
      for (const [i, split] of SPLIT_DAYS.entries()) {
        const restore = moveTheClock(split.at);
        try {
          await userEvent.click(canvas.getByTestId("open-create-account"));
          const name = await screen.findByTestId("account-name");
          await waitFor(() => expect(name).toBeVisible());
          await expect(screen.getByTestId("account-opening-on")).toHaveTextContent(dayOnTheTrigger(split.jakartaDay));
          await userEvent.type(name, `Kas Toko ${i + 1}`, { delay: 20 });
          await userEvent.click(screen.getByTestId(`account-type-${FinancialAccountType.CASH}`));
          await userEvent.click(screen.getByTestId("account-form-save"));

          await waitFor(() => expect(sent).toHaveBeenCalledTimes(i + 1));
          await expect(sent.mock.calls[i]![0].openingOn).toBe(split.jakartaDay);
          await waitFor(() => expect(screen.queryByTestId("account-form")).toBeNull());
        } finally {
          restore();
        }
      }
    } finally {
      sent.mockRestore();
    }
  },
};

/**
 * THE TYPE DECIDES THE PROVIDER (owner, `the-type-decides-the-provider`) — a bank account picks among BCA, BNI and
 * Jago; a digital wallet among ShopeePay; a cash box is Kas by itself; type Lainnya is Lainnya by itself, its number
 * optional, and the server takes it as that pair. EACH PICKED LIST ENDS WITH AN OTHER PROVIDER (owner,
 * `bank-and-wallet-offer-other`): *Bank lain* last among the banks, *Dompet lain* last among the wallets.
 */
export const TheTypeDecidesTheProvider: Story = {
  name: "Type decides provider",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-account"));
    const provider = await screen.findByTestId("account-provider");
    // A click inside the dialog lands once its layer has armed (layerHears).
    await layerHears(provider);
    await userEvent.click(provider);
    await waitFor(() => expect(screen.getByTestId("account-provider-option-2")).toBeVisible());
    // A bank account: the banks only, Other bank last.
    await expect(screen.queryByTestId("account-provider-option-5")).toBeNull();
    await expect(screen.queryByTestId("account-provider-option-6")).toBeNull();
    await expect(screen.queryByTestId(`account-provider-option-${FinancialAccountProvider.OTHER_WALLET}`)).toBeNull();
    const banks = screen.getAllByTestId(/^account-provider-option-/).map((o) => o.textContent?.trim());
    await expect(banks).toEqual(["BCA", "BNI", "Jago", "Other bank"]);
    // The list hears the Esc once its own layer has armed; an Esc before that is the dialog's, which closes with the
    // type pills in it (escapeList, #408).
    await escapeList(provider, screen.getByTestId("account-provider-option-2"));

    // A digital wallet keeps its picker, ShopeePay already picked — Other wallet after it.
    await userEvent.click(await screen.findByTestId(`account-type-${FinancialAccountType.WALLET}`));
    await waitFor(() => expect(screen.getByTestId("account-provider")).toHaveTextContent("ShopeePay"));
    await userEvent.click(screen.getByTestId("account-provider"));
    await waitFor(() =>
      expect(screen.getByTestId(`account-provider-option-${FinancialAccountProvider.OTHER_WALLET}`)).toBeVisible(),
    );
    await expect(screen.queryByTestId(`account-provider-option-${FinancialAccountProvider.OTHER_BANK}`)).toBeNull();
    const wallets = screen.getAllByTestId(/^account-provider-option-/).map((o) => o.textContent?.trim());
    await expect(wallets).toEqual(["ShopeePay", "Other wallet"]);
    const otherWallet = screen.getByTestId(`account-provider-option-${FinancialAccountProvider.OTHER_WALLET}`);
    await escapeList(screen.getByTestId("account-provider"), otherWallet);

    // Kas and Lainnya set their own provider — no field (kas-and-lainnya-ask-no-provider).
    await userEvent.click(await screen.findByTestId(`account-type-${FinancialAccountType.CASH}`));
    await waitFor(() => expect(screen.queryByTestId("account-provider")).toBeNull());
    await expect(screen.queryByTestId("account-number")).toBeNull();

    await userEvent.click(await screen.findByTestId(`account-type-${FinancialAccountType.UNKNOWN}`));
    await expect(screen.queryByTestId("account-provider")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("account-number")).toBeVisible());
    // No warning: the server opens a Lainnya account now.
    await expect(screen.queryByLabelText(/Not implemented/)).toBeNull();
  },
};

/**
 * A LAINNYA ACCOUNT (owner, `the-type-decides-the-provider`) — Mandiri Usaha, type Lainnya, provider Lainnya: shown
 * by its own name with its holder under it, no warning (it holds no shop's withdrawals), counted under Other. A new one
 * saves without a number, as on the server.
 */
export const AnotherBankReadsOtherInTheDemo: Story = {
  name: "Lainnya account",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const mandiri = account("Mandiri Usaha");
    const row = canvas.getByTestId(`account-row-${mandiri.id}`);

    await expect(row).toHaveTextContent("Mandiri Usaha");
    await expect(row).toHaveTextContent("PT Melati Sejahtera");
    await expect(row).toHaveTextContent("Other");
    await expect(canvas.queryByTestId(`account-not-set-${mandiri.id}`)).toBeNull();

    await userEvent.click(canvas.getByTestId("open-create-account"));
    const name = await screen.findByTestId("account-name");
    await waitFor(() => expect(name).toBeVisible());
    await userEvent.type(name, "BRI Usaha", { delay: 20 });
    await userEvent.click(screen.getByTestId(`account-type-${FinancialAccountType.UNKNOWN}`));
    await userEvent.click(screen.getByTestId("account-form-save"));

    await waitFor(() => expect(canvas.getByText("BRI Usaha")).toBeVisible());
  },
};

// a-real-account-is-recorded-once: a number recorded in ANOTHER team is refused, and the dialog says so.
export const ARecordedNumberIsRefused: Story = {
  name: "Number refused",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-account"));
    const name = await screen.findByTestId("account-name");
    await waitFor(() => expect(name).toBeVisible());
    await layerHears(name);
    await userEvent.type(name, "Jago Baru", { delay: 20 });
    const provider = screen.getByTestId("account-provider");
    await userEvent.click(provider);
    const jago = await screen.findByTestId("account-provider-option-4");
    await waitFor(() => expect(jago).toBeVisible());
    // The list takes the click once its layer has armed, and hands the focus back to its trigger a frame after the
    // pick: the number is typed only then, or its keys go to the trigger (pickOption, #408).
    await pickOption(provider, jago);
    // Jago Kenanga's number — Toko Kenanga's account, not this team's.
    await userEvent.type(screen.getByTestId("account-number"), "1029384756", { delay: 20 });
    await userEvent.click(screen.getByTestId("account-form-save"));

    await expect(await screen.findByTestId("account-form-error")).toHaveTextContent("already recorded");
  },
};

/**
 * A BANK OUTSIDE THE LIST (owner, `bank-and-wallet-offer-other`) — Mandiri is a bank account at *Bank lain*, its name
 * saying which bank: the name's example says so once it is picked, the number is asked as for any bank, and the new
 * account reads *Other bank* on its row — an ordinary account, no *Set Account* warning.
 */
export const ABankOutsideTheListIsAnOtherBank: Story = {
  name: "Other bank",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sent = spyOn(financialAccountClient, "financialAccountCreate");

    try {
      await userEvent.click(canvas.getByTestId("open-create-account"));
      const name = await screen.findByTestId("account-name");
      await waitFor(() => expect(name).toBeVisible());
      await expect(name).toHaveAttribute("placeholder", "e.g. BCA Operasional");

      const provider = screen.getByTestId("account-provider");
      await layerHears(provider);
      await userEvent.click(provider);
      const other = await screen.findByTestId(`account-provider-option-${FinancialAccountProvider.OTHER_BANK}`);
      await waitFor(() => expect(other).toBeVisible());
      // The name and number are typed once the picked list has handed the focus back (pickOption, #408).
      await pickOption(provider, other);
      await waitFor(() => expect(screen.getByTestId("account-provider")).toHaveTextContent("Other bank"));
      await expect(name).toHaveAttribute("placeholder", "e.g. Mandiri Operasional");

      await userEvent.type(name, "Mandiri Operasional", { delay: 20 });
      // A bank outside the list still needs its number.
      await expect(screen.getByTestId("account-form-save")).toBeDisabled();
      await userEvent.type(screen.getByTestId("account-number"), "1370000099", { delay: 20 });
      await userEvent.click(screen.getByTestId("account-form-save"));

      await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      await expect(sent.mock.calls[0]![0].type).toBe(FinancialAccountType.BANK_ACCOUNT);
      await expect(sent.mock.calls[0]![0].provider).toBe(FinancialAccountProvider.OTHER_BANK);

      const row = await canvas.findByText("Mandiri Operasional");
      await waitFor(() => expect(row).toBeVisible());
      const created = row.closest("[data-testid^='account-row-']") as HTMLElement;
      await expect(created).toHaveTextContent("Other bank");
      const id = created.dataset.testid!.replace("account-row-", "");
      await expect(canvas.queryByTestId(`account-not-set-${id}`)).toBeNull();
    } finally {
      sent.mockRestore();
    }
  },
};

/**
 * A WALLET OUTSIDE THE LIST (owner, `bank-and-wallet-offer-other`) — a new wallet still opens on ShopeePay; picking
 * *Dompet lain* makes the name's example say which wallet.
 */
export const AWalletOutsideTheListIsAnOtherWallet: Story = {
  name: "Other wallet",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sent = spyOn(financialAccountClient, "financialAccountCreate");

    try {
      await userEvent.click(canvas.getByTestId("open-create-account"));
      const name = await screen.findByTestId("account-name");
      await waitFor(() => expect(name).toBeVisible());
      await layerHears(name);
      await userEvent.click(screen.getByTestId(`account-type-${FinancialAccountType.WALLET}`));
      await waitFor(() => expect(screen.getByTestId("account-provider")).toHaveTextContent("ShopeePay"));

      const provider = screen.getByTestId("account-provider");
      await userEvent.click(provider);
      const other = await screen.findByTestId(`account-provider-option-${FinancialAccountProvider.OTHER_WALLET}`);
      await waitFor(() => expect(other).toBeVisible());
      // The name and number are typed once the picked list has handed the focus back (pickOption, #408).
      await pickOption(provider, other);
      await waitFor(() => expect(screen.getByTestId("account-provider")).toHaveTextContent("Other wallet"));
      await expect(name).toHaveAttribute("placeholder", "e.g. GoPay Operasional");

      await userEvent.type(name, "GoPay Operasional", { delay: 20 });
      await userEvent.type(screen.getByTestId("account-number"), "081300000099", { delay: 20 });
      await userEvent.click(screen.getByTestId("account-form-save"));

      await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      await expect(sent.mock.calls[0]![0].type).toBe(FinancialAccountType.WALLET);
      await expect(sent.mock.calls[0]![0].provider).toBe(FinancialAccountProvider.OTHER_WALLET);
      await waitFor(() => expect(canvas.getByText("GoPay Operasional")).toBeVisible());
    } finally {
      sent.mockRestore();
    }
  },
};
