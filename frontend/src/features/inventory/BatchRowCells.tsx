import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import { CopyText } from "../../components/chrome/CopyText";
import { RowMenuSheet, type RowMenuItem } from "../../components/chrome/RowMenu";
import { SearchMark } from "../../components/chrome/SearchMark";
import { FoundProduct } from "../../components/products/FoundProduct";
import type { StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { PRESSABLE } from "../../lib/motion";
import { isRecordNumber } from "../../lib/searchHit";
import { useHold } from "../../lib/useHold";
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

/** WHAT IS LEFT OF WHAT ARRIVED — *24 / 40* — its badge under it. */
export function BatchReadyCell({ batch, list }: BatchPart) {
  return (
    <Stack gap="1" align="end">
      <Text whiteSpace="nowrap">
        <Span fontWeight="bold" data-testid={partId(list, "ready", batch)}>
          {batch.ready.toString()}
        </Span>
        <Span color="fg.muted" data-testid={partId(list, "arrived", batch)}>
          {` / ${batch.arrived}`}
        </Span>
      </Text>
      <BatchStockBadge batch={batch} list={list} />
    </Stack>
  );
}

/** WHAT THOSE UNITS ARE WORTH NOW, over what the arrival was worth when it was accepted — nothing under an unknown cost. */
export function BatchReadyValueCell({ batch, list }: BatchPart) {
  const money = useBatchMoney();

  return (
    <Stack gap="1" align="end" whiteSpace="nowrap">
      <Text fontWeight="bold" data-testid={partId(list, "ready-value", batch)}>
        {money(batch, batch.readyValue)}
      </Text>
      {batch.costKnown && (
        <Text fontSize="xs" color="fg.muted" data-testid={partId(list, "arrived-value", batch)}>
          / {formatRupiah(batch.lineCost)}
        </Text>
      )}
    </Stack>
  );
}

// ONE BATCH ON A PHONE — short (a-phone-batch-block-is-short), in the other stock lists' card:
//
//   #5031                                       9 Jun 10:00    which, and when it came in
//   👥 Toko Melati                               Rp 463.169    whose, or where — and what its ready units are worth
//   (🚚 Restok #503) (⧗ 20 hari lagi)              [Siap 7]    where it came from, how long it keeps — how many are ready,
//                                                              green, or [Habis] in red
//
// A selling team's card names the product too, on a line of its own; the warehouse's names it only while the search found
// it by that.
//
// A TAP OPENS THE BATCH; A HOLD OPENS ITS ACTS as a bottom sheet — the card draws no ⋯, and the list says so over the cards
// (HoldHint). A batch the reader has no act on has no hold.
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
  /** Its acts, as the desktop row's menu has them, under its title. No item: the hold does nothing. */
  menu: { title: string; items: RowMenuItem[] };
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const money = useBatchMoney();
  const [acts, setActs] = useState(false);
  const holds = menu.items.length > 0;
  const hold = useHold(holds ? () => setActs(true) : undefined);

  return (
    <>
      <Stack
        gap="2.5"
        p="4"
        minW="0"
        borderWidth="1px"
        borderRadius="md"
        {...PRESSABLE}
        {...hold}
        onClick={onOpen}
        data-testid={partId(list, "row", batch)}
      >
        <Flex align="center" gap="2" minW="0">
          <BatchNumber batch={batch} list={list} term={term} />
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
          <Text fontSize="sm" fontWeight="bold" whiteSpace="nowrap" flexShrink={0} data-testid={partId(list, "ready-value", batch)}>
            {money(batch, batch.readyValue)}
          </Text>
        </Flex>

        <Flex align="start" justify="space-between" gap="2" fontSize="xs" color="fg.muted">
          <Flex align="center" gap="2" wrap="wrap" minW="0">
            <Text as="span" minW="0">
              <BatchSource batch={batch} term={term} testId={partId(list, "source", batch)} />
            </Text>
            <ExpiryLine unix={batch.expiresOnUnix} testId={partId(list, "expiry", batch)} />
          </Flex>
          {/* Under the money, what is left of it — the count itself, so no Tersedia beside it. */}
          <Badge
            colorPalette={batch.ready === 0n ? "error" : "success"}
            flexShrink={0}
            data-testid={partId(list, batch.ready === 0n ? "depleted" : "ready", batch)}
          >
            {batch.ready === 0n ? t("batches.depleted") : t("batches.readyBadge", { count: Number(batch.ready) })}
          </Badge>
        </Flex>
      </Stack>

      {/* Beside the card, never in it: a click in the sheet must not open the batch. */}
      {holds && (
        <RowMenuSheet title={menu.title} items={menu.items} open={acts} onOpenChange={setActs} menuTestId={partId(list, "row-menu", batch)} />
      )}
    </>
  );
}
