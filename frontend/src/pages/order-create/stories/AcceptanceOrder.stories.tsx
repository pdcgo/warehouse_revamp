import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { searchFor } from "../../../components/pickers/serverSearchStory";
import { liabilityTerms, products, shops } from "../../../../.storybook/fixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { ORDER_CREATE_META, fillOrderRef, fillSellPrice, pickCourier, pickOrderDate, routes } from "./kit";

// THE ORDER FORM'S `frontend` ACCEPTANCE GIVENS — docs/acceptances/inventory/order.md 17 (the debt warning at 80%) and
// 18 (a cross product with no return map), both as `selling:owner` (asRole(SELLING_OWNER)); Gudang Pusat (11) is Warehouse
// 1. 17 orders as Toko Melati (12), which owes Gudang Pusat. 18 orders as Toko Kenanga (13) — Selling 1 there — a product
// of Toko Melati's (Selling 2): the stub seeds Melati a map for Kenanga's Gula, so Kenanga borrowing Melati's Beras is
// the pair with no map.

const meta = {
  title: "Pages/Selling/Orders/Form/AcceptanceOrder",
  ...ORDER_CREATE_META,
  beforeEach: asRole(Role.SELLING_OWNER),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const tr = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts);

/**
 * A `beforeEach`: Gudang Pusat's limit on Melati set so the debt it already carries (8.700.000, the stub's position) is
 * EXACTLY 80% of it — the given's *Rp 80.000 of a Rp 100.000 limit*, at the stub's own debt.
 */
function debtAtEightyPercent() {
  const terms = liabilityTerms.find((x) => x.teamId === 11n && x.counterpartyId === 12n)!;
  const before = terms.creditLimit;
  terms.creditLimit = 10_875_000;

  return () => {
    terms.creditLimit = before;
  };
}

/**
 * order 17 — `selling:owner` wants to create an order · Product 1, own product · Warehouse 1 · debt to Warehouse 1 at
 * 80% of its limit → create order → has warning in frontend: Gudang Pusat's row is marked near beside its name.
 */
export const Order17TheDebtAtEightyPercentWarns: Story = {
  name: "17 · debt at 80% of the limit: warned",
  beforeEach: [asTeam(12n), debtAtEightyPercent],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const meter = await canvas.findByTestId("credit-meter-11", {}, { timeout: 4000 });
    await expect(meter).toHaveTextContent(`${formatRupiah(8_700_000n)} of ${formatRupiah(10_875_000n)}`);
    await expect(canvas.getByTestId("credit-meter-11-pct")).toHaveTextContent("80%");

    await expect(canvas.getByTestId("credit-warn-11")).toHaveAttribute("aria-label", tr("terms.warnNear"));
  },
};

/** Beras Pandan Wangi 5kg (74) — Toko Melati's: a cross product on Kenanga's order. Kenanga's own: Gula Pasir 1kg. */
const BERAS = products.find((p) => p.id === 74n)!;
const GULA = products.find((p) => p.id === 73n)!;
const KENANGA_SHOP = shops.find((s) => s.teamId === 13n)!;

/** The form opened with Beras as its first line, from Gudang Pusat — as a product page opens it. */
function RoutedWithBeras() {
  const router = useMemo(
    () =>
      createMemoryRouter(routes, {
        initialEntries: [{ pathname: "/order-create", search: `?product=${BERAS.id}&warehouse=11&qty=1` }],
      }),
    [],
  );

  return <RouterProvider router={router} />;
}

/**
 * order 18 — `selling:owner` wants to create an order · Product 2 of Selling 2, cross product · Warehouse 1 · no return
 * map → create order → reason shown in frontend: every other field filled, Create is held and the reason is stated
 * where the refusal would happen (the return mapping), and the line says it needs one. Mapped, the reason goes and
 * Create turns on — it was the only one.
 */
export const Order18AnUnmappedCrossProductSaysWhy: Story = {
  name: "18 · a cross product with no return map: the reason shown",
  render: () => <RoutedWithBeras />,
  beforeEach: asTeam(13n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-line-0")).toHaveTextContent(BERAS.name), { timeout: 4000 });

    await fillIn(canvas.getByTestId("order-create-customer-name"), "Bu Ani");
    await userEvent.click(canvas.getByTestId("shop-select"));
    const shop = await canvas.findByTestId(`shop-select-option-${KENANGA_SHOP.id}`);
    await waitFor(() => expect(shop).toBeVisible());
    await userEvent.click(shop);
    await pickCourier(canvasElement);
    await pickOrderDate(canvasElement);
    await fillSellPrice(canvasElement);
    await fillOrderRef(canvasElement, "260101AAAA0018");

    const create = canvas.getByTestId("order-create-save");
    await waitFor(() => expect(canvas.getByTestId("order-create-blocked-mapping")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("order-create-blocked-mapping")).toHaveTextContent(
      tr("orderForm.totals.blockedByMapping", { count: 1 }),
    );
    await expect(canvas.getByTestId(`return-map-needs-${BERAS.id}`)).toHaveTextContent(tr("orderForm.returnMap.needs"));
    await expect(create).toBeDisabled();

    // Mapped to Kenanga's own Gula (73), the reason goes and Create is on. The word, then its answer, and the option read
    // afresh at the click: the answer draws the list again with new nodes. (Kenanga's catalogue is Gula alone, so its
    // first page reads as the answer too — a fresh read picks the same Gula from either.)
    const pick = canvas.getByPlaceholderText(tr("orderForm.returnMap.pick"));
    const gula = () => screen.getByTestId(`product-select-option-${GULA.productCode}`);
    await userEvent.click(pick);
    await searchFor(pick, "gula");
    await waitFor(() => expect(gula()).toBeVisible());
    await userEvent.click(gula());
    const confirm = within(await screen.findByRole("alertdialog")).getByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.getByTestId(`return-map-locked-${BERAS.id}`)).toBeVisible(), { timeout: 4000 });
    await expect(canvas.queryByTestId("order-create-blocked-mapping")).toBeNull();
    await waitFor(() => expect(create).toBeEnabled());
  },
};
