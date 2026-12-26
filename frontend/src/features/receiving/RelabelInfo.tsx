import { Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Printer } from "lucide-react";

import { CopyText } from "../../components/chrome/CopyText";

// A BORROWED LINE'S NEW LABEL (a-returned-borrowed-unit-is-relabelled-at-the-accept) — the units come back as the selling
// team's OWN product, so the line says the code that is stuck over the lender's while they are still in hand. Drawn as the
// line's problem notes are (ProblemNoteInfo): a grey ground with an edge in its tone.
//
//   ▌ 🖨 Ganti label
//   ▌ TOP-01 ⧉
//   ▌ Topi Rajut
//   ▌ Cetak 1 label dan tempel di atas TOP-P
export function RelabelInfo({
  code,
  name,
  over,
  count,
  testId,
}: {
  /** The own product's code — the label to print. */
  code: string;
  name: string;
  /** The lender's code it covers. */
  over: string;
  /** The good units — a label each. */
  count: number;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <Stack
      gap="1"
      bg="bg.muted"
      rounded="l2"
      p="3"
      borderLeftWidth="3px"
      borderLeftColor="primary.solid"
      minW="0"
      data-testid={testId}
    >
      <Flex align="center" gap="1.5" color="primary.fg">
        <Icon as={Printer} boxSize="4" flexShrink={0} />
        <Text fontSize="sm" fontWeight="bold">
          {t("picking.returnAccept.relabelTitle")}
        </Text>
      </Flex>
      <CopyText value={code} mono fontSize="md" testId={`${testId}-code`} />
      <Text fontSize="sm" truncate title={name}>
        {name}
      </Text>
      <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-count`}>
        {count > 0 ? t("picking.returnAccept.relabelCount", { count, code: over }) : t("picking.returnAccept.relabelNone")}
      </Text>
    </Stack>
  );
}
