import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { RowTagsPopup } from "../../../components/chrome/RowTagsPopup";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import { ProductIdentityCard } from "../ProductIdentityCard";
import { ProductTagsBox } from "./ProductTagsBox";
import { tagsOfProduct } from "./productTags";
import { useProductTags } from "./tagQueries";

// A PRODUCT'S TAGS EDITED FROM A LIST'S ROW (backlog #235, ubah-tag-is-in-every-tagged-lists-row-menu). The selling team's
// product list (the catalogue and its archive — the root team's pick of a team too) offers *Ubah Tag* in the row's ⋯
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click: tags are not crucial) to whoever may tag the
// product — the product page's own gate (tagQueries `mayTagProduct`: the product's writers in the team that owns it,
// never a monitor; the team's CS reads only). It opens the shared row-tag shell (components/chrome/RowTagsPopup):
//
//   desktop row    ⋯ → Ubah Tag → a dialog as the menu's other edits open, *Tag · <the product's code>*, ×, Selesai
//   phone block    ⋯ → Ubah Tag → a bottom sheet
//
// Inside it THE PRODUCT PAGE'S OWN TAG BOX (ProductTagsBox, `compact`: no hint line, no *Kelola tag produk* — the admins'
// rename and delete stay on the product's page): add from the products' list, *Buat tag*, × on a custom tag; Root and the
// Administrator also *Buat tag sistem* and × on a system tag; the app's `need_reprint_code` locked for everyone. One write
// path (tagQueries `useProductTags`): the answer is set into every cached list page holding the product, its page and the
// stock lists, so the row's chips change in place; then the products re-read — a Tag-filtered list drops a row that no
// longer carries a picked tag, and its popup goes with it (the list looks the row up on its current page).
//
// The warehouse's stock list (features/inventory/WarehouseStockList) offers none: nobody who reads it owns the product —
// a warehouse never does, and Root and the Administrator read it from the root team's Inventory.

/** A list row's product — its id, the team that owns it, its own tags as the list read them (`Product.tags`), and what its identity card says. */
export type RowProduct = Pick<Product, "id" | "teamId" | "tags" | "name" | "productCode" | "defaultImageUrl" | "defaultImageThumbnailUrl">;

export function ProductRowTagsPopup({
  product,
  rowRef,
  phone,
  open,
  onOpenChange,
  returnFocus,
}: {
  product: RowProduct;
  /** The row's name as its menu's title says it — the product's code. Also the popup's test ids, as the row's own. */
  rowRef: string;
  phone: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where a desktop dialog leaves the focus once closed — the row's ⋯ (the list mounts the popup beside its rows). */
  returnFocus?: () => HTMLElement | null;
}) {
  const { t } = useTranslation();

  return (
    <RowTagsPopup
      open={open}
      onOpenChange={onOpenChange}
      title={t("products.tags.rowTitle", { code: rowRef })}
      phone={phone}
      testIds={{
        popup: `product-list-tag-popup-${rowRef}`,
        close: `product-list-tag-close-${rowRef}`,
        done: `product-list-tag-done-${rowRef}`,
      }}
      returnFocus={returnFocus}
    >
      <Stack gap="section">
        <ProductIdentityCard product={product} testId={`product-list-tag-product-${rowRef}`} />
        <RowTagsBox product={product} />
      </Stack>
    </RowTagsPopup>
  );
}

/** The product page's box, on this row's product — read and written through the one tags API. */
function RowTagsBox({ product }: { product: RowProduct }) {
  const api = useProductTags({ id: product.id, teamId: product.teamId });

  return <ProductTagsBox productId={product.id} tags={tagsOfProduct(product)} api={api} compact />;
}
