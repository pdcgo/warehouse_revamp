import type { MouseEvent, ReactNode } from "react";
import { Avatar, Badge, Button, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Package } from "lucide-react";

import { CopyText } from "../chrome/CopyText";

export interface ProductListItemProps {
  // Any product-shaped object — a Product, or the trimmed shape a list RPC returns. Everything is
  // optional so a caller can pass whatever slice it has.
  product: {
    id?: bigint;
    teamId?: bigint;
    productCode?: string;
    name?: string;
    defaultImageUrl?: string;
    defaultImageThumbnailUrl?: string;
  };
  /** READY stock — on a shelf now, sellable. OPTIONAL: omit it and no stock is shown ("optional
   * show"). It lives in inventory_service (OwnerStockByIds), not on Product, so the CALLER supplies
   * it — and the caller also decides WHICH warehouse it describes, since stock is held per building. */
  stock?: bigint;
  /** ONGOING stock — ordered on restocks the warehouse has not accepted yet (#209's word for it).
   *
   * Shown only when it is > 0, unlike `stock`. The two follow OPPOSITE rules on purpose: a ready
   * count of 0 is the case most worth seeing ("out of stock"), while nothing ongoing is simply
   * the normal state of most products, and a badge saying so on every row is noise. */
  ongoing?: bigint;
  /** The owning team's name. Not on Product either — only `teamId` — so the caller resolves ids →
   * names in ONE batch call (e.g. TeamByIds) and passes it down. Falls back to "Team #<id>". */
  teamName?: string;
  // Optional trailing content: actions, a check, etc.
  action?: ReactNode;
  /** Presentation size. "md" (default) is the compact list row; "lg" enlarges the image and title for
   * use as a detail-page header, where the product is the subject rather than one row among many. */
  size?: "md" | "lg";
  /**
   * Makes the COVER clickable — for opening the picture at a size somebody can actually read (owner).
   *
   * A list cover is ~32px: enough to say "a product is here", not enough to tell two similar packs
   * apart, which is the decision being made while a line is being substituted. Omit it and the
   * avatar is exactly what it always was — static, not focusable, not announced as a control — so
   * every screen already using this component is untouched. It is handed the click, so an item inside a row that opens
   * its record stops it there (`event.stopPropagation()`) and the picture opens without the row.
   */
  onImageClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  /**
   * Makes the SKU COPYABLE — a click puts it on the clipboard (`CopyText`), for a screen where the SKU is carried into
   * another system: a marketplace listing, a supplier's sheet (owner, on the products list: *"sku copyable"*). The click
   * does not reach a clickable row. Omit it and the SKU is plain text, as on every screen that does not need it.
   */
  productCodeCopyable?: boolean;
  /**
   * The owning team's badge — on unless turned off, for a list where the team says nothing to the person reading it
   * (the product picker on a phone, owner 2026-12-22).
   */
  showTeam?: boolean;
  /** Anything under the name and SKU — a screen's own badges, where it wants them under the SKU rather than at the end. */
  below?: ReactNode;
}

// ProductListItem is the shared way to show a product (#128): its cover image, name + SKU, the owning
// team, and — optionally — ready stock. It is PRESENTATIONAL and fetches nothing: a list renders many
// of these, so resolving stock or team names per item would be an N+1. The caller batches those and
// passes them in. Everything that renders "a product in a list" should use this.
export const description =
  "The shared way to show a product — cover image (or a placeholder), name + SKU, the owning team, and optional stock badges: READY (on a shelf now, shown even at 0, because out-of-stock is the case worth seeing) and ONGOING (on an unaccepted restock, shown only when there is some). Pass `onImageClick` and the cover becomes a real button (focusable, labelled with the product's name) for opening the picture at a readable size; omit it and the avatar is static, as it is on every screen that does not need it. Pass `skuCopyable` and the SKU copies on a click (CopyText), without opening the row it sits on.";

export function ProductListItem({
  product,
  stock,
  ongoing,
  teamName,
  action,
  size = "md",
  onImageClick,
  productCodeCopyable = false,
  showTeam = true,
  below,
}: ProductListItemProps) {
  const { t } = useTranslation();
  const large = size === "lg";

  // The thumbnail is the list-sized render; the full image is the fallback. A product may have
  // NEITHER — Avatar.Fallback then shows the package icon, which also covers a URL that 404s.
  const cover = product.defaultImageThumbnailUrl || product.defaultImageUrl;

  const title =
    product.name ||
    product.productCode ||
    (product.id !== undefined ? t("productListItem.productFallback", { id: product.id.toString() }) : "");
  // Don't repeat the SKU underneath when it IS the title (a product with no name).
  const productCode = product.productCode && product.productCode !== title ? product.productCode : undefined;

  const team = !showTeam
    ? undefined
    : teamName ||
    (product.teamId !== undefined
      ? t("productListItem.teamFallback", { id: product.teamId.toString() })
      : undefined);

  // `stock` is optional and 0n is FALSY — so the "show it?" test must be `!== undefined`. A plain
  // `if (stock)` would hide the out-of-stock case, which is the one worth seeing.
  const showStock = stock !== undefined;
  const inStock = stock !== undefined && stock > 0n;

  // `ongoing`, by contrast, is shown ONLY when there is some — see the prop's note. So the plain
  // truthiness test that would be a bug above is exactly right here.
  const showOngoing = ongoing !== undefined && ongoing > 0n;

  // The cover itself, written once and rendered either bare or inside the button below.
  const avatar = (
    <Avatar.Root shape="rounded" size={large ? "2xl" : "md"} colorPalette="gray" flexShrink={0}>
      <Avatar.Fallback>
        <Icon as={Package} boxSize={large ? "6" : "4"} />
      </Avatar.Fallback>
      <Avatar.Image src={cover || undefined} alt={title} />
    </Avatar.Root>
  );

  return (
    <HStack gap="card" w="full" data-testid={`product-list-item-${product.id ?? ""}`}>
      {/* ⚠ A REAL BUTTON WHEN IT IS CLICKABLE, AND NOTHING AT ALL WHEN IT IS NOT.
          An `onClick` on a plain box is unreachable by keyboard and silent to a screen reader, so the
          clickable form is a Chakra `Button` — stripped to nothing visually (`variant="plain"`, no
          padding) but carrying the focus ring, the label and `type="button"`, which is what stops it
          submitting the form it may be sitting inside.

          With no handler the avatar is rendered bare, exactly as it always was: no extra element, no
          focus stop in the middle of a long list. */}
      {onImageClick ? (
        <Button
          type="button"
          variant="plain"
          p="0"
          h="auto"
          minW="auto"
          flexShrink={0}
          cursor="pointer"
          aria-label={t("productListItem.viewImage", { name: title })}
          data-testid={`product-list-item-image-${product.id ?? ""}`}
          onClick={onImageClick}
        >
          {avatar}
        </Button>
      ) : (
        avatar
      )}

      <Stack gap="0.5" flex="1" minW="0">
        <Text fontWeight="medium" fontSize={large ? "lg" : undefined} lineClamp={1} textAlign="start">
          {title}
        </Text>
        <HStack gap="2" minW="0">
          {productCode &&
            (productCodeCopyable ? (
              <Text as="span" fontSize="xs" color="fg.muted" flexShrink={0}>
                <CopyText value={productCode} fontSize="xs" testId={`product-list-item-sku-${product.id ?? ""}`} />
              </Text>
            ) : (
              <Text fontSize="xs" color="fg.muted" lineClamp={1} flexShrink={0}>
                {productCode}
              </Text>
            ))}
          {team && (
            <Badge colorPalette="gray" size="xs" lineClamp={1}>
              {team}
            </Badge>
          )}
        </HStack>
        {below}
      </Stack>

      {/* Ready first, then ongoing: what is here now is the number the decision rests on, and what
          is coming only qualifies it. Read the other way round, a big ongoing count reads as stock. */}
      {showStock && (
        <Badge
          colorPalette={inStock ? "success" : "error"}
          flexShrink={0}
          data-testid={`product-list-item-stock-${product.id ?? ""}`}
        >
          {inStock ? t("productListItem.stock", { n: stock.toString() }) : t("productListItem.outOfStock")}
        </Badge>
      )}

      {showOngoing && (
        <Badge
          colorPalette="info"
          variant="subtle"
          flexShrink={0}
          data-testid={`product-list-item-ongoing-${product.id ?? ""}`}
        >
          {t("productListItem.ongoing", { n: ongoing.toString() })}
        </Badge>
      )}

      {action}
    </HStack>
  );
}
