import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { HERE, LIST_META, WAREHOUSE, headerAction, resiOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — CARI DI TUMPUKAN (find-in-the-pile-is-a-list-of-resi), a line of the header's ⋯: a tall text
// of resi, one per line, counted valid and not valid (only a line with something in it); Shift+Enter or Cari lists them; a
// scan on the list — the gun, no field — marks its row Ditemukan; the summary on top — Total, Ditemukan (green), Belum
// ditemukan (amber). Only each resi's courier is asked of the server, for its logo; nothing waits for it.
//
//   | story                          | what it pins                                                                   |
//   | ------------------------------ | ------------------------------------------------------------------------------ |
//   | TheTextCountsItsLines          | valid / not valid, empty lines not counted, a repeat once; Cari off at none     |
//   | ShiftEnterListsThem            | the list is the valid resi, in the order written; the summary's three tones; the |
//   |                                | pulsing scan alert, and no manual field                                         |
//   | EachResiCarriesItsCourier      | the courier's logo before a resi of an order here, the receipt icon before any other |
//   | AScanMarksItFound              | a scan on the list → Ditemukan, the counts move; one not on it, the wrong answer |
//   | EditListKeepsWhatIsStillOnIt   | Ubah Daftar → the text again; a found resi still on it stays found             |
//   | AMonitorHasNone                | the admin team reading the building has no such line                            |

const meta = {
  title: "Pages/Warehouse/Orders/List/Pile Search",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const TEXT = ["JP0962959299", "", "SPX-1|2", "resi salah!", "  ", "jp0962959299", "TK-88120388"].join("\n");

/** Opens Cari di Tumpukan from the header's ⋯ and answers its text field, focused. */
async function openPile(canvasElement: HTMLElement) {
  await headerAction(canvasElement, "warehouse-orders-pile");
  const text = await screen.findByTestId("pile-search-text");
  await waitFor(() => expect(text).toBeVisible());
  await waitFor(() => expect(text).toHaveFocus());
  return text;
}

/** Types the text as it is pasted — every line at once. */
async function paste(text: HTMLElement, value: string) {
  await userEvent.click(text);
  await userEvent.paste(value);
}

/** The list's resi, top to bottom. */
const listed = () =>
  [...screen.getByTestId("pile-search-list").querySelectorAll('[data-testid^="pile-search-item-"]')].map((row) =>
    row.getAttribute("data-testid")!.replace("pile-search-item-", ""),
  );

const figure = (id: string) => screen.getByTestId(`${id}-value`);

/**
 * What a handheld scanner does with no field to type into — a burst of keys and Enter, heard from the window.
 * `delay: null` — no timer between keys: the dialog drops keys further apart than a scanner's (SCAN_GAP_MS, 100 ms),
 * and the default 0 ms timer per key can come that late while the test browser is busy (#402).
 */
async function gun(code: string) {
  (document.activeElement as HTMLElement | null)?.blur();
  await userEvent.keyboard(`${code}{Enter}`, { delay: null });
}

/**
 * THE TEXT COUNTS ITS LINES — only a line with something in it: three valid resi (JP…, SPX-1|2, TK-…), one not valid
 * (*resi salah!*), the repeated JP… once; the two empty lines nothing. With nothing valid, Cari is off.
 */
export const TheTextCountsItsLines: Story = {
  name: "The text counts its lines",
  play: async ({ canvasElement }) => {
    const text = await openPile(canvasElement);
    await expect(screen.getByTestId("pile-search-search")).toBeDisabled();
    await expect(screen.getByTestId("pile-search-valid")).toHaveAttribute("data-count", "0");

    await paste(text, "resi salah!\n\n");
    await expect(screen.getByTestId("pile-search-invalid")).toHaveAttribute("data-count", "1");
    await expect(screen.getByTestId("pile-search-search")).toBeDisabled();

    await userEvent.clear(text);
    await paste(text, TEXT);
    await expect(screen.getByTestId("pile-search-valid")).toHaveAttribute("data-count", "3");
    await expect(screen.getByTestId("pile-search-valid")).toHaveTextContent("Valid 3");
    await expect(screen.getByTestId("pile-search-invalid")).toHaveTextContent("Not valid 1");
    await expect(screen.getByTestId("pile-search-repeated")).toHaveTextContent("1 repeated line counted once");
    await expect(screen.getByTestId("pile-search-search")).toBeEnabled();
  },
};

/** EACH RESI CARRIES ITS COURIER — the logo, named in its hint, so the eye looks for the right label; a resi of no order here keeps the receipt icon. */
export const EachResiCarriesItsCourier: Story = {
  name: "Each resi carries its courier's logo",
  play: async ({ canvasElement }) => {
    const text = await openPile(canvasElement);
    const [jne, sicepat] = [101n, 102n].map((id) => resiOf(HERE.find((order) => order.id === id)!)) as [string, string];
    await paste(text, [jne, sicepat, "BUKAN-PESANAN"].join("\n"));
    await userEvent.click(screen.getByTestId("pile-search-search"));

    const row = (code: string) => within(screen.getByTestId(`pile-search-item-${code}`));
    await waitFor(() => expect(row(jne).getByRole("img", { name: "JNE" })).toBeVisible(), { timeout: 4000 });
    await waitFor(() => expect(row(sicepat).getByRole("img", { name: "SiCepat" })).toBeVisible(), { timeout: 4000 });
    await expect(row(jne).getByTestId("brand-logo-courier-jne")).toBeInTheDocument();
    await expect(row("BUKAN-PESANAN").queryByRole("img")).toBeNull();
    await expect(screen.getByTestId("pile-search-item-BUKAN-PESANAN").querySelector("svg.lucide-receipt-text")).not.toBeNull();
  },
};

/**
 * SHIFT+ENTER LISTS THEM — the valid resi only, once each, in the order written; above them the summary, Total plain,
 * Ditemukan green, Belum ditemukan amber; over the list the pick page's pulsing scan alert. A plain Enter is a new line.
 */
export const ShiftEnterListsThem: Story = {
  name: "Shift+Enter lists them",
  play: async ({ canvasElement }) => {
    const text = await openPile(canvasElement);
    await paste(text, TEXT);
    await userEvent.keyboard("{Enter}");
    await expect(screen.getByTestId("pile-search")).toHaveAttribute("data-phase", "text");

    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await waitFor(() => expect(screen.getByTestId("pile-search")).toHaveAttribute("data-phase", "list"));
    await expect(listed()).toEqual(["JP0962959299", "SPX-1|2", "TK-88120388"]);

    await expect(figure("pile-search-total")).toHaveTextContent("3");
    await expect(figure("pile-search-found")).toHaveTextContent("0");
    await expect(figure("pile-search-not-found")).toHaveTextContent("3");
    await expect(screen.getByTestId("pile-search-total")).not.toHaveAttribute("data-tone");
    await expect(screen.getByTestId("pile-search-found")).toHaveAttribute("data-tone", "success");
    await expect(screen.getByTestId("pile-search-not-found")).toHaveAttribute("data-tone", "warning");

    const hint = screen.getByTestId("pile-search-scan-hint");
    await expect(hint).toHaveAttribute("data-size", "line");
    await expect(screen.getByTestId("pile-search-scan-hint-pulse")).toBeInTheDocument();
    // No field — the scanner is heard from the window.
    await expect(within(screen.getByTestId("pile-search")).queryByRole("textbox")).toBeNull();
    await expect(screen.getByTestId("pile-search-status-SPX-1|2")).toHaveTextContent("Not found yet");
  },
};

/**
 * A SCAN ON THE LIST MARKS IT FOUND — the gun, heard with no field: its row turns Ditemukan, the counts move; a resi of
 * another case is the same resi; one not on the list says so and marks nothing.
 */
export const AScanMarksItFound: Story = {
  name: "A scan marks it found",
  play: async ({ canvasElement }) => {
    const text = await openPile(canvasElement);
    await paste(text, TEXT);
    await userEvent.click(screen.getByTestId("pile-search-search"));
    await screen.findByTestId("pile-search-list");

    await gun("jp0962959299");
    await waitFor(() => expect(screen.getByTestId("pile-search-item-JP0962959299")).toHaveAttribute("data-found", "true"));
    await expect(screen.getByTestId("pile-search-status-JP0962959299")).toHaveTextContent("Found");
    await expect(screen.getByTestId("pile-search-answer")).toHaveAttribute("data-state", "found");
    await expect(figure("pile-search-found")).toHaveTextContent("1");
    await expect(figure("pile-search-not-found")).toHaveTextContent("2");

    await gun("TK-88120388");
    await waitFor(() => expect(screen.getByTestId("pile-search-item-TK-88120388")).toHaveAttribute("data-found", "true"));
    await expect(figure("pile-search-found")).toHaveTextContent("2");

    await gun("NOT-ON-IT");
    await waitFor(() => expect(screen.getByTestId("pile-search-answer")).toHaveAttribute("data-state", "notListed"));
    await expect(screen.getByTestId("pile-search-answer")).toHaveTextContent("Not on the list: NOT-ON-IT");
    await expect(figure("pile-search-found")).toHaveTextContent("2");
    await expect(screen.getByTestId("pile-search-item-SPX-1|2")).toHaveAttribute("data-found", "false");
  },
};

/** UBAH DAFTAR — back to the text as it was; a found resi still on it is still found after Cari. */
export const EditListKeepsWhatIsStillOnIt: Story = {
  name: "Edit List keeps what is still on it",
  play: async ({ canvasElement }) => {
    const text = await openPile(canvasElement);
    await paste(text, TEXT);
    await userEvent.click(screen.getByTestId("pile-search-search"));
    await screen.findByTestId("pile-search-list");
    await gun("SPX-1|2");
    await waitFor(() => expect(screen.getByTestId("pile-search-item-SPX-1|2")).toHaveAttribute("data-found", "true"));

    await userEvent.click(screen.getByTestId("pile-search-edit"));
    const again = await screen.findByTestId("pile-search-text");
    await expect(again).toHaveValue(TEXT);
    await userEvent.click(again);
    await userEvent.keyboard("{Control>}{End}{/Control}");
    await userEvent.paste("\nJT-777");
    await userEvent.click(screen.getByTestId("pile-search-search"));

    await waitFor(() => expect(listed()).toEqual(["JP0962959299", "SPX-1|2", "TK-88120388", "JT-777"]));
    await expect(screen.getByTestId("pile-search-item-SPX-1|2")).toHaveAttribute("data-found", "true");
    await expect(figure("pile-search-found")).toHaveTextContent("1");
    await expect(figure("pile-search-not-found")).toHaveTextContent("3");
  },
};

/** A MONITOR (the admin team reading Gudang Pusat) has no Cari di Tumpukan — no ⋯ at all on its header. */
export const AMonitorHasNone: Story = {
  name: "A monitor has none",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(WAREHOUSE.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("warehouse-orders-header", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("warehouse-orders-actions")).toBeNull();
    await expect(screen.queryByTestId("warehouse-orders-pile")).toBeNull();
  },
};
