import { useTranslation } from "react-i18next";
import { Icon, SegmentGroup } from "@chakra-ui/react";
import { Boxes, Truck } from "lucide-react";

export type PickView = "product" | "awb";

// PRODUCTS, OR GROUPED BY AWB (owner: *"produk card juga bisa 2 mode, mode produk saja atau mode group by resi atau
// awb"*) — the same cards and the same count, read two ways: one card per product over every order, or each order's
// products under its AWB. A segmented choice, drawn as every one in the app (a-segmented-choice-is-in-the-main-tone).
export function PickViewSwitch({ value, onChange }: { value: PickView; onChange: (view: PickView) => void }) {
  const { t } = useTranslation();

  return (
    <SegmentGroup.Root
      value={value}
      // Ark emits null when the chosen segment is clicked again — a view has no "off", so that is ignored.
      onValueChange={(e) => onChange((e.value as PickView | null) ?? value)}
      aria-label={t("warehousePick.view.label")}
      data-testid="pick-view"
    >
      <SegmentGroup.Indicator />
      <SegmentGroup.Item value="product" data-testid="pick-view-product">
        <Icon as={Boxes} boxSize="3.5" />
        <SegmentGroup.ItemText>{t("warehousePick.view.product")}</SegmentGroup.ItemText>
        <SegmentGroup.ItemHiddenInput />
      </SegmentGroup.Item>
      <SegmentGroup.Item value="awb" data-testid="pick-view-awb">
        <Icon as={Truck} boxSize="3.5" />
        <SegmentGroup.ItemText>{t("warehousePick.view.awb")}</SegmentGroup.ItemText>
        <SegmentGroup.ItemHiddenInput />
      </SegmentGroup.Item>
    </SegmentGroup.Root>
  );
}
