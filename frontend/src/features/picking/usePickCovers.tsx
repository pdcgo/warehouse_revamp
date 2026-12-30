import { useState } from "react";

import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";

/**
 * THE CARDS' PICTURES — a pick's lines carry none, so each card's product is made of its line and the product read beside
 * it (`covers`). A picture opens big, only when there is one (a-small-picture-opens-its-preview): draw `preview` once.
 */
export function usePickCovers(covers: ReadonlyMap<string, Product> | undefined) {
  const [target, setTarget] = useState<PreviewTarget | null>(null);

  const coverOf = (productId: bigint, name: string, productCode: string) => {
    const product = covers?.get(productId.toString());
    const src = product?.defaultImageUrl || product?.defaultImageThumbnailUrl || "";

    return {
      product: {
        id: productId,
        name,
        productCode,
        defaultImageUrl: product?.defaultImageUrl,
        defaultImageThumbnailUrl: product?.defaultImageThumbnailUrl,
      },
      onImageClick: src ? () => setTarget({ src, title: name, caption: productCode }) : undefined,
    };
  };

  return { coverOf, preview: <ImagePreview target={target} onClose={() => setTarget(null)} /> };
}
