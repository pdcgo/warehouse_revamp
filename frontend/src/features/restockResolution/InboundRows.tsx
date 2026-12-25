import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge, Box, Flex, HStack, Icon, Span, Stack, Table } from "@chakra-ui/react";
import { Factory, Redo2, Users } from "lucide-react";

import { useTeamsByIds } from "../teams/queries";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useActors } from "../users/queries";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { RowMenu, RowMenuDots } from "../../components/chrome/RowMenu";
import { SearchMark } from "../../components/chrome/SearchMark";
import { IconHint } from "../../components/feedback/IconHint";
import { FoundProduct } from "../../components/products/FoundProduct";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { ROW_OPENS } from "../../lib/motion";
import { isRecordNumber } from "../../lib/searchHit";
import { personName } from "../../lib/users";
import type { InboundParcel } from "./resolutions";
import { goodsOf, inboundParcelPath, unitsOf } from "./resolutions";
import { InboundStatusBadge } from "./ResolutionSection";
import { useInboundRow } from "./InboundActions";
import { InboundIdentityCard } from "./InboundIdentityCard";
import { BoxPhoneBlock } from "../restock/BoxPhoneBlock";
import { CustomShipmentItemsCell } from "../customShipment/CustomShipmentItemsCell";
import { CustomShipmentTagCell } from "../customShipment/tags/CustomShipmentTagCell";

// THE INBOUND RESHIPPING PARCELS ON THE LISTS THAT ALREADY EXIST, beside today's rows (the accepted prototype's places):
//
//   the warehouse's Restok Masuk   its incoming list — *"the warehouse then sees it in its incoming list like a restock on
//                                  its way"* (a-suppliers-reshipping-comes-in-as-a-custom-shipment, 🔄 A): a row per
//                                  parcel at the top, in the restock tab of its step, its acts as a restock's row
//   the seller's Kirim Paket       custom shipments go both ways now: the inbound ones among the outbound under Semua, and
//                                  their own kind in the Kind filter — drawn by the page itself
//                                  (pages/custom-shipments/components/InboundParcelEntry)
//
// Read through the real lists (CustomShipmentList — direction INBOUND for the warehouse; both ways for the seller), paged.

/** The kind's badge — a supplier sending goods IN (the way back of a reship, turned round). */
export function InboundKindBadge() {
  const { t } = useTranslation();

  return (
    <Badge variant="outline" colorPalette="cyan" flexShrink={0} data-testid="custom-shipment-kind-reshipping">
      <HStack gap="1">
        <Icon as={Redo2} boxSize="3" />
        {t("restockResolution.inbound.kind")}
      </HStack>
    </Badge>
  );
}

/**
 * ITS NUMBER AMONG THE RESTOCKS' — `#902` as theirs, then the kind's icon, on the kind's colour, and the kind in words on
 * hover: `[#902 ↷]` beside `#506`. On a phone's card too, where the line under it names the restock it is for.
 */
export function InboundNumber({ id, term }: { id: bigint; /** The list's search term — the number is marked when it is that whole. */ term?: string }) {
  const { t } = useTranslation();
  const kind = t("restockResolution.inbound.kind");

  return (
    <IconHint hint={kind}>
      <Badge colorPalette="cyan" size="md" fontSize="sm" gap="1" aria-label={`${kind} ${id}`} data-testid={`inbound-number-${id}`}>
        <SearchMark text={`#${id}`} term={isRecordNumber(id, term) ? `#${id}` : undefined} />
        <Icon as={Redo2} boxSize="3.5" aria-hidden />
      </Badge>
    </IconHint>
  );
}

/** Which inbound step a restock status tab holds — a parcel's step read as a restock's; undefined = every step (Semua). */
export function inboundStatusOfTab(tab: string): InboundParcel["status"] | undefined | null {
  if (tab === "all") return undefined;
  const step = ({ ongoing: "ON_THE_WAY", arrived: "ARRIVED", accepted: "RECEIVED", lost: "LOST" } as const)[tab as "ongoing"];
  // A tab no inbound step sits in (Dibatalkan) holds none.
  return step ?? null;
}

const supplierOf = (t: (key: string) => string, p: InboundParcel) => p.supplierName || t("restockResolution.inbound.supplierUnknown");

// ── THE WAREHOUSE'S RESTOK MASUK — rows in its table's eleven columns, blocks on a phone ─────────────────────────────────────

/**
 * The warehouse reads no seller price — the server answers none (a-warehouse-sees-no-seller-money), and none is drawn. The
 * search finds a parcel by its number and its products (custom_shipment_list.go), so those are marked — never its resi.
 */
export function WarehouseInboundRows({
  parcels,
  phone,
  picturesFor,
  term,
  pickBox,
  picked,
  onPick,
}: {
  parcels: InboundParcel[];
  phone: boolean;
  /** The team reading the products — the warehouse; the product list draws their pictures. */
  picturesFor?: bigint;
  /** The list's search term. */
  term?: string;
  /** The row's tick box — the list's own, so a parcel is ticked for printing with the restocks. */
  pickBox: (parcel: InboundParcel) => ReactNode;
  /** A phone's card: whether it is ticked, and what a tap does. */
  picked: (parcel: InboundParcel) => boolean;
  onPick: (parcel: InboundParcel) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const teams = useTeamsByIds({ ids: parcels.map((p) => p.teamId) });
  const couriers = useShipmentChannelsByIds(parcels.map((p) => p.shipmentChannelId));
  const actors = useActors(parcels.map((p) => p.arrivedByUserId));
  const stop = (e: MouseEvent) => e.stopPropagation();
  if (parcels.length === 0) return null;

  const owner = (p: InboundParcel) => teams.data?.[p.teamId.toString()]?.name || t("restock.teamRef", { id: p.teamId.toString() });
  const forLine = (p: InboundParcel) => t("restockResolution.inbound.forRestock", { id: p.restockId.toString(), team: owner(p) });
  const open = (p: InboundParcel) => navigate(inboundParcelPath(p.id));

  if (phone) {
    return (
      <>
        {parcels.map((p) => (
          <BoxPhoneBlock
            key={p.id.toString()}
            id={(part) => `inbound-${part}-${p.id}`}
            number={<InboundNumber id={p.id} term={term} />}
            status={<InboundStatusBadge status={p.status} />}
            createdAtUnix={p.createdAtUnix}
            from={{ icon: Factory, name: supplierOf(t, p) }}
            by={{ icon: Users, name: owner(p) }}
            line={
              <Flex justify="space-between" gap="3" fontSize="xs" color="fg.muted">
                <Span data-testid={`inbound-for-${p.id}`}>{t("restockResolution.inbound.restockRef", { id: p.restockId.toString() })}</Span>
                {p.arrivedAtUnix > 0n && (
                  <Span whiteSpace="nowrap" title={formatUnixDateTimeShortHover(p.arrivedAtUnix)}>
                    {t("restock.table.arrived")} {formatUnixDateTimeShort(p.arrivedAtUnix)}
                  </Span>
                )}
              </Flex>
            }
            channelId={p.shipmentChannelId}
            channel={couriers.data?.get(p.shipmentChannelId.toString())}
            receipt={p.resi}
            products={p.lines.length}
            units={unitsOf(p)}
            tags={p.tags}
            found={<FoundProduct items={p.lines} term={term} testId={`inbound-found-product-${p.id}`} />}
            picked={picked(p)}
            onPick={() => onPick(p)}
            onOpen={() => open(p)}
          />
        ))}
      </>
    );
  }

  return (
    <>
      {parcels.map((p) => {
        const by = p.arrivedByUserId > 0n ? personName(actors.data?.get(p.arrivedByUserId.toString())) : "";

        return (
          // It opens the parcel, so it lights up — on the warehouse's restock list beside the restocks
          // (a-row-that-opens-its-record-lights-up).
          <InboundRowActs key={p.id.toString()} parcel={p}>
            {(acts) => (
              <RowMenu title={acts.title} items={acts.items} testId={`inbound-row-menu-${p.id}`}>
                <Table.Row data-testid={`inbound-row-${p.id}`} {...ROW_OPENS} onClick={() => open(p)}>
                  <Table.Cell>{pickBox(p)}</Table.Cell>
                  <Table.Cell>
                    <InboundNumber id={p.id} term={term} />
                  </Table.Cell>
                  <Table.Cell minW="36">
                    <Stack gap="0" minW="0">
                      <Span lineClamp={1}>{supplierOf(t, p)}</Span>
                      <Span fontSize="xs" color="fg.muted" lineClamp={1} data-testid={`inbound-for-${p.id}`}>
                        {forLine(p)}
                      </Span>
                    </Stack>
                  </Table.Cell>
                  {/* Pengiriman opens the parcel; only Aksi keeps its click (every-cell-but-aksi-and-tag-opens-the-restock) — the
                      resi's copy stops the row's itself. */}
                  <Table.Cell>
                    <Stack gap="0" align="start" minW="0">
                      <ShipmentChannelBadge channelId={p.shipmentChannelId} channel={couriers.data?.get(p.shipmentChannelId.toString())} />
                      {p.resi && <CopyText value={p.resi} mono maxW="10rem" testId={`inbound-resi-${p.id}`} />}
                    </Stack>
                  </Table.Cell>
                  {/* A reshipping was bought in no order of its own. */}
                  <Table.Cell>
                    <Span color="fg.muted">—</Span>
                  </Table.Cell>
                  <Table.Cell>
                    <CustomShipmentItemsCell shipment={goodsOf(p)} picturesFor={picturesFor} term={term} />
                  </Table.Cell>
                  <Table.Cell>
                    <InboundStatusBadge status={p.status} />
                  </Table.Cell>
                  <CustomShipmentTagCell
                    parcel={p}
                    identity={<InboundIdentityCard parcel={p} testId={`custom-shipment-list-tag-parcel-${p.id}`} />}
                    tags={acts.tags}
                  />
                  <Table.Cell>
                    <Span fontSize="xs" whiteSpace="nowrap" data-testid={`inbound-created-${p.id}`} title={formatUnixDateTimeShortHover(p.createdAtUnix)}>
                      {formatUnixDateTimeShort(p.createdAtUnix)}
                    </Span>
                  </Table.Cell>
                  <Table.Cell>
                    {p.arrivedAtUnix > 0n ? (
                      <Stack gap="0">
                        <Span fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(p.arrivedAtUnix)}>
                          {formatUnixDateTimeShort(p.arrivedAtUnix)}
                        </Span>
                        {by && (
                          <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap">
                            {t("restock.table.by", { name: by })}
                          </Span>
                        )}
                      </Stack>
                    ) : (
                      <Span color="fg.muted">—</Span>
                    )}
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap" onClick={acts.step !== null || acts.items.length > 0 ? stop : undefined}>
                    <Flex align="center" justify="flex-end" gap="1" wrap="nowrap">
                      {acts.step}
                      {/* With nothing in its ⋯ the row keeps the ⋯'s place, so the buttons line up down the list. */}
                      {acts.items.length > 0 ? (
                        <RowMenuDots label={t("restock.actions.menu")} testId={`inbound-actions-${p.id}`} />
                      ) : (
                        <Box boxSize="8" flexShrink={0} aria-hidden />
                      )}
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              </RowMenu>
            )}
          </InboundRowActs>
        );
      })}
    </>
  );
}

/** One row with its acts — the dialog mounted beside it, so a click in it never opens the parcel. */
function InboundRowActs({ parcel, children }: { parcel: InboundParcel; children: (acts: ReturnType<typeof useInboundRow>) => ReactNode }) {
  const acts = useInboundRow(parcel);

  return (
    <>
      {children(acts)}
      {acts.dialog}
    </>
  );
}
