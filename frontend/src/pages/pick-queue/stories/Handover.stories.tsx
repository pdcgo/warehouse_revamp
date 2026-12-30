import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";
import { orders } from "../../../../.storybook/fixtures";
import {
  keepStatusMoves,
  labelScanScenario,
  statusChangeScenario,
  withOrderStatus,
  withSharedLabel,
} from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { listen, soundOf } from "../../../lib/beepStory";
import { userEvent } from "../../../lib/userEventStory";
import { xlsxFile } from "../../../lib/xlsxFile";
import { on110AsJnt } from "../../print-receipts/stories/kit";
import { LIST_META, PACKED_HERE, PROCESSED_HERE, WAREHOUSE, openHandover, resiOf } from "./kit";
import { answered, listedCodes, pickListTab, scanIntoList, scanOnThePage, summaryOf, typeIntoList } from "./pickStationKit";

// THE WAREHOUSE'S ORDER LIST — Pindai untuk Diserahkan, the header's dialog that hands parcels to the courier — always
// in a mass (the-handover-scan-is-always-a-mass), counted per courier, its list saved as a CSV
// (the-handover-list-exports-as-a-csv). The table, the summary, the tabs and Input Manual are Pindai untuk Ambil's too,
// pinned in ./PickStation.stories.tsx; here is what this dialog does with them.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Handover",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const resiOfId = (id: bigint) => orders.find((o) => o.id === id)!.receiptCode;
const scanned = (code: string, outcome: "valid" | "invalid" | "notFound" = "valid") => scanIntoList(code, outcome, "handover");

/**
 * IT HEARS THE SCANNER WITH NO FIELD — the title is the header's words, the listening icon in the middle, Input Manual's
 * button under it. A scanner's burst lands as a row, ready to hand over, and the icon gives way to the table. No
 * Ambil massal switch: it is always a mass (the-handover-scan-is-always-a-mass).
 */
export const TheScannerIsHeardWithNoField: Story = {
  name: "The scanner is heard with no field",
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement);
    await expect(dialog.getByRole("heading")).toHaveTextContent("Scan to Hand Over");
    await expect(dialog.queryByRole("textbox")).toBeNull();
    const hint = dialog.getByTestId("handover-scan-hint");
    await expect(hint).toHaveTextContent("Scan a label — its parcel is found by itself, nothing to click first.");
    await expect(hint).toHaveAttribute("data-size", "stage");
    await expect(within(hint).getByTestId("handover-scan-hint-pulse")).toBeInTheDocument();
    await expect(within(hint).getByTestId("handover-manual")).toHaveTextContent("Manual Input");
    await expect(dialog.queryByTestId("handover-mass")).toBeNull();
    await expect(dialog.getByTestId("handover-submit")).toBeDisabled();
    await expect(dialog.getByTestId("handover-export")).toBeDisabled();

    await scanned(resiOf(PACKED_HERE));
    await expect(dialog.getByTestId("handover-submit")).toHaveTextContent("Hand Over 1");
    await expect(dialog.getByTestId("handover-valid-note")).toHaveTextContent("Packed");
    await expect(dialog.queryByTestId("handover-scan-hint")).toBeNull();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/**
 * HANDED OVER IN ONE GO — the valid rows alone: the same label again does not double, a parcel still being packed is a row
 * that is not valid. Each label is asked of the SERVER, not of the loaded rows. Handed over, a row stays valid at its new
 * status and is not offered again.
 */
export const ItHandsOverTheValidOnes: Story = {
  name: "It hands over the valid ones",
  beforeEach: keepStatusMoves,
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement);
    const submit = dialog.getByTestId("handover-submit");

    await scanned(resiOf(PACKED_HERE));
    await scanOnThePage(resiOf(PACKED_HERE));
    await expect(listedCodes("handover")).toEqual([resiOf(PACKED_HERE)]);
    await scanOnThePage(resiOf(PROCESSED_HERE));
    await waitFor(() => expect(summaryOf("handover")).toEqual([2, 1, 1, 0]));

    await userEvent.click(submit);
    await toastSays("1 parcel handed over");
    await expect(labelScanScenario.searches).toContain(resiOf(PACKED_HERE));
    await expect(statusChangeScenario.calls).toEqual([
      { teamId: WAREHOUSE.id, orderIds: [PACKED_HERE.id], to: OrderStatus.SHIPPING },
    ]);

    const row = await answered(resiOf(PACKED_HERE), "valid", "handover");
    await waitFor(() => expect(within(row).getByText("Handed over")).toBeVisible());
    await waitFor(() => expect(submit).toBeDisabled());
    await expect(summaryOf("handover")).toEqual([2, 1, 1, 0]);
  },
};

/**
 * A SOUND SAYS WHERE A PARCEL IS (each-scan-answers-with-its-own-sound) — packed: correct; the same label: fulfilled;
 * still being packed: the spoken "belum selesai packing"; with the courier: on the way; coming back: returned; cancelled
 * and not found: wrong; several orders on one label: check.
 */
export const EachParcelHasItsSound: Story = {
  name: "Each parcel has its sound",
  beforeEach: [
    listen,
    withOrderStatus(102n, OrderStatus.RETURN),
    withOrderStatus(104n, OrderStatus.CANCEL),
    withSharedLabel("SPX-TWIN-9", 101n, 110n),
  ],
  play: async ({ canvasElement }) => {
    await openHandover(canvasElement);
    const heardOn = (code: string) => soundOf(() => scanOnThePage(code));

    await expect(await heardOn(resiOf(PACKED_HERE))).toBe("correct");
    await expect(await heardOn(resiOf(PACKED_HERE))).toBe("fulfilled");
    await expect(await heardOn(resiOf(PROCESSED_HERE))).toBe("notPacked");
    await expect(await heardOn(resiOfId(106n))).toBe("onTheWay");
    await expect(await heardOn(resiOfId(102n))).toBe("returned");
    await expect(await heardOn(resiOfId(104n))).toBe("wrong");
    await expect(await heardOn("SPX-TWIN-9")).toBe("checkError");
    await expect(await heardOn("NO-SUCH-LABEL")).toBe("wrong");
  },
};

// ── Per kurir (the-print-page-and-the-courier-count-prototype-is-accepted) ──────────────────────────────────────────
//
// The parcels: 105 and 111 are Selesai dikemas with JNE (91); 102 (SiCepat, 93) and 110 (J&T, 92 — on110AsJnt) are read
// Selesai dikemas for these stories; 103 is Pengambilan — not valid at the handover.

/** The per-courier counts, as drawn: channel id → count, in the strip's order. */
const countsOf = (): [string, string][] =>
  [...screen.getByTestId("handover-courier-counts").querySelectorAll<HTMLElement>("[data-count]")].map((el) => [
    el.dataset.testid!.replace("handover-courier-count-", ""),
    el.dataset.count!,
  ]);

const THE_FOUR_PACKED = () => {
  keepStatusMoves();
  withOrderStatus(102n, OrderStatus.PACKED)();
  withOrderStatus(110n, OrderStatus.PACKED)();
  return on110AsJnt();
};

const THE_FOUR: [string, string][] = [
  ["91", "2"],
  ["92", "1"],
  ["93", "1"],
];

/**
 * PER KURIR (acceptance order.md, the handover's courier count): the parcels of the open tab counted by courier, most
 * first and a tie in id order. On Valid 103 — still Pengambilan — is no parcel for a courier; on Semua it is counted with the
 * rest. Handed over, the counts stay: they are what the crew reads out to the drivers as the van fills. A count on
 * screen, no manifest (scanning-is-the-crews-hands).
 */
export const HandoverCountsPerCourier: Story = {
  name: "The parcels are counted per courier",
  beforeEach: THE_FOUR_PACKED,
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement);
    await expect(dialog.queryByTestId("handover-courier-counts")).toBeNull();

    await typeIntoList([105n, 111n, 102n, 110n, 103n].map(resiOfId), "handover");
    await waitFor(() => expect(summaryOf("handover")).toEqual([5, 4, 1, 0]), { timeout: 5000 });
    await waitFor(() => expect(countsOf()).toEqual(THE_FOUR));
    await expect(within(dialog.getByTestId("handover-courier-count-91")).getByText("JNE")).toBeInTheDocument();

    await pickListTab("all", "handover");
    await expect(countsOf()).toEqual([["91", "3"], ["92", "1"], ["93", "1"]]);
    await pickListTab("valid", "handover");

    await userEvent.click(dialog.getByTestId("handover-submit"));
    await toastSays("4 parcels handed over");
    await expect(statusChangeScenario.calls.at(-1)?.orderIds).toHaveLength(4);
    await waitFor(() => expect(countsOf()).toEqual(THE_FOUR));
  },
};

// ── The handover's server lookup (two-orders-on-one-label-are-shown-not-chosen) ────────────────────────────────────

/** SEVERAL PACKED ORDERS ON ONE LABEL: the row names every one, and NONE is handed over. */
export const HandoverShowsSeveralAndHandsNone: Story = {
  name: "Several orders on one label — none is handed over",
  beforeEach: withSharedLabel("SPX-TWIN-3", 105n, 111n),
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement);

    await expect(await scanned("SPX-TWIN-3", "invalid")).toHaveTextContent("#111, #105");
    await expect(dialog.getByTestId("handover-submit")).toBeDisabled();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};

/** …and a CANCELLED twin is skipped: the one live, packed order is handed over. */
export const HandoverSkipsACancelledTwin: Story = {
  name: "A cancelled twin is skipped",
  beforeEach: [withSharedLabel("SPX-TWIN-4", 105n, 104n), withOrderStatus(104n, OrderStatus.CANCEL)],
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement);

    await expect(await scanned("SPX-TWIN-4")).toHaveTextContent("#105");
    await userEvent.click(dialog.getByTestId("handover-submit"));
    await toastSays("1 parcel handed over");
    await expect(statusChangeScenario.calls.at(-1)?.orderIds).toEqual([105n]);
  },
};

/**
 * EKSPOR — every row as a CSV, whatever tab is open: the resi, the Order ID, the products' codes and names once each, how
 * many kinds and units, the order's status and what the scan made of it. A code of no order here is its resi and its
 * answer alone. The dialog stays open; nothing moves.
 */
export const ExportWritesEveryRow: Story = {
  name: "Export writes every row",
  beforeEach: () => {
    const save = spyOn(xlsxFile, "save").mockImplementation(() => {});
    return () => save.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const dialog = await openHandover(canvasElement);
    await typeIntoList([resiOf(PACKED_HERE), resiOf(PROCESSED_HERE), "NO-SUCH-LABEL"], "handover");
    await waitFor(() => expect(summaryOf("handover")).toEqual([3, 1, 1, 1]), { timeout: 5000 });
    await expect(listedCodes("handover")).toEqual([resiOf(PACKED_HERE)]);

    await userEvent.click(dialog.getByTestId("handover-export"));
    await waitFor(() => expect(xlsxFile.save).toHaveBeenCalledTimes(1), { timeout: 5000 });
    const [file, name] = (xlsxFile.save as unknown as { mock: { calls: [Blob, string][] } }).mock.calls[0]!;
    await expect(name).toMatch(/^hand-over-\d{4}-\d{2}-\d{2}-\d{4}\.csv$/);

    const lines = (await file.text()).trim().split("\r\n");
    await expect(lines[0]).toBe("AWB,Order ID,Product codes,Product names,Different products,Total stock,Order status,Scan status");
    await expect(lines).toHaveLength(4);
    const lineOf = (code: string) => lines.find((line) => line.startsWith(code))!;
    await expect(lineOf("NO-SUCH-LABEL")).toBe("NO-SUCH-LABEL,,,,,,,Not found");
    await expect(lineOf(resiOf(PACKED_HERE))).toMatch(/,TK-88120388,.*,Packed,Valid$/);
    await expect(lineOf(resiOf(PROCESSED_HERE))).toMatch(/,SP-2409-8852,KPH-M,.*,1,1,Picking,Not valid$/);

    await expect(screen.getByTestId("handover-dialog")).toBeVisible();
    await expect(statusChangeScenario.calls).toHaveLength(0);
  },
};
