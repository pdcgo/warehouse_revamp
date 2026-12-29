import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Badge,
  Box,
  Button,
  CloseButton,
  Drawer,
  Field,
  Flex,
  HStack,
  Icon,
  Menu,
  Portal,
  Span,
  Stack,
  Text,
  Textarea,
  Timeline,
} from "@chakra-ui/react";
import {
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  HandCoins,
  ListPlus,
  ListX,
  PackagePlus,
  TagsIcon,
  TriangleAlert,
  Truck,
  Undo2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockResolutionType } from "../../gen/warehouse/inventory/v1/restock_resolution_pb";
import { useCanWrite } from "../team/TeamContext";
import { useActors } from "../users/queries";
import { useFinancialAccountsByIds } from "../financialAccount/queries";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useCustomShipment } from "../customShipment/queries";
import { CustomShipmentStatusBadge } from "../customShipment/CustomShipmentBadges";
import { customShipmentPath } from "../customShipment/customShipments";
import { PROBLEM_TAG_NAMES, brokenTotal, tagsOfRequest } from "../restock/restockTags";
import { RestockTagChip } from "../restock/RestockTagChips";
import { RestockIdentityCard } from "../restock/RestockIdentityCard";
import { AccountCard } from "../financialAccount/AccountCard";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { LIFTS } from "../../lib/motion";
import { CopyText } from "../../components/chrome/CopyText";
import { BrandLogo, courierLogo } from "../../components/badges/BrandLogo";
import type { FinancialAccount } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { personName } from "../../lib/users";
import type { InboundParcel, ResolutionType, RestockResolution } from "./resolutions";
import {
  INBOUND_STATUS_KEYS,
  RETURN_FORM_PATH,
  TYPE_KEYS,
  goodOf,
  inboundParcelPath,
  reshippingFormPath,
  resolutionsOf,
  settlementOf,
  shortOf,
  typesFor,
  unitsOf,
} from "./resolutions";
import { useInboundParcelsById, useRecordResolution, useSettleRestock } from "./queries";
import { useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";
import { TimelineHead, useWideTimeline } from "../../components/chrome/TimelineHead";
import { CENTRED, LAST_GAP, StepLines } from "../restock/RestockTimeline";
import { isCreatedBatch } from "../restock/createBatchRules";
import { type DateOrder, inDateOrder } from "../../components/chrome/DateSortToggle";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";

const MAX_NOTE = 200;

const TYPE_LOOK: Record<ResolutionType, { icon: LucideIcon; palette: string; slug: string }> = {
  REFUND: { icon: HandCoins, palette: "green", slug: "refund" },
  RETURN: { icon: Undo2, palette: "orange", slug: "return" },
  RESHIPPING: { icon: Truck, palette: "blue", slug: "reshipping" },
};

/** The resolution's type, as a badge — categorical colour, its own icon. */
export function ResolutionTypeBadge({ type }: { type: ResolutionType }) {
  const { t } = useTranslation();
  const look = TYPE_LOOK[type];

  return (
    <Badge variant="subtle" colorPalette={look.palette} flexShrink={0} data-testid={`resolution-type-${look.slug}`}>
      <HStack gap="1">
        <Icon as={look.icon} boxSize="3" />
        {t(TYPE_KEYS[type])}
      </HStack>
    </Badge>
  );
}

/** An inbound parcel's step, in the restock's words (Dalam Perjalanan · Tiba · Diterima · Hilang). */
export function InboundStatusBadge({ status, plain = false }: { status: InboundParcel["status"]; /** A copy of the page's badge — no test id. */ plain?: boolean }) {
  const { t } = useTranslation();
  const palette = { ON_THE_WAY: "blue", ARRIVED: "orange", RECEIVED: "green", LOST: "red" }[status];

  return (
    <Badge colorPalette={palette} flexShrink={0} data-testid={plain ? undefined : `inbound-status-${status.toLowerCase()}`}>
      {t(INBOUND_STATUS_KEYS[status])}
    </Badge>
  );
}

// THE RESOLUSI SECTION — a problem restock's settlement, the selling team's (a-restock-problem-is-settled-by-resolution-rows):
//
//   Resolusi                                       [Catat Resolusi ▾] [✓ Tandai Selesai]
//   [Refund]      Rp 65.000 ke BCA Operasional                       ← the money back, and where it went
//                 Supplier transfer untuk 1 karung yang kurang       ← the note
//                 18 Nov 10:12 · Ani Rahayu
//   ─────
//   [Kirim Ulang] Kiriman ulang #901 [Dalam Perjalanan] · 2 pcs · JNE ← the inbound parcel it created, its step
//
// No units on a row (🔄 B): the restock is settled when the seller says so, and then its problem tags come off. A SETTLED
// restock keeps *Catat Resolusi* (🔄 A, unlike the prototype's draw: a late refund still reaches its account) and stays
// settled; only *Tandai Selesai* goes (the server refuses a second settle).
//
// A CREATED BATCH (the-selling-owner-creates-a-batch) records no resolution — it paid nobody, so there is no refund,
// return or reshipping to get, and the server refuses one (restock_is_created_batch): *Catat Resolusi* is not drawn, nor
// the empty line that invites one (⚠ my spec). *Tandai Selesai* stays — the server settles it as a restock.
export function ResolutionSection({
  request,
  teamId,
  order = "newest",
}: {
  request: RestockRequest;
  teamId: bigint;
  /** The rows' date order — the newest first unless the page's toggle turns it over (DateSortToggle). */
  order?: DateOrder;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const writable = useCanWrite();
  const settle = useSettleRestock();
  const [dialog, setDialog] = useState<"" | "refund" | "settle">("");
  // ON A PHONE CATAT RESOLUSI OPENS ITS TYPES FROM THE BOTTOM (owner, 2026-12-21) — every act on a phone is a drawer.
  const [sheet, setSheet] = useState(false);

  const rows = resolutionsOf(request);
  const settled = settlementOf(request);
  const lost = request.status === RestockRequestStatus.LOST;
  // Catat Resolusi is offered on everything but a created batch, which the server refuses it on.
  const records = !isCreatedBatch(request);
  const actors = useActors([...rows.map((r) => r.createdByUserId), settled?.settledByUserId ?? 0n]);
  const accounts = useFinancialAccountsByIds(teamId, rows.map((r) => r.financeAccountId));
  const parcels = useInboundParcelsById(
    teamId,
    rows.filter((r) => r.type === "RESHIPPING" && r.customShipmentId > 0n).map((r) => r.customShipmentId),
  );
  const nameOf = (id: bigint) => personName(actors.data?.get(id.toString()), t("restock.table.userRef", { id: id.toString() }));
  // A RETURN sends the broken units back (the outbound reship parcel, which carries only those) — a restock with none has
  // nothing to send; a lost one never takes it.
  const returnable = brokenTotal(request) > 0n;

  function pick(type: ResolutionType) {
    if (type === "REFUND") return setDialog("refund");
    const state = fromHere(location);
    if (type === "RETURN") return navigate(RETURN_FORM_PATH, { state: { ...state, resolutionReturn: { restockId: request.id.toString() } } });
    navigate(reshippingFormPath(request.id), { state });
  }

  const open = rows.filter((r) => r.type === "RESHIPPING" && parcels.get(r.customShipmentId.toString())?.status === "ON_THE_WAY").length;

  async function confirmSettle() {
    try {
      await settle.mutateAsync({ teamId: request.requestingTeamId, requestId: request.id });
      toaster.create({ type: "success", title: t("restockResolution.toast.settled") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restockResolution.toast.failed"), description: rpcError(err) });
    }
  }

  // By date, the newest first unless the page's toggle turns it over (owner, 2026-12-21).
  const ordered = inDateOrder(
    [...rows].sort((x, y) => (x.createdAtUnix === y.createdAtUnix ? Number(x.id - y.id) : Number(x.createdAtUnix - y.createdAtUnix))),
    order,
  );
  const [measure, wide] = useWideTimeline<HTMLDivElement>();

  // Closing, the record menu lets go of the focus — a dialog an item opens gives it back to Record Resolution (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  return (
    <Stack gap="card" flex={isMobile ? "1" : undefined} minW="0" data-testid="resolution-section">

      {settled && (
        // ONE LINE (owner, 2026-12-21, the-settled-mark-is-one-line): the check and *Selesai* in the success tone, who and
        // when after them; what settling did is the line's hover.
        <Flex
          align="center"
          gap="2"
          wrap="wrap"
          px="3"
          py="2"
          rounded="l2"
          bg="success.subtle"
          fontSize="sm"
          title={t(lost ? "restockResolution.settled.bodyLost" : "restockResolution.settled.body", {
            name: nameOf(settled.settledByUserId),
            when: formatUnixDateTimeShort(settled.settledAtUnix),
          })}
          data-testid="resolution-settled"
        >
          <Icon as={CircleCheck} boxSize="4" color="success.fg" flexShrink={0} />
          <Text fontWeight="bold" color="success.fg">
            {t("restockResolution.settled.title")}
          </Text>
          <Text color="fg.muted" minW="0" title={formatUnixDateTimeShortHover(settled.settledAtUnix)}>
            {t("restockResolution.settled.line", {
              name: nameOf(settled.settledByUserId),
              when: formatUnixDateTimeShort(settled.settledAtUnix),
            })}
          </Text>
        </Flex>
      )}

      {rows.length === 0 ? (
        records && (
          <Text fontSize="sm" color="fg.muted" data-testid="resolution-empty">
            {t(lost ? "restockResolution.emptyLost" : "restockResolution.empty")}
          </Text>
        )
      ) : (
        // A TIMELINE, AS THE NOTES ARE (owner, 2026-12-21, the-resolutions-are-a-timeline-over-their-buttons): each step its
        // type's icon, its date and who recorded it (TimelineHead), then a grey card with what it was — in the date order
        // the section's toggle picks.
        <Box ref={measure} minW="0">
          <Timeline.Root size="lg" variant="subtle" css={LAST_GAP} data-testid="resolution-rows">
            {ordered.map((row, i) => (
              <ResolutionRow
                key={row.id.toString()}
                row={row}
                teamId={teamId}
                parcel={parcels.get(row.customShipmentId.toString())}
                account={accounts.data?.get(row.financeAccountId.toString())}
                actor={actors.data?.get(row.createdByUserId.toString())}
                first={i === 0}
                last={i === ordered.length - 1}
                wide={wide}
              />
            ))}
          </Timeline.Root>
        </Box>
      )}

      {/* THE BUTTONS UNDER THE LIST, the page's size (owner, 2026-12-21). ON A PHONE, at the foot of the screen, two
          halves named in a word — *Catat* and *Selesai* (owner, 2026-12-21). */}
      {writable && isMobile && (records || !settled) && (
        <PhoneFoot testId="resolution-foot">
          <HStack gap="2" data-testid="resolution-actions">
            {records && (
              <Button size="md" colorPalette="brand" flex="1" data-testid="resolution-record" onClick={() => setSheet(true)}>
                <Icon as={PackagePlus} boxSize="4" />
                {t("restockResolution.recordShort")}
              </Button>
            )}
            {!settled && (
              <Button size="md" variant="outline" flex="1" data-testid="resolution-settle" onClick={() => setDialog("settle")}>
                <Icon as={BadgeCheck} boxSize="4" />
                {t("restockResolution.settleShort")}
              </Button>
            )}
          </HStack>
        </PhoneFoot>
      )}
      {writable && !isMobile && (records || !settled) && (
        <Flex gap="2" wrap="wrap" justify="flex-end" data-testid="resolution-actions">
          {records && (
            <Menu.Root onOpenChange={letGo.onOpenChange}>
              <Menu.Trigger asChild>
                <Button size="md" colorPalette="brand" data-testid="resolution-record">
                  <Icon as={PackagePlus} boxSize="4" />
                  {t("restockResolution.record")}
                  <Icon as={ChevronDown} boxSize="3.5" />
                </Button>
              </Menu.Trigger>
              <Portal>
                <Menu.Positioner>
                  {/* As narrow as its words allow — each hint wraps under its name (owner, 2026-12-21). */}
                  <Menu.Content ref={letGo.contentRef} maxW="18rem" data-testid="resolution-record-menu">
                    {typesFor(lost).map((type) => {
                      const disabled = type === "RETURN" && !returnable;
                      return (
                        <Menu.Item
                          key={type}
                          value={type}
                          disabled={disabled}
                          data-testid={`resolution-record-${TYPE_LOOK[type].slug}`}
                          onSelect={disabled ? undefined : () => pick(type)}
                        >
                          <RecordOption type={type} disabled={disabled} />
                        </Menu.Item>
                      );
                    })}
                  </Menu.Content>
                </Menu.Positioner>
              </Portal>
            </Menu.Root>
          )}
          {!settled && (
            <Button size="md" variant="outline" data-testid="resolution-settle" onClick={() => setDialog("settle")}>
              <Icon as={BadgeCheck} boxSize="4" />
              {t("restockResolution.settle")}
            </Button>
          )}
        </Flex>
      )}

      {isMobile && records && (
        <Drawer.Root open={sheet} onOpenChange={(e) => setSheet(e.open)} placement="bottom" lazyMount unmountOnExit>
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content roundedTop="l3" data-testid="resolution-record-menu">
                <Drawer.Header>
                  <Drawer.Title>{t("restockResolution.record")}</Drawer.Title>
                </Drawer.Header>
                <Drawer.CloseTrigger asChild>
                  <CloseButton size="sm" />
                </Drawer.CloseTrigger>
                <Drawer.Body pt="0">
                  <Stack gap="0">
                    {typesFor(lost).map((type) => {
                      const disabled = type === "RETURN" && !returnable;
                      return (
                        <Button
                          key={type}
                          variant="ghost"
                          justifyContent="flex-start"
                          textAlign="start"
                          w="full"
                          h="auto"
                          minH="11"
                          px="2"
                          py="2"
                          gap="3"
                          disabled={disabled}
                          data-testid={`resolution-record-${TYPE_LOOK[type].slug}`}
                          onClick={() => {
                            if (disabled) return;
                            setSheet(false);
                            pick(type);
                          }}
                        >
                          <RecordOption type={type} disabled={disabled} />
                        </Button>
                      );
                    })}
                  </Stack>
                </Drawer.Body>
              </Drawer.Content>
            </Drawer.Positioner>
          </Portal>
        </Drawer.Root>
      )}

      {dialog === "refund" && <RefundDialog request={request} teamId={teamId} onClose={() => setDialog("")} />}
      {dialog === "settle" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setDialog("")}
          destructive={false}
          sheetOnPhone
          title={t("restockResolution.settleDialog.title", { id: request.id.toString() })}
          confirmLabel={t("restockResolution.settle")}
          dismissLabel={t("common.cancel")}
          onConfirm={confirmSettle}
        >
          <SettleBody request={request} rows={rows} onTheWay={open} lost={lost} />
        </ConfirmDialog>
      )}
    </Stack>
  );
}

// TANDAI SELESAI, AS THE OTHER ACTS' DIALOGS (owner, 2026-12-21, the-settle-dialog-says-what-it-does): the restock's card,
// what was recorded, then what settling does — each a line with its icon — and a grey warning when nothing is recorded or a
// reshipping is still on its way.
//
//   ╭ ▤ JNE0123456789 ⧉                    [Diterima] ╮
//   Resolusi tercatat
//   ┌ [Refund] ×1 · Rp 65.000                         ┐
//   └ [Kirim Ulang] ×1                                ┘
//   Yang terjadi
//   🏷 Tag dilepas  [🔒 Barang kurang] [🔒 Barang rusak]
//   ☰ Restok keluar dari daftar masalah
//   ＋ Resolusi berikutnya masih bisa dicatat
//   ⚠ 1 kiriman ulang masih dalam perjalanan · Gudang tetap menerimanya saat tiba.
function SettleBody({
  request,
  rows,
  onTheWay,
  lost,
}: {
  request: RestockRequest;
  rows: RestockResolution[];
  onTheWay: number;
  lost: boolean;
}) {
  const { t } = useTranslation();
  const problemNames: string[] = Object.values(PROBLEM_TAG_NAMES);
  const problemTags = tagsOfRequest(request).filter((tag) => tag.type === "SYSTEM" && problemNames.includes(tag.name));
  const kinds = typesFor(lost)
    .map((type) => {
      const of = rows.filter((row) => row.type === type);
      return { type, count: of.length, refund: of.reduce((sum, row) => sum + (row.refundAmount ?? 0), 0) };
    })
    .filter((kind) => kind.count > 0);

  return (
    <Stack gap="field" data-testid="resolution-settle-notes">
      <RestockIdentityCard request={request} testId="resolution-settle-identity" />

      {kinds.length === 0 ? (
        <SettleWarning
          title={t("restockResolution.settleDialog.noneTitle")}
          line={t("restockResolution.settleDialog.noneLine")}
          testId="resolution-settle-none"
        />
      ) : (
        <Stack gap="1.5" fontSize="sm" data-testid="resolution-settle-recorded">
          <Text fontWeight="bold">{t("restockResolution.settleDialog.recorded")}</Text>
          <Stack gap="1.5" bg="bg.muted" rounded="l2" px="3" py="2">
            {kinds.map((kind) => (
              <Flex key={kind.type} align="center" gap="2" wrap="wrap" data-testid={`resolution-settle-kind-${TYPE_LOOK[kind.type].slug}`}>
                <ResolutionTypeBadge type={kind.type} />
                <Text color="fg.muted">×{kind.count}</Text>
                {kind.type === "REFUND" && <Text fontWeight="bold">{formatRupiahNumber(kind.refund)}</Text>}
              </Flex>
            ))}
          </Stack>
        </Stack>
      )}

      <Stack gap="2" fontSize="sm" data-testid="resolution-settle-effects">
        <Text fontWeight="bold">{t("restockResolution.settleDialog.effects")}</Text>
        {problemTags.length > 0 && (
          <Flex align="center" gap="2" wrap="wrap" data-testid="resolution-settle-tags">
            <Icon as={TagsIcon} boxSize="4" color="fg.muted" flexShrink={0} />
            <Text>{t("restockResolution.settleDialog.tagsOff")}</Text>
            {problemTags.map((tag) => (
              <RestockTagChip key={tag.id.toString()} tag={tag} testId={`resolution-settle-tag-${tag.id}`} />
            ))}
          </Flex>
        )}
        <Flex align="center" gap="2">
          <Icon as={ListX} boxSize="4" color="fg.muted" flexShrink={0} />
          <Text>{t(lost ? "restockResolution.settleDialog.leavesLost" : "restockResolution.settleDialog.leavesProblems")}</Text>
        </Flex>
        <Flex align="center" gap="2">
          <Icon as={ListPlus} boxSize="4" color="fg.muted" flexShrink={0} />
          <Text>{t("restockResolution.settleDialog.stillRecord")}</Text>
        </Flex>
      </Stack>

      {onTheWay > 0 && (
        <SettleWarning
          title={t("restockResolution.settleDialog.onTheWayTitle", { count: onTheWay })}
          line={t("restockResolution.settleDialog.onTheWayLine", { count: onTheWay })}
          testId="resolution-settle-open"
        />
      )}
    </Stack>
  );
}

/** A warning on a grey ground, as Batalkan Restok's (a-restock-cancel-warns-it-cannot-be-undone). */
function SettleWarning({ title, line, testId }: { title: string; line: string; testId: string }) {
  return (
    <Alert.Root status="warning" bg="bg.muted" color="fg" data-testid={testId}>
      <Alert.Indicator color="warning.fg">
        <Icon as={TriangleAlert} />
      </Alert.Indicator>
      <Alert.Content>
        <Alert.Title fontWeight="bold">{title}</Alert.Title>
        <Alert.Description color="fg.muted">{line}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  );
}

/** A type to record — its icon, its name, what it does (or why it cannot), and the chevron to its next step. */
function RecordOption({ type, disabled }: { type: ResolutionType; disabled: boolean }) {
  const { t } = useTranslation();
  const slug = TYPE_LOOK[type].slug;

  return (
    <>
      <Icon as={TYPE_LOOK[type].icon} boxSize="4" flexShrink={0} />
      <Stack gap="0" flex="1" minW="0">
        <Span>{t(`restockResolution.menu.${slug}`)}</Span>
        <Span fontSize="xs" color="fg.muted" fontWeight="normal" whiteSpace="normal">
          {disabled ? t("restockResolution.menu.returnNone") : t(`restockResolution.menu.${slug}Hint`)}
        </Span>
      </Stack>
      {/* Each opens its next step — a form, or the refund's dialog (owner, 2026-12-21). */}
      <Icon as={ChevronRight} boxSize="4" color="fg.muted" flexShrink={0} />
    </>
  );
}

function ResolutionRow({
  row,
  teamId,
  parcel,
  account,
  actor,
  first,
  last,
  wide,
}: {
  row: RestockResolution;
  teamId: bigint;
  parcel?: InboundParcel;
  account?: FinancialAccount;
  actor?: PublicUser;
  first: boolean;
  last: boolean;
  wide: boolean;
}) {
  const { t } = useTranslation();
  const testId = `resolution-row-${row.id}`;

  return (
    <Timeline.Item data-testid={testId} data-type={row.type}>
      <Timeline.Connector {...CENTRED}>
        <StepLines first={first} last={last} />
        <Timeline.Indicator color="fg.muted">
          <Icon as={TYPE_LOOK[row.type].icon} boxSize="4" />
        </Timeline.Indicator>
      </Timeline.Connector>
      <Timeline.Content flex="1" minW="0">
        <Stack gap="1.5" minW="0">
          {/* When, and who recorded it — the person's card in a popover; the "by Root team" badge on an override. */}
          <TimelineHead
            at={row.createdAtUnix}
            user={actor}
            name={actor ? undefined : t("restock.table.userRef", { id: row.createdByUserId.toString() })}
            isOverride={row.createdByIsOverride}
            wide={wide}
            testId={`${testId}-when`}
          />
          {/* THE GREY CARD: its type, the note, then what it moved as an identity card UNDER the note, still in the grey
              (owner, 2026-12-21, a-timelines-transaction-is-an-identity-card-under-its-note). */}
          <Stack gap="2" bg="bg.muted" rounded="l2" px="3" py="2" minW="0" data-testid={`${testId}-card`}>
            <Box alignSelf="flex-start">
              <ResolutionTypeBadge type={row.type} />
            </Box>
            {row.note !== "" && (
              <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-note`}>
                {row.note}
              </Text>
            )}
            <ResolutionTransaction row={row} teamId={teamId} parcel={parcel} account={account} testId={testId} />
          </Stack>
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}

/**
 * WHAT A RESOLUTION MOVED, AS AN IDENTITY CARD (owner, 2026-12-21, a-timelines-transaction-is-an-identity-card-under-its-note)
 * — white, inside its step's grey card, under the note: a REFUND's account and the amount that went into it; a RETURN's
 * outbound parcel; a RESHIPPING's inbound parcel — each its icon in a tile, its number (a link to it) and its step, then
 * what is in it. A refund the reader may not see the money of (a warehouse — a-warehouse-sees-no-seller-money) draws none.
 */
export function ResolutionTransaction({
  row,
  teamId,
  parcel,
  account,
  testId,
}: {
  row: RestockResolution;
  teamId: bigint | undefined;
  /** A RESHIPPING's inbound parcel, once read. */
  parcel?: InboundParcel;
  /** A REFUND's account, once read. */
  account?: FinancialAccount | null;
  /** The row's test id — the card's are under it. */
  testId: string;
}) {
  const { t } = useTranslation();

  if (row.type === "REFUND") {
    if (row.refundAmount === undefined) return null;

    return (
      <AccountCard
        account={account}
        name={account?.name ?? t("restock.detail.accountRef", { id: row.financeAccountId.toString() })}
        ground="bg"
        trailing={
          <Text fontWeight="bold" whiteSpace="nowrap" data-testid={`${testId}-refund-amount`}>
            {formatRupiahNumber(row.refundAmount)}
          </Text>
        }
        testId={`${testId}-refund`}
        nameTestId={`${testId}-refund-account`}
      />
    );
  }

  if (row.customShipmentId === 0n) return null;
  if (row.type === "RETURN") return <ReturnParcelCard id={row.customShipmentId} teamId={teamId} testId={`${testId}-parcel`} />;

  return <InboundParcelCard id={row.customShipmentId} parcel={parcel} testId={`${testId}-parcel`} />;
}

/**
 * The identity card's frame — the image in its tile, the number with its step beside it, the facts under them as
 * badges. With `onOpen` THE WHOLE CARD OPENS IT (owner, 2026-12-21): a click or Enter anywhere on it, the hand, a chevron
 * at its end; a badge's copy is its own click and opens nothing. On a phone the grey badges (`facts`) leave the column
 * and sit UNDER the image and the content, across the card (owner, 2026-12-22).
 */
function TransactionCard({
  image,
  title,
  trailing,
  facts,
  children,
  onOpen,
  testId,
}: {
  /** What stands for it in the tile — the courier's logo, else an icon. */
  image: ReactNode;
  title: ReactNode;
  trailing?: ReactNode;
  /** Its grey badges — in the column on a desktop, under the whole row on a phone. */
  facts?: ReactNode;
  children?: ReactNode;
  onOpen?: () => void;
  testId: string;
}) {
  const isMobile = useIsMobile();
  return (
    <Stack
      gap="2"
      bg="bg"
      borderWidth="1px"
      borderColor="border"
      borderRadius="l2"
      px="3"
      py="2.5"
      minW="0"
      {...(onOpen && {
        role: "link",
        tabIndex: 0,
        // A CARD THAT OPENS SOMETHING LIFTS under a pointer (LIFTS; owner, 2026-12-21) — it keeps its white ground, which
        // the grey around it would swallow, and its border darkens.
        ...LIFTS,
        transitionProperty: "border-color, translate, box-shadow, scale",
        _hover: { translate: "0 -2px", shadow: "md", borderColor: "border.emphasized" },
        _active: { translate: "0", scale: "0.99", shadow: "sm" },
        onClick: onOpen,
        // Enter on the card itself — never one bubbling up from its copy button.
        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.key === "Enter" && e.target === e.currentTarget) onOpen();
        },
      })}
      data-testid={testId}
    >
      <Flex align="center" gap="3" minW="0">
        <Flex boxSize="9" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted">
          {image}
        </Flex>
        <Stack gap="1.5" minW="0" flex="1">
          {/* The step right beside the number (owner, 2026-12-21). */}
          <Flex align="center" gap="2" minW="0" wrap="wrap">
            <Box minW="0">{title}</Box>
            {trailing}
          </Flex>
          {!isMobile && facts}
          {children}
        </Stack>
        {onOpen && <Icon as={ChevronRight} boxSize="4" color="fg.muted" flexShrink={0} />}
      </Flex>
      {isMobile && facts}
    </Stack>
  );
}

/** The courier's logo as a card's image (a-marketplace-and-a-courier-carry-their-logo), else the given icon. */
function CourierImage({ code, fallback }: { code?: string; fallback: LucideIcon }) {
  return code && courierLogo(code) ? <BrandLogo courier={code} /> : <Icon as={fallback} boxSize="4.5" aria-hidden />;
}

/** A parcel's facts as grey badges — how many, the courier, the resi (copied on a click). */
function ParcelBadges({ units, courier, resi, testId }: { units?: bigint; courier?: string; resi?: string; testId: string }) {
  const { t } = useTranslation();
  if (units === undefined && !courier && !resi) return null;

  return (
    <Flex gap="1.5" wrap="wrap" minW="0" data-testid={`${testId}-facts`}>
      {units !== undefined && (
        <Badge colorPalette="gray" variant="subtle" data-testid={`${testId}-units`}>
          {t("restockResolution.row.pcs", { count: Number(units) })}
        </Badge>
      )}
      {courier && (
        <Badge colorPalette="gray" variant="subtle" data-testid={`${testId}-courier`}>
          {courier}
        </Badge>
      )}
      {resi && (
        <Badge colorPalette="gray" variant="subtle" maxW="full" minW="0" data-testid={`${testId}-resi`}>
          <CopyText value={resi} mono fontSize="xs" maxW="full" testId={`${testId}-resi-copy`} />
        </Badge>
      )}
    </Flex>
  );
}

/** A RETURN's parcel — the live outbound one, read from Kirim Paket: its number, its step, what is in it; a click opens it. */
function ReturnParcelCard({ id, teamId, testId }: { id: bigint; teamId: bigint | undefined; testId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const parcel = useCustomShipment({ teamId, id });
  const data = parcel.data;
  const couriers = useShipmentChannelsByIds(data && data.shipmentChannelId > 0n ? [data.shipmentChannelId] : []);
  const channel = data ? couriers.data?.get(data.shipmentChannelId.toString()) : undefined;

  return (
    <TransactionCard
      image={<CourierImage code={channel?.code} fallback={Undo2} />}
      testId={testId}
      onOpen={() => navigate(customShipmentPath(id))}
      title={
        <Text fontSize="sm" fontWeight="bold" truncate data-testid={`${testId}-link`}>
          {t("restockResolution.row.returnParcel", { id: id.toString() })}
        </Text>
      }
      trailing={data && <CustomShipmentStatusBadge status={data.status} />}
      facts={
        data && (
          <ParcelBadges
            units={data.items.reduce((sum, i) => sum + i.quantity, 0n)}
            courier={channel?.name}
            resi={data.resi}
            testId={testId}
          />
        )
      }
    />
  );
}

/** A RESHIPPING's inbound parcel — its number, its step, what is in it and how it travels, Terima's count; a click opens it. */
function InboundParcelCard({ id, parcel, testId }: { id: bigint; parcel?: InboundParcel; testId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const couriers = useShipmentChannelsByIds(parcel ? [parcel.shipmentChannelId] : []);
  const channel = parcel ? couriers.data?.get(parcel.shipmentChannelId.toString()) : undefined;

  return (
    <TransactionCard
      image={<CourierImage code={channel?.code} fallback={Truck} />}
      testId={testId}
      onOpen={() => navigate(inboundParcelPath(id))}
      title={
        <Text fontSize="sm" fontWeight="bold" truncate data-testid={`${testId}-link`}>
          {t("restockResolution.row.inboundParcel", { id: id.toString() })}
        </Text>
      }
      trailing={parcel && <InboundStatusBadge status={parcel.status} />}
      facts={parcel && <ParcelBadges units={unitsOf(parcel)} courier={channel?.name} resi={parcel.resi} testId={testId} />}
    >
      <InboundOutcome parcel={parcel} testId={`${testId}-outcome`} />
    </TransactionCard>
  );
}

/** What Terima counted, once it has — broken or short units said in the warning tone: they reopen the restock (🔄 A). */
export function InboundOutcome({ parcel, testId }: { parcel?: InboundParcel; testId: string }) {
  const { t } = useTranslation();
  if (!parcel || parcel.status !== "RECEIVED") return null;
  const good = parcel.lines.reduce((s, l) => s + goodOf(l), 0n);
  const broken = parcel.lines.reduce((s, l) => s + (l.broken ?? 0n), 0n);
  const short = parcel.lines.reduce((s, l) => s + shortOf(l), 0n);
  const problem = broken > 0n || short > 0n;

  return (
    <Text fontSize="sm" color={problem ? "warning.fg" : "fg.muted"} data-testid={testId}>
      {t("restockResolution.row.outcome", { good: Number(good), broken: Number(broken), short: Number(short) })}
    </Text>
  );
}

// REFUND — the money back: its amount and the account it goes into, the picker opening on the restock's own paying account
// (🔄 *"yes, A"* — the account is the row's; the opening pick is the build's default). Posting raises that account's
// balance and writes its history, from inventory's RestockRefunded (restock-is-never-typed-by-hand). The dialog's key is
// minted once per opening: a double tap is refused by the server (AlreadyExists), never recorded twice.
function RefundDialog({ request, teamId, onClose }: { request: RestockRequest; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const record = useRecordResolution();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(request.financeAccountId);
  const [note, setNote] = useState("");
  const value = amount === "" ? 0 : Number(amount);

  async function confirm() {
    try {
      await record.mutateAsync({
        teamId: request.requestingTeamId,
        restockId: request.id,
        type: RestockResolutionType.REFUND,
        note: note.trim(),
        refundAmount: value,
        financeAccountId: accountId,
        idempotencyKey,
      });
      toaster.create({ type: "success", title: t("restockResolution.toast.recorded") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restockResolution.toast.failed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      destructive={false}
      sheetOnPhone
      title={t("restockResolution.refund.title", { id: request.id.toString() })}
      message={t("restockResolution.refund.message")}
      confirmLabel={t("restockResolution.refund.confirm")}
      dismissLabel={t("common.cancel")}
      confirmDisabled={value <= 0 || accountId === 0n}
      onConfirm={confirm}
    >
      <Stack gap="field" data-testid="resolution-refund-dialog">
        <Field.Root required>
          <Field.Label>
            {t("restockResolution.refund.amount")}
            <Field.RequiredIndicator />
          </Field.Label>
          <CurrencyInput fraction value={amount} onChange={setAmount} data-testid="resolution-refund-amount" />
        </Field.Root>
        <Field.Root required>
          <Field.Label>
            {t("restockResolution.refund.account")}
            <Field.RequiredIndicator />
          </Field.Label>
          <Box w="full">
            <FinancialAccountSelect
              teamId={teamId}
              value={accountId > 0n ? accountId : undefined}
              onChange={setAccountId}
              testId="resolution-refund-account"
            />
          </Box>
          <Field.HelperText>{t("restockResolution.refund.accountHint")}</Field.HelperText>
        </Field.Root>
        <NoteField value={note} onChange={setNote} testId="resolution-refund-note" />
      </Stack>
    </ConfirmDialog>
  );
}

/** The resolution's note — what was agreed with the supplier or the platform; optional, ≤ 200. */
export function NoteField({
  value,
  onChange,
  testId,
  rows = 2,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  testId: string;
  /** How tall it opens — a page with the room (Kirim Ulang's note column) opens it taller; it still grows as it is typed. */
  rows?: number;
  /** Its name where another note stands beside it (a return's Paket Baru: the warehouse's) — *Catatan* unless given. */
  label?: string;
}) {
  const { t } = useTranslation();

  return (
    <Field.Root>
      <Field.Label>{label ?? t("restockResolution.note")}</Field.Label>
      <Textarea
        value={value}
        maxLength={MAX_NOTE}
        rows={rows}
        autoresize
        // Grows with the text up to a cap, then scrolls — a long note never pushes the save past the window.
        maxH={rows > 2 ? "24rem" : undefined}
        placeholder={t("restockResolution.notePlaceholder")}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
      />
      <Field.HelperText alignSelf="end" data-testid={`${testId}-count`}>
        {value.length}/{MAX_NOTE}
      </Field.HelperText>
    </Field.Root>
  );
}
