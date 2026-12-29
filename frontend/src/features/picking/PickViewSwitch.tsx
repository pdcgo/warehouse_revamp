import { useTranslation } from "react-i18next";
import { Icon, SegmentGroup } from "@chakra-ui/react";
import { Boxes } from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** `awb` — grouped by the transaction: an order's AWB, a transfer. The address carries the value. */
export type PickView = "product" | "awb";

// PRODUCTS, OR GROUPED BY TRANSACTION — the same cards and the same count, read two ways: one card per product over them
// all, or each one's products under its AWB or its transfer number. A segmented choice, drawn as every one in the app
// (a-segmented-choice-is-in-the-main-tone).
export function PickViewSwitch({
  value,
  onChange,
  groupLabel,
  groupIcon,
}: {
  value: PickView;
  onChange: (view: PickView) => void;
  /** The grouped view's name — *Per Resi & ID*, *Per Transfer*. */
  groupLabel: string;
  groupIcon: LucideIcon;
}) {
  const { t } = useTranslation();
  const share = { flex: { base: "1", md: "none" }, justifyContent: "center" };

  return (
    <SegmentGroup.Root
      value={value}
      // Ark emits null when the chosen segment is clicked again — a view has no "off", so that is ignored.
      onValueChange={(e) => onChange((e.value as PickView | null) ?? value)}
      aria-label={t("warehousePick.view.label")}
      // On a phone the two share the whole line.
      w={{ base: "full", md: "auto" }}
      data-testid="pick-view"
    >
      <SegmentGroup.Indicator />
      <SegmentGroup.Item value="product" {...share} data-testid="pick-view-product">
        <Icon as={Boxes} boxSize="3.5" />
        <SegmentGroup.ItemText>{t("warehousePick.view.product")}</SegmentGroup.ItemText>
        <SegmentGroup.ItemHiddenInput />
      </SegmentGroup.Item>
      <SegmentGroup.Item value="awb" {...share} data-testid="pick-view-awb">
        <Icon as={groupIcon} boxSize="3.5" />
        <SegmentGroup.ItemText>{groupLabel}</SegmentGroup.ItemText>
        <SegmentGroup.ItemHiddenInput />
      </SegmentGroup.Item>
    </SegmentGroup.Root>
  );
}
