import { Fragment } from "react";
import { Badge, Box, Button, Card, Checkbox, Flex, Separator, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import type { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { ReprintLabelIcon } from "../../../features/orders/ReprintLabel";
import { PRINTED_HOURS } from "../printedStore";
import type { Chosen, LabelState } from "../types";
import type { Validity } from "../validity";
import type { PrintGroup } from "./OrderMarks";
import { IndexBadge, LabelIcon, PrintedCheck, StatusBadge } from "./OrderMarks";

/** One order on the print, as its row says it. */
export interface NavItem {
  chosen: Chosen;
  step?: OrderStatus;
  label: LabelState;
  validity: Validity;
  group: PrintGroup;
  /** When this device printed it, within the last day. */
  printedAt?: number;
  /** Ticked — it prints. */
  checked: boolean;
}

const GROUPS: PrintGroup[] = ["notPrinted", "printed", "invalid"];

// THE AWB LIST (owner: *"di atas pilih semua ada checkbox belum dicetak, default dicentang, di bawahnya checkbox sudah
// dicetak, bawahnya lagi checkbox tidak valid, baru pilih semua, di bawah pilih semua ada line"*, the-awb-list-ticks-by-group;
// *"awb checkbox di bawah angka?"*, an-awb-row-is-its-resi-status-and-label):
//
//   AWB                         3 dari 4 dicentang
//   ☑ Belum dicetak (3)        each ticks or unticks its group at once — checked when all of it is ticked, a dash when
//   ☐ Sudah dicetak (0)        some is; as the page opens only the labels not printed yet are ticked
//   ☑ Cetak ulang (2)          the labels that changed after their print — among Belum dicetak, not a group of their own
//   ☐ Tidak valid (1)
//   ☑ Pilih semua
//   ─────────────────────────
//   ☑  1. AJ0954283990              its tick, its number, the resi whole — highlighted yellow when it prints AGAIN
//          [Perlu konfirmasi] 🗎 🖨 ✓    its status, its label, the reprint's icon, a green check once printed
//
// A click on the row takes the preview to that label, blinking where it lands (a-nav-jump-blinks-where-it-lands); the
// row whose label is in view carries the ACTIVE RING.
export function AwbNav({
  items,
  active,
  onJump,
  onCheck,
  onCheckGroup,
  onCheckReprint,
  onCheckAll,
  toPrint,
  fill = false,
}: {
  items: NavItem[];
  /** How many labels Print sends — ticked, with something to print. */
  toPrint: number;
  active: string;
  onJump: (id: bigint) => void;
  onCheck: (id: bigint, checked: boolean) => void;
  /** Tick, or untick, every label of a group. */
  onCheckGroup: (group: PrintGroup, checked: boolean) => void;
  /** Tick, or untick, every label that prints AGAIN — changed after its print. */
  onCheckReprint: (checked: boolean) => void;
  /** Tick every label, or none. */
  onCheckAll: (checked: boolean) => void;
  /** Fill a sticky column down to the window's foot, the rows scrolling inside — a wide screen's. */
  fill?: boolean;
}) {
  const { t } = useTranslation();
  const anyPrinted = items.some((item) => item.printedAt !== undefined);

  /** A tick over some rows — checked when all are, a dash when some are; off and locked over none. */
  const over = (rows: NavItem[], label: string, testId: string, onChange: (on: boolean) => void, bold = false) => {
    const on = rows.filter((row) => row.checked).length;
    const all = rows.length > 0 && on === rows.length;

    return (
      <Checkbox.Root
        size="sm"
        checked={all ? true : on > 0 ? "indeterminate" : false}
        disabled={rows.length === 0}
        onCheckedChange={() => onChange(!all)}
        data-testid={testId}
      >
        <Checkbox.HiddenInput />
        <Checkbox.Control />
        <Checkbox.Label fontWeight={bold ? "bold" : "normal"}>{label}</Checkbox.Label>
      </Checkbox.Root>
    );
  };

  return (
    <Card.Root
      flex={fill ? "1 1 auto" : undefined}
      minH={fill ? "0" : undefined}
      overflow={fill ? "hidden" : undefined}
      data-testid="print-receipts-nav"
    >
      <Card.Body minH="0" gap="3">
        <Stack gap="2" flexShrink={0}>
          <Flex align="baseline" gap="2">
            <Text fontWeight="bold">{t("printReceipts.nav.title")}</Text>
            {/* HOW MANY PRINT, AS A BADGE (owner: *"n dari n dicentang ganti jadi badge n akan dicetak"*). */}
            <Badge ms="auto" colorPalette="brand" variant="subtle" data-testid="print-receipts-nav-count">
              {t("printReceipts.nav.toPrint", { count: toPrint })}
            </Badge>
          </Flex>

          {/* THE GROUPS' TICKS — Belum dicetak, Sudah dicetak, Cetak ulang (owner: *"di atas checkbox tidak valid ada
              checkbox cetak ulang"*), Tidak valid — then Pilih semua, then a line. */}
          {GROUPS.map((group) => {
            const rows = items.filter((item) => item.group === group);
            const tick = over(
              rows,
              t("printReceipts.nav.group", { name: t(`printReceipts.state.${group}`), count: rows.length }),
              `print-receipts-check-${group}`,
              (on) => onCheckGroup(group, on),
            );
            if (group !== "invalid") return <Box key={group}>{tick}</Box>;

            const reprints = items.filter((item) => item.chosen.order?.reprintLabel);
            return (
              <Fragment key={group}>
                <Box>
                  {over(
                    reprints,
                    t("printReceipts.nav.group", { name: t("printReceipts.state.reprint"), count: reprints.length }),
                    "print-receipts-check-reprint",
                    onCheckReprint,
                  )}
                </Box>
                <Box>{tick}</Box>
              </Fragment>
            );
          })}
          {over(items, t("printReceipts.nav.selectAll"), "print-receipts-check-all", onCheckAll, true)}
          <Separator my="1.5" data-testid="print-receipts-nav-rule" />
          {anyPrinted && (
            <Text fontSize="xs" color="fg.muted" data-testid="print-receipts-printed-kept">
              {t("printReceipts.printed.kept", { hours: PRINTED_HOURS })}
            </Text>
          )}
        </Stack>

        <Stack
          as="nav"
          aria-label={t("printReceipts.nav.title")}
          gap="1"
          layerStyle="scrollList"
          me="calc(var(--card-padding) * -1)"
          pe="var(--card-padding)"
          py="0.5"
          {...(fill ? { flex: "1", minH: "0" } : { maxH: "24rem" })}
        >
          {items.map((item, index) => {
            const id = item.chosen.id.toString();
            const order = item.chosen.order;
            const lit = id === active;

            return (
              <Flex
                key={id}
                minW="0"
                align="center"
                gap="2.5"
                px="2.5"
                py="2"
                borderRadius="l2"
                bg={lit ? "bg.muted" : undefined}
                outlineWidth={lit ? "2px" : "0"}
                outlineStyle="solid"
                outlineColor="brand.solid"
                outlineOffset="-2px"
                aria-current={lit ? "true" : undefined}
                data-active={lit ? "true" : undefined}
                data-group={item.group}
                data-testid={`print-receipts-nav-${id}`}
              >
                <Checkbox.Root
                    size="sm"
                    checked={item.checked}
                    onCheckedChange={(e) => onCheck(item.chosen.id, e.checked === true)}
                    data-testid={`print-receipts-check-${id}`}
                  >
                    <Checkbox.HiddenInput aria-label={t("printReceipts.nav.checkOne", { id })} />
                    <Checkbox.Control />
                  </Checkbox.Root>

                {/* The rest of the row is the jump — a button of its own, beside the tick, never around it. */}
                <Button
                  variant="plain"
                  h="auto"
                  p="0"
                  flex="1"
                  minW="0"
                  justifyContent="flex-start"
                  textAlign="start"
                  fontWeight="normal"
                  title={`#${id}`}
                  onClick={() => onJump(item.chosen.id)}
                  data-testid={`print-receipts-nav-jump-${id}`}
                >
                  <Stack gap="1.5" minW="0" flex="1">
                    {/* Its number before its resi — the resi highlighted yellow when the label prints AGAIN, its label
                        changed after the last print (owner: *"kasih highlight kuning di awbnya"*). */}
                    <Flex align="baseline" gap="1.5" minW="0">
                      <IndexBadge n={index + 1} active={lit} testId={`print-receipts-nav-number-${id}`} />
                      <Text
                        fontFamily="mono"
                        fontSize="sm"
                        fontWeight="bold"
                        lineHeight="1.25rem"
                        truncate
                        {...(order?.reprintLabel ? { bg: "warning.muted", color: "warning.fg", px: "1", borderRadius: "l1" } : {})}
                        data-reprint={order?.reprintLabel ? "true" : undefined}
                        data-testid={`print-receipts-nav-awb-${id}`}
                      >
                        {order?.receiptCode || t("printReceipts.nav.noAwb")}
                      </Text>
                    </Flex>
                    <Flex align="center" gap="1.5" minW="0">
                      {order && item.step !== undefined && <StatusBadge status={item.step} testId={`print-receipts-step-${id}`} />}
                      {/* The label as an icon here — its words are on the preview (owner: *"label dan tanpa label kasih saja
                          keterangannya di preview, di awb jadikan icon saja"*). */}
                      <LabelIcon validity={item.validity} label={item.label} testId={`print-receipts-label-${id}`} />
                      {/* Cetak ulang resi as its icon — no badge under the row (owner: *"yang cetak ulang resi tidak perlu
                          badge di bawah, kasih icon saja"*); its name and why on hover. */}
                      <ReprintLabelIcon
                        on={Boolean(order?.reprintLabel)}
                        orderId={item.chosen.id}
                        testId={`print-receipts-reprint-${id}`}
                      />
                      {item.group === "printed" && item.printedAt !== undefined && (
                        <PrintedCheck at={item.printedAt} testId={`print-receipts-printed-${id}`} />
                      )}
                    </Flex>
                  </Stack>
                </Button>
              </Flex>
            );
          })}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
