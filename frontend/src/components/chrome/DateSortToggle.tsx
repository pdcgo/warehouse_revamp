import { useTranslation } from "react-i18next";
import { Button, Icon, SegmentGroup } from "@chakra-ui/react";
import { CalendarArrowDown, CalendarArrowUp } from "lucide-react";

import { useIsMobile } from "../../layouts/shell";

export const description =
  "A timeline's date order — the newest first until it is changed. On a desktop one small button saying the order shown (Terbaru / Terlama), a tap turns it over; it sits at the right end of the section's title, or of the card's title on a timeline that is its own card. On a phone both orders side by side, a segmented control across the width (Terbaru | Terlama), over the tab's card, under the tabs — or under the card's title.";

/** Which end of a timeline is on top. */
export type DateOrder = "newest" | "oldest";

/** A timeline's steps, given oldest first, in the order picked. */
export function inDateOrder<T>(oldestFirst: readonly T[], order: DateOrder): T[] {
  return order === "newest" ? [...oldestFirst].reverse() : [...oldestFirst];
}

/** A desktop's one button (the order shown, a tap turns it over); a phone's full-width segmented pair. */
export function DateSortToggle({
  order,
  onChange,
  testId,
}: {
  order: DateOrder;
  onChange: (order: DateOrder) => void;
  testId?: string;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const newest = order === "newest";

  // ON A PHONE BOTH ORDERS, ACROSS THE WIDTH (owner, 2026-12-21) — a thumb picks one rather than guessing what a tap does.
  if (isMobile) {
    return (
      <SegmentGroup.Root
        value={order}
        // Ark emits null when the picked segment is tapped again — an order has no "off", so that is ignored.
        onValueChange={(e) => e.value && onChange(e.value as DateOrder)}
        aria-label={t("common.dateSort.label")}
        w="full"
        data-testid={testId}
        data-order={order}
      >
        <SegmentGroup.Indicator />
        {(["newest", "oldest"] as const).map((value) => (
          <SegmentGroup.Item key={value} value={value} flex="1" justifyContent="center" data-testid={testId && `${testId}-${value}`}>
            <Icon as={value === "newest" ? CalendarArrowDown : CalendarArrowUp} boxSize="4" />
            <SegmentGroup.ItemText>{t(`common.dateSort.${value}`)}</SegmentGroup.ItemText>
            <SegmentGroup.ItemHiddenInput />
          </SegmentGroup.Item>
        ))}
      </SegmentGroup.Root>
    );
  }

  const label = t(newest ? "common.dateSort.newestLabel" : "common.dateSort.oldestLabel");

  return (
    <Button
      size="xs"
      variant="ghost"
      color="fg.muted"
      flexShrink={0}
      aria-label={label}
      title={label}
      data-testid={testId}
      data-order={order}
      onClick={() => onChange(newest ? "oldest" : "newest")}
    >
      <Icon as={newest ? CalendarArrowDown : CalendarArrowUp} boxSize="4" />
      {t(newest ? "common.dateSort.newest" : "common.dateSort.oldest")}
    </Button>
  );
}
