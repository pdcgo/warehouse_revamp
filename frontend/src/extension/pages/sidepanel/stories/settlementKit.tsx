import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import type { Decorator } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../../lib/userEventStory";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import type { WalletTransaction } from "../../../shopee/settlement";
import { readShopeeWalletPage } from "../../../shopee/settlementReader";
import type { ShopeeWalletPageAnswer, ShopeeWalletPageRun } from "../../../shopee/settlementReader";

// THE PENYELESAIAN STORIES' SHARED FAKES (penyelesaian-lists-shopees-income — Seller Centre's wallet, *Saldo Saya*):
// the live panel's tab reads through the SAME routes the service worker serves (`servedRoutes` —
// ShopeeSettlementService.ExtractSettlementList) over a fake Seller Centre tab already open, whose wallet reader answers
// MADE-UP transactions in the reader's own shape. `scene.runs` records each read the tab was asked; `scene.answer` is
// how the tab answers (each story file resets it to its own default in `beforeEach`, a story may swap it). Used by
// Settlement.stories.tsx (the list) and SettlementDetail.stories.tsx (a transaction's words and detail). Made-up
// values only — this repo is public.

export const WALLET_URL = "https://seller.shopee.co.id/portal/finance/wallet/shopeepay";

/** 2 Dec 2026 — the made-up transactions' times, an hour apart, newest first. */
export const at = (hour: number) => Date.UTC(2026, 11, 2, hour, 15) / 1000;

/** One made-up transaction, as the wallet reader hands it back. Money in PLAIN rupiah. */
export function tx(id: string, type: number, moneyFlow: 2 | 3, amount: number, time: number, over: Partial<WalletTransaction> = {}): WalletTransaction {
  return { transaction_id: id, transaction_type: type, money_flow: moneyFlow, amount, create_time: time, comment: "", ...over };
}

type Answer = (run: ShopeeWalletPageRun) => ShopeeWalletPageAnswer;

/** The story's service worker: its transport, every wallet read the tab was asked, and how the tab answers. */
export const scene = {
  transport: undefined as Transport | undefined,
  runs: [] as ShopeeWalletPageRun[],
  answer: (() => ({ signedIn: true, given: true, transactions: [], nextCursor: "", hasMore: false })) as Answer,
};

/** A fresh service worker for a story: no reads yet, the tab answering `answer`. */
export function serviceWorker(answer: Answer): void {
  scene.runs = [];
  scene.answer = answer;

  // A Seller Centre tab already open (tab 9): ExtractSettlementList reads there, opening and closing nothing.
  const tabs: BackgroundTabs = {
    open: async () => {
      throw new Error("the story's Seller Centre tab is open — nothing is opened");
    },
    find: async () => 9,
    loaded: async () => WALLET_URL,
    run: async <A, T>(_tabId: number, reader: (arg: A) => T | Promise<T>, arg: A) => {
      if (reader !== (readShopeeWalletPage as unknown)) {
        throw new Error("only the wallet is read in these stories");
      }
      const run = arg as unknown as ShopeeWalletPageRun;
      scene.runs.push(run);

      return scene.answer(run) as T;
    },
    close: async () => {},
  };

  scene.transport = createRouterTransport(servedRoutes(tabs));
}

export const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

export type Lng = "en" | "id";

/** The panel up on Pesanan, then Penyelesaian picked. */
export async function openPenyelesaian(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement")).toBeVisible(), { timeout: 5000 });

  return canvas;
}

/** A row's own part, by Shopee's transaction id. */
export const part = (canvas: ReturnType<typeof within>, id: string, suffix = "") => canvas.getByTestId(`swx-settlement-row-${id}${suffix}`);

/** The rows on screen, by transaction id, in order. */
export const rowIds = (canvas: ReturnType<typeof within>) =>
  [...canvas.getByTestId("swx-settlement-rows").children].map((el) => el.getAttribute("data-testid")?.replace("swx-settlement-row-", ""));
