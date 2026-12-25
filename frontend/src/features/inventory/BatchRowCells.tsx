import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import { CopyText } from "../../components/chrome/CopyText";
import { SearchMark } from "../../components/chrome/SearchMark";
import { FoundProduct } from "../../components/products/FoundProduct";
import type { StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { PRESSABLE } from "../../lib/motion";
import { isRecordNumber } from "../../lib/searchHit";
import { ExpiryLine, ExpiryMark } from "./BatchExpiry";
import { BatchSource } from "./BatchSource";

// ONE BATCH ON A LIST — the warehouse's (pages/batches) and a selling team's (pages/selling-batches) draw the same cells and
// the same phone card, so the two lists cannot disagree. Every test id is `<list>-<part>-<batch id>`.

interface BatchPart {
  batch: StockBatch;
  /** The list's test-id prefix. */
  list: string;
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
}

const partId = (list: string, part: string, batch: StockBatch) => `${list}-${part}-${batch.id}`;

/** A batch's money, or that its cost is not known. */
export function useBatchMoney() {
  const { t } = useTranslation();

  return (batch: StockBatch, value: number) => (batch.costKnown ? formatRupiah(value) : t("batches.costUnknown"));
}

/** Its own number — marked only when the search is that number, whole. */
export function BatchNumber({ batch, list, term }: BatchPart) {
  return (
    <Text fontWeight="bold" flexShrink={0} data-testid={partId(list, "number", batch)}>
      <SearchMark text={`#${batch.id}`} term={isRecordNumber(batch.id, term) ? `#${batch.id}` : undefined} />
    </Text>
  );
}

/** WHOSE IT IS, OR WHERE — a team or a warehouse as the other stock lists name one: its name over its code. */
export function BatchPlaceCell({ name, code, testId }: { name: string | undefined; code?: string; testId: string }) {
  if (!name) return <Text color="fg.muted">—</Text>;

  return (
    <Stack gap="1" align="start" minW="0" data-testid={testId}>
      <Span lineClamp={1}>{name}</Span>
      {code && (
        <Badge colorPalette="gray" variant="subtle" data-testid={`${testId}-code`}>
          {code}
        </Badge>
      )}
    </Stack>
  );
}

/** THE PRODUCT — its name over its SKU, which copies without opening the batch (sku-is-copyable). */
export function BatchProductCell({ batch, list, term }: BatchPart) {
  return (
    <>
      <Text lineClamp={1} title={batch.name}>
        <SearchMark text={batch.name} term={term} />
      </Text>
      <Text as="span" fontSize="xs" color="fg.muted">
        <CopyText value={batch.productCode} fontSize="xs" highlight={term} testId={partId(list, "sku", batch)} />
      </Text>
    </>
  );
}

/** WHEN IT ARRIVED, over its expiry's badge — an icon and the day, the words in its tooltip; *Tanpa kedaluwarsa* for none. */
export function BatchArrivedCell({ batch, list }: BatchPart) {
  return (
    <Stack gap="1" align="start">
      <Text
        fontSize="xs"
        whiteSpace="nowrap"
        title={formatUnixDateTimeShortHover(batch.createdAtUnix)}
        data-testid={partId(list, "when", batch)}
      >
        {formatUnixDateTimeShort(batch.createdAtUnix)}
      </Text>
      <ExpiryMark unix={batch.expiresOnUnix} testId={partId(list, "expiry", batch)} />
    </Stack>
  );
}

/** WHETHER ANYTHING IS LEFT — Habis in red at 0, Tersedia in green (habis-is-red-and-tersedia-green). */
export function BatchStockBadge({ batch, list }: BatchPart) {
  const { t } = useTranslation();
  const empty = batch.ready === 0n;

  return (
    <Badge colorPalette={empty ? "error" : "success"} data-testid={partId(list, empty ? "depleted" : "available", batch)}>
      {t(empty ? "batches.depleted" : "batches.available")}
    </Badge>
  );
}

/** WHAT IS LEFT OF IT, its badge under it. */
export function BatchReadyCell({ batch, list }: BatchPart) {
  return (
    <Stack gap="1" align="end">
      <Text fontWeight="bold" data-testid={partId(list, "ready", batch)}>
        {batch.ready.toString()}
      </Text>
      <BatchStockBadge batch={batch} list={list} />
    </Stack>
  );
}

// ONE BATCH ON A PHONE — short (a-phone-batch-block-is-short), in the other stock lists' card:
//
//   #5031 [Tersedia]                         9 Jun 10:00  ⋯    which, and when it came in
//   👥 Toko Melati                  Siap 7 · Rp 463.169        whose, or where — and what is left
//   (🚚 Restok #503)                   (⧗ 20 hari lagi)        where it came from, and how long it keeps
//
// A selling team's card names the product too, on a line of its own; the warehouse's names it only while the search found
// it by that.
export function BatchPhoneBlock({
  batch,
  list,
  term,
  place,
  showProduct = false,
  menu,
  onOpen,
}: BatchPart & {
  /** Whose it is, or where it is, with its icon. */
  place: { icon: LucideIcon; name: string | undefined; testId: string };
  /** The product on a line of its own — a selling team's card. */
  showProduct?: boolean;
  /** The row's ⋯. */
  menu: ReactNode;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const money = useBatchMoney();

  return (
    <Stack
      gap="2.5"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      {...PRESSABLE}
      onClick={onOpen}
      data-testid={partId(list, "row", batch)}
    >
      <Flex align="center" gap="2" minW="0">
        <BatchNumber batch={batch} list={list} term={term} />
        <BatchStockBadge batch={batch} list={list} />
        <Text
          fontSize="xs"
          color="fg.muted"
          ms="auto"
          whiteSpace="nowrap"
          title={formatUnixDateTimeShortHover(batch.createdAtUnix)}
          data-testid={partId(list, "when", batch)}
        >
          {formatUnixDateTimeShort(batch.createdAtUnix)}
        </Text>
        {menu}
      </Flex>

      {showProduct ? (
        <Text fontSize="sm" fontWeight="medium" lineClamp={2} data-testid={partId(list, "what", batch)}>
          <SearchMark text={batch.name} term={term} />
        </Text>
      ) : (
        <FoundProduct items={[batch]} term={term} testId={partId(list, "found-product", batch)} />
      )}

      <Flex align="center" justify="space-between" gap="3">
        <Flex align="center" gap="1.5" minW="0" fontSize="xs" data-testid={place.testId}>
          <Icon as={place.icon} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate>{place.name ?? "—"}</Span>
        </Flex>
        <Text fontSize="sm" whiteSpace="nowrap" flexShrink={0}>
          {t("batches.colReady")}{" "}
          <Span fontWeight="bold" data-testid={partId(list, "ready", batch)}>
            {batch.ready.toString()}
          </Span>
          <Span color="fg.muted">{" · "}</Span>
          <Span fontWeight="bold" data-testid={partId(list, "ready-value", batch)}>
            {money(batch, batch.readyValue)}
          </Span>
        </Text>
      </Flex>

      <Flex align="center" justify="space-between" gap="2" wrap="wrap" fontSize="xs" color="fg.muted">
        <Text as="span" minW="0">
          <BatchSource batch={batch} term={term} testId={partId(list, "source", batch)} />
        </Text>
        <Flex flexShrink={0}>
          <ExpiryLine unix={batch.expiresOnUnix} testId={partId(list, "expiry", batch)} />
        </Flex>
      </Flex>
    </Stack>
  );
}
