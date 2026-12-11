import { useState } from "react";
import { Alert, Badge, Box, Button, Card, Field, HStack, Icon, Link, Separator, Stack, Text } from "@chakra-ui/react";
import { CircleCheckBig, ExternalLink, PackageCheck, Paperclip, RotateCw, Send } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { OrderStatusBadge, orderStatusMeta } from "../../../../components/badges/OrderStatusBadge";
import { ReceiptUpload } from "../../../../components/orders/ReceiptUpload";
import { ShopSelect } from "../../../../components/pickers/ShopSelect";
import { TeamSelect } from "../../../../components/teams/TeamSelect";
import { EditReceiptDialog } from "../../../../features/orders/EditReceiptDialog";
import { useOrder } from "../../../../features/orders/queries";
import { useShopOptions } from "../../../../features/shops/queries";
import { useTeam } from "../../../../features/team/TeamContext";
import { useTeamDetail } from "../../../../features/teams/queries";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../../../gen/warehouse/team/v1/team_pb";
import { draftUrl, orderUrl } from "../../../servers";
import { draftPushOf } from "../../../shopee/draftPush";
import type { ShopeeOrderRead } from "../../../shopee/types";
import { tiktokBuyerHidden } from "../../../tiktok/orders";
import { canEditReceipt, hasFile, receiptToSend, shownFile } from "../labelFile";
import type { MarkReceipt } from "../marks";
import { usePushOrderDraft, useRereadMarks, useSystemMarks } from "../queries";
import { shipPickOf, targetOf } from "../shipMove";
import { useShopPick } from "../shopMemory";
import { RememberedShopHint } from "./RememberedShopHint";
import { ShipConfirm } from "./ShipConfirm";
import { ShipResult, useShipMove } from "./ShipMove";
import { TeamField, usePushTeam } from "./TeamField";

// SEND TO — where the draft goes (team, shop, warehouse) and the ONE primary action, Send as Draft.
//
// Every pick is optional to the draft but the team, which scopes the push (`team_id`): the shop and the warehouse
// open on the obvious answer — the shop remembered for the Seller Centre shop the panel detected, else the team's ONLY
// Shopee shop the person may write on (../shopMemory.ts — a pick here is remembered; the dim line
// `swx-shop-remembered-hint-send` under a remembered start), the team's default warehouse (#145, as the order form) —
// and the person may change or clear them. The answer is said in place: created (with a
// link to the draft in the web app and Send Again), updated (the same order number was already a draft), or the
// error with the form kept as it was.
//
// THE SEND AREA FOLLOWS THE MARK (the-panel-marks-what-is-already-in-our-system, *The send area follows the mark*) —
// the order card's own mark of this order for this team (`useSystemMarks`, the same read: one request):
//   none     Send as Draft, as above
//   a draft  the SAME button and push, labelled Update Draft (the push is create-or-update on the order number), and
//            a muted line saying so — fields someone changed in the web app stay
//   an order no push at all (placing an order deletes its draft, so a push would make a second one): the team stays
//            (the mark is per team — another team may hold no order), the shop and warehouse go, and in their place
//            "Already an order", its status (the web app's OrderStatusBadge, the count when several) and Open Order —
//            the web app's order page in a new tab, the team carried as the mark's link carries it
// While the mark reads the button waits (loading — no push before the answer); a failed read leaves Send as Draft (a
// read never blocks CS). Test ids: `swx-send` `data-mode="send|update"`, `swx-send-update-note`, `swx-send-is-order`
// (`data-status`), `swx-send-order-status`, `swx-send-order-count`, `swx-send-open-order`.
//
// SINKRONKAN STATUS ON THE CARD (the-panel-sets-dikirim-when-shopee-has-shipped, owner A; its 🔄 *One Sinkronkan status
// for Dikirim AND Selesai*, owner A): under an order's mark, beside Open Order, when the list's rule offers this order a
// move on Shopee's words for it (OrderInfo's `status`; shipMove.ts `syncMovesOf`), ONE button naming its move —
// **Jadikan Dikirim** (Shopee shipped, ours Sudah diserahkan) or **Jadikan Selesai** (Shopee "Selesai", ours Dikirim — or
// ours Sudah diserahkan: Dikirim, then Selesai): the same confirm (ShipConfirm, one order, from → to), the same moves
// (OrderStatusChange for this team, one call per target), the answer said under the order's line (ShipResult) — the
// marks re-read, so the status turns and the button goes. Test id `swx-card-ship` (`data-target="shipped|completed"`).
//
// THE LABEL FILE (the-panel-uploads-the-label-file, owner A) — wherever the order stands, rules in ../labelFile.ts:
//   none / a draft  a *File resi* field under the warehouse — the web app's ReceiptUpload (an image or a PDF up to
//                   15 MB, uploaded for the panel's team), opening on the draft's own file under a Draf mark (the ref
//                   item's `receipt`); Send as Draft carries an attached file as the push's `receipt`, Update Draft only
//                   one that differs from the draft's (a removed file goes empty and clears it; unchanged → left out).
//                   While a file uploads the button waits (a push never leaves without the file being picked); no label
//                   check here (receipt-check-takes-the-file-bytes is the order form's)
//   an order        beside Open Order, while ONE order holds the number in pending / processed / picked (the web app's
//                   Edit Resi table): **Unggah Resi** (no file on the order) or **Ganti Resi** (one attached), as the
//                   order's own detail says — the web app's `useOrder`, the read the dialog makes, so the dialog opens
//                   on it at once (and reads it again, fresh, as in the web app); no button while it reads or when it
//                   fails. It opens the web app's EditReceiptDialog
//                   (number + file, only what changed, the reprint hint) → OrderReceiptUpdate; the marks re-read after
// Test ids: `swx-send-receipt` (`data-file="none|draft|picked"`, the web app's `order-receipt-*` inside), `swx-card-receipt`
// (`data-file="none|attached"`), the dialog's own `edit-receipt-*`.
//
// A TIKTOK SHOP ORDER (the-panel-also-reads-tiktok-shop, step 3 — #309): the same card, `marketplace` TikTok — its shop
// picker lists the team's TikTok shops (ShopSelect's marketplace filter, the only one the start's "only shop" counts),
// remembered per TikTok shop (the TikTok view's DetectedShopProvider — shopMemory.ts); the push is the same
// (shopee/draftPush.ts over the order the panel drew). TikTok hides the buyer's name, phone and address details from the
// panel, and refuses to show them (its 🔄 *Step 3's probe*): the push goes without them, and the send area says so in
// ONE line (`swx-send-buyer-hidden`) so CS types them in. Sinkronkan status (step 4 — #310) is the card's as on Shopee,
// on TikTok's own words for the order (shipMove.ts — TikTok's "Dikirim" is shipped, its "Selesai" completed).
export function SendCard({
  read,
  channelId,
  onBusy,
  marketplace = Marketplace.SHOPEE,
}: {
  read: ShopeeOrderRead;
  channelId: bigint;
  onBusy: (busy: boolean) => void;
  /** Whose order it is — Shopee's (the default) or TikTok Shop's: which shops the picker lists, the hidden-buyer line,
   *  and whose words Sinkronkan status reads. */
  marketplace?: Marketplace.SHOPEE | Marketplace.TIKTOK;
}) {
  const teamId = usePushTeam();

  // A different team is a different set of shops and warehouses: the picks start over.
  return (
    <SendCardForTeam
      key={teamId.toString()}
      teamId={teamId}
      read={read}
      channelId={channelId}
      onBusy={onBusy}
      marketplace={marketplace}
    />
  );
}

function SendCardForTeam({
  teamId,
  read,
  channelId,
  onBusy,
  marketplace,
}: {
  teamId: bigint;
  read: ShopeeOrderRead;
  channelId: bigint;
  onBusy: (busy: boolean) => void;
  marketplace: Marketplace.SHOPEE | Marketplace.TIKTOK;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const push = usePushOrderDraft();
  const busy = push.isPending;

  // `null` = untouched, so the obvious answer below shows until the person picks.
  const [warehousePick, setWarehousePick] = useState<bigint | null>(null);

  // The SAME read ShopSelect makes for `writable` — one request. The shop starts on the person's pick, else the shop
  // remembered for the Seller Centre shop the panel detected (when this list holds it), else the team's ONLY shop of
  // the order's marketplace the person may write on, else none — and a pick here is remembered (../shopMemory.ts,
  // owner A).
  const shops = useShopOptions({ teamId, writable: true, status: "open" });
  const ownShops = (shops.data ?? []).filter((shop) => shop.marketplace === marketplace);
  const shopPick = useShopPick(ownShops, teamId.toString());
  const shopId = shopPick.shopId;

  const team = useTeamDetail({ teamId, enabled: teamId > 0n });
  const warehouseId = warehousePick ?? team.data?.info?.defaultWarehouseId ?? 0n;

  // The File resi field: `null` = untouched, so it shows the draft's own file under a Draf mark (a removed file is a
  // pick too). `uploading` holds the button while a picked file is on its way.
  const [receiptPick, setReceiptPick] = useState<MarkReceipt | null>(null);
  const [uploading, setUploading] = useState(false);

  // The order's mark for this team — the order card's read (no order number, no read and no mark, as the card).
  const marks = useSystemMarks([read.orderSn]);
  const mark = read.orderSn !== "" ? marks.data?.[read.orderSn] : undefined;
  const order = mark !== undefined && "order" in mark ? mark.order : undefined;
  const isDraft = mark !== undefined && "draft" in mark;
  // The FIRST answer is awaited (a re-read after Kirim keeps the last mark); a failed read is no mark.
  const marking = marks.isLoading;
  // Sinkronkan status for this order — the order list's rule, on the marketplace's words for it; the button names its
  // target.
  const ship = useShipMove();
  const shipPick = order !== undefined ? shipPickOf(read.orderSn, read.status, mark, marketplace) : undefined;
  const shipLabel =
    shipPick !== undefined && targetOf(shipPick) === OrderStatus.COMPLETED ? t("swx:panel.ship.complete") : t("swx:panel.ship.button");

  // The label file: the draft's own under a Draf mark, what the field shows, and what the push carries.
  const draftFile = mark !== undefined && "draft" in mark ? mark.draft.receipt : undefined;
  const receipt = shownFile(receiptPick, draftFile);

  // Unggah Resi / Ganti Resi: one order before the handover; which one, the order's own detail says (the dialog's read).
  const editable = order !== undefined && canEditReceipt(mark);
  const orderDetail = useOrder({ teamId: editable ? teamId : undefined, orderId: editable ? order.id : 0n });
  const orderHasFile = hasFile(orderDetail.data?.receipt);
  const [editingReceipt, setEditingReceipt] = useState(false);
  const rereadMarks = useRereadMarks();

  const send = () => {
    onBusy(true);
    // The panel's marketplace rides on every push — Kirim and Perbarui Draf alike (an-extension-draft-carries-its-marketplace).
    const target = { teamId, shopId, warehouseId, shipmentChannelId: channelId, marketplace };
    push.mutate(draftPushOf(read, target, receiptToSend(receipt, draftFile)), {
      onSettled: () => onBusy(false),
    });
  };

  const answer = push.data;
  const draftId = answer?.draft?.id ?? 0n;
  // From the root team for a selling team the person is not in, the link carries the team, as the order form's do.
  const linkTeam = current?.notMember ? teamId : undefined;
  const link = draftId > 0n ? draftUrl(draftId, linkTeam) : undefined;

  return (
    <Card.Root variant="outline" w="full" data-testid="swx-send-card">
      <Card.Header>
        <Card.Title>{t("swx:panel.send.title")}</Card.Title>
        <Separator mt="card" />
      </Card.Header>

      <Card.Body>
        <Stack gap="field">
          <Field.Root required>
            <Field.Label>
              {t("swx:panel.send.team")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full" data-testid="swx-send-team-field">
              <TeamField disabled={busy} />
            </Box>
          </Field.Root>

          {/* An order: no shop or warehouse to pick — nothing is sent (the team above stays: another team may hold none). */}
          {!order && (
            <>
                <Field.Root>
                  <Field.Label>{t("swx:panel.send.shop")}</Field.Label>
                  <Box w="full" data-testid="swx-send-shop">
                    <ShopSelect
                      teamId={teamId}
                      writable
                      marketplace={marketplace}
                      value={shopId}
                      placeholder={t("swx:panel.send.pickShop")}
                      disabled={busy || teamId === 0n}
                      onChange={shopPick.onPick}
                    />
                  </Box>
                  {shopPick.rememberedFor !== undefined && (
                    <RememberedShopHint username={shopPick.rememberedFor} testId="swx-shop-remembered-hint-send" />
                  )}
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("swx:panel.send.warehouse")}</Field.Label>
                  <Box w="full" data-testid="swx-send-warehouse">
                    <TeamSelect
                      teamType={TeamType.WAREHOUSE}
                      value={warehouseId}
                      placeholder={t("swx:panel.send.pickWarehouse")}
                      showType={false}
                      disabled={busy || teamId === 0n}
                      onChange={setWarehousePick}
                    />
                  </Box>
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("orders.editReceipt.file")}</Field.Label>
                  <Box
                    w="full"
                    data-testid="swx-send-receipt"
                    data-file={!hasFile(receipt) ? "none" : receiptPick === null ? "draft" : "picked"}
                  >
                    <ReceiptUpload
                      teamId={teamId}
                      value={receipt}
                      onChange={(file) => {
                        setReceiptPick(file);
                        setUploading(false);
                      }}
                      onFile={(file) => setUploading(file !== null)}
                      disabled={busy || teamId === 0n}
                    />
                  </Box>
                </Field.Root>

                <Text fontSize="xs" color="fg.muted" data-testid="swx-send-may-miss">
                  {t("swx:panel.order.draftMayMiss")}
                </Text>

                {/* TikTok hides the buyer from the panel and refuses to show it (step 3's probe): the push goes without
                    the hidden parts — said here, once, so CS fills them in on the order form. */}
                {marketplace === Marketplace.TIKTOK && tiktokBuyerHidden(read) && (
                  <Text fontSize="xs" color="fg.muted" data-testid="swx-send-buyer-hidden">
                    {t("swx:panel.tiktok.send.buyerHidden")}
                  </Text>
                )}
            </>
          )}

          {order ? (
            <>
            {/* Outline, not the subtle fill: the status badge keeps the colours it has on every app screen (a sky
                "packed" badge disappears into the info tone's fill). */}
            <Alert.Root
              status="info"
              variant="outline"
              data-testid="swx-send-is-order"
              data-status={orderStatusMeta(order.status)?.id ?? "unknown"}
            >
              <Alert.Indicator />
              <Alert.Content>
                <HStack gap="2" wrap="wrap">
                  <Alert.Title>{t("swx:panel.send.isOrder")}</Alert.Title>
                  <OrderStatusBadge status={order.status} testId="swx-send-order-status" />
                  {order.count > 1 && (
                    <Badge
                      variant="outline"
                      colorPalette="gray"
                      title={t("swx:panel.mark.several", { n: order.count })}
                      data-testid="swx-send-order-count"
                    >
                      {t("swx:panel.send.orders", { n: order.count })}
                    </Badge>
                  )}
                </HStack>
                <HStack gap="2" mt="2" wrap="wrap">
                  <Button asChild size="xs" variant="outline" data-testid="swx-send-open-order">
                    <Link href={orderUrl(order.id, linkTeam)} target="_blank" rel="noreferrer">
                      <Icon as={ExternalLink} boxSize="3.5" />
                      {t("swx:panel.send.openOrder")}
                    </Link>
                  </Button>
                  {editable && orderDetail.data && (
                    <Button
                      size="xs"
                      colorPalette="brand"
                      onClick={() => setEditingReceipt(true)}
                      data-testid="swx-card-receipt"
                      data-file={orderHasFile ? "attached" : "none"}
                    >
                      <Icon as={Paperclip} boxSize="3.5" />
                      {orderHasFile ? t("swx:panel.send.replaceReceipt") : t("swx:panel.send.uploadReceipt")}
                    </Button>
                  )}
                  {shipPick !== undefined && (
                    <Button
                      size="xs"
                      colorPalette="brand"
                      loading={ship.busy}
                      onClick={() => ship.ask([shipPick])}
                      data-testid="swx-card-ship"
                      data-target={orderStatusMeta(targetOf(shipPick))?.id ?? "unknown"}
                    >
                      <Icon as={targetOf(shipPick) === OrderStatus.COMPLETED ? CircleCheckBig : PackageCheck} boxSize="3.5" />
                      {shipLabel}
                    </Button>
                  )}
                </HStack>
              </Alert.Content>
            </Alert.Root>
            {ship.answer !== null && <ShipResult answer={ship.answer} />}
            {/* Mounted only while open, as the web app's useOrderActions does — mounted, it reads the order. */}
            {editingReceipt && (
              <EditReceiptDialog
                open
                onOpenChange={setEditingReceipt}
                teamId={teamId}
                orderId={order.id}
                onSaved={rereadMarks}
              />
            )}
            <ShipConfirm
              picks={ship.asking}
              marketplace={marketplace}
              title={shipLabel}
              confirmLabel={shipLabel}
              onClose={ship.close}
              onConfirm={async () => {
                await ship.confirm();
              }}
            />
            </>
          ) : (
            <>
              {push.isError && (
                <Alert.Root status="error" data-testid="swx-send-error">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>{t("swx:panel.send.failed")}</Alert.Title>
                    <Alert.Description data-testid="swx-send-error-message">{rpcError(push.error)}</Alert.Description>
                  </Alert.Content>
                </Alert.Root>
              )}

              {push.isSuccess && answer ? (
                <Alert.Root status="success" data-testid={answer.created ? "swx-send-created" : "swx-send-updated"}>
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>{answer.created ? t("swx:panel.send.created") : t("swx:panel.send.updated")}</Alert.Title>
                    <Alert.Description>
                      {answer.created
                        ? t("swx:panel.send.createdBody", { number: read.orderSn, team: current?.teamName ?? "" })
                        : t("swx:panel.send.updatedBody", { number: read.orderSn })}
                    </Alert.Description>
                    <HStack gap="2" mt="2" wrap="wrap">
                      {link && (
                        <Button asChild size="xs" variant="outline" data-testid="swx-send-open-draft">
                          <Link href={link} target="_blank" rel="noreferrer">
                            <Icon as={ExternalLink} boxSize="3.5" />
                            {t("swx:panel.send.openDraft")}
                          </Link>
                        </Button>
                      )}
                      <Button size="xs" variant="ghost" onClick={send} disabled={uploading} data-testid="swx-send-again">
                        <Icon as={RotateCw} boxSize="3.5" />
                        {t("swx:panel.send.again")}
                      </Button>
                    </HStack>
                  </Alert.Content>
                </Alert.Root>
              ) : (
                <Stack gap="1">
                  <Button
                    colorPalette="brand"
                    w="full"
                    onClick={send}
                    loading={busy || marking}
                    disabled={busy || marking || uploading || teamId === 0n}
                    data-testid="swx-send"
                    data-mode={isDraft ? "update" : "send"}
                  >
                    <Icon as={Send} boxSize="4" />
                    {isDraft ? t("swx:panel.send.update") : t("swx:panel.send.button")}
                  </Button>
                  {isDraft && (
                    <Text fontSize="xs" color="fg.muted" data-testid="swx-send-update-note">
                      {t("swx:panel.send.updateNote")}
                    </Text>
                  )}
                  {teamId === 0n && (
                    <Text fontSize="xs" color="fg.muted" data-testid="swx-send-needs-team">
                      {t("swx:panel.send.needsTeam")}
                    </Text>
                  )}
                </Stack>
              )}
            </>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
