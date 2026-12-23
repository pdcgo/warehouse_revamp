import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Icon, Table } from "@chakra-ui/react";
import { Plus } from "lucide-react";

import type { RowParcel, RowTagsEditing } from "./CustomShipmentRowTags";
import { CustomShipmentRowTags } from "./CustomShipmentRowTags";
import { useMayTagParcel } from "./tagQueries";

/**
 * A LIST ROW'S TAG CELL — it opens Ubah Tag, not the parcel, for whoever may tag: a round grey + while it holds none, and
 * the cell alone a step darker under the pointer (a-tag-cell-offers-a-plus-and-opens-its-editor). A monitor has no editor,
 * so the click opens the parcel. Both custom-shipment lists draw it, the team's inbound rows too.
 */
export function CustomShipmentTagCell({ parcel, identity, tags }: { parcel: RowParcel; identity: ReactNode; tags: RowTagsEditing }) {
  const { t } = useTranslation();
  const opens = useMayTagParcel(parcel);
  const id = parcel.id.toString();

  return (
    <Table.Cell
      data-testid={`custom-shipment-list-tags-cell-${id}`}
      data-opens={opens ? "tags" : undefined}
      // `&&&` — over the row's own lighting (ROW_OPENS).
      css={opens ? { "&&&:is(:hover, [data-hover])": { bg: "bg.emphasized" } } : undefined}
      onClick={
        opens
          ? (e) => {
              e.stopPropagation();
              tags.onEditingChange(true);
            }
          : undefined
      }
    >
      {opens && parcel.tags.length === 0 && (
        <Badge
          colorPalette="gray"
          variant="subtle"
          rounded="full"
          boxSize="6"
          p="0"
          justifyContent="center"
          role="img"
          aria-label={t("customShipment.table.addTag")}
          data-testid={`custom-shipment-list-tags-add-${id}`}
        >
          <Icon as={Plus} boxSize="3.5" />
        </Badge>
      )}
      <CustomShipmentRowTags parcel={parcel} identity={identity} phone={false} narrow tags={tags} />
    </Table.Cell>
  );
}
