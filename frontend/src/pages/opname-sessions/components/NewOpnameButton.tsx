import { useTranslation } from "react-i18next";
import { Box, Button, Icon, IconButton, Popover, Portal } from "@chakra-ui/react";
import { Plus } from "lucide-react";

import { IconHint } from "../../../components/feedback/IconHint";

/**
 * OPNAME BARU — its icon alone on a phone. A warehouse runs one count at a time (one-active-count-per-warehouse), so while
 * one is active the button is off, and it says which one it waits for: in a tooltip, on a phone in a bubble a tap opens.
 */
export function NewOpnameButton({
  phone,
  waitsFor,
  onNew,
}: {
  phone: boolean;
  /** The active count's id — while there is one. */
  waitsFor?: bigint;
  onNew: () => void;
}) {
  const { t } = useTranslation();
  const label = t("opnameSession.create.open");
  const off = waitsFor !== undefined;

  const button = phone ? (
    <IconButton
      size="sm"
      colorPalette="brand"
      aria-label={label}
      disabled={off}
      pointerEvents={off ? "none" : undefined}
      onClick={onNew}
      data-testid="opname-new-session"
    >
      <Icon as={Plus} boxSize="4" />
    </IconButton>
  ) : (
    <Button
      colorPalette="brand"
      disabled={off}
      pointerEvents={off ? "none" : undefined}
      onClick={onNew}
      data-testid="opname-new-session"
    >
      <Icon as={Plus} boxSize="4" />
      {label}
    </Button>
  );

  if (!off) return <Box flexShrink={0}>{button}</Box>;

  const why = t("opnameSession.create.waits", { id: waitsFor.toString() });
  // A button that is off hears no pointer, so the box around it does.
  const box = { display: "inline-flex", flexShrink: 0, tabIndex: 0, "aria-label": why, "data-testid": "opname-new-session-off" } as const;

  if (!phone) {
    return (
      <IconHint hint={why} testId="opname-new-session-why">
        <Box as="span" cursor="not-allowed" {...box}>
          {button}
        </Box>
      </IconHint>
    );
  }

  return (
    <Popover.Root positioning={{ placement: "bottom-end" }}>
      <Popover.Trigger asChild>
        <Box as="span" role="button" {...box}>
          {button}
        </Box>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content w="auto" maxW="16rem" data-testid="opname-new-session-why">
            <Popover.Body p="3" fontSize="sm">
              {why}
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
