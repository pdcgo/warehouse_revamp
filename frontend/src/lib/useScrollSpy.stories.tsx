import { useRef } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Grid, Stack } from "@chakra-ui/react";
import { FileText, History, Package, Users } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";

import { Section } from "../components/chrome/DetailSection";
import { SectionNav } from "../components/chrome/SectionNav";
import type { NavSection } from "../components/chrome/SectionNav";
import { drawn } from "./drawnStory";
import { useScrollSpy } from "./useScrollSpy";
import { userEvent } from "./userEventStory";

// A CLICK IN THE SIDE NAV KEEPS ITS LIGHT ON A SLOW COMPUTER (lib/useScrollSpy.ts, #491) — the scroll spy every detail
// page's SectionNav reads, on a page of its own: three cards down the main column, which scrolling lights, and a side
// card beside them, which only a click lights (the shop page's Akses, the order page's side column). With reduced
// motion a click JUMPS, and the light is held until the jump has landed, counted in frames — it was a fixed 100 ms, and
// on a slow computer the click's own redraw outlasted it: the spy then lit by position and the side card lost the
// light to the first card (#485). Each story asks for reduced motion itself (the story runner's browser does already).

type Key = "items" | "shipping" | "history" | "access";

const KEYS: readonly Key[] = ["items", "shipping", "history", "access"];
/** The main column — what scrolling may light. The side card lights only when clicked. */
const MAIN: readonly Key[] = ["items", "shipping", "history"];

const SECTIONS: NavSection<Key>[] = [
  { key: "items", label: "Items", icon: Package },
  { key: "shipping", label: "Shipping", icon: FileText },
  { key: "history", label: "History", icon: History },
  { key: "access", label: "Access", icon: Users },
];

function spySectionDomId(key: Key): string {
  return `spy-section-${key}`;
}

/** While above 0, every draw of the page takes this long — a slow or busy computer's redraw. A story sets it. */
const slowDraw = { ms: 0 };

function SlowDraw() {
  if (slowDraw.ms > 0) {
    const until = performance.now() + slowDraw.ms;

    while (performance.now() < until) {
      // busy, as a slow computer is
    }
  }

  return null;
}

/** A detail page as the spy sees it: the nav, the main column with room to scroll past its end, the side card. */
function ADetailPage() {
  const header = useRef<HTMLElement | null>(null);
  const { active, scrollTo } = useScrollSpy(true, header, KEYS, spySectionDomId, MAIN);

  return (
    <Grid templateColumns="13rem 1fr 16rem" gap="4" p="4" alignItems="start">
      <Box position="sticky" top="4">
        <SectionNav sections={SECTIONS} active={active} onSelect={scrollTo} ariaLabel="Spy sections" />
      </Box>
      <Stack gap="4">
        {MAIN.map((key) => (
          <Section key={key} id={spySectionDomId(key)} title={key} testId={`spy-card-${key}`}>
            <Box h="560px" />
          </Section>
        ))}
        <Box h="1500px" />
      </Stack>
      <Section id={spySectionDomId("access")} title="access" testId="spy-card-access">
        <Box h="160px" />
      </Section>
      <SlowDraw />
    </Grid>
  );
}

const meta = {
  title: "Lib/useScrollSpy",
  component: ADetailPage,
} satisfies Meta<typeof ADetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The device asks for reduced motion — a click jumps instead of scrolling smoothly. Answers the undo. */
function reducedMotion(): () => void {
  const real = window.matchMedia;
  const motion = /prefers-reduced-motion/;

  window.matchMedia = (query: string) =>
    real.call(window, motion.test(query) ? (/:\s*reduce\b/.test(query) ? "all" : "not all") : query);

  return () => {
    window.matchMedia = real;
  };
}

/** The nav's item for `key`. */
function navItem(canvasElement: HTMLElement, key: Key): HTMLElement {
  return within(canvasElement).getByTestId(`section-nav-${key}`);
}

async function isLit(canvasElement: HTMLElement, key: Key) {
  await waitFor(() => expect(navItem(canvasElement, key)).toHaveAttribute("aria-current", "location"));
}

/** Scrolls the page so `key`'s card sits just under the reading line (`nudge` px further). */
function scrollToCard(canvasElement: HTMLElement, key: Key, nudge = 0) {
  const card = within(canvasElement).getByTestId(`spy-card-${key}`);

  window.scrollTo(0, window.scrollY + card.getBoundingClientRect().top - 8 + nudge);
}

/**
 * Scrolls to `key`'s card until scrolling lights it — a scroll on every try, so once a click's hold lets go the next
 * scroll decides by position again.
 */
async function scrollingLights(canvasElement: HTMLElement, key: Key, timeout: number) {
  let tries = 0;

  await waitFor(
    () => {
      scrollToCard(canvasElement, key, (tries++ % 2) * 2);
      expect(navItem(canvasElement, key)).toHaveAttribute("aria-current", "location");
    },
    { timeout },
  );
}

/** Every frame for `ms`, `key` stays lit — it never goes dark in between. */
async function staysLit(canvasElement: HTMLElement, key: Key, ms: number) {
  const until = performance.now() + ms;

  while (performance.now() < until) {
    await expect(navItem(canvasElement, key)).toHaveAttribute("aria-current", "location");
    await nextFrame();
  }
}

/**
 * THE LIGHT STAYS ON THE CARD CLICKED, however slow the redraw: read at History, a click on Access jumps back to the
 * top, where Items' card sits under the reading line, and every draw takes 300 ms. Access stays lit through the jump
 * and the slow draws after it; once landed, scrolling lights by position again. With the old 100 ms hold the spy's
 * first decision after the jump came unlocked and handed the light to Items.
 */
export const AClickHoldsThroughASlowRedraw: Story = {
  name: "A click's light holds through a slow redraw",
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "spy-card-access");
    const undo = reducedMotion();

    try {
      scrollToCard(canvasElement, "history");
      await isLit(canvasElement, "history");

      slowDraw.ms = 300;
      await userEvent.click(navItem(canvasElement, "access"));
      await isLit(canvasElement, "access");
      await staysLit(canvasElement, "access", 1200);
      // It did jump: Access's card is at the top, where scrolling alone would light Items.
      await expect(window.scrollY).toBe(0);

      slowDraw.ms = 0;
      await scrollingLights(canvasElement, "shipping", 1000);
    } finally {
      slowDraw.ms = 0;
      undo();
      window.scrollTo(0, 0);
    }
  },
};

/**
 * THE HOLD ENDS WITHIN 3 S where the browser never says the jump has landed (no `scrollend` — it is held back here):
 * after the jump to Access, scrolling to Shipping lights Shipping again once the cap has passed. Without the cap the
 * light would stay on Access for good.
 */
export const TheHoldEndsWithoutScrollend: Story = {
  name: "The hold ends with no scrollend",
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "spy-card-access");
    const undo = reducedMotion();
    const noScrollend = (event: Event) => event.stopImmediatePropagation();

    try {
      scrollToCard(canvasElement, "history");
      await isLit(canvasElement, "history");

      // Registered before the click's own listener, so the hook never hears it.
      window.addEventListener("scrollend", noScrollend, { capture: true });
      await userEvent.click(navItem(canvasElement, "access"));
      await isLit(canvasElement, "access");
      await expect(window.scrollY).toBe(0);

      await scrollingLights(canvasElement, "shipping", 8000);
    } finally {
      window.removeEventListener("scrollend", noScrollend, { capture: true });
      undo();
      window.scrollTo(0, 0);
    }
  },
};

/**
 * A CLICK ON A CARD ALREADY IN PLACE LETS GO AT ONCE: at the top, Access's card is where a jump would put it, so
 * nothing scrolls — the hold ends four frames on, and the next scroll lights by position.
 */
export const NothingToScrollLetsGo: Story = {
  name: "Nothing to scroll lets go at once",
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "spy-card-access");
    const undo = reducedMotion();

    try {
      window.scrollTo(0, 0);
      await isLit(canvasElement, "items");

      await userEvent.click(navItem(canvasElement, "access"));
      await isLit(canvasElement, "access");
      await expect(window.scrollY).toBe(0);

      // The hold counts four frames; six have passed before ONE scroll asks again.
      for (let frame = 0; frame < 6; frame++) {
        await nextFrame();
      }
      scrollToCard(canvasElement, "shipping");
      await isLit(canvasElement, "shipping");
    } finally {
      undo();
      window.scrollTo(0, 0);
    }
  },
};
