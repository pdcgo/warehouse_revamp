import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Flex, HStack, Icon, Text } from "@chakra-ui/react";
import { ArrowLeftRight, Link2 } from "lucide-react";

import type { SupplierChannel } from "../../gen/warehouse/supplier/v1/supplier_channel_pb";
import type { SupplierRecord } from "../suppliers/adapt";
import { LineSupplier } from "./LineSupplier";
import {
  SupplierChannelPicker,
  type SupplierChannelPick,
  type SupplierChannelPickerProps,
} from "../../components/pickers/SupplierChannelPicker";

export interface SupplierBoxProps {
  teamId: bigint;
  /** What is chosen; `supplierId` 0n = nothing yet. */
  value: SupplierChannelPick;
  suppliers: Record<string, SupplierRecord>;
  channels: Record<string, SupplierChannel>;
  onPick: (pick: SupplierChannelPick) => void;
  /** Closed — shown, never changed (a stored line while the box is at the door). */
  locked?: boolean;
  /** What an empty box says — *Belum dipilih*. */
  noneText: string;
  /** After the supplier's name, on its line — the *Ikut semua* mark. */
  after?: ReactNode;
  /** More actions at the box's end — ✕, Ikut Semua. */
  actions?: ReactNode;
  /** `<testId>-field` is the box; the chosen supplier, or the empty text, is `shownTestId`. */
  testId: string;
  shownTestId: string;
  /** The popup's prefix while nothing is chosen, and once something is — they may differ. */
  pickerTestId: string;
  changeTestId: string;
  /** The popup's title — the picker's own when omitted. */
  pickerTitle?: string;
  /** The popup held to these suppliers — Kirim Ulang's default (SupplierChannelPicker's `only`). */
  only?: SupplierChannelPickerProps["only"];
}

// SupplierBox — WHERE SOMETHING WAS BOUGHT, AS A FIELD: the same box for a form's default supplier and for each
// product's *Dibeli dari* — on the restock form and on Kirim Ulang (owner: *"hubungkan supplier per produk desainnya kurang"*, a-product-picks-its-supplier-from-the-same-box).
//
//   ┌──────────────────────────────────────────────┐
//   │ Belum dipilih                [⛓ Pilih Supplier] │    nothing yet
//   └──────────────────────────────────────────────┘
//   ┌──────────────────────────────────────────────┐
//   │ CV Cahaya Abadi  [Ikut semua]      [⇄ Ganti] ✕ │    chosen — the name, then the store under it
//   │ Other · cahayaabadi.co.id                     │
//   └──────────────────────────────────────────────┘
//
// One height, picked or not, and it never wraps: the name gives way, the buttons hold their place.
//
// Every box's popup, with nothing to list, links to the suppliers page — where Tambah Pemasok is — in a new tab
// (the-supplier-popup-points-to-create-supplier-when-none-exists, a-helper-link-opens-a-new-tab).
const SUPPLIERS_PAGE = "/inventories/suppliers";

export function SupplierBox({
  teamId,
  value,
  suppliers,
  channels,
  onPick,
  locked,
  noneText,
  after,
  actions,
  testId,
  shownTestId,
  pickerTestId,
  changeTestId,
  pickerTitle,
  only,
}: SupplierBoxProps) {
  const { t } = useTranslation();
  const chosen = value.supplierId > 0n;

  return (
    // THE FIELDS' OWN LINE (owner, 2026-12-22: the supplier boxes' borders did not match) — `border`, as every input's
    // resting line, and a white ground, so it reads as one more field on a grey line.
    <Flex
      gap="2"
      align="center"
      borderWidth="1px"
      borderColor="border"
      borderRadius="md"
      bg={locked ? "bg.muted" : "bg"}
      px="3"
      h="14"
      minW="0"
      data-testid={`${testId}-field`}
    >
      <Box flex="1" minW="0">
        {chosen ? (
          <LineSupplier
            supplierId={value.supplierId}
            supplierChannelId={value.supplierChannelId}
            suppliers={suppliers}
            channels={channels}
            after={after}
            testId={shownTestId}
          />
        ) : (
          <Text fontSize="sm" color="fg.muted" lineClamp={1} data-testid={shownTestId}>
            {noneText}
          </Text>
        )}
      </Box>

      {!locked && (
        <HStack gap="1" flexShrink={0}>
          <SupplierChannelPicker
            teamId={teamId}
            value={chosen ? value : undefined}
            onChange={onPick}
            createSupplierHref={SUPPLIERS_PAGE}
            title={pickerTitle}
            only={only}
            testId={chosen ? changeTestId : pickerTestId}
            trigger={
              <Button type="button" size="xs" variant="outline">
                <Icon as={chosen ? ArrowLeftRight : Link2} boxSize="4" />
                {chosen ? t("restock.form.changeSupplier") : t("restock.form.allSupplierPick")}
              </Button>
            }
          />
          {actions}
        </HStack>
      )}
    </Flex>
  );
}
