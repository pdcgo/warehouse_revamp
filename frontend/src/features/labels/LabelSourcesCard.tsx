import type React from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card, Flex, Icon, IconButton, Spinner, Stack, Text } from "@chakra-ui/react";
import { X } from "lucide-react";

import { rpcError } from "../../api/clients";
import { LABELS_MAX_SOURCES, type LabelKind, type LabelSet, type LabelSource, type LabelWords, type SourceId } from "./labelSet";

// WHAT IS ON THIS PRINT (labels-print-several-restocks) — one row each: its number and status, its resi, and how many of
// its labels print; ✕ takes it off, and the box under them puts another on. The last one stays: a print of nothing is not a
// page.
//
// A ROW TAKES YOU TO ITS LABELS (labels-a-restock-jumps-to-its-labels) — a click scrolls Yang Dicetak to its group, which
// blinks where it lands (a-nav-jump-blinks-where-it-lands).
//
//   ┌ Restok · 2 ─────────────────────────────┐
//   │ #503 [Diterima]  SCP5544332211   27 label ✕ │
//   │ #502 [Tiba]      JNT9988776655   17 label ✕ │
//   │ [ Tambah restok — no., resi, kode produk ⌄ ]    │
//   └─────────────────────────────────────────┘
export function LabelSourcesCard({
  kind,
  words,
  sets,
  sourceOf,
  printedOf,
  picker,
  onRemove,
  onJump,
}: {
  kind: LabelKind;
  words: LabelWords["list"];
  sets: LabelSet[];
  sourceOf: (id: SourceId) => LabelSource;
  /** How many of its labels the run holds — its counts summed. */
  printedOf: (id: SourceId) => number;
  /** The box that puts another on — off when the print is full. */
  picker: (full: boolean) => ReactNode;
  onRemove: (id: SourceId) => void;
  /** Take the page to its labels in Yang Dicetak. */
  onJump: (id: SourceId) => void;
}) {
  const { t } = useTranslation();
  const only = sets.length === 1;
  const full = sets.length >= LABELS_MAX_SOURCES;

  return (
    // Over the Pratinjau where there is room; first of all on a phone (the-label-settings-scroll-inside-their-card).
    <Card.Root className="no-print" data-testid={`labels-${kind}s`}>
      <Card.Body>
        <Stack gap="card">
          <Flex align="center" gap="2">
            <Text fontWeight="bold">{words.title}</Text>
            <Text fontSize="xs" color="fg.muted">
              {sets.length}
            </Text>
          </Flex>

          {/* A day's deliveries can be many: past a handful the rows scroll in place, the bar on the card's edge, so the
              Pratinjau under the card is not pushed off the screen. */}
          <Stack
            gap="1"
            layerStyle="scrollList"
            maxH="15rem"
            me="calc(var(--card-padding) * -1)"
            pe="var(--card-padding)"
            data-testid={`labels-${kind}s-rows`}
          >
            {sets.map((set) => {
              const id = set.id;
              const { number, status, receipt } = sourceOf(id);
              // One with labels takes you to them; one without has none.
              const jumps = set.state === "ready";
              const jump = () => onJump(set.id);

              return (
                // Its part of the row takes you to its labels; ✕ stands beside it, never inside it.
                <Flex key={id} align="center" gap="1" minH="8" data-testid={`labels-${kind}-${id}`}>
                  <Flex
                    flex="1"
                    minW="0"
                    align="center"
                    gap="2"
                    minH="8"
                    ms="-2"
                    px="2"
                    borderRadius="md"
                    data-testid={`labels-${kind}-${id}-jump`}
                    {...(jumps
                      ? {
                          role: "button",
                          tabIndex: 0,
                          cursor: "pointer",
                          title: words.jump(id),
                          "aria-label": words.jump(id),
                          // It lights up under the pointer, as a row that opens something does (a-table-row-lights-up).
                          _hover: { bg: "bg.muted" },
                          onClick: jump,
                          onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              jump();
                            }
                          },
                        }
                      : {})}
                  >
                    {number ?? (
                      <Text fontWeight="bold" flexShrink={0}>
                        #{id}
                      </Text>
                    )}
                    {status}
                    <Text fontSize="xs" color="fg.muted" flex="1" minW="0" truncate title={receipt || undefined}>
                      {receipt}
                    </Text>
                    <Text
                      fontSize="xs"
                      flexShrink={0}
                      color={set.state === "ready" ? "fg" : set.state === "loading" ? "fg.muted" : "warning.fg"}
                      data-testid={`labels-${kind}-${id}-count`}
                    >
                      {set.state === "loading" ? (
                        <Spinner size="xs" />
                      ) : set.state === "ready" ? (
                        t("restock.labels.restocks.labelCount", { count: printedOf(set.id) })
                      ) : set.state === "notPrintable" ? (
                        t("restock.labels.restocks.notPrintable")
                      ) : set.error ? (
                        rpcError(set.error)
                      ) : (
                        t("restock.labels.notFound")
                      )}
                    </Text>
                  </Flex>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    disabled={only}
                    aria-label={words.remove(id)}
                    title={words.remove(id)}
                    onClick={() => onRemove(set.id)}
                    data-testid={`labels-${kind}-${id}-remove`}
                  >
                    <Icon as={X} boxSize="4" />
                  </IconButton>
                </Flex>
              );
            })}
          </Stack>

          {/* AT MOST 50 A PRINT (at-most-fifty-restocks-a-print) — at the limit the box is off, and says why. */}
          <Stack gap="1">
            {picker(full)}
            {full && (
              <Text fontSize="xs" color="fg.muted" data-testid={`labels-${kind}s-full`}>
                {words.full}
              </Text>
            )}
          </Stack>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
