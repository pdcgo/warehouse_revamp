import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { slipPhotoLink } from "../../../../.storybook/doorPhotoScenario";
import { restockAcceptScenario } from "../../../../.storybook/restockAcceptScenario";
import { restockAsCreatedBatchForStory, restockRequestService } from "../../../../.storybook/restockStub";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  A_01_1,
  A_01_2,
  ACCEPT_META,
  COFFEE,
  PHOTO,
  RICE,
  TIBA_SLIP,
  acceptControl,
  arrivedWithACharge,
  askCharge,
  count,
  countWhole,
  expectAccept,
  lineOf,
  loaded,
  openCharge,
  saveCharge,
  typeInto,
} from "./kit";

// RESTOCK ACCEPT — the courier's COD charge at the door: said as text above the restock's card, Tambah / Ubah opening a
// dialog of its amount, its note and its slip (the-accept-cod-is-its-info-and-a-button); billed to the selling team,
// and inside every landed price.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Accept/Charge",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * the-courier-is-paid-once-per-restock — in the dialog the amount is required (Simpan waits for it); its note is OPTIONAL
 * (the-couriers-charge-note-is-optional) and shows an example (every-form-field-shows-an-example). Accepted with no note,
 * the restock keeps the amount and an empty note.
 */
export const ACourierChargeNeedsNoNote: Story = {
  name: "Charge needs no note",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await countWhole(canvasElement, COFFEE.productId, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await expectAccept(canvasElement, true);

    // Tambah — Simpan waits for an amount; Terima waits for nothing of the charge.
    const dialog = await askCharge(canvasElement);
    await expect(dialog.getByTestId("accept-courier-save")).toBeDisabled();
    await expect(dialog.getByTestId("accept-courier-note")).toHaveAttribute("placeholder", "e.g. COD handling fee");
    await expect(canvas.queryByTestId("accept-ready-line-missing-chargeAmount")).toBeNull();

    await typeInto(dialog.getByTestId("accept-courier-charge"), "5000");
    await expect(dialog.queryByTestId("accept-courier-note-error")).toBeNull();
    await expect(dialog.getByTestId("accept-courier-note-optional")).toHaveTextContent("(optional)");
    await expect(dialog.getByTestId("accept-courier-save")).toBeEnabled();

    // Simpan — the text with the amount alone: billed to the selling team, no note before it.
    await saveCharge();
    await waitFor(() => expect(canvas.getByTestId("accept-courier-billed")).toHaveTextContent(/^To be billed to Toko Melati$/));
    await expect(canvas.queryByTestId("accept-courier-paid-note")).toBeNull();
    await expect(canvas.queryByTestId("accept-ready-line-missing-chargeNote")).toBeNull();
    await expectAccept(canvasElement, true);

    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    const stored = (
      await restockRequestService.restockRequestDetail!({ teamId: 11n, requestId: 502n } as never, {} as never)
    ).request!;
    await expect(stored.warehouseAdditionalCost).toBe(5000);
    await expect(stored.warehouseAdditionalCostNote).toBe("");
  },
};

/**
 * THE ONGKIR THE WAREHOUSE PAID IS SAID IN ITS OWN SECTION, AS TEXT (owner: *"di paket ongkir hilangkan, di section ongkir
 * cod dari kurir kasih teks keterangan berapa yang dibayarkan, nanti ada interaksi untuk bisa mengubahnya"*,
 * the-cod-paid-is-said-in-its-own-section) — none at first, with Tambah; Simpan in its dialog says *Rp 5.000 · Dibayar
 * di gudang · Biaya COD · akan ditagih ke Toko Melati*, and Ubah takes Tambah's place. The Paket card carries no ongkir. It is in the landed price
 * (the-couriers-ask-is-in-the-unit-price), so what a broken unit was worth moves with it.
 */
export const TheOngkirTheWarehousePaid: Story = {
  name: "Ongkir it paid",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await count(canvasElement, COFFEE.productId, "12", "1");

    // No value card, and no ongkir in Paket — the section is where it is said.
    await expect(canvas.queryByTestId("accept-grand-total")).toBeNull();
    await expect(canvas.getByTestId("accept-courier-none")).toHaveTextContent("No COD charge paid by the warehouse.");
    // At the size of the facts under it — the Restok card's labels, 12px (the-accept-cod-reads-as-the-owners-mock).
    await expect(getComputedStyle(canvas.getByTestId("accept-courier-none")).fontSize).toBe(
      getComputedStyle(within(canvas.getByTestId("accept-restock")).getByText("Team")).fontSize,
    );
    await expect(getComputedStyle(canvas.getByTestId("accept-courier-none")).fontSize).toBe("12px");
    await expect(canvas.getByTestId("accept-courier-add")).toHaveTextContent("Add");
    await expect(canvas.queryByTestId("accept-courier-edit")).toBeNull();
    await expect(screen.queryByTestId("accept-courier-charge")).toBeNull();
    // 400.000 ÷ 12 + 15.000 ÷ 17 units ordered = 34.215,686… — an unfrozen unit price, shown to three decimals
    // (a-fraction-of-a-rupiah-shows-three-decimals).
    // Drawn by the render that sees the broken unit — React schedules it after the key (#429).
    await waitFor(() =>
      expect(canvas.getByTestId(`accept-broken-value-${COFFEE.productId}`)).toHaveTextContent("34.215,686"),
    );

    // Tambah — the form; the charge and its note; Simpan — the text, with what was paid, and Ubah.
    const dialog = await askCharge(canvasElement);
    await expect(dialog.getByTestId("accept-courier-save")).toBeDisabled();
    await typeInto(dialog.getByTestId("accept-courier-charge"), "5000");
    await typeInto(dialog.getByTestId("accept-courier-note"), "Biaya COD");
    await saveCharge();

    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 5.000"));
    await expect(canvas.getByTestId("accept-courier-paid-note")).toHaveTextContent(/^Biaya COD$/);
    await expect(canvas.getByTestId("accept-courier-billed")).toHaveTextContent(/^To be billed to Toko Melati$/);
    await expect(canvas.getByTestId("accept-courier-edit")).toHaveTextContent("Change");
    await expect(canvas.queryByTestId("accept-courier-add")).toBeNull();
    // (15.000 + 5.000) ÷ 17 — the charge is in the landed price.
    await expect(canvas.getByTestId(`accept-broken-value-${COFFEE.productId}`)).toHaveTextContent("34.509,804");
  },
};

// A PHOTO OF THE COURIER'S SLIP (owner: *"kurasa masuk akal kalau opsional"*, the-courier-slip-has-an-optional-photo) —
// under the charge's amount and note, optional. KEPT: picked, it is uploaded at once under this warehouse, and Terima
// sends it with the charge — no pending mark beside it any more. In the drop box (an-upload-the-owner-names-is-a-drop-box):
// its name, its size from the file itself, and the way to open it.
export const TheCouriersSlipTakesAPhoto: Story = {
  name: "Slip photo",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await askCharge(canvasElement);

    await expect(canvas.queryByTestId("not-implemented-courierPhoto")).toBeNull();
    // On a phone the box opens the camera, never the files.
    await expect(dialog.getByTestId("accept-courier-photo-input")).toHaveAttribute("capture", "environment");
    await userEvent.upload(dialog.getByTestId("accept-courier-photo-input"), PHOTO());
    await waitFor(() => expect(dialog.getByTestId("accept-courier-photo-shown")).toHaveTextContent("rusak.png"));
    await waitFor(() => expect(dialog.getByTestId("accept-courier-photo-shown")).toHaveAttribute("data-state", "kept"));
    await expect(dialog.getByTestId("accept-courier-photo-size")).toHaveTextContent(/KB/);
    await expect(dialog.getByTestId("accept-courier-photo-open")).toHaveTextContent("Open");
  },
};

/** A slip that is no photo is refused on its box, in red, and nothing is uploaded (a-file-is-refused-on-the-field). */
export const TheSlipIsAPhoto: Story = {
  name: "Slip, only a photo",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const dialog = await askCharge(canvasElement);

    await userEvent.upload(
      dialog.getByTestId("accept-courier-photo-input"),
      new File(["%PDF"], "nota.pdf", { type: "application/pdf" }),
      { applyAccept: false },
    );
    await waitFor(() => expect(dialog.getByTestId("accept-courier-photo-refused")).toHaveTextContent("Only a photo."));
    await expect(dialog.queryByTestId("accept-courier-photo-shown")).toBeNull();
  },
};

// A CHARGE PAID AT TIBA IS SAID AS TEXT, NOT A FORM (owner: *"kalau sudah paid, tidak perlu set lagi"*, then *"di
// section ongkir cod dari kurir kasih teks keterangan berapa yang dibayarkan, nanti ada interaksi untuk bisa
// mengubahnya"*, the-cod-paid-is-said-in-its-own-section) — the page AS IT OPENS: *Rp 15.000 · Dibayar di gudang · Biaya COD ·
// akan ditagih ke Toko Melati*, Ubah beside it (no Tambah), no fields; the charge is nowhere in what Terima waits for. Nothing is typed,
// so the story stays on this view. 502 is as Tandai Tiba left it (arrivedWithACharge) — and the charge carries no mark
// now: Tiba keeps it (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
export const TheChargeOpensWithTheRestocks: Story = {
  name: "Opens with Tiba's charge",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });
    // No *Dibayar di gudang* (owner: *"hapus saja"*, the-accept-cod-reads-as-the-owners-mock).
    await expect(canvas.getByTestId("accept-courier-paid")).not.toHaveTextContent("Paid at the warehouse");
    await expect(canvas.getByTestId("accept-courier-paid-note")).toHaveTextContent(/^Biaya COD$/);
    await expect(canvas.getByTestId("accept-courier-billed")).toHaveTextContent(/^To be billed to Toko Melati$/);
    await expect(canvas.getByTestId("accept-courier-edit")).toBeVisible();
    await expect(canvas.queryByTestId("accept-courier-add")).toBeNull();
    // Text, not a form.
    await expect(screen.queryByTestId("accept-courier-asked-yes")).toBeNull();
    await expect(screen.queryByTestId("accept-courier-charge")).toBeNull();
    await expect(within(canvas.getByTestId("accept-courier")).queryByTestId(/^not-implemented-/)).toBeNull();

    // NOTHING TO SET AGAIN: what Terima waits for is the box — the two lines — never the charge.
    await lineOf(canvasElement, COFFEE.productId);
    await expect(canvas.getByTestId(`accept-ready-line-missing-line-${COFFEE.productId}`)).toBeVisible();
    await expect(canvas.queryByTestId("accept-ready-line-missing-chargeAmount")).toBeNull();
    await expect(canvas.queryByTestId("accept-ready-line-missing-chargeNote")).toBeNull();
  },
};

// …and once the box is counted, Terima sends Tiba's charge as it came — 15.000, *Biaya COD* and its slip, untouched.
export const TibasChargeIsSentAsItCame: Story = {
  name: "Tiba's charge, accepted",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    await countWhole(canvasElement, COFFEE.productId, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await expect(canvas.getByTestId("accept-ready-line-ready")).toBeVisible();

    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    const stored = (
      await restockRequestService.restockRequestDetail!({ teamId: 11n, requestId: 502n } as never, {} as never)
    ).request!;
    await expect(stored.warehouseAdditionalCost).toBe(15000);
    await expect(stored.warehouseAdditionalCostNote).toBe("Biaya COD");
    await expect(restockAcceptScenario.photos[0]?.slip).toBe(TIBA_SLIP);
    await expect(stored.warehouseAdditionalCostFile).toBe(TIBA_SLIP);
  },
};

// …and still open to change (owner: *"tiba dan diterima bisa mengubah ongkir"*): Ubah opens the dialog with Tiba's values
// in it; typed over and Simpan, the text says the new figure — and Terima's figure is FINAL: it is what the restock keeps,
// REPLACING Tiba's 15.000, never added to it (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
export const TibasChargeCanBeChanged: Story = {
  name: "Tiba's charge, changed",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    const dialog = await openCharge(canvasElement);
    await expect(dialog.getByTestId("accept-courier-charge")).toHaveValue("15.000");
    await expect(dialog.getByTestId("accept-courier-note")).toHaveValue("Biaya COD");

    await typeInto(dialog.getByTestId("accept-courier-charge"), "20000");
    await saveCharge();
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 20.000"));

    await countWhole(canvasElement, COFFEE.productId, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    const stored = (
      await restockRequestService.restockRequestDetail!({ teamId: 11n, requestId: 502n } as never, {} as never)
    ).request!;
    await expect(stored.warehouseAdditionalCost).toBe(20000);
  },
};

// TIBA'S SLIP OPENS IN THE FORM, KEPT (the-courier-slip-has-an-optional-photo,
// the-courier-charge-is-noted-at-tiba-and-final-at-terima): Ubah shows the photo Tandai Tiba kept with the charge — from its
// own link, named as saved, not uploading — open to replace or remove, like one picked here. No size: the server does
// not say it.
export const TibasSlipOpensKept: Story = {
  name: "Tiba's slip, kept",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    const dialog = await openCharge(canvasElement);
    const shown = dialog.getByTestId("accept-courier-photo-shown");
    await expect(shown).toHaveAttribute("data-state", "kept");
    await expect(shown).toHaveTextContent("Saved photo");
    await waitFor(() => expect(shown.querySelector("img")).toHaveAttribute("src", slipPhotoLink(TIBA_SLIP)));
    await expect(dialog.getByTestId("accept-courier-photo-open")).toHaveAttribute("href", slipPhotoLink(TIBA_SLIP));
    await expect(dialog.queryByTestId("accept-courier-photo-size")).toBeNull();
    await expect(dialog.getByTestId("accept-courier-photo-remove")).toBeVisible();
  },
};

// …and Terima's word is final for the slip too: removed in the form, it is not sent, and the restock keeps none.
export const TibasSlipCanBeRemoved: Story = {
  name: "Tiba's slip, removed",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    const dialog = await openCharge(canvasElement);
    await userEvent.click(dialog.getByTestId("accept-courier-photo-remove"));
    await expect(dialog.queryByTestId("accept-courier-photo-shown")).toBeNull();
    await saveCharge();

    await countWhole(canvasElement, COFFEE.productId, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    await expect(restockAcceptScenario.photos[0]?.slip).toBe("");
    const stored = (
      await restockRequestService.restockRequestDetail!({ teamId: 11n, requestId: 502n } as never, {} as never)
    ).request!;
    await expect(stored.warehouseAdditionalCost).toBe(15000);
    await expect(stored.warehouseAdditionalCostFile).toBe("");
  },
};

// THE CHARGE SITS ABOVE THE RESTOCK'S CARD (owner, 2026-12-16: *"ongkir taruh di atas restock #id oleh dan dari"*,
// the-accept-cod-is-its-info-and-a-button) — first in the info column, before the card of Restok, Tim and Oleh (*"orang
// -> oleh"*).
export const TheChargeSitsAboveTheRestocksCard: Story = {
  name: "Above the restock's card",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const info = within(canvas.getByTestId("accept-info"));
    const charge = info.getByTestId("accept-courier");
    const restock = info.getByTestId("accept-restock-id");

    await expect(charge.compareDocumentPosition(restock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(charge.getBoundingClientRect().bottom).toBeLessThanOrEqual(restock.getBoundingClientRect().top);
    // The person who raised it, by *Oleh* (en *By*) — not *Orang*.
    await expect(info.getByText("By")).toBeVisible();
    await expect(info.queryByText("Person")).toBeNull();

    // Tambah answers the pointer with a ground, as the notes' does (an-info-blocks-action-lights-up) — by `data-hover`,
    // which Chakra's `_hover` also matches (a synthetic hover puts nothing in `:hover`).
    const add = within(charge).getByTestId("accept-courier-add");
    const still = getComputedStyle(add).backgroundColor;
    add.setAttribute("data-hover", "");
    await waitFor(() => expect(getComputedStyle(add).backgroundColor).not.toBe(still));
    add.removeAttribute("data-hover");
  },
};

// THE DIALOG IS THE FORM ALONE (owner: *"modal isinya cuma form saja"*) — Tambah's: its title, the amount, what it was for
// and the slip; no Ada / Tidak ada, no hint; the amount takes the focus. Batal leaves the page as it was.
export const TheDialogIsTheFormAlone: Story = {
  name: "Dialog — the form alone",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await askCharge(canvasElement);

    await expect(dialog.getByRole("heading")).toHaveTextContent("Add COD Charge");
    await expect(dialog.getByTestId("accept-courier-charge")).toHaveFocus();
    await expect(dialog.getByTestId("accept-courier-note")).toBeVisible();
    await expect(dialog.getByTestId("accept-courier-photo")).toBeVisible();
    await expect(dialog.queryByTestId("accept-courier-asked")).toBeNull();
    await expect(dialog.queryByText("Asked by the courier when the parcel is handed over.")).toBeNull();
    await expect(dialog.queryByTestId("accept-courier-remove")).toBeNull();

    await typeInto(dialog.getByTestId("accept-courier-charge"), "5000");
    await userEvent.click(dialog.getByTestId("accept-courier-cancel"));
    await waitFor(() => expect(screen.queryByTestId("accept-courier-dialog")).toBeNull());
    await expect(canvas.getByTestId("accept-courier-none")).toBeVisible();
    await expect(canvas.getByTestId("accept-courier-add")).toBeVisible();
  },
};

// …UBAH'S BATAL keeps Tiba's charge as it was — what was typed over it is thrown away.
export const BatalKeepsTibasCharge: Story = {
  name: "Dialog — Batal keeps the charge",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    const dialog = await openCharge(canvasElement);
    await expect(dialog.getByRole("heading")).toHaveTextContent("Change COD Charge");
    await typeInto(dialog.getByTestId("accept-courier-charge"), "20000");
    await userEvent.click(dialog.getByTestId("accept-courier-cancel"));
    await waitFor(() => expect(screen.queryByTestId("accept-courier-dialog")).toBeNull());
    await expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000");
  },
};

// …AND HAPUS ONGKIR leaves none — ⚠ my reading, the one way to say "none" once a charge is set, now the pills are gone:
// the text says none, Tambah comes back, and Terima keeps no charge, replacing Tiba's.
export const HapusLeavesNoCharge: Story = {
  name: "Dialog — Hapus Ongkir leaves none",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    const dialog = await openCharge(canvasElement);
    await userEvent.click(dialog.getByTestId("accept-courier-remove"));
    await waitFor(() => expect(screen.queryByTestId("accept-courier-dialog")).toBeNull());
    await expect(canvas.getByTestId("accept-courier-none")).toBeVisible();
    await expect(canvas.getByTestId("accept-courier-add")).toBeVisible();

    await countWhole(canvasElement, COFFEE.productId, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    const stored = (
      await restockRequestService.restockRequestDetail!({ teamId: 11n, requestId: 502n } as never, {} as never)
    ).request!;
    await expect(stored.warehouseAdditionalCost).toBe(0);
  },
};

// A token's colour as the page draws it — a probe element given the token's CSS variable.
function tokenColour(token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(--chakra-colors-${token.replace(".", "-")})`;
  document.body.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

/**
 * THE COD READS AS THE OWNER'S MOCK (owner: *"ganti mirip seperti ini"*, *"diganti oleh tim -> akan ditagih ke tim"*, then
 * *"iconnya normal saja, tanpa bg dan warna"*, *"catatannya kasih icon dan hidden kalau tidak ada"*, *"akan di tagih ke tim
 * taruh di bawah catatan"*, *"Total pembayaran kepada kurir -> tidak perlu"*, then *"Bayar di Tempat (COD) -> Ongkir COD"*,
 * *"kasih card bg abu-abu"*, *"Akan ditagih ke ada iconnya"*, the-accept-cod-reads-as-the-owners-mock) — the truck drawn as
 * the Restok card draws its icon, *Ongkir COD*, Ubah at the far edge in the primary tone, a rule under them; then, on a grey
 * ground, the figure large, the note with its icon, *Akan ditagih ke Toko Melati* with its own — in that order, no label
 * over the figure and no *Dibayar di gudang* (*"hapus saja"*).
 */
export const TheCodReadsAsTheMock: Story = {
  name: "COD as the mock",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("accept-courier-owed")).toHaveTextContent("Rp 15.000"), { timeout: 4000 });

    // The head: the icon, the title, the button — and a rule under them. The icon is the Restok card's kind: no square,
    // no colour of its own, 16px.
    const head = canvas.getByTestId("accept-courier-head");
    const icon = within(head).getByTestId("accept-courier-icon");
    const title = within(head).getByRole("heading", { name: "COD Charge" });
    const edit = canvas.getByTestId("accept-courier-edit");
    const restockIcon = within(canvas.getByTestId("accept-restock")).getByRole("heading").parentElement!.querySelector(":scope > svg")!;
    await expect(icon.tagName.toLowerCase()).toBe("svg");
    await expect(icon.parentElement).toBe(head);
    await expect(getComputedStyle(icon).color).toBe(getComputedStyle(restockIcon).color);
    await expect(icon.getBoundingClientRect().width).toBe(16);
    await expect(icon.getBoundingClientRect().right).toBeLessThanOrEqual(title.getBoundingClientRect().left);
    await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(edit.getBoundingClientRect().left);
    await expect(getComputedStyle(head).borderBottomWidth).toBe("1px");
    await expect(getComputedStyle(edit).color).toBe(tokenColour("primary.fg"));
    await expect(edit.querySelector("svg")).not.toBeNull();

    // The body, top to bottom — no label over the figure.
    await expect(canvas.queryByText("Total paid to the courier")).toBeNull();
    const owed = canvas.getByTestId("accept-courier-owed");
    const note = canvas.getByTestId("accept-courier-paid-note");
    const billed = canvas.getByTestId("accept-courier-billed");
    await expect(canvas.getByTestId("accept-courier-paid").firstElementChild).toBe(owed);
    const tops = [owed, note, billed].map((el) => el.getBoundingClientRect().top);
    await expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    await expect(getComputedStyle(owed).fontSize).toBe("20px");
    await expect(getComputedStyle(owed).fontWeight).toBe("700");
    // No *Dibayar di gudang* any more (*"Dibayar di gudang di ongkir cod accept restock hapus saja"*).
    await expect(canvas.queryByTestId("accept-courier-paid-by")).toBeNull();
    await expect(canvas.queryByText("Paid at the warehouse")).toBeNull();
    // The note with its icon; who it is billed to under it.
    await expect(note).toHaveTextContent(/^Biaya COD$/);
    await expect(note.querySelector("svg")).not.toBeNull();
    await expect(billed).toHaveTextContent(/^To be billed to Toko Melati$/);
    await expect(billed.querySelector("svg")).not.toBeNull();

    // ON A GREY GROUND, NO BORDER (*"kasih card bg abu-abu"*) — the three lines in it; not a card inside the card.
    const ground = canvas.getByTestId("accept-courier-paid");
    await expect(getComputedStyle(ground).backgroundColor).toBe(tokenColour("bg.muted"));
    await expect(getComputedStyle(ground).borderTopWidth).toBe("0px");
    for (const el of [owed, note, billed]) await expect(ground).toContainElement(el);
  },
};

/**
 * A CREATED BATCH CAME BY NO COURIER (the-selling-owner-creates-a-batch, point 1) — 502 read as one: its Terima draws no
 * courier's-charge part at all, and Terima sends no charge, note or slip (the server refuses a charge on one,
 * created_batch_no_courier). The count itself is a restock's.
 */
export const ACreatedBatchHasNoCharge: Story = {
  name: "Created batch — no charge part",
  beforeEach: () => restockAsCreatedBatchForStory(502n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("accept-info")).toBeInTheDocument();
    await expect(canvas.queryByTestId("accept-courier-none")).toBeNull();
    await expect(canvas.queryByTestId("accept-courier-add")).toBeNull();

    await countWhole(canvasElement, COFFEE.productId, A_01_1);
    await countWhole(canvasElement, RICE.productId, A_01_2);
    await expectAccept(canvasElement, true);
    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    const stored = (
      await restockRequestService.restockRequestDetail!({ teamId: 11n, requestId: 502n } as never, {} as never)
    ).request!;
    await expect(stored.status).toBe(RestockRequestStatus.ACCEPTED);
    await expect([stored.warehouseAdditionalCost, stored.warehouseAdditionalCostNote]).toEqual([0, ""]);
  },
};
