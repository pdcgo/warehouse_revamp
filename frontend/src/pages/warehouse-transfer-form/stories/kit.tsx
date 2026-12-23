import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { WarehouseTransferFormPage } from "../index";

// WHAT EVERY TRANSFER-FORM STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with (Default, Mobile),
// this folder one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads
// the rest from here.
//
// The warehouse transfer decisions (docs/business/inventory/warehouse_transfer_decision.md). Toko Melati (12) opens a
// transfer from Gudang Pusat (WH-01), which holds 25 of its Beras, to Gudang Cabang (WH-02). No price is typed — the
// system fills it from A's batches — and no courier: A enters it when it ships.

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const Routed = routedPage(
  [
    { path: "/inventories/transfer/new", element: <WarehouseTransferFormPage /> },
    marker("/inventories/transfer", "at-transfer-list"),
    marker("/inventories/transfer/:transferId", "at-transfer-detail"),
  ],
  "/inventories/transfer/new",
);

/** Everything in a file's meta but its title. No viewport: only Mobile sets one. */
export const FORM_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
};

// The new transfer's id — one past the fixtures' last.
export const NEW_ID = 610n;

// Toko Melati's BCA Operasional — active (financialAccountFixtures).
export const BCA_OPS = 1301n;

/** The form, once drawn. */
export async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  return { canvas, form: within(await drawn(canvasElement, "transfer-form")) };
}

export async function pickBeras() {
  await userEvent.click(screen.getByTestId("transfer-form-pick"));
  const option = await screen.findByTestId("product-picker-option-74", {}, { timeout: 4000 });
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await userEvent.click(screen.getByTestId("product-picker-confirm"));
}

// TWO TeamSelects on one page, and each portals its own listbox — so an option's test id exists twice. The one to click
// is in the listbox THIS field's input controls, which the input names in `aria-controls`.
//
// ⚠ TeamSelect draws its options only once its list lands (until then its listbox holds a spinner), so the input and the
// listbox it names are re-read until the option itself is in it (the field itself stays since #388 — it was remounted
// when the list landed, and an input read before then was detached).
async function pickTeamIn(field: HTMLElement, teamCode: string) {
  let input!: HTMLElement;
  let option: HTMLElement | null = null;
  await waitFor(() => {
    input = within(field).getByRole("combobox");
    const listbox = document.getElementById(input.getAttribute("aria-controls") ?? "");
    option = listbox?.querySelector<HTMLElement>(`[data-testid="team-select-option-${teamCode}"]`) ?? null;
    expect(option).not.toBeNull();
  });

  await userEvent.click(input);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option!);
}

/** Gudang Pusat to Gudang Cabang. */
export async function route(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await pickTeamIn(await canvas.findByTestId("transfer-form-from"), "WH-01");
  await pickTeamIn(canvas.getByTestId("transfer-form-to"), "WH-02");
  return canvas;
}
