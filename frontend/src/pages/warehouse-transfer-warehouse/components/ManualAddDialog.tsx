import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, CloseButton, Dialog, Drawer, Field, HStack, Icon, Portal, Stack, Text, Textarea } from "@chakra-ui/react";
import { Plus } from "lucide-react";

import { NotImplemented } from "../../../features/pending/NotImplemented";
import { BULK_PICK_MAX } from "../../../features/picking/bulkPick";
import { useLookupTransfers } from "../../../features/warehouseTransfer/queries";
import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useIsMobile } from "../../../layouts/shell";
import { WAREHOUSE_TRANSFER_LIST_PENDING } from "../pending";

/** How many an act takes, in a circle after its name — its test id, like ButtonCount's, is the button's own + `-count`. */
export function CountCircle({
  count,
  onSolid = true,
  small = false,
  testId,
}: {
  count: number;
  onSolid?: boolean;
  small?: boolean;
  testId?: string;
}) {
  return (
    <Badge
      size={small ? "xs" : "sm"}
      rounded="full"
      minW={small ? "5" : "6"}
      h={small ? "5" : "6"}
      justifyContent="center"
      fontWeight="bold"
      bg={onSolid ? "white" : "bg.inverted"}
      color={onSolid ? "brand.700" : "fg.inverted"}
      data-testid={testId}
    >
      {count}
    </Badge>
  );
}

/** The typed lines — trimmed, each once, the blank ones dropped. */
const linesOf = (text: string) => [...new Set(text.split(/\r?\n/).map((line) => line.trim()))].filter(Boolean);

// INPUT MANUAL — many labels typed or pasted at once into Pindai Paket, one a line: a tracking number, or a transfer's #number.
// The found ones go to the list; a line that is none of this warehouse's, could not be asked, or has no room left STAYS in
// the field, said why, to be put right or deleted. With none left, the dialog closes. On a phone it is a sheet from the bottom,
// and the field waits for a tap: a keyboard opened with the sheet would cover its buttons.
export function ManualAddDialog({
  warehouseId,
  room,
  has,
  onAdd,
  onClose,
}: {
  warehouseId: bigint;
  /** How many more the list takes. */
  room: number;
  /** Whether the list already holds it. */
  has: (transfer: WarehouseTransfer) => boolean;
  onAdd: (found: WarehouseTransfer[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const field = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lookup = useLookupTransfers();
  const [text, setText] = useState("");
  // What the last try left behind, and why.
  const [left, setLeft] = useState<{ added: number; none: number; full: boolean; error: string } | null>(null);
  const lines = linesOf(text);

  async function submit() {
    if (lines.length === 0 || lookup.isPending) return;
    const answers = await lookup.mutateAsync({ warehouseId, codes: lines });
    const fresh: WarehouseTransfer[] = [];
    const kept: string[] = [];
    let full = false;
    for (const { code, transfers } of answers) {
      const more = transfers.filter((row) => !has(row) && !fresh.some((other) => other.id === row.id));
      const fits = fresh.length + more.length <= room;
      if (transfers.length > 0 && fits) fresh.push(...more);
      else kept.push(code);
      if (!fits) full = true;
    }
    onAdd(fresh);

    if (kept.length === 0) {
      onClose();
      return;
    }
    setText(kept.join("\n"));
    setLeft({
      added: fresh.length,
      none: answers.filter((answer) => answer.transfers.length === 0 && answer.error === "").length,
      full,
      error: answers.find((answer) => answer.error !== "")?.error ?? "",
    });
    if (!phone) field.current?.focus();
  }

  const body = (
    <Stack gap="field">
      {left && left.added > 0 && (
        <Text fontSize="sm" color="success.fg" fontWeight="bold" data-testid="transfer-manual-added">
          {t("warehouseTransfer.scanTab.manualAdded", { count: left.added })}
        </Text>
      )}
      <Field.Root invalid={left !== null}>
        <Field.Label>{t("warehouseTransfer.scanTab.manualLabel")}</Field.Label>
        <Textarea
          ref={field}
          value={text}
          rows={12}
          minH="16rem"
          fontFamily="mono"
          placeholder={"JNE7788990011\nJNT5544332211\n#602"}
          data-testid="transfer-manual-text"
          onChange={(e) => {
            setText(e.target.value);
            setLeft(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !e.shiftKey) return;
            e.preventDefault();
            void submit();
          }}
        />
        {left && (
          <Field.ErrorText as="div" data-testid="transfer-manual-left">
            <Stack gap="0.5">
              {left.none > 0 && <Text>{t("warehouseTransfer.scanTab.manualNone", { count: left.none })}</Text>}
              {left.full && <Text>{t("warehouseTransfer.scanTab.full", { max: BULK_PICK_MAX })}</Text>}
              {left.error !== "" && <Text>{`${t("warehouseTransfer.scanTab.failed")} ${left.error}`}</Text>}
            </Stack>
          </Field.ErrorText>
        )}
        {/* Shift + Enter is a keyboard's. */}
        <Field.HelperText>{t(phone ? "warehouseTransfer.scanTab.manualHintShort" : "warehouseTransfer.scanTab.manualHint")}</Field.HelperText>
      </Field.Root>
    </Stack>
  );
  const pending = <NotImplemented list={WAREHOUSE_TRANSFER_LIST_PENDING} id="scanEach" />;
  const addButton = (
    <Button
      colorPalette="brand"
      flex={phone ? "1" : undefined}
      loading={lookup.isPending}
      disabled={lines.length === 0}
      data-testid="transfer-manual-add"
      onClick={() => void submit()}
    >
      <Icon as={Plus} boxSize="4" />
      {t("warehouseTransfer.scanTab.manualAdd")} {lines.length > 0 && <CountCircle count={lines.length} testId="transfer-manual-add-count" />}
    </Button>
  );

  if (phone) {
    return (
      <Drawer.Root open onOpenChange={(e) => !e.open && onClose()} placement="bottom" initialFocusEl={() => closeRef.current}>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="transfer-manual">
              <Drawer.Header alignItems="center" gap="3">
                <Drawer.Title flex="initial">{t("warehouseTransfer.scanTab.manual")}</Drawer.Title>
                {pending}
              </Drawer.Header>
              <Drawer.Body>{body}</Drawer.Body>
              <Drawer.Footer>
                <HStack gap="2" w="full">
                  <Drawer.ActionTrigger asChild>
                    <Button variant="outline" flex="1">
                      {t("common.cancel")}
                    </Button>
                  </Drawer.ActionTrigger>
                  {addButton}
                </HStack>
              </Drawer.Footer>
              <Drawer.CloseTrigger asChild>
                <CloseButton ref={closeRef} size="sm" />
              </Drawer.CloseTrigger>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(e) => !e.open && onClose()}
      placement="center"
      size="md"
      scrollBehavior="inside"
      initialFocusEl={() => field.current}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="transfer-manual">
            <Dialog.Header>
              <Dialog.Title>{t("warehouseTransfer.scanTab.manual")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body>{body}</Dialog.Body>

            <Dialog.Footer>
              {pending}
              <Dialog.ActionTrigger asChild>
                <Button variant="outline">{t("common.cancel")}</Button>
              </Dialog.ActionTrigger>
              {addButton}
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
