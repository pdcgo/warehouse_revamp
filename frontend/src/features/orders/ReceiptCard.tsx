import { useTranslation } from "react-i18next";
import { Card, Flex, Icon, Link, Spinner, Stack, Text } from "@chakra-ui/react";
import { ExternalLink, FileText, Image as ImageIcon } from "lucide-react";

import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { useOrderLabels } from "./labels";
import { useTeam } from "../team/TeamContext";

// The shipping receipt attached to the order, when one was — the courier's slip or the marketplace's
// PDF. Stays a CARD in the Info tab rather than becoming a Documents tab of its own (owner): an order
// has exactly one attachment today, and a tab holding one row is a click in front of a single fact.
//
// A PRIVATE document, so there is nothing to render inline from a stored URL — the row names the file
// and opens it through a short-lived signed URL fetched on the click: the seller's as the file's owner, the
// shipping warehouse's (and Root's) through the order — useOrderLabels (a-warehouse-prints-the-labels-of-orders-it-ships).
export function ReceiptCard({ order, teamId }: { order: Order; teamId: bigint | undefined }) {
  const { t } = useTranslation();

  return (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <Text fontSize="sm" fontWeight="medium" color="fg.muted">
            {t("orders.receipt")}
          </Text>
          <ReceiptFile order={order} teamId={teamId} />
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}

// The row alone — the file's name, AS THE LINK THAT OPENS IT (owner, on the warehouse's order page: *"resi tidak
// perlu open, buat jadi link saja"*, the-label-file-is-a-link): no Open button beside it. A button underneath — the URL is
// minted on the click, so there is no href to point at — drawn as a link. The warehouse's tabbed page wraps it in the
// card above; the two order pages of sections set it as a fact, where a card inside a card would be one frame too many.
export function ReceiptFile({ order, teamId }: { order: Order; teamId: bigint | undefined }) {
  const { t } = useTranslation();
  const { current } = useTeam();
  // The URL is fetched at the moment somebody asks for it rather than when the page loads. Resolving
  // it up front would mean a link that quietly expires while the page sits open, and a signed URL
  // minted for every order anybody merely looked at.
  const { openLabel, opening } = useOrderLabels();
  const openReceipt = () => openLabel({ teamId, teamType: current?.teamType, order });

  return (
    <Flex align="center" gap="2" data-testid="order-detail-receipt">
      <Icon
        as={order.receipt?.mimeType === "application/pdf" ? FileText : ImageIcon}
        boxSize="4"
        color="fg.muted"
      />
      <Link asChild colorPalette="brand" fontSize="sm" fontWeight="bold" minW="0">
        <button
          type="button"
          aria-busy={opening || undefined}
          title={t("orders.receiptOpen")}
          data-testid="order-receipt-open"
          onClick={() => {
            if (!opening) void openReceipt();
          }}
        >
          <Text as="span" lineClamp={1} textAlign="start">
            {order.receipt?.filename}
          </Text>
          <Icon as={ExternalLink} boxSize="3.5" flexShrink={0} />
        </button>
      </Link>
      {opening && <Spinner size="xs" color="fg.muted" />}
    </Flex>
  );
}
