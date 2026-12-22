import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, CloseButton, Dialog, Drawer, Flex, HStack, Icon, Portal, Separator, Stack, Table, Text } from "@chakra-ui/react";
import { CircleCheck } from "lucide-react";

import type { RestockRequest, RestockRequestItem } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockProblemType, RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { lineTotal, unitPrice } from "../../../features/restock/lines";
import {
  brokenQuantity,
  goodQuantity,
  missingQuantity,
  problemNotes,
  problemValue,
} from "../../../features/restock/summary";
import { LineSupplier, useLineSuppliers } from "../../../features/restock/LineSupplier";
import { PhotoView } from "../../../features/restock/PhotoView";
import { BoxStats } from "../../../features/restock/BoxStats";
import { LineNoteIcon } from "../../../features/restock/LineNoteIcon";
import { useProductsByIds } from "../../../features/products/queries";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { formatRupiahNumber } from "../../../lib/money";
import { useIsMobile } from "../../../layouts/shell";
import { type LineCorrectionView, lineCorrection } from "../../../features/receivedCount/corrections";
import { missingMark } from "../../../features/receivedCount/marks";
import { useRestockActors } from "../../../features/restock/queries";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { CountPill, ProblemNoteCard } from "../../../features/inventory/LineOutcome";
import { IconHint } from "../../../components/feedback/IconHint";

export interface ProductsPanelProps {
  request: RestockRequest;
  /** The READING team — whose catalogue the covers are looked up in. */
  teamId: bigint | undefined;
  /** The broken units' photos the warehouse kept at Terima — each line's link, by product id (RestockDoorPhotos). */
  brokenPhotos: ReadonlyMap<string, string>;
}

// PRODUCTS — WHAT WAS ORDERED, WHERE IT WAS BOUGHT, AND WHAT THE BOX HELD.
//
// Per line: the product and the selling team's note on it (three-notes-one-writer-each), the supplier and store it
// was bought from — a deleted one still named, badged (a-deleted-supplier-still-shows-with-a-badge) — then the count:
//
//   ordered  — the line's count
//   received — what was in the box, broken units included (any-warehouse-member-counts-what-arrived)
//   good     — received − broken: what became stock
//   broken   — typed at the door, with the warehouse's note
//   missing  — ordered − received, worked out, never typed (a-short-unit-at-the-door-is-missing)
//
// Broken and missing each carry what the units were WORTH — filled by the system from the line, never typed
// (the-problem-price-is-filled-by-the-system) — because that is the figure this team claims from the supplier.
//
// No PLACE column: which shelf inside the warehouse a line went to is not a fact a buyer acts on, and the warehouse's
// placements are not readable from this team (RackList is scoped to the warehouse).
//
// Before the warehouse counts, the count columns read "—" — NOT COUNTED YET — never the 0 the fields hold, which would
// say "nothing arrived" about a box nobody has opened.
//
// THE SCREEN RULES (the-restock-detail-follows-the-screen-rules): no cell is over two
// lines — the line's note is an icon beside the product, its words in the tooltip; a problem's note shares the line of
// what it was worth — and on a phone each line is a block (a-phone-reads-each-line-as-a-block).
//
// THE BROKEN UNITS' PHOTO (the-detail-pages-show-the-broken-photo) — in the Penyesuaian dialog under the broken row, and
// as a thumbnail in a phone's block: the one the warehouse kept at Terima. A line without one shows none.
export function ProductsPanel({ request, teamId, brokenPhotos }: ProductsPanelProps) {
  const { t } = useTranslation();

  const counted = request.status === RestockRequestStatus.ACCEPTED;
  const items = request.items;
  // A line Koreksi Jumlah Terima corrected (the-received-count-prototype-is-accepted): its own *Kurang (koreksi)* badge,
  // and in its detail what it is worth at the batch price — this team's money (a-stock-in-correction-keeps-the-batch-price).
  const correctionOf = (item: RestockRequestItem) => lineCorrection(item, request.countCorrections);

  const covers = useProductsByIds({
    teamId,
    productIds: useMemo(() => items.map((item) => item.productId), [items]),
  });
  const { suppliers, channels } = useLineSuppliers(teamId, items);

  const isMobile = useIsMobile();
  const coverOf = (item: RestockRequestItem) => covers.data?.get(item.productId.toString());
  // A line's broken photo — only where it has broken units and kept one.
  const photoOf = (item: RestockRequestItem) =>
    brokenQuantity(item) > 0n ? (brokenPhotos.get(item.productId.toString()) ?? "") : "";

  // The page's Produk SECTION draws the card and the title (the-restock-detail-is-the-product-pages-shape) — never a card
  // inside a card.
  return (
        <Stack gap="card" minW="0">
          {/* What the box is, in five cards — as the warehouse's page (the-restock-page-leads-with-the-box). */}
          <BoxStats request={request} small={isMobile} />

          {isMobile ? (
            <Stack gap="3" data-testid="restock-detail-items">
              {items.map((item) => (
                <LineBlock
                  key={item.id.toString()}
                  item={item}
                  counted={counted}
                  cover={coverOf(item)}
                  photo={photoOf(item)}
                  correction={correctionOf(item)}
                  supplier={
                    <LineSupplier
                      supplierId={item.supplierId}
                      supplierChannelId={item.supplierChannelId}
                      suppliers={suppliers}
                      channels={channels}
                      testId={`restock-detail-supplier-${item.productId}`}
                    />
                  }
                />
              ))}
            </Stack>
          ) : (
          /* The table scrolls, not the page — see the three layers in index.tsx (minW="0" on the panel, maxW on the
             card, this scroll area). It does not at a desktop width: its narrowest (≈779px) is the page's
             PRODUCTS_FLOOR_PX, and where the area cannot hold it beside the info column, the info goes below
             (the-delivery-card-stacks-when-the-page-is-narrow). A new column means measuring that again. */
          <Table.ScrollArea>
            <Table.Root size="sm" data-testid="restock-detail-items">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>
                    <HStack gap="1.5">
                      {t("restock.detail.product")}
                    </HStack>
                  </Table.ColumnHeader>
                  <Table.ColumnHeader>
                    <HStack gap="1.5">
                      {t("restock.detail.supplier")}
                    </HStack>
                  </Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("restock.detail.ordered")}</Table.ColumnHeader>
                  {/* ONE COLUMN FOR WHAT THE BOX HELD (owner: *"datang baik rusak dan kurang kepanjangan di tabel, lebih baik
                      jadi penyesuaian lalu bisa didetailkan lagi"*, the-count-is-one-adjustment-column) — its detail opens
                      in a dialog. */}
                  <Table.ColumnHeader data-testid="restock-detail-col-adjustment">{t("restock.detail.adjustment")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("restock.detail.unitPrice")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("restock.detail.lineTotal")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {items.map((item) => {
                  const cover = covers.data?.get(item.productId.toString());

                  return (
                    <Table.Row key={item.id.toString()} data-testid={`restock-detail-item-${item.productId}`}>
                      {/* The product, two lines — its note, when it has one, is the icon at its end. */}
                      <Table.Cell minW="64">
                        <ProductListItem
                          product={{
                            id: item.productId,
                            productCode: item.productCode,
                            name: item.name,
                            defaultImageUrl: cover?.defaultImageUrl,
                            defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
                          }}
                          action={item.note ? <LineNoteIcon note={item.note} productId={item.productId} /> : undefined}
                          // The SKU copies on a click (a-sku-copies-on-a-click).
                          productCodeCopyable
                        />
                      </Table.Cell>
                      <Table.Cell minW="48">
                        <LineSupplier
                          supplierId={item.supplierId}
                          supplierChannelId={item.supplierChannelId}
                          suppliers={suppliers}
                          channels={channels}
                          testId={`restock-detail-supplier-${item.productId}`}
                        />
                      </Table.Cell>
                      <Table.Cell textAlign="end">{item.count.toString()}</Table.Cell>
                      <Table.Cell>
                        <AdjustmentCell item={item} counted={counted} photo={photoOf(item)} correction={correctionOf(item)} />
                      </Table.Cell>
                      <Table.Cell textAlign="end">{formatRupiahNumber(unitPrice(item))}</Table.Cell>
                      <Table.Cell textAlign="end">{formatRupiahNumber(lineTotal(item))}</Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table.Root>
          </Table.ScrollArea>
          )}
        </Stack>
  );
}

// PENYESUAIAN — what the box held, ONE CELL (the-count-is-one-adjustment-column). It was four columns — Datang, Baik,
// Rusak, Kurang — and the table ran wide for figures that are mostly *as ordered*:
//
//   not counted yet    —                           the box is not open: never the 0 the fields hold
//   as ordered         ✓ Sesuai                    every unit came, none broken
//   short or broken    Baik 7 [Rusak 2] [Kurang 1]  the good units, and what went wrong as its tone's badge
//
// A counted cell is a button: it opens the line's detail in a dialog — ordered, came, good, and each problem with what it
// was worth (filled by the system) and the warehouse's note (AdjustmentDialog).
function AdjustmentCell({
  item,
  counted,
  photo,
  correction,
}: {
  item: RestockRequestItem;
  counted: boolean;
  /** The broken units' photo link — "" when none was kept. */
  photo: string;
  /** The line's received-count correction: its own *Kurang (koreksi)* badge, its money in the dialog. */
  correction?: LineCorrectionView;
}) {
  const { t } = useTranslation();
  const pid = item.productId;
  const isMobile = useIsMobile();

  if (!counted) {
    return (
      <Text color="fg.muted" title={t("restock.detail.notCounted")} data-testid={`restock-detail-adjustment-${pid}`}>
        —
      </Text>
    );
  }

  const broken = brokenQuantity(item);
  const missing = missingQuantity(item);
  const asOrdered = broken === 0n && missing === 0n && !correction;
  // The door's own Kurang — the correction's units are their own badge.
  const doorMissing = missing - (correction?.netOut ?? 0n);

  const trigger = (
    <Button
      variant="plain"
      size="xs"
      h="auto"
      px="0"
      fontWeight="normal"
      aria-label={t("restock.detail.adjustmentOpen", { name: item.name })}
      data-testid={`restock-detail-adjustment-${pid}`}
    >
      {asOrdered ? (
        <HStack gap="1" color="success.fg">
          <Icon as={CircleCheck} boxSize="4" />
          {t("restock.detail.asOrdered")}
        </HStack>
      ) : (
        <HStack gap="1.5" wrap="wrap">
          <Text as="span" textDecoration="underline" textDecorationStyle="dotted">
            {t("restock.detail.goodShort", { count: goodQuantity(item).toString() })}
          </Text>
          {broken > 0n && (
            <Badge colorPalette="error" size="sm">
              {t("restock.problem.broken")} {broken.toString()}
            </Badge>
          )}
          {doorMissing > 0n && (
            <Badge colorPalette="warning" size="sm">
              {t("restock.problem.missing")} {doorMissing.toString()}
            </Badge>
          )}
          {correction && (
            <Badge colorPalette="warning" variant="outline" size="sm" data-testid={`restock-detail-correction-badge-${pid}`}>
              {t("receivedCount.badge", { count: signed(correction.netOut) })}
            </Badge>
          )}
        </HStack>
      )}
    </Button>
  );

  // ON A PHONE, A DRAWER FROM THE BOTTOM (owner, 2026-12-21, a-phones-restock-acts-are-drawers).
  if (isMobile) {
    return (
      <Drawer.Root placement="bottom" lazyMount unmountOnExit>
        <Drawer.Trigger asChild>{trigger}</Drawer.Trigger>
        <AdjustmentDialog item={item} photo={photo} correction={correction} sheet />
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root size="sm" lazyMount unmountOnExit>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <AdjustmentDialog item={item} photo={photo} correction={correction} />
    </Dialog.Root>
  );
}

// THE LINE'S ADJUSTMENT, IN FULL — a small receipt: ordered, came, good, then each problem with what it was worth and why.
// The problems' worth is the LANDED price (the-problem-price-is-filled-by-the-system), not the line's unit price.
function AdjustmentDialog({
  item,
  photo,
  correction,
  sheet = false,
}: {
  item: RestockRequestItem;
  /** The broken units' photo link — "" when none was kept. */
  photo: string;
  correction?: LineCorrectionView;
  /** Inside a Drawer.Root — a phone's bottom sheet. */
  sheet?: boolean;
}) {
  const { t } = useTranslation();
  const pid = item.productId;

  const row = (label: string, value: string, testId: string, strong = false) => (
    <Flex justify="space-between" gap="3" fontWeight={strong ? "bold" : undefined}>
      <Text color={strong ? undefined : "fg.muted"}>{label}</Text>
      <Text whiteSpace="nowrap" data-testid={testId}>
        {value}
      </Text>
    </Flex>
  );

  const problem = (type: RestockProblemType, label: string, testId: string) => {
    // The door's own Kurang here; a correction's units are their own row below.
    const fixed = type === RestockProblemType.MISSING && correction ? correction : undefined;
    const count =
      (type === RestockProblemType.BROKEN ? brokenQuantity(item) : missingQuantity(item)) - (fixed?.netOut ?? 0n);
    if (count === 0n) {
      return row(label, "—", testId);
    }
    const note = problemNotes(item, type);

    return (
      <Stack gap="0.5" data-testid={testId}>
        <Flex justify="space-between" gap="3">
          <Text color="fg.muted">{label}</Text>
          <Text fontWeight="bold" color={type === RestockProblemType.BROKEN ? "error.fg" : "warning.fg"} data-testid={`${testId}-count`}>
            {count.toString()}
          </Text>
        </Flex>
        <Text fontSize="xs" color="fg.muted" textAlign="end" data-testid={`${testId}-value`}>
          {t("restock.detail.problemWorth", { amount: formatRupiahNumber(problemValue(item, type) - (fixed?.value ?? 0)) })}
        </Text>
        {note && (
          <Text fontSize="xs" color="fg.muted" textAlign="end" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-note`}>
            {note}
          </Text>
        )}
        {/* A THUMBNAIL, held right with the row's figures — it opens the photo whole (owner: *"gambar rusak di selling
            perkecil saja, nanti bisa preview lagi"*, a-door-photo-is-a-thumbnail-that-opens-whole). */}
        {type === RestockProblemType.BROKEN && photo && (
          <Flex justify="end">
            <PhotoView
              url={photo}
              title={t("restock.detail.brokenPhoto.title")}
              alt={t("restock.detail.brokenPhoto.alt", { name: item.name })}
              subject={item.name}
              testId={`restock-detail-broken-photo-${pid}`}
            />
          </Flex>
        )}
      </Stack>
    );
  };

  const subtitle = (
    <Text fontSize="sm" color="fg.muted" truncate>
      {item.name} · {item.productCode}
    </Text>
  );
  const body = (
    <Stack gap="2" fontSize="sm">
      {row(t("restock.detail.ordered"), item.count.toString(), `restock-detail-ordered-${pid}`)}
      {row(
        t("restock.detail.received"),
        correction
          ? `${item.receivedCount} (${t("receivedCount.was", { count: correction.was.toString() })})`
          : item.receivedCount.toString(),
        `restock-detail-received-${pid}`,
      )}
      {row(t("restock.detail.good"), goodQuantity(item).toString(), `restock-detail-good-${pid}`, true)}
      <Separator />
      {problem(RestockProblemType.BROKEN, t("restock.problem.broken"), `restock-detail-broken-${pid}`)}
      {problem(RestockProblemType.MISSING, t("restock.problem.missing"), `restock-detail-missing-${pid}`)}
      {correction && <CorrectionRows correction={correction} testId={`restock-detail-correction-${pid}`} />}
    </Stack>
  );
  // A page may open from the row — no click in here reaches it.
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  if (sheet) {
    return (
      <Portal>
        <Drawer.Backdrop onClick={stop} />
        <Drawer.Positioner onClick={stop}>
          <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid={`restock-detail-adjustment-${pid}-dialog`}>
            <Drawer.Header>
              <Stack gap="0.5" minW="0">
                <Drawer.Title>{t("restock.detail.adjustment")}</Drawer.Title>
                {subtitle}
              </Stack>
            </Drawer.Header>
            <Drawer.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Drawer.CloseTrigger>
            <Drawer.Body pb="6">{body}</Drawer.Body>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    );
  }

  return (
    <Portal>
      <Dialog.Backdrop onClick={stop} />
      <Dialog.Positioner onClick={stop}>
        <Dialog.Content data-testid={`restock-detail-adjustment-${pid}-dialog`}>
          <Dialog.Header>
            <Stack gap="0.5" minW="0">
              <Dialog.Title>{t("restock.detail.adjustment")}</Dialog.Title>
              {subtitle}
            </Stack>
          </Dialog.Header>
          <Dialog.CloseTrigger asChild>
            <CloseButton size="sm" />
          </Dialog.CloseTrigger>
          <Dialog.Body pb="6">{body}</Dialog.Body>
        </Dialog.Content>
      </Dialog.Positioner>
    </Portal>
  );
}


// ONE LINE ON A PHONE (a-phone-reads-each-line-as-a-block) — DRAWN AS THE WAREHOUSE'S (owner, 2026-12-21): the product at
// full width, where it was bought and the arithmetic (this team's purchase), then the counts as pills — *Dipesan (10)*
// *Datang (9)* *Baik (7)*, grey and green (a-phones-counts-are-pills) — the line's note in words, and what went wrong as
// the warehouse's note cards: the broken units' photo, the warehouse's note, *Rusak (2)* / *Kurang (1)* and what it cost
// (a-lines-problems-are-a-note-row-under-it). Nothing is clamped into a narrow column.
function LineBlock({
  item,
  counted,
  cover,
  supplier,
  photo,
  correction,
}: {
  item: RestockRequestItem;
  counted: boolean;
  cover?: { defaultImageUrl?: string; defaultImageThumbnailUrl?: string };
  supplier: React.ReactNode;
  /** The broken units' photo link — "" when none was kept. */
  photo: string;
  /** The line's received-count correction. */
  correction?: LineCorrectionView;
}) {
  const { t } = useTranslation();
  const pid = item.productId;

  const problem = (type: RestockProblemType) => {
    const broken = type === RestockProblemType.BROKEN;
    const count = broken ? brokenQuantity(item) : missingQuantity(item);
    const corrected = broken ? undefined : correction;
    if (count === 0n && !corrected) return null;
    const testId = `restock-detail-${broken ? "broken" : "missing"}-${pid}`;
    const value = problemValue(item, type);

    return (
      <ProblemNoteCard
        kind={broken ? "broken" : "missing"}
        figure={corrected ? missingMark(t, count, corrected.netOut) : count}
        note={problemNotes(item, type)}
        photo={
          broken
            ? photo && (
                <PhotoView
                  url={photo}
                  title={t("restock.detail.brokenPhoto.title")}
                  alt={t("restock.detail.brokenPhoto.alt", { name: item.name })}
                  subject={item.name}
                  testId={`restock-detail-broken-photo-${pid}`}
                />
              )
            : null
        }
        worth={value > 0 && <LossBadge type={type} value={value} testId={`${testId}-value`} />}
        phone
        testId={testId}
      />
    );
  };

  const broken = problem(RestockProblemType.BROKEN);
  const missing = problem(RestockProblemType.MISSING);

  return (
    <Stack gap="2" borderWidth="1px" borderRadius="md" p="3" data-testid={`restock-detail-item-${pid}`}>
      <ProductListItem
        product={{
          id: pid,
          productCode: item.productCode,
          name: item.name,
          defaultImageUrl: cover?.defaultImageUrl,
          defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
      />
      {supplier}
      {/* The arithmetic: how many at what, and what the line came to. */}
      <Flex justify="space-between" gap="2" fontSize="sm">
        <Text color="fg.muted">
          {item.count.toString()} × {formatRupiahNumber(unitPrice(item))}
        </Text>
        <Text fontWeight="bold" whiteSpace="nowrap">
          {formatRupiahNumber(lineTotal(item))}
        </Text>
      </Flex>
      {/* How many were ordered, came and were good — as the warehouse's block. */}
      <Flex gap="1.5" wrap="wrap" data-testid={`restock-detail-counts-${pid}`}>
        <CountPill
          label={t("restock.detail.ordered")}
          figure={item.count}
          palette="gray"
          testId={`restock-detail-ordered-${pid}-pill`}
          figureTestId={`restock-detail-ordered-${pid}`}
        />
        {counted && (
          <>
            <CountPill
              label={t("restock.detail.received")}
              figure={item.receivedCount}
              palette="gray"
              testId={`restock-detail-received-${pid}-pill`}
              figureTestId={`restock-detail-received-${pid}`}
            />
            <CountPill
              label={t("restock.detail.good")}
              figure={goodQuantity(item)}
              palette="success"
              testId={`restock-detail-good-${pid}-pill`}
              figureTestId={`restock-detail-good-${pid}`}
            />
          </>
        )}
      </Flex>
      {counted && correction && (
        <Text fontSize="xs" color="fg.muted" data-testid={`restock-detail-received-${pid}-was`}>
          {t("restock.detail.received")} {t("receivedCount.was", { count: correction.was.toString() })}
        </Text>
      )}
      {item.note && (
        <Text fontSize="xs" color="fg.muted" data-testid={`restock-detail-line-note-${pid}`}>
          {t("restock.detail.lineNote", { note: item.note })}
        </Text>
      )}
      {(broken || missing) && (
        <Flex gap="2" wrap="wrap" data-testid={`restock-detail-problem-notes-${pid}`}>
          {broken}
          {missing}
        </Flex>
      )}
    </Stack>
  );
}

// WHAT A PROBLEM COST, IN A GREY BADGE — *−Rp 132.333* alone, its words on hover, as the warehouse's block and Terima draw it
// (the-line-outcomes-are-pills-and-the-loss-a-grey-badge).
function LossBadge({ type, value, testId }: { type: RestockProblemType; value: number; testId: string }) {
  const { t } = useTranslation();
  const hint = type === RestockProblemType.BROKEN ? "restock.accept.lossBroken" : "restock.accept.lossMissing";

  return (
    <IconHint hint={t(hint, { value: formatRupiahNumber(value) })} testId={`${testId}-hint`}>
      <Badge colorPalette="gray" variant="subtle" tabIndex={0} whiteSpace="nowrap" flexShrink={0} data-testid={testId}>
        {formatRupiahNumber(-value)}
      </Badge>
    </IconHint>
  );
}

/** A signed count: "+2", "−1". */
function signed(n: bigint): string {
  return n > 0n ? `+${n}` : n < 0n ? `−${-n}` : "0";
}

// A RECEIVED-COUNT CORRECTION, AS THE SELLING TEAM READS IT (a-stock-in-correction-keeps-the-batch-price): the units the
// warehouse took out as Kurang (koreksi) and what they were worth at the batch's price — the selling team bears them, as
// if typed short at accept — or the units it put back, and the loss that came off; then why and who (the line's newest).
function CorrectionRows({ correction, testId }: { correction: LineCorrectionView; testId: string }) {
  const { t } = useTranslation();
  const last = correction.last;
  const actors = useRestockActors(last ? [last.actorUserId] : []);
  const actor = last ? actors.data?.get(last.actorUserId.toString()) : undefined;
  const name = actor?.name || (last ? t("restock.table.userRef", { id: last.actorUserId.toString() }) : "");
  const out = correction.netOut;
  const value = correction.value ?? 0;

  return (
    <Stack gap="0.5" data-testid={testId}>
      <Flex justify="space-between" gap="3">
        <Text color="fg.muted">{t("receivedCount.missingCorrection")}</Text>
        <Text fontWeight="bold" color="warning.fg" data-testid={`${testId}-count`}>
          {signed(out)}
        </Text>
      </Flex>
      <Text fontSize="xs" color="fg.muted" textAlign="end" data-testid={`${testId}-value`}>
        {out >= 0n
          ? t("receivedCount.borne", { amount: formatRupiahNumber(value) })
          : t("receivedCount.lifted", { amount: formatRupiahNumber(-value) })}
      </Text>
      {last && (
        <Text fontSize="xs" color="fg.muted" textAlign="end" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-why`}>
          “{last.reason}” — {name}
          {last.isOverride && <RootTeamBadge size="xs" ms="1" />}
        </Text>
      )}
    </Stack>
  );
}
