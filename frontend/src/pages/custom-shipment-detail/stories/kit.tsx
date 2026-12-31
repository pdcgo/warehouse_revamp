import { within } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { SELLING_META, sellingAt } from "../../../features/customShipment/storyKit";
import { drawn } from "../../../lib/drawnStory";

// WHAT THE STORY FILES OF THE SELLING TEAM'S PARCEL PAGE SHARE — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its
// own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
//   804  sample, handed over, Dibayar gudang Rp 12.000 + resi — the whole trail
//   801  sample, requested, Dibayar gudang — Ubah Ongkir, Batalkan
//   802  sample, picked, Dibayar tim (BCA Operasional, Rp 18.000) — Ubah Ongkir, no Batalkan
//   805  reship, handed over, Dibayar tim — a cost edit in the trail
//   806  sample, cancelled

export const parcelAt = (id: string) => sellingAt(`/inventories/custom-shipments/${id}`);

/** Everything in a file's meta but its title: Toko Melati's Owner on 804. */
export const DETAIL_META = { component: parcelAt("804"), ...SELLING_META };

/** The parcel drawn (`drawn`: a miss never dumps the page, CLAUDE.md's story rows). */
export async function opened(canvasElement: HTMLElement) {
  await drawn(canvasElement, "custom-shipment-detail-page");
  return within(canvasElement);
}

/** The trail's rows by kind — it reads newest first (a-timeline-reads-newest-first), so latest → oldest. */
export const steps = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipment-timeline").querySelectorAll("[data-kind]")).map((row) =>
    row.getAttribute("data-kind"),
  );

export const writes = () => customShipmentWrites().map((c) => ({ rpc: c.rpc, ...c.req }));
