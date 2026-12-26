import { Fragment, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Stack, Table, Text } from "@chakra-ui/react";
import { Banknote, Boxes, MapPin, Package, PackageCheck, PackageMinus, PackageOpen, PackageX } from "lucide-react";

import type {
  WarehouseTransfer,
  WarehouseTransferItem,
  WarehouseTransferPlacement,
} from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import {
  WarehouseTransferProblemType,
  WarehouseTransferStatus as S,
} from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ProductListItem } from "../../components/products/ProductListItem";
import { CountPill, ProblemNoteCard } from "../inventory/LineOutcome";
import { RackPill } from "../inventory/RackPill";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../orders/SummaryCard";
import { useProductsByIds } from "../products/queries";
import { useRacks } from "../racks/queries";
import { type LineCorrectionView, lineCorrection } from "../receivedCount/corrections";
import { missingMark } from "../receivedCount/marks";
import { brokenOf, goodOf, missingOf, problemValue, unitsSent } from "./summary";
import { useIsMobile } from "../../layouts/shell";
import { formatRupiahNumber } from "../../lib/money";

// THE LINES — a transfer page's Produk section, both pages': the warehouse's and the selling team's. The restock page's
// table (restock-warehouse-detail/components/LinesCard) on a transfer. What a line says follows the job at hand:
//
//   A, until it ships   Produk · Dikirim · Ambil dari        THE PICK LIST — a pill per rack, the units to take in its circle
//   on the way          Produk · Dikirim
//   once counted        Produk · Dikirim · Tiba · Baik · Rusak · Kurang · Disimpan di
//                       and under a line what went wrong with it, as notes
//
// THE MONEY IS THE SELLING TEAM'S (`showPrices`): a Nilai barang card in the summary, the loss under it once counted, and
// a line's price and total — two columns at the table's end, the arithmetic as a line on a phone's block. A warehouse
// reads none of it (a-warehouse-sees-no-seller-money), and a broken unit keeps no photo here.
export function TransferLinesPanel({
  transfer,
  teamId,
  showPicks,
  showPrices = false,
  underStats,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  showPicks: boolean;
  /** The selling team's page — the goods' value, the loss, each line's price and total. */
  showPrices?: boolean;
  /** Between the summary and the lines — a phone's note from the selling team. */
  underStats?: ReactNode;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const items = transfer.items;
  const counted = transfer.status === S.ACCEPTED;

  // The racks named are this warehouse's own: the sender's while it picks, the receiver's once counted.
  const rackList = useRacks({
    warehouseId: showPicks ? transfer.fromWarehouseId : transfer.toWarehouseId,
    enabled: showPicks || counted,
  }).data;
  const racks = useMemo(() => new Map((rackList ?? []).map((rack) => [rack.id.toString(), rack])), [rackList]);
  // Where to take the units from, or where they went; null — the line says neither yet.
  const placesOf = (item: WarehouseTransferItem) => (showPicks ? item.picks : counted ? item.placements : null);
  const placesLabel = showPicks ? t("warehouseTransfer.table.pickFrom") : t("warehouseTransfer.table.putAway");

  const covers = useProductsByIds({ teamId, productIds: useMemo(() => items.map((item) => item.productId), [items]) });
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const productOf = (item: WarehouseTransferItem) => {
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
        productCodeCopyable
        onImageClick={src ? () => setPreview({ src, title: item.name, caption: item.productCode }) : undefined}
      />
    );
  };

  const lineOf = (item: WarehouseTransferItem) => {
    const correction = lineCorrection(item, transfer.countCorrections);
    const broken = brokenOf(item);
    const missing = missingOf(item);

    return {
      id: `transfer-line-${item.id}`,
      correction,
      broken,
      missing,
      wrong: counted && (broken > 0n || missing > 0n || correction !== undefined),
    };
  };

  return (
    <Stack gap="card" minW="0">
      <BoxCards transfer={transfer} counted={counted} showPicks={showPicks} showPrices={showPrices} small={isMobile} />

      {underStats}

      {showPicks && (
        <Text fontSize="sm" color="fg.muted" data-testid="transfer-detail-pick-hint">
          {t("warehouseTransfer.detail.pickHint")}
        </Text>
      )}

      {isMobile ? (
        <Stack gap="3" data-testid="transfer-lines-table">
          {items.map((item) => {
            const { id, correction, wrong } = lineOf(item);
            const places = placesOf(item);

            return (
              <Stack key={item.id.toString()} gap="2" borderWidth="1px" borderRadius="md" p="3" data-testid={id}>
                {productOf(item)}
                <Flex gap="1.5" wrap="wrap">
                  <CountPill
                    label={t("warehouseTransfer.table.sent")}
                    figure={item.count}
                    palette="gray"
                    testId={`${id}-sent-pill`}
                    figureTestId={`${id}-sent`}
                  />
                  {counted && (
                    <>
                      <CountPill
                        label={t("warehouseTransfer.table.arrived")}
                        figure={item.arrivedCount}
                        palette="gray"
                        testId={`${id}-arrived-pill`}
                        figureTestId={`${id}-arrived`}
                      />
                      <CountPill
                        label={t("warehouseTransfer.detail.good")}
                        figure={goodOf(item)}
                        palette="success"
                        testId={`${id}-good-pill`}
                        figureTestId={`${id}-good`}
                      />
                    </>
                  )}
                </Flex>
                {/* The arithmetic: how many at what, and what the line came to (a-phone-reads-each-line-as-a-block). */}
                {showPrices && (
                  <Flex justify="space-between" gap="2" fontSize="sm" data-testid={`${id}-value`}>
                    <Text color="fg.muted">
                      {item.count.toString()} × {formatRupiahNumber(item.priceUnit)}
                    </Text>
                    <Text fontWeight="bold" whiteSpace="nowrap">
                      {formatRupiahNumber(item.total)}
                    </Text>
                  </Flex>
                )}
                {counted && correction && (
                  <Text fontSize="xs" color="fg.muted" data-testid={`${id}-arrived-was`}>
                    {t("warehouseTransfer.table.arrived")} {t("receivedCount.was", { count: correction.was.toString() })}
                  </Text>
                )}
                {places && places.length > 0 && (
                  <Flex align="center" gap="2" wrap="wrap">
                    <Text fontSize="xs" color="fg.muted">
                      {placesLabel}
                    </Text>
                    <Places places={places} racks={racks} picks={showPicks} testId={id} />
                  </Flex>
                )}
                {wrong && <Problems item={item} correction={correction} phone testId={id} />}
              </Stack>
            );
          })}
        </Stack>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="transfer-lines-table">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("warehouseTransfer.table.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.sent")}</Table.ColumnHeader>
                {counted && (
                  <>
                    <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.arrived")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.detail.good")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.broken")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.missing")}</Table.ColumnHeader>
                  </>
                )}
                {(showPicks || counted) && <Table.ColumnHeader>{placesLabel}</Table.ColumnHeader>}
                {showPrices && (
                  <>
                    <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.price")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.lineTotal")}</Table.ColumnHeader>
                  </>
                )}
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it — the table ends with the card. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {items.map((item) => {
                const { id, correction, broken, missing, wrong } = lineOf(item);
                const places = placesOf(item);

                return (
                  <Fragment key={item.id.toString()}>
                    <Table.Row data-testid={id} css={wrong ? { "& > td": { borderBottomWidth: "0" } } : undefined}>
                      <Table.Cell>{productOf(item)}</Table.Cell>
                      <Table.Cell textAlign="end">{item.count.toString()}</Table.Cell>
                      {counted && (
                        <>
                          <Table.Cell textAlign="end" data-testid={`${id}-arrived`}>
                            <Text as="span" fontWeight={item.arrivedCount !== item.count ? "semibold" : "normal"}>
                              {item.arrivedCount.toString()}
                            </Text>
                            {correction && (
                              <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`${id}-arrived-was`}>
                                {t("receivedCount.was", { count: correction.was.toString() })}
                              </Text>
                            )}
                          </Table.Cell>
                          <Table.Cell textAlign="end" data-testid={`${id}-good`}>
                            {goodOf(item).toString()}
                          </Table.Cell>
                          <WrongCell figure={broken > 0n ? broken.toString() : ""} testId={`${id}-broken`} />
                          <WrongCell
                            figure={
                              correction
                                ? missingMark(t, missing, correction.netOut)
                                : missing > 0n
                                  ? missing.toString()
                                  : ""
                            }
                            testId={`${id}-missing`}
                          />
                        </>
                      )}
                      {places && (
                        <Table.Cell>
                          {places.length > 0 ? (
                            <Places places={places} racks={racks} picks={showPicks} testId={id} />
                          ) : (
                            <Text color="fg.muted">—</Text>
                          )}
                        </Table.Cell>
                      )}
                      {showPrices && (
                        <>
                          <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`${id}-price`}>
                            {formatRupiahNumber(item.priceUnit)}
                          </Table.Cell>
                          <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`${id}-total`}>
                            {formatRupiahNumber(item.total)}
                          </Table.Cell>
                        </>
                      )}
                    </Table.Row>
                    {wrong && (
                      <Table.Row data-testid={`${id}-problems`}>
                        {/* Under the product's name, past its picture. */}
                        <Table.Cell colSpan={9} pt="0" ps="16">
                          <Problems item={item} correction={correction} testId={id} />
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

// WHAT THE BOX IS — its products and units, then how many racks to visit while it is picked, or what the count found.
function BoxCards({
  transfer,
  counted,
  showPicks,
  showPrices,
  small,
}: {
  transfer: WarehouseTransfer;
  counted: boolean;
  showPicks: boolean;
  showPrices: boolean;
  small: boolean;
}) {
  const { t } = useTranslation();
  const items = transfer.items;
  const sent = unitsSent(items);
  const sum = (of: (item: WarehouseTransferItem) => bigint) => items.reduce((total, item) => total + of(item), 0n);
  const pcs = t("restock.stat.pcs");
  // THE GOODS' VALUE — the selling team's card, and once counted, what it lost to broken and missing units under it.
  const loss = counted ? problemValue(transfer) : 0;
  const value = showPrices && (
    <SummaryCard
      large
      small={small}
      wide={small && counted}
      icon={Banknote}
      label={t("warehouseTransfer.detail.statValue")}
      value={formatRupiahNumber(transfer.total)}
      line={loss > 0 ? t("warehouseTransfer.detail.statLoss", { amount: formatRupiahNumber(loss) }) : undefined}
      testId="transfer-detail-stat-value"
    />
  );

  if (!counted) {
    const racks = new Set(items.flatMap((item) => item.picks.map((pick) => pick.placementId.toString()))).size;

    return (
      <SummaryStrip testId="transfer-detail-stats">
        <SummaryCard
          emphasis
          large
          small={small}
          tall={tallWhenOdd(2 + Number(showPicks) + Number(showPrices), small)}
          icon={Package}
          label={t("warehouseTransfer.detail.statProducts")}
          value={items.length.toString()}
          testId="transfer-detail-stat-products"
        />
        <SummaryCard
          large
          small={small}
          icon={Boxes}
          label={t("warehouseTransfer.table.sent")}
          value={sent.toString()}
          unit={pcs}
          testId="transfer-detail-stat-sent"
        />
        {showPicks && (
          <SummaryCard
            large
            small={small}
            icon={MapPin}
            label={t("warehouseTransfer.detail.statRacks")}
            value={racks.toString()}
            testId="transfer-detail-stat-racks"
          />
        )}
        {value}
      </SummaryStrip>
    );
  }

  const broken = sum(brokenOf);
  const missing = sum(missingOf);
  const good = sum(goodOf);
  const ofSent = t("warehouseTransfer.detail.statOfSent", { count: Number(sent) });

  return (
    <SummaryStrip testId="transfer-detail-stats">
      <SummaryCard
        emphasis
        large
        small={small}
        // Five cards, or six with the value: the sixth ends the strip as this one heads it.
        tall={tallWhenOdd(showPrices ? 6 : 5, small)}
        wide={small && showPrices}
        icon={Package}
        label={t("warehouseTransfer.detail.statProducts")}
        value={items.length.toString()}
        line={t("warehouseTransfer.detail.statSent", { count: Number(sent) })}
        testId="transfer-detail-stat-products"
      />
      <SummaryCard
        large
        small={small}
        icon={PackageOpen}
        label={t("warehouseTransfer.table.arrived")}
        value={sum((item) => item.arrivedCount).toString()}
        unit={pcs}
        line={ofSent}
        testId="transfer-detail-stat-arrived"
      />
      <SummaryCard
        large
        small={small}
        icon={PackageCheck}
        label={t("warehouseTransfer.detail.good")}
        value={good.toString()}
        unit={pcs}
        valueTone={good > 0n ? "success" : undefined}
        line={t("warehouseTransfer.detail.statIntoStock")}
        testId="transfer-detail-stat-good"
      />
      <SummaryCard
        large
        small={small}
        icon={PackageX}
        label={t("warehouseTransfer.table.broken")}
        value={broken.toString()}
        unit={pcs}
        valueTone={broken > 0n ? "error" : undefined}
        line={ofSent}
        testId="transfer-detail-stat-broken"
      />
      <SummaryCard
        large
        small={small}
        icon={PackageMinus}
        label={t("warehouseTransfer.table.missing")}
        value={missing.toString()}
        unit={pcs}
        valueTone={missing > 0n ? "warning" : undefined}
        line={ofSent}
        testId="transfer-detail-stat-missing"
      />
      {value}
    </SummaryStrip>
  );
}

// What went wrong, its count alone; none is a dash.
function WrongCell({ figure, testId }: { figure: string; testId: string }) {
  return (
    <Table.Cell textAlign="end" whiteSpace="nowrap" color={figure ? "error.fg" : "fg.muted"} data-testid={testId}>
      <Text as="span" fontWeight={figure ? "semibold" : "normal"}>
        {figure || "—"}
      </Text>
    </Table.Cell>
  );
}

// A pill per rack, the pick list's (RackPill) — blue while the units are to be taken from it, green once good units stand
// on it.
function Places({
  places,
  racks,
  picks,
  testId,
}: {
  places: WarehouseTransferPlacement[];
  racks: ReadonlyMap<string, { code: string; name: string }>;
  picks: boolean;
  testId: string;
}) {
  return (
    <Flex gap="1.5" wrap="wrap" data-testid={`${testId}-${picks ? "picks" : "put-away"}`}>
      {places.map((place) => {
        const key = place.placementId.toString();
        const rack = racks.get(key);

        return (
          <RackPill
            key={key}
            label={rack?.code ?? `#${key}`}
            name={rack?.name ?? ""}
            quantity={place.quantity}
            tone={picks ? "primary" : "success"}
            testId={`${testId}-place`}
          />
        );
      })}
    </Flex>
  );
}

// WHAT WENT WRONG WITH A LINE, AS NOTES (a-lines-problems-are-a-note-row-under-it) — broken first.
function Problems({
  item,
  correction,
  phone = false,
  testId,
}: {
  item: WarehouseTransferItem;
  correction?: LineCorrectionView;
  phone?: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  const broken = brokenOf(item);
  const missing = missingOf(item);
  const noteOf = (type: WarehouseTransferProblemType) =>
    item.problems
      .filter((problem) => problem.type === type)
      .map((problem) => problem.note)
      .filter(Boolean)
      .join(" · ");

  return (
    <Flex gap="2" wrap="wrap">
      {broken > 0n && (
        <ProblemNoteCard
          kind="broken"
          figure={broken}
          note={noteOf(WarehouseTransferProblemType.BROKEN)}
          phone={phone}
          testId={`${testId}-broken`}
        />
      )}
      {(missing > 0n || correction) && (
        <ProblemNoteCard
          kind="missing"
          figure={correction ? missingMark(t, missing, correction.netOut) : missing}
          note={noteOf(WarehouseTransferProblemType.MISSING)}
          phone={phone}
          testId={`${testId}-missing`}
        />
      )}
    </Flex>
  );
}
