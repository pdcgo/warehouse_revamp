import { Badge, HStack, Link } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { OrderStatusBadge, orderStatusMeta } from "../../../../components/badges/OrderStatusBadge";
import { useTeam } from "../../../../features/team/TeamContext";
import { StorefrontMark } from "../../../components/StorefrontMark";
import { draftUrl, orderUrl } from "../../../servers";
import type { SystemMark as Mark } from "../marks";
import { usePushTeam } from "./TeamField";

// THE MARK OF A SHOPEE ORDER IN OUR SYSTEM (the-panel-marks-what-is-already-in-our-system) — on each row of the order
// list and on the order card, OUR ICON first (the extension's StorefrontMark — owner, A: on a row Shopee's status sits
// right above ours, and the icon says which one is ours), then:
//   an order  the web app's own OrderStatusBadge (the status's name and colour, as every app screen draws it), and the
//             count beside it when several orders carry the number (the newest's status is the one shown) — a LIVE
//             order first, counting only the live ones; Batal only when every order on the number is cancelled and no
//             draft holds it (../marks.ts, a-cancelled-order-can-be-sent-again-as-a-draft)
//   a draft   a neutral "Draf" badge — the web app's word for a draft
//   neither   nothing (not in the system yet); while the marks read, nothing either — no spinner per row
// A LINK opening that order (its detail page) or draft (the order form it seeds) in the web app, in a NEW tab — the
// panel keeps its place. From the root team for a selling team the person is not in, the link carries the team, as
// Open the Draft's does. Test ids: `swx-mark-<order number>`, `data-state="order|draft"`, and for an order
// `data-status` (the status's id: pending, shipped, cancel, …); the icon `swx-mark-icon-<order number>`.
export function SystemMark({ orderSn, mark }: { orderSn: string; mark: Mark | undefined }) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const teamId = usePushTeam();

  if (mark === undefined) {
    return null;
  }

  const team = current?.notMember ? teamId : undefined;
  const order = "order" in mark ? mark.order : undefined;
  const label = "order" in mark ? t("swx:panel.mark.openOrder") : t("swx:panel.mark.openDraft");

  return (
    <Link
      href={"order" in mark ? orderUrl(mark.order.id, team) : draftUrl(mark.draft.id, team)}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      // Above a list row's stretched button, so a click on the mark opens the web app, not the order's card.
      position="relative"
      zIndex="1"
      flexShrink={0}
      textDecoration="none"
      _hover={{ textDecoration: "none", opacity: 0.85 }}
      focusVisibleRing="outside"
      rounded="l1"
      data-testid={`swx-mark-${orderSn}`}
      data-state={order ? "order" : "draft"}
      data-status={order ? (orderStatusMeta(order.status)?.id ?? "unknown") : undefined}
    >
      <HStack gap="1">
        <StorefrontMark size={16} testId={`swx-mark-icon-${orderSn}`} />
        {order ? (
          <>
            <OrderStatusBadge status={order.status} testId={`swx-mark-status-${orderSn}`} />
            {order.count > 1 && (
              <Badge
                variant="outline"
                colorPalette="gray"
                title={t("swx:panel.mark.several", { n: order.count })}
                data-testid={`swx-mark-count-${orderSn}`}
              >
                {order.count}
              </Badge>
            )}
          </>
        ) : (
          <Badge variant="outline" colorPalette="gray" data-testid={`swx-mark-draft-${orderSn}`}>
            {t("swx:panel.mark.draft")}
          </Badge>
        )}
      </HStack>
    </Link>
  );
}
