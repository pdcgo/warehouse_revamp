import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { productClient } from "../../../api/clients";
import { PAGE_SIZE, ProductPickerShell } from "../../../components/products/ProductPickerShell";
import type { PickedProduct } from "../../../components/products/ProductSelect";
import { productListRowData, productsFromList } from "../../../features/products/adapt";

// THIS TEAM'S CATALOGUE, ticked into lines — the restock form's own picker. The shell OwnProductPicker draws, without its
// on-the-way / ready columns: those are inventory_service's figures, and a stock_thoni restock must not be decided on them.
// ProductList is scoped to the team, so another team's product can never be offered (restock_flow.md, "Periksa item
// terlampir" — the server refuses one anyway).
export function OwnCataloguePicker({
  teamId,
  value,
  onChange,
  trigger,
}: {
  teamId: bigint;
  value: bigint[];
  onChange: (products: PickedProduct[]) => void;
  trigger: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <ProductPickerShell
      scopeTeamId={teamId}
      noTeamMessage={t("productPicker.noTeam")}
      loadKey={`stock-own:${teamId}`}
      load={async ({ page, q }) => {
        const res = await productClient.productList({
          teamId,
          filter: { q },
          dataRequest: productListRowData(),
          page: { page, limit: PAGE_SIZE },
        });

        return { products: productsFromList(res.items, res.ids), total: Number(res.pageInfo?.totalItems ?? 0n) };
      }}
      value={value}
      onChange={onChange}
      trigger={trigger}
    />
  );
}
