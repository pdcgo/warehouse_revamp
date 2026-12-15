import { useState } from "react";
import type { MouseEvent } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Link, Stack, Table, Text } from "@chakra-ui/react";
import { Ban, Check, Wallet, X } from "lucide-react";

import { LiabilityPaymentStatus, type LiabilityPayment } from "../../gen/warehouse/liability/v1/liability_pb";
import { formatRupiah } from "../../lib/money";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { personName } from "../../lib/users";
import { ActorName } from "../../components/entity/ActorName";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { useActors } from "../users/queries";
import { PaymentProof } from "./PaymentProof";
import { PaymentDetailDialog } from "./PaymentDetailDialog";
import { statusKey, statusPalette } from "./paymentStatus";

/** Which side of a payment a list shows — *My Payment* (this team paid) or *Other Team Payment* (it was paid). */
export type PaymentSideTab = "mine" | "other";

/** The OTHER team on a payment, read from `teamId`'s side — the one a row names and opens. */
export function counterpartyOf(payment: LiabilityPayment, teamId: bigint): bigint {
  return payment.payerTeamId === teamId ? payment.creditorTeamId : payment.payerTeamId;
}

/**
 * Each part's test id, as a PREFIX — the payment's id is appended (`<row>-<id>`), except `list`, the container's own.
 * Two pages draw these rows and each keeps its own names: the team page the ones its specs already read
 * (`liability-detail-payment-<id>`, `-status-`, `-by-`, `liability-detail-reason-<id>`), Pembayaran `liability-payments-*`.
 */
export interface PaymentRowIds {
  list: string;
  row: string;
  status: string;
  by: string;
  reason: string;
  team: string;
  step: string;
  actions: string;
  menu: string;
  accept: string;
  reject: string;
  cancel: string;
}

/** Kewajiban ▸ Pembayaran's names. */
export const PAYMENTS_PAGE_IDS: PaymentRowIds = {
  list: "liability-payments-list",
  row: "liability-payments-row",
  status: "liability-payments-status",
  by: "liability-payments-by",
  reason: "liability-payments-reason",
  team: "liability-payments-team",
  step: "liability-payments-step",
  actions: "liability-payments-actions",
  menu: "liability-payments-row-menu",
  accept: "liability-payments-accept",
  reject: "liability-payments-reject",
  cancel: "liability-payments-cancel",
};

/**
 * The team page's names — the row, its status, who recorded it and a refusal's reason keep the ids they had; the acts
 * are new parts (the step and the ⋯'s items), so they carry new names, never the old inline buttons'.
 */
export const TEAM_PAGE_PAYMENT_IDS: PaymentRowIds = {
  list: "liability-detail-payments",
  row: "liability-detail-payment",
  status: "liability-detail-payment-status",
  by: "liability-detail-payment-by",
  reason: "liability-detail-reason",
  team: "liability-detail-payment-team",
  step: "liability-detail-payment-step",
  actions: "liability-detail-payment-actions",
  menu: "liability-detail-payment-menu",
  accept: "liability-detail-payment-accept",
  reject: "liability-detail-payment-reject",
  cancel: "liability-detail-payment-cancel",
};

export interface PaymentRowsProps {
  rows: LiabilityPayment[];
  /** The tab these rows are — *Other Team Payment* rows are the ones this team accepts or rejects. */
  tab: PaymentSideTab;
  /** The reading team — the side each row is read from, and the team the proof links are minted for. */
  teamId: bigint;
  /** What an empty tab says (an-empty-list-shows-a-hint). */
  emptyText: string;
  /**
   * The Team column — Pembayaran lists every team, so it names the other one on each row; the team page is one pair,
   * whose name is its heading, and draws none.
   */
  team?: {
    /** The other team's name, by id. */
    nameOf: (id: bigint) => string;
    /** Its kind, under the name — undefined while its lookup answers. */
    kindOf: (id: bigint) => string | undefined;
  };
  /** The reader may accept and reject (a monitor reads only). */
  mayDecide: boolean;
  /** The reader may take this team's own pending payment back — the paying SELLING team's Owner and Admin. */
  mayCancel: boolean;
  /** A screen at least 1440px wide: the row has room for its one step button beside its ⋯. */
  wide: boolean;
  phone: boolean;
  onAccept: (payment: LiabilityPayment) => void;
  onReject: (payment: LiabilityPayment) => void;
  onCancel: (payment: LiabilityPayment) => void;
  ids: PaymentRowIds;
}

// THE PAYMENT ROWS — ONE table for the two pages that list payments (owner A, liability-is-its-own-menu-of-three's
// accept: *"the team page's two payment tabs take the new page's rows … one table for both pages"*): Kewajiban ▸
// Pembayaran (every team, a Team column whose name links to the pair's team page) and the team page's *Pembayaran saya*
// / *Pembayaran tim* tabs (one pair).
//
// A ROW OPENS ITS PAYMENT'S POPUP, on both pages (owner, a-payment-opens-in-a-popup: *"use popup"*) — one popup, mounted
// here, so both pages draw the same one.
//
// The acts sit on the row (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): a pending payment
// another team recorded carries ONE step, *Terima* — this team's next step on it, drawn from 1440
// (a-rows-button-shows-only-from-1440) — and its ⋯ holds *Terima Pembayaran* and *Tolak Pembayaran*; this team's own
// pending payment holds *Batalkan Pembayaran* in the ⋯ (a selling team's Owner and Admin). The page opens the dialogs.
// A row with no act draws no ⋯. A phone reads each payment as a block (a-phone-reads-each-line-as-a-block).
export function PaymentRows({
  rows,
  tab,
  teamId,
  emptyText,
  team,
  mayDecide,
  mayCancel,
  wide,
  phone,
  onAccept,
  onReject,
  onCancel,
  ids,
}: PaymentRowsProps) {
  const { t } = useTranslation();
  // A PAYMENT'S POPUP — the payment shown is kept while it shuts, so it never empties on its way out.
  const [detail, setDetail] = useState<{ payment: LiabilityPayment | null; open: boolean }>({ payment: null, open: false });
  // WHO RECORDED EACH (the-team-balance-recorded-by-is-accepted) — named in one batch, the "by Root team" badge on an
  // override (`recorded_is_override`); 0 is a claim nobody was recorded for — a dash, and never a badge.
  const people = useActors(rows.map((p) => p.recordedBy)).data;
  const byOf = (p: LiabilityPayment) => ({
    name: p.recordedBy === 0n ? "—" : personName(people?.get(p.recordedBy.toString()), `#${p.recordedBy}`),
    isOverride: p.recordedIsOverride && p.recordedBy !== 0n,
  });

  // An empty tab says so with the list's hint, never a bare grey line (an-empty-list-shows-a-hint).
  if (rows.length === 0) {
    return <EmptyHint icon={Wallet} size="sm" title={emptyText} testId="liability-payments-empty" />;
  }

  const pending = (p: LiabilityPayment) => p.status === LiabilityPaymentStatus.RECORDED;
  // Accept and reject — only on what another team paid THIS one, the creditor; cancel — only on what this team paid.
  const decides = (p: LiabilityPayment) => tab === "other" && mayDecide && pending(p) && p.creditorTeamId === teamId;
  const cancels = (p: LiabilityPayment) => tab === "mine" && mayCancel && pending(p) && p.payerTeamId === teamId;

  const otherOf = (p: LiabilityPayment) => counterpartyOf(p, teamId);

  const itemsOf = (p: LiabilityPayment): (RowMenuItem | false)[] => [
    decides(p) && {
      id: "accept",
      label: t("liabilityDetail.confirmLabel"),
      icon: Check,
      testId: `${ids.accept}-${p.id}`,
      onSelect: () => onAccept(p),
    },
    decides(p) && {
      id: "reject",
      label: t("liabilityDetail.rejectLabel"),
      icon: X,
      testId: `${ids.reject}-${p.id}`,
      danger: true,
      onSelect: () => onReject(p),
    },
    cancels(p) && {
      id: "cancel",
      label: t("liabilityDetail.cancelConfirm"),
      icon: Ban,
      testId: `${ids.cancel}-${p.id}`,
      danger: true,
      onSelect: () => onCancel(p),
    },
  ];

  // The row's ONE step — Terima on a payment waiting for this team — from 1440 up and on a phone's block; between them
  // the ⋯ alone holds it.
  const stepOf = (p: LiabilityPayment) =>
    decides(p) && (wide || phone) ? (
      <RowStepButton
        icon={Check}
        label={t("liabilityDetail.confirm")}
        fullLabel={t("liabilityDetail.confirmLabel")}
        testId={`${ids.step}-${p.id}`}
        onClick={() => onAccept(p)}
      />
    ) : null;

  const menuTitle = (p: LiabilityPayment) =>
    team
      ? t("liabilityPayments.menuTitle", { amount: formatRupiah(p.amount), name: team.nameOf(otherOf(p)) })
      : formatRupiah(p.amount);

  const status = (p: LiabilityPayment) => (
    <Badge colorPalette={statusPalette(p.status)} data-testid={`${ids.status}-${p.id}`}>
      {t(statusKey(p.status))}
    </Badge>
  );

  // ⚠ THE REASON IS SHOWN ON BOTH SIDES, and to the payer above all: a refusal they cannot read is a debt they cannot fix.
  const reason = (p: LiabilityPayment) =>
    p.reason !== "" && (
      <Text fontSize="xs" color="error.fg" data-testid={`${ids.reason}-${p.id}`}>
        {p.reason}
      </Text>
    );

  // THE TEAM'S NAME — a LINK to the pair's team page, the row itself opening the payment's popup
  // (a-payment-opens-in-a-popup: *"the row's team name stays a link to the team page"*). Its click stops at the link, so
  // it never opens the popup too.
  const stop = (e: MouseEvent) => e.stopPropagation();
  const teamName = (p: LiabilityPayment, size?: string) => {
    if (!team) return null;
    const name = team.nameOf(otherOf(p));

    return (
      <Link asChild fontWeight="medium" fontSize={size} color="fg" maxW="full" display="block" truncate>
        <RouterLink
          to={`/liability/${otherOf(p)}`}
          title={t("liabilityPayments.detailOpenTeam", { name })}
          onClick={stop}
          data-testid={`${ids.team}-${p.id}`}
        >
          {name}
        </RouterLink>
      </Link>
    );
  };

  const teamCell = (p: LiabilityPayment) => {
    if (!team) return null;
    const kind = team.kindOf(otherOf(p));

    return (
      <Stack gap="0" minW="0">
        {teamName(p)}
        {kind && (
          <Text fontSize="xs" color="fg.subtle">
            {kind}
          </Text>
        )}
      </Stack>
    );
  };

  // A ROW'S CLICK — its payment's popup, on both pages.
  const open = (p: LiabilityPayment) => setDetail({ payment: p, open: true });

  // THE POPUP — mounted BESIDE the rows, never inside one: a click in the portalled popup would bubble to the row's own
  // click and open it again (CLAUDE.md, a row's dialogs). Its acts are the row's, by the same rules.
  const shown = detail.payment;
  const popupLayer = (
    <PaymentDetailDialog
      open={detail.open}
      payment={shown}
      onClose={() => setDetail((d) => ({ ...d, open: false }))}
      teamId={teamId}
      counterpartyName={shown && team ? team.nameOf(otherOf(shown)) : undefined}
      acts={
        shown
          ? {
              accept: decides(shown) ? () => onAccept(shown) : undefined,
              reject: decides(shown) ? () => onReject(shown) : undefined,
              cancel: cancels(shown) ? () => onCancel(shown) : undefined,
            }
          : {}
      }
      sheet={phone}
    />
  );

  if (phone) {
    // ONE BLOCK PER PAYMENT: the amount and its status, the team, when and the note, who recorded it, the proof — and the
    // step and the ⋯ (a bottom sheet) at its foot.
    return (
      <>
        <Stack gap="0" data-testid={ids.list} data-layout="blocks">
          {rows.map((p) => (
            <Box
              key={p.id.toString()}
              py="2.5"
              px="1"
              borderBottomWidth="1px"
              borderColor="border.muted"
              cursor="pointer"
              _active={{ bg: "bg.muted" }}
              data-testid={`${ids.row}-${p.id}`}
              onClick={() => open(p)}
            >
              <Flex justify="space-between" align="center" gap="3">
                <Text fontSize="sm" fontWeight="bold" whiteSpace="nowrap">
                  {formatRupiah(p.amount)}
                </Text>
                {status(p)}
              </Flex>
              {team && <Box mt="0.5">{teamName(p, "sm")}</Box>}
              <Text fontSize="xs" color="fg.muted" mt="0.5" lineClamp={1} title={formatUnixDateTimeShortHover(p.createdAtUnix)}>
                {formatUnixDateTimeShort(p.createdAtUnix)}
                {p.note ? ` · ${p.note}` : ""}
              </Text>
              <Text fontSize="xs" color="fg.muted" mt="0.5" data-testid={`${ids.by}-${p.id}`}>
                <ActorName name={t("liabilityDetail.recordedBy", { name: byOf(p).name })} isOverride={byOf(p).isOverride} size="xs" />
              </Text>
              {reason(p)}
              <Flex justify="space-between" align="center" gap="2" mt="1.5" wrap="wrap" onClick={(e) => e.stopPropagation()}>
                <PaymentProof teamId={teamId} documentIds={p.documentIds} />
                <Flex gap="2" align="center">
                  {stepOf(p)}
                  <RowMenuButton
                    title={menuTitle(p)}
                    items={itemsOf(p)}
                    label={t("liabilityPayments.rowActions")}
                    testId={`${ids.actions}-${p.id}`}
                    menuTestId={`${ids.menu}-${p.id}`}
                  />
                </Flex>
              </Flex>
            </Box>
          ))}
        </Stack>
        {popupLayer}
      </>
    );
  }

  return (
    <>
      {/* The table scrolls inside its own box, never the page. */}
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid={ids.list}>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("liabilityPayments.colRecorded")}</Table.ColumnHeader>
              {team && <Table.ColumnHeader>{t("liabilityPayments.colTeam")}</Table.ColumnHeader>}
              <Table.ColumnHeader textAlign="end">{t("liabilityDetail.colAmount")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("liabilityDetail.colNote")}</Table.ColumnHeader>
              {/* §Payment Flow's middle step — *"Team B check manually"* — needs something to look at. */}
              <Table.ColumnHeader>{t("liabilityDetail.colProof")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("liabilityDetail.colStatus")}</Table.ColumnHeader>
              <Table.ColumnHeader />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.map((p) => (
              <RowMenu key={p.id.toString()} title={menuTitle(p)} items={itemsOf(p)} testId={`${ids.menu}-${p.id}`}>
                <Table.Row
                  cursor="pointer"
                  data-testid={`${ids.row}-${p.id}`}
                  onClick={() => open(p)}
                >
                  {/* WHEN, AND WHO RECORDED IT — one column (the found-request list's *Dilaporkan* shape): the date leads, the
                      person under it, so the note keeps a readable width beside the open sidebar of a 1024 screen. */}
                  <Table.Cell>
                    <Stack gap="0" align="flex-start">
                      <Text whiteSpace="nowrap" title={formatUnixDateTimeShortHover(p.createdAtUnix)}>
                        {formatUnixDateTimeShort(p.createdAtUnix)}
                      </Text>
                      <Box fontSize="xs" color="fg.muted" data-testid={`${ids.by}-${p.id}`}>
                        <ActorName name={byOf(p).name} isOverride={byOf(p).isOverride} size="xs" />
                      </Box>
                    </Stack>
                  </Table.Cell>
                  {team && <Table.Cell maxW="14rem">{teamCell(p)}</Table.Cell>}
                  <Table.Cell textAlign="end" whiteSpace="nowrap" fontWeight="medium">
                    {formatRupiah(p.amount)}
                  </Table.Cell>
                  <Table.Cell color="fg.muted" minW="8rem">
                    <Stack gap="0">
                      <Text>{p.note || "—"}</Text>
                      {reason(p)}
                    </Stack>
                  </Table.Cell>
                  <Table.Cell onClick={(e) => e.stopPropagation()}>
                    <PaymentProof teamId={teamId} documentIds={p.documentIds} />
                  </Table.Cell>
                  <Table.Cell>{status(p)}</Table.Cell>
                  <Table.Cell>
                    <Flex align="center" justify="flex-end" gap="2">
                      {stepOf(p)}
                      <RowMenuDots label={t("liabilityPayments.rowActions")} testId={`${ids.actions}-${p.id}`} />
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              </RowMenu>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
      {popupLayer}
    </>
  );
}
