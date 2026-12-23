import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Flex, Heading, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { cameFrom } from "../../lib/cameFrom";
import { ReceiveBoxView, useInfoBeside } from "../../features/receiving/ReceiveBoxView";
import type { CountedBox } from "../../features/receiving/ReceiveBoxView";
import { useInboundParcel, useReceiveInbound } from "../../features/restockResolution/queries";
import { inboundParcelPath } from "../../features/restockResolution/resolutions";
import { InboundStatusBadge } from "../../features/restockResolution/ResolutionSection";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamDetail } from "../../features/teams/queries";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { ParcelSummary } from "./components/ParcelSummary";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { CUSTOM_SHIPMENT_ACCEPT_PENDING } from "./pending";

function parseId(raw: string | undefined): bigint {
  try {
    return raw ? BigInt(raw) : 0n;
  } catch {
    return 0n;
  }
}

// CustomShipmentAcceptPage — the warehouse COUNTS AN INBOUND CUSTOM SHIPMENT IN (a supplier's reshipping; route
// `/inventories/custom-shipments/in/:parcelId/accept`), on the restock's own accept page (ReceiveBoxView): every line
// once — what arrived, how many are broken, where the good units go; short is worked out against what the supplier SENT.
// The charge noted at Tandai Tiba opens the page and is final here.
//
// WHAT A RESTOCK HAS AND THIS DOES NOT (CustomShipmentReceive): one rack per line (the first placement row is sent), no
// notes, no photos, no expiry, no price for a loss (a-warehouse-sees-no-seller-money).
const PHOTO_MARK = <NotImplemented list={CUSTOM_SHIPMENT_ACCEPT_PENDING} id="photos" />;

export function CustomShipmentAcceptPage() {
  const { t } = useTranslation();
  const { parcelId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const beside = useInfoBeside();
  const receive = useReceiveInbound();

  const id = parseId(parcelId);
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;
  const query = useInboundParcel({ teamId, id });
  const parcel = query.data ?? null;

  const openedFrom = cameFrom(useLocation());
  const detailPath = inboundParcelPath(id);
  const heading = t("restockResolution.inbound.receive");

  const mine = parcel !== null && teamId !== undefined && parcel.warehouseId === teamId;
  // From on its way too, as a restock's: a box nobody signed for can still be counted in.
  const acceptable = mine && (parcel.status === "ON_THE_WAY" || parcel.status === "ARRIVED");

  usePageTitle({ heading, record: acceptable ? `#${parcel.id.toString()}` : undefined });

  const owner = useTeamDetail({ teamId: parcel?.teamId ?? 0n, enabled: (parcel?.teamId ?? 0n) > 0n });

  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("customShipment.detail.back")}
      title={t("customShipment.detail.back")}
      onClick={() => navigate(openedFrom ?? detailPath)}
      data-testid="accept-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{heading}</Heading>
        <Text color="fg.muted" data-testid={current ? "accept-not-warehouse" : "accept-no-team"}>
          {current ? t("restock.accept.warehouseOnly") : t("restock.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (query.isPending && id !== 0n) {
    return <ListSkeleton heading rows={3} testId="accept-loading" />;
  }

  if (query.isError || !mine) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="accept-error">
          {query.isError ? rpcError(query.error) : t("customShipment.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // NOT ACCEPTABLE — already received, or lost.
  if (!acceptable) {
    return (
      <Stack gap="section" animationStyle="enter" data-testid="inbound-accept-page">
        <Flex align="center" gap="card" wrap="wrap">
          {back}
          <Heading size="md">{heading}</Heading>
          <InboundStatusBadge status={parcel.status} />
        </Flex>

        <Alert.Root status="info" maxW="3xl" data-testid="accept-not-acceptable">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("restockResolution.inbound.title", { id: parcel.id.toString() })}</Alert.Title>
            <Alert.Description>{t("restock.accept.notAcceptable.description")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>

        <Button variant="outline" alignSelf="flex-start" data-testid="accept-open-parcel" onClick={() => navigate(detailPath)}>
          <Icon as={ArrowUpRight} boxSize="4" />
          {t("restockResolution.inbound.title", { id: parcel.id.toString() })}
        </Button>
      </Stack>
    );
  }

  async function send(box: CountedBox) {
    await receive.mutateAsync({
      teamId: teamId!,
      id: parcel!.id,
      lines: box.lines.map((l) => ({
        itemId: l.itemId,
        received: l.received,
        broken: l.broken,
        rackId: l.placements[0]?.placementId ?? 0n,
      })),
      doorCharge: box.charge,
      doorChargeNote: box.charge > 0 ? box.chargeNote : "",
    });

    toaster.create({ type: "success", title: t("restockResolution.toast.received") });
    navigate(openedFrom ?? detailPath);
  }

  return (
    <ReceiveBoxView
      key={parcel.id.toString()}
      source="transfer"
      testId="inbound-accept-page"
      title={heading}
      action={heading}
      confirmTitle={t("restockResolution.inbound.receiveTitle", { id: parcel.id.toString() })}
      failedTitle={t("restockResolution.toast.failed")}
      back={back}
      badge={<InboundStatusBadge status={parcel.status} />}
      warehouseId={teamId}
      items={parcel.lines}
      openingCharge={parcel.doorCharge > 0 ? { amount: parcel.doorCharge, note: parcel.doorChargeNote, file: "" } : undefined}
      team={owner.data?.name || t("restock.teamRef", { id: parcel.teamId.toString() })}
      busy={receive.isPending}
      onAccept={send}
      marks={<NotImplementedSummary list={CUSTOM_SHIPMENT_ACCEPT_PENDING} />}
      photoMark={PHOTO_MARK}
      info={<ParcelSummary parcel={parcel} narrow={beside} />}
    />
  );
}
