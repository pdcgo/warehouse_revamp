import { useTranslation } from "react-i18next";
import { HStack, Icon, Text } from "@chakra-ui/react";
import { Pointer } from "lucide-react";

export const description =
  "The line over a phone list whose cards open their record on a tap and their acts on a hold (`lib/useHold`, with `RowMenuSheet`): the cards draw no ⋯, so this is what says the acts are there. Drawn only for whoever has an act on the list. A list whose cards are PICKED by a tap has `PickAllLine` instead.";

export function HoldHint({ testId, text }: { testId: string; /** A screen's own line, in place of the shared one. */ text?: string }) {
  const { t } = useTranslation();

  return (
    <HStack gap="1.5" color="fg.muted" data-testid={testId}>
      <Icon as={Pointer} boxSize="3.5" flexShrink={0} />
      <Text fontSize="xs">{text ?? t("common.holdHint")}</Text>
    </HStack>
  );
}
