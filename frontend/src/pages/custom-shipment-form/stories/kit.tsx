import { expect, screen, waitFor, within } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears, pickOption } from "../../../components/chrome/layerStory";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { SELLING_META, pickCourier, pickTeamIn, sellingAt, typeInto } from "../../../features/customShipment/storyKit";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";

// WHAT EVERY PAKET BARU STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with (Default, Mobile),
// this folder one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads
// the rest from here.
//
// Toko Melati (12): a SAMPLE from Gudang Pusat's 25 Beras; or a RESHIP of a problem restock's broken units — 503 (2
// broken Beras, PT Sumber Makmur, who keeps a contact and an address) or 512 (Kecap of CV Cahaya Abadi, 4 of its 6 already
// on parcel 803; Tepung of Toko Grosir Sinar, who keeps neither).

export const Routed = sellingAt("/inventories/custom-shipments/new");

/** Everything in a file's meta but its title. No viewport: only Mobile sets one. */
export const FORM_META = { component: Routed, ...SELLING_META };

export const BCA_OPS = 1301n;

export async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await drawn(canvasElement, "custom-shipment-form");
  return canvas;
}

export async function pickBeras() {
  await userEvent.click(screen.getByTestId("custom-shipment-form-pick"));
  const option = await screen.findByTestId("product-picker-option-74", {}, { timeout: 4000 });
  await layerHears(screen.getByTestId("product-picker-dialog"));
  await userEvent.click(option);
  await userEvent.click(screen.getByTestId("product-picker-confirm"));
  // The first pick swaps the empty words for the list, and Pilih Produk moves over it: the dialog leaves with the button
  // that opened it. A count typed before it has gone loses its keys to it (#425).
  await nextFrame();
  await waitFor(() => expect(screen.queryByTestId("product-picker-dialog")).toBeNull(), { timeout: 3000 });
}

export async function recipient(canvas: ReturnType<typeof within>) {
  await fillIn(canvas.getByTestId("custom-shipment-form-name"), "Rina Kusuma");
  await fillIn(canvas.getByTestId("custom-shipment-form-phone"), "0812-7777-1010");
  await fillIn(canvas.getByTestId("custom-shipment-form-address"), "Jl. Cihampelas 88, Bandung");
}

/** Gudang Pusat, 3 Beras of its 25, Rina Kusuma, JNE, a note — every part a sample asks for; who pays stays *Tanpa ongkir*. */
export async function fillSample(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await pickTeamIn(canvas.getByTestId("custom-shipment-form-warehouse"), "WH-01");
  await pickBeras();
  const count = await canvas.findByTestId("custom-shipment-form-count-74");
  await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-available-74")).toHaveTextContent("25 on hand"));
  await typeInto(count, "3");
  await recipient(canvas);
  await pickCourier(canvasElement, "jne");
  await fillIn(canvas.getByTestId("custom-shipment-form-note"), "Untuk video ulasan");
  await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-ready")).toBeVisible());
}

/** Kirim balik ke supplier, on this problem restock. */
export async function reship(canvas: ReturnType<typeof within>, restockId: string) {
  await userEvent.click(canvas.getByTestId("custom-shipment-form-kind-reship"));
  const restock = await canvas.findByTestId("custom-shipment-form-restock", {}, { timeout: 4000 });
  await userEvent.click(restock);
  const option: HTMLElement = await canvas.findByTestId(`custom-shipment-form-restock-option-${restockId}`);
  const list = option.closest<HTMLElement>('[data-part="content"]') ?? option;
  await comboboxListTakesAClick(list);
  await userEvent.click(option);
  // The shut list hands the focus back to its field a frame later — a broken count typed before then loses keys (#425).
  await comboboxPickSettled(list);
}

/** The supplier beside the restock, by its id. */
export async function pickSupplier(canvas: ReturnType<typeof within>, supplierId: string) {
  const field = canvas.getByTestId("custom-shipment-form-supplier");
  await waitFor(() => expect(field).toBeEnabled(), { timeout: 5000 });
  await userEvent.click(field);
  await pickOption(field, await canvas.findByTestId(`custom-shipment-form-supplier-${supplierId}`));
}

export const created = () => customShipmentWrites().find((c) => c.rpc === "CustomShipmentCreate")?.req;
