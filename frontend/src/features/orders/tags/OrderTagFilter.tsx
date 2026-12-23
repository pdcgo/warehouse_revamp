import { useTranslation } from "react-i18next";

import type { TagFilterProps } from "../../restock/TagFilterField";
import { TagFilterField } from "../../restock/TagFilterField";

// THE TAG FILTER on both order lists (backlog #100, live: the-order-tags-prototype-is-accepted — its pick goes to the server
// as `tag_ids`, inside the list's one scope). It searches the ORDERS' one list — every team's order tags, system and custom
// (orders-have-their-own-tag-list: a restock tag is never offered here). The field itself is TagFilterField.
export function OrderTagFilter(props: TagFilterProps) {
  const { t } = useTranslation();

  return (
    <TagFilterField
      {...props}
      words={{
        all: t("orders.tags.filterAll"),
        search: t("orders.tags.filterSearch"),
        empty: t("orders.tags.filterEmpty"),
        noMatch: t("orders.tags.noMatch"),
      }}
      testId="order-tag-filter"
    />
  );
}
