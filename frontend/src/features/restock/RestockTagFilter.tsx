import { useTranslation } from "react-i18next";

import type { TagFilterProps } from "./TagFilterField";
import { TagFilterField } from "./TagFilterField";

// THE TAG FILTER on both restock lists (backlog #87, live — a-restock-tag-is-system-or-custom: the restock list filters by
// tag). A restock is shown when it carries ANY of the picked tags (the owner's accept, the-restock-tags-prototype-is-accepted:
// *Barang kurang* + *Barang rusak* together is the problem list). It searches the APP-WIDE list — every team's tags, system
// and custom, since a restock's tags are seen and filtered on both sides
// (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps). The field itself is TagFilterField.
export function RestockTagFilter(props: TagFilterProps) {
  const { t } = useTranslation();

  return (
    <TagFilterField
      {...props}
      words={{
        all: t("restock.tags.filterAll"),
        search: t("restock.tags.filterSearch"),
        empty: t("restock.tags.filterEmpty"),
        noMatch: t("restock.tags.noMatch"),
      }}
      testId="restock-tag-filter"
    />
  );
}
