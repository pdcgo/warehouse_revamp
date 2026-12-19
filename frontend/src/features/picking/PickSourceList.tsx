import type { ReactNode } from "react";
import { Box, Button, Checkbox, Flex, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { ListChecks, PackageCheck } from "lucide-react";

import { ButtonCount } from "../../components/chrome/ButtonCount";
import { Section } from "../../components/chrome/DetailSection";
import { PickQty } from "./pickParts";

/** One transaction on the list — an order, or a transfer — as the page has counted it. */
export interface PickSourceEntry {
  id: bigint;
  /** Picked here; one that is not is listed with its status and has no box. */
  pickable: boolean;
  title: string;
  /** Under the title, small — an order's AWB, where a transfer goes. */
  sub: ReactNode;
  /** Where it is, shown on one that is not picked here. */
  status: ReactNode;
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

// THE ORDERS, OR THE TRANSFERS — the transactions the pick is for, beside the products (checked-orders-are-marked-picked):
//
//   ┌ Pesanan                                                          ┐
//   │ ☑  #101   AWB AJ0876206209                               4 / 4  │
//   │                                                       [Diambil] │
//   │ ☐  #103   AWB SPX0893556827                              1 / 2  │
//   │                                                      [Sebagian] │
//   │ [             Tandai 1 Pesanan Sudah Diambil                   ] │   at the list's foot
//
// An order's box can be ticked only once it is fulfilled — every product of it counted to its need, by scan or by hand —
// and the button under the list marks the ticked ones Sudah diambil in one OrderStatusChange. An order not Dikonfirmasi is
// listed, says so, and has no box. The number opens the order's page. The count stands over its state, as a product
// card's does, so the page says Menunggu · Sebagian · Diambil one way everywhere. A transfer's pick lists its transfers the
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
  onOpen: (id: bigint) => void;
}) {
  const ready = entries.filter((entry) => entry.done && entry.pickable);
  const tickedCount = ready.filter((entry) => checked.has(entry.id.toString())).length;
  const allTicked = ready.length > 0 && tickedCount === ready.length;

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

          {entries.map(({ id: sourceId, pickable, title, sub, status, have, need, done }) => {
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
                    justifyContent="flex-start"
                    fontWeight="bold"
                    aria-label={words.open(id)}
                    onClick={() => onOpen(sourceId)}
                    data-testid={`pick-order-open-${id}`}
                  >
                    {title}
                  </Button>
                  <Text fontSize="xs" color="fg.muted" truncate data-testid={`pick-order-awb-${id}`}>
                    {sub}
                  </Text>
                </Stack>

                <Box flexShrink={0} data-testid={`pick-order-fulfilled-${id}`}>
                  {!pickable ? (
                    <Stack gap="0.5" align="flex-end">
                      {status}
                      <Text fontSize="xs" color="warning.fg" data-testid={`pick-order-left-out-${id}`}>
                        {words.leftOut}
                      </Text>
                    </Stack>
                  ) : (
                    <PickQty have={have} need={need} countTestId={`pick-order-count-${id}`} stateTestId={`pick-order-state-${id}`} />
                  )}
                </Box>
              </Flex>
            );
          })}
        </Stack>

        {/* MARK THE TICKED ONES — under the list, the whole width. */}
        {writer && (
          <Stack gap="1.5">
            <Button
              w="full"
              colorPalette="brand"
              disabled={tickedCount === 0}
              loading={setting}
              onClick={onSetPicked}
              data-testid="pick-order-set-packed"
            >
              <Icon as={PackageCheck} boxSize="4" />
              {words.set}
              <ButtonCount count={tickedCount} testId="pick-order-set-count" />
            </Button>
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
