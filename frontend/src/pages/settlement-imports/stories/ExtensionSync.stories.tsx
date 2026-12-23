import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { settlementImports, teams } from "../../../../.storybook/fixtures";
import { EXTENSION_SYNC_IMPORT, settlementImportScenario } from "../../../../.storybook/settlementImportScenario";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";
import { SettlementImportsPage } from "../index";

// AN EXTENSION SYNC IN THE IMPORT LIST (the-extension-syncs-shopee-wallet-transactions, its *the record*): each sync
// from the extension is kept like an upload, so it is a row of the list — labelled "Extension sync" beside its
// transactions' days, opening its own page like any row; a file upload draws no such label. Made-up data
// (EXTENSION_SYNC_IMPORT, Toko Melati's Shopee shop).

const TEAM = teams.find((t) => t.id === 12n)!; // Toko Melati
const [fileUpload] = settlementImports;

const Routed = routedPage(
  [
    { path: "/settlement/imports", element: <SettlementImportsPage /> },
    marker("/settlement/imports/:fileId", "at-import-detail"),
  ],
  "/settlement/imports",
);

const meta = {
  title: "Pages/Selling/Settlement/Imports/ExtensionSync",
  component: SettlementImportsPage,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: [
    asTeam(TEAM.id),
    () => {
      settlementImportScenario.extensionSync = true;
    },
  ],
  render: () => <Routed />,
} satisfies Meta<typeof SettlementImportsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`import-row-${EXTENSION_SYNC_IMPORT.id}`, {}, { timeout: 3000 });
  return canvas;
}

export const LabelledExtensionSync: Story = {
  name: "Labelled Extension sync — a file upload is not",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const row = canvas.getByTestId(`import-row-${EXTENSION_SYNC_IMPORT.id}`);

    await waitFor(() => expect(within(row).getByTestId(`import-kind-${EXTENSION_SYNC_IMPORT.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(within(row).getByTestId(`import-kind-${EXTENSION_SYNC_IMPORT.id}`)).toHaveTextContent("Extension sync");
    await expect(row).toHaveTextContent("2026-09-28 – 2026-09-29");
    await expect(row.querySelector("a")).toBeNull();

    // A file upload's row keeps its look — no kind label.
    await expect(canvas.queryByTestId(`import-kind-${fileUpload!.id}`)).toBeNull();

    // The row opens its own page, as a file's does.
    await userEvent.click(row);
    await canvas.findByTestId("at-import-detail");
  },
};

export const OnAPhone: Story = {
  name: "On a phone — the label reads in its row",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`import-kind-${EXTENSION_SYNC_IMPORT.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};
