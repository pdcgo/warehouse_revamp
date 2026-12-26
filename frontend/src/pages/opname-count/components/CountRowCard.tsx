import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, Field, Icon, Stack, Text } from "@chakra-ui/react";
import { ClipboardCheck, RotateCcw, Scale, Send } from "lucide-react";

import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { differenceOf } from "../../../features/opname/adapt";
import { OpnameDifference } from "../../../features/opname/OpnameBadges";
import { OpnameFigureStrip } from "../../../features/opname/OpnameFigureStrip";
import type { OpnameRow } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { Locked, Part, Reasons, RowError, RowState } from "./countRowParts";
import { useCountRow } from "./useCountRow";

// ONE PRODUCT OF THE RACK ON A PHONE — the desktop's three parts (CountRowWide) as sections of one card
// (a-phones-card-holds-no-cards).
//
//   [img] Tepung Terigu 1kg
//         SL-03-ANG-003 [Anggrek]
//   [Belum selesai]
//   ─────────────────────────────
//   ☑ Hitungan                      ↺ Hitung Ulang
//   [ −          0          + ]     … once it is in: ░ Sistem 4 │ Hitungan 2 │ Selisih −2 ░
//   [      ➤ Kirim Hitungan   ]
//   ░ ⚖ Selisih ░░░░░░░░░░░░░░░░
//   ░ Dari yang kurang, berapa yang rusak?  [ −  0  + ]
//   ░ [Hilang] 2 pcs *   [ Contoh: tidak ketemu … ]
//   ░ [      ✓ Tandai Dihitung ]
//
// The steps, and what is typed, are useCountRow's.
//
// Unlike Accept Delivery there is no one button for the whole rack: the reveal is per product, because the server has
// to take the blind count before it shows the book.
export function CountRowCard({
  row,
  teamId,
  product,
}: {
  row: OpnameRow;
  teamId: bigint;
  /** Its picture, name, code and team. */
  product: ReactNode;
}) {
  const { t } = useTranslation();
  const c = useCountRow(row, teamId);
  // A part with nothing in it yet is left out: what comes next is said under the count.
  const difference = row.revealed && !c.recounting;

  return (
    <Card.Root data-testid={`opname-count-row-${row.id}`} data-layout="stack">
      <Card.Body>
        <Stack gap="card">
          {/* 1 — WHAT IT IS. Nothing here is typed. */}
          <Stack gap="2.5" minW="0">
            {product}
            <RowState row={row} />
            <RowError row={row} error={c.error} />
          </Stack>

          {/* 2 — THE COUNT. The box while counting, then the three figures. */}
          <Part
            area="count"
            stacked
            last={!difference}
            icon={ClipboardCheck}
            title={t("opnameSession.count.yourCount")}
            aside={
              c.canRecount ? (
                <Button size="xs" variant="ghost" onClick={c.startRecount} data-testid={`opname-count-recount-${row.id}`}>
                  <Icon as={RotateCcw} boxSize="4" />
                  {t("opnameSession.count.recount")}
                </Button>
              ) : c.recounting ? (
                <Button size="xs" variant="ghost" onClick={c.stopRecount} data-testid={`opname-count-recount-cancel-${row.id}`}>
                  {t("opnameSession.create.dismiss")}
                </Button>
              ) : undefined
            }
          >
            {c.counting ? (
              <Stack gap="2">
                <QuantityInput
                  fill
                  min={0}
                  typeOver
                  value={c.typed}
                  onChange={c.setTyped}
                  aria-label={t("opnameSession.count.yourCount")}
                  testId={`opname-count-input-${row.id}`}
                />
                <Button
                  colorPalette="brand"
                  w="full"
                  disabled={c.typed === ""}
                  loading={c.submitting}
                  onClick={c.submit}
                  data-testid={`opname-count-submit-${row.id}`}
                >
                  <Icon as={Send} boxSize="4" />
                  {t(c.recounting ? "opnameSession.count.submitRecount" : "opnameSession.count.submit")}
                </Button>
                <Text fontSize="xs" color="fg.muted">
                  {t(c.recounting ? "opnameSession.count.recounting" : "opnameSession.count.revealHint")}
                </Text>
              </Stack>
            ) : (
              <OpnameFigureStrip
                figures={[
                  {
                    label: t("opnameSession.detail.table.book"),
                    value: row.systemStockCount.toString(),
                    testId: `opname-count-expected-${row.id}`,
                  },
                  {
                    label: t("opnameSession.detail.table.count"),
                    value: row.recountedStockCount.toString(),
                    testId: `opname-count-counted-${row.id}`,
                  },
                  {
                    label: t("opnameSession.detail.table.difference"),
                    value: <OpnameDifference value={differenceOf(row)} testId={`opname-count-difference-${row.id}`} />,
                  },
                ]}
              />
            )}
          </Part>

          {/* 3 — THE DIFFERENCE. The numbers are the system's; staff say how many are broken, and why. */}
          {difference && (
            <Part area="place" stacked last muted icon={Scale} title={t("opnameSession.count.theDifference")}>
              {c.explaining && (
                <Reasons row={row} c={c}>
                  {c.short && (
                    <Field.Root>
                      <Field.Label>{t("opnameSession.count.brokenLabel")}</Field.Label>
                      <QuantityInput
                        fill
                        min={0}
                        value={c.broken}
                        onChange={c.setBroken}
                        aria-label={t("opnameSession.count.brokenLabel")}
                        testId={`opname-count-broken-${row.id}`}
                      />
                      <Field.HelperText>{t("opnameSession.count.brokenHelp")}</Field.HelperText>
                    </Field.Root>
                  )}
                </Reasons>
              )}
              {c.counted && <Locked row={row} />}
            </Part>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
