import { Badge, Box, Field, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { DatePicker, dateInputToUnix } from "../../../components/datetime/DatePicker";
import { ExpiryLeft } from "../../../features/inventory/ExpiryCell";

// THE LINE'S EXPIRY, READ OFF THE BOX (the-warehouse-types-the-expiry-at-the-accept) — UNDER THE LINE'S DETAIL, its picker
// across the column, how long is left in a badge under it (owner, 2026-12-16: *"tanggal kadaluarsa ada di bawah detail dan
// selectnya penuh, teks hari ini/lewat/n hari lagi jadikan badge di bawahnya, defaulnya badge tanpa kadaluarsa"*,
// the-terima-expiry-sits-under-the-detail). Optional, one date per line; a box mixing several printed dates takes the
// SOONEST, which the hint says.
//
//   Tanggal kedaluwarsa (opsional)
//   [📅 29 Nov 2026                    × ]      ← the column's width
//   [20 hari lagi]                              ← a badge; [Tanpa kedaluwarsa] while no date is picked
//   Tanggal di kotak berbeda-beda? Pilih yang paling awal.
//
// Once picked, how long is left reads as the batch screens read it, as a badge (an-expiry-says-how-long-is-left,
// the-expiry-left-is-a-badge): amber within 30 days, red once past, grey beyond; the day itself is on the picker. A past date is ALLOWED
// (the-expiry-prototypes-are-accepted: the box says what it says) and reads red. × clears it: a line with no date
// accepts as today. Nothing received leaves it open — the date then has no batch to land on and is not sent.
export function ExpiryField({
  productId,
  value,
  onChange,
}: {
  productId: bigint;
  /** `yyyy-mm-dd`, "" = none. */
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const testId = `accept-expiry-${productId}`;

  return (
    <Field.Root data-testid={testId}>
      <Field.Label>
        {t("restock.accept.expiry.label")}{" "}
        <Text as="span" color="fg.subtle" fontWeight="normal">
          {t("restock.accept.courier.optional")}
        </Text>
      </Field.Label>
      {/* The picker across the column — the day in the app's format, and its × to clear. */}
      <Box w="full">
        <DatePicker value={value} onChange={onChange} clearable testId={`${testId}-input`} />
      </Box>
      <Box>
        {value !== "" ? (
          <ExpiryLeft unix={dateInputToUnix(value, false)} asBadge testId={`${testId}-left`} />
        ) : (
          <Badge colorPalette="gray" variant="subtle" whiteSpace="nowrap" data-testid={`${testId}-none`}>
            {t("restock.accept.expiry.none")}
          </Badge>
        )}
      </Box>
      <Field.HelperText>{t("restock.accept.expiry.hint")}</Field.HelperText>
    </Field.Root>
  );
}
