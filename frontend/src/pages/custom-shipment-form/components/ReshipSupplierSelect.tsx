import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, HStack, Icon, Select, Span, Stack, createListCollection } from "@chakra-ui/react";
import { Factory } from "lucide-react";

import { SelectSheet } from "../../../components/pickers/SelectSheet";
import type { ReshipSupplier } from "../../../features/customShipment/customShipments";
import { useIsMobile } from "../../../layouts/shell";

export interface ReshipSupplierChoice {
  key: string;
  /** Left out for broken lines that name no supplier. */
  supplier?: ReshipSupplier;
  /** The broken units of its lines still to send back. */
  broken: number;
}

interface SupplierItem {
  value: string;
  label: string;
  contact: string;
  broken: number;
}

// WHICH SUPPLIER A RETURN GOES BACK TO — one parcel, one supplier. A plain select: it offers only the suppliers the picked
// restock's broken lines name, a handful at most. On a phone it is a drawer from the bottom (a-phones-pickers-are-drawers).
//
//   [🏭]  CV Cahaya Abadi  [2 rusak]
//         0812-2222-3333
export function ReshipSupplierSelect({
  suppliers,
  value,
  onChange,
  title,
  placeholder,
  disabled,
  testId,
}: {
  suppliers: ReshipSupplierChoice[];
  value: string;
  onChange: (key: string) => void;
  /** The field's name — the drawer's title. */
  title: string;
  placeholder: string;
  disabled: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const items = useMemo(
    () =>
      suppliers.map(
        (s): SupplierItem => ({
          value: s.key,
          label: s.supplier?.name ?? t("customShipment.form.noSupplier"),
          contact: s.supplier?.contact ?? "",
          broken: s.broken,
        }),
      ),
    [suppliers, t],
  );
  const collection = useMemo(() => createListCollection({ items }), [items]);
  const optionTestId = (item: SupplierItem) => `${testId}-${item.value}`;

  if (phone) {
    return (
      <SelectSheet<SupplierItem>
        title={title}
        items={items}
        valueOf={(item) => item.value}
        matches={(item, needle) => `${item.label} ${item.contact}`.toLowerCase().includes(needle)}
        renderOption={(item) => <SupplierOption item={item} />}
        renderValue={(item) => <Span lineClamp={1}>{item.label}</Span>}
        value={value === "" ? null : value}
        onPick={(item) => onChange(item.value)}
        placeholder={placeholder}
        searchPlaceholder={t("customShipment.form.supplierSearch")}
        emptyText={placeholder}
        noMatchText={t("customShipment.form.supplierNoMatch")}
        disabled={disabled}
        icon={Factory}
        testId={testId}
        optionTestId={optionTestId}
      />
    );
  }

  return (
    <Select.Root
      collection={collection}
      disabled={disabled}
      value={value === "" ? [] : [value]}
      onValueChange={(e) => e.value[0] !== undefined && onChange(e.value[0])}
    >
      <Select.HiddenSelect />
      <Select.Control>
        <Select.Trigger data-testid={testId}>
          {/* The icon at the field's start, as the restock field beside it. */}
          <HStack gap="2" flex="1" minW="0">
            <Icon as={Factory} boxSize="4" color="fg.muted" flexShrink={0} aria-hidden />
            <Select.ValueText flex="1" minW="0" maxW="none" textAlign="start" placeholder={placeholder} />
          </HStack>
        </Select.Trigger>
        <Select.IndicatorGroup>
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>
      <Select.Positioner>
        <Select.Content>
          {items.map((item) => (
            <Select.Item item={item} key={item.value} data-testid={optionTestId(item)}>
              <SupplierOption item={item} />
              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  );
}

/** A supplier as an option — its icon first (a-picker-option-leads-with-its-kind), its name and what is broken, its contact. */
function SupplierOption({ item }: { item: SupplierItem }) {
  const { t } = useTranslation();

  return (
    <Flex align="center" gap="2.5" minW="0">
      <Flex boxSize="8" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted">
        <Icon as={Factory} boxSize="4" aria-hidden />
      </Flex>
      <Stack gap="0.5" minW="0">
        <HStack gap="2">
          <Span lineClamp={1}>{item.label}</Span>
          <Badge colorPalette="error" size="sm" flexShrink={0}>
            {t("customShipment.form.brokenUnits", { count: item.broken })}
          </Badge>
        </HStack>
        {item.contact && (
          <Span color="fg.muted" fontSize="xs" lineClamp={1}>
            {item.contact}
          </Span>
        )}
      </Stack>
    </Flex>
  );
}
