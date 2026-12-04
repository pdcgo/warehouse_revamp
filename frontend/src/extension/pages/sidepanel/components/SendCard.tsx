import { useState } from "react";
import { Alert, Box, Button, Card, Field, HStack, Icon, Link, Separator, Stack, Text } from "@chakra-ui/react";
import { ExternalLink, RotateCw, Send } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { ShopSelect } from "../../../../components/pickers/ShopSelect";
import { TeamSelect } from "../../../../components/teams/TeamSelect";
import { useShopOptions } from "../../../../features/shops/queries";
import { useTeam } from "../../../../features/team/TeamContext";
import { useTeamDetail } from "../../../../features/teams/queries";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { TeamType } from "../../../../gen/warehouse/team/v1/team_pb";
import { draftUrl } from "../../../servers";
import { draftPushOf } from "../../../shopee/draftPush";
import type { ShopeeOrderRead } from "../../../shopee/types";
import { usePushOrderDraft } from "../queries";
import { TeamField, usePushTeam } from "./TeamField";

// SEND TO — where the draft goes (team, shop, warehouse) and the ONE primary action, Send as Draft.
//
// Every pick is optional to the draft but the team, which scopes the push (`team_id`): the shop and the warehouse
// open on the obvious answer — the team's ONLY Shopee shop the person may write on, the team's default warehouse
// (#145, as the order form) — and the person may change or clear them. The answer is said in place: created (with a
// link to the draft in the web app and Send Again), updated (the same order number was already a draft), or the
// error with the form kept as it was.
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

  const send = () => {
    onBusy(true);
    push.mutate(draftPushOf(read, { teamId, shopId, warehouseId, shipmentChannelId: channelId }), {
      onSettled: () => onBusy(false),
    });
  };

  const answer = push.data;
  const draftId = answer?.draft?.id ?? 0n;
  // From the root team for a selling team the person is not in, the link carries the team, as the order form's do.
  const link = draftId > 0n ? draftUrl(draftId, current?.notMember ? teamId : undefined) : undefined;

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
                loading={busy}
                disabled={busy || teamId === 0n}
                data-testid="swx-send"
              >
                <Icon as={Send} boxSize="4" />
                {t("swx:panel.send.button")}
              </Button>
              {teamId === 0n && (
                <Text fontSize="xs" color="fg.muted" data-testid="swx-send-needs-team">
                  {t("swx:panel.send.needsTeam")}
                </Text>
              )}
            </Stack>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
