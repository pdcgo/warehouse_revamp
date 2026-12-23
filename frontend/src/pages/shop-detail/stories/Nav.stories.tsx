import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { SHOP_DETAIL_META, loaded } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// SHOP DETAIL — the section nav (the-shop-page-has-the-order-pages-section-nav): the order page's left column beside the
// two panels, lit by scrolling, a click scrolling and blinking its card (a-nav-jump-blinks-where-it-lands); on a phone
// the chips under the title row, sticking to the top. The page's stories are grouped by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx. Aktivitas Toko's card and who
// sees it are ./Activity.stories.tsx.

const meta = {
  title: "Pages/Selling/Shops/Detail/Nav",
  ...SHOP_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const DESKTOP = testsAt("desktop1440");
const PHONE = { viewport: { value: "mobile2" } };

const ORDER = ["details", "withdrawal", "access", "activity"] as const;
const CARD = {
  details: "shop-detail-info",
  withdrawal: "shop-withdrawal-card",
  access: "shop-users-section",
  activity: "shop-activity-card",
} as const;

const rect = (el: HTMLElement) => el.getBoundingClientRect();

/**
 * Whether a stylesheet rule animates `section-flash` on `el` as it stands now (with `data-flash` on it). The story
 * browser runs with reduced motion, so no animation PLAYS and the computed `animationName` reads `none` — the rule the
 * card carries is what a missing blink would lose.
 */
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

/** The nav on the left: Detail Toko · Akun Toko · Akses · Aktivitas, short labels, the first lit on arrival; each
 * card keeps its full title and shows its nav item's icon. The panels stay beside it, the access card on the right. */
export const NavLitOnTheFirstCard: Story = {
  name: "Nav lit on arrival",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const nav = canvas.getByTestId("section-nav");
    await expect(canvas.queryByTestId("section-nav-strip")).toBeNull();
    const items = [...nav.querySelectorAll<HTMLElement>("[data-section]")];
    await expect(items.map((item) => item.dataset.section)).toEqual([...ORDER]);
    for (const key of ORDER) {
      await expect(canvas.getByTestId(`section-nav-${key}`)).toHaveTextContent(i18n.t(`shops.detail.nav.${key}`));
      // The card's title carries its nav item's icon — the same lucide glyph (its `lucide-<name>` class).
      const glyph = (svg: Element | null) => [...(svg?.classList ?? [])].find((c) => c.startsWith("lucide-"));
      const navIcon = glyph(canvas.getByTestId(`section-nav-${key}`).querySelector("svg"));
      const titleIcon = glyph(canvas.getByTestId(CARD[key]).querySelector(".chakra-card__title svg"));
      await expect(navIcon).toBeDefined();
      await expect(titleIcon).toBe(navIcon);
    }
    await waitFor(() => expect(canvas.getByTestId("section-nav-details")).toHaveAttribute("aria-current", "location"));
    await expect(canvas.getByTestId("section-nav-access")).not.toHaveAttribute("aria-current");

    // The nav is a column LEFT of the panels, level with them.
    const navBox = rect(nav);
    const details = rect(canvas.getByTestId(CARD.details));
    await expect(navBox.right).toBeLessThanOrEqual(details.left);
    await expect(Math.abs(navBox.top - details.top)).toBeLessThan(4);
    await expect(navBox.width).toBeGreaterThan(190);
    await expect(navBox.width).toBeLessThan(220);
  },
};

/** The panels keep their shape beside the nav: Detail Toko, Akun Toko and Aktivitas Toko down the left, no gap
 * opened between them by the taller access card, which stands on the right level with Detail Toko. */
export const PanelsKeepTheirShape: Story = {
  name: "Panels beside the nav",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const activity = await canvas.findByTestId(CARD.activity, {}, { timeout: 3000 });
    const details = rect(canvas.getByTestId(CARD.details));
    const withdrawal = rect(canvas.getByTestId(CARD.withdrawal));
    const access = rect(canvas.getByTestId(CARD.access));
    const act = rect(activity);

    await expect(Math.abs(access.top - details.top)).toBeLessThan(2);
    await expect(details.right).toBeLessThanOrEqual(access.left);
    await expect(Math.abs(access.width - details.width)).toBeLessThan(2);
    for (const left of [withdrawal, act]) {
      await expect(Math.abs(left.left - details.left)).toBeLessThan(2);
    }
    // One section gap between the left cards — never the access card's height.
    await expect(withdrawal.top - details.bottom).toBeLessThan(40);
    await expect(withdrawal.top).toBeGreaterThanOrEqual(details.bottom);
    await expect(act.top - withdrawal.bottom).toBeLessThan(40);
    await expect(act.top).toBeGreaterThanOrEqual(withdrawal.bottom);
  },
};

/** A click scrolls its card to the top and lights it, and the card blinks once (a-nav-jump-blinks-where-it-lands) — the
 * access card on the right too, which scrolling alone never lights while the panels are side by side. */
export const ClickScrollsAndLights: Story = {
  name: "Click scrolls and lights",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId(CARD.activity, {}, { timeout: 3000 });
    // Room to scroll, so the jump has somewhere to go on a 900px screen.
    document.body.style.paddingBottom = "1500px";

    try {
      await userEvent.click(canvas.getByTestId("section-nav-activity"));
      await waitFor(() => expect(canvas.getByTestId("section-nav-activity")).toHaveAttribute("aria-current", "location"));
      const card = canvas.getByTestId(CARD.activity);
      await waitFor(() => expect(card).toHaveAttribute("data-flash"), { timeout: 2500 });
      await expect(blinkRuleMatches(card)).toBe(true);
      // Landed under the top — its scroll margin, 1rem.
      await waitFor(() => expect(Math.abs(rect(card).top - 16)).toBeLessThan(4), { timeout: 2500 });
      await waitFor(() => expect(card).not.toHaveAttribute("data-flash"), { timeout: 3000 });
      await expect(canvas.getByTestId("section-nav-details")).not.toHaveAttribute("aria-current");

      await userEvent.click(canvas.getByTestId("section-nav-access"));
      await waitFor(() => expect(canvas.getByTestId("section-nav-access")).toHaveAttribute("aria-current", "location"));
      await waitFor(() => expect(canvas.getByTestId(CARD.access)).toHaveAttribute("data-flash"), { timeout: 2500 });
    } finally {
      document.body.style.paddingBottom = "";
      window.scrollTo(0, 0);
    }
  },
};

/** Scrolling lights the card being read — the left panel's, as the order page's main column. */
export const ScrollLightsTheCardRead: Story = {
  name: "Scroll lights the card",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId(CARD.activity, {}, { timeout: 3000 });
    document.body.style.paddingBottom = "1500px";

    try {
      const withdrawal = canvas.getByTestId(CARD.withdrawal);
      window.scrollTo(0, window.scrollY + rect(withdrawal).top - 8);
      await waitFor(() => expect(canvas.getByTestId("section-nav-withdrawal")).toHaveAttribute("aria-current", "location"));

      window.scrollTo(0, 0);
      await waitFor(() => expect(canvas.getByTestId("section-nav-details")).toHaveAttribute("aria-current", "location"));
    } finally {
      document.body.style.paddingBottom = "";
      window.scrollTo(0, 0);
    }
  },
};

/** A phone: the nav is chips under the title row — no column — in the nav's order, the cards stacked in the same order;
 * the strip sticks to the top while the page scrolls, and a tapped chip lands its card just under it, blinking. */
export const PhoneChipsStick: Story = {
  name: "Phone chips stick",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId(CARD.activity, {}, { timeout: 3000 });

    const strip = canvas.getByTestId("section-nav-strip");
    await expect(canvas.queryByTestId("section-nav")).toBeNull();
    const chips = [...strip.querySelectorAll<HTMLElement>("[data-section]")];
    await expect(chips.map((chip) => chip.dataset.section)).toEqual([...ORDER]);
    await expect(canvas.getByTestId("section-nav-details")).toHaveAttribute("aria-current", "location");
    // Under the title row, above the first card.
    await expect(rect(strip).top).toBeGreaterThanOrEqual(rect(canvas.getByTestId("shop-detail-name")).bottom);
    await expect(rect(strip).bottom).toBeLessThanOrEqual(rect(canvas.getByTestId(CARD.details)).top);
    // The cards stacked in the chips' order.
    const tops = ORDER.map((key) => rect(canvas.getByTestId(CARD[key])).top);
    await expect([...tops].sort((a, b) => a - b)).toEqual(tops);

    // Room to scroll, so Akses can be brought to the top of a 896px phone.
    document.body.style.paddingBottom = "1500px";

    try {
      // Akses lands just under the stuck strip, not behind it.
      await userEvent.click(canvas.getByTestId("section-nav-access"));
      await waitFor(() => expect(canvas.getByTestId("section-nav-access")).toHaveAttribute("aria-current", "location"));
      const card = canvas.getByTestId(CARD.access);
      await waitFor(() => expect(card).toHaveAttribute("data-flash"), { timeout: 2500 });
      // The page scrolled, and the strip stayed at the top, the card's title clear of it.
      const bar = canvas.getByTestId("shop-detail-nav-strip");
      await waitFor(() => expect(Math.abs(rect(bar).top)).toBeLessThan(2), { timeout: 2500 });
      await waitFor(() => expect(Math.abs(rect(card).top - (rect(bar).bottom + 16))).toBeLessThan(4), { timeout: 2500 });

      await userEvent.click(canvas.getByTestId("section-nav-activity"));
      await waitFor(() => expect(canvas.getByTestId("section-nav-activity")).toHaveAttribute("aria-current", "location"));
      await waitFor(() => expect(canvas.getByTestId(CARD.activity)).toHaveAttribute("data-flash"), { timeout: 2500 });
    } finally {
      document.body.style.paddingBottom = "";
      window.scrollTo(0, 0);
    }
  },
};
