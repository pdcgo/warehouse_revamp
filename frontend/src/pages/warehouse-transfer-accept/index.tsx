import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Flex, Heading, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import { rpcError } from "../../api/clients";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { cameFrom } from "../../lib/cameFrom";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ReceiveBoxView, useInfoBeside } from "../../features/receiving/ReceiveBoxView";
import type { CountedBox } from "../../features/receiving/ReceiveBoxView";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamDetail } from "../../features/teams/queries";
import { useAcceptWarehouseTransfer, useWarehouseTransfer } from "../../features/warehouseTransfer/queries";
import { TRANSFER_PATH, directionFor, parseTransferId } from "../../features/warehouseTransfer/summary";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { TransferSummary } from "./components/TransferSummary";
import { WAREHOUSE_TRANSFER_ACCEPT_PENDING } from "./pending";

/** One element, made once: the line cards are memoised, and a mark made per render would draw them all on every key. */
const PHOTO_MARK = <NotImplemented list={WAREHOUSE_TRANSFER_ACCEPT_PENDING} id="photos" />;

// WarehouseTransferAcceptPage — Warehouse B COUNTS THE BOX IN (the-team-opens-the-sender-ships-the-receiver-accepts), on
// the restock's own accept page (ReceiveBoxView): every line once — what arrived, how many are broken, and where every good
// unit goes on B's racks; missing is worked out against what was SENT. Then the courier's charge at the door, if one was
// asked — B pays it and the selling team owes it back (the-on-site-charge-is-paid-by-b-at-accept).
//
// WHAT A RESTOCK HAS AND THIS DOES NOT (features/receiving/source.ts):
//   the expiry        each unit keeps the one of the batch it left (the-receiver-mints-one-batch-per-source-batch)
//   a loss's worth    the warehouse is given no price for another team's goods (a-warehouse-sees-no-seller-money)
//   an opening charge Tandai Tiba notes none on a transfer, so the page opens with none
//   kept photos       nothing keeps them yet — shown, marked, not sent (./pending.ts)
//
// The server locks the transfer and accepts only from shipped or arrived, so a second accept is refused
// (a-transfer-is-locked-before-any-status-change).
export function WarehouseTransferAcceptPage() {
  const { t } = useTranslation();
  const { transferId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const beside = useInfoBeside();
  const accept = useAcceptWarehouseTransfer();

  const id = parseTransferId(transferId);
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;
  const query = useWarehouseTransfer({ teamId, transferId: id });
  const transfer = query.data ?? null;

  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its filters, or the
  // transfer's page; reached by a link, the transfer's page.
  const openedFrom = cameFrom(useLocation());
  const detailPath = `${TRANSFER_PATH}/${id.toString()}`;

  // Coming HERE — the sending warehouse and the owning team count nothing.
  const incoming = transfer !== null && teamId !== undefined && directionFor(transfer, teamId) === "incoming";
  const acceptable = incoming && (transfer.status === S.SHIPPED || transfer.status === S.ARRIVED);

  // THE TAB NAMES THE TRANSFER (the-browser-tab-names-the-page-and-its-record) — the page's own heading, then the
  // transfer's number, once loaded and this warehouse's to count; the heading alone while it loads, and when it is refused.
  usePageTitle({
    heading: t("warehouseTransfer.accept.heading"),
    record: acceptable ? `#${transfer.id.toString()}` : undefined,
  });

  // Who owes the courier's charge back — named in the charge's text.
  const owner = useTeamDetail({ teamId: transfer?.teamId ?? 0n, enabled: (transfer?.teamId ?? 0n) > 0n });

  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("warehouseTransfer.accept.back")}
      title={t("warehouseTransfer.accept.back")}
      onClick={() => navigate(openedFrom ?? detailPath)}
      data-testid="accept-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("warehouseTransfer.accept.heading")}</Heading>
        <Text color="fg.muted" data-testid={current ? "accept-not-warehouse" : "accept-no-team"}>
          {current ? t("warehouseTransfer.accept.warehouseOnly") : t("warehouseTransfer.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (query.isPending && id !== 0n) {
    return <ListSkeleton heading rows={3} testId="accept-loading" />;
  }

  if (query.isError || !incoming) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="accept-error">
          {query.isError ? rpcError(query.error) : t("warehouseTransfer.accept.notFound")}
        </Text>
      </Stack>
    );
  }

  // NOT ACCEPTABLE — not shipped yet, already accepted, lost or cancelled. Said plainly, with the way on, rather than a
  // form whose Accept the server would refuse after a full count.
  if (!acceptable) {
    return (
      <Stack gap="section" animationStyle="enter" data-testid="accept-page">
        <Flex align="center" gap="card" wrap="wrap">
          {back}
          <Heading size="md">{t("warehouseTransfer.accept.heading")}</Heading>
          <WarehouseTransferStatusBadge status={transfer.status} />
        </Flex>

        <Alert.Root status="info" maxW="3xl" data-testid="accept-not-acceptable">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("warehouseTransfer.accept.notAcceptable.title", { id: transfer.id.toString() })}</Alert.Title>
            <Alert.Description>{t("warehouseTransfer.accept.notAcceptable.description")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>

        <Button
          variant="outline"
          alignSelf="flex-start"
          data-testid="accept-open-transfer"
          onClick={() => navigate(detailPath)}
        >
          <Icon as={ArrowUpRight} boxSize="4" />
          {t("warehouseTransfer.accept.open")}
        </Button>
      </Stack>
    );
  }

  async function send(box: CountedBox) {
    await accept.mutateAsync({
      teamId: teamId!,
      transferId: transfer!.id,
      lines: box.lines.map((l) => ({
        itemId: l.itemId,
        arrivedCount: l.received,
        brokenCount: l.broken,
        brokenNote: l.brokenNote,
        missingNote: l.missingNote,
        placements: l.placements,
      })),
      warehouseAdditionalCost: box.charge,
      warehouseAdditionalCostNote: box.chargeNote,
    });

    toaster.create({ type: "success", title: t("warehouseTransfer.toast.accepted") });
    navigate(openedFrom ?? detailPath);
  }

  return (
    <ReceiveBoxView
      key={transfer.id.toString()}
      source="transfer"
      testId="accept-page"
      title={t("warehouseTransfer.accept.heading")}
      action={t("warehouseTransfer.accept.heading")}
      confirmTitle={t("warehouseTransfer.accept.confirmTitle", { id: transfer.id.toString() })}
      failedTitle={t("warehouseTransfer.toast.acceptFailed")}
      back={back}
      badge={<WarehouseTransferStatusBadge status={transfer.status} />}
      marks={<NotImplementedSummary list={WAREHOUSE_TRANSFER_ACCEPT_PENDING} />}
      warehouseId={teamId}
      items={transfer.items}
      team={owner.data?.name || t("restock.teamRef", { id: transfer.teamId.toString() })}
      photoMark={PHOTO_MARK}
      busy={accept.isPending}
      onAccept={send}
      info={<TransferSummary transfer={transfer} narrow={beside} />}
    />
  );
}
