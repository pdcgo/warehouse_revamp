import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { SEED_LOG, settledThenReopenedForStory } from "../../../../.storybook/restockResolutionScenario";
import { TAG } from "../../../../.storybook/restockTagKit";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { restockAsCreatedBatchForStory } from "../../../../.storybook/restockStub";
import { RestockResolutionType } from "../../../gen/warehouse/inventory/v1/restock_resolution_pb";
import {
  DESKTOP,
  PHONE,
  SELLING_META,
  pickRecord,
  recordMenu,
  resolutionCalls,
  resolutionTypes,
  sellingAt,
} from "../../../features/restockResolution/storyKit";
import { layerTakesTheFocus, menuDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { atThePhonesFoot } from "../../../components/chrome/phoneFootStory";
import { userEvent } from "../../../lib/userEventStory";

// RESTOCK SELLING DETAIL · RESOLUSI (backlog #101, live since the-restock-resolutions-prototype-is-accepted). A problem
// restock — Diterima with *Barang kurang* / *Barang rusak* — and a Hilang one carry a Resolusi section under the products:
// its rows (type, the refund's amount and account, the parcel a return or a reshipping rides and its step, the note, who
// and when), *Catat Resolusi* (Refund · Retur ke Supplier · Kirim Ulang — a Hilang restock has no Retur) and *Tandai
// Selesai*, which takes the problem tags off (a-restock-problem-is-settled-by-resolution-rows + every 🔄). A settled
// restock keeps *Catat Resolusi* and stays settled (🔄 A). The Riwayat carries REAL rows — one per resolution, per settle,
// per reopen (the owner's 🔄 A). The stub transport plays the server (.storybook/restockResolutionScenario.ts, seeded by
// the kit with the accepted prototype's rows).

const At503 = sellingAt("/inventories/restock/503");
const At504 = sellingAt("/inventories/restock/504");
const At501 = sellingAt("/inventories/restock/501");

const meta = {
  title: "Pages/Selling/Inventories/Restock/Detail/Resolutions",
  component: At503,
  ...SELLING_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function section(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-detail-page", {}, { timeout: 4000 });
  // A phone's Resolusi is a tab — picked first.
  const tab = await canvas.findByTestId("restock-detail-tab-resolutions", {}, { timeout: 500 }).catch(() => null);
  if (tab) await userEvent.click(tab);
  const box = await canvas.findByTestId("restock-detail-resolutions-section", {}, { timeout: 4000 });
  return { canvas, box: within(box) };
}

const chips = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid='restock-tags'] [data-tag-type]")].map((el) => el.getAttribute("data-testid"));

/** The Riwayat's rows of one kind, in the trail's order. */
const trailOf = (canvasElement: HTMLElement, kind: string) =>
  [...canvasElement.querySelectorAll(`[data-testid^='restock-timeline-'][data-kind='${kind}']`)] as HTMLElement[];

/**
 * A PROBLEM RESTOCK'S RESOLUSI — under the products, its own nav item: a timeline over its two buttons
 * (the-resolutions-are-a-timeline-over-their-buttons), the newest first (a-timeline-reads-newest-first) — 503's reshipping
 * (the inbound parcel #901, Dalam Perjalanan, 2 pcs) over its refund (the note, then Rp 65.000 into BCA Operasional as the
 * account's identity card — a-timelines-transaction-is-an-identity-card-under-its-note); *Catat Resolusi* and *Tandai
 * Selesai*; the problem tags still on; each row also a row of the Riwayat, carrying the same card.
 */
export const AProblemRestocksResolutions: Story = {
  name: "Problem restock — its resolutions",
  play: async ({ canvasElement }) => {
    const { canvas, box } = await section(canvasElement);
    await expect(canvas.getByTestId("section-nav-resolutions")).toHaveTextContent("Resolutions");
    const order = [...canvasElement.querySelectorAll("[id^='restock-section-']")].map((el) => el.id);
    await expect(order.indexOf("restock-section-resolutions")).toBe(order.indexOf("restock-section-products") + 1);

    await expect(resolutionTypes(canvasElement)).toEqual(["RESHIPPING", "REFUND"]);
    await waitFor(() => expect(box.getByTestId("resolution-row-1-refund-account")).toHaveTextContent("BCA Operasional"));
    await expect(box.getByTestId("resolution-row-1-refund-amount")).toHaveTextContent("Rp 65.000");
    await expect(box.getByTestId("resolution-row-1-note")).toHaveTextContent("Supplier transfer untuk 1 karung yang kurang");
    // The note first, the card under it, both in the row's grey card.
    const card = box.getByTestId("resolution-row-1-card");
    await expect(card).toContainElement(box.getByTestId("resolution-row-1-refund"));
    await expect(box.getByTestId("resolution-row-1-refund").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      box.getByTestId("resolution-row-1-note").getBoundingClientRect().bottom,
    );
    await waitFor(() => expect(box.getByTestId("resolution-row-2-parcel-link")).toHaveTextContent("Reshipping #901"));
    await expect(within(box.getByTestId("resolution-row-2-parcel")).getByTestId("inbound-status-on_the_way")).toBeVisible();
    await expect(box.getByTestId("resolution-row-2-parcel-units")).toHaveTextContent("2 pcs");
    await expect(box.getByTestId("resolution-record")).toHaveTextContent("Record Resolution");
    await expect(box.getByTestId("resolution-settle")).toHaveTextContent("Mark Settled");

    await expect(chips(canvasElement)).toEqual(expect.arrayContaining([`restock-tag-${TAG.missing}`, `restock-tag-${TAG.broken}`]));
    // The Riwayat — the server's rows, one per resolution, each naming its row.
    const refundRow = canvas.getByTestId(`restock-timeline-${SEED_LOG.resolution(1n)}`);
    await expect(refundRow).toHaveAttribute("data-kind", "resolution");
    await expect(refundRow).toHaveTextContent("Resolution recorded");
    await waitFor(() => expect(refundRow).toHaveTextContent("BCA Operasional"));
    await expect(refundRow).toHaveTextContent("Rp 65.000");
    await expect(canvas.getByTestId(`restock-timeline-${SEED_LOG.resolution(2n)}`)).toHaveTextContent("Reshipping #901");

    // Turned over by the toggle at the title's right, the oldest first (a-timeline-reads-newest-first).
    const sort = canvas.getByTestId("restock-detail-resolutions-sort");
    await expect(sort).toHaveAttribute("data-order", "newest");
    await userEvent.click(sort);
    await waitFor(() => expect(resolutionTypes(canvasElement)).toEqual(["REFUND", "RESHIPPING"]));
  },
};

/**
 * CATAT RESOLUSI → REFUND — the menu offers all three on a received restock; the refund asks its amount and the account,
 * opening on the restock's own paying account (BCA Operasional); recorded, it is a row and a Riwayat row.
 */
export const RecordARefund: Story = {
  name: "Record — a refund (amount + account)",
  parameters: { resolutionSeed: "empty" },
  play: async ({ canvasElement }) => {
    const { canvas, box } = await section(canvasElement);
    await expect(box.getByTestId("resolution-empty")).toHaveTextContent("No resolution yet");
    await expect(await recordMenu(canvas)).toEqual(["resolution-record-refund", "resolution-record-return", "resolution-record-reshipping"]);
    await pickRecord("refund");

    const dialogEl = await screen.findByTestId("resolution-refund-dialog", {}, { timeout: 3000 });
    const dialog = within(dialogEl);
    await waitFor(() => expect(dialog.getByTestId("resolution-refund-account")).toHaveValue("BCA Operasional"));
    const confirm = screen.getByTestId("confirm-action");
    await expect(confirm).toBeDisabled();
    // Typed once the dialog's trap has put its first focus — in a frame after it opens; keys typed before land where it
    // puts it (#422's shape): that frame first, then the clock — and the confirm read once the page has drawn what was
    // typed (#437).
    await layerTakesTheFocus(dialogEl.closest<HTMLElement>('[data-part="content"]') ?? dialogEl);
    await fillIn(dialog.getByTestId("resolution-refund-amount"), "65000");
    await fillIn(dialog.getByTestId("resolution-refund-note"), "Transfer dari supplier");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);

    await waitFor(() => expect(box.getByTestId("resolution-row-101-refund-account")).toHaveTextContent("BCA Operasional"));
    await expect(box.getByTestId("resolution-row-101-refund-amount")).toHaveTextContent("Rp 65.000");
    const calls = resolutionCalls();
    await expect(calls.map((c) => c.rpc)).toEqual(["RestockResolutionCreate"]);
    await expect(calls[0]!.req).toMatchObject({
      teamId: 12n,
      restockId: 503n,
      type: RestockResolutionType.REFUND,
      note: "Transfer dari supplier",
      refundAmount: 65000,
      financeAccountId: 1301n,
    });
    await waitFor(() => expect(trailOf(canvasElement, "resolution")).toHaveLength(1));
  },
};

/** RETUR — opens the live Paket Baru as *Retur ke Supplier*: restock 503 given, not asked, with no kind to pick. */
export const ReturnOpensPaketBaru: Story = {
  name: "Record — a return opens Paket Baru on the restock",
  parameters: { resolutionSeed: "empty" },
  play: async ({ canvasElement }) => {
    const { canvas } = await section(canvasElement);
    await recordMenu(canvas);
    await pickRecord("return");

    const form = await canvas.findByTestId("custom-shipment-form", {}, { timeout: 4000 });
    await expect(within(form).getByTestId("custom-shipment-form-return")).toHaveTextContent("Restock #503");
    await expect(within(form).getByTestId("custom-shipment-form-title")).toHaveTextContent("Return to Supplier");
    await expect(within(form).queryByTestId("custom-shipment-form-kind")).toBeNull();
    await waitFor(() => expect(within(form).getByTestId("custom-shipment-form-name")).toHaveValue("PT Sumber Makmur"), { timeout: 4000 });
  },
};

/** KIRIM ULANG — opens its own form under the restock (the inbound parcel's lines, courier, resi, warehouse). */
export const ReshippingOpensItsForm: Story = {
  name: "Record — a reshipping opens its form",
  play: async ({ canvasElement }) => {
    const { canvas } = await section(canvasElement);
    await recordMenu(canvas);
    await pickRecord("reshipping");
    const form = within(await canvas.findByTestId("reshipping-form", {}, { timeout: 4000 }));
    await expect(form.getByTestId("reshipping-back")).toHaveAccessibleName("Back to Restock #503");
  },
};

/**
 * TANDAI SELESAI — the confirm names the restock, what was recorded and what settling does — the tags that come off, the
 * problem list it leaves, that a later resolution can still be recorded — and warns that the reshipping on its way is
 * still counted in (the-settle-dialog-says-what-it-does); confirmed, the restock reads *Selesai*
 * (title badge, the section's line), *Barang kurang* / *Barang rusak* are off the tag box, the Riwayat says it — and
 * *Catat Resolusi* STAYS (🔄 A: a late refund still lands; the restock stays settled); only *Tandai Selesai* goes.
 */
export const MarkSettled: Story = {
  name: "Mark settled — the problem tags come off, Catat Resolusi stays",
  play: async ({ canvasElement }) => {
    const { canvas, box } = await section(canvasElement);
    await waitFor(() => expect(chips(canvasElement)).toContain(`restock-tag-${TAG.missing}`));
    await userEvent.click(box.getByTestId("resolution-settle"));
    const dialog = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    await expect(dialog).toHaveTextContent("Mark Restock #503 Settled?");
    await expect(within(dialog).getByTestId("resolution-settle-identity")).toHaveTextContent("SCP5544332211");
    await expect(within(dialog).getByTestId("resolution-settle-kind-refund")).toHaveTextContent("Rp 65.000");
    await expect(within(dialog).getByTestId("resolution-settle-kind-reshipping")).toBeVisible();
    const effects = within(dialog).getByTestId("resolution-settle-effects");
    await expect(within(effects).getByTestId(`resolution-settle-tag-${TAG.missing}`)).toHaveTextContent("Barang kurang");
    await expect(within(effects).getByTestId(`resolution-settle-tag-${TAG.broken}`)).toHaveTextContent("Barang rusak");
    await expect(effects).toHaveTextContent("The restock leaves the problem list");
    await expect(effects).toHaveTextContent("Later resolutions can still be recorded");
    await waitFor(() => expect(within(dialog).getByTestId("resolution-settle-open")).toHaveTextContent("1 reshipping is still on its way"));
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await expect(await box.findByTestId("resolution-settled", {}, { timeout: 3000 })).toHaveTextContent(/^Settled\s*by Ani Rahayu · /);
    await expect(canvas.getByTestId("restock-detail-settled")).toHaveTextContent("Settled");
    await expect(box.getByTestId("resolution-record")).toBeVisible();
    await expect(box.queryByTestId("resolution-settle")).toBeNull();
    await waitFor(() => expect(chips(canvasElement)).toEqual([`restock-tag-${TAG.retur}`]));
    await waitFor(() => expect(trailOf(canvasElement, "settled")).toHaveLength(1));
    await expect(trailOf(canvasElement, "settled")[0]).toHaveTextContent("Marked settled");
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["RestockRequestSettle"]);
    await expect(resolutionCalls()[0]!.req).toMatchObject({ teamId: 12n, requestId: 503n });
  },
};

/** SETTLED WITH NONE — allowed, the confirm says so (the supplier may refuse; the seller decides it is done). */
export const SettleWithNone: Story = {
  name: "Mark settled — with no resolution, said",
  parameters: { resolutionSeed: "empty" },
  play: async ({ canvasElement }) => {
    const { box } = await section(canvasElement);
    await userEvent.click(box.getByTestId("resolution-settle"));
    const dialog = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    await expect(within(dialog).getByTestId("resolution-settle-none")).toHaveTextContent("No resolution recorded");
    await expect(within(dialog).getByTestId("resolution-settle-none")).toHaveTextContent("This restock is settled with none.");
    await expect(within(dialog).queryByTestId("resolution-settle-recorded")).toBeNull();
  },
};

/**
 * THE RIWAYAT — SETTLED, REOPENED (the owner's 🔄 A): 503 was marked settled, then its reshipping #901 was counted in 1
 * short — the server lifted the mark and wrote the REOPENED row (the counting warehouse member, the parcel, what was
 * short). Both rows stay; the restock reads open again (*Tandai Selesai* back).
 */
export const SettledThenReopened: Story = {
  name: "Riwayat — settled, then reopened by a short reshipping",
  beforeEach: () => {
    settledThenReopenedForStory();
  },
  play: async ({ canvasElement }) => {
    const { box } = await section(canvasElement);
    await expect(trailOf(canvasElement, "settled")).toHaveLength(1);
    const reopened = trailOf(canvasElement, "reopened");
    await expect(reopened).toHaveLength(1);
    await expect(reopened[0]).toHaveTextContent("Reopened");
    await expect(reopened[0]).toHaveTextContent("Reshipping #901 was counted in short or broken");
    await expect(reopened[0]).toHaveTextContent("Beras Pandan Wangi 5kg: 1 short");
    await waitFor(() => expect(reopened[0]).toHaveTextContent("Budi Santoso"));
    await expect(box.getByTestId("resolution-settle")).toBeVisible();
    await expect(box.queryByTestId("resolution-settled")).toBeNull();
  },
};

/** A HILANG RESTOCK — the same section; Catat Resolusi offers Refund and Kirim Ulang, never Retur (nothing came). */
export const ALostRestock: Story = {
  name: "Lost restock — refund and reshipping, no return",
  render: () => <At504 />,
  play: async ({ canvasElement }) => {
    const { canvas, box } = await section(canvasElement);
    await expect(resolutionTypes(canvasElement)).toEqual(["RESHIPPING", "REFUND"]);
    await waitFor(() => expect(box.getByTestId("resolution-row-3-refund-account")).toHaveTextContent("BCA Operasional"));
    await expect(box.getByTestId("resolution-row-3-refund-amount")).toHaveTextContent("Rp 400.000");
    await waitFor(() => expect(within(box.getByTestId("resolution-row-4-parcel")).getByTestId("inbound-status-arrived")).toBeVisible());
    await expect(await recordMenu(canvas)).toEqual(["resolution-record-refund", "resolution-record-reshipping"]);
  },
};

/** NOT A PROBLEM — an ongoing restock has no Resolusi section. */
export const NotAProblem: Story = {
  name: "Ongoing restock — no section",
  render: () => <At501 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-detail-page", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-detail-resolutions-section")).toBeNull();
    await expect(canvas.queryByTestId("section-nav-resolutions")).toBeNull();
  },
};

/** THE ADMIN TEAM MONITORING — reads the rows, records and settles nothing. */
export const AMonitorReads: Story = {
  name: "Monitor — reads, changes nothing",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const { box } = await section(canvasElement);
    await expect(box.getByTestId("resolution-row-1")).toBeVisible();
    await expect(box.queryByTestId("resolution-actions")).toBeNull();
  },
};

/**
 * ON A PHONE — Resolusi is its own tab, after Produk; its two acts are the short *Record* and *Settle*, side by side at the
 * phone's foot (the-resolutions-are-a-timeline-over-their-buttons); *Record* opens the types as a drawer from the bottom
 * (a-phones-restock-acts-are-drawers). Nothing runs off.
 */
export const OnAPhone: Story = {
  name: "Phone — its own tab, Record and Settle at the foot",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const { canvas, box } = await section(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const tabs = canvas.getAllByRole("tab").map((tab) => tab.textContent);
    await expect(tabs.indexOf("Resolutions")).toBe(tabs.indexOf("Products") + 1);
    await expect(box.getByTestId("resolution-row-2")).toBeVisible();

    const record = canvas.getByTestId("resolution-record");
    await atThePhonesFoot(record);
    await expect(record).toHaveTextContent(/^Record$/);
    await expect(canvas.getByTestId("resolution-settle")).toHaveTextContent(/^Settle$/);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(record);
    const drawer = await screen.findByTestId("resolution-record-menu", {}, { timeout: 3000 });
    await waitFor(() => expect(drawer).toBeVisible());
    await expect(Math.abs(drawer.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1);
    await expect(within(drawer).getByTestId("resolution-record-refund")).toBeVisible();
  },
};

/**
 * RECORD RESOLUTION › REFUND GIVES THE FOCUS BACK TO *RECORD RESOLUTION* — every time (#246): the record menu lets go of
 * the focus as it closes, so the refund's dialog returns it to the button it was opened from.
 */
export const RecordGivesTheFocusBack: Story = {
  name: "Record — the refund's dialog gives the focus back to the button",
  parameters: { resolutionSeed: "empty" },
  play: async ({ canvasElement }) => {
    const { box } = await section(canvasElement);
    await menuDialogGivesTheFocusBack(box.getByTestId("resolution-record"), "resolution-record-refund");
  },
};

/**
 * A CREATED BATCH RECORDS NO RESOLUTION (the-selling-owner-creates-a-batch: it paid nobody — the server refuses one,
 * restock_is_created_batch). 503 read as a created batch, accepted with 2 Beras broken: its Resolusi section is there
 * (a broken unit still has to be settled), with *Tandai Selesai* and no *Catat Resolusi* — nor the empty line inviting
 * one (⚠ my spec).
 */
export const ACreatedBatchRecordsNoResolution: Story = {
  name: "Created batch — no Catat Resolusi",
  parameters: { resolutionSeed: "empty" },
  beforeEach: () => restockAsCreatedBatchForStory(503n),
  play: async ({ canvasElement }) => {
    const { box } = await section(canvasElement);

    await expect(box.getByTestId("resolution-settle")).toBeVisible();
    await expect(box.queryByTestId("resolution-record")).toBeNull();
    await expect(box.queryByTestId("resolution-empty")).toBeNull();
  },
};
