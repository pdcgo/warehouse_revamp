import type { ReactNode } from "react";
import { Box, Button, Checkbox, Flex, Icon, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ListChecks, PackageCheck } from "lucide-react";

import { ButtonCount } from "../../components/chrome/ButtonCount";
import { Section } from "../../components/chrome/DetailSection";
import { PickStateBadge, pickStateOf } from "./pickParts";

/** One transaction on the list — an order, or a transfer — as the page has counted it. */
export interface PickSourceEntry {
  id: bigint;
  /** Picked here; one that is not is listed with its status and has no box. */
  pickable: boolean;
  title: string;
  /** Under the title, small — an order's resi, where a transfer goes. */
  sub: ReactNode;
  /** Where it is, shown on one that is not picked here. */
  status: ReactNode;
  /** Marked from this very pick: its status alone, no *left out* line. */
  marked?: boolean;
  /** Units counted for it, each product up to its need. */
  have: number;
  /** Units it wants. */
  need: number;
  /** Every product of it counted to its need. */
  done: boolean;
}

/** What the list says, in the words of what is picked. */
export interface PickSourceWords {
  title: string;
  line: string;
  checkAll: string;
  check: (id: string) => string;
  open: (id: string) => string;
  /** Under the status of one that is not picked here. */
  leftOut: string;
  /** The button's act, short — how many are ticked is drawn after it, in a circle (ButtonCount). */
  set: string;
  /** Under the button — what marking them means, when that has to be said. */
  setNote?: ReactNode;
}

/** One way to mark the ticked ones — a button under the list. */
export interface PickFinish {
  /** The act, short — how many it takes is drawn after it. */
  label: string;
  /** How many of the ticked ones it takes — 0 turns it off. */
  count: number;
  icon: LucideIcon;
  testId: string;
  loading: boolean;
  onSet: () => void;
}

// THE ORDERS, OR THE TRANSFERS — the transactions the pick is for, beside the products (checked-orders-are-marked-picked):
//
//   ┌ Pesanan                                                          ┐
//   │ ☑  SP-2409-8841   Resi AJ0876206209                    [Diambil] │
//   │ ☐  SP-2409-8852   Resi SPX0893556827                  [Sebagian] │
//   │ [                     Sudah Diambil ①                          ] │   at the list's foot, the act the pick was opened for
//   │ (                    Selesai Dikemas ①                         ) │   …and the orders' other one, outlined
//
// An order's box can be ticked only once it is fulfilled — every product of it counted to its need, by scan or by hand —
// and a button under the list marks the ticked ones in one OrderStatusChange: Pengemasan, or Selesai dikemas in one go
// (picked-stands-between-confirmed-and-packed) — each button on the ones it takes: one already Pengemasan is only packed. An
// order not to pick is listed, says so, and has no box. The number opens the order's page. It says its state alone — Menunggu ·
// Sebagian · Diambil, the one badge everywhere — the figures are the products'. A transfer's pick lists its transfers the
// same way.
export function PickSourceList({
  entries,
  words,
  checked,
  writer,
  setting,
  onToggle,
  onToggleAll,
  onSetPicked,
  finishes,
  onOpen,
}: {
  entries: PickSourceEntry[];
  words: PickSourceWords;
  checked: ReadonlySet<string>;
  writer: boolean;
  setting: boolean;
  onToggle: (id: bigint) => void;
  onToggleAll: () => void;
  onSetPicked: () => void;
  /** The ways to mark the ticked ones, the first solid — instead of the one `words.set` names. */
  finishes?: PickFinish[];
  onOpen: (id: bigint) => void;
}) {
  const ready = entries.filter((entry) => entry.done && entry.pickable);
  const tickedCount = ready.filter((entry) => checked.has(entry.id.toString())).length;
  const allTicked = ready.length > 0 && tickedCount === ready.length;
  const buttons: PickFinish[] = finishes ?? [
    { label: words.set, count: tickedCount, icon: PackageCheck, testId: "pick-order-set-packed", loading: setting, onSet: onSetPicked },
  ];

  return (
    <Section
      icon={ListChecks}
      title={words.title}
      description={writer ? words.line : undefined}
      testId="pick-orders-panel"
    >
      <Stack gap="card">
        <Stack gap="0" separator={<StackSeparator />} data-testid="pick-orders">
          {writer && ready.length > 0 && (
            <Flex align="center" gap="3" py="2">
              <Checkbox.Root
                size="sm"
                checked={allTicked}
                onCheckedChange={onToggleAll}
                aria-label={words.checkAll}
                data-testid="pick-order-check-all"
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label fontSize="sm" color="fg.muted">
                  {words.checkAll}
                </Checkbox.Label>
              </Checkbox.Root>
            </Flex>
          )}

          {entries.map(({ id: sourceId, pickable, marked, title, sub, status, have, need, done }) => {
            const id = sourceId.toString();

            return (
              <Flex key={id} align="center" gap="3" py="2.5" data-testid={`pick-order-row-${id}`} data-fulfilled={done ? "true" : undefined}>
                {writer && pickable && (
                  <Checkbox.Root
                    size="sm"
                    checked={checked.has(id)}
                    disabled={!done}
                    onCheckedChange={() => onToggle(sourceId)}
                    aria-label={words.check(id)}
                    data-testid={`pick-order-check-${id}`}
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control />
                  </Checkbox.Root>
                )}

                <Stack gap="0" flex="1" minW="0">
                  <Button
                    variant="plain"
                    size="xs"
                    h="auto"
                    p="0"
                    maxW="full"
                    justifyContent="flex-start"
                    fontWeight="bold"
                    aria-label={words.open(id)}
                    onClick={() => onOpen(sourceId)}
                    data-testid={`pick-order-open-${id}`}
                  >
                    <Span truncate>{title}</Span>
                  </Button>
                  <Text fontSize="xs" color="fg.muted" truncate data-testid={`pick-order-awb-${id}`}>
                    {sub}
                  </Text>
                </Stack>

                <Box flexShrink={0} data-testid={`pick-order-fulfilled-${id}`}>
                  {!pickable ? (
                    <Stack gap="0.5" align="flex-end">
                      {status}
                      {!marked && (
                        <Text fontSize="xs" color="warning.fg" data-testid={`pick-order-left-out-${id}`}>
                          {words.leftOut}
                        </Text>
                      )}
                    </Stack>
                  ) : (
                    <PickStateBadge state={pickStateOf(have, need)} testId={`pick-order-state-${id}`} />
                  )}
                </Box>
              </Flex>
            );
          })}
        </Stack>

        {/* MARK THE TICKED ONES — under the list, the whole width. */}
        {writer && (
          <Stack gap="1.5">
            {buttons.map((button, i) => (
              <Button
                key={button.testId}
                w="full"
                variant={i === 0 ? "solid" : "outline"}
                colorPalette="brand"
                disabled={button.count === 0 || (setting && !button.loading)}
                loading={button.loading}
                onClick={button.onSet}
                data-testid={button.testId}
              >
                <Icon as={button.icon} boxSize="4" />
                {button.label}
                <ButtonCount count={button.count} testId={i === 0 ? "pick-order-set-count" : `${button.testId}-count`} />
              </Button>
            ))}
            {words.setNote && (
              <Text fontSize="xs" color="fg.muted" data-testid="pick-order-set-note">
                {words.setNote}
              </Text>
            )}
          </Stack>
        )}
      </Stack>
    </Section>
  );
}
