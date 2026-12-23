import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { withTheAppsFocusRule } from "../../../.storybook/appFocusRule";
import { account } from "../../../.storybook/financialAccountFixtures";
import { financialAccountClient } from "../../api/clients";
import { userEvent } from "../../lib/userEventStory";
import { FinancialAccountSelect, description, type FinancialAccountSelectProps } from "./FinancialAccountSelect";

// docs/business/financial_account — accepted at design_accept (the-prototype-and-its-contract-are-accepted). The picker a restock's and an
// expense's *Paid from* will use, and the Transfer and Which Account Is This? dialogs use now.
//
// Fixtures: Toko Melati (12) has BCA Operasional, BCA Gaji, ShopeePay Melati and Kas Melati active, an unknown account
// for Melati TikTok, and an archived BNI Lama. Kenanga (13) has ONE account, Jago Kenanga. Gudang Cabang (14) has none
// at all. Any active account pays (any-active-account-pays) — the fixtures' old operational marks are asked by nothing.

const BCA_OPS = account("BCA Operasional");
const BCA_GAJI = account("BCA Gaji");
const SHOPEEPAY = account("ShopeePay Melati");
const UNKNOWN = account("Unknown — shop #25");
const BNI = account("BNI Lama");
const JAGO = account("Jago Kenanga");

// Controlled for real — a value pinned to a constant would snap back after every pick.
function Controlled(props: Omit<FinancialAccountSelectProps, "value" | "onChange">) {
  const [value, setValue] = useState(0n);

  return (
    <div>
      <FinancialAccountSelect {...props} value={value} onChange={setValue} />
      <p data-testid="picked">{value.toString()}</p>
    </div>
  );
}

const meta = {
  title: "Components/Pickers/FinancialAccountSelect",
  component: Controlled,
  parameters: { docs: { description: { component: description } } },
  args: { teamId: 12n },
} satisfies Meta<typeof Controlled>;

export default meta;
type Story = StoryObj<typeof meta>;

async function open(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const trigger = await canvas.findByTestId("financial-account-select");
  await waitFor(() => expect(trigger).not.toBeDisabled());
  await userEvent.click(trigger);

  return canvas;
}

const option = (canvas: ReturnType<typeof within>, id: bigint) =>
  canvas.queryByTestId(`financial-account-select-option-${id}`);

export const Default: Story = {};

// Active, real accounts only: an archived account is out of every picker, and an unknown one is nobody's
// Paid from and no transfer's destination (a-shop-with-no-account-gets-an-unknown-one).
export const OffersActiveRealAccountsOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);

    await waitFor(() => expect(option(canvas, BCA_OPS.id)).toBeVisible());
    await expect(option(canvas, BCA_GAJI.id)).toBeVisible();
    await expect(option(canvas, SHOPEEPAY.id)).toBeVisible();
    await expect(option(canvas, UNKNOWN.id)).toBeNull();
    await expect(option(canvas, BNI.id)).toBeNull();
  },
};

// A LIST'S FILTER (`includeArchived` — Biaya's Dibayar dari): the archived account too, after the active ones and
// marked; an unknown account still never.
export const IncludeArchivedForAFilter: Story = {
  args: { includeArchived: true, clearable: true },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);

    await waitFor(() => expect(option(canvas, BNI.id)).toBeVisible());
    await expect(canvas.getByTestId(`financial-account-select-archived-${BNI.id}`)).toBeVisible();
    await expect(canvas.queryByTestId(`financial-account-select-archived-${BCA_OPS.id}`)).toBeNull();
    await expect(option(canvas, UNKNOWN.id)).toBeNull();

    // After the active ones — the server's order.
    const ids = canvas
      .getAllByRole("option")
      .map((o) => o.getAttribute("data-testid") ?? "")
      .filter((id) => id.startsWith("financial-account-select-option-"));
    await expect(ids.indexOf(`financial-account-select-option-${BNI.id}`)).toBe(ids.length - 1);

    await userEvent.click(option(canvas, BNI.id)!);
    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent(BNI.id.toString()));
  },
};

// A person picking the account that paid is recording a fact — no balance beside any option.
export const ShowsNoBalance: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);

    const first = await waitFor(() => {
      const el = option(canvas, BCA_OPS.id);
      expect(el).toBeVisible();
      return el!;
    });
    await expect(first).toHaveTextContent("•••7890");
    await expect(first).not.toHaveTextContent("Rp");
  },
};

let reads = 0;
let asked: unknown[] = [];
function countReads() {
  reads = 0;
  asked = [];
  const real = financialAccountClient.financialAccountList.bind(financialAccountClient);
  const spy = spyOn(financialAccountClient, "financialAccountList").mockImplementation(async (req, options) => {
    reads += 1;
    asked.push(req.filter);
    return real(req, options);
  });

  return () => spy.mockRestore();
}

// any-active-account-pays: every active account is offered — BCA Gaji and Kas Melati, which nobody marked, beside the
// ones the fixtures once marked — and the picker no longer asks the list for marked accounts only.
export const OffersEveryActiveAccount: Story = {
  name: "Every active account",
  beforeEach: countReads,
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);

    await waitFor(() => expect(option(canvas, BCA_GAJI.id)).toBeVisible());
    await expect(option(canvas, BCA_OPS.id)).toBeVisible();
    await expect(option(canvas, SHOPEEPAY.id)).toBeVisible();
    await expect(option(canvas, account("Kas Melati").id)).toBeVisible();
    await expect(reads).toBe(1);
    // The request the stub received: no mark at all — the team's accounts, the archived ones too (one read shared
    // with a list's filter, #460), which a form's picker leaves out on the screen (OffersActiveRealAccountsOnly).
    await expect(asked[0]).toEqual({ includeArchived: true });
  },
};

// The restock form's pre-fill: ONE account is the answer, so it is picked for you.
export const PrePicksTheOnlyOption: Story = {
  args: { teamId: 13n, autoPickSingle: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("picked")).toHaveTextContent(JAGO.id.toString()));
    // A combobox: the pick is the text in its field.
    await expect(canvas.getByTestId("financial-account-select")).toHaveValue(JAGO.name);
  },
};

// No account at all: the field says it is empty, in the picker's own words — nobody is asked to mark anything.
export const NoAccountSaysSo: Story = {
  args: { teamId: 14n },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByTestId("financial-account-select");

    // The field's own placeholder says it.
    await waitFor(() => expect(trigger).toHaveAttribute("placeholder", "No account to choose"));
    await expect(trigger).toHaveValue("");
  },
};

// A CALLER'S OWN WORDS for nothing to pick — the restock form's short line, its account box saying under it who can fix
// it (the-account-box-points-to-the-accounts-page).
export const EmptyTextIsTheCallers: Story = {
  args: { teamId: 14n, emptyText: "No account yet" },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByTestId("financial-account-select");

    await waitFor(() => expect(trigger).toHaveAttribute("placeholder", "No account yet"));
  },
};

/** Back on the tab: the browser fires `visibilitychange` at the document — TanStack's window-focus event. */
const comeBack = () => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));

// `rereadOnReturn` (a-helper-link-opens-a-new-tab) — with NOTHING to pick, the accounts are read again when the person
// comes back to the tab…
export const RereadsOnReturnWhileEmpty: Story = {
  args: { teamId: 14n, rereadOnReturn: true },
  decorators: [withTheAppsFocusRule],
  beforeEach: countReads,
  play: async () => {
    await waitFor(() => expect(reads).toBe(1));
    comeBack();
    await waitFor(() => expect(reads).toBe(2));
  },
};

// …and with something to pick, never: no request per alt-tab (HARD RULE 10).
export const NoRereadOnReturnWithAccounts: Story = {
  args: { teamId: 12n, rereadOnReturn: true },
  decorators: [withTheAppsFocusRule],
  beforeEach: countReads,
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await waitFor(() => expect(reads).toBe(1));
    comeBack();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(reads).toBe(1);
  },
};

// A transfer's To leaves out its From.
export const ExcludesTheFromAccount: Story = {
  args: { excludeIds: [BCA_OPS.id] },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);

    await waitFor(() => expect(option(canvas, BCA_GAJI.id)).toBeVisible());
    await expect(option(canvas, BCA_OPS.id)).toBeNull();
  },
};
