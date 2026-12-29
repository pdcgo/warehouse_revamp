import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Flex, Heading, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RestockRequest, RestockRequestItem } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { cameFrom } from "../../lib/cameFrom";
import { useTeamDetail } from "../../features/teams/queries";
import { ReceiveBoxView, useInfoBeside } from "../../features/receiving/ReceiveBoxView";
import type { CountedBox } from "../../features/receiving/ReceiveBoxView";
import { unitHpp } from "../../features/restock/counting";
import { isCreatedBatch } from "../../features/restock/createBatchRules";
import { useAcceptRestockRequest, useRestockDoorPhotos, useRestockRequest } from "../../features/restock/queries";
import { RESTOCK_STATUS_TABS } from "../../features/restock/statusTabs";
import { restockLabel } from "../../features/restock/restockLabel";
import { useTeam } from "../../features/team/TeamContext";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { AcceptSummary } from "./components/AcceptSummary";

function parseRequestId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// Accept takes a restock from ONGOING or ARRIVED only (accept-locks-the-restock) — a box that turns up before anybody
// signed for it can still be counted in.
function acceptable(request: RestockRequest): boolean {
  return request.status === RestockRequestStatus.ONGOING || request.status === RestockRequestStatus.ARRIVED;
}

// RestockAcceptPage — the receiving warehouse COUNTS THE BOX IN. The counting itself — the header with what Terima waits
// for, the stat cards, a card per line, the courier's charge, the confirm — is ReceiveBoxView, shared with a stock
// transfer's accept page. This page is the restock's half: its read, who may be here, its cards (AcceptSummary) and its
// request (restock_request_accept.go).
//
// The charge noted at Tandai Tiba opens the page — amount, note and slip — still open to change; what Terima sends is FINAL
// and replaces it (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
export function RestockAcceptPage() {
  const { current } = useTeam();
  const { requestId: rawId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const beside = useInfoBeside();

  const requestId = parseRequestId(rawId);
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened; owner, on the restock form) — the list with its filters, or this restock's page. Reached by a link, the
  // restock's page: what Terima was about.
  const openedFrom = cameFrom(useLocation());
  const backTo = openedFrom ?? `/inventories/restock/${rawId ?? ""}`;

  const accept = useAcceptRestockRequest();

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;

  const query = useRestockRequest({ teamId, requestId });
  const request = query.data ?? null;
  // The slip Tandai Tiba kept is drawn from its signed link — the restock's door photos, read only when it keeps one.
  const doorPhotos = useRestockDoorPhotos({ teamId, request });

  const loading = query.isPending && teamId !== undefined && requestId !== 0n;
  const loadError = query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE RESTOCK (the-browser-tab-names-the-page-and-its-record) — the page's own heading, then the restock
  // as the warehouse's detail page names it (restockLabel: the tracking number, no order id), once loaded and this
  // warehouse's; the heading alone while it loads, fails or is not found.
  usePageTitle({
    heading: t("restock.accept.title"),
    record: request && !query.isError && request.warehouseId === teamId ? restockLabel(request, false) : undefined,
  });

  // Who owes the charge back — named in the charge's text (the-cod-paid-is-said-in-its-own-section).
  const requester = useTeamDetail({ teamId: request?.requestingTeamId ?? 0n, enabled: (request?.requestingTeamId ?? 0n) > 0n });

  // Back is its icon alone, on every width (owner) — as on the restock's own page (RestockTitleRow); its words are its
  // name and its hover.
  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("restock.accept.back")}
      title={t("restock.accept.back")}
      onClick={() => navigate(backTo)}
      data-testid="accept-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.accept.title")}</Heading>
        <Text color="fg.muted" data-testid={current ? "accept-not-warehouse" : "accept-no-team"}>
          {current ? t("restock.accept.warehouseOnly") : t("restock.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading rows={3} testId="accept-loading" />;
  }

  if (loadError || !request || teamId === undefined || request.warehouseId !== teamId) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="accept-error">
          {loadError || t("restock.accept.notFound")}
        </Text>
      </Stack>
    );
  }

  // NOT ACCEPTABLE — already accepted, lost or cancelled. Said plainly, with the way back, rather than a form whose
  // Accept the server would refuse after a full count.
  if (!acceptable(request)) {
    const statusKey = RESTOCK_STATUS_TABS.find((tab) => tab.status === request.status)?.labelKey;

    return (
      <Stack gap="section" animationStyle="enter" data-testid="restock-accept-page">
        <Flex align="center" gap="card" wrap="wrap">
          {back}
          <Heading size="md">{t("restock.accept.title")}</Heading>
          <RestockStatusBadge status={request.status} />
        </Flex>

        <Alert.Root status="info" maxW="3xl" data-testid="accept-not-acceptable">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {t("restock.accept.notAcceptable.title", {
                id: request.id.toString(),
                status: statusKey ? t(statusKey) : "",
              })}
            </Alert.Title>
            <Alert.Description>{t("restock.accept.notAcceptable.description")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>

        <Button
          variant="outline"
          alignSelf="flex-start"
          data-testid="accept-open-restock"
          onClick={() => navigate(`/inventories/restock/${request.id}`)}
        >
          <Icon as={ArrowUpRight} boxSize="4" />
          {t("restock.accept.openRestock")}
        </Button>
      </Stack>
    );
  }

  // The landed unit price: shipping + the courier's charge, spread over every unit ORDERED in the restock
  // (unit-price-is-line-price-plus-costs-per-unit, all-qty-is-every-unit-ordered). A broken or missing unit is worth the
  // same price as a good one.
  const allQty = request.items.reduce((sum, i) => sum + i.count, 0n);
  const landedOf = (item: RestockRequestItem, courierCharge: number) =>
    unitHpp(item.total, item.count, request.shipmentCost + courierCharge, allQty);

  // A CREATED BATCH (the-selling-owner-creates-a-batch) came by no courier: no charge part, and Terima sends no charge,
  // note or slip — the server refuses a charge on one (created_batch_no_courier).
  const created = isCreatedBatch(request);

  async function send(box: CountedBox) {
    await accept.mutateAsync({
      teamId: teamId!,
      requestId: request!.id,
      lines: box.lines.map((l) => ({
        itemId: l.itemId,
        receivedCount: l.received,
        brokenCount: l.broken,
        brokenNote: l.brokenNote,
        missingNote: l.missingNote,
        placements: l.placements,
        expiresOn: l.expiresOn,
        brokenPhotoFile: l.brokenPhotoFile,
      })),
      warehouseAdditionalCost: created ? 0 : box.charge,
      warehouseAdditionalCostNote: created ? "" : box.chargeNote,
      warehouseAdditionalCostFile: created ? "" : box.chargeFile,
    });

    toaster.create({ type: "success", title: t("restock.accept.toast.accepted") });
    navigate(openedFrom ?? `/inventories/restock/${request!.id}`);
  }

  return (
    <ReceiveBoxView
      key={request.id.toString()}
      source="restock"
      testId="restock-accept-page"
      title={t("restock.accept.title")}
      action={t("restock.accept.action")}
      confirmTitle={t("restock.accept.confirm.title")}
      failedTitle={t("restock.accept.toast.failed")}
      back={back}
      badge={<RestockStatusBadge status={request.status} />}
      warehouseId={teamId}
      items={request.items}
      landedOf={landedOf}
      openingCharge={
        !created && request.warehouseAdditionalCost > 0
          ? {
              amount: request.warehouseAdditionalCost,
              note: request.warehouseAdditionalCostNote,
              file: request.warehouseAdditionalCostFile,
            }
          : undefined
      }
      openingSlipLink={doorPhotos.slip}
      withCharge={!created}
      team={requester.data?.name || t("restock.teamRef", { id: request.requestingTeamId.toString() })}
      photoUploadTo={teamId}
      busy={accept.isPending}
      onAccept={send}
      info={<AcceptSummary request={request} teamId={teamId} narrow={beside} />}
    />
  );
}
