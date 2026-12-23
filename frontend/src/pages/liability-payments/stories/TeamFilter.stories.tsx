import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LiabilityPaymentSide, LiabilityPaymentStatus } from "../../../gen/warehouse/liability/v1/liability_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  GUDANG_PUSAT,
  KENANGA,
  PAGE_META,
  asGudangPusatOwner,
  inTheFrame,
  lastPaymentAsk,
  listed,
  onAPhone,
  openStatus,
  rowIds,
  search,
} from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// KEWAJIBAN ▸ PEMBAYARAN, FILTERED BY A TEAM (the-team-page-links-its-payments-to-pembayaran — owner: *"payment must have
// team filter"*). Beside the period, the shared TeamSelect over this team's pairs (every team it has a payment with is
// one of them): one team's payments, either side, asked of the SERVER (`counterparty_id`), written in the address
// (`?team=`) and kept across the two tabs and the status tabs. The team page's two waiting cards and its Buat Pembayaran
// open the page on it — `?tab=<mine|other>&status=waiting&team=<id>`.
//
//   | story                          | rule                                                                              |
//   | ------------------------------ | --------------------------------------------------------------------------------- |
//   | OpenedFromTheTeamPage          | the team page's link: the tab, Menunggu and the team, all read from the address  |
//   | TheOtherSideFromTheTeamPage    | *Menunggu persetujuan Anda*'s link — Pembayaran Tim Lain, its Terima on the row   |
//   | PickingATeam                   | the list offers this team's pairs; a pick narrows on the server and stays        |
//   | ClearingGoesBackToEveryTeam    | the field's ✕ — every team again, the address without `team`                      |
//   | Phone                          | the team in the Filter sheet, counted on its button                              |
//   | InIndonesian                   | *Semua tim* while none is picked                                                  |
//
// Toko Melati (12) reads by default — its pairs are Gudang Pusat (11), Toko Kenanga (13) and Gudang Cabang (14).

const FromTheTeamPage = inTheFrame(`/liability/payments?tab=mine&status=waiting&team=${GUDANG_PUSAT}`);
const TheirsFromTheTeamPage = inTheFrame(`/liability/payments?tab=other&status=waiting&team=12`);
const AtPayments = inTheFrame();
const OnAPhoneFiltered = onAPhone(`/liability/payments?team=${GUDANG_PUSAT}`);

const meta = {
  title: "Pages/Every Team/Liability/Payments/Team Filter",
  ...PAGE_META,
  render: () => <AtPayments />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const query = (canvasElement: HTMLElement) => Object.fromEntries(new URLSearchParams(search(canvasElement)));

/** The team the field shows — the name drawn over its input (its type badge beside it left out). */
const pickedTeam = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByTestId("liability-payments-filter-team"))
    .queryByTestId("team-select-selected")
    ?.querySelector("p")?.textContent ?? "";

/** Every row's team, by its link's words. */
const rowTeams = (canvasElement: HTMLElement) =>
  rowIds(canvasElement).map((id) => within(canvasElement).getByTestId(`liability-payments-team-${id}`).textContent);

/**
 * 01 · FROM THE TEAM PAGE — *Pembayaran saya menunggu* on Gudang Pusat's page lands here: Pembayaran Saya, Menunggu and
 * Gudang Pusat, each read from the address; the server is asked for that one team's waiting payments, and only 602 is.
 */
export const OpenedFromTheTeamPage: Story = {
  name: "From the team page — my waiting payments",
  render: () => <FromTheTeamPage />,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
    await expect(openStatus(canvasElement)).toBe("liability-payments-status-waiting");
    await waitFor(() => expect(pickedTeam(canvasElement)).toBe("Gudang Pusat"));
    await waitFor(() =>
      expect(lastPaymentAsk()).toMatchObject({
        counterpartyId: GUDANG_PUSAT,
        status: LiabilityPaymentStatus.RECORDED,
        side: LiabilityPaymentSide.PAID,
      }),
    );
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["602"]));
    await expect(query(canvasElement)).toEqual({ tab: "mine", status: "waiting", team: GUDANG_PUSAT.toString() });
    // The picked name is whole beside its type badge — never "Gudang…".
    const name = within(canvas.getByTestId("liability-payments-filter-team")).getByTestId("team-select-selected").querySelector("p")!;
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth + 1);
  },
};

/** 02 · *Menunggu persetujuan Anda* on Toko Melati's page, read by Gudang Pusat — Pembayaran Tim Lain, 602's Terima. */
export const TheOtherSideFromTheTeamPage: Story = {
  name: "From the team page — waiting for your accept",
  render: () => <TheirsFromTheTeamPage />,
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(canvas.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
    await expect(openStatus(canvasElement)).toBe("liability-payments-status-waiting");
    await waitFor(() => expect(pickedTeam(canvasElement)).toBe("Toko Melati"));
    await waitFor(() => expect(lastPaymentAsk()).toMatchObject({ counterpartyId: 12n, side: LiabilityPaymentSide.RECEIVED }));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["602"]));
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
  },
};

/**
 * 03 · PICKING A TEAM — the list offers Melati's three pairs; Toko Kenanga narrows both tabs to Kenanga's payments, on the
 * server, and stays in the address through a tab and a status tab.
 */
export const PickingATeam: Story = {
  name: "Picking a team",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(lastPaymentAsk()?.counterpartyId ?? 0n).toBe(0n);

    // Only this team's pairs — never every team of the system.
    const field = within(canvas.getByTestId("liability-payments-filter-team")).getByRole("combobox");
    await userEvent.click(field);
    await waitFor(() => expect(screen.getByTestId("team-select-option-SL-02")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("team-select-option-WH-01")).toBeInTheDocument();
    await expect(screen.getByTestId("team-select-option-WH-02")).toBeInTheDocument();
    await expect(screen.queryByTestId("team-select-option-SL-03")).toBeNull();
    await userEvent.click(screen.getByTestId("team-select-option-SL-02"));

    await waitFor(() => expect(lastPaymentAsk()).toMatchObject({ counterpartyId: KENANGA, side: LiabilityPaymentSide.PAID }));
    await waitFor(() => expect(query(canvasElement)).toEqual({ team: KENANGA.toString() }));
    await waitFor(() => expect(rowTeams(canvasElement).length).toBeGreaterThan(0));
    await expect(new Set(rowTeams(canvasElement))).toEqual(new Set(["Toko Kenanga"]));

    // The other tab and a status tab keep it.
    await userEvent.click(canvas.getByTestId("liability-payments-tab-other"));
    await waitFor(() => expect(lastPaymentAsk()).toMatchObject({ counterpartyId: KENANGA, side: LiabilityPaymentSide.RECEIVED }));
    await userEvent.click(canvas.getByTestId("liability-payments-status-accepted"));
    await waitFor(() => expect(lastPaymentAsk()).toMatchObject({ counterpartyId: KENANGA, status: LiabilityPaymentStatus.CONFIRMED }));
    await waitFor(() => expect(query(canvasElement)).toEqual({ team: KENANGA.toString(), tab: "other", status: "accepted" }));
    await expect(pickedTeam(canvasElement)).toBe("Toko Kenanga");
  },
};

/** 04 · CLEARING — the field's ✕ goes back to every team: the server asked for every pair, the address without `team`. */
export const ClearingGoesBackToEveryTeam: Story = {
  name: "Clearing goes back to every team",
  render: () => <FromTheTeamPage />,
  play: async ({ canvasElement }) => {
    await listed(canvasElement);
    await waitFor(() => expect(pickedTeam(canvasElement)).toBe("Gudang Pusat"));

    const clear = canvasElement.querySelector<HTMLElement>(
      "[data-testid='liability-payments-filter-team'] [data-part='clear-trigger']",
    )!;
    await userEvent.click(clear);

    await waitFor(() => expect(query(canvasElement)).toEqual({ tab: "mine", status: "waiting" }));
    await waitFor(() => expect(lastPaymentAsk()?.counterpartyId ?? 0n).toBe(0n));
    await expect(pickedTeam(canvasElement)).toBe("");
  },
};

/** 04b · AT 1024 beside the open sidebar — the header's controls wrap rather than cut: the team's name whole, nothing past the page. */
export const At1024: Story = {
  name: "At 1024",
  render: () => <FromTheTeamPage />,
  globals: { viewport: { value: "desktop1024" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await waitFor(() => expect(pickedTeam(canvasElement)).toBe("Gudang Pusat"));
    const name = within(canvas.getByTestId("liability-payments-filter-team")).getByTestId("team-select-selected").querySelector("p")!;
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth + 1);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
  },
};

/** 05 · A PHONE — the team sits in the Filter sheet beside the period, counted on the Filter button. */
export const Phone: Story = {
  name: "Phone · the team in the Filter sheet",
  render: () => <OnAPhoneFiltered />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.queryByTestId("liability-payments-filter-team")).toBeNull();
    await expect(canvas.getByTestId("liability-payments-filters-count")).toHaveTextContent("1");

    await userEvent.click(canvas.getByTestId("liability-payments-filters-open"));
    const sheet = await screen.findByTestId("liability-payments-filters-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const field = within(sheet).getByTestId("liability-payments-filter-team");
    await waitFor(() => expect(within(field).getByTestId("team-select-selected")).toHaveTextContent("Gudang Pusat"));
  },
};

/** 06 · IN INDONESIAN — *Semua tim* while no team is picked. */
export const InIndonesian: Story = {
  name: "In Indonesian",
  globals: { ...testsAt("desktop1440"), locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const input = within(canvas.getByTestId("liability-payments-filter-team")).getByRole("combobox");
    await expect(input).toHaveAttribute("placeholder", "Semua tim");
  },
};
