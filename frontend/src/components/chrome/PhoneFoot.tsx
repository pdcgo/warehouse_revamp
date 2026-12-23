import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Box } from "@chakra-ui/react";

import { holdPhoneFoot } from "../../layouts/shell";

export const description =
  "A phone page's act, kept at the foot of the screen wherever the page is scrolled to — Terima on the accept pages. " +
  "While it is on the page the shell's tab bar is gone (a-foot-button-takes-the-tab-bars-place): the button is where " +
  "the thumb is, and the page's own back is the way out. Only on a phone, and only on a page that has a back.";

// How tall the foot on screen is, on the document's root — read by Toaster.
const FOOT_HEIGHT = "--phone-foot";

// THE FOOT OF A PHONE'S PAGE — sticks at the bottom of the scroll region, its ground running to the screen's edges and
// over the page's own bottom gutter (MobileLayout pads the page `card` at the sides and 12 under it).
export function PhoneFoot({ children, testId, className }: { children: ReactNode; testId?: string; className?: string }) {
  const foot = useRef<HTMLDivElement>(null);

  // The tab bar leaves while this is mounted, and comes back with it gone.
  useEffect(() => holdPhoneFoot(), []);

  // A toast stands over the foot, never on its button: Toaster lifts itself by this much.
  useEffect(() => {
    const root = document.documentElement;
    const watch = new ResizeObserver(() => root.style.setProperty(FOOT_HEIGHT, `${foot.current?.offsetHeight ?? 0}px`));
    if (foot.current) watch.observe(foot.current);

    return () => {
      watch.disconnect();
      root.style.removeProperty(FOOT_HEIGHT);
    };
  }, []);

  return (
    <Box
      ref={foot}
      position="sticky"
      bottom="0"
      zIndex="docked"
      mt="auto"
      mb="-12"
      mx="calc(var(--chakra-spacing-card) * -1)"
      px="card"
      pt="3"
      pb="calc(env(safe-area-inset-bottom) + var(--chakra-spacing-3))"
      bg="bg"
      borderTopWidth="1px"
      borderColor="border"
      className={className}
      data-testid={testId}
    >
      {children}
    </Box>
  );
}
