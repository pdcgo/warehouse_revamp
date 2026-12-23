import { useTranslation } from "react-i18next";
import { Checkbox, Flex, Icon, Text } from "@chakra-ui/react";
import { Pointer } from "lucide-react";

export const description =
  "The line over a phone list whose cards are picked by a tap and opened by a hold. With nothing picked it says so; from the " +
  "first pick on, *Pilih semua* stands in its place, for the rest of the page. One height either way, so the cards never move.";

export interface PickAllLineProps {
  /** How many are picked, on this page or another — the box is there from the first. */
  picked: number;
  /** Every card of the page that can be picked is. */
  all: boolean;
  /** At least one of them is. */
  some: boolean;
  /** Nothing on the page can be picked, or the limit is reached with none of it picked. */
  disabled?: boolean;
  onToggleAll: () => void;
  testId: string;
  hintTestId: string;
}

export function PickAllLine({ picked, all, some, disabled = false, onToggleAll, testId, hintTestId }: PickAllLineProps) {
  const { t } = useTranslation();

  if (picked === 0) {
    return (
      <Flex key="hint" align="center" gap="1.5" h="5" color="fg.muted" animationStyle="swap" data-testid={hintTestId}>
        <Icon as={Pointer} boxSize="3.5" flexShrink={0} />
        <Text fontSize="xs">{t("common.pickHoldHint")}</Text>
      </Flex>
    );
  }

  return (
    <Flex key="all" align="center" h="5" animationStyle="swap">
      {/* The line is as tall as its words; the box keeps a thumb's 44px, reaching into the gaps above and under it. */}
      <Checkbox.Root
        size="sm"
        minH="11"
        my="-3"
        checked={all ? true : some ? "indeterminate" : false}
        disabled={disabled}
        onCheckedChange={onToggleAll}
        data-testid={testId}
      >
        <Checkbox.HiddenInput />
        <Checkbox.Control />
        <Checkbox.Label fontSize="sm">{t("common.pickAll")}</Checkbox.Label>
      </Checkbox.Root>
    </Flex>
  );
}
