import { useEffect, useState } from "react";
import { Combobox, Portal, Spinner, useListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ProductListItem } from "../../components/products/ProductListItem";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { useDebounced } from "../../lib/useDebounced";
import { type StockSkuRow, useStockSkus } from "./queries";

// Adds a product to what was found on a rack. Found goods need not be on that rack's list, so this searches every product
// the warehouse has had, on the server. A pick is handed over and the field empties, ready for the next one.
export function AddFoundSku({
  warehouseId,
  taken,
  onAdd,
}: {
  warehouseId: bigint;
  /** Already on the form — never offered twice. */
  taken: bigint[];
  onAdd: (row: StockSkuRow) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const query = useStockSkus({ warehouseId, q: useDebounced(search.trim()), page: 1, pageSize: 20 });

  const { collection, set } = useListCollection<StockSkuRow>({
    initialItems: [],
    itemToString: (r) => r.name,
    itemToValue: (r) => r.skuId.toString(),
  });
  const takenKey = taken.join(",");
  useEffect(() => {
    const ids = takenKey.split(",");
    set((query.data?.rows ?? []).filter((r) => !ids.includes(r.skuId.toString())));
  }, [query.data, takenKey, set]);

  return (
    <Combobox.Root
      openOnClick
      collection={collection}
      value={[]}
      selectionBehavior="clear"
      onValueChange={(e) => {
        const row = collection.items.find((r) => r.skuId.toString() === e.value[0]);
        if (row) onAdd(row);
      }}
      {...searchOnlyWhatIsTyped(setSearch)}
      data-testid="adjust-add"
    >
      <Combobox.Control>
        <Combobox.Input placeholder={t("stock.adjust.addPlaceholder")} aria-label={t("stock.adjust.add")} />
        <Combobox.IndicatorGroup>
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Portal>
        <Combobox.Positioner>
          <Combobox.Content>
            {query.data === undefined ? (
              <Combobox.Empty>
                {query.isError ? t("stock.adjust.addFailed") : <Spinner size="sm" colorPalette="brand" />}
              </Combobox.Empty>
            ) : (
              <>
                <Combobox.Empty>{t("stock.adjust.addEmpty")}</Combobox.Empty>
                {collection.items.map((row) => (
                  <Combobox.Item item={row} key={row.skuId.toString()} data-testid={`adjust-add-option-${row.productCode}`}>
                    {/* Its picture and its OWNER: two teams' "Kaos Polos" are two products here. */}
                    <ProductListItem
                      product={{
                        id: row.skuId,
                        teamId: row.teamId,
                        productCode: row.productCode,
                        name: row.name,
                        defaultImageThumbnailUrl: row.imageUrl,
                      }}
                      teamName={row.ownerName}
                    />
                  </Combobox.Item>
                ))}
              </>
            )}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}
