import { useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Table, Text, chakra } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { Factory, MapPin, Truck, UserRound, Warehouse } from "lucide-react";

import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { ShipmentChannelBadge } from "../../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { RowMenu, RowMenuDots, RowMenuSheet } from "../../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { FoundProduct } from "../../../components/products/FoundProduct";
import { CustomShipmentItemsCell } from "../../../features/customShipment/CustomShipmentItemsCell";
import type { ParcelGoods } from "../../../features/customShipment/CustomShipmentItemsCell";
import type { RowParcel, RowTagsEditing } from "../../../features/customShipment/tags/CustomShipmentRowTags";
import { CustomShipmentTagsPopup } from "../../../features/customShipment/tags/CustomShipmentRowTags";
import { CustomShipmentTagCell } from "../../../features/customShipment/tags/CustomShipmentTagCell";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import { useCanWrite } from "../../../features/team/TeamContext";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";
import { PRESSABLE, ROW_OPENS } from "../../../lib/motion";
import { isRecordNumber } from "../../../lib/searchHit";
import { useHold } from "../../../lib/useHold";

// ONE PARCEL ON THE SELLING TEAM'S LIST, whichever way it goes. The list holds two kinds of record — the parcels the
// warehouse sends for the team, and a supplier's reshipping coming in — and they are ONE table, so both are read into
// these facts (./OutboundParcel, ./InboundParcelEntry) and drawn once: a row on a desktop, a card on a phone.
export interface ParcelFacts {
  id: bigint;
  /** The row's own test id — `custom-shipment-row-801`, `custom-shipment-row-in-901`. */
  testId: string;
  status: ReactNode;
  /** The *Barang tidak ketemu* badge — draws nothing when there is none. */
  problem?: ReactNode;
  kind: ReactNode;
  warehouseName: string;
  /** The warehouse's code, once the warehouse is read. */
  warehouseCode?: string;
  warehouseTestId: string;
  /** WHO IS AT THE OTHER END — the recipient; the supplier of a parcel coming in (`partySends`). */
  party: string;
  partySends?: boolean;
  partyTestId: string;
  /** Quiet under the other end's name — the recipient's phone, or the restock it is about. */
  about: string;
  goods: ParcelGoods;
  /** What the goods are worth to the team; left out when they have no value of their own (a reship's broken units). */
  value?: number;
  valueTestId: string;
  /**
   * Who pays the courier and how much so far — left out when there is nothing to say (an incoming parcel, no charge).
   * `amount` left out: nobody pays one (*Tanpa ongkir*); `awaited`: none entered yet, and it still can be.
   */
  freight?: { amount?: number; awaited?: boolean; payer: string };
  channelId: bigint;
  courier: ShipmentChannel | undefined;
  resi: string;
  tagged: RowParcel;
  /** The parcel's identity card, in Ubah Tag. */
  identity: ReactNode;
  tags: RowTagsEditing;
  createdAtUnix: bigint;
  /** Who asked for it — "" when not known. */
  createdBy: string;
  menu: { title: string; items: (RowMenuItem | null)[]; dialog: ReactNode };
  actionsTestId: string;
}

export function ParcelEntry({
  facts,
  phone,
  picturesFor,
  term,
  onOpen,
}: {
  facts: ParcelFacts;
  phone: boolean;
  picturesFor: bigint;
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  onOpen: () => void;
}) {
  return phone ? (
    <ParcelCard facts={facts} term={term} onOpen={onOpen} />
  ) : (
    <ParcelRow facts={facts} picturesFor={picturesFor} term={term} onOpen={onOpen} />
  );
}

/** The parcel's number, marked when the search is that number whole. */
function ParcelNumber({ id, term }: { id: bigint; term?: string }) {
  return <SearchMark text={`#${id}`} term={isRecordNumber(id, term) ? `#${id}` : undefined} />;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/**
 * A DESKTOP ROW — the restock and transfer lists' cells in their order, one context each, two lines at most:
 *
 *   #801  Gudang Pusat  [JNE]   Rina Kusuma     3 produk · 5 pcs  195.000        Rp -        [Sampel]  [Diminta]  [Fragile]  10 Nov 08:47  ⋯
 *         [GDG-PST]     JNE01…  0812-7777-1010  SKU… +2 lainnya          [Dibayar gudang]              [tidak ketemu]        oleh Eko
 *
 * It opens the parcel; the Tag cell opens Ubah Tag. The menu's dialogs stand beside the row, never inside it. A parcel
 * coming in says its supplier where the recipient stands — *Dari PT Sumber Makmur*. The search finds a parcel by its number,
 * its recipient and its products — not by its resi or its supplier, so neither is ever marked.
 */
function ParcelRow({ facts: p, picturesFor, term, onOpen }: { facts: ParcelFacts; picturesFor: bigint; term?: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const acting = useCanWrite();
  const id = p.id.toString();

  return (
    <>
      <RowMenu title={p.menu.title} items={p.menu.items} testId={`custom-shipment-row-menu-${id}`}>
        <Table.Row data-testid={p.testId} {...ROW_OPENS} onClick={onOpen}>
          <Table.Cell>
            <Span fontWeight="medium">
              <ParcelNumber id={p.id} term={term} />
            </Span>
          </Table.Cell>
          <Table.Cell>
            <Stack gap="1" align="start">
              <Span whiteSpace="nowrap" data-testid={p.warehouseTestId}>
                {p.warehouseName}
              </Span>
              {p.warehouseCode && (
                <Badge colorPalette="gray" variant="subtle" data-testid={`${p.warehouseTestId}-code`}>
                  {p.warehouseCode}
                </Badge>
              )}
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <Stack gap="0" align="start" minW="0">
              <ShipmentChannelBadge channelId={p.channelId} channel={p.courier} />
              {p.resi !== "" && <CopyText value={p.resi} mono maxW="10rem" testId={`custom-shipment-resi-${id}`} />}
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <Stack gap="0" minW="0">
              <Span truncate maxW="12rem" title={p.party} data-testid={p.partyTestId}>
                {p.partySends ? t("restockResolution.inbound.fromSupplier", { name: p.party }) : <SearchMark text={p.party} term={term} />}
              </Span>
              {p.about && (
                <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`custom-shipment-about-${id}`}>
                  {p.about}
                </Span>
              )}
            </Stack>
          </Table.Cell>
          <Table.Cell>
            <CustomShipmentItemsCell shipment={p.goods} picturesFor={picturesFor} showPrices={p.value !== undefined} term={term} />
          </Table.Cell>
          <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={p.valueTestId}>
            {p.value !== undefined ? formatRupiahNumber(p.value) : <Span color="fg.muted">—</Span>}
          </Table.Cell>
          {/* THE FREIGHT — the amount over who pays it (freight-is-the-amount-over-who-pays): *Belum diisi* while somebody still
              has to enter it, *Rp -* when it ended with none; *Tanpa ongkir* stands alone. */}
          <Table.Cell data-testid={`custom-shipment-pay-${id}`}>
            {p.freight ? (
              <Stack gap="1" align="flex-end">
                {p.freight.amount !== undefined && (
                  <Span whiteSpace="nowrap" color={p.freight.amount > 0 ? undefined : "fg.muted"}>
                    {p.freight.amount > 0 ? formatRupiahNumber(p.freight.amount) : p.freight.awaited ? t("customShipment.detail.costNone") : "Rp -"}
                  </Span>
                )}
                <Badge colorPalette="gray" variant="subtle">
                  {p.freight.payer}
                </Badge>
              </Stack>
            ) : (
              <Text textAlign="end" color="fg.muted">
                —
              </Text>
            )}
          </Table.Cell>
          <Table.Cell>{p.kind}</Table.Cell>
          <Table.Cell>
            <Stack gap="1" align="start">
              {p.status}
              {p.problem}
            </Stack>
          </Table.Cell>
          <CustomShipmentTagCell parcel={p.tagged} identity={p.identity} tags={p.tags} />
          <Table.Cell>
            <Stack gap="0" title={formatUnixDateTimeShortHover(p.createdAtUnix)}>
              <Span fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(p.createdAtUnix)} data-testid={`custom-shipment-when-${id}`}>
                {formatUnixDateTimeShort(p.createdAtUnix)}
              </Span>
              {p.createdBy && (
                <Span fontSize="xs" color="fg.muted" truncate maxW="12rem">
                  {t("customShipment.table.by", { name: p.createdBy })}
                </Span>
              )}
            </Stack>
          </Table.Cell>
          {/* The row's ⋯ — a click beside it is a near-miss, not a wish to leave the list. */}
          {acting && (
            <Table.Cell textAlign="end" onClick={stop}>
              <RowMenuDots label={t("customShipment.actions.menu")} testId={p.actionsTestId} />
            </Table.Cell>
          )}
        </Table.Row>
      </RowMenu>
      {p.menu.dialog}
    </>
  );
}

/**
 * A PHONE CARD — the selling transfer's (SellingTransferBlock) with a parcel's facts:
 *
 *   #801 [Diminta] [tidak ketemu]                  10 Nov 08:47   the number and where it has got to; the date
 *   ⌂ Gudang Pusat                             📍 Rina Kusuma     the warehouse, and who it goes to — a factory before the
 *                                                                 supplier it comes from
 *   [🎁 Sampel]                                      Rp 195.000   what it is; what the goods are worth
 *   [logo] JNE Reguler                                 [1 produk]  how it travels, its resi; the counts
 *          JNE0123456789 ⧉                             [3 pcs]
 *   👤 Eko Prasetyo                 [🚚 Dibayar tim · Rp 18.000]   who asked; who pays the courier
 *   [Fragile] [Sampel VIP]                                        its tags, last
 *
 * A TAP OPENS THE PARCEL; A HOLD OPENS ITS ACTS as a bottom sheet — the card draws no ⋯, and the list says so over the
 * cards. A monitored team's has no hold.
 */
function ParcelCard({ facts: p, term, onOpen }: { facts: ParcelFacts; term?: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const [acts, setActs] = useState(false);
  const holds = p.menu.items.some((item) => item !== null);
  const hold = useHold(holds ? () => setActs(true) : undefined);
  const id = p.id.toString();
  const pieces = p.goods.items.reduce((sum, item) => sum + item.quantity, 0n);
  const courierName = p.courier?.name ?? (p.channelId > 0n ? `#${p.channelId}` : "—");

  return (
    <>
      <Stack gap="2.5" p="4" borderWidth="1px" borderRadius="md" minW="0" data-testid={p.testId} {...PRESSABLE} {...hold} onClick={onOpen}>
        <Flex align="center" gap="2" wrap="wrap">
          <Text fontWeight="bold">
            <ParcelNumber id={p.id} term={term} />
          </Text>
          {p.status}
          {p.problem}
          <Text
            fontSize="xs"
            color="fg.muted"
            ms="auto"
            flexShrink={0}
            whiteSpace="nowrap"
            title={formatUnixDateTimeShortHover(p.createdAtUnix)}
            data-testid={`custom-shipment-when-${id}`}
          >
            {formatUnixDateTimeShort(p.createdAtUnix)}
          </Text>
        </Flex>

        {/* THE WAREHOUSE AND THE OTHER END, APART — each behind its own icon, the other end against the card's right edge; a long
            name wraps, never cut. */}
        <Flex gap="3" align="start">
          <CardFact icon={Warehouse} label={t("customShipment.table.warehouse")} value={p.warehouseName} testId={p.warehouseTestId} />
          {p.partySends ? (
            <CardFact end icon={Factory} label={t("customShipment.table.sender")} value={p.party} testId={p.partyTestId} />
          ) : (
            <CardFact end icon={MapPin} label={t("customShipment.table.recipient")} value={<SearchMark text={p.party} term={term} />} testId={p.partyTestId} />
          )}
        </Flex>

        <Flex align="center" justify="space-between" gap="3">
          {p.kind}
          {p.value !== undefined && (
            <Text fontWeight="bold" whiteSpace="nowrap" data-testid={p.valueTestId}>
              {formatRupiahNumber(p.value)}
            </Text>
          )}
        </Flex>

        <Flex align="center" gap="3">
          <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
            {p.courier && courierLogo(p.courier.code) ? (
              <BrandLogo courier={p.courier.code} />
            ) : (
              <Icon as={Truck} boxSize="5" color="fg.muted" />
            )}
          </Flex>
          <Box flex="1" minW="0">
            <Text fontWeight="bold" truncate textDecoration={p.courier?.isDeleted ? "line-through" : undefined}>
              {courierName}
            </Text>
            {p.resi !== "" ? (
              <CopyText value={p.resi} mono maxW="full" testId={`custom-shipment-resi-${id}`} />
            ) : (
              <Text fontSize="xs" color="fg.muted">
                {t("customShipment.identity.noResi")}
              </Text>
            )}
          </Box>
          <Stack gap="1" align="flex-end" flexShrink={0}>
            <Badge colorPalette="gray" data-testid={`custom-shipment-products-${id}`}>
              {t("restock.inbound.productsBadge", { count: p.goods.items.length })}
            </Badge>
            <Badge colorPalette="gray" data-testid={`custom-shipment-units-${id}`}>
              {t("restock.inbound.unitsBadge", { units: pieces.toString() })}
            </Badge>
          </Stack>
        </Flex>

        <FoundProduct items={p.goods.items} term={term} testId={`custom-shipment-found-product-${id}`} />

        {(p.createdBy || p.freight) && (
          <Flex align="center" justify="space-between" gap="3">
            {p.createdBy && (
              <Flex align="center" gap="1.5" minW="0" fontSize="xs" color="fg.muted">
                <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
                <Span truncate>{p.createdBy}</Span>
              </Flex>
            )}
            {p.freight && (
              <Badge colorPalette="gray" ms="auto" flexShrink={0} data-testid={`custom-shipment-pay-${id}`}>
                <Icon as={Truck} boxSize="3" />
                {p.freight.payer}
                {(p.freight.amount ?? 0) > 0 && ` · ${formatRupiahNumber(p.freight.amount ?? 0)}`}
              </Badge>
            )}
          </Flex>
        )}

        {p.tagged.tags.length > 0 && <RestockTagChips tags={p.tagged.tags} line testId={`custom-shipment-list-tags-${id}`} />}
      </Stack>

      {/* Beside the card, never in it: a press in the sheet or in what its items open must not reach the card. */}
      {holds && (
        <>
          <RowMenuSheet
            title={p.menu.title}
            items={p.menu.items}
            open={acts}
            onOpenChange={setActs}
            menuTestId={`custom-shipment-row-menu-${id}`}
          />
          <CustomShipmentTagsPopup parcel={p.tagged} identity={p.identity} phone tags={p.tags} />
          <chakra.span display="contents" onClick={stop}>
            {p.menu.dialog}
          </chakra.span>
        </>
      )}
    </>
  );
}

/**
 * One end of the parcel on a phone card: an icon, its meaning only spoken, and the name. The icon is in the name's own line,
 * so it stays beside its first word when a long name wraps.
 */
function CardFact({
  icon,
  label,
  value,
  end = false,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  /** Against the card's right edge, with the room the first one leaves. */
  end?: boolean;
  testId: string;
}) {
  return (
    <Text
      flex={end ? "1" : "0 1 auto"}
      minW="0"
      maxW={end ? undefined : "50%"}
      textAlign={end ? "end" : undefined}
      fontSize="sm"
      fontWeight="medium"
      wordBreak="break-word"
      data-testid={testId}
    >
      <Icon as={icon} boxSize="3.5" display="inline-block" verticalAlign="-2px" me="1.5" color="fg.muted" role="img" aria-hidden={false} aria-label={label} />
      {value}
    </Text>
  );
}
