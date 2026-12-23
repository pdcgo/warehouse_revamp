import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { products, shops } from "../../../../.storybook/fixtures";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { ORDER_CREATE_META, fillOrderRef, fillSellPrice, pickCourier, pickOrderDate, pickProduct, typeQuantity } from "./kit";

// ORDER CREATE — WHY CREATE IS OFF, OR THAT IT IS ON, IN ONE LINE OVER IT (a-save-button-says-what-it-waits-for; its 🔄
// of 2026-12-11 puts the order form in, backlog #384). The tester found Create held with the Shop empty and nothing by
// the button saying so — the label's `*` was the only mark. The ready line names the FIRST thing missing in the order
// the form asks for it, `+N more` opens the rest, each name jumps to its field
// (the-ready-line-jumps-to-what-it-names), and ✓ Ready to create once nothing is. What already speaks for itself — the
// short-line alert, the closed shop's alert, the fee's refusal, the map and slot lines under the button — is not named
// again: with only those left, the line stays away rather than call a held Create ready.
//
//   | TheShopIsNamed            | every field but the shop: "Not filled in: shop", no +N; picked → Ready to create  |
//   | TheShopIsNamedInIndonesian| the same, in Indonesian: "Belum diisi: toko" → "Siap dibuat"                       |
//   | AFreshFormNamesTheFirst   | a fresh form: the order ID first, +6 more — the popover lists all seven in order |
//   | ANameJumpsToItsField      | the shop, picked from the popover: the popover shuts, the shop's field blinks     |
//   | AQuantityIsNamed          | a line's quantity cleared: "a quantity on every product"                          |
//   | AShortLineIsNotCalledReady| a line past the shelf: the alert at the top speaks, the line shows nothing        |

const meta = {
  title: "Pages/Selling/Orders/Form/ReadyLine",
  ...ORDER_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The warehouse arrives pre-filled from the team's default (#145): wait for it, so the line never names it here.
async function warehouseLanded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.queryByTestId("order-create-need-warehouse")).toBeNull(), { timeout: 4000 });

  return canvas;
}

// Every field Create needs but the SHOP — the state the tester's run stopped in (#384).
async function fillAllButTheShop(canvasElement: HTMLElement) {
  const canvas = await warehouseLanded(canvasElement);

  await fillIn(canvas.getByTestId("order-create-customer-name"), "Bu Ani");
  await pickCourier(canvasElement);
  await pickProduct(canvasElement, products[0]!.id);
  await pickOrderDate(canvasElement);
  await fillSellPrice(canvasElement);
  await fillOrderRef(canvasElement);

  return canvas;
}

async function pickTheShop(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByTestId("shop-select"));
  const shop = await canvas.findByTestId(`shop-select-option-${shops[0]!.id}`);
  await waitFor(() => expect(shop).toBeVisible());
  await userEvent.click(shop);
}

// The ids the popover lists, in its order.
function listed(detail: HTMLElement): string[] {
  return [...detail.querySelectorAll<HTMLElement>('[data-testid^="order-create-missing-detail-"]')]
    .map((el) => el.dataset.testid!)
    .filter((id) => !id.endsWith("-link"))
    .map((id) => id.replace("order-create-missing-detail-", ""));
}

// Whether a stylesheet rule animates `section-flash` on `el` as it stands now (with `data-flash` on it) — as the shop
// page's nav story reads its card's blink.
function blinkRuleMatches(el: HTMLElement): boolean {
  const walk = (rules: CSSRuleList): boolean =>
    Array.from(rules).some((rule) => {
      if (rule instanceof CSSStyleRule && rule.selectorText.includes("[data-flash]") && rule.style.animationName === "section-flash") {
        try {
          return el.matches(rule.selectorText);
        } catch {
          return false;
        }
      }
      return "cssRules" in rule && walk((rule as CSSGroupingRule).cssRules);
    });

  return Array.from(document.styleSheets).some((sheet) => {
    try {
      return walk(sheet.cssRules);
    } catch {
      return false;
    }
  });
}

export const TheShopIsNamed: Story = {
  name: "Names the shop",
  play: async ({ canvasElement }) => {
    const canvas = await fillAllButTheShop(canvasElement);
    const create = canvas.getByTestId("order-create-save");

    await waitFor(() => expect(canvas.getByTestId("order-create-missing")).toHaveTextContent("Not filled in: shop"));
    await expect(canvas.getByTestId("order-create-missing-shop")).toHaveTextContent("shop");
    // The only thing left — no "+N more".
    await expect(canvas.queryByTestId("order-create-missing-more")).toBeNull();
    await expect(canvas.queryByTestId("order-create-ready")).toBeNull();
    await expect(create).toBeDisabled();

    await pickTheShop(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-ready")).toHaveTextContent("Ready to create"));
    await expect(canvas.queryByTestId("order-create-missing")).toBeNull();
    await waitFor(() => expect(create).toBeEnabled());
  },
};

export const TheShopIsNamedInIndonesian: Story = {
  name: "Names the shop · id",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await fillAllButTheShop(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-missing")).toHaveTextContent("Belum diisi: toko"));
    await expect(canvas.queryByTestId("order-create-missing-more")).toBeNull();
    await expect(canvas.getByTestId("order-create-save")).toBeDisabled();

    await pickTheShop(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-ready")).toHaveTextContent("Siap dibuat"));
  },
};

export const AFreshFormNamesTheFirst: Story = {
  name: "Fresh form, in its order",
  play: async ({ canvasElement }) => {
    const canvas = await warehouseLanded(canvasElement);

    // The receipt card's order ID is the first field the form asks for after the warehouse.
    await waitFor(() => expect(canvas.getByTestId("order-create-missing-ref")).toHaveTextContent("order ID"));
    await expect(canvas.getByTestId("order-create-missing-more")).toHaveTextContent("+6 more");
    await expect(canvas.getByTestId("order-create-save")).toBeDisabled();

    await userEvent.click(canvas.getByTestId("order-create-missing-more"));
    const detail = await screen.findByTestId("order-create-missing-detail");
    await waitFor(() => expect(detail).toBeVisible());

    await expect(listed(detail)).toEqual(["ref", "courier", "shop", "sellPrice", "orderDate", "products", "customerName"]);
  },
};

export const ANameJumpsToItsField: Story = {
  name: "A name jumps to its field",
  play: async ({ canvasElement }) => {
    const canvas = await warehouseLanded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-missing-more")).toBeVisible());
    await userEvent.click(canvas.getByTestId("order-create-missing-more"));
    const detail = await screen.findByTestId("order-create-missing-detail");
    await waitFor(() => expect(detail).toBeVisible());

    await userEvent.click(within(detail).getByTestId("order-create-missing-detail-shop-link"));

    // The shop's field blinks where the page took you, and the popover shuts. The blink is read first: it lasts 1.2 s
    // from the jump and needs no frame, while the popover leaves in a frame (zag's presence) — a frame the browser did
    // not draw for seconds let the blink come and go while the story waited for the popover (#437).
    const field = canvasElement.querySelector<HTMLElement>('[data-jump="shop"]')!;
    await expect(field).toContainElement(canvas.getByTestId("shop-select"));
    await waitFor(() => expect(field).toHaveAttribute("data-flash"), { timeout: 2500 });
    // …and it is the field that blinks (the page's JUMP_LANDING), not only an attribute set on it. The story browser runs
    // with reduced motion, so no animation PLAYS (computed `animationName` reads `none`): the rule it carries is checked.
    await expect(blinkRuleMatches(field)).toBe(true);
    if (detail.checkVisibility()) await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("order-create-missing-detail")).not.toBeVisible());
  },
};

export const AQuantityIsNamed: Story = {
  name: "A cleared quantity",
  play: async ({ canvasElement }) => {
    const canvas = await fillAllButTheShop(canvasElement);
    await pickTheShop(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("order-create-ready")).toBeVisible());

    await waitFor(() => expect(canvas.getByTestId("order-line-qty-0")).toBeInTheDocument());
    await userEvent.clear(canvas.getByTestId("order-line-qty-0"));

    await waitFor(() =>
      expect(canvas.getByTestId("order-create-missing-quantity")).toHaveTextContent("a quantity on every product"),
    );
    await expect(canvas.getByTestId("order-create-save")).toBeDisabled();

    // The name takes you to the goods' card, and the CARD blinks — it paints its own ground over the wrapper's.
    await userEvent.click(canvas.getByTestId("order-create-missing-quantity"));
    const lines = canvasElement.querySelector<HTMLElement>('[data-jump="lines"]')!;
    await waitFor(() => expect(lines).toHaveAttribute("data-flash"), { timeout: 2500 });
    await expect(blinkRuleMatches(lines.firstElementChild as HTMLElement)).toBe(true);

    await typeQuantity(canvasElement, 0, "1");
    await waitFor(() => expect(canvas.getByTestId("order-create-ready")).toBeVisible());
  },
};

export const AShortLineIsNotCalledReady: Story = {
  name: "Short line, no ready mark",
  play: async ({ canvasElement }) => {
    const canvas = await fillAllButTheShop(canvasElement);
    await pickTheShop(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("order-create-ready")).toBeVisible());

    // Fixture product 71 has 40 on the shelf: 99 is past it.
    await typeQuantity(canvasElement, 0, "99");

    await waitFor(() => expect(canvas.getByTestId("order-create-short")).toBeInTheDocument());
    await expect(canvas.getByTestId("order-create-save")).toBeDisabled();
    // Nothing is missing, and Create is still held — the alert at the top says why; the line never says ready.
    await expect(canvas.queryByTestId("order-create-ready")).toBeNull();
    await expect(canvas.queryByTestId("order-create-missing")).toBeNull();
  },
};
