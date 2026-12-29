import { Navigate } from "react-router-dom";

import { canCreateBatch } from "../../features/restock/createBatch";
import { useTeam } from "../../features/team/TeamContext";
import { RestockFormPage } from "../restock-form";

// BUAT BATCH — the selling team's Owner creates a batch from stock already in a warehouse (the-selling-owner-creates-a-batch,
// docs/business/inventory/batch_decision.md): opened from *Produk ▸ Batch*'s *Buat Batch* (`/products/batches/new`),
// received by the warehouse at Terima, after which it is a batch.
//
// THE RESTOCK FORM, TRIMMED (point 5 part 2, A) — never a copy of it: RestockFormPage with `createBatch` draws the
// supplier, the product lines typed as a UNIT price, the warehouse, the note and the summary of goods, and no *Pembayaran
// dan Paket*; it sends RestockRequestCreate with `kind` CREATE_BATCH and reads the open-loss notice from the server
// (CreatedBatchOpenLosses). A rule changed on the restock form's lines reaches this page by itself.
//
// ⚠ my spec — WHO REACHES THE FORM: the selling Owner and up (`canCreateBatch`, the button's own gate). The selling Admin
// or CS, and a monitored team, typing the address land on *Produk ▸ Batch* instead — the server refuses them anyway
// (create_batch_owner_only), and a form they cannot send is no use to them.
export function BatchCreatePage() {
  const { current } = useTeam();

  // The team is settled before this mounts (the route's ByTeamType); until then, nothing is decided.
  if (current && !canCreateBatch(current)) return <Navigate to="/products/batches" replace />;

  return <RestockFormPage createBatch />;
}
