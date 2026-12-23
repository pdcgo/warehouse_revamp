import { Avatar, Icon, Text } from "@chakra-ui/react";
import { Package } from "lucide-react";

import { CopyText } from "../../components/chrome/CopyText";
import { IdentityCard } from "../../components/chrome/IdentityCard";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";

/** WHICH PRODUCT a dialog is about — its picture, its name, and its code to copy. */
export function ProductIdentityCard({
  product,
  testId,
}: {
  product: Pick<Product, "name" | "productCode" | "defaultImageUrl" | "defaultImageThumbnailUrl">;
  testId: string;
}) {
  return (
    <IdentityCard
      picture={
        <Avatar.Root shape="rounded" variant="subtle" colorPalette="gray" boxSize="10" flexShrink={0}>
          <Avatar.Fallback>
            <Icon as={Package} boxSize="5" />
          </Avatar.Fallback>
          <Avatar.Image src={product.defaultImageThumbnailUrl || product.defaultImageUrl || undefined} alt="" />
        </Avatar.Root>
      }
      title={<Text lineClamp={2}>{product.name || product.productCode}</Text>}
      under={<CopyText value={product.productCode} mono maxW="full" testId={`${testId}-code`} />}
      testId={testId}
    />
  );
}
