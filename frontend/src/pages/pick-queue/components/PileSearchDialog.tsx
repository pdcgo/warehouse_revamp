import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, CloseButton, Field, Flex, Icon, Portal, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import { CircleCheck, ListRestart, Search, SearchX } from "lucide-react";

import { awbIsValid } from "../../../features/orders/awb";
import { useSheetFrame } from "../../../components/chrome/sheetFrame";
import { SummaryCard } from "../../../features/orders/SummaryCard";
import { ScanHint } from "../../../features/picking/ScanHint";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { beep } from "../../../lib/beep";
import { PileCourier, usePileCouriers } from "./PileCourier";
import { SCAN_LISTING } from "./scanRows";

// CARI DI TUMPUKAN — a list of resi to find in a pile of parcels (find-in-the-pile-is-a-list-of-resi). Two phases, the server
// asked for nothing but each resi's courier, for its logo (PileCourier):
//
//   the list to find                                the pile
//   ┌──────────────────────────────────────┐        [Total 3] [Ditemukan 1] [Belum ditemukan 2]   ← gray · green · amber
//   │ JP0962959299                          │        ((▣)) Scan resi paket di tumpukan — …          ← the pulsing alert
//   │ SPX-1|2                               │        ✓ Ditemukan: JP0962959299
//   │ resi salah!                           │        JP0962959299        [Ditemukan]
//   └──────────────────────────────────────┘        SPX-1|2             [Belum ditemukan]
//   Resi valid 2 · Tidak valid 1                     …
//                          [Batal] [🔍 Cari]                    [Ubah Daftar] [Tutup]
//
// The SCAN is how a resi is found, with NO FIELD — the scanner is heard from the window (`useScannerEvents`), and the pick page's pulsing alert
// (`ScanHint` line) says so under the summary; a scan on the list turns its row Ditemukan; the summary's figures carry
// their status's tone — Ditemukan success, Belum ditemukan warning — and a row's badge the same.
//
// ⚠ ONLY A LINE WITH SOMETHING IN IT COUNTS — an empty line is neither valid nor not. A resi is valid by the print page's
// rule (features/orders/awb). ⚠ My readings: a resi written twice is one resi (said under the counts); a not-valid line is
// counted, then left out of the list. A resi is FOUND by scanning it — the gun, heard without a field — matched here, case
// aside; a scan of something not on the list is the wrong sound. *Ubah Daftar* goes back to
// the text, keeping the marks of what is still on it; closing the dialog clears the text, the list and its marks.

/** One resi to find — as it was written, and its key for matching a scan. */
interface PileItem {
  code: string;
  key: string;
}

/** The text read — the resi to find (once each, in the order written), and how many lines were not one. */
export function readPile(text: string): { items: PileItem[]; invalid: number; repeated: number } {
  const items: PileItem[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let repeated = 0;

  for (const raw of text.split(/\r?\n/)) {
    const code = raw.trim();
    if (code === "") continue;
    if (!awbIsValid(code)) {
      invalid += 1;
      continue;
    }
    const key = code.toUpperCase();
    if (seen.has(key)) {
      repeated += 1;
      continue;
    }
    seen.add(key);
    items.push({ code, key });
  }

  return { items, invalid, repeated };
}

type Answer = { kind: "found" | "again" | "notListed"; code: string } | null;

export function PileSearchDialog({
  open,
  warehouseId,
  onClose,
}: {
  open: boolean;
  warehouseId: bigint | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [text, setText] = useState("");
  const [items, setItems] = useState<PileItem[] | null>(null);
  const [found, setFound] = useState<Set<string>>(new Set());
  const [answer, setAnswer] = useState<Answer>(null);

  const read = readPile(text);
  const listing = items !== null;
  const { Frame, sheet, content, footer } = useSheetFrame({ full: listing });
  const couriers = usePileCouriers(warehouseId, items?.map((item) => item.code) ?? [], open);

  // Closed, the next opening starts from an empty text.
  function close() {
    setText("");
    setItems(null);
    setFound(new Set());
    setAnswer(null);
    onClose();
  }

  function search() {
    if (read.items.length === 0) return;
    setItems(read.items);
    // What is still on the list keeps its mark; what left it, leaves.
    const keys = new Set(read.items.map((item) => item.key));
    setFound((prev) => new Set([...prev].filter((key) => keys.has(key))));
    setAnswer(null);
  }

  function scan(code: string) {
    if (!items) return;
    const key = code.trim().toUpperCase();
    if (key === "") return;
    const hit = items.find((item) => item.key === key);

    if (!hit) {
      beep("wrong");
      setAnswer({ kind: "notListed", code: code.trim() });
      return;
    }

    beep(found.has(key) ? "fulfilled" : "correct");
    setAnswer({ kind: found.has(key) ? "again" : "found", code: hit.code });
    setFound((prev) => new Set(prev).add(key));
  }

  useScannerEvents(scan, open && listing);

  const total = items?.length ?? 0;
  const foundCount = items?.filter((item) => found.has(item.key)).length ?? 0;

  return (
    <Frame.Root
      open={open}
      onOpenChange={(e) => !e.open && close()}
      // Only its own buttons close it — a stray click or Esc would lose what was scanned.
      closeOnInteractOutside={false}
      closeOnEscape={false}
      placement={sheet ? "bottom" : "center"}
      size={sheet ? undefined : "lg"}
      scrollBehavior={sheet ? undefined : "inside"}
      // On a phone the text waits for a tap: its keyboard would cover the drawer as it opens.
      initialFocusEl={() => (sheet ? closeRef.current : textRef.current)}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Frame.Backdrop />
        <Frame.Positioner>
          <Frame.Content
            // It grows with its list, up to the scan dialogs' height.
            {...(sheet ? content : { maxH: SCAN_LISTING.maxH })}
            data-testid="pile-search"
            data-phase={listing ? "list" : "text"}
          >
            <Frame.Header>
              <Frame.Title>{t("warehouseOrders.pile.title")}</Frame.Title>
            </Frame.Header>
            <Frame.CloseTrigger asChild>
              <CloseButton ref={closeRef} size="sm" />
            </Frame.CloseTrigger>

            <Frame.Body display="flex" flexDirection="column">
              {!listing ? (
                <Field.Root>
                  <Field.Label>{t("warehouseOrders.pile.textLabel")}</Field.Label>
                  {/* No `autoFocus`: the dialog's `initialFocusEl` gives it the focus, after it has recorded where it was
                      opened from — an autoFocus took it first, and the focus fell to the page on close (#246). */}
                  <Textarea
                    ref={textRef}
                    value={text}
                    rows={12}
                    minH="16rem"
                    fontFamily="mono"
                    placeholder={t("warehouseOrders.pile.placeholder")}
                    data-testid="pile-search-text"
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || !e.shiftKey) return;
                      e.preventDefault();
                      search();
                    }}
                  />
                  <Field.HelperText>{t("warehouseOrders.pile.help")}</Field.HelperText>
                  {/* Only a line with something in it is counted. */}
                  <Flex gap="2" wrap="wrap" align="center" mt="1" data-testid="pile-search-counts">
                    <Badge colorPalette="success" variant="subtle" data-testid="pile-search-valid" data-count={read.items.length}>
                      {t("warehouseOrders.pile.valid", { count: read.items.length })}
                    </Badge>
                    <Badge colorPalette={read.invalid > 0 ? "error" : "gray"} variant="subtle" data-testid="pile-search-invalid" data-count={read.invalid}>
                      {t("warehouseOrders.pile.invalid", { count: read.invalid })}
                    </Badge>
                    {read.repeated > 0 && (
                      <Text fontSize="xs" color="fg.muted" data-testid="pile-search-repeated">
                        {t("warehouseOrders.pile.repeated", { count: read.repeated })}
                      </Text>
                    )}
                  </Flex>
                </Field.Root>
              ) : (
                <Stack gap="field" minH="0">
                  <SimpleGrid columns={3} gap="3" data-testid="pile-search-summary">
                    <SummaryCard label={t("warehouseOrders.pile.total")} value={total} testId="pile-search-total" />
                    <SummaryCard label={t("warehouseOrders.pile.found")} value={foundCount} tone="success" testId="pile-search-found" />
                    <SummaryCard
                      label={t("warehouseOrders.pile.notFound")}
                      value={total - foundCount}
                      tone="warning"
                      testId="pile-search-not-found"
                    />
                  </SimpleGrid>

                  {/* The scanner is listening, heard with no field at all — the pick page's pulsing alert says so. */}
                  <ScanHint size="line" text={t("warehouseOrders.pile.scanHint")} testId="pile-search-scan-hint" />

                  {answer && (
                    <Flex
                      align="center"
                      gap="2"
                      fontSize="sm"
                      color={answer.kind === "notListed" ? "error.fg" : "success.fg"}
                      data-testid="pile-search-answer"
                      data-state={answer.kind}
                    >
                      <Icon as={answer.kind === "notListed" ? SearchX : CircleCheck} boxSize="4" flexShrink={0} />
                      <Text>{t(`warehouseOrders.pile.answer.${answer.kind}`, { code: answer.code })}</Text>
                    </Flex>
                  )}

                  {/* THE LIST — the resi and whether it is found, nothing else. Only the rows scroll, the bar on the
                      dialog's edge. */}
                  <Box layerStyle="scrollList" flex="0 1 auto" minH="8rem" me="-6" pe="6">
                    <Stack gap="0" divideY="1px" divideColor="border" data-testid="pile-search-list">
                      {items.map((item) => {
                        const isFound = found.has(item.key);
                        return (
                          <Flex
                            key={item.key}
                            align="center"
                            gap="3"
                            px="3"
                            py="2.5"
                            bg={isFound ? "success.subtle" : "bg.subtle"}
                            data-testid={`pile-search-item-${item.code}`}
                            data-found={isFound ? "true" : "false"}
                          >
                            <PileCourier channelId={couriers.get(item.code)} found={isFound} />
                            <Text fontFamily="mono" fontSize="sm" flex="1" minW="0" lineClamp={1}>
                              {item.code}
                            </Text>
                            <Badge colorPalette={isFound ? "success" : "warning"} variant="subtle" data-testid={`pile-search-status-${item.code}`}>
                              {isFound ? t("warehouseOrders.pile.found") : t("warehouseOrders.pile.notFound")}
                            </Badge>
                          </Flex>
                        );
                      })}
                    </Stack>
                  </Box>
                </Stack>
              )}
            </Frame.Body>

            <Frame.Footer {...footer}>
              {!listing ? (
                <>
                  <Button variant="outline" data-testid="pile-search-cancel" onClick={close}>
                    {t("common.cancel")}
                  </Button>
                  <Button colorPalette="brand" disabled={read.items.length === 0} data-testid="pile-search-search" onClick={search}>
                    <Icon as={Search} boxSize="4" />
                    {t("warehouseOrders.pile.search")}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="outline" data-testid="pile-search-edit" onClick={() => setItems(null)}>
                    <Icon as={ListRestart} boxSize="4" />
                    {t("warehouseOrders.pile.edit")}
                  </Button>
                  <Button variant="outline" data-testid="pile-search-close" onClick={close}>
                    {t("common.close")}
                  </Button>
                </>
              )}
            </Frame.Footer>
          </Frame.Content>
        </Frame.Positioner>
      </Portal>
    </Frame.Root>
  );
}
