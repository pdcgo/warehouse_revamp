import type { ReactNode } from "react";
import { Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, HStack, Icon, Span, Stack, Table, Text } from "@chakra-ui/react";
import { ImageOff } from "lucide-react";

import type { RestockRequest, RestockRequestItem } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockProblemType, RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { useRackCodes } from "../../../features/racks/queries";
import { type LinePlace, linePlaces } from "../../../features/restock/lines";
import { IconHint } from "../../../components/feedback/IconHint";
import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { useProductsByIds } from "../../../features/products/queries";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { BoxStats } from "../../../features/restock/BoxStats";
import {
  brokenQuantity,
  goodQuantity,
  missingQuantity,
  problemNotes,
  problemValue,
} from "../../../features/restock/summary";
import { LineNoteIcon } from "../../../features/restock/LineNoteIcon";
import { PhotoView } from "../../../features/restock/PhotoView";
import { useIsMobile } from "../../../layouts/shell";
import { formatRupiahNumber } from "../../../lib/money";
import { type LineCorrectionView, lineCorrection } from "../../../features/receivedCount/corrections";
import { missingMark } from "../../../features/receivedCount/marks";

// THE LINES, AS THE WAREHOUSE COUNTED THEM — what was ordered, what the box held, and WHERE the good units went. The Produk
// section's content: the page's Section draws the card and its title, so this draws none (never a card inside a card).
//
// WHAT THE DOOR NEEDS, AND NOTHING ELSE (owner, the-warehouse-reads-the-box-not-the-purchase): the product's PICTURE —
// the
// crew matches a box by it before the SKU — and no supplier, no price, no line total. Those are the selling team's
// purchase, and nothing at the door turns on them. The picture is read with THIS warehouse's team, as the accept page
// reads its covers.
//
// The count columns — ordered · received · good · broken · missing — because this is the side that WROTE them at the door.
// Broken and missing are counts; this warehouse's note and the value the system filled (the-problem-price-is-filled-by-the-
// system) are the row under the line; missing is worked out, never typed (a-short-unit-at-the-door-is-missing).
//
// PLACEMENT is this page's own column: counting and shelving are one act, and every good unit is on a placement
// (there-is-no-unplaced-pile) — shown by its CODE, which is what is painted on the aisle. It appears once accepted;
// before then nothing has been put anywhere, and an em dash would invite the crew to wonder which shelf they forgot.
//
// THE STATISTICS LEAD (owner, the-restock-page-leads-with-the-box): what the box is, in
// five cards over the table — BoxStats, which the selling team's page leads with too.
//
// THE SCREEN RULES (the-warehouse-restock-detail-follows-the-screen-rules): no cell is over two lines — the line's note is
// an icon beside the product, a problem's note is in the row under the line (one-context-per-column-and-never-three-
// lines); on a phone each line is a block (a-phone-reads-each-line-as-a-block).
//
// BADGES AND PILLS (owner, 2026-12-17,
// the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill): a problem's worth is a grey badge, *−Rp…* alone
// with its words on hover — as Terima draws it (the-line-outcomes-are-pills-and-the-loss-a-grey-badge); each rack a pill,
// its units in a green circle. The note left its badge the same day — it is the row under the line now (below).
//
// IT FITS BESIDE THE OPEN SIDEBAR (backlog #48): no cell holds the table wider than its words must: the product takes no
// fixed width (its name is cut on its one line), the rack pills wrap, and the problem row's cards wrap under each other.
// Its narrowest (≈532px) is the page's PRODUCTS_FLOOR_PX (../index.tsx): where the page area cannot hold it beside Kiriman,
// Kiriman goes below (the-delivery-card-stacks-when-the-page-is-narrow) — at 1440 beside the open sidebar it does, at 1600
// it stays beside. A new column means measuring that again.
//
// WHAT WENT WRONG, IN A ROW OF ITS OWN (owner, 2026-12-17, a-lines-problems-are-a-note-row-under-it): the Rusak and
// Kurang cells are their counts alone; a line
// with either gets a second row, no line between the two, holding one note-like card per problem — the broken units'
// photo on its left when one was kept (the-detail-pages-show-the-broken-photo, opening whole), the warehouse's note, and
// under it *Rusak 2* / *Kurang 1* and what they cost, *−Rp…*, its words on hover. No photo — an icon in its place; no note —
// *Tidak ada catatan*, muted. The table's last row draws no line under it.
//
// THE PRODUCT'S PICTURE OPENS BIG (a-small-picture-opens-its-preview — owner, again on 2026-12-17): ImagePreview,
// titled with the product, its SKU under it.
// NO RACK FOR THE BROKEN UNITS: they are just broken (a-restocks-broken-units-are-just-broken-for-now) — the Tempat
// cell names where the GOOD units went, and nothing more.
export function LinesCard({
  request,
  brokenPhotos,
}: {
  request: RestockRequest;
  /** The broken units' photos kept at Terima — each line's link, by product id (RestockDoorPhotos). */
  brokenPhotos: ReadonlyMap<string, string>;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const counted = request.status === RestockRequestStatus.ACCEPTED;
  const items = request.items;
  // A line Koreksi Jumlah Terima corrected (the-received-count-prototype-is-accepted): *dikoreksi dari 20* under its
  // count, its Kurang "2 (koreksi)" — units only here (a-warehouse-sees-no-seller-money).
  const correctionOf = (item: RestockRequestItem) => lineCorrection(item, request.countCorrections);

  const rackCodes = useRackCodes({ warehouseId: request.warehouseId, enabled: counted });
  const codes = rackCodes.data ?? {};

  const covers = useProductsByIds({
    teamId: request.warehouseId,
    productIds: useMemo(() => items.map((item) => item.productId), [items]),
  });
  // ONE preview for the page — whichever product's picture was clicked.
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  // Two lines — the name and the SKU, the line's snapshot of what was ordered; its note, when it has one, the icon at its
  // end (a phone's block says the note in words instead, so it takes the product without it).
  const productOf = (item: RestockRequestItem, withNote = true) => {
    const cover = covers.data?.get(item.productId.toString());
    const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";

    return (
      <ProductListItem
        product={{
          id: item.productId,
          productCode: item.productCode,
          name: item.name,
          defaultImageUrl: cover?.defaultImageUrl,
          defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
        }}
        // A click on the SKU copies it (a-sku-copies-on-a-click).
        productCodeCopyable
        // The package placeholder opens nothing (a-small-picture-opens-its-preview).
        onImageClick={src ? () => setPreview({ src, title: item.name, caption: item.productCode }) : undefined}
        action={withNote && item.note ? <LineNoteIcon note={item.note} productId={item.productId} /> : undefined}
      />
    );
  };

  const photoOf = (item: RestockRequestItem) => {
    const url = brokenQuantity(item) > 0n ? (brokenPhotos.get(item.productId.toString()) ?? "") : "";

    return url ? (
      <PhotoView
        url={url}
        title={t("restock.detail.brokenPhoto.title")}
        alt={t("restock.detail.brokenPhoto.alt", { name: item.name })}
        subject={item.name}
        testId={`restock-detail-broken-photo-${item.productId}`}
      />
    ) : null;
  };

  return (
    <Stack gap="card" minW="0">
      <BoxStats request={request} small={isMobile} />

      {isMobile ? (
        <Stack gap="3" data-testid="restock-detail-items">
          {items.map((item) => (
            <LineBlock
              key={item.id.toString()}
              item={item}
              product={productOf(item, false)}
              counted={counted}
              places={counted ? linePlaces(t, item, codes) : []}
              problems={<ProblemNotes item={item} photo={photoOf(item)} correction={correctionOf(item)} phone />}
              correction={correctionOf(item)}
            />
          ))}
        </Stack>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="restock-detail-items">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("restock.detail.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.detail.ordered")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.detail.received")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.detail.good")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end" data-testid="restock-detail-col-broken">
                  {t("restock.problem.broken")}
                </Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end" data-testid="restock-detail-col-missing">
                  {t("restock.problem.missing")}
                </Table.ColumnHeader>
                {counted && <Table.ColumnHeader>{t("restock.detail.placement")}</Table.ColumnHeader>}
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it — the table ends with the card (owner, 2026-12-17), whether that row
                is a line or what went wrong with it. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {items.map((item) => {
                const problems = hasProblems(item, correctionOf(item));

                return (
                <Fragment key={item.id.toString()}>
                <Table.Row
                  data-testid={`restock-detail-item-${item.productId}`}
                  // No line between a line and the row of what went wrong with it.
                  css={problems ? { "& > td": { borderBottomWidth: "0" } } : undefined}
                >
                  <Table.Cell>{productOf(item)}</Table.Cell>
                  <Table.Cell textAlign="end">{item.count.toString()}</Table.Cell>
                  <CountCell
                    counted={counted}
                    value={item.receivedCount}
                    bold={counted && item.receivedCount !== item.count}
                    was={correctionOf(item)?.was}
                    testId={`restock-detail-received-${item.productId}`}
                  />
                  <CountCell counted={counted} value={goodQuantity(item)} testId={`restock-detail-good-${item.productId}`} />
                  <ProblemCell item={item} type={RestockProblemType.BROKEN} testId={`restock-detail-broken-${item.productId}`} />
                  <ProblemCell
                    item={item}
                    type={RestockProblemType.MISSING}
                    correction={correctionOf(item)}
                    testId={`restock-detail-missing-${item.productId}`}
                  />
                  {counted && (
                    // Where the good units went — a pill per rack, wrapping between them.
                    <PlacesCell places={linePlaces(t, item, codes)} testId={`restock-detail-placement-${item.productId}`} />
                  )}
                </Table.Row>
                {problems && (
                  <Table.Row data-testid={`restock-detail-problems-${item.productId}`}>
                    {/* Under the product's name, past its picture. */}
                    <Table.Cell colSpan={counted ? 7 : 6} pt="0" ps="16">
                      <ProblemNotes item={item} photo={photoOf(item)} correction={correctionOf(item)} />
                    </Table.Cell>
                  </Table.Row>
                )}
                </Fragment>
                );
              })}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      )}

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Stack>
  );
}

function CountCell({
  counted,
  value,
  bold,
  was,
  testId,
}: {
  counted: boolean;
  value: bigint;
  bold?: boolean;
  /** The count the accept wrote, when Koreksi Jumlah Terima changed it: *dikoreksi dari 20* under it. */
  was?: bigint;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <Table.Cell textAlign="end" color={counted ? undefined : "fg.muted"} data-testid={testId}>
      {counted && was !== undefined ? (
        <Stack gap="0" align="end">
          <Text as="span" fontWeight={bold ? "semibold" : "normal"}>
            {value.toString()}
          </Text>
          <Text as="span" fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`${testId}-was`}>
            {t("receivedCount.was", { count: was.toString() })}
          </Text>
        </Stack>
      ) : counted ? (
        <Text as="span" fontWeight={bold ? "semibold" : "normal"}>
          {value.toString()}
        </Text>
      ) : (
        "—"
      )}
    </Table.Cell>
  );
}

// HOW MANY, AND NOTHING ELSE — the count in its column; a zero is an em dash. What went wrong with them — the note, the
// photo, what they cost — is the row under the line (a-lines-problems-are-a-note-row-under-it).
function ProblemCell({
  item,
  type,
  correction,
  testId,
}: {
  item: RestockRequestItem;
  type: RestockProblemType;
  /** The line's received-count correction: its Kurang reads "1 + 2 (koreksi)". */
  correction?: LineCorrectionView;
  testId: string;
}) {
  const { t } = useTranslation();
  const count = type === RestockProblemType.BROKEN ? brokenQuantity(item) : missingQuantity(item);

  if (count === 0n && !correction) {
    return (
      <Table.Cell textAlign="end" color="fg.muted" data-testid={testId}>
        —
      </Table.Cell>
    );
  }

  return (
    <Table.Cell textAlign="end" data-testid={testId}>
      <Text as="span" fontWeight="semibold" color="error.fg" data-testid={`${testId}-count`}>
        {correction ? missingMark(t, count, correction.netOut) : count.toString()}
      </Text>
    </Table.Cell>
  );
}

// Whether a line has anything gone wrong to write under it: broken units, missing ones, or a correction's.
function hasProblems(item: RestockRequestItem, correction?: LineCorrectionView): boolean {
  return brokenQuantity(item) > 0n || missingQuantity(item) > 0n || correction !== undefined;
}

// Whether a problem has a worth to say: the door counted some of it, or the read carried the correction's money.
//
// A received-count correction's units carry no money here: their worth is the selling team's
// (a-warehouse-sees-no-seller-money — `missing_by_correction_total` is unset for a warehouse), so the worth is the door's
// alone, and absent when the door counted none.
function hasWorth(item: RestockRequestItem, type: RestockProblemType): boolean {
  if (item.problems.some((p) => p.type === type)) return true;

  return type === RestockProblemType.MISSING && item.missingByCorrectionTotal !== undefined;
}

// WHAT A PROBLEM COST, IN A GREY BADGE — *−Rp 132.333,333* alone, its words on hover (*Kerugian atas rusak senilai Rp…*),
// drawn as Terima draws it (the-line-outcomes-are-pills-and-the-loss-a-grey-badge) and with Terima's words. Never cut.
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

// WHAT WENT WRONG WITH A LINE, AS NOTES (owner, 2026-12-17, a-lines-problems-are-a-note-row-under-it) — one card per
// problem, drawn as a restock's note is (RestockNoteTimeline's grey card) but with no date and no writer: the broken units'
// photo on its left when one was kept (an icon in its place when not), then the warehouse's note whole (*Tidak ada
// catatan*, muted, when there is none), and under it what it is — a pill, *Rusak (2)* red, *Kurang (1)* amber, the count in
// a filled circle at its end as a rack's is (a-problems-count-is-a-pill) — and what it cost.
// Broken first; side by side where there is room, one under the other where there is not.
function ProblemNotes({
  item,
  photo,
  correction,
  phone = false,
}: {
  item: RestockRequestItem;
  /** The broken units' photo — null when none was kept. */
  photo: ReactNode;
  correction?: LineCorrectionView;
  /** A phone's block: the note a step smaller, under the product's name (a-phones-text-is-a-size-up). */
  phone?: boolean;
}) {
  const { t } = useTranslation();
  const pid = item.productId;
  const words = phone ? "xs" : "sm";

  const card = (type: RestockProblemType) => {
    const broken = type === RestockProblemType.BROKEN;
    const count = broken ? brokenQuantity(item) : missingQuantity(item);
    const corrected = broken ? undefined : correction;
    if (count === 0n && !corrected) return null;
    const testId = `restock-detail-${broken ? "broken" : "missing"}-${pid}`;
    const note = problemNotes(item, type);
    const shot = broken ? photo : null;

    return (
      <HStack
        align="flex-start"
        gap="3"
        bg="bg.muted"
        rounded="l2"
        px="3"
        py="2"
        flex="1 1 16rem"
        minW="0"
        data-testid={`${testId}-detail`}
      >
        <Box flexShrink={0} minW="max-content">
          {shot || (
            <Flex
              boxSize="42px"
              align="center"
              justify="center"
              rounded="md"
              borderWidth="1px"
              bg="bg"
              color="fg.subtle"
              role="img"
              aria-label={t("restock.detail.problemNoPhoto")}
              data-testid={`${testId}-no-photo`}
            >
              <Icon as={ImageOff} boxSize="4" />
            </Flex>
          )}
        </Box>
        <Stack gap="2" minW="0" flex="1">
          {note ? (
            <Text fontSize={words} whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-note`}>
              {note}
            </Text>
          ) : (
            <Text fontSize={words} color="fg.muted" data-testid={`${testId}-no-note`}>
              {t("restock.detail.problemNoNote")}
            </Text>
          )}
          <HStack gap="1.5" wrap="wrap">
            <Pill
              label={broken ? t("restock.problem.broken") : t("restock.problem.missing")}
              figure={corrected ? missingMark(t, count, corrected.netOut) : count}
              palette={broken ? "error" : "warning"}
              tinted
              testId={`${testId}-kind`}
              figureTestId={`${testId}-kind-count`}
            />
            {hasWorth(item, type) && (
              <LossBadge type={type} value={problemValue(item, type)} testId={`${testId}-value`} />
            )}
          </HStack>
        </Stack>
      </HStack>
    );
  };

  return (
    <Flex gap="2" wrap="wrap" data-testid={`restock-detail-problem-notes-${pid}`}>
      {card(RestockProblemType.BROKEN)}
      {card(RestockProblemType.MISSING)}
    </Flex>
  );
}

// A PILL, ITS FIGURE IN A CIRCLE AT ITS END — a rack and the good units on it, what went wrong and how many, or on a phone a
// count and its figure. A grey pill, or with `tinted` the figure's tone pale; the circle filled in that tone. One size,
// on a table and on a phone's block alike (a-phones-counts-are-pills).
function Pill({
  label,
  figure,
  palette,
  tinted = false,
  bold,
  testId,
  labelTestId,
  figureTestId,
}: {
  label: ReactNode;
  /** A count — or the words a correction makes of one, *1 + 2 (koreksi)*. */
  figure: bigint | string;
  palette: "gray" | "success" | "error" | "warning";
  /** The whole pill in the figure's tone, pale — what went wrong is told by its colour. */
  tinted?: boolean;
  /** A rack's code is bold — it is what is painted on the aisle; a count's name is not. */
  bold?: boolean;
  testId: string;
  labelTestId?: string;
  figureTestId: string;
}) {
  return (
    <Badge
      colorPalette={tinted ? palette : "gray"}
      variant="subtle"
      rounded="full"
      gap="1.5"
      ps="2.5"
      pe="0.5"
      fontWeight={bold ? "bold" : "normal"}
      data-testid={testId}
    >
      <Span data-testid={labelTestId}>{label}</Span>
      {/* Not drawn between two flex items, but read: "Rusak 2", never "Rusak2". */}{" "}
      <Badge
        colorPalette={palette}
        variant="solid"
        size="sm"
        rounded="full"
        minW="5"
        justifyContent="center"
        fontWeight="bold"
        data-testid={figureTestId}
      >
        {figure.toString()}
      </Badge>
    </Badge>
  );
}

// WHERE THE GOOD UNITS WENT — each rack a pill, its units in a green circle at its end (owner, 2026-12-17,
// the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill).
// Green because they are the GOOD units — Baik's tone. The pills wrap between racks, never inside one.
function Places({ places, testId }: { places: LinePlace[]; testId: string }) {
  return (
    <Flex gap="1.5" wrap="wrap">
      {places.map((place) => (
        <Pill
          key={place.key}
          label={place.code}
          figure={place.quantity}
          palette="success"
          bold
          testId={`${testId}-place`}
          labelTestId={`${testId}-code`}
          figureTestId={`${testId}-count`}
        />
      ))}
    </Flex>
  );
}

function PlacesCell({ places, testId }: { places: LinePlace[]; testId: string }) {
  return (
    <Table.Cell data-testid={testId}>
      {places.length > 0 ? <Places places={places} testId={testId} /> : <Text color="fg.muted">—</Text>}
    </Table.Cell>
  );
}

// ONE LINE ON A PHONE (a-phone-reads-each-line-as-a-block) — the product with its picture at full width, how many were
// ordered, what came and was good, where it went; the line's note in words; then what went wrong, the same note cards as
// the table's row under the line (a-lines-problems-are-a-note-row-under-it).
//
// THE COUNTS ARE PILLS (owner, 2026-12-17, a-phones-counts-are-pills): *Dipesan (10)* *Datang (9)* *Baik (7)* in one
// wrapping row, drawn as the racks are —
// the figure in a circle, grey for what was ordered and what came, green for the good units (Baik's tone, the racks'
// circle). A correction's *dikoreksi dari 20* is a small line under them, naming Datang. Only the product's name is 14px:
// the pills, the notes and the labels are the page's small step, 13 (a-phones-text-is-a-size-up).
//
// A CARD OF ITS OWN (a-phone-detail-pages-sections-are-not-cards): the section around it has none on a phone, so the line
// keeps its bordered box.
function LineBlock({
  item,
  product,
  counted,
  places,
  problems,
  correction,
}: {
  item: RestockRequestItem;
  product: ReactNode;
  counted: boolean;
  places: LinePlace[];
  /** What went wrong — ProblemNotes, drawn only where the line has any. */
  problems: ReactNode;
  /** The line's received-count correction — see ProblemCell. */
  correction?: LineCorrectionView;
}) {
  const { t } = useTranslation();
  const pid = item.productId;

  return (
    <Stack gap="2" borderWidth="1px" borderRadius="md" p="3" data-testid={`restock-detail-item-${pid}`}>
      {product}
      {/* How many were ordered, came and were good — no price: the money is the selling team's purchase. */}
      <Flex gap="1.5" wrap="wrap" data-testid={`restock-detail-counts-${pid}`}>
        <Pill
          label={t("restock.detail.ordered")}
          figure={item.count}
          palette="gray"
          testId={`restock-detail-ordered-${pid}-pill`}
          figureTestId={`restock-detail-ordered-${pid}`}
        />
        {counted && (
          <>
            <Pill
              label={t("restock.detail.received")}
              figure={item.receivedCount}
              palette="gray"
              testId={`restock-detail-received-${pid}-pill`}
              figureTestId={`restock-detail-received-${pid}`}
            />
            <Pill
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
      {places.length > 0 && (
        <Flex align="center" gap="2" wrap="wrap" data-testid={`restock-detail-placement-${pid}`}>
          <Text fontSize="xs" color="fg.muted">
            {t("restock.detail.placement")}
          </Text>
          <Places places={places} testId={`restock-detail-placement-${pid}`} />
        </Flex>
      )}
      {item.note && (
        <Text fontSize="xs" color="fg.muted" data-testid={`restock-detail-line-note-${pid}`}>
          {t("restock.detail.lineNote", { note: item.note })}
        </Text>
      )}
      {hasProblems(item, correction) && problems}
    </Stack>
  );
}
