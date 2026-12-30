import type { ReactNode } from "react";
import { Button, Card, Field, Flex, Icon, Separator, Stack, Switch, Text } from "@chakra-ui/react";
import { Printer, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";

import { MeasureInput } from "../../../features/labels/MeasureInput";
import type { ResiSettings } from "../settings";
import { PAPER_BOUNDS } from "../settings";
import { TheOneMove } from "./OrderMarks";

// EVERY SETTING OF A RESI PRINT (the-print-page-previews-each-label), in three groups read top to bottom:
//
//   Kertas              Lebar [100] mm   Tinggi [150] mm           a-resi-prints-on-100-by-150-by-default
//   Ditambahkan ke Resi ◉ Cetak SKU                                 the-sku-list-prints-under-the-label
//                       ◉ Peringatan unboxing  ◉ Balik warna        the-warning-box-prints-at-the-labels-foot
//   Setelah Dicetak     ◉ Konfirmasi setelah dicetak                not remembered — on whenever the page opens
//                         [Perlu konfirmasi] → [Pengambilan]         the one step it moves, asked before the print (the-confirm-is-asked-before-printing)
//   [🖨 Cetak 3 Resi]                                               the page's Print, at the foot
//
// The first two groups are remembered on this device (settings.ts); *Default* puts them back.
export function ResiSettingsCard({
  settings: s,
  onChange,
  onReset,
  statusChange,
  onStatusChange,
  mayWrite,
  print,
}: {
  settings: ResiSettings;
  onChange: (patch: Partial<ResiSettings>) => void;
  onReset: () => void;
  /** Confirm after printing — what the page will do, the team's right to it already applied. */
  statusChange: boolean;
  onStatusChange: (on: boolean) => void;
  /** A monitoring team prints and moves nothing (the-admin-team-monitors-read-only). */
  mayWrite: boolean;
  /** The page's Print — how many labels it sends, and whether it can. */
  print: { count: number; disabled: boolean; busy: boolean; onPrint: () => void };
}) {
  const { t } = useTranslation();
  const k = (key: string) => t(`printReceipts.settings.${key}`);

  return (
    <Card.Root flexShrink={0} data-testid="print-receipts-settings">
      <Card.Body gap="card">
        <Flex align="center" gap="2">
          <Text fontWeight="bold">{k("title")}</Text>
          <Button size="xs" variant="ghost" ms="auto" data-testid="print-receipts-reset" onClick={onReset}>
            <Icon as={RotateCcw} boxSize="3.5" />
            {k("reset")}
          </Button>
        </Flex>

        {/* KERTAS — the paper in mm; the preview and the print follow it. */}
        <Group title={k("paper")}>
          <Flex gap="field" wrap="wrap">
            <Field.Root w="auto">
              <Field.Label>{k("width")}</Field.Label>
              <MeasureInput
                value={s.paperWidth}
                onChange={(paperWidth) => onChange({ paperWidth })}
                min={PAPER_BOUNDS.min}
                max={PAPER_BOUNDS.max}
                step={1}
                unit="mm"
                label={k("width")}
                testId="print-receipts-paper-width"
              />
            </Field.Root>
            <Field.Root w="auto">
              <Field.Label>{k("height")}</Field.Label>
              <MeasureInput
                value={s.paperHeight}
                onChange={(paperHeight) => onChange({ paperHeight })}
                min={PAPER_BOUNDS.min}
                max={PAPER_BOUNDS.max}
                step={1}
                unit="mm"
                label={k("height")}
                testId="print-receipts-paper-height"
              />
            </Field.Root>
          </Flex>
        </Group>

        <Separator my="1.5" />

        {/* DITAMBAHKAN KE RESI — what the page prints on the seller's label. */}
        <Group title={k("added")}>
          <Toggle
            label={k("sku")}
            hint={s.sku ? k("skuOn") : k("skuOff")}
            checked={s.sku}
            onChange={(sku) => onChange({ sku })}
            testId="print-receipts-sku"
          />
          <Toggle
            label={k("unboxing")}
            hint={s.warning ? k("unboxingOn") : k("unboxingOff")}
            checked={s.warning}
            onChange={(warning) => onChange({ warning })}
            testId="print-receipts-unboxing"
          />
          {s.warning && (
            <Toggle
              label={k("invert")}
              hint={s.invert ? k("invertOn") : k("invertOff")}
              checked={s.invert}
              onChange={(invert) => onChange({ invert })}
              testId="print-receipts-invert"
              indent
            />
          )}
        </Group>

        <Separator my="1.5" />

        {/* SETELAH DICETAK — the owner's flow: the print and the move to Pengambilan together — asked in Konfirmasi Pesanan BEFORE the
            print (the-confirm-is-asked-before-printing), and only that one step: Perlu konfirmasi → Pengambilan. On whenever
            the page opens; a monitor's is off and locked. */}
        <Group title={k("after")}>
          <Toggle
            label={k("statusChange")}
            hint={!mayWrite ? k("monitorHint") : statusChange ? k("statusChangeOn") : k("statusChangeOff")}
            checked={statusChange}
            disabled={!mayWrite}
            onChange={onStatusChange}
            testId="print-receipts-status-change"
          />
          {statusChange && <TheOneMove testId="print-receipts-the-one-move" />}
        </Group>

        {/* CETAK, AT THE FOOT OF THE SETTINGS (owner: *"cetak di setting paling bawah"*), a line over it (*"tombol cetak ada
            line di atasnya"*) — after everything it prints by; how many labels it sends, on the button. */}
        <Separator my="1.5" data-testid="print-receipts-print-rule" />
        {/* What this device keeps, said right over Print (owner: *"Kertas dan yang ditambahkan ke resi diingat di perangkat
            ini. -> taruh di atas button cetak"*). */}
        <Text fontSize="xs" color="fg.muted" data-testid="print-receipts-remembered">
          {k("remembered")}
        </Text>
        <Button
          colorPalette="brand"
          w="full"
          loading={print.busy}
          disabled={print.disabled}
          title={t("printReceipts.printShortcut")}
          onClick={print.onPrint}
          data-testid="print-receipts-print"
        >
          <Icon as={Printer} boxSize="4" />
          {print.count > 0 ? t("printReceipts.printCount", { count: print.count }) : t("printReceipts.print")}
        </Button>
      </Card.Body>
    </Card.Root>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="field">
      <Text fontSize="sm" fontWeight="bold">
        {title}
      </Text>
      {children}
    </Stack>
  );
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
  testId,
  indent,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  testId: string;
  /** A switch that belongs to the one above it — set in under it. */
  indent?: boolean;
}) {
  return (
    <Stack gap="1" ps={indent ? "6" : undefined}>
      <Switch.Root checked={checked} disabled={disabled} onCheckedChange={(e) => onChange(e.checked)} data-testid={testId}>
        <Switch.HiddenInput />
        <Switch.Control />
        <Switch.Label fontWeight="bold">{label}</Switch.Label>
      </Switch.Root>
      <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-hint`}>
        {hint}
      </Text>
    </Stack>
  );
}
