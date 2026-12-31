import { type Ref, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Badge, Box, Button, Flex, HStack, Icon, Link, SimpleGrid, Span, Stack, Table, Text } from "@chakra-ui/react";
import { Check, ClipboardCheck, Undo2, X } from "lucide-react";

import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { NoteAlert } from "../../../components/feedback/NoteAlert";
import {
  type FoundRequest,
  FoundRequestApproveBlock,
  type FoundRequestPostLine,
  FoundRequestPostType,
  FoundRequestStatus,
} from "../../../gen/warehouse/inventory/v1/found_request_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDateShort, formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";
import { POST, blockTextOf, isWithdrawn, orderPathOf } from "./found";
import { FoundIdentityCard, FoundTotals } from "./FoundRequestParts";
import { FoundRequestStatusBadge } from "./FoundRequestStatusBadge";

export interface FoundRequestDetailProps {
  /** The request to read — kept while the window closes, so it does not empty on its way out. */
  request: FoundRequest | null;
  open: boolean;
  product?: Product;
  team?: Team;
  nameOf: (id: bigint) => string;
  onClose: () => void;
  canApprove: boolean;
  canReject: boolean;
  onApprove: (r: FoundRequest) => void;
  onReject: (r: FoundRequest) => void;
}

// THE REQUEST'S RINCIAN (the-found-list-is-a-table) — what the row leaves out: the reporter's note, who decided, and what
// approving posts line by line — the oldest open losses claimed back at their price, then what it mints. A dialog on a
// desktop, a drawer on a phone. Setujui and Tolak are at its foot too: it is where the approver has read everything.
export function FoundRequestDetail(props: FoundRequestDetailProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const top = useRef<HTMLDivElement>(null);
  const { request: r, open, onClose } = props;
  if (!r) return null;

  const decidable = r.status === FoundRequestStatus.WAITING && (props.canApprove || props.canReject);

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={(next) => !next && onClose()}
      size="lg"
      contentTestId="found-detail"
      // It opens to be READ: the focus is on the text, not on its first button — Tolak.
      initialFocusEl={() => top.current}
      title={
        <HStack gap="2" wrap="wrap">
          <Span>{t("foundRequest.detail.title", { id: r.id.toString() })}</Span>
          <FoundRequestStatusBadge status={r.status} withdrawn={isWithdrawn(r)} />
        </HStack>
      }
      body={<Body {...props} request={r} phone={isMobile} top={top} />}
      footer={decidable && <Foot {...props} request={r} phone={isMobile} />}
    />
  );
}

function Body({
  request: r,
  product,
  team,
  nameOf,
  phone,
  top,
}: FoundRequestDetailProps & { request: FoundRequest; phone: boolean; top: Ref<HTMLDivElement> }) {
  const { t } = useTranslation();
  const waiting = r.status === FoundRequestStatus.WAITING;
  const approved = r.status === FoundRequestStatus.APPROVED;
  const settled = r.status === FoundRequestStatus.SETTLED_BY_COUNT;
  const why = waiting ? blockTextOf(r, t) : "";
  // The totals add up several lines of a kind — over one line each they would only say it again.
  const kinds = Number(r.claimedAmount > 0) + Number(r.mintedAmount > 0);

  /** When, and who under it. */
  const when = (unix: bigint, by: string) => (
    <Stack gap="0" title={formatUnixDateTimeShortHover(unix)}>
      <Span>{formatUnixDateTimeShort(unix)}</Span>
      <Span fontSize="xs" fontWeight="normal" color="fg.muted">
        {t("foundRequest.table.by", { name: by })}
      </Span>
    </Stack>
  );

  return (
    <Stack ref={top} tabIndex={-1} outline="none" gap="card">
      <FoundIdentityCard request={r} product={product} team={team?.name} testId="found-detail-identity" />

      {/* Why it cannot be approved now — first, since it settles what the reader can do here. */}
      {why && (
        <Alert.Root
          status={r.block === FoundRequestApproveBlock.OWN_REPORT ? "info" : "warning"}
          size="sm"
          data-testid="found-detail-block"
        >
          <Alert.Indicator />
          <Alert.Description>{why}</Alert.Description>
        </Alert.Root>
      )}

      <SimpleGrid columns={2} gap="card" fontSize="sm">
        <Box data-testid="found-detail-reported">
          <InfoFact label={t("foundRequest.table.reported")}>{when(r.reportedAtUnix, nameOf(r.reportedById))}</InfoFact>
        </Box>
        {!waiting && (
          <Box data-testid="found-detail-decided">
            <InfoFact label={t(isWithdrawn(r) ? "foundRequest.status.withdrawn" : "foundRequest.table.decided")}>
              {when(r.decidedAtUnix, nameOf(r.decidedById))}
            </InfoFact>
          </Box>
        )}
        {/* A LOST ORDER'S PARCEL (a-found-lost-parcel-is-a-found-stock-in) — a way to the order. */}
        {r.orderId > 0n && (
          <InfoFact label={t("foundRequest.detail.lostOrder")}>
            <Link asChild color="brand.fg" data-testid="found-detail-order">
              <RouterLink to={orderPathOf(r)}>#{r.orderId.toString()}</RouterLink>
            </Link>
          </InfoFact>
        )}
      </SimpleGrid>

      {/* The note the approver decides on. */}
      <NoteAlert title={t("foundRequest.detail.note")} testId="found-detail-note">
        {r.note || <Span color="fg.muted">{t("foundRequest.card.noNote")}</Span>}
      </NoteAlert>

      {r.status === FoundRequestStatus.REJECTED && (
        <NoteAlert title={t(isWithdrawn(r) ? "foundRequest.detail.withdrawReason" : "foundRequest.detail.rejectReason")} testId="found-detail-reject-reason">
          {r.rejectReason}
        </NoteAlert>
      )}

      {/* The count posted these units itself — approving them too would post them twice. */}
      {settled && (
        <Alert.Root status="info" size="sm" data-testid="found-detail-settled">
          <Alert.Indicator>
            <Icon as={ClipboardCheck} boxSize="4" />
          </Alert.Indicator>
          <Alert.Description>
            <Stack gap="0.5">
              <Link asChild color="brand.fg" fontWeight="bold" data-testid="found-detail-settled-link">
                <RouterLink to={`/inventories/opname/sessions/${r.settledByCountingSessionId.toString()}`}>
                  {t("foundRequest.card.settledByCount", { id: r.settledByCountingSessionId.toString() })}
                </RouterLink>
              </Link>
              <Span>{t("foundRequest.card.settledLine")}</Span>
            </Stack>
          </Alert.Description>
        </Alert.Root>
      )}

      {r.lines.length > 0 && (
        <Stack gap="2" data-testid="found-detail-lines">
          <Text fontSize="sm" fontWeight="bold">
            {approved ? t("foundRequest.card.postedTitle", { id: r.transactionId.toString() }) : t("foundRequest.card.wouldTitle")}
          </Text>
          <PostLines lines={r.lines} phone={phone} />
          {r.lines.length > kinds && <FoundTotals request={r} underLines />}
        </Stack>
      )}
    </Stack>
  );
}

/** WHAT IT POSTS, line by line — a table on a desktop, two lines each on a phone, parted by a thin line. */
function PostLines({ lines, phone }: { lines: FoundRequestPostLine[]; phone: boolean }) {
  const { t } = useTranslation();

  // The kind and the batch it posts to, two badges side by side — *Batch #7*, or *Batch baru* until it is minted. Under
  // them, what the line comes from: the loss it claims, or the order whose cost it takes.
  const what = (l: FoundRequestPostLine) => {
    const from =
      l.type === FoundRequestPostType.CLAIM
        ? t("foundRequest.lines.claims", { id: l.problemId.toString(), date: formatUnixDateShort(l.problemCreatedAtUnix) })
        : l.type === FoundRequestPostType.ORDER_MINT
          ? t("foundRequest.lines.orderCost")
          : "";

    return (
      <Stack gap="1" align="start" minW="0">
        <HStack gap="1.5" wrap="wrap">
          <Badge colorPalette={POST[l.type].color}>{t(POST[l.type].key)}</Badge>
          <Badge colorPalette="gray">
            {l.batchId > 0n ? t("foundRequest.lines.batchId", { id: l.batchId.toString() }) : t("foundRequest.lines.newBatch")}
          </Badge>
        </HStack>
        {from && (
          <Text fontSize="xs" color="fg.muted">
            {from}
          </Text>
        )}
      </Stack>
    );
  };

  if (phone) {
    return (
      <Stack gap="0" borderBottomWidth="1px">
        {lines.map((l, i) => (
          <Flex key={i} gap="3" py="2.5" justify="space-between" borderTopWidth="1px" data-testid={`found-detail-line-${i}`}>
            {what(l)}
            <Stack gap="0" align="end" flexShrink={0} fontSize="sm" fontVariantNumeric="tabular-nums">
              <Span fontWeight="bold">{formatRupiahNumber(l.amount)}</Span>
              <Span fontSize="xs" color="fg.muted">
                {l.stockCount.toString()} × {formatRupiahNumber(l.priceUnit)}
              </Span>
            </Stack>
          </Flex>
        ))}
      </Stack>
    );
  }

  return (
    <Box overflowX="auto">
      <Table.Root size="sm">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader ps="0">{t("foundRequest.lines.type")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("foundRequest.lines.units")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("foundRequest.lines.price")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end" pe="0">
              {t("foundRequest.lines.amount")}
            </Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {lines.map((l, i) => (
            <Table.Row key={i} data-testid={`found-detail-line-${i}`}>
              <Table.Cell ps="0">{what(l)}</Table.Cell>
              <Table.Cell textAlign="end" fontVariantNumeric="tabular-nums">
                {l.stockCount.toString()}
              </Table.Cell>
              <Table.Cell textAlign="end" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                {formatRupiahNumber(l.priceUnit)}
              </Table.Cell>
              <Table.Cell textAlign="end" pe="0" whiteSpace="nowrap" fontWeight="bold" fontVariantNumeric="tabular-nums">
                {formatRupiahNumber(l.amount)}
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

// Setujui and Tolak (Tarik, the reporter's own) — two halves of a phone's width, at the right in a dialog.
function Foot({
  request: r,
  canApprove,
  canReject,
  onApprove,
  onReject,
  phone,
}: FoundRequestDetailProps & { request: FoundRequest; phone: boolean }) {
  const { t } = useTranslation();
  const blocked = r.block !== FoundRequestApproveBlock.UNSPECIFIED;
  const own = r.block === FoundRequestApproveBlock.OWN_REPORT;
  const half = phone ? "1" : undefined;

  return (
    <HStack gap="2" w={phone ? "full" : undefined}>
      {canReject && (
        <Button variant="outline" flex={half} onClick={() => onReject(r)} data-testid="found-detail-reject">
          <Icon as={own ? Undo2 : X} boxSize="4" />
          {t(own ? "foundRequest.withdraw" : "foundRequest.reject")}
        </Button>
      )}
      {canApprove && (
        <Button
          colorPalette="brand"
          flex={half}
          disabled={blocked}
          onClick={blocked ? undefined : () => onApprove(r)}
          data-testid="found-detail-approve"
        >
          <Icon as={Check} boxSize="4" />
          {t("foundRequest.approve")}
        </Button>
      )}
    </HStack>
  );
}
