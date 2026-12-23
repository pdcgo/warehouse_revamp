import { useTranslation } from "react-i18next";

import type { TagFilterProps } from "../../restock/TagFilterField";
import { TagFilterField } from "../../restock/TagFilterField";

// THE TAG FILTER on both custom-shipment lists — the selling team's and the warehouse's queue (backlog #193;
// custom-shipments-have-their-own-tag-list). It searches the PARCELS' one list — every team's custom shipment tags, system and
// custom (an order, restock or product tag is never offered here). Its pick goes to the server as `tag_ids`, inside the list's
// one scope. The field itself is TagFilterField.
export function CustomShipmentTagFilter(props: TagFilterProps) {
  const { t } = useTranslation();

  return (
    <TagFilterField
      {...props}
      words={{
        all: t("customShipment.tags.filterAll"),
        search: t("customShipment.tags.filterSearch"),
        empty: t("customShipment.tags.filterEmpty"),
        noMatch: t("customShipment.tags.noMatch"),
      }}
      testId="custom-shipment-tag-filter"
    />
  );
}
