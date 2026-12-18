import type { ElementType, KeyboardEvent, MouseEvent } from "react";
import { Button, Icon, Portal, Tooltip, chakra } from "@chakra-ui/react";

export const description =
  "A list row's ONE crucial action — the team's next step for that row's status (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click), drawn at the row's right end. A small outline button with its leading icon and a SHORT label (one or two words: *Konfirmasi*, *Serah Kurir*) — `prominent` fills it in the main tone, for a list whose one step is the thing to do there; its tooltip carries the full name (*Pindah ke Dikemas*), which is also the same action's item in the row's ⋯ menu. A label that already is the full name draws no tooltip repeating it. A click on it never reaches the row, so it never opens the record. Disabled, it keeps its place and its tooltip, and does nothing.";

/** The tooltip's delay — the row is read first, the full name only when the pointer rests on the button. */
const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 80;

const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

/** Enter / Space press the button; the row under it never hears them (a row may open its record on Enter). */
const stopActivationKeys = (e: KeyboardEvent) => {
  if (e.key === "Enter" || e.key === " ") e.stopPropagation();
};

export function RowStepButton({
  icon,
  label,
  fullLabel,
  testId,
  onClick,
  disabled,
  loading,
  prominent = false,
}: {
  /** A lucide icon, drawn before the label. */
  icon: ElementType;
  /** The SHORT label on the button, Title Case, one or two words — *Konfirmasi*. */
  label: string;
  /** The action's full name — the tooltip, and the same action's item in the row's menu (*Pindah ke Dikemas*). */
  fullLabel: string;
  /** The button's test id; its tooltip is `<testId>-tip`. */
  testId: string;
  onClick: () => void;
  disabled?: boolean;
  /** The act is running: the button spins and takes no second press. */
  loading?: boolean;
  /** Filled in the main tone rather than outlined — for a list whose next step must be found at a glance. */
  prominent?: boolean;
}) {
  return (
    <Tooltip.Root openDelay={OPEN_DELAY_MS} closeDelay={CLOSE_DELAY_MS} disabled={fullLabel === label}>
      {/* The trigger is the wrapper, not the button: a disabled button hears no pointer, its wrapper still does — and
          every click inside it (a disabled button's too) stops here, before the row. */}
      <Tooltip.Trigger asChild>
        <chakra.span display="inline-flex" flexShrink={0} onClick={stop} onKeyDown={stopActivationKeys}>
          <Button
            size="xs"
            variant={prominent ? "solid" : "outline"}
            colorPalette={prominent ? "brand" : undefined}
            whiteSpace="nowrap"
            disabled={disabled}
            loading={loading}
            data-testid={testId}
            onClick={disabled ? undefined : () => onClick()}
          >
            <Icon as={icon} boxSize="4" />
            {label}
          </Button>
        </chakra.span>
      </Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content data-testid={`${testId}-tip`}>{fullLabel}</Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}
