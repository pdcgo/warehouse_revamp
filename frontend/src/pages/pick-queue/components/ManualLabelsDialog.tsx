import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Drawer, Field, HStack, Icon, Portal, Textarea } from "@chakra-ui/react";
import { Keyboard, Plus } from "lucide-react";

import { useIsMobile } from "../../../layouts/shell";

/** The typed lines — trimmed, each once, the blank ones dropped. */
const linesOf = (text: string) => [...new Set(text.split(/\r?\n/).map((line) => line.trim()))].filter(Boolean);

/** The button that opens it — under a scan dialog's listening icon, or over its list; `line`, a phone's: a dashed line after the list's last row. */
export function ManualLabelsButton({ testId, line = false, onClick }: { testId: string; line?: boolean; onClick: () => void }) {
  const { t } = useTranslation();

  return (
    <Button size="sm" variant="outline" {...(line ? { w: "full", borderStyle: "dashed", borderColor: "border.emphasized" } : undefined)} data-testid={testId} onClick={onClick}>
      <Icon as={Keyboard} boxSize="4" />
      {t("warehouseOrders.scan.manualTitle")}
    </Button>
  );
}

// INPUT MANUAL — the labels a scanner cannot read, typed or pasted MANY AT ONCE, one a line: a tracking number or an order
// id. Opened by a button in Scan to Pack and Scan to Hand Over, never there from the start. Every line goes to the scan
// dialog's list, which says what each one is, so this one closes at once. Shift + Enter is its button. A sheet from the
// bottom on a phone, its field waiting for a tap.
export function ManualLabelsDialog({
  testId,
  onSubmit,
  onClose,
}: {
  testId: string;
  onSubmit: (codes: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const field = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState("");
  const lines = linesOf(text);

  function submit() {
    if (lines.length === 0) return;
    onSubmit(lines);
    onClose();
  }

  const body = (
    <Field.Root>
      <Field.Label>{t("warehouseOrders.scan.manualLabel")}</Field.Label>
      <Textarea
        ref={field}
        value={text}
        rows={12}
        minH="16rem"
        fontFamily="mono"
        placeholder={"JNE7788990011\nJNT5544332211\n103"}
        data-testid={`${testId}-text`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !e.shiftKey) return;
          e.preventDefault();
          submit();
        }}
      />
      <Field.HelperText>{t(phone ? "warehouseOrders.scan.manualHintShort" : "warehouseOrders.scan.manualHint")}</Field.HelperText>
    </Field.Root>
  );
  const addButton = (
    <Button
      colorPalette="brand"
      flex={phone ? "1" : undefined}
      disabled={lines.length === 0}
      data-testid={`${testId}-add`}
      onClick={submit}
    >
      <Icon as={Plus} boxSize="4" />
      {t("warehouseOrders.scan.manualAdd")}
      {lines.length > 0 && ` (${lines.length})`}
    </Button>
  );

  if (phone) {
    return (
      <Drawer.Root open onOpenChange={(e) => !e.open && onClose()} placement="bottom" initialFocusEl={() => closeRef.current}>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid={testId}>
              <Drawer.Header>
                <Drawer.Title>{t("warehouseOrders.scan.manualTitle")}</Drawer.Title>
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
          <Dialog.Content data-testid={testId}>
            <Dialog.Header>
              <Dialog.Title>{t("warehouseOrders.scan.manualTitle")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body>{body}</Dialog.Body>
            <Dialog.Footer>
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
