import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import { labelScanScenario } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { listen, soundOf } from "../../../lib/beepStory";
import { userEvent } from "../../../lib/userEventStory";
import { testsAt } from "../../../../.storybook/testViewport";
import { LIST_META, NEW_HERE, pickUntilShown, resiOf, rowOf } from "./kit";
import { scanOnThePage } from "./pickStationKit";

// THE WAREHOUSE'S ORDER LIST — Cari Paket (find-parcel-listens-to-the-scanner-alone), a handed-over order's dialog for one
// parcel in a sack: what to look for as two cards, and one place that says whether it is still looking, the parcel is not
// this one, or it is found. The order's own page opens the same dialog (Pages/Warehouse/Orders/Detail).
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Find Parcel",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const DESKTOP = testsAt("desktop1440");
const HANDED_OVER = orders.find((o) => o.id === 106n)!;

/** The Sudah diserahkan tab, 106 on it. */
async function atHandedOver(canvasElement: HTMLElement) {
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  await userEvent.click(within(canvasElement).getByTestId("pick-tab-handover"));
  return rowOf(canvasElement, HANDED_OVER.id);
}

/** Opens Cari Paket on 106 — picked again when the pick comes to nothing under load (#348). */
async function openFind(canvasElement: HTMLElement) {
  await atHandedOver(canvasElement);
  return within(await pickUntilShown(canvasElement, HANDED_OVER.id, `pick-queue-find-${HANDED_OVER.id}`, "find-parcel-dialog"));
}

const stateIs = (state: "looking" | "wrong" | "found") =>
  waitFor(() => expect(screen.getByTestId("find-parcel-stage")).toHaveAttribute("data-state", state));

/**
 * LOOKING, NOT THIS ONE, FOUND — the scanner alone is heard: no field. A wrong label turns the mark red and it goes on
 * looking, its ring still pulsing; the right one is a check, the ring gone. Compared here, on the numbers already known —
 * no server asked.
 */
export const FindParcelSoundsAMatch: Story = {
  name: "Looking, not this one, found",
  globals: DESKTOP,
  beforeEach: listen,
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement);
    await stateIs("looking");
    await expect(dialog.queryByRole("textbox")).toBeNull();
    await expect(dialog.getByText("Looking for this parcel")).toBeVisible();

    await expect(await soundOf(() => scanOnThePage("NOT-THIS-ONE"))).toBe("wrong");
    await stateIs("wrong");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveTextContent("Not this parcel");
    await expect(dialog.getByTestId("find-parcel-code")).toHaveTextContent("NOT-THIS-ONE");
    await expect(dialog.getByTestId("find-parcel-mark-pulse")).toBeInTheDocument();

    const asked = labelScanScenario.searches.length;
    await expect(await soundOf(() => scanOnThePage(resiOf(HANDED_OVER)))).toBe("correct");
    await stateIs("found");
    await expect(dialog.getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true");
    await expect(dialog.queryByTestId("find-parcel-mark-pulse")).toBeNull();

    // The label's other barcode is the same parcel.
    await scanOnThePage("NOT-THIS-ONE");
    await stateIs("wrong");
    await scanOnThePage("sp-2409-8877");
    await stateIs("found");
    await expect(labelScanScenario.searches).toHaveLength(asked);
  },
};

/** WHAT TO LOOK FOR — the courier over nothing else but its resi, the storefront with the Order ID; both to copy. */
export const TheTwoCards: Story = {
  name: "The courier's card and the shop's",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const dialog = await openFind(canvasElement);
    const courier = dialog.getByTestId("find-parcel-courier");
    const shop = dialog.getByTestId("find-parcel-shop");

    await expect(dialog.getByTestId("find-parcel-resi")).toHaveTextContent(resiOf(HANDED_OVER));
    await waitFor(() => expect(courier).toHaveTextContent("SiCepat"));
    await expect(dialog.getByTestId("find-parcel-ref")).toHaveTextContent("SP-2409-8877");
    await waitFor(() => expect(shop).toHaveTextContent("Melati Official"));
    // One card a line, each as wide as the other.
    await expect(shop.getBoundingClientRect().top).toBeGreaterThan(courier.getBoundingClientRect().bottom);
    await expect(Math.round(shop.getBoundingClientRect().width)).toBe(Math.round(courier.getBoundingClientRect().width));
  },
};

/** WITHOUT A SCANNER, A PASTE IS A SCAN — nothing on screen says so; it is there to try the dialog by hand. */
export const APasteIsAScan: Story = {
  name: "A paste is a scan",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    await openFind(canvasElement);
    const clipboardData = new DataTransfer();
    clipboardData.setData("text", resiOf(HANDED_OVER));
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
    await stateIs("found");
  },
};

/** CLOSED, IT GIVES THE FOCUS BACK to the row's ⋯, every time; opened again, it is looking anew. */
export const FindParcelGivesTheFocusBack: Story = {
  name: "Desktop — it gives the focus back to the row's ⋯",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const row = await atHandedOver(canvasElement);
    await dialogGivesTheFocusBack(row, `pick-queue-row-menu-${HANDED_OVER.id}`, `pick-queue-find-${HANDED_OVER.id}`);
  },
};
