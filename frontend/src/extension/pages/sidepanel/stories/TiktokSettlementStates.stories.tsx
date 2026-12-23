import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { scene, serviceWorker, withServiceWorker } from "./tiktokKit";
import { PAGE_URL, SETTLED, answerByTab, listAsks, listed, openPenyelesaian, rowId, rowIds } from "./tiktokSettlementKit";
import type { Lng } from "./tiktokSettlementKit";

// PENYELESAIAN ON A TIKTOK SHOP TAB — ITS STATES (the-panel-also-reads-tiktok-shop, step 5 — #311): no rows, Seller
// Center refusing (the failure and *Coba Lagi*), not signed in to Seller Center, and signed out of the warehouse — the
// list still reads, as it reads Seller Center only. The list and a row's detail: TiktokSettlement.stories.tsx; the fakes
// and the rows: ./tiktokKit.tsx, ./tiktokSettlementKit.ts. MADE-UP rows only. 400px, English and Indonesian.

const meta = {
  title: "Extension/Side Panel/TikTok Settlement States",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: PAGE_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker([]);
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "No transactions over the period",
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement-empty")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-tiktok-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.empty.title", { lng: "en" }));
    await expect(canvas.queryByTestId("swx-tiktok-settlement-count")).toBeNull();
    await expect(canvas.queryByTestId("swx-tiktok-settlement-more")).toBeNull();
    await expect(listAsks()).toHaveLength(1);
  },
};

async function failsThenRetry(canvasElement: HTMLElement, lng: Lng) {
  // Seller Center refuses the first read; Coba Lagi reads once more, and that one answers.
  scene.statement = (_run, n) => (n === 1 ? { signedIn: true, given: false, code: 98001001, message: "busy" } : listed(SETTLED, 3));
  const canvas = await openPenyelesaian(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement-failed")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tiktok-settlement-failed")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.failed.title", { lng }));
  await expect(canvas.getByTestId("swx-tiktok-settlement-retry")).toHaveTextContent(i18n.t("swx:panel.list.failed.retry", { lng }));
  await expect(listAsks()).toHaveLength(1);

  await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-retry"));
  await waitFor(() => expect(rowIds(canvas)).toEqual([rowId(1), rowId(2), rowId(3)]), { timeout: 5000 });
  await expect(listAsks()).toHaveLength(2);
  await expect(canvas.queryByTestId("swx-tiktok-settlement-failed")).toBeNull();
}

export const FailedThenRetry: Story = {
  name: "Seller Center refuses — the failure, then Coba Lagi",
  play: async ({ canvasElement }) => {
    await failsThenRetry(canvasElement, "en");
  },
};

export const FailedThenRetryId: Story = {
  name: "Seller Center refuses (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await failsThenRetry(canvasElement, "id");
  },
};

export const NotSignedInToSellerCenter: Story = {
  name: "Not signed in to Seller Center",
  play: async ({ canvasElement }) => {
    scene.statement = () => ({ signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" });
    const canvas = await openPenyelesaian(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement-not-signed-in")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-tiktok-settlement-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.tiktok.list.notSignedIn.title", { lng: "en" }));
    await expect(canvas.getByTestId("swx-tiktok-settlement-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.notSignedIn", { lng: "en" }));
    await expect(canvas.queryByTestId("swx-tiktok-settlement-retry")).toBeNull();
  },
};

export const SignedOutOfWarehouse: Story = {
  name: "Signed out of the warehouse — the list still reads Seller Center",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    answerByTab();
    const canvas = await openPenyelesaian(canvasElement);

    // Pesanan is the login; Penyelesaian reads Seller Center only, so it lists as signed in.
    await waitFor(() => expect(rowIds(canvas)).toEqual([rowId(1), rowId(2), rowId(3)]), { timeout: 5000 });
    await expect(listAsks()).toHaveLength(1);
    await userEvent.click(canvas.getByTestId("swx-tab-order"));
    await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
  },
};
