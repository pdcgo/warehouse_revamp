import { useEffect } from "react";
import type { ReactNode } from "react";
import { Box } from "@chakra-ui/react";

import { holdPhoneFoot } from "../../layouts/shell";

export const description =
  "A phone page's act, kept at the foot of the screen wherever the page is scrolled to — Terima on the accept pages. " +
  "While it is on the page the shell's tab bar is gone (a-foot-button-takes-the-tab-bars-place): the button is where " +
  "the thumb is, and the page's own back is the way out. Only on a phone, and only on a page that has a back.";

// THE FOOT OF A PHONE'S PAGE — sticks at the bottom of the scroll region, its ground running to the screen's edges and
// over the page's own bottom gutter (MobileLayout pads the page `card` at the sides and 12 under it).
export function PhoneFoot({ children, testId, className }: { children: ReactNode; testId?: string; className?: string }) {
  // The tab bar leaves while this is mounted, and comes back with it gone.
  useEffect(() => holdPhoneFoot(), []);

  return (
    <Box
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
