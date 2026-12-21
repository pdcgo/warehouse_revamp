import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Button,
  Field,
  HStack,
  Icon,
  Input,
  Separator,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { PackageCheck, PackageOpen, PackageX, PencilLine, Tags } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useCanWrite } from "../team/TeamContext";
import { CourierCharge } from "../restock/CourierCharge";
import { toRupiah } from "../restock/counting";
import { CompactActions } from "../../components/chrome/CompactActions";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { fromHere } from "../../lib/cameFrom";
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
//   the warehouse      ON_THE_WAY / LOST → Tandai Tiba (CustomShipmentArrive — a late lost box is signed for,
//                      a-late-lost-box-is-signed-for-as-arrived — the courier's charge at the door noted, kept)
//                      ARRIVED → Terima (CustomShipmentReceive: the count, the charge final)
type Act = "resi" | "prices" | "lost" | "arrive" | "receive";

const LOOK: Record<Act, { icon: LucideIcon; labelKey: string; slug: string; danger?: boolean }> = {
  resi: { icon: PencilLine, labelKey: "restockResolution.inbound.editResi", slug: "edit-resi" },
  prices: { icon: Tags, labelKey: "restockResolution.inbound.editPrices", slug: "edit-prices" },
  lost: { icon: PackageX, labelKey: "restockResolution.inbound.markLost", slug: "mark-lost", danger: true },
  arrive: { icon: PackageOpen, labelKey: "restock.actions.signForBox", slug: "sign" },
  receive: { icon: PackageCheck, labelKey: "restockResolution.inbound.receive", slug: "receive" },
};

export function inboundActs(parcel: Pick<InboundParcel, "status">, side: "selling" | "warehouse"): Act[] {
  // The resi until Tiba (as a restock's); the prices until Terima (context_decision 🔄 A: editable until Terima); Hilang
  // only before the box arrives (lost-is-set-only-before-the-box-arrives).
  if (side === "selling") {
    if (parcel.status === "ON_THE_WAY") return ["resi", "prices", "lost"];
    return parcel.status === "ARRIVED" ? ["prices"] : [];
  }
  if (parcel.status === "ON_THE_WAY" || parcel.status === "LOST") return ["arrive"];
  if (parcel.status === "ARRIVED") return ["receive"];

  return [];
}

/** The team each side writes as — the owning selling team, or the warehouse it comes to (the server checks it). */
const writerOf = (parcel: InboundParcel, side: "selling" | "warehouse") => (side === "selling" ? parcel.teamId : parcel.warehouseId);

function failed(t: (key: string) => string, err: unknown) {
  toaster.create({ type: "error", title: t("restockResolution.toast.failed"), description: rpcError(err) });
}

/** The acts, as labelled buttons (a desktop header, the warehouse's list row) or a phone header's icons. */
export function InboundActions({ parcel, side, variant }: { parcel: InboundParcel; side: "selling" | "warehouse"; variant: "buttons" | "compact" | "row" }) {
  const { t } = useTranslation();
  const { items, dialog } = useInboundActItems(parcel, side);
  if (items.length === 0) return null;
  const id = parcel.id.toString();

  return (
    <>
      {variant === "compact" ? (
        <CompactActions
          menuLabel={t("restock.actions.menu")}
          menuTestId={`inbound-actions-${id}`}
          actions={items.map((item) => ({ ...item, onClick: item.onSelect }))}
        />
      ) : (
        <HStack gap="2" justify="flex-end">
          {items.map((item) => (
            <Button
              key={item.id}
              size={variant === "row" ? "xs" : undefined}
              variant={item.id === "arrive" || item.id === "receive" ? "solid" : "outline"}
              colorPalette={item.danger ? "error" : item.id === "receive" || item.id === "arrive" ? "brand" : undefined}
              data-testid={item.testId}
              onClick={(e) => {
                e.stopPropagation();
                item.onSelect();
              }}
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

  const items = (writable ? inboundActs(parcel, side) : []).map((act) => ({
    id: act,
    label: t(LOOK[act].labelKey),
    icon: LOOK[act].icon,
    danger: LOOK[act].danger,
    testId: `inbound-action-${LOOK[act].slug}-${id}`,
    // Terima is a PAGE (pages/custom-shipment-accept), as a restock's — the rest are dialogs.
    onSelect: () => (act === "receive" ? navigate(`${inboundParcelPath(parcel.id)}/accept`, { state: fromHere(location) }) : setOpen(act)),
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
      onConfirm={confirm}
    >
      <Field.Root>
        <Field.Label>{t("restock.detail.tracking")}</Field.Label>
        <Input value={resi} maxLength={100} placeholder="JNE0123456789" data-testid="inbound-resi-input" onChange={(e) => setResi(e.target.value)} />
      </Field.Root>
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
      confirmDisabled={!ready}
      onConfirm={confirm}
    >
      <Stack gap="field">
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
      onConfirm={confirm}
    >
      <Field.Root>
        <Field.Label>{t("restock.lost.reason")}</Field.Label>
        <Textarea value={reason} maxLength={200} rows={2} data-testid="inbound-lost-reason" onChange={(e) => setReason(e.target.value)} />
      </Field.Root>
    </ConfirmDialog>
  );
}

// TANDAI TIBA — the restock's sign, its door charge asked first then filled, kept on the parcel; no money moves
// (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
function ArriveDialog({ parcel, teamId, onClose }: { parcel: InboundParcel; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const arrive = useArriveInbound();
  const [asked, setAsked] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const charge = asked ? toRupiah(amount) : 0;
  // Ada asks for the amount; what it was for is optional (the-couriers-charge-note-is-optional).
  const incomplete = asked && charge <= 0;

  async function confirm() {
    try {
      await arrive.mutateAsync({ teamId, id: parcel.id, doorCharge: charge, doorChargeNote: charge > 0 ? note.trim() : "" });
      toaster.create({ type: "success", title: t("restock.actions.toast.arrived") });
    } catch (err) {
      failed(t, err);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      destructive={false}
      title={t("restockResolution.inbound.signTitle", { id: parcel.id.toString() })}
      message={t("restockResolution.inbound.signMessage")}
      confirmLabel={t("restock.actions.signForBox")}
      dismissLabel={t("restock.actions.sign.dismiss")}
      confirmDisabled={incomplete}
      onConfirm={confirm}
    >
      <Text fontSize="sm" color="fg.muted">
        {parcel.resi ? t("restock.actions.sign.tracking", { receipt: parcel.resi }) : t("restock.actions.sign.noTracking")}
      </Text>
      <Separator my="card" />
      <CourierCharge
        asked={asked}
        onAsked={setAsked}
        amount={amount}
        note={note}
        onAmount={setAmount}
        onNote={setNote}
        hint={t("restock.actions.sign.courierHint")}
        testId="inbound-sign-courier"
      />
    </ConfirmDialog>
  );
}
