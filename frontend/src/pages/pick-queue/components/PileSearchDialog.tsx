import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, CloseButton, Dialog, Field, Flex, Icon, Portal, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import { CircleCheck, ListRestart, Search, SearchX } from "lucide-react";

import { awbIsValid } from "../../../features/orders/awb";
import { SummaryCard } from "../../../features/orders/SummaryCard";
import { ScanHint } from "../../../features/picking/ScanHint";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { useIsMobile } from "../../../layouts/shell";
import { beep } from "../../../lib/beep";

// CARI DI TUMPUKAN — a list of resi to find in a pile of parcels (owner, 2026-12-04, find-in-the-pile-is-a-list-of-resi:
// *"awalnya teks area yang tinggi, diisi resi yang dipisah by breakline … shift enter atau cari, lalu munculkan list resinya
// saja, tanpa request api apapun … di atas ada summary total, ditemukan dan belum ditemukan, list sesimpel nama dan status
// ditemukannya"*). Two phases, nothing asked of the server:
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
// The SCAN is how a resi is found (owner, the same day: *"kasih keterangan pakai scan, pakai alert scan yang ada pulse, lalu
// ketika scan sesuai, maka status ditemukan, summarynya kasih warna yang sesuai"*, then *"input manualnya hilangkan
// saja"*): NO FIELD — the scanner is heard from the window (`useScannerEvents`), and the pick page's pulsing alert
// (`ScanHint` line) says so under the summary; a scan on the list turns its row Ditemukan; the summary's figures carry
// their status's tone — Ditemukan success, Belum ditemukan warning — and a row's badge the same.
//
// ⚠ ONLY A LINE WITH SOMETHING IN IT COUNTS — an empty line is neither valid nor not. A resi is valid by the print page's
// rule (features/orders/awb). ⚠ My readings: a resi written twice is one resi (said under the counts); a not-valid line is
// counted, then left out of the list. A resi is FOUND by scanning it — the gun, heard without a field — matched here, case
// aside; a scan of something not on the list is the wrong sound. The list and its marks stay
// while the page is open (closing the dialog keeps them, *Ubah Daftar* goes back to the text, keeping what is still on it);
// a reload starts again.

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

export function PileSearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Kept here, outside the dialog's content, so closing it keeps the list and its marks while the page is open.
  const [text, setText] = useState("");
  const [items, setItems] = useState<PileItem[] | null>(null);
  const [found, setFound] = useState<Set<string>>(new Set());
  const [answer, setAnswer] = useState<Answer>(null);

  const read = readPile(text);
  const listing = items !== null;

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

    beep("fulfilled");
    setAnswer({ kind: found.has(key) ? "again" : "found", code: hit.code });
    setFound((prev) => new Set(prev).add(key));
  }

  useScannerEvents(scan, open && listing);

  const total = items?.length ?? 0;
  const foundCount = items?.filter((item) => found.has(item.key)).length ?? 0;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => !e.open && onClose()}
      placement="center"
      size={isMobile ? "full" : "lg"}
      initialFocusEl={() => textRef.current}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="pile-search" data-phase={listing ? "list" : "text"}>
            <Dialog.Header>
              <Dialog.Title>{t("warehouseOrders.pile.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body>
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
                <Stack gap="field">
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
                  <Box layerStyle="scrollList" maxH={isMobile ? undefined : "40dvh"} me="-6" pe="6">
                    <Stack gap="1" data-testid="pile-search-list">
                      {items.map((item) => {
                        const isFound = found.has(item.key);
                        return (
                          <Flex
                            key={item.key}
                            align="center"
                            gap="3"
                            px="3"
                            py="2"
                            borderRadius="l2"
                            bg={isFound ? "success.subtle" : "bg.subtle"}
                            data-testid={`pile-search-item-${item.code}`}
                            data-found={isFound ? "true" : "false"}
                          >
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
            </Dialog.Body>

            <Dialog.Footer>
              {!listing ? (
                <>
                  <Button variant="outline" data-testid="pile-search-cancel" onClick={onClose}>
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
                  <Button variant="outline" data-testid="pile-search-close" onClick={onClose}>
                    {t("common.close")}
                  </Button>
                </>
              )}
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
