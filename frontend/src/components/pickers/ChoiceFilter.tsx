import { useMemo } from "react";
import type { ElementType, ReactNode } from "react";
import { Icon, Select, Text, createListCollection } from "@chakra-ui/react";

// ONE OF A FEW FIXED CHOICES, AS A FILTER — the products list's lock and stock-age filters, the Team Balance list's team
// type. A static, small set, so a plain list and not a search (a search over four options you can already see is a
// keystroke tax); an × on a pick that clears it back to "any" (every-filter-clears-from-its-own-x), emitting `undefined`,
// the "none" sentinel. Chakra's composable Select, never a NativeSelect (chakra-first-whenever-it-has-the-component).
// Rendered inline (no Portal), as MarketplaceSelect is, so it also works inside the phone's Filter sheet.
export const description =
  "One of a few fixed choices as a filter (Chakra Select, inline): the placeholder reads as \"any\", a pick carries an × that clears it back, emitting undefined. Given `icon` it carries one at its start, as every filter on a strip; an option given `node` is drawn as that (a kind as its badge) in the list and, picked, in the field. Given `name`, a pick reads after it (\"Ship-by deadline · Today\"), for choices that do not say what they filter.";

export function ChoiceFilter<V extends string>({
  value,
  onChange,
  options,
  placeholder,
  icon,
  name,
  testId,
}: {
  value: V | undefined;
  onChange: (value: V | undefined) => void;
  /** `node` draws the choice — in the list and, picked, in the field — in place of its plain label (a kind as its badge). */
  options: { value: V; label: string; node?: ReactNode }[];
  placeholder: string;
  /** A small icon at the field's start, so the filter is known by its look. */
  icon?: ElementType;
  /** What is filtered, quiet before a pick whose words do not say it alone ("Today" — of what?). */
  name?: string;
  /** The trigger's test id; its × is `<testId>-clear` and each option `<testId>-option-<value>`. */
  testId: string;
}) {
  const collection = useMemo(() => createListCollection({ items: options }), [options]);
  const picked = options.find((option) => option.value === value);

  return (
    <Select.Root
      collection={collection}
      value={value !== undefined ? [value] : []}
      onValueChange={(e) => onChange((e.value[0] as V | undefined) ?? undefined)}
    >
      <Select.HiddenSelect />
      <Select.Control>
        <Select.Trigger justifyContent="flex-start" gap="2" data-testid={testId}>
          {icon && <Icon as={icon} boxSize="4" color="fg.muted" flexShrink="0" data-testid={`${testId}-icon`} />}
          <Select.ValueText flex="1" minW="0" textAlign="start" placeholder={placeholder}>
            {name && picked ? (
              <>
                <Text as="span" color="fg.muted">
                  {name} ·{" "}
                </Text>
                {picked.node ?? picked.label}
              </>
            ) : (
              picked?.node
            )}
          </Select.ValueText>
        </Select.Trigger>
        <Select.IndicatorGroup>
          {/* Zag hides it while nothing is picked. */}
          <Select.ClearTrigger data-testid={`${testId}-clear`} />
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>
      <Select.Positioner>
        <Select.Content>
          {collection.items.map((item) => (
            <Select.Item item={item} key={item.value} data-testid={`${testId}-option-${item.value}`}>
              <Select.ItemText>{item.node ?? item.label}</Select.ItemText>
              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  );
}
