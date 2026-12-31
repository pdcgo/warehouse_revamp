import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Box, Flex, Link, Span, Stack, Table, Text } from "@chakra-ui/react";
import { Check, Undo2, X } from "lucide-react";

import { HoldHint } from "../../../components/chrome/HoldHint";
import { RowMenu, RowMenuDots, type RowMenuItem } from "../../../components/chrome/RowMenu";
import { RowStepButton } from "../../../components/chrome/RowStepButton";
import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import {
  type FoundRequest,
  FoundRequestApproveBlock,
  FoundRequestStatus,
} from "../../../gen/warehouse/inventory/v1/found_request_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { RackPill } from "../../../features/inventory/RackPill";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { ROW_OPENS } from "../../../lib/motion";
import { isWithdrawn } from "./found";
import { FoundPhoneBlock } from "./FoundPhoneBlock";
import { FoundSource, FoundValue } from "./FoundRequestParts";
import { FoundRequestStatusBadge } from "./FoundRequestStatusBadge";

export interface FoundRequestTableProps {
  requests: FoundRequest[];
  products: Map<string, Product> | undefined;
  teams: { [id: string]: Team } | undefined;
  nameOf: (id: bigint) => string;
  /** The Diputuskan column — every tab but Waiting, where nothing is decided yet. */
  showDecided: boolean;
  /** The Rejected tab: nothing posted, so the last fact is why — not what it is worth. */
  showReason: boolean;
  /** The warehouse Owner or Admin, not a monitor. */
  canApprove: boolean;
  /** Every reader but a monitor — a reporter's own reads Withdraw. */
  canReject: boolean;
  onOpen: (r: FoundRequest) => void;
  onApprove: (r: FoundRequest) => void;
  onReject: (r: FoundRequest) => void;
}

// THE FOUND STOCK LIST (the-found-list-is-a-table) — one request a row, two lines a cell, its Rincian behind a click:
//
//          Produk                 Tim           Rak      Unit    Nilai                       Status         Dilaporkan
//   #301   [img] Beras Pandan 5kg Toko Melati   B-02-1   4 pcs   [Klaim hilang] Rp 189.000   [Menunggu]     10 Nov 09:12   [✓ Setujui] ⋯
//                SKU-BERAS-5K ⧉   [SL-01]                        [Stok baru]    Rp 65.000    Pesanan #106   oleh Budi
//
// ONE button on a waiting row — Setujui, the warehouse's next step on it; every act in the row's ⋯ menu: Setujui, then
// Tolak in red, or Tarik on the reporter's own. A blocked row has no button: why is under its status (FoundSource). A phone
// reads each request as a block, held for its acts (FoundPhoneBlock).
export function FoundRequestTable(props: FoundRequestTableProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const { requests, products, teams, nameOf, showDecided, showReason, canApprove, canReject, onOpen, onApprove, onReject } = props;
  const withActions = canApprove || canReject;

  // The name and code are the REPORT's snapshot — what was found; the picture is the catalogue's, and opens big.
  const product = (r: FoundRequest) => {
    const p = products?.get(r.productId.toString());
    const src = p?.defaultImageUrl || p?.defaultImageThumbnailUrl;

    return (
      <ProductListItem
        productCodeCopyable
        product={{
          id: r.productId,
          name: r.productName,
          productCode: r.productCode,
          defaultImageUrl: p?.defaultImageUrl,
          defaultImageThumbnailUrl: p?.defaultImageThumbnailUrl,
        }}
        onImageClick={
          src
            ? (e) => {
                e.stopPropagation();
                setPreview({ src, title: r.productName, caption: r.productCode });
              }
            : undefined
        }
      />
    );
  };

  const teamOf = (r: FoundRequest) => teams?.[r.teamId.toString()];
  const teamName = (r: FoundRequest) => teamOf(r)?.name || t("productListItem.teamFallback", { id: r.teamId.toString() });

  /** When, and who under it. */
  const when = (unix: bigint, by: ReactNode, testId: string, hover?: string) => (
    <Stack gap="0" title={hover ?? formatUnixDateTimeShortHover(unix)}>
      <Span fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(unix)} data-testid={testId}>
        {formatUnixDateTimeShort(unix)}
      </Span>
      <Span fontSize="xs" color="fg.muted" truncate maxW="12rem" data-testid={`${testId}-by`}>
        {by}
      </Span>
    </Stack>
  );

  // The count that closed it, as a way there (a-count-settles-the-found-it-counted).
  const countLink = (r: FoundRequest) => (
    <Link asChild color="brand.fg" onClick={(e) => e.stopPropagation()} data-testid={`found-request-settled-link-${r.id}`}>
      <RouterLink to={`/inventories/opname/sessions/${r.settledByCountingSessionId.toString()}`}>
        {t("foundRequest.table.byCount", { id: r.settledByCountingSessionId.toString() })}
      </RouterLink>
    </Link>
  );

  const decided = (r: FoundRequest): ReactNode => {
    if (r.status === FoundRequestStatus.WAITING) return <Text color="fg.muted">—</Text>;
    const settled = r.status === FoundRequestStatus.SETTLED_BY_COUNT;

    return when(
      r.decidedAtUnix,
      settled ? countLink(r) : t("foundRequest.table.by", { name: nameOf(r.decidedById) }),
      `found-request-decided-${r.id}`,
    );
  };

  // A waiting row's acts. The dialogs are the page's, beside the rows; a click on the button never opens the row.
  const rowActs = (r: FoundRequest): { items: RowMenuItem[]; step: ReactNode } => {
    if (r.status !== FoundRequestStatus.WAITING || !withActions) return { items: [], step: null };
    const own = r.block === FoundRequestApproveBlock.OWN_REPORT;
    const approvable = canApprove && r.block === FoundRequestApproveBlock.UNSPECIFIED;

    const items: RowMenuItem[] = [
      ...(approvable
        ? [{ id: "approve", label: t("foundRequest.approve"), icon: Check, testId: `found-request-approve-${r.id}-menu`, onSelect: () => onApprove(r) }]
        : []),
      ...(canReject
        ? [
            {
              id: "reject",
              label: t(own ? "foundRequest.withdraw" : "foundRequest.reject"),
              icon: own ? Undo2 : X,
              testId: `found-request-reject-${r.id}`,
              danger: !own,
              onSelect: () => onReject(r),
            },
          ]
        : []),
    ];

    const step = approvable ? (
      <RowStepButton
        prominent
        icon={Check}
        label={t("foundRequest.approve")}
        fullLabel={t("foundRequest.approve")}
        testId={`found-request-approve-${r.id}`}
        onClick={() => onApprove(r)}
      />
    ) : null;

    return { items, step };
  };

  // The actions column — while a row waits and this person may act on it.
  const stepColumn = withActions && requests.some((r) => r.status === FoundRequestStatus.WAITING);
  const menuTitle = (r: FoundRequest) => t("foundRequest.rowMenuTitle", { id: r.id.toString() });
  const picture = <ImagePreview target={preview} onClose={() => setPreview(null)} />;

  if (isMobile) {
    return (
      <Stack gap="3" data-testid="found-requests-list">
        {stepColumn && <HoldHint testId="found-requests-hold-hint" text={t(canApprove ? "foundRequest.cardHint" : "foundRequest.cardHintOwn")} />}
        {requests.map((r) => {
          const acts = rowActs(r);

          return (
            <FoundPhoneBlock
              key={r.id.toString()}
              request={r}
              product={product(r)}
              team={teamName(r)}
              reportedBy={nameOf(r.reportedById)}
              withBlock={canApprove}
              menuTitle={menuTitle(r)}
              items={acts.items}
              onOpen={() => onOpen(r)}
            />
          );
        })}
        {picture}
      </Stack>
    );
  }

  return (
    // The table scrolls inside its own box, never the page.
    <Box overflowX="auto" w="full" maxW="full" minW="0">
      <Table.Root size="sm" data-testid="found-requests-list">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader w="1" aria-label={t("foundRequest.table.no")} />
            <Table.ColumnHeader>{t("foundRequest.table.product")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("foundRequest.table.owner")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("foundRequest.table.rack")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("foundRequest.table.unit")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t(showReason ? "foundRequest.table.reason" : "foundRequest.table.value")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("foundRequest.table.status")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("foundRequest.table.reported")}</Table.ColumnHeader>
            {showDecided && <Table.ColumnHeader>{t("foundRequest.table.decided")}</Table.ColumnHeader>}
            {stepColumn && <Table.ColumnHeader textAlign="end">{t("foundRequest.table.actions")}</Table.ColumnHeader>}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {requests.map((r) => {
            const acts = rowActs(r);
            const code = teamOf(r)?.teamCode;

            return (
              <RowMenu key={r.id.toString()} title={menuTitle(r)} items={acts.items} testId={`found-request-row-menu-${r.id}`}>
                <Table.Row {...ROW_OPENS} onClick={() => onOpen(r)} data-testid={`found-request-${r.id}`}>
                  <Table.Cell fontWeight="bold">#{r.id.toString()}</Table.Cell>
                  <Table.Cell minW="12rem" maxW="20rem">
                    {product(r)}
                  </Table.Cell>
                  <Table.Cell minW="6.375rem" maxW="11rem" data-testid={`found-request-owner-${r.id}`}>
                    <Stack gap="1" align="start" minW="0">
                      <Span lineClamp={1}>{teamName(r)}</Span>
                      {code && (
                        <Badge colorPalette="gray" variant="subtle" data-testid={`found-request-owner-code-${r.id}`}>
                          {code}
                        </Badge>
                      )}
                    </Stack>
                  </Table.Cell>
                  <Table.Cell>
                    <RackPill label={r.rackCode} small testId={`found-request-rack-${r.id}`} />
                  </Table.Cell>
                  <Table.Cell whiteSpace="nowrap" data-testid={`found-request-units-${r.id}`}>
                    {t("foundRequest.table.units", { count: Number(r.stockCount) })}
                  </Table.Cell>
                  <Table.Cell maxW="18rem">
                    {showReason ? (
                      <Text fontSize="sm" lineClamp={2} title={r.rejectReason} data-testid={`found-request-reject-reason-${r.id}`}>
                        {r.rejectReason || "—"}
                      </Text>
                    ) : (
                      <FoundValue request={r} />
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <Stack gap="1" align="start">
                      <FoundRequestStatusBadge status={r.status} withdrawn={isWithdrawn(r)} />
                      <FoundSource request={r} withBlock={canApprove} />
                    </Stack>
                  </Table.Cell>
                  <Table.Cell data-testid={`found-request-reported-${r.id}`}>
                    {when(r.reportedAtUnix, t("foundRequest.table.by", { name: nameOf(r.reportedById) }), `found-request-reported-when-${r.id}`)}
                  </Table.Cell>
                  {showDecided && <Table.Cell>{decided(r)}</Table.Cell>}
                  {stepColumn && (
                    <Table.Cell textAlign="end">
                      <Flex align="center" justify="flex-end" gap="1">
                        {acts.step}
                        <RowMenuDots label={t("foundRequest.rowActions")} testId={`found-request-actions-${r.id}`} />
                      </Flex>
                    </Table.Cell>
                  )}
                </Table.Row>
              </RowMenu>
            );
          })}
        </Table.Body>
      </Table.Root>
      {picture}
    </Box>
  );
}
