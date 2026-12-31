import { useTranslation } from "react-i18next";
import { Avatar, Badge, Box, Flex, Grid, HStack, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import { Package } from "lucide-react";

import { IdentityCard } from "../../../components/chrome/IdentityCard";
import { IconHint } from "../../../components/feedback/IconHint";
import { RackPill } from "../../../features/inventory/RackPill";
import { type FoundRequest, FoundRequestApproveBlock, FoundRequestPostType } from "../../../gen/warehouse/inventory/v1/found_request_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import { formatRupiahNumber } from "../../../lib/money";
import { POST, blockTextOf, orderPathOf } from "./found";

// THE PARTS OF ONE FOUND — drawn the same in the table's row, the phone's block, the Rincian and the two confirms.

/** WHICH FOUND A DIALOG IS ABOUT — the product, whose and on which rack, and how many (an-act-names-its-record-and-its-status-move). */
export function FoundIdentityCard({
  request: r,
  product,
  team,
  testId,
}: {
  request: FoundRequest;
  /** The catalogue's product, for its picture alone: the name is the report's own. */
  product?: Product;
  team?: string;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <IdentityCard
      picture={
        <Avatar.Root shape="rounded" variant="subtle" colorPalette="gray" boxSize="10" flexShrink={0}>
          <Avatar.Fallback>
            <Icon as={Package} boxSize="5" />
          </Avatar.Fallback>
          <Avatar.Image src={product?.defaultImageThumbnailUrl || product?.defaultImageUrl || undefined} alt="" />
        </Avatar.Root>
      }
      title={<Text lineClamp={2}>{r.productName || r.productCode}</Text>}
      under={
        <>
          {team && (
            <Text fontSize="xs" color="fg.muted" truncate>
              {team}
            </Text>
          )}
          <RackPill label={r.rackCode} small />
        </>
      }
      status={
        <Span fontWeight="bold" whiteSpace="nowrap">
          {t("foundRequest.table.units", { count: Number(r.stockCount) })}
        </Span>
      }
      testId={testId}
    />
  );
}

/**
 * UNDER ITS STATUS — where the found came from, or what holds it: the lost order whose parcel it is (a click goes there,
 * never the row), then *Laporan Anda* on one's own report and *Opname #15* while a count holds the product on that rack.
 * Nothing on a plain one. The whole sentence is the badge's tooltip and the Rincian's.
 */
export function FoundSource({ request: r, withBlock }: { request: FoundRequest; withBlock: boolean }) {
  const { t } = useTranslation();
  const why = withBlock ? blockTextOf(r, t) : "";
  if (r.orderId <= 0n && !why) return null;
  const own = r.block === FoundRequestApproveBlock.OWN_REPORT;

  return (
    <HStack gap="1.5" wrap="wrap">
      {r.orderId > 0n && (
        <Badge asChild colorPalette="primary" flexShrink={0} _hover={{ textDecoration: "underline" }} data-testid={`found-request-order-${r.id}`}>
          <RouterLink to={orderPathOf(r)} onClick={(e) => e.stopPropagation()}>
            {t("foundRequest.table.order", { id: r.orderId.toString() })}
          </RouterLink>
        </Badge>
      )}
      {why && (
        <IconHint hint={why} testId={`found-request-block-${r.id}-tip`}>
          <Badge colorPalette={own ? "gray" : "warning"} flexShrink={0} data-testid={`found-request-block-${r.id}`} data-block={r.block}>
            {own ? t("foundRequest.block.ownReportShort") : t("foundRequest.block.beingCountedShort", { id: r.countingSessionId.toString() })}
          </Badge>
        </IconHint>
      )}
    </HStack>
  );
}

/** The found's value by kind: the losses it claims back, and the stock it adds with no money. */
const valuesOf = (r: FoundRequest) =>
  [
    { key: "claim", type: FoundRequestPostType.CLAIM, amount: r.claimedAmount, testId: `found-request-claimed-${r.id}` },
    { key: "mint", type: FoundRequestPostType.MINT, amount: r.mintedAmount, testId: `found-request-minted-${r.id}` },
  ].filter((x) => x.amount > 0);

/** WHAT APPROVING POSTS, or what it posted — the kind a badge, its money small beside it. A dash when neither. */
export function FoundValue({ request: r }: { request: FoundRequest }) {
  const { t } = useTranslation();
  const values = valuesOf(r);
  if (values.length === 0) return <Text color="fg.muted">—</Text>;

  return (
    // One width for the kinds, so the money starts on one line down the column.
    <Grid templateColumns="4.875rem max-content" columnGap="2" rowGap="1" alignItems="center" fontSize="sm">
      {values.map((x) => (
        <Box key={x.key} display="contents" data-testid={x.testId}>
          <Badge colorPalette={POST[x.type].color} justifySelf="start">
            {t(POST[x.type].key)}
          </Badge>
          <Span fontSize="xs" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
            {formatRupiahNumber(x.amount)}
          </Span>
        </Box>
      ))}
    </Grid>
  );
}

/** The kinds alone — a phone's card, which leaves the money to the Rincian. */
export function FoundKinds({ request: r }: { request: FoundRequest }) {
  const { t } = useTranslation();
  const values = valuesOf(r);
  if (values.length === 0) return null;

  return (
    <HStack gap="1.5" wrap="wrap" data-testid={`found-request-kinds-${r.id}`}>
      {values.map((x) => (
        <Badge key={x.key} colorPalette={POST[x.type].color}>
          {t(POST[x.type].key)}
        </Badge>
      ))}
    </HStack>
  );
}

/**
 * What the found is worth, one line per kind. Under the Rincian's lines (`underLines`) each says *Total …* in words: a badge
 * there would read as one more line.
 */
export function FoundTotals({ request: r, underLines = false }: { request: FoundRequest; underLines?: boolean }) {
  const { t } = useTranslation();

  return (
    <Stack gap="1.5" fontSize="sm">
      {valuesOf(r).map((x) => (
        <Flex key={x.key} align="center" justify="space-between" gap="3" data-testid={`found-total-${x.key}`}>
          {underLines ? (
            <Span color="fg.muted">{t(x.key === "claim" ? "foundRequest.post.totalClaim" : "foundRequest.post.totalMint")}</Span>
          ) : (
            <Badge colorPalette={POST[x.type].color}>{t(POST[x.type].key)}</Badge>
          )}
          <Span fontWeight="bold" fontVariantNumeric="tabular-nums">
            {formatRupiahNumber(x.amount)}
          </Span>
        </Flex>
      ))}
    </Stack>
  );
}
