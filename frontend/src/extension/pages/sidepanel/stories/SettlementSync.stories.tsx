import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { sessionScenario } from "../../../../../.storybook/sessionScenario";
import { rpcError } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { Role } from "../../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../../lib/userEventStory";
import { EXTENSION_TEAM_KEY } from "../../../team";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { WALLET_URL, openPenyelesaian, part, serviceWorker, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";
import { PAGE_1, S, STATE_READ_FAULT, sellerCentreWithSync, settlement, settling } from "./walletSyncKit";

// PENYELESAIAN — WHERE EACH ROW STANDS IN OUR SETTLEMENT, AND THE SHOP IT SYNCS INTO (the-extension-syncs-shopee-wallet-
// transactions): the live panel on the wallet page, its rows read through the service worker's routes over a fake
// Seller Centre tab (./settlementKit.tsx), our settlement the importer fake (./walletSyncKit.ts — ShopeeWalletSyncState
// and ShopeeWalletSync on the app's own importer client, every request recorded). Here: the marks of each kind, read
// once per page of rows for the picked shop; the shop the tab opens on; no shop picked; a state read that fails (#284);
// signed out of the warehouse; a person who may not sync. The sync itself: SettlementSyncMove.stories.tsx. 400px,
// English and Indonesian. MADE-UP transactions, orders and shops only — this repo is public.

/** Our settlement says of the rows what the kit's `MARKED` says (./walletSyncKit.ts; the rest syncable). */
const MARKED = settling();

const meta = {
  title: "Extension/Side Panel/Penyelesaian Sync",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: WALLET_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(sellerCentreWithSync);
    const restore = MARKED();
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => {
      restore();
      warn.mockRestore();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });
const mark = (canvas: Canvas, id: string) => canvas.queryByTestId(`swx-settlement-row-${id}-sync-state`);
const check = (canvas: Canvas, id: string) => canvas.queryByTestId(`swx-settlement-row-${id}-check`);

// ── The marks, for the shop the tab opens on ─────────────────────────────────────────────────────────────────────

async function marksOfEachKind(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  const t = tr(lng);

  // It opens on the team's only Shopee shop the person may write on.
  await waitFor(() => expect(within(canvas.getByTestId("swx-settlement-sync-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
    timeout: 5000,
  });
  await expect(canvas.queryByTestId("swx-settlement-sync-pick-shop")).toBeNull();

  // ONE state read for page 1's rows, for the panel's team and that shop.
  await waitFor(() => expect(mark(canvas, S.s2)).toBeVisible(), { timeout: 5000 });
  await expect(settlement.stateAsks).toEqual([{ teamId: 12n, shopId: 21n, ids: PAGE_1.map((row) => row.transaction_id) }]);

  // A mark per kind, in the panel's words; none on a syncable row.
  await expect(mark(canvas, S.s2)).toHaveAttribute("data-state", "synced");
  await expect(mark(canvas, S.s2)).toHaveTextContent(t("swx:panel.sync.state.synced"));
  await expect(mark(canvas, S.s3)).toHaveAttribute("data-state", "before_file_line");
  await expect(mark(canvas, S.s3)).toHaveTextContent(t("swx:panel.sync.state.beforeFileLine"));
  await expect(mark(canvas, S.s4)).toHaveAttribute("data-state", "not_mapped");
  await expect(mark(canvas, S.s4)).toHaveTextContent(t("swx:panel.sync.state.notMapped"));
  await expect(mark(canvas, S.s5)).toHaveAttribute("data-state", "skipped");
  await expect(mark(canvas, S.s5)).toHaveTextContent(t("swx:panel.sync.state.skipped"));
  for (const id of [S.s1, S.s6, S.s7, S.s10]) {
    await expect(mark(canvas, id)).toBeNull();
  }

  // A checkbox on each syncable row only — and the bar over the rows: Pilih semua (4), Sinkronkan (0) held.
  for (const id of [S.s1, S.s6, S.s7, S.s10]) {
    await expect(check(canvas, id)).toBeVisible();
  }
  for (const id of [S.s2, S.s3, S.s4, S.s5]) {
    await expect(check(canvas, id)).toBeNull();
  }
  await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveTextContent(t("swx:panel.sync.all", { n: 4 }));
  await expect(canvas.getByTestId("swx-settlement-sync")).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 0 }));
  await expect(canvas.getByTestId("swx-settlement-sync")).toBeDisabled();
  await expect(canvas.getByTestId("swx-settlement-sync-bar").getBoundingClientRect().bottom).toBeLessThanOrEqual(
    canvas.getByTestId("swx-settlement-rows").getBoundingClientRect().top,
  );
  // Nothing synced by reading.
  await expect(settlement.syncs).toEqual([]);

  return canvas;
}

export const MarksOfEachKind: Story = {
  name: "Marks — in San, before the file line, not mapped, not recorded; a checkbox on each syncable row",
  play: async ({ canvasElement }) => {
    const canvas = await marksOfEachKind(canvasElement, "en");

    // Muat Lagi: ONE more state read, for page 2's rows only — page 1 is not asked again.
    await userEvent.click(canvas.getByTestId("swx-settlement-more"));
    await waitFor(() => expect(mark(canvas, S.s9)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
    await expect(settlement.stateAsks).toHaveLength(2);
    await expect(settlement.stateAsks[1]).toEqual({ teamId: 12n, shopId: 21n, ids: [S.s8, S.s9] });
    await expect(check(canvas, S.s8)).toBeVisible();
    await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveTextContent("Select all (5)");
  },
};

export const MarksOfEachKindId: Story = {
  name: "Marks — each kind (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await marksOfEachKind(canvasElement, "id");

    await expect(mark(canvas, S.s2)).toHaveTextContent("Sudah di San");
    await expect(mark(canvas, S.s3)).toHaveTextContent("Sudah lewat impor file");
    await expect(mark(canvas, S.s4)).toHaveTextContent("Belum dipetakan");
    await expect(mark(canvas, S.s5)).toHaveTextContent("Tidak dicatat");
    await expect(canvas.getByTestId("swx-settlement-sync")).toHaveTextContent("Sinkronkan (0)");
  },
};

// ── No shop picked ───────────────────────────────────────────────────────────────────────────────────────────────

/** The panel's team is Toko Kenanga (13), which has no Shopee shop: nothing picked — a hint, no mark, no checkbox, no
 *  bar, no read; a row's own Sinkronkan held, with its hint. */
async function noShopPicked(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-pick-shop")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-sync-pick-shop")).toHaveTextContent(t("swx:panel.sync.pickShopHint"));
  await expect(canvas.getByTestId("swx-settlement-sync-shop")).toHaveAttribute("data-shop-id", "0");
  // The picker's own placeholder speaks the panel's language (#291): the app's words, Shopee named by marketplaceLabel.
  await waitFor(
    () =>
      expect(within(canvas.getByTestId("swx-settlement-sync-shop")).getByRole("combobox")).toHaveAttribute(
        "placeholder",
        t("shops.select.noneOnMarketplace", { marketplace: "Shopee" }),
      ),
    { timeout: 5000 },
  );
  await waitFor(() => expect(part(canvas, S.s1)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-settlement-sync-bar")).toBeNull();
  for (const id of [S.s1, S.s2, S.s3, S.s4, S.s5, S.s6, S.s7, S.s10]) {
    await expect(check(canvas, id)).toBeNull();
    await expect(mark(canvas, id)).toBeNull();
  }

  await userEvent.click(part(canvas, S.s1, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeDisabled();
  await expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}-hint`)).toHaveTextContent(t("swx:panel.sync.pickShopFirst"));
  await expect(settlement.stateAsks).toEqual([]);
  await expect(settlement.syncs).toEqual([]);

  return canvas;
}

const onKenanga = () => {
  window.localStorage.setItem(EXTENSION_TEAM_KEY, "13");
};

export const NoShopPicked: Story = {
  name: "No shop picked — a hint, nothing marked or offered, Sinkronkan held",
  beforeEach: onKenanga,
  play: async ({ canvasElement }) => {
    const canvas = await noShopPicked(canvasElement, "en");

    await expect(within(canvas.getByTestId("swx-settlement-sync-shop")).getByRole("combobox")).toHaveAttribute(
      "placeholder",
      "No Shopee shops",
    );
  },
};

export const NoShopPickedId: Story = {
  name: "No shop picked (id)",
  beforeEach: onKenanga,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await noShopPicked(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-sync-pick-shop")).toHaveTextContent("Pilih toko Shopee");
    await expect(within(canvas.getByTestId("swx-settlement-sync-shop")).getByRole("combobox")).toHaveAttribute(
      "placeholder",
      "Tidak ada toko Shopee",
    );
  },
};

// ── The state read fails ─────────────────────────────────────────────────────────────────────────────────────────

/** The first state read fails (the server's database behind — the owner's "button singkronkan not showed"): under the
 *  picker the alert says so, with the app's words for the error and Coba lagi; no mark, no checkbox, no bar; S1's own
 *  Sinkronkan held, saying the same. Coba lagi → ONE more read, which answers → the marks and checkboxes come. */
async function stateReadFails(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-state-failed")).toBeVisible(), { timeout: 5000 });
  const alert = canvas.getByTestId("swx-settlement-sync-state-failed");
  await expect(alert).toHaveTextContent(t("swx:panel.sync.stateFailed"));
  await expect(canvas.getByTestId("swx-settlement-sync-state-failed-error")).toHaveTextContent(rpcError(STATE_READ_FAULT()));
  await expect(alert).not.toHaveTextContent("the sync state table is not there yet");
  await expect(canvas.getByTestId("swx-settlement-sync-state-retry")).toHaveTextContent(t("swx:panel.sync.stateRetry"));
  await expect(canvas.getByTestId("swx-settlement-sync-shop")).toHaveAttribute("data-shop-id", "21");
  // Under the picker, above the rows.
  await expect(alert.getBoundingClientRect().top).toBeGreaterThanOrEqual(canvas.getByTestId("swx-settlement-sync-shop").getBoundingClientRect().bottom);
  await expect(alert.getBoundingClientRect().bottom).toBeLessThanOrEqual(canvas.getByTestId("swx-settlement-rows").getBoundingClientRect().top);

  await expect(canvas.queryByTestId("swx-settlement-sync-bar")).toBeNull();
  for (const id of [S.s1, S.s2, S.s3, S.s4, S.s5, S.s6, S.s7, S.s10]) {
    await expect(check(canvas, id)).toBeNull();
    await expect(mark(canvas, id)).toBeNull();
  }
  await userEvent.click(part(canvas, S.s1, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeDisabled();
  await expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}-hint`)).toHaveTextContent(t("swx:panel.sync.stateFailed"));
  await expect(settlement.stateAsks).toEqual([{ teamId: 12n, shopId: 21n, ids: PAGE_1.map((row) => row.transaction_id) }]);

  // Coba lagi: the same read once more — it answers.
  await userEvent.click(canvas.getByTestId("swx-settlement-sync-state-retry"));
  await waitFor(() => expect(mark(canvas, S.s2)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
  await expect(settlement.stateAsks).toHaveLength(2);
  await expect(settlement.stateAsks[1]).toEqual(settlement.stateAsks[0]);
  await expect(canvas.queryByTestId("swx-settlement-sync-state-failed")).toBeNull();
  for (const id of [S.s1, S.s6, S.s7, S.s10]) {
    await expect(check(canvas, id)).toBeVisible();
  }
  await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveTextContent(t("swx:panel.sync.all", { n: 4 }));
  await expect(canvas.getByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeEnabled();
  await expect(canvas.queryByTestId(`swx-settlement-sync-one-${S.s1}-hint`)).toBeNull();
  await expect(settlement.syncs).toEqual([]);

  return canvas;
}

const firstStateReadFails = () => {
  settlement.stateFailsOn = [1];
};

export const StateReadFails: Story = {
  name: "The state read fails — said under the picker, nothing offered; Try again → the marks",
  beforeEach: firstStateReadFails,
  play: async ({ canvasElement }) => {
    await stateReadFails(canvasElement, "en");
  },
};

export const StateReadFailsId: Story = {
  name: "The state read fails (id)",
  beforeEach: firstStateReadFails,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await stateReadFails(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-sync")).toHaveTextContent("Sinkronkan (0)");
  },
};

// ── Signed out of the warehouse; a person who may not sync ───────────────────────────────────────────────────────

/** Signed out: Pesanan is the login, Penyelesaian lists as before — one line says where to sign in; no shop, no mark,
 *  no checkbox, no read of ours. */
async function signedOut(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(part(canvas, S.s1)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-sync-signed-out")).toHaveTextContent(t("swx:panel.sync.signedOut"));
  await expect(canvas.queryByTestId("swx-settlement-sync-shop")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-sync-bar")).toBeNull();
  await expect(check(canvas, S.s1)).toBeNull();
  await expect(mark(canvas, S.s2)).toBeNull();
  await userEvent.click(part(canvas, S.s1, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`swx-settlement-detail-${S.s1}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeNull();
  await expect(settlement.stateAsks).toEqual([]);

  return canvas;
}

export const SignedOut: Story = {
  name: "Signed out of the warehouse — the list as before, one line, no sync",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOut(canvasElement, "en");
  },
};

export const SignedOutId: Story = {
  name: "Signed out of the warehouse (id)",
  beforeEach: () => {
    extensionSession(false);
  },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await signedOut(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-sync-signed-out")).toHaveTextContent("Masuk ke San Warehouse");
  },
};

export const MayNotSync: Story = {
  name: "A warehouse role — none of the sync: no shop, no hint, no mark, no read",
  beforeEach: () => {
    // The memberships answer this role in both selling teams: not one the importer lets sync.
    sessionScenario.role = Role.WAREHOUSE_ADMIN;
  },
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);

    await waitFor(() => expect(part(canvas, S.s1)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("swx-settlement-sync-shop")).toBeNull();
    await expect(canvas.queryByTestId("swx-settlement-sync-pick-shop")).toBeNull();
    await expect(canvas.queryByTestId("swx-settlement-sync-signed-out")).toBeNull();
    await expect(canvas.queryByTestId("swx-settlement-sync-bar")).toBeNull();
    await expect(check(canvas, S.s1)).toBeNull();
    await userEvent.click(part(canvas, S.s1, "-toggle"));
    await waitFor(() => expect(canvas.getByTestId(`swx-settlement-detail-${S.s1}`)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeNull();
    await expect(settlement.stateAsks).toEqual([]);
  },
};
