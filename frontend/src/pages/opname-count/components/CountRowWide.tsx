import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Card, Field, Grid, HStack, Icon, SimpleGrid, Spacer, Stack, Text } from "@chakra-ui/react";
import { ClipboardCheck, RotateCcw, Scale, Send } from "lucide-react";

import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { LINE_GRID, type LineLayout } from "../../../features/inventory/countedLineLayout";
import { differenceOf } from "../../../features/opname/adapt";
import { signedCount } from "../../../features/opname/OpnameBadges";
import { Outcome } from "../../../features/receiving/Outcome";
import type { OpnameRow } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { Locked, Part, Reasons, RowError, RowState } from "./countRowParts";
import { useCountRow } from "./useCountRow";

// ONE PRODUCT OF THE RACK ON A DESKTOP, drawn as Accept Delivery draws a line of the box (LineCard): WHAT IT IS and what it
// came to · THE COUNT · THE DIFFERENCE, side by side; the product goes on top where the column is narrower. A phone has its
// own card (CountRowCard); both count by useCountRow's steps.
//
//   [img] Tepung Terigu 1kg   │ ☑ Hitungan                  │ ⚖ Selisih
//         SL-03  [Anggrek]    │ Jumlah di rak   ↺ Hitung Ulang│ [Rusak] 1 pcs *
//   [Belum selesai]           │ [ −         2         + ]   │ [ Contoh: karung sobek …     ]
//   ───────────────────────   │ Rusak          Hilang       │ [Hilang] 1 pcs *
//   Sistem              (4)   │ [ −  1  + ]    [ −  1  + ]  │ [ Contoh: tidak ketemu …     ]
//   Hitungan            (2)   │ Yang rusak diturunkan …     │ [    ✓ Tandai Dihitung       ]
//   Selisih            (−2)   │                             │
//
// Before the count is in, the three figures are a dash (a-count-is-blind-then-revealed) and the middle holds the box and
// Kirim Hitungan.
export function CountRowWide({
  row,
  teamId,
  product,
  layout,
}: {
  row: OpnameRow;
  teamId: bigint;
  /** Its picture, name, code and team. */
  product: ReactNode;
  /** How the three parts sit — from the width of the column the cards are in (`lineLayout`). */
  layout: Exclude<LineLayout, "stack">;
}) {
  const { t } = useTranslation();
  const c = useCountRow(row, teamId);
  // While the box is up the book is not read beside it — a recount is as blind as the count was.
  const shown = row.revealed && !c.recounting;
  const difference = differenceOf(row);

  return (
    <Card.Root data-testid={`opname-count-row-${row.id}`} data-layout={layout}>
      <Card.Body>
        <Grid templateColumns={LINE_GRID[layout].columns} templateAreas={LINE_GRID[layout].areas} gap="card" alignItems="stretch">
          {/* 1 — WHAT IT IS, AND WHAT IT CAME TO. Nothing here is typed. */}
          <Stack gridArea="product" gap="card" alignSelf="start" minW="0">
            {product}
            <RowState row={row} />
            <Stack gap="2" borderTopWidth="1px" borderColor="border" pt="2">
              <Outcome
                label={t("opnameSession.detail.table.book")}
                value={shown ? row.systemStockCount.toString() : "—"}
                testId={`opname-count-expected-${row.id}`}
              />
              <Outcome
                label={t("opnameSession.detail.table.count")}
                value={shown ? row.recountedStockCount.toString() : "—"}
                testId={`opname-count-counted-${row.id}`}
              />
              <Outcome
                label={t("opnameSession.detail.table.difference")}
                value={shown ? signedCount(difference) : "—"}
                tone={!shown ? undefined : difference < 0n ? "error" : difference > 0n ? "info" : "success"}
                testId={`opname-count-difference-${row.id}`}
              />
            </Stack>
          </Stack>

          {/* 2 — THE COUNT. The box while counting; what was counted after, and how many of a short count are broken. */}
          <Part area="count" icon={ClipboardCheck} title={t("opnameSession.count.yourCount")}>
            <Stack gap="card">
              <Field.Root required={c.counting} disabled={!c.counting}>
                <HStack gap="2" w="full" minH="8">
                  <Field.Label>
                    {t("opnameSession.count.onRack")}
                    <Field.RequiredIndicator />
                  </Field.Label>
                  <Spacer />
                  {c.canRecount && (
                    <Button size="xs" variant="ghost" onClick={c.startRecount} data-testid={`opname-count-recount-${row.id}`}>
                      <Icon as={RotateCcw} boxSize="4" />
                      {t("opnameSession.count.recount")}
                    </Button>
                  )}
                  {c.recounting && (
                    <Button size="xs" variant="ghost" onClick={c.stopRecount} data-testid={`opname-count-recount-cancel-${row.id}`}>
                      {t("opnameSession.create.dismiss")}
                    </Button>
                  )}
                </HStack>
                {c.counting ? (
                  <QuantityInput
                    fill
                    min={0}
                    typeOver
                    value={c.typed}
                    onChange={c.setTyped}
                    aria-label={t("opnameSession.count.onRack")}
                    testId={`opname-count-input-${row.id}`}
                  />
                ) : (
                  <QuantityInput fill disabled value={row.recountedStockCount.toString()} onChange={() => {}} aria-label={t("opnameSession.count.onRack")} />
                )}
              </Field.Root>

              {c.counting && (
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
              )}

              {/* The lost are the system's; staff say how many of them are broken, and the rest follows. */}
              {c.explaining && c.short && (
                <Stack gap="1.5">
                  <SimpleGrid columns={2} gap="card">
                    <Field.Root minW="0">
                      <Field.Label>{t("opnameSession.draft.broken")}</Field.Label>
                      <QuantityInput
                        fill
                        min={0}
                        value={c.broken}
                        onChange={c.setBroken}
                        aria-label={t("opnameSession.count.brokenLabel")}
                        testId={`opname-count-broken-${row.id}`}
                      />
                    </Field.Root>
                    <Field.Root minW="0" disabled>
                      <Field.Label>{t("opnameSession.draft.lost")}</Field.Label>
                      <QuantityInput fill disabled value={c.lost.toString()} onChange={() => {}} aria-label={t("opnameSession.draft.lost")} />
                    </Field.Root>
                  </SimpleGrid>
                  <Text fontSize="xs" color="fg.muted">
                    {t("opnameSession.count.brokenHelp")}
                  </Text>
                </Stack>
              )}

              <RowError row={row} error={c.error} />
            </Stack>
          </Part>

          {/* 3 — THE DIFFERENCE, and why. */}
          <Part
            area="place"
            muted
            icon={Scale}
            title={t("opnameSession.count.theDifference")}
            aside={
              !row.revealed && (
                <Badge colorPalette="gray" data-testid={`opname-count-count-first-${row.id}`}>
                  {t("opnameSession.count.countFirst")}
                </Badge>
              )
            }
          >
            {c.counting && (
              <Text fontSize="sm" color="fg.muted">
                {t(c.recounting ? "opnameSession.count.recounting" : "opnameSession.count.revealHint")}
              </Text>
            )}

            {c.explaining && <Reasons row={row} c={c} />}
            {c.counted && <Locked row={row} />}
          </Part>
        </Grid>
      </Card.Body>
    </Card.Root>
  );
}
