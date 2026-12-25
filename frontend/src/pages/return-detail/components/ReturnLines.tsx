import { Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Stack, Table, Text } from "@chakra-ui/react";

import type { Order, OrderItem } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { BoxStatCards } from "../../../features/inventory/BoxStatCards";
import { CountPill, ProblemNoteCard } from "../../../features/inventory/LineOutcome";
import { RackPill } from "../../../features/inventory/RackPill";
import { useProductsByIds } from "../../../features/products/queries";
import { useRacks } from "../../../features/racks/queries";
import { useIsMobile } from "../../../layouts/shell";

/** What Terima Retur counted of one line: what did not come back sound, the crew's one note on it, and the sound units' racks. */
export interface ReturnLineCount {
  broken: bigint;
  missing: bigint;
  note: string;
  placements: { rackId: bigint; quantity: bigint }[];
}

// THE RETURN'S GOODS — the Produk section's content, the restock page's table (restock-warehouse-detail/LinesCard):
//
//   [Produk 3 · 4 pcs dipesan] [Datang 3] [Baik 2] [Rusak 1] [Kurang 1]
//   Produk · Dipesan · Datang · Baik · Rusak · Kurang · Penempatan (once accepted)
//     and under a line with broken or missing units, what went wrong with them as notes
//     (a-lines-problems-are-a-note-row-under-it)
//
// `counts` is what the accept recorded, by order line. A return still waiting has none, and an accepted one's is stored but
// no read gives it back yet (RETURN_DETAIL_PENDING `count`): either way the figures are "—", never the 0 that would say
// nothing was broken. No photo — a return keeps none, so the kind's icon leads its note — and no money: the building reads
// no seller's (a-warehouse-sees-no-seller-money). On a phone each line is a block.
export function ReturnLines({
  order,
  counts,
  warehouseId,
}: {
  order: Order;
  /** What Terima Retur counted, by order line id — undefined while nobody has counted, or while it cannot be read. */
  counts?: ReadonlyMap<string, ReturnLineCount>;
  /** The team reading — whose catalogue the pictures come from, and whose racks these are. */
  warehouseId: bigint;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const items = order.items;
  const accepted = order.status === OrderStatus.RETURN_COMPLETED;

  const lineOf = (item: OrderItem) => {
    const count = counts?.get(item.id.toString());
    const ordered = BigInt(item.quantity);
    const broken = count?.broken ?? 0n;
    const missing = count?.missing ?? 0n;

    return {
      count,
      ordered,
      broken,
      missing,
      received: ordered - missing,
      good: ordered - missing - broken,
      wrong: broken > 0n || missing > 0n,
    };
  };
  const lines = items.map(lineOf);
  const sum = (of: (line: (typeof lines)[number]) => bigint) => lines.reduce((total, line) => total + of(line), 0n);

  const covers = useProductsByIds({
    teamId: warehouseId,
    productIds: useMemo(() => items.map((item) => item.productId), [items]),
  });
  const rackList = useRacks({ warehouseId, enabled: counts !== undefined }).data;
  const racks = useMemo(() => new Map((rackList ?? []).map((rack) => [rack.id.toString(), rack])), [rackList]);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const productOf = (item: OrderItem) => {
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

  const places = (placements: ReturnLineCount["placements"], testId: string) => (
    <Flex gap="1.5" wrap="wrap">
      {placements.map((place) => {
        const rack = racks.get(place.rackId.toString());

        return (
          <RackPill
            key={place.rackId.toString()}
            // The code alone, as the restock page's: with its name the pill leaves the product none of a narrow table.
            label={rack?.code ?? `#${place.rackId}`}
            quantity={place.quantity}
            tone="success"
            testId={`${testId}-place`}
          />
        );
      })}
    </Flex>
  );

  return (
    <Stack gap="card" minW="0" data-testid="warehouse-order-return" data-state={accepted ? "accepted" : "waiting"}>
      <BoxStatCards
        prefix="warehouse-order-return"
        counted={counts !== undefined}
        products={items.length}
        ordered={sum((line) => line.ordered)}
        received={sum((line) => line.received)}
        good={sum((line) => line.good)}
        broken={sum((line) => line.broken)}
        missing={sum((line) => line.missing)}
        notCountedLine={accepted ? t("returnDetail.notRead") : undefined}
        percentLines
        small={isMobile}
      />

      {isMobile ? (
        <Stack gap="3" data-testid="warehouse-order-items">
          {items.map((item, i) => {
            const { count, ordered, broken, missing, received, good, wrong } = lines[i];
            const id = `return-line-${item.productId}`;

            return (
              <Stack
                key={item.id.toString()}
                gap="2"
                borderWidth="1px"
                borderRadius="md"
                p="3"
                data-testid={`warehouse-order-item-${item.productId}`}
              >
                {productOf(item)}
                <Flex gap="1.5" wrap="wrap">
                  <CountPill
                    label={t("restock.detail.ordered")}
                    figure={ordered}
                    palette="gray"
                    testId={`warehouse-order-qty-pill-${item.productId}`}
                    figureTestId={`warehouse-order-qty-${item.productId}`}
                  />
                  {count && (
                    <>
                      <CountPill
                        label={t("restock.detail.received")}
                        figure={received}
                        palette="gray"
                        testId={`${id}-received-pill`}
                        figureTestId={`${id}-received`}
                      />
                      <CountPill
                        label={t("restock.detail.good")}
                        figure={good}
                        palette="success"
                        testId={`${id}-good-pill`}
                        figureTestId={`${id}-good`}
                      />
                    </>
                  )}
                </Flex>
                {count && count.placements.length > 0 && (
                  <Flex align="center" gap="2" wrap="wrap">
                    <Text fontSize="xs" color="fg.muted">
                      {t("restock.detail.placement")}
                    </Text>
                    {places(count.placements, id)}
                  </Flex>
                )}
                {count && wrong && <Problems broken={broken} missing={missing} note={count.note} phone testId={id} />}
              </Stack>
            );
          })}
        </Stack>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="warehouse-order-items">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("orders.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.detail.ordered")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.detail.received")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.detail.good")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.problem.broken")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("restock.problem.missing")}</Table.ColumnHeader>
                {accepted && <Table.ColumnHeader>{t("restock.detail.placement")}</Table.ColumnHeader>}
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it — the table ends with the card. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {items.map((item, i) => {
                const { count, broken, missing, received, good, ordered, wrong } = lines[i];
                const id = `return-line-${item.productId}`;

                return (
                  <Fragment key={item.id.toString()}>
                    <Table.Row
                      data-testid={`warehouse-order-item-${item.productId}`}
                      // No line between a line and the row of what went wrong with it.
                      css={wrong ? { "& > td": { borderBottomWidth: "0" } } : undefined}
                    >
                      <Table.Cell>{productOf(item)}</Table.Cell>
                      <Table.Cell textAlign="end" data-testid={`warehouse-order-qty-${item.productId}`}>
                        {item.quantity}
                      </Table.Cell>
                      <FigureCell value={count && received} bold={received !== ordered} testId={`${id}-received`} />
                      <FigureCell value={count && good} testId={`${id}-good`} />
                      {/* None is a dash, as on the restock page: only what went wrong is a figure here. */}
                      <FigureCell value={broken || undefined} bold wrong testId={`${id}-broken`} />
                      <FigureCell value={missing || undefined} bold wrong testId={`${id}-missing`} />
                      {accepted && (
                        <Table.Cell>
                          {count && count.placements.length > 0 ? (
                            places(count.placements, id)
                          ) : (
                            <Text color="fg.muted">—</Text>
                          )}
                        </Table.Cell>
                      )}
                    </Table.Row>
                    {count && wrong && (
                      <Table.Row data-testid={`${id}-problems`}>
                        {/* Under the product's name, past its picture. */}
                        <Table.Cell colSpan={accepted ? 7 : 6} pt="0" ps="16">
                          <Problems broken={broken} missing={missing} note={count.note} testId={id} />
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

// A count, or the dash of one there is nothing to say of.
function FigureCell({
  value,
  bold = false,
  wrong = false,
  testId,
}: {
  value: bigint | undefined;
  bold?: boolean;
  /** Units broken or missing — in the error tone. */
  wrong?: boolean;
  testId: string;
}) {
  const known = value !== undefined;

  return (
    <Table.Cell textAlign="end" color={!known ? "fg.muted" : wrong ? "error.fg" : undefined} data-testid={testId}>
      <Text as="span" fontWeight={known && bold ? "semibold" : "normal"}>
        {known ? value.toString() : "—"}
      </Text>
    </Table.Cell>
  );
}

// WHAT WENT WRONG WITH A LINE, AS NOTES — broken first. The crew writes ONE note for a returned line, so a line with both
// says it on both.
function Problems({
  broken,
  missing,
  note,
  phone = false,
  testId,
}: {
  broken: bigint;
  missing: bigint;
  note: string;
  phone?: boolean;
  testId: string;
}) {
  return (
    <Flex gap="2" wrap="wrap">
      {broken > 0n && <ProblemNoteCard kind="broken" figure={broken} note={note} phone={phone} testId={`${testId}-broken`} />}
      {missing > 0n && (
        <ProblemNoteCard kind="missing" figure={missing} note={note} phone={phone} testId={`${testId}-missing`} />
      )}
    </Flex>
  );
}
