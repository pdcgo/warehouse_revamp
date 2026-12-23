import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { EXTENSION_SYNC_IMPORT, settlementImportScenario } from "../../../../.storybook/settlementImportScenario";
import { userEvent } from "../../../lib/userEventStory";
import { SettlementImportDetailPage } from "../index";
import { AtShopeeDone, IMPORT_DETAIL_META, TEAM, fitsTheScreen, loaded } from "./kit";

// AN EXTENSION SYNC'S OWN PAGE (the-extension-syncs-shopee-wallet-transactions, its *the record*): the Shopee wallet
// transactions a CS synced from the extension, kept like an upload — the header names it "Extension sync", there is no
// original to download (no stored document), and its rows read the sync's reasons: before the shop's file line,
// another shop's order, a type not mapped. Made-up data (EXTENSION_SYNC_IMPORT).

const AtExtensionSync = routedPage(
  [
    { path: "/settlement/imports/:fileId", element: <SettlementImportDetailPage /> },
    marker("/settlement/imports", "at-imports"),
    marker("/orders/:orderId", "at-order"),
  ],
  `/settlement/imports/${EXTENSION_SYNC_IMPORT.id}`,
);

const meta = {
  title: "Pages/Selling/Settlement/Imports/Detail/ExtensionSync",
  ...IMPORT_DETAIL_META,
  beforeEach: [
    asTeam(TEAM.id),
    () => {
      settlementImportScenario.extensionSync = true;
    },
  ],
  render: () => <AtExtensionSync />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const NamedAndNoOriginal: Story = {
  name: "Named Extension sync, no original to download",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("import-detail-kind")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("import-detail-kind")).toHaveTextContent("Extension sync");
    await expect(canvas.queryByTestId("download-original")).toBeNull();
    await expect(canvas.getByTestId("import-detail-period")).toHaveTextContent("2026-09-28");
  },
};

export const ItsRowsReadTheSyncsReasons: Story = {
  name: "Its rows read the sync's reasons",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // HELD — another shop's order (naming none of its money as this shop's), and a type nobody mapped.
    await waitFor(() => expect(canvas.getByTestId("line-reason-94803")).toHaveTextContent("another shop's"), { timeout: 5000 });
    await expect(canvas.getByTestId("line-reason-94804")).toHaveTextContent("nobody has mapped");

    // SKIPPED — at or before the shop's file import.
    await userEvent.click(canvas.getByTestId("lines-tab-skipped"));
    await waitFor(() => expect(canvas.getByTestId("line-reason-94802")).toHaveTextContent("file import"), { timeout: 5000 });
  },
};

export const OnAPhone: Story = {
  name: "On a phone — named, no Download action",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("import-detail-kind")).toBeVisible(), { timeout: 5000 });
    await expect(within(canvas.getByTestId("import-detail-header")).queryByTestId("download-original")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("line-reason-94803")).toBeVisible(), { timeout: 5000 });
    await fitsTheScreen(canvasElement);
  },
};

// A file upload's page keeps its Download, and draws no kind badge — the extension's label is the sync's alone.
export const AFileKeepsItsDownload: Story = {
  name: "A file upload keeps its Download, no kind badge",
  render: () => <AtShopeeDone />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("download-original")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("import-detail-kind")).toBeNull();
  },
};
