import { Box, Card, Field, Flex, Input, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { CharCount } from "../../../components/inputs/CharCount";
import { CurrencyInput } from "../../../components/inputs/CurrencyInput";
import { FLASH_ON_LANDING } from "../../../lib/useScrollSpy";

/** The note's limit — the proto's `courier_charge_note` max_len, so the box stops where the server would refuse. */
const NOTE_MAX = 200;

// THE COURIER'S ASK AT THE DOOR — its own card in the info column, under the order's record: everything above it is on
// the order, and this is what the crew may type. Rarely asked, so empty by default; what it was for is optional
// (the-couriers-charge-note-is-optional). The amount and the note are the PAGE's state (index.tsx); the card was the
// page's own markup until #431 moved it here unchanged, so the page can hand it to React.memo (memoCards.ts) and a key
// typed in a line leaves it alone — `onCharge` and `onNote` are the page's state setters, which never change.
export function ReturnCourierCard({
  charge,
  note,
  onCharge,
  onNote,
}: {
  charge: string;
  note: string;
  onCharge: (value: string) => void;
  onNote: (value: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <Card.Root
      data-testid="return-accept-courier"
      data-jump="charge"
      scrollMarginTop="calc(var(--accept-header-h, 0px) + 1rem)"
      css={FLASH_ON_LANDING}
    >
      <Card.Body>
        <Stack gap="field">
          <Stack gap="0.5">
            <Text fontWeight="bold">{t("picking.acceptReturn.courierTitle")}</Text>
            <Text fontSize="xs" color="fg.muted">
              {t("picking.acceptReturn.courierHint")}
            </Text>
          </Stack>
          <Field.Root>
            <Field.Label>{t("picking.acceptReturn.courierAmount")}</Field.Label>
            <CurrencyInput value={charge} onChange={onCharge} data-testid="return-accept-charge" />
          </Field.Root>
          <Field.Root>
            <Field.Label>{t("picking.acceptReturn.courierNote")}</Field.Label>
            <Input
              value={note}
              maxLength={NOTE_MAX}
              placeholder={t("picking.acceptReturn.courierNotePlaceholder")}
              data-testid="return-accept-charge-note"
              onChange={(e) => onNote(e.target.value)}
            />
            <Flex w="full" justify="space-between" gap="2">
              <Box />
              <CharCount value={note} max={NOTE_MAX} />
            </Flex>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
