import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Drawer, Icon, Portal, Skeleton, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { ChevronRight } from "lucide-react";

import { ExpenseKind, type ExpenseTotals, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { expenseKindLabel } from "../../../components/pickers/ExpenseKindSelect";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import type { ExpenseTypeDef } from "../../../features/expense/expenseTypes";
import { formatRupiah } from "../../../lib/money";
import { ExpenseGroupLines, type ExpenseStripGroup, expenseStripOf } from "./ExpenseTypeParts";

/** A group card's key — its test id `expenses-card-<key>` (and its Rincian's `expenses-card-<key>-detail`). */
const GROUP_KEY: Partial<Record<ExpenseKind, string>> = {
  [ExpenseKind.ADS]: "ads",
  [ExpenseKind.PAYROLL]: "payroll",
  [ExpenseKind.OPERATIONAL]: "operational",
  [ExpenseKind.OTHER]: "other",
  [ExpenseKind.STOCK_LOSS]: "stock-loss",
};

/**
 * BIAYA'S CARD STRIP (the-expenses-list-takes-the-list-shape — his rule a-list-summary-is-the-order-lists-card-strip):
 * **Total · Biaya · Uang masuk · Modal**, then one card per group this team may use — the period's figures as the server
 * sends them (ExpenseList.totals: every filter but Jenis), each group's rows from before the types (*Tanpa jenis*) as its
 * quiet line. Two rows on every screen, as the order list's measures sit over its piles; a phone keeps the order list's
 * strip, two to a row, Total across the whole of it.
 *
 * THE CARDS ARE READ-ONLY (the owner's accept, picture 12: *a card is not a control*) — Jenis is the one door to a group.
 * A group card with type lines carries **Rincian ›** at the end of its label row (a-breakdown-opens-from-rincian): only
 * the word is pressed, and it opens how the group adds up — the lines the month card drew under it — in a dialog on a
 * desktop, a bottom sheet on a phone.
 *
 * `totals` undefined = not landed yet (a phone's strip just opened, or the first read): the strip's shape as a skeleton.
 */
export function ExpenseStrip({
  totals: wire,
  types,
  isMobile,
}: {
  totals: ExpenseTotals | undefined;
  /** What this team may use (recordableTypes) — a warehouse's strip has no Iklan and no Modal at Rp 0. */
  types: readonly ExpenseTypeDef[];
  isMobile: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<ExpenseKind | null>(null);

  if (!wire) {
    return (
      <SimpleGrid
        columns={isMobile ? 2 : 4}
        gap="3"
        role="status"
        aria-label={t("common.loading")}
        data-testid="expenses-strip-loading"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} h="20" borderRadius="l2" gridColumn={isMobile && i === 0 ? "1 / -1" : undefined} />
        ))}
      </SimpleGrid>
    );
  }

  const strip = expenseStripOf(wire, types);
  const opened = open === null ? undefined : strip.groups.find((group) => group.kind === open);

  const moneyIn = (
    <Text as="span" color={strip.moneyIn !== 0 ? "success.fg" : undefined}>
      {formatRupiah(-strip.moneyIn)}
    </Text>
  );

  // RINCIAN › — the account report's own (ReportSummary's `details`): the word and a chevron at the label row's end.
  const details = (kind: ExpenseKind, testId: string) => (
    <Button
      variant="plain"
      size="2xs"
      h="auto"
      p="0"
      ms="auto"
      color="brand.fg"
      fontWeight="bold"
      onClick={() => setOpen(kind)}
      data-testid={testId}
    >
      {t("expenses.shape.details")}
      <Icon as={ChevronRight} boxSize="3" />
    </Button>
  );

  return (
    <Stack gap="3" data-testid="expenses-strip">
      {/* TWO ROWS, as the order list has its measures over its piles: the period's four figures, then the groups — one
          row of nine cards cut each group's *Tanpa jenis* line at 1440 and left two cards alone on a second row. */}
      <SummaryStrip testId="expenses-strip-figures">
        <SummaryCard
          label={t("expenses.shape.total")}
          value={formatRupiah(strip.total)}
          line={t("expenses.shape.totalHint")}
          emphasis
          wide={isMobile}
          testId="expenses-card-total"
        />
        <SummaryCard label={t("expenses.types.spending")} value={formatRupiah(strip.spending)} testId="expenses-card-spending" />
        <SummaryCard label={t("expenses.types.moneyIn")} value={moneyIn} testId="expenses-card-money-in" />
        {strip.showsCapital && (
          <SummaryCard
            label={t("expenses.types.capital")}
            value={formatRupiah(strip.capital)}
            line={t("expenses.types.capitalHint")}
            testId="expenses-card-capital"
          />
        )}
      </SummaryStrip>
      <SummaryStrip testId="expenses-strip-groups">
        {strip.groups.map((group) => {
          const key = GROUP_KEY[group.kind] ?? String(group.kind);
          // A group's rows from before the types — its *Tanpa jenis* part, the line with no type.
          const untyped = group.lines.find((line) => line.typeId === ExpenseType.UNSPECIFIED);

          return (
            <SummaryCard
              key={group.kind}
              label={expenseKindLabel(t, group.kind)}
              mark={group.lines.length > 0 ? details(group.kind, `expenses-card-${key}-detail`) : undefined}
              value={formatRupiah(group.total)}
              line={untyped ? t("expenses.shape.untyped", { amount: formatRupiah(untyped.total) }) : undefined}
              testId={`expenses-card-${key}`}
            />
          );
        })}
      </SummaryStrip>

      {opened && <ExpenseBreakdown group={opened} isMobile={isMobile} onClose={() => setOpen(null)} />}
    </Stack>
  );
}

/**
 * HOW ONE GROUP ADDS UP — a centred dialog on a desktop, a bottom sheet on a phone (the settlement margin's and Restok's
 * payments' pair, a-breakdown-opens-from-rincian). Its title the group; its body the group's lines and its figure.
 */
function ExpenseBreakdown({ group, isMobile, onClose }: { group: ExpenseStripGroup; isMobile: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const title = t("expenses.shape.breakdownTitle", { group: expenseKindLabel(t, group.kind) });
  const body = <ExpenseGroupLines group={group} />;

  if (isMobile) {
    return (
      <Drawer.Root open onOpenChange={(e) => !e.open && onClose()} placement="bottom">
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" data-testid="expenses-breakdown">
              <Drawer.Header>
                <Drawer.Title>{title}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              <Drawer.Body pb="6">{body}</Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root open onOpenChange={(e) => !e.open && onClose()} size="sm">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="expenses-breakdown">
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body pb="6">{body}</Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
