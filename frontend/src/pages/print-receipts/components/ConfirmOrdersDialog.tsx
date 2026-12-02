import { useState } from "react";
import type { ReactNode } from "react";
import { Box, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { CopyText } from "../../../components/chrome/CopyText";
import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";

/** One order a print would confirm — its id, its resi, the marketplace's Order ID and its courier. */
export interface ConfirmableOrder {
  id: bigint;
  resi: string;
  orderRef: string;
  channelId: bigint;
}

// The list's columns — the resi, the Order ID, the courier.
const COLUMNS = "minmax(0, 1.2fr) minmax(0, 1fr) auto";

// KONFIRMASI PESANAN — ASKED BEFORE ANYTHING PRINTS (the-confirm-is-asked-before-printing; owner: *"Pindahkan ke
// Dikonfirmasi muncul sebelum melakukan print, jangan bebarengan, print baru dijalankan saat dikonfirmasi"*):
//
//   Konfirmasi Pesanan
//   2 order yang statusnya [Perlu konfirmasi] akan sekaligus diubah menjadi [Dikonfirmasi] bersama dengan proses print.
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
          {withBadges(t("printReceipts.move.message", { count: shown.length }))}
        </Text>
        {/* THE ORDERS, A LIST — room above and below it (owner: *"kasih gap atas bawah"*); at least a few rows high, so
            one or two orders do not leave the dialog squat; past a screenful it scrolls. */}
        <Box
          my="2"
          borderWidth="1px"
          borderRadius="l2"
          minH="10rem"
          maxH="min(40dvh, 20rem)"
          layerStyle="scrollList"
          pe="0"
          data-testid="print-receipts-confirm-orders"
        >
          <Box
            display="grid"
            gridTemplateColumns={COLUMNS}
            gap="3"
            px="3"
            py="1.5"
            borderBottomWidth="1px"
            bg="bg.muted"
            fontSize="xs"
            fontWeight="bold"
            color="fg.muted"
            position="sticky"
            top="0"
          >
            <Text>{t("printReceipts.move.awb")}</Text>
            <Text>{t("printReceipts.preview.orderId")}</Text>
            <Text>{t("printReceipts.move.courier")}</Text>
          </Box>
          {shown.map((order) => (
            <Box
              key={order.id.toString()}
              display="grid"
              gridTemplateColumns={COLUMNS}
              alignItems="center"
              gap="3"
              px="3"
              py="2"
              borderBottomWidth="1px"
              _last={{ borderBottomWidth: "0" }}
              data-testid={`print-receipts-confirm-order-${order.id}`}
            >
              <Box minW="0">
                {order.resi ? (
                  <CopyText
                    value={order.resi}
                    display={
                      <Box as="span" fontWeight="bold">
                        {order.resi}
                      </Box>
                    }
                    mono
                    fontSize="sm"
                    testId={`print-receipts-confirm-awb-${order.id}`}
                  />
                ) : (
                  <Text fontSize="sm" color="fg.muted">
                    #{order.id.toString()}
                  </Text>
                )}
              </Box>
              <Box minW="0">
                {order.orderRef ? (
                  <CopyText value={order.orderRef} fontSize="sm" testId={`print-receipts-confirm-ref-${order.id}`} />
                ) : (
                  <Text fontSize="sm" color="fg.muted">
                    —
                  </Text>
                )}
              </Box>
              <Box data-testid={`print-receipts-confirm-courier-${order.id}`}>
                {order.channelId > 0n ? <OrderCourierBadge channelId={order.channelId} /> : null}
              </Box>
            </Box>
          ))}
        </Box>
        <Text fontSize="xs" color="fg.muted" lineHeight="tall" data-testid="print-receipts-confirm-only">
          {withBadges(t("printReceipts.move.onlyThis"))}
        </Text>
      </Stack>
    </ConfirmDialog>
  );
}

/** A sentence with each status it names as its badge — the catalogue writes `[[from]]` and `[[to]]` where they stand. */
function withBadges(sentence: string): ReactNode[] {
  return sentence.split(/\[\[(from|to)\]\]/).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <Box as="span" key={i} display="inline-flex" verticalAlign="middle" data-status-badge={part}>
        <WarehouseStatusBadge status={part === "from" ? OrderStatus.PENDING : OrderStatus.PROCESSED} />
      </Box>
    ),
  );
}
