import type { ReactNode } from "react";
import { useRef } from "react";
import { Button, HStack, Icon, IconButton, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";

import { DialogSheet } from "../../components/chrome/DialogSheet";
import { useIsMobile } from "../../layouts/shell";

// THE FORM BEHIND AN ACCEPT PAGE'S Tambah / Ubah — the courier's charge and a line's problem note, both info with one button
// that opens this. A dialog on a desktop, a drawer from the bottom on a phone (a-phones-dialog-is-a-drawer): one body, the
// foot laid out for each — on a phone Batal and Simpan share its width, Hapus its icon beside them.
//
// A stray tap outside does not throw the typing away — Batal or × do. Test ids: `<testId>-dialog`, `-remove`, `-cancel`,
// `-save`.
export function InfoFormDialog({
  open,
  onClose,
  title,
  saveLabel,
  saveDisabled = false,
  onSave,
  removeLabel,
  onRemove,
  focus,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  saveLabel: string;
  saveDisabled?: boolean;
  onSave: () => void;
  removeLabel: string;
  /** Takes off what is there — absent when there is nothing yet. */
  onRemove?: () => void;
  /** The field a desktop starts on. A phone starts on Batal: its keyboard would cover the sheet. */
  focus: "input" | "textarea";
  testId: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const mobile = useIsMobile();
  const body = useRef<HTMLDivElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const first = () => (mobile ? dismiss.current : (body.current?.querySelector<HTMLElement>(focus) ?? null));

  const cancel = (
    <Button
      ref={dismiss}
      variant="outline"
      flex={mobile ? "1" : undefined}
      data-testid={`${testId}-cancel`}
      onClick={onClose}
    >
      {t("common.cancel")}
    </Button>
  );
  const save = (
    <Button
      colorPalette="brand"
      flex={mobile ? "1" : undefined}
      disabled={saveDisabled}
      data-testid={`${testId}-save`}
      onClick={onSave}
    >
      {saveLabel}
    </Button>
  );

  return (
    <DialogSheet
      sheet={mobile}
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={title}
      size="md"
      closeOnInteractOutside={false}
      initialFocusEl={first}
      contentTestId={`${testId}-dialog`}
      body={
        <Stack ref={body} gap="field">
          {children}
        </Stack>
      }
      footer={
        mobile ? (
          <HStack gap="2" w="full">
            {onRemove && (
              <IconButton
                variant="outline"
                colorPalette="error"
                aria-label={removeLabel}
                title={removeLabel}
                data-testid={`${testId}-remove`}
                onClick={onRemove}
              >
                <Icon as={Trash2} boxSize="4" />
              </IconButton>
            )}
            {cancel}
            {save}
          </HStack>
        ) : (
          <>
            {onRemove && (
              <Button variant="ghost" colorPalette="error" me="auto" data-testid={`${testId}-remove`} onClick={onRemove}>
                <Icon as={Trash2} boxSize="4" />
                {removeLabel}
              </Button>
            )}
            {cancel}
            {save}
          </>
        )
      }
    />
  );
}
