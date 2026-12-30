import { useState } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { OrderConfirmList, withStatusBadges } from "../../../features/orders/OrderConfirmList";
import type { ConfirmableOrder } from "../../../features/orders/OrderConfirmList";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";

export type { ConfirmableOrder };

// Konfirmasi Pesanan changes To confirm into Pengambilan — the two statuses its sentence names.
const STATUSES = { from: OrderStatus.PENDING, to: OrderStatus.PROCESSED };

// KONFIRMASI PESANAN — ASKED BEFORE ANYTHING PRINTS (the-confirm-is-asked-before-printing; owner: *"Pindahkan ke
// Dikonfirmasi muncul sebelum melakukan print, jangan bebarengan, print baru dijalankan saat dikonfirmasi"*):
//
//   Konfirmasi Pesanan
//   2 order yang statusnya [Perlu konfirmasi] akan sekaligus diubah menjadi [Pengambilan] bersama dengan proses print.
//   ┌ AWB            Order ID        Kurir ┐                          ← a list, not #ids: the resi and the Order ID
//   │ AJ0954283990 ⧉ SP-2410-1002 ⧉  [J&T] │                            copyable, the courier — at least a few rows
//   └──────────────────────────────────────┘                            high, so a short list keeps the dialog tall
//   Yang diubah hanya status yang [Perlu konfirmasi], di luar ini statusnya tidak berubah.
//                                                      [Batal] [Hanya Cetak] [Ubah Status]
//
// Batal prints nothing; Hanya Cetak prints and moves nothing; Ubah Status prints and moves them. A status the sentence
// names is its BADGE (owner: *"status <> di text atas pakai badge"*); the orders a LIST (*"buat pill awbnya jadi list saja,
// ada awb dan order id bisa copyable, dan kurir"*), never short (*"sedikit lebih tinggi kalau itemnya dikit"*).
export function ConfirmOrdersDialog({
  orders,
  onCancel,
  onPrintOnly,
  onConfirm,
}: {
  /** The To confirm orders a print would confirm; `null` while nothing is asked. */
  orders: ConfirmableOrder[] | null;
  onCancel: () => void;
  onPrintOnly: () => Promise<void>;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useTranslation();
  // What it asked last — kept while it closes, so it never empties as it fades.
  const [shown, setShown] = useState<ConfirmableOrder[]>(orders ?? []);
  if (orders && orders !== shown) setShown(orders);

  return (
    <ConfirmDialog
      open={orders !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("printReceipts.move.title")}
      confirmLabel={t("printReceipts.move.confirm")}
      extraAction={{ label: t("printReceipts.move.printOnly"), onAction: onPrintOnly, testId: "print-receipts-print-only" }}
      destructive={false}
      onConfirm={onConfirm}
    >
      <Stack gap="field" data-testid="print-receipts-confirm-dialog">
        <Text lineHeight="tall" data-testid="print-receipts-confirm-message">
          {withStatusBadges(t("printReceipts.move.message", { count: shown.length }), STATUSES)}
        </Text>
        {/* THE ORDERS, A LIST — room above and below it (owner: *"kasih gap atas bawah"*); the shared list
            (features/orders/OrderConfirmList), its test ids `print-receipts-confirm-…` as before. */}
        <OrderConfirmList orders={shown} testId="print-receipts-confirm" />
        <Text fontSize="xs" color="fg.muted" lineHeight="tall" data-testid="print-receipts-confirm-only">
          {withStatusBadges(t("printReceipts.move.onlyThis"), STATUSES)}
        </Text>
      </Stack>
    </ConfirmDialog>
  );
}

