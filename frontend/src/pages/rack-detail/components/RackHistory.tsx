import { useTranslation } from "react-i18next";
import { HStack, Stack, Text } from "@chakra-ui/react";
import { History } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { FilterChips } from "../../../components/chrome/FilterChips";
import { GrowingPager, pagerStepsAside } from "../../../components/chrome/GrowingPager";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { MovementTable } from "../../../features/inventory/MovementTable";
import { NotImplemented } from "../../../features/pending/NotImplemented";
import type { RackHistoryRow } from "../../../features/racks/queries";
import { useIsMobile } from "../../../layouts/shell";
import { RACK_DETAIL_PENDING } from "../pending";
import type { HistoryLens, RackLedger } from "../useRackLedger";
import { PAGE_SIZE_OPTIONS } from "./RackGoods";

const NO_MOVEMENTS: RackHistoryRow[] = [];
const NO_NAMES = new Map<string, string>();

/**
 * WHAT HAS HAPPENED TO THIS SHELF — one ledger under its chips: every movement, or only the ones that decided goods live here
 * (received, moved between racks). It names the PRODUCT, since the rack is already the thing being looked at. The read is
 * the page's (useRackLedger), and WHO and WHAT are named with it. On a phone each movement is a card, as the goods are.
 */
export function RackHistory({ ledger, testId }: { ledger: RackLedger; testId: string }) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const { query, lens, setLens, page, setPage, pageSize, setPageSize, kindKey } = ledger;
  const movements = query.data?.movements ?? NO_MOVEMENTS;
  const actorNames = query.data?.actorNames ?? NO_NAMES;
  const productNames = query.data?.productNames ?? NO_NAMES;
  const total = query.data?.totalItems ?? 0;
  // With no pager under it, no line under its last row (the-batch-page-hides-a-pager-that-fits).
  const pagerAside = pagerStepsAside({ page, total, pageSize, pageSizeOptions: PAGE_SIZE_OPTIONS });

  // Beside *Kegiatan* in the table; on a phone, which has no headings, beside the chips.
  const recordMark = <NotImplemented list={RACK_DETAIL_PENDING} id="record" />;

  function list() {
    if (query.error) {
      return (
        <Text color="error.fg" data-testid={`${testId}-error`}>
          {rpcError(query.error)}
        </Text>
      );
    }

    // The FIRST read of this rack's history alone; a re-read dims the rows already drawn (HARD RULE 10, backlog #45).
    if (query.isPending) return <ListSkeleton rows={3} testId={`${testId}-loading`} />;

    return (
      <>
        <RefreshOverlay busy={query.isFetching && !query.isPending}>
          <MovementTable
            movements={movements}
            testId={testId}
            columns={["product", "by"]}
            actorNames={actorNames}
            productLabel={(id) => productNames.get(id.toString()) ?? `#${id}`}
            // One shelf's count after it, not the warehouse's (#135).
            afterLabel={t("racks.detail.after")}
            kindBadge
            kindMark={recordMark}
            productFirst
            phoneCards
            endsBare={pagerAside}
            emptyText={t("racks.detail.noHistory")}
            emptyIcon={History}
            emptyDescription={t("racks.detail.noHistoryHint")}
          />
        </RefreshOverlay>
        <GrowingPager
          page={page}
          onPageChange={setPage}
          hasNext={page * pageSize < total}
          resetKey={[kindKey, pageSize].join("|")}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          total={total}
          testId={`${testId}-pager`}
          onPageSizeChange={setPageSize}
        />
      </>
    );
  }

  return (
    <Stack gap="card">
      {/* The chips stay put while the ledger under them loads or fails. */}
      <HStack gap="2" minW="0">
        <FilterChips<HistoryLens>
          value={lens}
          onChange={setLens}
          all="all"
          allLabel={t("racks.detail.historyAll")}
          options={[
            { value: "placement", label: t("racks.detail.historyPlacement"), title: t("racks.detail.historyPlacementTitle") },
          ]}
          ariaLabel={t("racks.detail.historyLens")}
          scroll={phone}
          testId={`${testId}-filter`}
        />
        {phone && recordMark}
      </HStack>
      {list()}
    </Stack>
  );
}
