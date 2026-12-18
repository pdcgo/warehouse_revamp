import { useTranslation } from "react-i18next";

import { Stack } from "@chakra-ui/react";

import { RowTagsPopup } from "../../components/chrome/RowTagsPopup";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockIdentityCard } from "./RestockIdentityCard";
import { RestockTagsBox } from "./RestockTagsBox";
import { tagsOfRequest } from "./restockTags";
import { useRestockTags } from "./tagQueries";

// A RESTOCK'S TAGS EDITED FROM A LIST'S ROW (backlog #234, ubah-tag-is-in-every-tagged-lists-row-menu). Both restock lists
// — the selling team's and the warehouse's (Restok Masuk) — offer *Ubah Tag* in the row's ⋯
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click: tags are not crucial) to whoever may tag it — the
// restock pages' own gate (tagQueries `mayTagRestock`: every role on either side but a monitor, in every status). It opens
// the shared row-tag shell (components/chrome/RowTagsPopup — the custom-shipment and order lists' own):
//
//   desktop row    ⋯ → Ubah Tag → a dialog as the menu's other edits open, *Tag · #<id>*, ×, Selesai
//   phone block    ⋯ → Ubah Tag → a bottom sheet
//
// Inside it THE RESTOCK PAGES' OWN TAG BOX (RestockTagsBox, `compact`: no hint line, no *Kelola tag* — the admins' rename
// and delete stay on the restock's page): add from the app-wide list, *Buat tag*, × on a custom tag; Root and the
// Administrator also *Buat tag sistem* and × on a system tag; the app's own problem tags stay locked for everyone. One
// write path (tagQueries `useRestockTags`): the answer is set into every cached list page holding the restock and its own
// read (the detail pages), so the row's chips change in place; then the domain re-reads — a Tag-filtered list drops a row
// that no longer carries a picked tag, and its popup goes with it (the list mounts it only while the row is on its page).

//
// WHICH RESTOCK, FIRST (owner, 2026-12-15: *"tampilan edit tag kurang, kasih info restoknya"*, then *"buat semacam
// identity card"*, the-ubah-tag-popup-shows-the-restock): the restock's identity card — *Restok #501*, the courier and
// the resi under it, its status — over the box, whose chips are a size up and each carries its icon.
export function RestockRowTagsPopup({
  request,
  phone,
  open,
  onOpenChange,
  returnFocus,
}: {
  /** The row's restock as the list read it — its identity card and its own tags (`RestockRequest.tags`). */
  request: RestockRequest;
  phone: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where a desktop dialog leaves the focus once closed — default the ⋯ of the row it is mounted in (the shell's). */
  returnFocus?: () => HTMLElement | null;
}) {
  const { t } = useTranslation();

  return (
    <RowTagsPopup
      open={open}
      onOpenChange={onOpenChange}
      // The row's name as its menu's title says it (*Restok #501* → *Tag · #501*).
      title={t("restock.tags.rowTitle", { id: request.id.toString() })}
      phone={phone}
      testIds={{
        popup: `restock-list-tag-popup-${request.id}`,
        close: `restock-list-tag-close-${request.id}`,
        done: `restock-list-tag-done-${request.id}`,
      }}
      returnFocus={returnFocus}
    >
      <Stack gap="section">
        <RestockIdentityCard request={request} testId={`restock-list-tag-restock-${request.id}`} />
        <RowTagsBox request={request} />
      </Stack>
    </RowTagsPopup>
  );
}

/** The restock pages' box, on this row's restock — read and written through the one tags API. */
function RowTagsBox({ request }: { request: Pick<RestockRequest, "id" | "tags"> }) {
  const api = useRestockTags();

  return <RestockTagsBox requestId={request.id} tags={tagsOfRequest(request)} api={api} compact />;
}
