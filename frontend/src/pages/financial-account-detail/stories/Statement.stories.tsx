import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { ACCOUNT_DETAIL_META, firstRow, loaded, rp } from "./kit";

// ACCOUNT DETAIL — the statement's rows — the balance explained, a row lighting up, which way in, a phone's row. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Every Team/Accounts/Detail/Statement",
  ...ACCOUNT_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// MOBILE STATEMENT (owner, `a-phone-statement-row-opens-its-detail`, `the-type-sits-under-the-date-on-a-phone`) — the
// headings stay, Tanggal · Saldo; the type right under the date, the change right under the balance; no description
// on the row — a tap opens it, with who and when it was typed.
export const MobileStatementRowOpensItsDetail: Story = {
  name: "Phone · row opens detail",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1301"]!);

    const log = canvas.getByTestId("account-log-table");
    await expect(within(log).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Date", "Balance"]);

    const row = canvas.getByTestId("account-log-row-1428");
    await expect(row).not.toHaveTextContent("Reconcile");
    const [left, right] = within(row).getAllByRole("cell");

    // The type sits right under the date, on the same left edge. The stub dates its rows from TODAY, so the date is read
    // as a date — a year in it — never as a month that stops being true when the calendar turns.
    const [date, type] = Array.from(left!.firstElementChild!.children);
    await expect(date).toHaveTextContent(/\b20\d\d\b/);
    await expect(type).toHaveTextContent("Adjustment");
    const d = date!.getBoundingClientRect();
    const ty = type!.getBoundingClientRect();
    await expect(ty.top).toBeGreaterThanOrEqual(d.bottom - 1);
    await expect(Math.abs(ty.left - d.left)).toBeLessThan(2);

    // The change sits right under the balance, on the same right edge.
    const [balance, change] = Array.from(right!.firstElementChild!.children);
    await expect(balance).toHaveTextContent(rp(11_443_500));
    await expect(change).toHaveTextContent(`−${rp(6_500)}`);
    const b = balance!.getBoundingClientRect();
    const c = change!.getBoundingClientRect();
    await expect(c.top).toBeGreaterThanOrEqual(b.bottom - 1);
    await expect(Math.abs(c.right - b.right)).toBeLessThan(2);

    // A tap opens the whole row.
    await userEvent.click(row);
    const detail = await screen.findByTestId("account-log-detail");
    await waitFor(() => expect(detail).toBeVisible());
    await expect(within(detail).getByTestId("account-log-detail-description")).toHaveTextContent("Reconcile — the app showed");
    await expect(within(detail).getByTestId("account-log-detail-way")).toHaveTextContent("By hand · Ani Rahayu");
    await expect(within(detail).getByTestId("account-log-detail-balance")).toHaveTextContent(rp(11_443_500));
    // Esc once the detail hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the detail
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(detail);
    await waitFor(() => expect(screen.queryByTestId("account-log-detail")).toBeNull());
  },
};

// the-log-says-balance-after: newest first, and the top row's balance after IS the balance.
export const TheStatementExplainsTheBalance: Story = {
  name: "Explains the balance",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1301"]!);

    const top = firstRow(canvas);
    await expect(top).toHaveTextContent("Adjustment");
    await expect(top).toHaveTextContent(`−${rp(6_500)}`);
    await expect(top).toHaveTextContent(rp(11_443_500));
    await expect(canvas.getByTestId("account-detail-checked")).toHaveTextContent("yesterday");
  },
};

// A statement row does NOT light up under the pointer (a-table-row-lights-up, reversed — the owner: *"i change my
// mind, no hover"*): its cells keep the ground they rest on. The last column reads Saldo (owner: *"saldo setelah jadi
// saldo saja"*).
//
// ⚠ HOVER IS DRIVEN BY `data-hover`, which Chakra's `_hover` honours — a synthetic pointer event sets no CSS `:hover`.
export const AStatementRowDoesNotLightUp: Story = {
  name: "Row does not light up",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1301"]!);

    const headers = within(canvas.getByTestId("account-log-table")).getAllByRole("columnheader");
    await expect(headers.at(-1)).toHaveTextContent(/^Balance$/);

    const row = firstRow(canvas);
    const cells = within(row).getAllByRole("cell");
    const resting = cells.map((cell) => getComputedStyle(cell).backgroundColor);
    row.setAttribute("data-hover", "");
    // A beat past the hover's 120ms, so a light easing in would have landed.
    await new Promise((r) => setTimeout(r, 300));
    await expect(cells.map((cell) => getComputedStyle(cell).backgroundColor)).toEqual(resting);
  },
};

// one-way-in-per-type, a-statement-row-says-how-it-came-where-from-and-who: each row says how it came in — in bold, then
// for an automatic one where from and who. A listener's row is not corrected here.
export const EachRowSaysWhichWayItCameIn: Story = {
  name: "Which way in",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1301"]!);

    // A withdrawal synced through the Chrome extension, one from an uploaded file, one from before sources were kept.
    await expect(canvas.getByTestId("account-log-way-1425")).toHaveTextContent("Automatic · Chrome extension · Ani Rahayu");
    await expect(canvas.getByTestId("account-log-way-1409")).toHaveTextContent("Automatic · File import · Ani Rahayu");
    await expect(canvas.getByTestId("account-log-way-1415")).toHaveTextContent("Automatic — from where it happened");
    // A listener writes the shop by id; the statement shows its name.
    await expect(canvas.getByTestId("account-log-row-1425")).toHaveTextContent("Withdrawal from Melati Official");
    await expect(canvas.getByTestId("account-log-way-1427")).toHaveTextContent("By hand · Ani Rahayu");
    await expect(canvas.getByTestId("account-log-how-1427")).toHaveTextContent(/^By hand$/);
  },
};
