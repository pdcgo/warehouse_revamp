import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

// A PICKER IS USED ONLY ONCE ITS LIST HAS LANDED.
//
// Zag derives a prefilled value's text only when the field starts and when the value changes, so a picker whose list
// comes from the server sets its field's text again, from its value, the moment the list arrives
// (components/pickers/ComboboxTextOnFill.tsx):
// - Every shared search picker re-reads it IN PLACE — TeamSelect and ShopSelect since #388; ShippingSelect,
//   ShipmentChannelSelect, SupplierSelect, SupplierStoreSelect, PersonFilterSelect, BatchSelect, AccountsFilter and
//   the account report's AccountFilter since #394: the field and its focus stay, a code typed into an EMPTY field while
//   the list loads is kept and a list opened during the load stays open, but a code typed into a PREFILLED field is
//   overwritten by the value's name.
// - The four TAG filters (order, product, restock, custom shipment) re-read IN PLACE too since #398 (they REMOUNTED
//   before: a code typed then was dropped and an open list closed) — a multi field holds no picked text, so only the
//   picks' selection is read again. No shared picker remounts any more; waiting for the list (`listLanded`) still holds.
// Seen in the 3-worker run of 2026-11-14 (still a remount then): on restock_selling_wants_to_edit's moved restock,
// TeamList answered 388 ms after the edit form mounted, after the spec had typed the code, and the field went back to
// the old warehouse's name. Held back on purpose (a probe routing TeamList / ShopList 2 s late) it fails every time.
//
// A closed list keeps its items in the DOM, and they are drawn only once the list has landed (a spinner or nothing
// before) — in the same render that re-reads the field. So an option being ATTACHED means it is behind us.
export async function listLanded(options: Locator): Promise<void> {
  await expect(options.first()).toBeAttached();
}

// Pick a team by its code in a TeamSelect (`field` holds it): type the code once the list has landed, then click the
// option that SHOWS — a form with two TeamSelects (a transfer's From and To) carries every option twice.
//
// The pick is CHECKED: the list must close. Under a 6-worker load a click on the visible option can pick nothing — the
// list stays open on the typed code, nothing is chosen, and what hangs on the team reads empty (2026-12-05 run, w6-b5:
// restock_warehouse_wants_to_correct_count's readyAt left the restock form with no warehouse, so the picker's Ready read
// "—" for 30 s, though OwnerStockByIds had answered in 8 ms — the trace's field still `aria-expanded="true"` on
// "RC<suffix>" after the click; the same test passed alone). So the click is repeated while the list is still open. A
// field that goes away with the pick (root's New Order team picker navigates) counts as closed.
export async function pickTeam(page: Page, field: Locator, code: string): Promise<void> {
  const option = page.locator(`[data-testid="team-select-option-${code}"]`);
  const stillOpen = field.locator('input[aria-expanded="true"]');

  await listLanded(option);
  await field.locator("input").fill(code);
  for (let attempt = 1; attempt < 3; attempt++) {
    await option.filter({ visible: true }).click();
    const closed = await expect(stillOpen)
      .toHaveCount(0, { timeout: 3_000 })
      .then(
        () => true,
        () => false,
      );
    if (closed) {
      return;
    }
  }
  await option.filter({ visible: true }).click();
  await expect(stillOpen, `the ${code} option was clicked three times and its list stayed open`).toHaveCount(0);
}

// Pick a rack in the RackSelect inside `scope` (it draws its list inline — no portal — so the option is found in the
// same scope) once its racks have landed. The pick is CHECKED, as pickTeam's: under a 6-worker load the option's click
// can pick nothing — the list stays open on *Select a placement* (2026-12-22, the gate full run of #517, w1-b7:
// transfer_warehouse_wants_to_accept's accept page, the units box already following the good count and `accept-balanced`
// never drawn). So the click is repeated while the trigger still says the list is open.
export async function pickRack(scope: Locator, rack: string): Promise<void> {
  const trigger = scope.getByTestId("rack-select");
  const option = scope.getByTestId(`rack-select-option-${rack}`);

  await listLanded(option);
  await trigger.click();
  for (let attempt = 1; attempt < 3; attempt++) {
    await option.click();
    const closed = await expect(trigger)
      .toHaveAttribute("aria-expanded", "false", { timeout: 3_000 })
      .then(
        () => true,
        () => false,
      );
    if (closed) {
      return;
    }
  }
  await option.click();
  await expect(trigger, `the rack ${rack} option was clicked three times and its list stayed open`).toHaveAttribute(
    "aria-expanded",
    "false",
  );
}

// Open the ShopSelect inside `scope` (the page, a dialog, a filter bar) once its shops have landed. It draws its list
// inline (no portal), so its options are found inside the same scope.
export async function openShops(scope: Page | Locator): Promise<void> {
  await listLanded(scope.locator('[data-testid^="shop-select-option-"]'));
  await scope.getByTestId("shop-select").click();
}
