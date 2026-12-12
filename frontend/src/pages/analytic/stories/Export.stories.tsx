import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { callsOf } from "../../../../.storybook/holdRpc";
import { orderAnalyticClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { GroupType as PbGroupType } from "../../../gen/warehouse/analytic_base/v1/analytic_pb";
import { type XlsxSheet, XLSX_MIME, xlsxFile } from "../../../lib/xlsxFile";
import { AnalyticPage } from "../index";

// THE REPORT AS AN EXCEL FILE, MADE IN THE BROWSER (the-analytic-report-downloads-as-excel) — the owner: *"creating file
// is not came from backend, its generating from frontend, and frontend iterate over page until all data exported"*.
// Ekspor reads the report page after page with the table's own reads (200 rows a page, the server's most), names every
// row as the table does, then writes ONE .xlsx in the browser.
//
// The big report here is 450 shops (#1001 … #1450), answered by spies on OrderAnalyticService — three pages of the
// export's. Each shop's figures are its id: Orders created = id, Created total = id + 0.125, Created MP total = 2·id + 0.5,
// so a row read into the wrong place, or a figure rounded, shows. The file is caught at `xlsxFile.save` (no download);
// `xlsxFile.write` still writes it, through the real writer loaded on the click.

const CREATED = "metrics/orders/created";
const TOTAL = 450;
const SHOPS = Array.from({ length: TOTAL }, (_, i) => BigInt(1001 + i));

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const ShopsInOctober = at(`?g=shop&m=${CREATED}&s=${CREATED}:created_count:desc&r=2026-10-01..2026-10-31`);
const OrdersByShopForAWeek = at(`?g=shop&m=${CREATED}&r=2026-10-01..2026-10-07`);
// A time group with no metric: its sort (the period) still stands, so only the empty table turns Ekspor off.
const NoMetric = at("?g=daily");
const OverAYear = at(`?g=shop&m=${CREATED}&r=2025-01-01..2026-10-31`);

const meta = {
  title: "Pages/Every Team/Analytic/Export",
  component: ShopsInOctober,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [asTeam(12n)],
} satisfies Meta<typeof ShopsInOctober>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── the 450 shops, over the wire ─────────────────────────────────────────────────────────────────────────────────────

interface SearchReq {
  page?: { offset: number; limit: number };
}
interface DataReq {
  groupBy: PbGroupType;
  keys?: { k: { case: string; value: { ids?: bigint[] } } };
}

/** Gates a page's search waits at, by its offset — opened by the story. */
const gates = new Map<number, { wait: Promise<void>; open: () => void }>();
function holdAt(...offsets: number[]) {
  for (const offset of offsets) {
    let open = () => {};
    const wait = new Promise<void>((resolve) => {
      open = resolve;
    });
    gates.set(offset, { wait, open });
  }
}
const release = (offset: number) => gates.get(offset)?.open();

/** Answer the 450 shops a page at a time — a held offset (holdAt) waits at its gate; `failAt` fails, as a lost link does. */
function answerShops(opts: { failAt?: number } = {}) {
  const search = spyOn(orderAnalyticClient, "metricSearch").mockImplementation((async (req: SearchReq) => {
    const offset = req.page?.offset ?? 0;
    const limit = req.page?.limit ?? 20;
    await gates.get(offset)?.wait;
    if (offset === opts.failAt) throw new Error("the connection was lost");

    return { keys: { k: { case: "ids", value: { ids: SHOPS.slice(offset, offset + limit) } } }, hasNext: offset + limit < TOTAL };
  }) as never);

  const data = spyOn(orderAnalyticClient, "metricData").mockImplementation((async (req: DataReq) => {
    if (req.groupBy === PbGroupType.SUMMARY) {
      return {
        asOfUnix: 0n,
        metricDatas: [{ m: { case: "createdSummary", value: { createdCount: BigInt(TOTAL), createdTotal: 1.5, mpTotal: 2.5 } } }],
      };
    }

    const ids = req.keys?.k.value.ids ?? [];
    const items = Object.fromEntries(
      ids.map((id) => [String(id), { createdCount: id, createdTotal: Number(id) + 0.125, mpTotal: Number(id) * 2 + 0.5 }]),
    );

    return { asOfUnix: 0n, metricDatas: [{ m: { case: "createdById", value: { items } } }] };
  }) as never);

  return () => {
    for (const gate of gates.values()) gate.open();
    gates.clear();
    search.mockRestore();
    data.mockRestore();
  };
}

/** The file, caught at `save` — `write` still writes it, unless `holdWrite` holds it at a gate first. */
function catchTheFile(opts: { holdWrite?: Promise<void> } = {}) {
  const real = xlsxFile.write;
  const write = spyOn(xlsxFile, "write").mockImplementation(async (sheet) => {
    await opts.holdWrite;
    return real(sheet);
  });
  const save = spyOn(xlsxFile, "save").mockImplementation(() => {});

  return {
    sheet: () => (callsOf(write).at(-1)?.[0] as XlsxSheet | undefined) ?? null,
    saved: () => callsOf(save) as [Blob, string][],
    restore: () => {
      write.mockRestore();
      save.mockRestore();
    },
  };
}

let file: ReturnType<typeof catchTheFile> | undefined;

/** The export's own searches — the screen's table asks 20 a page, the export 200. */
const exportSearches = () =>
  callsOf(orderAnalyticClient.metricSearch)
    .map(([req]) => (req as SearchReq).page)
    .filter((page) => page?.limit === 200)
    .map((page) => page!.offset);

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

/** A toast reading `text`, visible — on `screen`, since the toaster portals. */
async function toastSays(text: RegExp) {
  await waitFor(() => expect(screen.getByText(text)).toBeVisible(), { timeout: 5000 });
}

/** The file's writing, held until the story lets it go (`CancelWhileWriting`). */
let letWrite = () => {};

const setUp =
  (opts: { hold?: number[]; failAt?: number; holdWrite?: boolean } = {}) =>
  () => {
    toaster.remove();
    holdAt(...(opts.hold ?? []));
    const restoreShops = answerShops(opts);
    const holdWrite = opts.holdWrite
      ? new Promise<void>((resolve) => {
          letWrite = resolve;
        })
      : undefined;
    file = catchTheFile({ holdWrite });

    return () => {
      letWrite();
      restoreShops();
      file?.restore();
      file = undefined;
    };
  };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ── the stories ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Three pages read, every row lands once, in the screen's order, its figures exact; one .xlsx, named for the report. */
export const EveryRowLands: Story = {
  name: "Every page read, every row in the file",
  render: () => <ShopsInOctober />,
  beforeEach: setUp(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const headlinesBefore = callsOf(orderAnalyticClient.metricData).filter(([r]) => (r as DataReq).groupBy === PbGroupType.SUMMARY).length;

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(file!.saved()).toHaveLength(1), { timeout: 15000 });

    // Page after page, 200 a page, until none followed.
    await expect(exportSearches()).toEqual([0, 200, 400]);
    // The headline once, with the first page — not again with every page.
    const headlines = callsOf(orderAnalyticClient.metricData).filter(([r]) => (r as DataReq).groupBy === PbGroupType.SUMMARY).length;
    await expect(headlines - headlinesBefore).toBe(1);

    const sheet = file!.sheet()!;
    // The table's two heading rows: the metric's name over its fields, the fields in its short words.
    await expect(sheet.columns.map((c) => c.heading)).toEqual(["Shop", "Count", "Total", "MP total"]);
    await expect(sheet.groups).toEqual([
      { heading: null, span: 1 },
      { heading: "Orders created", span: 3 },
    ]);
    await expect(sheet.rows).toHaveLength(TOTAL);
    await expect(sheet.rows.map((r) => r[0])).toEqual(SHOPS.map((id) => `#${id}`));
    await expect(sheet.rows[0]).toEqual(["#1001", 1001, 1001.125, 2002.5]);
    await expect(sheet.rows[TOTAL - 1]).toEqual(["#1450", 1450, 1450.125, 2900.5]);

    const [blob, filename] = file!.saved()[0]!;
    await expect(blob.type).toBe(XLSX_MIME);
    await expect(blob.size).toBeGreaterThan(1000);
    await expect(filename).toBe("analytic-shop-2026-10-01-2026-10-31.xlsx");

    await toastSays(/^Export ready/);
    await waitFor(() => expect(canvas.queryByTestId("analytic-export-progress")).toBeNull());
    await expect(canvas.getByTestId("analytic-export")).toBeEnabled();
  },
};

/** While it reads: the rows read so far and a cancel — the Ekspor is off meanwhile. Cancelled, no file and no toast. */
export const ProgressAndCancel: Story = {
  name: "Rows read so far, and a cancel",
  render: () => <ShopsInOctober />,
  beforeEach: setUp({ hold: [200] }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(canvas.getByTestId("analytic-export-progress-text")).toHaveTextContent("Reading the report — 200 rows so far"));
    await expect(canvas.getByTestId("analytic-export")).toBeDisabled();

    await userEvent.click(canvas.getByTestId("analytic-export-cancel"));
    await waitFor(() => expect(canvas.queryByTestId("analytic-export-progress")).toBeNull());
    await expect(canvas.getByTestId("analytic-export")).toBeEnabled();

    // The page on its way arrives after the cancel — and is dropped: nothing read on, nothing written, nothing said.
    release(200);
    await pause(300);
    await expect(exportSearches()).toEqual([0, 200]);
    await expect(file!.sheet()).toBeNull();
    await expect(file!.saved()).toHaveLength(0);
    await expect(screen.queryByText(/^Export ready/)).toBeNull();
    await expect(screen.queryByText(/could not be finished/)).toBeNull();
  },
};

/** Cancelled while the file is being written — every row was read, still no file. */
export const CancelWhileWriting: Story = {
  name: "Cancelled while writing: no file",
  render: () => <ShopsInOctober />,
  beforeEach: setUp({ holdWrite: true }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(canvas.getByTestId("analytic-export-progress-text")).toHaveTextContent("Writing the file — 450 rows"), {
      timeout: 15000,
    });

    await userEvent.click(canvas.getByTestId("analytic-export-cancel"));
    await waitFor(() => expect(canvas.queryByTestId("analytic-export-progress")).toBeNull());
    letWrite();
    await pause(500);

    await expect(file!.sheet()!.rows).toHaveLength(TOTAL);
    await expect(file!.saved()).toHaveLength(0);
    await expect(screen.queryByText(/^Export ready/)).toBeNull();
  },
};

/**
 * Cancelled, then pressed again: the first export's late answer does not touch the second — the second still shows its
 * progress and is still the one a cancel stops.
 */
export const CancelThenExportAgain: Story = {
  name: "Cancelled, then again: the second is its own",
  render: () => <ShopsInOctober />,
  beforeEach: setUp({ hold: [200, 400] }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const progress = () => canvas.getByTestId("analytic-export-progress-text");

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(progress()).toHaveTextContent("200 rows so far"));
    await userEvent.click(canvas.getByTestId("analytic-export-cancel"));
    await waitFor(() => expect(canvas.queryByTestId("analytic-export-progress")).toBeNull());

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(progress()).toHaveTextContent("200 rows so far"));

    // Both exports' second pages answer — the first's is dropped, the second reads on to its held third page.
    release(200);
    await waitFor(() => expect(progress()).toHaveTextContent("400 rows so far"));

    await userEvent.click(canvas.getByTestId("analytic-export-cancel"));
    await waitFor(() => expect(canvas.queryByTestId("analytic-export-progress")).toBeNull());
    release(400);
    await pause(500);

    await expect(file!.saved()).toHaveLength(0);
    await expect(screen.queryByText(/^Export ready/)).toBeNull();
  },
};

/** Leaving the page cancels the export: no file arrives later on another screen. */
function LeaveThePage() {
  const [here, setHere] = useState(true);

  return (
    <>
      <button type="button" data-testid="leave" onClick={() => setHere(false)}>
        leave
      </button>
      {here && <ShopsInOctober />}
    </>
  );
}

export const LeavingThePageCancels: Story = {
  name: "Leaving the page cancels it",
  render: () => <LeaveThePage />,
  beforeEach: setUp({ hold: [200] }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(canvas.getByTestId("analytic-export-progress-text")).toHaveTextContent("200 rows so far"));

    await userEvent.click(canvas.getByTestId("leave"));
    await waitFor(() => expect(canvas.queryByTestId("analytic-page")).toBeNull());
    release(200);
    await pause(500);

    await expect(exportSearches()).toEqual([0, 200]);
    await expect(file!.saved()).toHaveLength(0);
  },
};

/** A read that fails stops the export: the app's error toast, no file, Ekspor back. */
export const AFailedReadMakesNoFile: Story = {
  name: "A failed read: the error, no file",
  render: () => <ShopsInOctober />,
  beforeEach: setUp({ failAt: 400 }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await toastSays(/^The export could not be finished$/);
    await toastSays(/the connection was lost/);

    await expect(exportSearches()).toEqual([0, 200, 400]);
    await expect(file!.saved()).toHaveLength(0);
    await waitFor(() => expect(canvas.queryByTestId("analytic-export-progress")).toBeNull());
    await expect(canvas.getByTestId("analytic-export")).toBeEnabled();
  },
};

/** A warehouse's file has no seller money — its headline came back without it, so its columns leave it out. */
export const AWarehousesFileHasNoSellerMoney: Story = {
  name: "A warehouse's file: counts only",
  render: () => <OrdersByShopForAWeek />,
  beforeEach: [
    asTeam(11n),
    () => {
      toaster.remove();
      file = catchTheFile();
      return () => {
        file?.restore();
        file = undefined;
      };
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("analytic-export"));
    await waitFor(() => expect(file!.saved()).toHaveLength(1), { timeout: 10000 });

    const sheet = file!.sheet()!;
    await expect(sheet.columns.map((c) => c.heading)).toEqual(["Shop", "Count"]);
    await expect(sheet.groups?.map((g) => g.heading)).toEqual([null, "Orders created"]);
    await expect(sheet.rows.length).toBeGreaterThan(0);
    await expect(sheet.rows.every((row) => row.length === 2 && typeof row[1] === "number")).toBe(true);
  },
};

/** No metric on the table — nothing to export: Ekspor is off. */
export const NothingToExport: Story = {
  name: "No metric: Ekspor off",
  render: () => <NoMetric />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("analytic-export")).toBeDisabled();
  },
};

/** A range over a year is refused and no report is read (a-metric-reads-at-most-a-year) — so none is exported either. */
export const ARefusedRangeExportsNothing: Story = {
  name: "A range over a year: Ekspor off",
  render: () => <OverAYear />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-range-invalid")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("analytic-export")).toBeDisabled();
  },
};

/** On a phone: Ekspor is its icon on the title's row, and the line under the title says what runs. */
export const OnAPhone: Story = {
  name: "Phone: Ekspor as an icon",
  render: () => <ShopsInOctober />,
  globals: { viewport: { value: "mobile2" } },
  beforeEach: setUp({ hold: [200] }),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const action = canvas.getByTestId("analytic-export");
    await expect(action).toHaveAccessibleName("Export");

    await userEvent.click(action);
    await waitFor(() => expect(canvas.getByTestId("analytic-export-progress")).toBeVisible());
    await expect(canvas.getByTestId("analytic-export-cancel")).toBeVisible();

    release(200);
    await waitFor(() => expect(file!.saved()).toHaveLength(1), { timeout: 15000 });
    await expect(file!.sheet()!.rows).toHaveLength(TOTAL);
  },
};
