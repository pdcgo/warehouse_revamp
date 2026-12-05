import { useState } from "react";
import { Alert, Badge, Box, Button, Card, Field, HStack, Icon, Link, Separator, Stack, Text } from "@chakra-ui/react";
import { ExternalLink, RotateCw, Send } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { OrderStatusBadge, orderStatusMeta } from "../../../../components/badges/OrderStatusBadge";
import { ShopSelect } from "../../../../components/pickers/ShopSelect";
import { TeamSelect } from "../../../../components/teams/TeamSelect";
import { useShopOptions } from "../../../../features/shops/queries";
import { useTeam } from "../../../../features/team/TeamContext";
import { useTeamDetail } from "../../../../features/teams/queries";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { TeamType } from "../../../../gen/warehouse/team/v1/team_pb";
import { draftUrl, orderUrl } from "../../../servers";
import { draftPushOf } from "../../../shopee/draftPush";
import type { ShopeeOrderRead } from "../../../shopee/types";
import { usePushOrderDraft, useSystemMarks } from "../queries";
import { TeamField, usePushTeam } from "./TeamField";

// SEND TO — where the draft goes (team, shop, warehouse) and the ONE primary action, Send as Draft.
//
// Every pick is optional to the draft but the team, which scopes the push (`team_id`): the shop and the warehouse
// open on the obvious answer — the team's ONLY Shopee shop the person may write on, the team's default warehouse
// (#145, as the order form) — and the person may change or clear them. The answer is said in place: created (with a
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
export function SendCard({
  read,
  channelId,
  onBusy,
}: {
  read: ShopeeOrderRead;
  channelId: bigint;
  onBusy: (busy: boolean) => void;
}) {
  const teamId = usePushTeam();

  // A different team is a different set of shops and warehouses: the picks start over.
  return <SendCardForTeam key={teamId.toString()} teamId={teamId} read={read} channelId={channelId} onBusy={onBusy} />;
}

function SendCardForTeam({
  teamId,
  read,
  channelId,
  onBusy,
}: {
  teamId: bigint;
  read: ShopeeOrderRead;
  channelId: bigint;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const push = usePushOrderDraft();
  const busy = push.isPending;

  // `null` = untouched, so the obvious answer below shows until the person picks.
  const [shopPick, setShopPick] = useState<bigint | null>(null);
  const [warehousePick, setWarehousePick] = useState<bigint | null>(null);

  // The SAME read ShopSelect makes for `writable` — one request.
  const shops = useShopOptions({ teamId, writable: true, status: "open" });
  const shopee = (shops.data ?? []).filter((shop) => shop.marketplace === Marketplace.SHOPEE);
  const shopId = shopPick ?? (shopee.length === 1 ? shopee[0]!.id : 0n);

  const team = useTeamDetail({ teamId, enabled: teamId > 0n });
  const warehouseId = warehousePick ?? team.data?.info?.defaultWarehouseId ?? 0n;

  // The order's mark for this team — the order card's read (no order number, no read and no mark, as the card).
  const marks = useSystemMarks([read.orderSn]);
  const mark = read.orderSn !== "" ? marks.data?.[read.orderSn] : undefined;
  const order = mark !== undefined && "order" in mark ? mark.order : undefined;
  const isDraft = mark !== undefined && "draft" in mark;
  // The FIRST answer is awaited (a re-read after Kirim keeps the last mark); a failed read is no mark.
  const marking = marks.isLoading;

  const send = () => {
    onBusy(true);
    push.mutate(draftPushOf(read, { teamId, shopId, warehouseId, shipmentChannelId: channelId }), {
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
                    marketplace={Marketplace.SHOPEE}
                    value={shopId}
                    placeholder={t("swx:panel.send.pickShop")}
                    disabled={busy || teamId === 0n}
                    onChange={setShopPick}
                  />
                </Box>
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

              <Text fontSize="xs" color="fg.muted" data-testid="swx-send-may-miss">
                {t("swx:panel.order.draftMayMiss")}
              </Text>
            </>
          )}

          {order ? (
            // Outline, not the subtle fill: the status badge keeps the colours it has on every app screen (a sky
            // "packed" badge disappears into the info tone's fill).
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
                </HStack>
              </Alert.Content>
            </Alert.Root>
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
                      <Button size="xs" variant="ghost" onClick={send} data-testid="swx-send-again">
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
                    disabled={busy || marking || teamId === 0n}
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
