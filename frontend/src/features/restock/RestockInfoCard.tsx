import { useTranslation } from "react-i18next";

import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useTeamsByIds } from "../teams/queries";
import { BoxInfoCard } from "./BoxInfoCard";

// WHICH RESTOCK THIS IS, AT A GLANCE — a grey card of what the box is, for a dialog that acts on the box from a list
// row: Tandai Tiba (the-tandai-tiba-dialog-shows-the-restock). Ubah Tag edits something ON the restock and draws the
// shorter RestockIdentityCard instead (the-ubah-tag-popup-shows-the-restock).
//
//   ╭───────────────────────────────────────────╮
//   │ Dari                          Toko Melati │   ← the warehouse reads who sent it; the selling team, where to
//   │ Kurir                        [JNE] JNE    │   ← the courier's logo, then its name
//   │ Resi                     JNE0123456789 ⧉  │   ← copyable; *Tanpa resi* when there is none
//   │ Produk                 3 produk · 64 pcs  │
//   ╰───────────────────────────────────────────╯
//
// DRAWN AS THE OWNER'S PICTURE (2026-12-16: *"infonya restok di tandai tiba buat seperti di gambar"*,
// the-tandai-tiba-restock-info-is-drawn-as-the-picture): a grey ground and no border, each fact's label at the left and
// its value at the right, bold — the team by name alone, no picture. The courier and the resi are each their own row
// (owner: *"bedakan kurir dan resinya"*). The team and the courier are name lookups (`referenceQuery`) — the lists' own
// reads have cached them already.

export function RestockInfoCard({
  request,
  side,
  testId,
}: {
  request: RestockRequest;
  /** Whose list it is: the warehouse reads the team it is FROM, the selling team the warehouse it goes TO. */
  side: "warehouse" | "selling";
  /** The prefix of the card's test ids — `<testId>`, `-team`, `-courier`, `-receipt`, `-receipt-value`, `-products`. None: no ids (a copy drawn only for its height). */
  testId?: string;
}) {
  const { t } = useTranslation();
  const teamId = side === "warehouse" ? request.requestingTeamId : request.warehouseId;
  const team = useTeamsByIds({ ids: [teamId] }).data?.[teamId.toString()];
  const units = request.items.reduce((sum, item) => sum + item.count, 0n);

  return (
    <BoxInfoCard
      facts={[
        {
          part: "team",
          label: side === "warehouse" ? t("restock.table.from") : t("restock.table.warehouse"),
          value: team?.name ?? t("restock.teamRef", { id: teamId.toString() }),
        },
      ]}
      channelId={request.shipmentId}
      receipt={request.receipt}
      products={request.items.length}
      units={units}
      testId={testId}
    />
  );
}
