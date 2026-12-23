import { useTranslation } from "react-i18next";

import type { TagFilterProps } from "../../restock/TagFilterField";
import { TagFilterField } from "../../restock/TagFilterField";

// THE TAG FILTER on both Products lists — the selling team's catalogue and the warehouse's held list (backlog #148, live: its
// pick goes to the server as `tag_ids`, ANY of them, inside the list's one count and page; in the address `?tag=1,2`). It
// searches the PRODUCTS' one list (products-have-their-own-tag-list) — never an order's or a restock's. The field itself is
// TagFilterField.
export function ProductTagFilter(props: TagFilterProps) {
  const { t } = useTranslation();

  return (
    <TagFilterField
      {...props}
      words={{
        all: t("products.tags.filterAll"),
        search: t("products.tags.filterSearch"),
        empty: t("products.tags.filterEmpty"),
        noMatch: t("products.tags.noMatch"),
      }}
      testId="product-tag-filter"
    />
  );
}
