import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { expect, screen, waitFor, within } from "storybook/test";

import {
  FinancialAccountChangeType as T,
  type FinancialAccountLog,
  FinancialAccountLogSchema,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { SourceType } from "../../../gen/warehouse/settlement/v1/settlement_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { AccountLogTable } from "../components/AccountLogTable";
import { testsAt } from "../../../../.storybook/testViewport";

// HOW A STATEMENT ROW CAME, WHERE FROM AND WHO (owner, a-statement-row-says-how-it-came-where-from-and-who; mock
// accepts/q8_withdrawal_actor/03) — every row of an account's statement says how it came in BOLD (*Manual* / *Otomatis*,
// en *By hand* / *Automatic*), then for an automatic row where from (*Ekstensi Chrome*, *Impor file*), then who. A
// withdrawal says so by the settlement source it was posted from (`FinancialAccountLog.settlement_source`): typed on
// Entri Toko reads *Manual*, although a withdrawal is a listener's type.
//
//   | story                  | what it pins                                                                       |
//   | ---------------------- | ---------------------------------------------------------------------------------- |
//   | EveryRowKind           | each kind's whole line, the bold word, at 1662 — English                            |
//   | EveryRowKindIndonesian | the same lines in Indonesian — the owner's words                                    |
//   | At1181                 | a narrower desktop: the statement still fits, each line under its description       |
//   | PhoneDetail            | a phone's row opens its detail, which says how it came, where from and who          |
//   | PhoneDetailIndonesian  | the detail in Indonesian                                                            |

const ANI = 61n;
const GITA = 62n;
const NO_ONE = 0n;
const NAMES: Record<string, string> = { [ANI.toString()]: "Ani Rahayu", [GITA.toString()]: "Gita Ramadhani" };
const actorName = (id: bigint) => NAMES[id.toString()] ?? `#${id}`;

const at = (ago: number) => timestampFromDate(new Date(Date.now() - ago * 86_400_000));

let balance = 11_443_500;
const row = (
  id: bigint,
  changeType: T,
  change: number,
  description: string,
  actorId: bigint,
  ago: number,
  more: Partial<Pick<FinancialAccountLog, "settlementSource" | "expenseId" | "isOverride">> = {},
): FinancialAccountLog => {
  const log = create(FinancialAccountLogSchema, {
    id,
    teamId: 12n,
    accountId: 1301n,
    changeType,
    change,
    balanceAfter: balance,
    description,
    actorId,
    occurredAt: at(ago),
    createdAt: at(ago),
    ...more,
  });
  balance -= change;

  return log;
};

// Newest first, each kind once.
const K = {
  adjustment: row(2001n, T.ADJUSTMENT, -6_500, "Reconcile — the app showed Rp 11.450.000 · bank fee", ANI, 1),
  typedOnEntriToko: row(2002n, T.WITHDRAWAL, 750_000, "Withdrawal from Melati Official · cash handed over", ANI, 2, {
    settlementSource: SourceType.MANUAL,
  }),
  synced: row(2003n, T.WITHDRAWAL, 2_000_000, "Withdrawal from Melati Official", ANI, 3, { settlementSource: SourceType.EXTENSION }),
  imported: row(2004n, T.WITHDRAWAL, 3_500_000, "Withdrawal from Melati Store", ANI, 4, { settlementSource: SourceType.IMPORTER }),
  syncedNoOne: row(2005n, T.WITHDRAWAL, 1_200_000, "Withdrawal from Melati TikTok", NO_ONE, 5, {
    settlementSource: SourceType.EXTENSION,
  }),
  // A source this screen has no name for yet — it reads as a row with no source, never a raw value.
  unnamedSource: row(2006n, T.WITHDRAWAL, 400_000, "Withdrawal from Melati Lazada", ANI, 6, { settlementSource: SourceType.ORDER }),
  beforeSources: row(2007n, T.WITHDRAWAL, 4_800_000, "Withdrawal from Melati Store", ANI, 20),
  expense: row(2008n, T.EXPENSE, -1_200_000, "Expense — packing material (Operational)", NO_ONE, 21),
  fromBiaya: row(2009n, T.CAPITAL, -2_000_000, "Prive — Prive November (Expenses #523)", ANI, 22, { expenseId: 523n }),
  teamPayment: row(2010n, T.TEAM_PAYMENT, -1_500_000, "Payment to Gudang Pusat — September fees", NO_ONE, 24),
  override: row(2011n, T.TRANSFER, -3_000_000, "To BCA Gaji — September payroll", GITA, 27, { isOverride: true }),
};
const EVERY_KIND = Object.values(K);

/** What each row's line reads, whole — in English and Indonesian. */
const READS: Record<keyof typeof K, { en: string; id: string; how: "manual" | "automatic" }> = {
  adjustment: { en: "By hand · Ani Rahayu", id: "Manual · Ani Rahayu", how: "manual" },
  typedOnEntriToko: { en: "By hand · Ani Rahayu", id: "Manual · Ani Rahayu", how: "manual" },
  synced: { en: "Automatic · Chrome extension · Ani Rahayu", id: "Otomatis · Ekstensi Chrome · Ani Rahayu", how: "automatic" },
  imported: { en: "Automatic · File import · Ani Rahayu", id: "Otomatis · Impor file · Ani Rahayu", how: "automatic" },
  syncedNoOne: { en: "Automatic · Chrome extension", id: "Otomatis · Ekstensi Chrome", how: "automatic" },
  unnamedSource: { en: "Automatic — from where it happened", id: "Otomatis — dari tempat kejadiannya", how: "automatic" },
  beforeSources: { en: "Automatic — from where it happened", id: "Otomatis — dari tempat kejadiannya", how: "automatic" },
  expense: { en: "Automatic — from where it happened", id: "Otomatis — dari tempat kejadiannya", how: "automatic" },
  fromBiaya: { en: "By hand · from Expenses #523 · Ani Rahayu", id: "Manual · dari Biaya #523 · Ani Rahayu", how: "manual" },
  teamPayment: { en: "Automatic — from where it happened", id: "Otomatis — dari tempat kejadiannya", how: "automatic" },
  override: { en: "By hand · Gita Ramadhani", id: "Manual · Gita Ramadhani", how: "manual" },
};

const DESKTOPS = {
  desktop1662: { name: "Desktop 1662", styles: { width: "1662px", height: "900px" }, type: "desktop" },
  desktop1181: { name: "Desktop 1181", styles: { width: "1181px", height: "900px" }, type: "desktop" },
};

const meta = {
  title: "Pages/Every Team/Accounts/Detail/How it came",
  component: AccountLogTable,
  parameters: { viewport: { options: { ...DESKTOPS, ...PHONE_VIEWPORTS } } },
  globals: testsAt("desktop1662"),
  args: { logs: EVERY_KIND, actorName, describe: (text: string) => text },
} satisfies Meta<typeof AccountLogTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The line's text with the "by Root team" badge's words left out — the badge is asserted on its own. */
function lineOf(way: HTMLElement): string {
  const copy = way.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-testid="root-team-badge"]').forEach((badge) => badge.remove());

  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

async function everyLineReads(canvasElement: HTMLElement, lang: "en" | "id") {
  const canvas = within(canvasElement);

  for (const [kind, log] of Object.entries(K) as [keyof typeof K, FinancialAccountLog][]) {
    const way = canvas.getByTestId(`account-log-way-${log.id}`);
    await expect(lineOf(way), kind).toBe(READS[kind][lang]);

    // HOW IT CAME IS BOLD, and only that word.
    const how = canvas.getByTestId(`account-log-how-${log.id}`);
    await expect(how).toHaveAttribute("data-how", READS[kind].how);
    await expect(Number(getComputedStyle(how).fontWeight), kind).toBeGreaterThanOrEqual(700);
    await expect(Number(getComputedStyle(way).fontWeight), kind).toBeLessThan(700);
  }

  // Where from is its own part of the line, by the source's name.
  await expect(canvas.getByTestId(`account-log-source-${K.synced.id}`)).toHaveTextContent(lang === "en" ? "Chrome extension" : "Ekstensi Chrome");
  await expect(canvas.getByTestId(`account-log-source-${K.imported.id}`)).toHaveTextContent(lang === "en" ? "File import" : "Impor file");
  await expect(canvas.queryByTestId(`account-log-source-${K.typedOnEntriToko.id}`)).toBeNull();
  await expect(canvas.queryByTestId(`account-log-source-${K.beforeSources.id}`)).toBeNull();

  // The Biaya row keeps its own id and words — the bold word before them.
  await expect(canvas.getByTestId(`account-log-via-expenses-${K.fromBiaya.id}`)).toHaveTextContent(READS.fromBiaya[lang]);

  // The override badge sits beside the person Root moved it as — on that row only.
  await expect(within(canvas.getByTestId(`account-log-way-${K.override.id}`)).getByTestId("root-team-badge")).toBeInTheDocument();
  await expect(canvas.getAllByTestId("root-team-badge")).toHaveLength(1);
}

/** Every kind of row, each line read whole: how it came (bold), where from, who. */
export const EveryRowKind: Story = {
  name: "Every row kind",
  play: async ({ canvasElement }) => {
    await everyLineReads(canvasElement, "en");
  },
};

/** The same lines in Indonesian — *Manual*, *Otomatis · Ekstensi Chrome*, *Otomatis · Impor file*. */
export const EveryRowKindIndonesian: Story = {
  name: "Every row kind · Indonesian",
  globals: { locale: "id", ...testsAt("desktop1662") },
  play: async ({ canvasElement }) => {
    await everyLineReads(canvasElement, "id");
  },
};

/** A narrower desktop: the statement still fits, and each line stays under its description, on one line. */
export const At1181: Story = {
  name: "Desktop 1181",
  globals: { viewport: { value: "desktop1181" } },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBe(1181);
    await everyLineReads(canvasElement, "en");

    const table = within(canvasElement).getByTestId("account-log-table");
    await expect(table.scrollWidth).toBeLessThanOrEqual(table.parentElement!.clientWidth);

    const way = within(canvasElement).getByTestId(`account-log-way-${K.synced.id}`);
    const how = within(canvasElement).getByTestId(`account-log-how-${K.synced.id}`);
    await expect(way.getBoundingClientRect().height).toBeLessThan(how.getBoundingClientRect().height * 1.6);
  },
};

async function detailOf(canvasElement: HTMLElement, log: FinancialAccountLog) {
  await userEvent.click(within(canvasElement).getByTestId(`account-log-row-${log.id}`));
  const detail = await screen.findByTestId("account-log-detail");
  await waitFor(() => expect(detail).toBeVisible());

  return detail;
}

async function closeDetail() {
  // Esc once the detail hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the detail
  // stayed open — red under the batched late-frame probe (#409).
  await escapeFrom(screen.getByTestId("account-log-detail"));
  await waitFor(() => expect(screen.queryByTestId("account-log-detail")).toBeNull());
}

async function phoneDetailsRead(canvasElement: HTMLElement, lang: "en" | "id") {
  // The phone's row is the date, the type and the money — how it came is in its detail.
  await expect(within(canvasElement).queryByTestId(`account-log-way-${K.synced.id}`)).toBeNull();

  for (const kind of ["synced", "typedOnEntriToko", "imported", "syncedNoOne", "beforeSources", "fromBiaya"] as const) {
    const detail = await detailOf(canvasElement, K[kind]);
    const way = within(detail).getByTestId("account-log-detail-way");
    await expect(lineOf(way), kind).toBe(READS[kind][lang]);

    const how = within(detail).getByTestId("account-log-detail-how");
    await expect(how).toHaveAttribute("data-how", READS[kind].how);
    await expect(Number(getComputedStyle(how).fontWeight), kind).toBeGreaterThanOrEqual(700);
    await closeDetail();
  }

  const synced = await detailOf(canvasElement, K.synced);
  await expect(within(synced).getByTestId("account-log-detail-source")).toHaveTextContent(lang === "en" ? "Chrome extension" : "Ekstensi Chrome");
  await closeDetail();
}

/** A phone: each row opens its detail, which says how it came, where from and who. */
export const PhoneDetail: Story = {
  name: "Phone · the row's detail",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await phoneDetailsRead(canvasElement, "en");
  },
};

/** The phone's detail in Indonesian. */
export const PhoneDetailIndonesian: Story = {
  name: "Phone · the row's detail · Indonesian",
  globals: { locale: "id", viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await phoneDetailsRead(canvasElement, "id");
  },
};
