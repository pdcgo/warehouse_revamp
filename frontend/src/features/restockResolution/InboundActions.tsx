import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Field, HStack, Icon, Input, Stack, Textarea } from "@chakra-ui/react";
import { PackageCheck, PackageOpen, PackageX, PencilLine, Printer, Tags } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useCanWrite } from "../team/TeamContext";
import { ArriveBoxDialog } from "../restock/ArriveBoxDialog";
import { inboundLabelId, labelsPath } from "../restock/labelsPath";
import { toRupiah } from "../restock/counting";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { fromHere } from "../../lib/cameFrom";
import { ParcelStatusChange } from "../customShipment/ParcelStatusChange";
import { useRowTagsItem } from "../customShipment/rowMenu";
import type { RowTagsEditing } from "../customShipment/tags/CustomShipmentRowTags";
import { NotImplemented } from "../pending/NotImplemented";
import { ARRIVE_PENDING } from "./arrivePending";
import { InboundIdentityCard } from "./InboundIdentityCard";
import { InboundInfoCard } from "./InboundInfoCard";
import { InboundStatusBadge } from "./ResolutionSection";
import type { InboundParcel } from "./resolutions";
import { inboundParcelPath } from "./resolutions";
import { useArriveInbound, useMarkInboundLost, useSetInboundPrices, useSetInboundResi } from "./queries";

// THE ACTS ON AN INBOUND RESHIPPING PARCEL, by side and step, as a restock box's
// (a-suppliers-reshipping-comes-in-as-a-custom-shipment, 🔄 *"A"* — Tiba → Terima, or Hilang; the Tiba / Terima rules of a
// restock apply alike). Each is its phase-1 RPC; the server holds the same matrix and refuses the rest.
//
//   the selling team   ON_THE_WAY → Ubah Resi (CustomShipmentResiSet — the resi is editable until Tiba) · Ubah Harga
//                      (CustomShipmentPricesSet — until Terima) · Tandai Hilang (CustomShipmentMarkLost)
//                      ARRIVED → Ubah Harga
//   the warehouse      as a restock's (warehouseActions):
//                      ON_THE_WAY → Tandai Tiba (CustomShipmentArrive — the courier's charge at the door noted, kept) ·
//                      Terima, for a box that is counted in straight away
//                      ARRIVED → Terima (CustomShipmentReceive: the count, the charge final) · Cetak, its labels
//                      RECEIVED → Cetak
//                      LOST → Tandai Tiba (a-late-lost-box-is-signed-for-as-arrived)
type Act = "resi" | "prices" | "lost" | "arrive" | "receive" | "labels";

const LOOK: Record<Act, { icon: LucideIcon; labelKey: string; slug: string; danger?: boolean }> = {
  resi: { icon: PencilLine, labelKey: "restockResolution.inbound.editResi", slug: "edit-resi" },
  prices: { icon: Tags, labelKey: "restockResolution.inbound.editPrices", slug: "edit-prices" },
  lost: { icon: PackageX, labelKey: "restockResolution.inbound.markLost", slug: "mark-lost", danger: true },
  arrive: { icon: PackageOpen, labelKey: "restock.actions.signForBox", slug: "sign" },
  receive: { icon: PackageCheck, labelKey: "restockResolution.inbound.receive", slug: "receive" },
  labels: { icon: Printer, labelKey: "restock.labels.action", slug: "labels" },
};

export function inboundActs(parcel: Pick<InboundParcel, "status">, side: "selling" | "warehouse"): Act[] {
  // The resi until Tiba (as a restock's); the prices until Terima (context_decision 🔄 A: editable until Terima); Hilang
  // only before the box arrives (lost-is-set-only-before-the-box-arrives).
  if (side === "selling") {
    if (parcel.status === "ON_THE_WAY") return ["resi", "prices", "lost"];
    return parcel.status === "ARRIVED" ? ["prices"] : [];
  }
  if (parcel.status === "ON_THE_WAY") return ["arrive", "receive"];
  if (parcel.status === "ARRIVED") return ["receive", "labels"];
  if (parcel.status === "RECEIVED") return ["labels"];
  if (parcel.status === "LOST") return ["arrive"];

  return [];
}

/** The team each side writes as — the owning selling team, or the warehouse it comes to (the server checks it). */
const writerOf = (parcel: InboundParcel, side: "selling" | "warehouse") => (side === "selling" ? parcel.teamId : parcel.warehouseId);

function failed(t: (key: string) => string, err: unknown) {
  toaster.create({ type: "error", title: t("restockResolution.toast.failed"), description: rpcError(err) });
}

/** The crew's next step for the parcel's status — the row's one button. */
const ROW_STEP: Partial<Record<InboundParcel["status"], Act>> = { ON_THE_WAY: "arrive", ARRIVED: "receive" };

/**
 * A WAREHOUSE LIST ROW's acts, as a restock's row beside it: its one step button — Tandai Tiba on its way, Terima once
 * arrived — and the rest for the row's ⋯: Ubah Tag, Terima straight away, Tandai Tiba on a lost box that turned up, Cetak.
 * The caller mounts `dialog` beside the row and hands `tags` to its Tag cell.
 */
export function useInboundRow(parcel: InboundParcel): {
  title: string;
  items: RowMenuItem[];
  step: ReactNode;
  dialog: ReactNode;
  tags: RowTagsEditing;
} {
  const { t } = useTranslation();
  const { items, dialog } = useInboundActItems(parcel, "warehouse");
  const tagging = useRowTagsItem(parcel);
  const step = items.find((item) => item.id === ROW_STEP[parcel.status]);

  return {
    title: t("restockResolution.inbound.title", { id: parcel.id.toString() }),
    tags: tagging.tags,
    items: [...(tagging.item ? [tagging.item] : []), ...items.filter((item) => item !== step)],
    step: step ? (
      <RowStepButton prominent icon={step.icon} label={step.label} fullLabel={step.label} testId={step.testId} onClick={step.onSelect} />
    ) : null,
    dialog,
  };
}

/**
 * The acts on the parcel's own page — labelled buttons in a desktop header, icons in its sticky bar, and on a phone the
 * main one a big button at the foot of the screen (FootActions): the warehouse's next step, the seller's Ubah Resi.
 */
export function InboundActions({
  parcel,
  side,
  variant,
  idSuffix = "",
}: {
  parcel: InboundParcel;
  side: "selling" | "warehouse";
  variant: "buttons" | "compact" | "foot";
  /** The bar's copy — its test ids apart from the page's. */
  idSuffix?: string;
}) {
  const { t } = useTranslation();
  const { items, dialog } = useInboundActItems(parcel, side);
  if (items.length === 0) return null;
  const id = parcel.id.toString();
  const actions = items.map((item) => ({ ...item, testId: `${item.testId}${idSuffix}`, onClick: item.onSelect }));
  const menuTestId = `inbound-actions-${id}${idSuffix}`;

  return (
    <>
      {variant === "foot" ? (
        <FootActions
          menuLabel={t("restock.actions.menu")}
          menuTestId={menuTestId}
          testId="inbound-detail-foot"
          actions={actions.map((act) => ({ ...act, primary: act.id === (side === "warehouse" ? ROW_STEP[parcel.status] : "resi") }))}
        />
      ) : variant === "compact" ? (
        <CompactActions menuLabel={t("restock.actions.menu")} menuTestId={menuTestId} actions={actions} />
      ) : (
        <HStack gap="2" justify="flex-end">
          {items.map((item) => (
            <Button
              key={item.id}
              variant={item.id === "receive" ? "solid" : "outline"}
              colorPalette={item.danger ? "error" : item.id === "receive" ? "brand" : undefined}
              data-testid={item.testId}
              onClick={item.onSelect}
            >
              <Icon as={item.icon} boxSize="4" />
              {item.label}
            </Button>
          ))}
        </HStack>
      )}

      {dialog}
    </>
  );
}

/**
 * The acts as row-menu items (`inbound-action-<slug>-<id>`, Tandai Hilang risky: last, red, after a rule) and the dialog
 * of the one picked — the selling list's inbound rows (#207: none of the seller's is its next step, so all sit in the
 * row's menu). The caller mounts `dialog` outside anything that opens the parcel on a click.
 */
export function useInboundActItems(parcel: InboundParcel, side: "selling" | "warehouse"): { items: RowMenuItem[]; dialog: ReactNode } {
  const { t } = useTranslation();
  const writable = useCanWrite();
  const [open, setOpen] = useState<Act | "">("");
  const navigate = useNavigate();
  const location = useLocation();
  const id = parcel.id.toString();
  const close = () => setOpen("");

  const run = (act: Act) => {
    // Terima and Cetak are PAGES (pages/custom-shipment-accept, pages/restock-labels), as a restock's — the rest are dialogs.
    if (act === "receive") navigate(`${inboundParcelPath(parcel.id)}/accept`, { state: fromHere(location) });
    else if (act === "labels") navigate(labelsPath([inboundLabelId(parcel.id)]), { state: fromHere(location) });
    else setOpen(act);
  };

  // A monitor keeps Cetak: printing changes nothing (monitoring-keeps-what-only-reads).
  const items = inboundActs(parcel, side)
    .filter((act) => writable || act === "labels")
    .map((act) => ({
      id: act,
      label: t(LOOK[act].labelKey),
      icon: LOOK[act].icon,
      danger: LOOK[act].danger,
      testId: `inbound-action-${LOOK[act].slug}-${id}`,
      onSelect: () => run(act),
    }));

  return {
    items,
    dialog: (
      <>
        {open === "resi" && <ResiDialog parcel={parcel} teamId={writerOf(parcel, side)} onClose={close} />}
        {open === "prices" && <PricesDialog parcel={parcel} teamId={writerOf(parcel, side)} onClose={close} />}
        {open === "lost" && <LostDialog parcel={parcel} teamId={writerOf(parcel, side)} onClose={close} />}
        {open === "arrive" && <ArriveDialog parcel={parcel} teamId={writerOf(parcel, side)} onClose={close} />}
      </>
    ),
  };
}

function ResiDialog({ parcel, teamId, onClose }: { parcel: InboundParcel; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const resiSet = useSetInboundResi();
  const [resi, setResi] = useState(parcel.resi);

  async function confirm() {
    try {
      await resiSet.mutateAsync({ teamId, id: parcel.id, resi: resi.trim() });
      toaster.create({ type: "success", title: t("restockResolution.toast.resiSaved") });
    } catch (err) {
      failed(t, err);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      destructive={false}
      title={t("restockResolution.inbound.resiTitle", { id: parcel.id.toString() })}
      message={t("restockResolution.inbound.resiMessage")}
      confirmLabel={t("restockResolution.save")}
      dismissLabel={t("common.cancel")}
      sheetOnPhone
      onConfirm={confirm}
    >
      <Stack gap="field">
        <InboundIdentityCard parcel={parcel} testId="inbound-resi-identity" />
        <Field.Root>
          <Field.Label>{t("restock.detail.tracking")}</Field.Label>
          <Input
            value={resi}
            maxLength={100}
            placeholder={t("customShipment.handover.resiPlaceholder")}
            data-testid="inbound-resi-input"
            onChange={(e) => setResi(e.target.value)}
          />
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}

// UBAH HARGA — the seller re-prices what the supplier sends, until Terima; the price values the stock and moves no money
// (context_decision: *the typed price moves no money*, his rule). Every line is sent; a line not changed keeps its price.
function PricesDialog({ parcel, teamId, onClose }: { parcel: InboundParcel; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const pricesSet = useSetInboundPrices();
  const [prices, setPrices] = useState(() => new Map(parcel.lines.map((l) => [l.id.toString(), String(l.priceUnit ?? 0)])));
  const ready = [...prices.values()].every((p) => toRupiah(p) > 0);

  async function confirm() {
    try {
      await pricesSet.mutateAsync({
        teamId,
        id: parcel.id,
        lines: parcel.lines.map((l) => ({ itemId: l.id, priceUnit: toRupiah(prices.get(l.id.toString()) ?? "") })),
      });
      toaster.create({ type: "success", title: t("restockResolution.toast.pricesSaved") });
    } catch (err) {
      failed(t, err);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      destructive={false}
      title={t("restockResolution.inbound.pricesTitle", { id: parcel.id.toString() })}
      message={t("restockResolution.inbound.pricesMessage")}
      confirmLabel={t("restockResolution.save")}
      dismissLabel={t("common.cancel")}
      sheetOnPhone
      confirmDisabled={!ready}
      onConfirm={confirm}
    >
      <Stack gap="field">
        <InboundIdentityCard parcel={parcel} testId="inbound-prices-identity" />
        {parcel.lines.map((l) => (
          <Field.Root key={l.id.toString()} required>
            <Field.Label>
              {l.name} · {t("restockResolution.row.pcs", { count: Number(l.count) })}
              <Field.RequiredIndicator />
            </Field.Label>
            <CurrencyInput
              value={prices.get(l.id.toString()) ?? ""}
              onChange={(v) => setPrices((m) => new Map(m).set(l.id.toString(), v))}
              data-testid={`inbound-price-${l.productId}`}
            />
          </Field.Root>
        ))}
      </Stack>
    </ConfirmDialog>
  );
}

function LostDialog({ parcel, teamId, onClose }: { parcel: InboundParcel; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const markLost = useMarkInboundLost();
  const [reason, setReason] = useState("");

  async function confirm() {
    try {
      await markLost.mutateAsync({ teamId, id: parcel.id, reason: reason.trim() });
      toaster.create({ type: "success", title: t("restockResolution.toast.lost") });
    } catch (err) {
      failed(t, err);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("restockResolution.inbound.lostTitle", { id: parcel.id.toString() })}
      message={t("restockResolution.inbound.lostMessage")}
      confirmLabel={t("restockResolution.inbound.markLost")}
      dismissLabel={t("restock.lost.keep")}
      sheetOnPhone
      onConfirm={confirm}
    >
      <Stack gap="field">
        <InboundIdentityCard parcel={parcel} testId="inbound-lost-identity" />
        <ParcelStatusChange
          from={<InboundStatusBadge status={parcel.status} />}
          to={<InboundStatusBadge status="LOST" />}
          testId="inbound-lost-status"
        />
        <Field.Root>
          <Field.Label>{t("restock.lost.reason")}</Field.Label>
          <Textarea
            value={reason}
            maxLength={200}
            rows={2}
            placeholder={t("warehouseTransfer.lost.reasonPlaceholder")}
            data-testid="inbound-lost-reason"
            onChange={(e) => setReason(e.target.value)}
          />
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}

// TANDAI TIBA — the restock's own dialog (ArriveBoxDialog) over this parcel. The slip's photo is shown and not kept: the
// parcel has nowhere to hold it yet.
function ArriveDialog({ parcel, teamId, onClose }: { parcel: InboundParcel; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const arrive = useArriveInbound();

  return (
    <ArriveBoxDialog
      title={t("restockResolution.inbound.signTitle", { id: parcel.id.toString() })}
      lostLine={parcel.status === "LOST" ? t("restockResolution.inbound.signLostLine") : undefined}
      card={(ghost) => <InboundInfoCard parcel={parcel} testId={ghost ? undefined : "sign-inbound"} />}
      becomes={<InboundStatusBadge status="ARRIVED" />}
      checkFirst={t("restockResolution.inbound.signCheckFirst")}
      photoMark={<NotImplemented list={ARRIVE_PENDING} id="arrivePhoto" />}
      onSign={(charge) => arrive.mutateAsync({ teamId, id: parcel.id, doorCharge: charge.amount, doorChargeNote: charge.note })}
      onClose={onClose}
    />
  );
}
